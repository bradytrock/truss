import { NextResponse } from "next/server";
import { clockInDraft, clockOutPatch } from "@/lib/schedule-timesheets";
import { isMissingScheduleDispatch, missingScheduleDispatchMessage } from "@/lib/supabase/schema-errors";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { mapTimesheetEntry } from "@/lib/supabase/mappers";
import { createClient } from "@/lib/supabase/server";
import { readSessionUser } from "@/lib/session-user";

export const runtime = "nodejs";

async function companyContext() {
  if (!isSupabaseConfigured()) return null;
  const supabase = await createClient();
  const user = await readSessionUser(supabase);
  if (!user) return { error: NextResponse.json({ error: "Sign in." }, { status: 401 }) };
  const { data: profile } = await supabase
    .from("profiles")
    .select("company_id, staff_id, role")
    .eq("id", user.id)
    .maybeSingle();
  if (!profile?.company_id) {
    return { error: NextResponse.json({ error: "No company on this seat." }, { status: 403 }) };
  }
  return {
    supabase,
    companyId: profile.company_id as string,
    staffId: (profile.staff_id as string | null) ?? "",
    role: profile.role as string,
  };
}

export async function GET(request: Request) {
  const ctx = await companyContext();
  if (!ctx) return NextResponse.json({ entries: [], local: true });
  if ("error" in ctx && ctx.error) return ctx.error;

  const url = new URL(request.url);
  const from = url.searchParams.get("from");
  const to = url.searchParams.get("to");
  let query = ctx.supabase
    .from("timesheet_entries")
    .select("*")
    .eq("company_id", ctx.companyId)
    .order("clock_in_at", { ascending: false })
    .limit(200);
  if (from) query = query.gte("clock_in_at", from);
  if (to) query = query.lte("clock_in_at", to);

  const { data, error } = await query;
  if (error) {
    if (isMissingScheduleDispatch(error)) {
      return NextResponse.json({
        entries: [],
        warning: missingScheduleDispatchMessage(),
      });
    }
    return NextResponse.json({ error: error.message }, { status: 400 });
  }
  return NextResponse.json({
    entries: (data ?? []).map(mapTimesheetEntry),
  });
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as {
    action?: "clock_in" | "clock_out";
    staffId?: string;
    jobId?: string | null;
    scheduleEventId?: string | null;
    notes?: string;
    /** Client-generated UUID for clock-in retries (upsert on primary key). */
    entryId?: string;
    id?: string;
  } | null;

  const action = body?.action;
  const staffId = body?.staffId?.trim() || "";
  const clientId = (body?.id || body?.entryId || "").trim();
  if (!action || !staffId) {
    return NextResponse.json({ error: "action and staffId are required." }, { status: 400 });
  }

  const ctx = await companyContext();
  if (!ctx) {
    // Demo / local mode — client keeps localStorage.
    if (action === "clock_in") {
      const draft = clockInDraft({
        staffId,
        jobId: body?.jobId ?? null,
        scheduleEventId: body?.scheduleEventId ?? null,
        notes: body?.notes,
      });
      return NextResponse.json({
        local: true,
        entry: {
          id: clientId || crypto.randomUUID(),
          ...draft,
          createdAt: new Date().toISOString(),
        },
      });
    }
    return NextResponse.json({
      local: true,
      entry: {
        id: clientId || crypto.randomUUID(),
        staffId,
        jobId: body?.jobId ?? null,
        scheduleEventId: body?.scheduleEventId ?? null,
        clockInAt: new Date(Date.now() - 3_600_000).toISOString(),
        clockOutAt: new Date().toISOString(),
        notes: body?.notes ?? "",
        createdAt: new Date().toISOString(),
      },
    });
  }
  if ("error" in ctx && ctx.error) return ctx.error;

  if (
    staffId !== ctx.staffId &&
    ctx.role !== "company_admin" &&
    ctx.role !== "director" &&
    ctx.role !== "team_lead"
  ) {
    return NextResponse.json({ error: "You can only clock time for your own seat." }, { status: 403 });
  }

  if (action === "clock_in") {
    const { data: openRows, error: openError } = await ctx.supabase
      .from("timesheet_entries")
      .select("id")
      .eq("company_id", ctx.companyId)
      .eq("staff_id", staffId)
      .is("clock_out_at", null)
      .limit(1);
    if (openError && isMissingScheduleDispatch(openError)) {
      return NextResponse.json({ error: missingScheduleDispatchMessage() }, { status: 400 });
    }
    if (openError) return NextResponse.json({ error: openError.message }, { status: 400 });
    const openId = openRows?.[0]?.id as string | undefined;
    if (openId && (!clientId || openId !== clientId)) {
      return NextResponse.json({ error: "Already clocked in. Clock out first." }, { status: 409 });
    }
    const draft = clockInDraft({
      staffId,
      jobId: body?.jobId ?? null,
      scheduleEventId: body?.scheduleEventId ?? null,
      notes: body?.notes,
    });
    const row = {
      ...(clientId ? { id: clientId } : {}),
      company_id: ctx.companyId,
      staff_id: draft.staffId,
      job_id: draft.jobId,
      schedule_event_id: draft.scheduleEventId,
      clock_in_at: draft.clockInAt,
      clock_out_at: null as string | null,
      notes: draft.notes,
    };
    // Client UUID + onConflict id: retries upsert instead of duplicating.
    const { data, error } = await ctx.supabase
      .from("timesheet_entries")
      .upsert(row, { onConflict: "id" })
      .select("*")
      .single();
    if (error) {
      if (isMissingScheduleDispatch(error)) {
        return NextResponse.json({ error: missingScheduleDispatchMessage() }, { status: 400 });
      }
      if ((error.message ?? "").toLowerCase().includes("timesheet_entries_one_open_per_staff")) {
        return NextResponse.json({ error: "Already clocked in. Clock out first." }, { status: 409 });
      }
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    return NextResponse.json({ entry: mapTimesheetEntry(data) });
  }

  const entryId = body?.entryId?.trim() || "";
  let query = ctx.supabase
    .from("timesheet_entries")
    .select("*")
    .eq("company_id", ctx.companyId)
    .eq("staff_id", staffId)
    .is("clock_out_at", null)
    .order("clock_in_at", { ascending: false })
    .limit(1);
  if (entryId) {
    query = ctx.supabase
      .from("timesheet_entries")
      .select("*")
      .eq("company_id", ctx.companyId)
      .eq("id", entryId)
      .limit(1);
  }
  const { data: rows, error: findError } = await query;
  if (findError) {
    if (isMissingScheduleDispatch(findError)) {
      return NextResponse.json({ error: missingScheduleDispatchMessage() }, { status: 400 });
    }
    return NextResponse.json({ error: findError.message }, { status: 400 });
  }
  const current = rows?.[0];
  if (!current) return NextResponse.json({ error: "No open timesheet to clock out." }, { status: 404 });

  let patch: { clock_out_at: string };
  try {
    patch = { clock_out_at: clockOutPatch(mapTimesheetEntry(current)).clockOutAt };
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Invalid clock-out." },
      { status: 400 },
    );
  }

  const { data, error } = await ctx.supabase
    .from("timesheet_entries")
    .update(patch)
    .eq("id", current.id)
    .select("*")
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ entry: mapTimesheetEntry(data) });
}
