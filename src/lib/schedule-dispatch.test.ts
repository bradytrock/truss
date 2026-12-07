import assert from "node:assert/strict";
import {
  buildCrewWeekSummary,
  buildDispatchLanes,
  crewCapacityForDay,
  draftDispatchAssignment,
  findScheduleConflicts,
  moveEventToLaneDay,
  resolveEventTeamId,
  unscheduledDispatchJobs,
} from "./schedule-dispatch.ts";
import type { Job, ScheduleEvent, StaffMember, Team } from "./types.ts";

const teams: Team[] = [
  { id: "crew-a", name: "Crew A", leadStaffId: "alex" },
  { id: "crew-b", name: "Crew B", leadStaffId: "priya" },
];

const staff: StaffMember[] = [
  {
    id: "alex",
    name: "Alex Rivera",
    title: "Lead",
    role: "superintendent",
    teamId: "crew-a",
    initials: "AR",
    email: "alex@example.com",
    phone: "",
    cardSlug: "alex.rivera",
    emailSignature: "",
    locked: false,
    restricted: false,
    inviteExpiresAt: null,
    inviteToken: null,
  },
  {
    id: "priya",
    name: "Priya Shah",
    title: "Lead",
    role: "superintendent",
    teamId: "crew-b",
    initials: "PS",
    email: "priya@example.com",
    phone: "",
    cardSlug: "priya.shah",
    emailSignature: "",
    locked: false,
    restricted: false,
    inviteExpiresAt: null,
    inviteToken: null,
  },
];

const job = {
  id: "job-1",
  code: "J-100",
  opportunityId: null,
  name: "Miller roof",
  clientId: "client-1",
  primaryContactId: null,
  status: "precon",
  contractValue: 12000,
  startDate: "2026-12-01",
  substantialCompletion: null,
  superintendent: "",
  projectManager: "",
  location: "12 Oak St",
  ownerStaffId: "alex",
  description: "",
  tags: [],
  street: "12 Oak St",
  city: "Austin",
  state: "TX",
  postalCode: "78701",
  salesRep: "",
  assigned: [],
  subcontractorIds: [],
  relatedContactIds: [],
  customFields: [],
  projectType: "roofing",
  market: "residential",
  trades: ["roofing"],
  leadSource: "",
  primaryPhotoId: null,
  deletedAt: null,
  deletedReason: "",
  deletedBy: "",
} as Job;

const baseEvent = (overrides: Partial<ScheduleEvent> = {}): ScheduleEvent => ({
  id: "evt-1",
  title: "Install day",
  kind: "production",
  startsAt: "2026-12-08T14:00:00.000Z",
  endsAt: "2026-12-08T22:00:00.000Z",
  location: "12 Oak St",
  assignee: "Alex Rivera",
  assigneeStaffId: "alex",
  teamId: "crew-a",
  opportunityId: null,
  jobId: "job-1",
  clientId: "client-1",
  notes: "",
  ...overrides,
});

assert.equal(buildDispatchLanes(teams, staff).length, 3);
assert.equal(buildDispatchLanes(teams, staff).at(-1)?.key, "unassigned");

assert.equal(resolveEventTeamId(baseEvent(), staff, teams), "crew-a");
assert.equal(
  resolveEventTeamId(baseEvent({ teamId: null, assigneeStaffId: null }), staff, teams),
  "crew-a",
);

const capacity = crewCapacityForDay({
  teamId: "crew-a",
  day: "2026-12-08",
  events: [baseEvent()],
  staff,
  teams,
  capacityHours: 8,
});
assert.equal(capacity.scheduledHours, 8);
assert.equal(capacity.overloaded, false);

const overloaded = crewCapacityForDay({
  teamId: "crew-a",
  day: "2026-12-08",
  events: [
    baseEvent(),
    baseEvent({
      id: "evt-2",
      startsAt: "2026-12-08T15:00:00.000Z",
      endsAt: "2026-12-08T19:00:00.000Z",
    }),
  ],
  staff,
  teams,
  capacityHours: 8,
});
assert.equal(overloaded.overloaded, true);

const conflicts = findScheduleConflicts(
  [
    baseEvent(),
    baseEvent({
      id: "evt-2",
      title: "Overlap",
      startsAt: "2026-12-08T18:00:00.000Z",
      endsAt: "2026-12-08T20:00:00.000Z",
    }),
  ],
  staff,
);
assert.equal(conflicts.length, 1);
assert.equal(conflicts[0]?.otherEventId, "evt-2");

const openJobs = unscheduledDispatchJobs({
  jobs: [job, { ...job, id: "job-2", deletedAt: "2026-12-01T00:00:00.000Z" }],
  events: [baseEvent({ startsAt: "2026-11-01T14:00:00.000Z", endsAt: "2026-11-01T22:00:00.000Z" })],
  now: new Date("2026-12-07T12:00:00.000Z"),
});
assert.deepEqual(
  openJobs.map((item) => item.id),
  ["job-1"],
);

const draft = draftDispatchAssignment({
  job,
  day: "2026-12-09",
  team: teams[0]!,
  staff,
  kind: "repair",
});
assert.equal(draft.kind, "repair");
assert.equal(draft.teamId, "crew-a");
assert.equal(draft.assigneeStaffId, "alex");
assert.equal(draft.syncToGoogle, true);

const moved = moveEventToLaneDay({
  event: baseEvent(),
  day: "2026-12-10",
  team: teams[1]!,
  staff,
});
assert.equal(moved.teamId, "crew-b");
assert.equal(moved.assigneeStaffId, "priya");
assert.ok(moved.startsAt?.startsWith("2026-12-10"));

const summary = buildCrewWeekSummary({
  teams,
  staff,
  events: [baseEvent()],
  anchor: new Date("2026-12-08T12:00:00"),
});
assert.equal(summary.length, 3);
assert.ok(summary.some((row) => row.lane.key === "crew-a" && row.scheduledHours === 8));

console.log("schedule-dispatch.test.ts: ok");
