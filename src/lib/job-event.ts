import { localYmd, startOfWeek } from "@/lib/format";
import { jobAddress } from "@/lib/job-record";
import { EVENT_KIND_LABELS, type EventKind, type Job, type ScheduleEvent } from "@/lib/types";

/** Order for the job event picker. Install and repair are the everyday field visits. */
export const JOB_EVENT_KINDS: readonly EventKind[] = [
  "production",
  "repair",
  "inspection",
  "site_walk",
  "punch",
  "meeting",
  "pre_bid",
];

const WINDOWS: Record<EventKind, { start: string; end: string }> = {
  production: { start: "08:00", end: "16:00" },
  repair: { start: "08:00", end: "12:00" },
  inspection: { start: "09:00", end: "10:00" },
  site_walk: { start: "09:00", end: "10:30" },
  punch: { start: "09:00", end: "11:00" },
  meeting: { start: "09:00", end: "10:00" },
  pre_bid: { start: "09:00", end: "10:00" },
};

export function jobEventTitle(kind: EventKind, jobName: string) {
  const label = EVENT_KIND_LABELS[kind];
  const name = jobName.trim();
  return name ? `${label} · ${name}` : label;
}

/** Today if the usual start is still ahead, otherwise the next day. */
export function defaultJobEventSlot(now: Date, kind: EventKind) {
  const window = WINDOWS[kind];
  const [hour, minute] = window.start.split(":").map(Number);
  const startToday = new Date(now);
  startToday.setHours(hour ?? 8, minute ?? 0, 0, 0);
  const day = new Date(now);
  if (now.getTime() >= startToday.getTime()) day.setDate(day.getDate() + 1);
  return { date: localYmd(day), start: window.start, end: window.end };
}

export function jobEventWindow(kind: EventKind) {
  return WINDOWS[kind];
}

export function combineLocalDateTime(date: string, time: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) return null;
  const value = new Date(`${date}T${time}:00`);
  if (Number.isNaN(value.getTime())) return null;
  return value.toISOString();
}

/** Same visits the full event form pushes to a linked Google calendar. */
export function jobEventSyncsToGoogle(kind: EventKind) {
  return kind === "inspection" || kind === "production" || kind === "repair" || kind === "punch";
}

export type JobEventPerson = {
  id: string;
  name: string;
  teamId: string | null;
};

export function jobEventAssignees(input: {
  staff: { id: string; name: string; locked?: boolean; teamId?: string | null }[];
  viewerName: string;
  viewerStaffId: string | null;
}): JobEventPerson[] {
  const people = input.staff
    .filter((member) => !member.locked && member.name.trim())
    .map((member) => ({
      id: member.id,
      name: member.name.trim(),
      teamId: member.teamId ?? null,
    }));
  const viewer =
    people.find((member) => input.viewerStaffId && member.id === input.viewerStaffId) ??
    people.find((member) => member.name === input.viewerName.trim());
  const rest = people
    .filter((member) => member !== viewer)
    .sort((left, right) => left.name.localeCompare(right.name));
  if (viewer) return [viewer, ...rest];
  if (input.viewerName.trim()) {
    return [{ id: input.viewerStaffId ?? "", name: input.viewerName.trim(), teamId: null }, ...rest];
  }
  return rest;
}

function calendarWho(assignee: string, viewerName: string) {
  const name = assignee.trim();
  if (!name || name === viewerName.trim()) return "your calendar";
  return `${name}'s calendar`;
}

export function eventCalendarLine(assignee: string, viewerName: string) {
  return `On ${calendarWho(assignee, viewerName)} and this job's calendar.`;
}

export function placedCalendarLine(kind: EventKind, assignee: string, viewerName: string) {
  return `${EVENT_KIND_LABELS[kind]} is on ${calendarWho(assignee, viewerName)} and this job's calendar.`;
}

export function updatedCalendarLine(assignee: string, viewerName: string) {
  return `Updated on ${calendarWho(assignee, viewerName)} and this job's calendar.`;
}

export function removedCalendarLine(assignee: string, viewerName: string) {
  return `Removed from ${calendarWho(assignee, viewerName)} and this job's calendar.`;
}

export type JobEventDraftInput = {
  job: Pick<Job, "id" | "name" | "opportunityId" | "clientId" | "street" | "city" | "state" | "postalCode" | "location">;
  kind: EventKind;
  title: string;
  date: string;
  start: string;
  end: string;
  location: string;
  notes: string;
  assigneeName: string;
  assigneeStaffId: string | null;
  teamId: string | null;
};

/** An event tied to this job and to a person's calendar. */
export function buildJobEvent(input: JobEventDraftInput): Omit<ScheduleEvent, "id"> | null {
  const startsAt = combineLocalDateTime(input.date, input.start);
  const endsAt = combineLocalDateTime(input.date, input.end);
  if (!startsAt || !endsAt) return null;
  if (new Date(endsAt).getTime() <= new Date(startsAt).getTime()) return null;
  const title = input.title.trim() || jobEventTitle(input.kind, input.job.name);
  const assignee = input.assigneeName.trim();
  return {
    title,
    kind: input.kind,
    startsAt,
    endsAt,
    location: input.location.trim() || jobAddress(input.job),
    assignee,
    assigneeStaffId: input.assigneeStaffId || null,
    teamId: input.teamId,
    opportunityId: input.job.opportunityId,
    jobId: input.job.id,
    clientId: input.job.clientId,
    notes: input.notes.trim(),
    guestEmails: [],
    reminderHoursBefore: 24,
    syncToGoogle: jobEventSyncsToGoogle(input.kind),
  };
}

export function eventsOnJob<T extends { jobId: string | null; startsAt: string }>(events: T[], jobId: string) {
  return events
    .filter((event) => event.jobId === jobId)
    .slice()
    .sort((left, right) => left.startsAt.localeCompare(right.startsAt));
}

export function splitJobEvents<T extends { startsAt: string; endsAt: string }>(events: T[], now = new Date()) {
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const upcoming: T[] = [];
  const earlier: T[] = [];
  for (const event of events) {
    const end = Date.parse(event.endsAt);
    const start = Date.parse(event.startsAt);
    const when = Number.isFinite(end) ? end : start;
    if (when >= startOfToday) upcoming.push(event);
    else earlier.push(event);
  }
  return { upcoming, earlier: earlier.slice().reverse() };
}

export function weekStartForDay(day: string) {
  return startOfWeek(new Date(`${day}T12:00:00`));
}
