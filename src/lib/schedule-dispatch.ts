import type { EventKind, Job, ScheduleEvent, StaffMember, Team } from "./types";

/** Default paid field hours a crew can absorb in one day before overload. */
export const DEFAULT_CREW_DAY_HOURS = 8;

function localYmd(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function startOfWeek(date: Date) {
  const next = new Date(date);
  next.setHours(12, 0, 0, 0);
  const day = next.getDay();
  const offset = day === 0 ? -6 : 1 - day;
  next.setDate(next.getDate() + offset);
  return next;
}

/** Field appointment kinds that belong on the dispatch board. */
export const DISPATCH_EVENT_KINDS = [
  "inspection",
  "production",
  "repair",
  "punch",
  "site_walk",
] as const satisfies readonly EventKind[];

export type DispatchEventKind = (typeof DISPATCH_EVENT_KINDS)[number];

export function isDispatchEventKind(kind: EventKind): kind is DispatchEventKind {
  return (DISPATCH_EVENT_KINDS as readonly string[]).includes(kind);
}

export type CrewCapacity = {
  teamId: string;
  day: string;
  scheduledHours: number;
  capacityHours: number;
  remainingHours: number;
  overloaded: boolean;
  eventIds: string[];
};

export type ScheduleConflict = {
  eventId: string;
  otherEventId: string;
  teamId: string | null;
  assigneeStaffId: string | null;
  assignee: string;
  startsAt: string;
  endsAt: string;
  otherStartsAt: string;
  otherEndsAt: string;
};

export type DispatchLane = {
  team: Team | null;
  /** Unassigned / no-crew lane when team is null. */
  key: string;
  label: string;
  leadName: string;
  memberNames: string[];
};

export type DispatchCell = {
  laneKey: string;
  day: string;
  events: ScheduleEvent[];
  capacity: CrewCapacity;
};

function hoursBetween(startsAt: string, endsAt: string) {
  const start = Date.parse(startsAt);
  const end = Date.parse(endsAt);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return 0;
  return (end - start) / 3_600_000;
}

export function eventDay(event: Pick<ScheduleEvent, "startsAt">) {
  return localYmd(new Date(event.startsAt));
}

export function weekDaysFrom(anchor: Date) {
  const start = startOfWeek(anchor);
  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date(start);
    date.setDate(start.getDate() + index);
    return date;
  });
}

export function resolveEventTeamId(
  event: Pick<ScheduleEvent, "teamId" | "assigneeStaffId" | "assignee">,
  staff: StaffMember[],
  teams: Team[],
): string | null {
  if (event.teamId && teams.some((team) => team.id === event.teamId)) return event.teamId;
  if (event.assigneeStaffId) {
    const member = staff.find((person) => person.id === event.assigneeStaffId);
    if (member?.teamId) return member.teamId;
  }
  const name = event.assignee.trim().toLowerCase();
  if (!name) return null;
  const byName = staff.find((person) => person.name.trim().toLowerCase() === name);
  return byName?.teamId ?? null;
}

export function resolveAssigneeStaffId(
  event: Pick<ScheduleEvent, "assigneeStaffId" | "assignee">,
  staff: StaffMember[],
): string | null {
  if (event.assigneeStaffId && staff.some((person) => person.id === event.assigneeStaffId)) {
    return event.assigneeStaffId;
  }
  const name = event.assignee.trim().toLowerCase();
  if (!name) return null;
  return staff.find((person) => person.name.trim().toLowerCase() === name)?.id ?? null;
}

export function buildDispatchLanes(teams: Team[], staff: StaffMember[]): DispatchLane[] {
  const lanes: DispatchLane[] = teams
    .slice()
    .sort((left, right) => left.name.localeCompare(right.name))
    .map((team) => {
      const members = staff.filter((person) => person.teamId === team.id);
      const lead = staff.find((person) => person.id === team.leadStaffId);
      return {
        team,
        key: team.id,
        label: team.name,
        leadName: lead?.name ?? "",
        memberNames: members.map((person) => person.name),
      };
    });
  lanes.push({
    team: null,
    key: "unassigned",
    label: "Unassigned",
    leadName: "",
    memberNames: [],
  });
  return lanes;
}

export function crewCapacityForDay(input: {
  teamId: string | null;
  day: string;
  events: ScheduleEvent[];
  staff: StaffMember[];
  teams: Team[];
  capacityHours?: number;
}): CrewCapacity {
  const capacityHours = input.capacityHours ?? DEFAULT_CREW_DAY_HOURS;
  const eventIds: string[] = [];
  let scheduledHours = 0;
  for (const event of input.events) {
    if (eventDay(event) !== input.day) continue;
    const teamId = resolveEventTeamId(event, input.staff, input.teams);
    const laneId = teamId ?? "unassigned";
    const target = input.teamId ?? "unassigned";
    if (laneId !== target) continue;
    eventIds.push(event.id);
    scheduledHours += hoursBetween(event.startsAt, event.endsAt);
  }
  const remainingHours = Math.max(0, capacityHours - scheduledHours);
  return {
    teamId: input.teamId ?? "unassigned",
    day: input.day,
    scheduledHours: Math.round(scheduledHours * 100) / 100,
    capacityHours,
    remainingHours: Math.round(remainingHours * 100) / 100,
    overloaded: scheduledHours > capacityHours + 0.01,
    eventIds,
  };
}

