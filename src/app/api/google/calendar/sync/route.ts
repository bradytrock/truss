import { NextResponse } from "next/server";
import { listGoogleEvents } from "@/lib/google-calendar";
import { accessTokenFor, credentialsForStaff } from "@/lib/google-calendar-server";
import { googlePullPatch, type GoogleSyncedEvent } from "@/lib/google-calendar-sync";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { mapScheduleEvent } from "@/lib/supabase/mappers";
import { createClient } from "@/lib/supabase/server";
import { readSessionUser } from "@/lib/session-user";

export const runtime = "nodejs";

/**
 * Pull Google edits for Truss-owned events (those with google_event_id) and
 * apply them when Google is newer. Push remains on event save via /invite.
 */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as {
    staffId?: string;
    timeMin?: string;
    timeMax?: string;
  } | null;
  const staffId = body?.staffId?.trim() || "";
  const timeMin = body?.timeMin?.trim() || "";
  const timeMax = body?.timeMax?.trim() || "";
  if (!staffId || !timeMin || !timeMax) {
    return NextResponse.json({ error: "staffId, timeMin, and timeMax are required." }, { status: 400 });
  }

  if (!isSupabaseConfigured()) {
    return NextResponse.json({ updated: [], skipped: 0, local: true });
  }

  const supabase = await createClient();
  const user = await readSessionUser(supabase);
  if (!user) return NextResponse.json({ error: "Sign in." }, { status: 401 });
  const { data: profile } = await supabase
    .from("profiles")
    .select("company_id, role, staff_id")
    .eq("id", user.id)
    .maybeSingle();
  if (!profile?.company_id) {
    return NextResponse.json({ error: "No company on this seat." }, { status: 403 });
  }
  const signedInStaffId = (profile.staff_id as string | null)?.trim() ?? "";
  if (staffId !== signedInStaffId && profile.role !== "company_admin" && profile.role !== "director") {
    return NextResponse.json({ error: "Cannot sync another seat's Google Calendar." }, { status: 403 });
  }

  const tokens = await credentialsForStaff(staffId);
  if (!tokens) return NextResponse.json({ updated: [], skipped: 0 });

  try {
    const accessToken = await accessTokenFor(tokens);
    const remote = await listGoogleEvents({
      accessToken,
      calendarId: tokens.calendarId,
      timeMin,
      timeMax,
    });
    const byId = new Map<string, GoogleSyncedEvent>(
      remote
        .filter((event) => event.id)
        .map((event) => [
          event.id,
          {
            googleEventId: event.id,
            title: event.title,
            startsAt: event.startsAt,
            endsAt: event.endsAt,
            location: event.location,
          },
        ]),
    );

    const { data: rows, error } = await supabase
      .from("schedule_events")
      .select("*")
      .eq("company_id", profile.company_id)
      .eq("google_organizer_staff_id", staffId)
      .neq("google_event_id", "")
      .gte("starts_at", timeMin)
      .lte("starts_at", timeMax);
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });

    const updated: string[] = [];
    let skipped = 0;
    for (const row of rows ?? []) {
      const event = mapScheduleEvent(row);
      const googleId = event.googleEventId || "";
      const remoteEvent = byId.get(googleId);
      if (!remoteEvent) {
        skipped += 1;
        continue;
      }
      const patch = googlePullPatch(event, remoteEvent, row.created_at);
      if (!patch) {
        skipped += 1;
        continue;
      }
      const { error: updateError } = await supabase
        .from("schedule_events")
        .update({
          title: patch.title ?? event.title,
          starts_at: patch.startsAt ?? event.startsAt,
          ends_at: patch.endsAt ?? event.endsAt,
          location: patch.location ?? event.location,
        })
        .eq("id", event.id);
      if (!updateError) updated.push(event.id);
      else skipped += 1;
    }

    return NextResponse.json({ updated, skipped });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not sync Google Calendar." },
      { status: 400 },
    );
  }
}
