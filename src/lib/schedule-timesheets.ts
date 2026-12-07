import type { Job, ScheduleEvent, StaffMember } from "./types";

export type TimesheetEntry = {
  id: string;
  staffId: string;
  jobId: string | null;
  scheduleEventId: string | null;
  clockInAt: string;
  clockOutAt: string | null;
  notes: string;
  createdAt: string;
};

export function timesheetDurationHours(entry: Pick<TimesheetEntry, "clockInAt" | "clockOutAt">, now = new Date()) {
  const start = Date.parse(entry.clockInAt);
  if (!Number.isFinite(start)) return 0;
  const end = entry.clockOutAt ? Date.parse(entry.clockOutAt) : now.getTime();
  if (!Number.isFinite(end) || end <= start) return 0;
  return Math.round(((end - start) / 3_600_000) * 100) / 100;
}

export function openTimesheetForStaff(entries: TimesheetEntry[], staffId: string) {
  return entries.find((entry) => entry.staffId === staffId && !entry.clockOutAt) ?? null;
}

export function canClockIn(entries: TimesheetEntry[], staffId: string) {
  return !openTimesheetForStaff(entries, staffId);
}

export function canClockOut(entries: TimesheetEntry[], staffId: string) {
  return Boolean(openTimesheetForStaff(entries, staffId));
}

export function clockInDraft(input: {
  staffId: string;
  jobId?: string | null;
  scheduleEventId?: string | null;
  notes?: string;
  at?: Date;
}): Omit<TimesheetEntry, "id" | "createdAt"> {
  return {
    staffId: input.staffId,
    jobId: input.jobId ?? null,
    scheduleEventId: input.scheduleEventId ?? null,
    clockInAt: (input.at ?? new Date()).toISOString(),
    clockOutAt: null,
    notes: input.notes?.trim() ?? "",
  };
}

export function clockOutPatch(entry: TimesheetEntry, at = new Date()) {
  const stamp = at.toISOString();
  if (Date.parse(stamp) <= Date.parse(entry.clockInAt)) {
    throw new Error("Clock-out must be after clock-in.");
  }
  return { clockOutAt: stamp };
}

export function timesheetOverlaps(
  entries: TimesheetEntry[],
  candidate: Pick<TimesheetEntry, "staffId" | "clockInAt" | "clockOutAt" | "id">,
) {
  const start = Date.parse(candidate.clockInAt);
  const end = candidate.clockOutAt ? Date.parse(candidate.clockOutAt) : Number.POSITIVE_INFINITY;
  if (!Number.isFinite(start)) return [];
  return entries.filter((entry) => {
    if (entry.staffId !== candidate.staffId) return false;
    if (candidate.id && entry.id === candidate.id) return false;
    const otherStart = Date.parse(entry.clockInAt);
    const otherEnd = entry.clockOutAt ? Date.parse(entry.clockOutAt) : Number.POSITIVE_INFINITY;
    if (!Number.isFinite(otherStart)) return false;
    return otherStart < end && otherEnd > start;
  });
}

export function suggestJobForClockIn(input: {
  staff: StaffMember;
  events: ScheduleEvent[];
  now?: Date;
}) {
  const now = input.now ?? new Date();
  const stamp = now.getTime();
  const mine = input.events
    .filter((event) => {
      if (!event.jobId) return false;
      const byId = event.assigneeStaffId === input.staff.id;
      const byName = event.assignee.trim().toLowerCase() === input.staff.name.trim().toLowerCase();
      return byId || byName;
    })
    .sort((left, right) => left.startsAt.localeCompare(right.startsAt));
  const live = mine.find((event) => {
    const start = Date.parse(event.startsAt);
    const end = Date.parse(event.endsAt);
    return Number.isFinite(start) && Number.isFinite(end) && start <= stamp && stamp <= end;
  });
  if (live) return live;
  return (
    mine.find((event) => {
      const start = Date.parse(event.startsAt);
      return Number.isFinite(start) && start >= stamp - 2 * 3_600_000 && start <= stamp + 4 * 3_600_000;
    }) ?? null
  );
}

export function timesheetRowLabel(input: {
  entry: TimesheetEntry;
  staff: StaffMember[];
  jobs: Job[];
  events: ScheduleEvent[];
}) {
  const person = input.staff.find((member) => member.id === input.entry.staffId)?.name ?? "Crew";
  const job = input.entry.jobId
    ? input.jobs.find((item) => item.id === input.entry.jobId)
    : undefined;
  const event = input.entry.scheduleEventId
    ? input.events.find((item) => item.id === input.entry.scheduleEventId)
    : undefined;
  const work = job?.name || job?.code || event?.title || "General time";
  return { person, work };
}

export function totalHoursForDay(entries: TimesheetEntry[], day: string, now = new Date()) {
  return entries
    .filter((entry) => entry.clockInAt.slice(0, 10) === day || (entry.clockOutAt ?? "").slice(0, 10) === day)
    .reduce((sum, entry) => sum + timesheetDurationHours(entry, now), 0);
}