export function findScheduleConflicts(
  events: ScheduleEvent[],
  staff: StaffMember[],
): ScheduleConflict[] {
  const conflicts: ScheduleConflict[] = [];
  const sorted = events
    .slice()
    .sort((left, right) => left.startsAt.localeCompare(right.startsAt));
  for (let index = 0; index < sorted.length; index += 1) {
    const event = sorted[index]!;
    const staffId = resolveAssigneeStaffId(event, staff);
    const who = event.assignee.trim().toLowerCase();
    if (!staffId && !who) continue;
    const start = Date.parse(event.startsAt);
    const end = Date.parse(event.endsAt);
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) continue;
    for (let otherIndex = index + 1; otherIndex < sorted.length; otherIndex += 1) {
      const other = sorted[otherIndex]!;
      const otherStart = Date.parse(other.startsAt);
      if (!Number.isFinite(otherStart) || otherStart >= end) break;
      const otherEnd = Date.parse(other.endsAt);
      if (!Number.isFinite(otherEnd) || otherEnd <= start) continue;
      const otherStaffId = resolveAssigneeStaffId(other, staff);
      const otherWho = other.assignee.trim().toLowerCase();
      const samePerson =
        (staffId && otherStaffId && staffId === otherStaffId) ||
        (who && otherWho && who === otherWho);
      if (!samePerson) continue;
      conflicts.push({
        eventId: event.id,
        otherEventId: other.id,
        teamId: event.teamId ?? null,
        assigneeStaffId: staffId,
        assignee: event.assignee,
        startsAt: event.startsAt,
        endsAt: event.endsAt,
        otherStartsAt: other.startsAt,
        otherEndsAt: other.endsAt,
      });
    }
  }
  return conflicts;
}

export function unscheduledDispatchJobs(input: {
  jobs: Job[];
  events: ScheduleEvent[];
  now?: Date;
}) {
  const now = input.now ?? new Date();
  const since = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const scheduled = new Set<string>();
  for (const event of input.events) {
    if (!event.jobId) continue;
    if (!isDispatchEventKind(event.kind)) continue;
    const start = Date.parse(event.startsAt);
    if (Number.isFinite(start) && start >= since) scheduled.add(event.jobId);
  }
  return input.jobs.filter((job) => {
    if (job.deletedAt) return false;
    if (job.status !== "precon" && job.status !== "in_progress") return false;
    return !scheduled.has(job.id);
  });
}

/** Build a production / install / repair / inspection event from a dropped job. */
export function draftDispatchAssignment(input: {
  job: Job;
  day: string;
  team: Team | null;
  staff: StaffMember[];
  kind?: DispatchEventKind;
  startHour?: number;
  durationHours?: number;
  title?: string;
}): Omit<ScheduleEvent, "id"> {
  const startHour = input.startHour ?? 8;
  const durationHours = input.durationHours ?? 8;
  const starts = new Date(`${input.day}T${String(startHour).padStart(2, "0")}:00:00`);
  const ends = new Date(starts.getTime() + durationHours * 3_600_000);
  const lead = input.team
    ? input.staff.find((person) => person.id === input.team!.leadStaffId)
    : undefined;
  const kind = input.kind ?? "production";
  return {
    title: input.title?.trim() || input.job.name || input.job.code || "Job day",
    kind,
    startsAt: starts.toISOString(),
    endsAt: ends.toISOString(),
    location: [input.job.street, input.job.city, input.job.state].filter(Boolean).join(", ") || input.job.location || "",
    assignee: lead?.name ?? "",
    assigneeStaffId: lead?.id ?? null,
    teamId: input.team?.id ?? null,
    opportunityId: input.job.opportunityId,
    jobId: input.job.id,
    clientId: input.job.clientId,
    notes: "",
    guestEmails: [],
    googleEventId: "",
    googleOrganizerStaffId: null,
    reminderHoursBefore: 24,
    syncToGoogle: true,
  };
}

export function moveEventToLaneDay(input: {
  event: ScheduleEvent;
  day: string;
  team: Team | null;
  staff: StaffMember[];
}): Partial<Omit<ScheduleEvent, "id">> {
  const start = new Date(input.event.startsAt);
  const end = new Date(input.event.endsAt);
  const duration = Math.max(30 * 60_000, end.getTime() - start.getTime());
  const nextStart = new Date(`${input.day}T${String(start.getHours()).padStart(2, "0")}:${String(start.getMinutes()).padStart(2, "0")}:00`);
  const nextEnd = new Date(nextStart.getTime() + duration);
  const lead = input.team
    ? input.staff.find((person) => person.id === input.team!.leadStaffId)
    : undefined;
  return {
    startsAt: nextStart.toISOString(),
    endsAt: nextEnd.toISOString(),
    teamId: input.team?.id ?? null,
    assignee: lead?.name || input.event.assignee,
    assigneeStaffId: lead?.id ?? input.event.assigneeStaffId ?? null,
    syncToGoogle: input.event.syncToGoogle ?? true,
  };
}

export function buildCrewWeekSummary(input: {
  teams: Team[];
  staff: StaffMember[];
  events: ScheduleEvent[];
  anchor: Date;
  capacityHours?: number;
}) {
  const days = weekDaysFrom(input.anchor).map((date) => localYmd(date));
  const lanes = buildDispatchLanes(input.teams, input.staff);
  return lanes.map((lane) => {
    const cells = days.map((day) =>
      crewCapacityForDay({
        teamId: lane.team?.id ?? null,
        day,
        events: input.events,
        staff: input.staff,
        teams: input.teams,
        capacityHours: input.capacityHours,
      }),
    );
    const scheduledHours = cells.reduce((sum, cell) => sum + cell.scheduledHours, 0);
    const capacityHours = cells.reduce((sum, cell) => sum + cell.capacityHours, 0);
    return {
      lane,
      cells,
      scheduledHours: Math.round(scheduledHours * 100) / 100,
      capacityHours,
      overloadedDays: cells.filter((cell) => cell.overloaded).length,
      openSlots: cells.filter((cell) => cell.eventIds.length === 0).length,
    };
  });
}
