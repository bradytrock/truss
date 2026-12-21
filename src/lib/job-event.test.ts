import assert from "node:assert/strict";
import {
  buildJobEvent,
  defaultJobEventSlot,
  eventCalendarLine,
  eventsOnJob,
  jobEventAssignees,
  jobEventTitle,
  placedCalendarLine,
  removedCalendarLine,
  splitJobEvents,
  updatedCalendarLine,
} from "./job-event.ts";
import type { ScheduleEvent } from "./types.ts";

const job = {
  id: "job-1",
  name: "Whitfield roof",
  opportunityId: "opp-1",
  clientId: "client-1",
  street: "410 Shady Oaks Ln",
  city: "Trinidad",
  state: "TX",
  postalCode: "75163",
  location: "",
};

assert.equal(jobEventTitle("production", "Whitfield roof"), "Install · Whitfield roof");
assert.equal(jobEventTitle("repair", "  "), "Repair");

const beforeStart = new Date(2026, 11, 13, 7, 30, 0);
assert.deepEqual(defaultJobEventSlot(beforeStart, "production"), {
  date: "2026-12-13",
  start: "08:00",
  end: "16:00",
});
const afterStart = new Date(2026, 11, 13, 15, 0, 0);
assert.deepEqual(defaultJobEventSlot(afterStart, "repair"), {
  date: "2026-12-14",
  start: "08:00",
  end: "12:00",
});

const draft = buildJobEvent({
  job,
  kind: "production",
  title: "",
  date: "2026-12-16",
  start: "08:00",
  end: "16:00",
  location: "",
  notes: "Gate code 4412",
  assigneeName: "Alex Rivera",
  assigneeStaffId: "alex",
  teamId: "crew-a",
});
assert.ok(draft);
assert.equal(draft.title, "Install · Whitfield roof");
assert.equal(draft.jobId, "job-1");
assert.equal(draft.assignee, "Alex Rivera");
assert.equal(draft.assigneeStaffId, "alex");
assert.equal(draft.teamId, "crew-a");
assert.equal(draft.opportunityId, "opp-1");
assert.equal(draft.clientId, "client-1");
assert.equal(draft.notes, "Gate code 4412");
assert.equal(draft.syncToGoogle, true);
assert.match(draft.location, /410 Shady Oaks Ln/);
assert.equal(new Date(draft.startsAt).getHours(), 8);
assert.equal(new Date(draft.endsAt).getHours(), 16);

const repair = buildJobEvent({
  job,
  kind: "repair",
  title: "Leak at the chimney",
  date: "2026-12-16",
  start: "08:00",
  end: "12:00",
  location: "410 Shady Oaks Ln",
  notes: "",
  assigneeName: "Alex Rivera",
  assigneeStaffId: "alex",
  teamId: null,
});
assert.equal(repair?.kind, "repair");
assert.equal(repair?.title, "Leak at the chimney");
assert.equal(repair?.syncToGoogle, true);

const meeting = buildJobEvent({
  job,
  kind: "meeting",
  title: "Owner meeting",
  date: "2026-12-16",
  start: "09:00",
  end: "10:00",
  location: "Office",
  notes: "",
  assigneeName: "Alex Rivera",
  assigneeStaffId: "alex",
  teamId: null,
});
assert.equal(meeting?.syncToGoogle, false);
assert.equal(meeting?.jobId, "job-1");

assert.equal(
  buildJobEvent({
    job,
    kind: "repair",
    title: "Repair",
    date: "2026-12-16",
    start: "12:00",
    end: "08:00",
    location: "",
    notes: "",
    assigneeName: "Alex Rivera",
    assigneeStaffId: "alex",
    teamId: null,
  }),
  null,
);

assert.equal(eventCalendarLine("Alex Rivera", "Alex Rivera"), "On your calendar and this job's calendar.");
assert.equal(eventCalendarLine("Priya Shah", "Alex Rivera"), "On Priya Shah's calendar and this job's calendar.");
assert.equal(
  placedCalendarLine("production", "Alex Rivera", "Alex Rivera"),
  "Install is on your calendar and this job's calendar.",
);
assert.equal(
  updatedCalendarLine("Priya Shah", "Alex Rivera"),
  "Updated on Priya Shah's calendar and this job's calendar.",
);
assert.equal(
  removedCalendarLine("Alex Rivera", "Alex Rivera"),
  "Removed from your calendar and this job's calendar.",
);

const people = jobEventAssignees({
  staff: [
    { id: "priya", name: "Priya Shah", teamId: "crew-b", locked: false },
    { id: "alex", name: "Alex Rivera", teamId: "crew-a", locked: false },
    { id: "old", name: "Old Hand", teamId: null, locked: true },
  ],
  viewerName: "Alex Rivera",
  viewerStaffId: "alex",
});
assert.deepEqual(
  people.map((person) => person.name),
  ["Alex Rivera", "Priya Shah"],
);

function visit(partial: Partial<ScheduleEvent> & Pick<ScheduleEvent, "id" | "startsAt" | "endsAt">): ScheduleEvent {
  return {
    title: partial.id,
    kind: "repair",
    location: "",
    assignee: "Alex Rivera",
    jobId: "job-1",
    opportunityId: null,
    clientId: null,
    notes: "",
    ...partial,
  };
}

const listed = eventsOnJob(
  [
    visit({ id: "later", startsAt: "2026-12-18T15:00:00.000Z", endsAt: "2026-12-18T17:00:00.000Z" }),
    visit({ id: "other", jobId: "job-2", startsAt: "2026-12-16T15:00:00.000Z", endsAt: "2026-12-16T16:00:00.000Z" }),
    visit({ id: "sooner", startsAt: "2026-12-16T15:00:00.000Z", endsAt: "2026-12-16T17:00:00.000Z" }),
  ],
  "job-1",
);
assert.deepEqual(
  listed.map((item) => item.id),
  ["sooner", "later"],
);

const now = new Date(2026, 11, 17, 12, 0, 0);
const split = splitJobEvents(
  [
    visit({ id: "past", startsAt: "2026-12-10T15:00:00.000Z", endsAt: "2026-12-10T17:00:00.000Z" }),
    visit({ id: "today", startsAt: "2026-12-17T18:00:00.000Z", endsAt: "2026-12-17T20:00:00.000Z" }),
  ],
  now,
);
assert.deepEqual(
  split.upcoming.map((item) => item.id),
  ["today"],
);
assert.deepEqual(
  split.earlier.map((item) => item.id),
  ["past"],
);

console.log("job-event.test.ts ok");
