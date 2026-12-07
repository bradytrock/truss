import { NextResponse } from "next/server";
import { dueCustomerReminders, markRemindedPatch } from "@/lib/schedule-reminders";
import { mapScheduleEvent } from "@/lib/supabase/mappers";
import { createAnonClient } from "@/lib/supabase/anon";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { readSessionUser } from "@/lib/session-user";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

function cronAuthorized(request: Request) {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return false;
  const header = request.headers.get("authorization")?.trim() ?? "";
  if (header === `Bearer ${secret}`) return true;
  return new URL(request.url).searchParams.get("secret") === secret;
}

async function staffAuthorized() {
  try {
    const supabase = await createClient();
    const user = await readSessionUser(supabase);
    return Boolean(user);
  } catch {
    return false;
  }
}

/**
 * Marks due customer appointment reminders. Delivery still rides the existing
 * appointment-reminder automation / Photon path; this stamps the schedule row
 * so we do not re-queue the same visit.
 */
export async function GET(request: Request) {
  if (!cronAuthorized(request) && !(await staffAuthorized())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ reminded: 0, local: true });
  }

  const supabase = createAnonClient();
  const now = new Date();
  const horizon = new Date(now.getTime() + 48 * 3_600_000).toISOString();
  const { data: rows, error } = await supabase
    .from("schedule_events")
    .select("*")
    .is("customer_reminded_at", null)
    .gt("starts_at", now.toISOString())
    .lte("starts_at", horizon)
    .limit(200);
  if (error) {
    return NextResponse.json({ error: error.message, reminded: 0 }, { status: 400 });
  }

  const events = (rows ?? []).map(mapScheduleEvent);
  const due = dueCustomerReminders({ events, now, lookAheadMinutes: 20 });
  let reminded = 0;
  for (const candidate of due) {
    if (!candidate.event.clientId && !candidate.event.jobId) continue;
    const patch = markRemindedPatch(now);
    const { error: updateError } = await supabase
      .from("schedule_events")
      .update({ customer_reminded_at: patch.customerRemindedAt })
      .eq("id", candidate.event.id)
      .is("customer_reminded_at", null);
    if (!updateError) reminded += 1;
  }

  return NextResponse.json({ reminded, scanned: events.length, due: due.length });
}
