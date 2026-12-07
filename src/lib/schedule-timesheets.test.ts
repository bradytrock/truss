import assert from "node:assert/strict";
import {
  canClockIn,
  canClockOut,
  clockInDraft,
  clockOutPatch,
  openTimesheetForStaff,
  suggestJobForClockIn,
  timesheetDurationHours,
  timesheetOverlaps,
} from "./schedule-timesheets.ts";
import type { ScheduleEvent, StaffMember } from "./types.ts";

const staff: StaffMember = {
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
};

const draft = clockInDraft({
  staffId: "alex",
  jobId: "job-1",
  at: new Date("2026-12-08T14:00:00.000Z"),
});
assert.equal(draft.clockOutAt, null);
assert.equal(draft.jobId, "job-1");

const open = {
  id: "ts-1",
  ...draft,
  createdAt: "2026-12-08T14:00:00.000Z",
};
assert.equal(canClockIn([open], "alex"), false);
assert.equal(canClockOut([open], "alex"), true);
assert.equal(openTimesheetForStaff([open], "alex")?.id, "ts-1");

const closed = { ...open, clockOutAt: "2026-12-08T18:00:00.000Z" };
assert.equal(timesheetDurationHours(closed), 4);
assert.deepEqual(clockOutPatch(open, new Date("2026-12-08T18:00:00.000Z")), {
  clockOutAt: "2026-12-08T18:00:00.000Z",
});

assert.throws(() => clockOutPatch(open, new Date("2026-12-08T13:00:00.000Z")));

const overlap = timesheetOverlaps(
  [closed],
  {
    id: "ts-2",
    staffId: "alex",
    clockInAt: "2026-12-08T17:00:00.000Z",
    clockOutAt: "2026-12-08T19:00:00.000Z",
  },
);
assert.equal(overlap.length, 1);

const events: ScheduleEvent[] = [
  {
    id: "evt-1",
    title: "Install",
    kind: "production",
    startsAt: "2026-12-08T13:00:00.000Z",
    endsAt: "2026-12-08T21:00:00.000Z",
    location: "",
    assignee: "Alex Rivera",
    assigneeStaffId: "alex",
    opportunityId: null,
    jobId: "job-1",
    clientId: null,
    notes: "",
  },
];
const suggested = suggestJobForClockIn({
  staff,
  events,
  now: new Date("2026-12-08T15:00:00.000Z"),
});
assert.equal(suggested?.jobId, "job-1");

console.log("schedule-timesheets.test.ts: ok");
