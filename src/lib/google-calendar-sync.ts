import type { CalendarAccount, ScheduleEvent, StaffMember } from "./types";

export type GoogleSyncedEvent = {
  googleEventId: string;
  title: string;
  startsAt: string;
  endsAt: string;
  location: string;
  updatedAt?: string;
};

/** Field events should push to the assignee's linked Google Calendar. */
export function shouldPushEventToGoogle(
  event: Pick<ScheduleEvent, "syncToGoogle" | "guestEmails" | "googleEventId" | "kind">,
) {
  if ((event.guestEmails?.length ?? 0) > 0) return true;
  if (event.googleEventId) return true;
  if (event.syncToGoogle === false) return false;
  if (event.syncToGoogle === true) return true;
  return event.kind === "inspection" || event.kind === "production" || event.kind === "repair" || event.kind === "punch";
}

export function organizerStaffForSync(input: {
  event: Pick<ScheduleEvent, "googleOrganizerStaffId" | "assigneeStaffId" | "assignee">;
  staff: StaffMember[];
  accounts: CalendarAccount[];
  fallbackStaffId?: string | null;
}) {
  const preferred = [
    input.event.googleOrganizerStaffId,
    input.event.assigneeStaffId,
    input.fallbackStaffId,
  ].filter((value): value is string => Boolean(value));

  for (const staffId of preferred) {
    const account = input.accounts.find((item) => item.staffId === staffId && item.linked);
    if (account) return staffId;
  }

  const byName = input.event.assignee.trim().toLowerCase();
  if (byName) {
    const member = input.staff.find((person) => person.name.trim().toLowerCase() === byName);
    if (member) {
      const account = input.accounts.find((item) => item.staffId === member.id && item.linked);
      if (account) return member.id;
    }
  }

  return preferred[0] ?? null;
}

/**
 * Decide whether a Google edit should overwrite the Truss event.
 * Policy: Google wins only when its payload differs and Truss has not been
 * edited more recently than the Google updated timestamp (when known).
 */
export function googlePullPatch(
  event: ScheduleEvent,
  remote: GoogleSyncedEvent,
  trussUpdatedAt?: string | null,
): Partial<Omit<ScheduleEvent, "id">> | null {
  if (!remote.googleEventId || remote.googleEventId !== (event.googleEventId || "")) return null;
  const titleChanged = remote.title.trim() && remote.title.trim() !== event.title.trim();
  const startChanged = remote.startsAt && remote.startsAt !== event.startsAt;
  const endChanged = remote.endsAt && remote.endsAt !== event.endsAt;
  const locationChanged = (remote.location || "") !== (event.location || "");
  if (!titleChanged && !startChanged && !endChanged && !locationChanged) return null;

  if (remote.updatedAt && trussUpdatedAt) {
    const remoteMs = Date.parse(remote.updatedAt);
    const localMs = Date.parse(trussUpdatedAt);
    if (Number.isFinite(remoteMs) && Number.isFinite(localMs) && localMs > remoteMs) {
      return null;
    }
  }

  return {
    ...(titleChanged ? { title: remote.title.trim() } : {}),
    ...(startChanged ? { startsAt: remote.startsAt } : {}),
    ...(endChanged ? { endsAt: remote.endsAt } : {}),
    ...(locationChanged ? { location: remote.location || "" } : {}),
  };
}

export function syncBodyFromEvent(event: ScheduleEvent) {
  return {
    title: event.title,
    startsAt: event.startsAt,
    endsAt: event.endsAt,
    location: event.location,
    notes: event.notes,
    guestEmails: event.guestEmails ?? [],
    googleEventId: event.googleEventId || "",
  };
}
