import assert from "node:assert/strict";
import {
  customerReminderCopy,
  dueCustomerReminders,
  markRemindedPatch,
} from "./schedule-reminders.ts";
import type { ScheduleEvent } from "./types.ts";

const event: ScheduleEvent = {
  id: "evt-1",
  title: "Final inspection",
  kind: "inspection",
  startsAt: "2026-12-09T15:00:00.000Z",
  endsAt: "2026-12-09T16:00:00.000Z",
  location: "12 Oak St",
  assignee: "Alex",
  opportunityId: null,
  jobId: "job-1",
  clientId: "client-1",
  notes: "",
  reminderHoursBefore: 24,
  customerRemindedAt: null,
};

const copy = customerReminderCopy(event);
assert.match(copy, /Final inspection/);
assert.match(copy, /12 Oak St/);

const due = dueCustomerReminders({
  events: [event],
  now: new Date("2026-12-08T15:00:00.000Z"),
  lookAheadMinutes: 30,
});
assert.equal(due.length, 1);
assert.equal(due[0]?.event.id, "evt-1");

const notYet = dueCustomerReminders({
  events: [event],
  now: new Date("2026-12-07T15:00:00.000Z"),
  lookAheadMinutes: 30,
});
assert.equal(notYet.length, 0);

const already = dueCustomerReminders({
  events: [{ ...event, customerRemindedAt: "2026-12-08T14:00:00.000Z" }],
  now: new Date("2026-12-08T15:00:00.000Z"),
});
assert.equal(already.length, 0);

assert.ok(markRemindedPatch(new Date("2026-12-08T15:00:00.000Z")).customerRemindedAt);

console.log("schedule-reminders.test.ts: ok");
