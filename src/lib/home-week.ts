import { formatTime, localYmd } from "@/lib/format";
import { jobRecordHref } from "@/lib/job-record";
import type { EventKind, Job, ScheduleEvent } from "@/lib/types";

/** Colour family for a chip on the This week widget. */
export type HomeWeekTone = "build" | "inspect" | "meeting";

export const HOME_WEEK_TONE_LABELS: Record<HomeWeekTone, string> = {
  build: "Builds",
  inspect: "Inspections & deliveries",
  meeting: "Meetings",
};

export type HomeWeekChip = {
  id: string;
  /** "7:30" or "All day". */
  time: string;
  /** "Install", "Inspection", "Meeting"… */
  kind: string;
  tone: HomeWeekTone;
  /** Job name or event title. */
  title: string;
  /** Crew or person on it. */
  who: string;
  href: string;
};

export type HomeWeekDay = {
  key: string;
  /** "Sun 29" */
  label: string;
  today: boolean;
  past: boolean;
  chips: HomeWeekChip[];
  /** "Month-end close" and other footnotes. */
  note: string;
};

export type HomeWeekModel = {
  /** "Nov 29 – Dec 5" */
  rangeLabel: string;
  /** "This week", "Next week", "Last week" or the range. */
  navLabel: string;
  days: HomeWeekDay[];
  /** Every assignee that appears in the loaded events, for the crew filter. */
  crews: string[];
  total: number;
};

const KIND_TONE: Record<EventKind, HomeWeekTone> = {
  production: "build",
  repair: "build",
  punch: "build",
  inspection: "inspect",
  site_walk: "inspect",
  pre_bid: "inspect",
  meeting: "meeting",
};

const KIND_LABEL: Record<EventKind, string> = {
  production: "Install",
  repair: "Repair",
  punch: "Punch walk",
  inspection: "Inspection",
  site_walk: "Site walk",
  pre_bid: "Pre-bid",
  meeting: "Meeting",
};

/** Sunday that starts the week `offset` weeks away from `now`. */
export function homeWeekStart(now: Date, offset = 0) {
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12);
  start.setDate(start.getDate() - start.getDay() + offset * 7);
  return start;
}

export function buildHomeWeek(input: {
  now?: Date;
  offset?: number;
  crew?: string;
  events: ScheduleEvent[];
  jobs: Job[];
}): HomeWeekModel {
  const now = input.now ?? new Date();
  const offset = input.offset ?? 0;
  const start = homeWeekStart(now, offset);
  const todayKey = localYmd(now);
  const jobs = new Map(input.jobs.map((job) => [job.id, job]));
  const crew = (input.crew ?? "").trim();

  const days: HomeWeekDay[] = [];
  for (let index = 0; index < 7; index += 1) {
    const date = new Date(start);
    date.setDate(start.getDate() + index);
    const key = localYmd(date);
    days.push({
      key,
      label: `${date.toLocaleDateString("en-US", { weekday: "short" })} ${date.getDate()}`,
      today: key === todayKey,
      past: key < todayKey,
      chips: [],
      note: monthEnd(date) ? "Month-end close" : "",
    });
  }
  const byKey = new Map(days.map((day) => [day.key, day]));

  const crews = new Set<string>();
  const sorted = [...input.events]
    .filter((event) => event?.id && event.startsAt)
    .sort((left, right) => left.startsAt.localeCompare(right.startsAt));
  for (const event of sorted) {
    const who = event.assignee?.trim() ?? "";
    if (who) crews.add(who);
  }

  let total = 0;
  for (const event of sorted) {
    const day = byKey.get(dayKey(event.startsAt));
    if (!day) continue;
    const who = event.assignee?.trim() ?? "";
    if (crew && who !== crew) continue;
    const job = event.jobId ? jobs.get(event.jobId) : undefined;
    day.chips.push({
      id: event.id,
      time: allDay(event) ? "All day" : shortTime(event.startsAt),
      kind: KIND_LABEL[event.kind] ?? "Event",
      tone: KIND_TONE[event.kind] ?? "meeting",
      title: job?.name?.trim() || event.title?.trim() || job?.code || "Untitled",
      who,
      href: job ? jobRecordHref(job.id) : "/calendar",
    });
    total += 1;
  }

  const end = new Date(start);
  end.setDate(start.getDate() + 6);
  return {
    rangeLabel: rangeLabel(start, end),
    navLabel: offset === 0 ? "This week" : offset === 1 ? "Next week" : offset === -1 ? "Last week" : rangeLabel(start, end),
    days,
    crews: [...crews].sort((left, right) => left.localeCompare(right)),
    total,
  };
}

function rangeLabel(start: Date, end: Date) {
  const left = start.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  const right =
    start.getMonth() === end.getMonth()
      ? end.toLocaleDateString("en-US", { day: "numeric" })
      : end.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  return `${left} – ${right}`;
}

function monthEnd(date: Date) {
  const next = new Date(date);
  next.setDate(next.getDate() + 1);
  return next.getMonth() !== date.getMonth();
}

function allDay(event: ScheduleEvent) {
  const start = new Date(event.startsAt);
  const end = new Date(event.endsAt);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return false;
  const hours = (end.getTime() - start.getTime()) / 3_600_000;
  return hours >= 8 || (start.getHours() === 0 && start.getMinutes() === 0 && hours >= 23);
}

/** "7:30" rather than "7:30 AM" — the chip is narrow. */
function shortTime(iso: string) {
  const full = formatTime(iso);
  const match = full.match(/^(\d{1,2}:\d{2})\s*(AM|PM)$/i);
  if (!match) return full;
  return match[1];
}

function dayKey(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso.slice(0, 10);
  return localYmd(date);
}
