import assert from "node:assert/strict";
import { displayNextStep, nextStepFor, nextStepWhen, openNextSteps, readNextStepFacts, type NextStepFacts } from "./next-steps.ts";

const fresh: NextStepFacts = {
  status: "precon",
  stage: "pursuing",
  contractValue: 0,
  contacted: false,
  texted: false,
  hasAppointment: false,
  inspected: false,
  hasDraft: false,
  hasSent: false,
  hasSigned: false,
  claimOpen: false,
  firstName: "Jane",
  address: "412 Maple St",
  code: "BJ111026-A",
};

const early = openNextSteps(fresh);
assert.deepEqual(
  early.map((step) => step.id),
  ["call", "text", "schedule"],
);
assert.equal(early[0]?.title, "Call Jane back within 5 minutes");
assert.match(early[1]?.prompt ?? "", /Text Jane/);
assert.match(early[2]?.prompt ?? "", /412 Maple St/);
assert.equal(early.some((step) => step.id === "estimate"), false);

assert.equal(nextStepFor({ ...fresh, contacted: true, texted: true })?.id, "schedule");

const booked = nextStepFor({ ...fresh, contacted: true, texted: true, hasAppointment: true });
assert.equal(booked?.id, "estimate");
assert.match(booked?.prompt ?? "", /BJ111026-A/);

const readyToSend = nextStepFor({ ...fresh, contacted: true, texted: true, hasAppointment: true, hasDraft: true });
assert.equal(readyToSend?.id, "send");
assert.equal(readyToSend?.column, null);

assert.equal(
  nextStepFor({ ...fresh, contacted: true, texted: true, inspected: true, hasSent: true })?.id,
  "follow_up",
);

const supplement = nextStepFor({
  ...fresh,
  contacted: true,
  texted: true,
  inspected: true,
  hasSent: true,
  claimOpen: true,
});
assert.equal(supplement?.id, "supplement");
assert.equal(supplement?.column, "supplementing");

const waiting = nextStepFor({
  ...fresh,
  stage: "supplementing",
  contacted: true,
  texted: true,
  inspected: true,
  hasSent: true,
  claimOpen: true,
});
assert.equal(waiting?.action, "Follow up");
assert.equal(waiting?.column, null);

assert.equal(
  nextStepFor({ ...fresh, hasSigned: true, claimOpen: true })?.stage,
  "awarded",
);

const start = nextStepFor({ ...fresh, stage: "awarded", contractValue: 618 });
assert.equal(start?.id, "production");
assert.equal(start?.column, "in_progress");
assert.equal(start?.title, "Start production");

assert.equal(nextStepFor({ status: "in_progress" })?.column, "punch");
assert.equal(nextStepFor({ status: "punch" })?.column, "complete");
assert.equal(nextStepFor({ status: "complete" })?.action, "");
assert.equal(nextStepFor({ status: "on_hold" })?.id, "resume");
assert.equal(nextStepFor({ stage: "lost", status: "on_hold" }), null);
assert.equal(nextStepFor({ stage: "unqualified" }), null);
assert.equal(nextStepFor({ status: "precon", stage: "pursuing" })?.id, "schedule");
assert.equal(nextStepFor({ ...fresh, stage: "inspection" })?.id, "estimate");
assert.equal(
  readNextStepFacts({
    job: { id: "job-insp", status: "precon", opportunityId: "opp-insp" },
    opportunity: { id: "opp-insp", stage: "inspection" },
  }).inspected,
  true,
);

const fromBook = readNextStepFacts({
  job: { id: "job-1", status: "precon", contractValue: 0, opportunityId: "opp-1", code: "BJ1" },
  opportunity: { id: "opp-1", stage: "pursuing", code: "BJ1" },
  estimates: [
    { jobId: "job-1", opportunityId: "opp-1", status: "draft", archivedAt: null, signatureImage: "" },
    { jobId: "other", opportunityId: "other", status: "sent" },
  ],
  events: [{ jobId: "job-1", opportunityId: "opp-1", startsAt: "2026-11-24T15:00:00.000Z" }],
  messages: [{ jobId: "job-1", opportunityId: "opp-1", direction: "outbound" }],
  activities: [{ entityType: "job", entityId: "job-1", type: "call" }],
  claimStatus: "supplementing",
  now: new Date("2026-11-23T15:00:00.000Z"),
  firstName: "Jane",
});
assert.equal(fromBook.contacted, true);
assert.equal(fromBook.texted, true);
assert.equal(fromBook.hasAppointment, true);
assert.equal(fromBook.hasDraft, true);
assert.equal(fromBook.claimOpen, true);
assert.equal(nextStepFor(fromBook)?.id, "send");

const released = readNextStepFacts({
  job: { id: "job-1", status: "precon", opportunityId: "opp-1" },
  opportunity: { id: "opp-1", stage: "bid_submitted" },
  estimates: [{ jobId: "job-1", opportunityId: "opp-1", status: "viewed" }],
  claimStatus: "approved",
});
assert.equal(released.claimOpen, false);
assert.equal(nextStepFor(released)?.id, "follow_up");

function atWeekday(day: number, hour: number, minute = 0) {
  const date = new Date(2026, 0, 1, hour, minute, 0, 0);
  while (date.getDay() !== day) date.setDate(date.getDate() + 1);
  date.setHours(hour, minute, 0, 0);
  return date;
}

const midday = atWeekday(2, 10, 0);
const justOpened = new Date(midday.getTime() - 60_000);
const freshCall = nextStepFor({ ...fresh, openedAt: justOpened.toISOString(), now: midday });
assert.equal(freshCall?.title, "Call Jane back within 5 minutes");
assert.equal(freshCall?.dueAt, new Date(justOpened.getTime() + 5 * 60_000).toISOString());
assert.equal(nextStepWhen(freshCall?.dueAt, midday), "Due in 4 min");

const lateOpened = new Date(midday.getTime() - 18 * 60_000);
const lateCall = nextStepFor({ ...fresh, openedAt: lateOpened.toISOString(), now: midday });
assert.equal(lateCall?.title, "Call Jane — 18 minutes since the lead");
assert.equal(nextStepWhen(lateCall?.dueAt, midday), "13 min late");

const beforeOpen = atWeekday(2, 7, 0);
const morningCall = nextStepFor({ ...fresh, openedAt: beforeOpen.toISOString(), now: beforeOpen });
assert.equal(morningCall?.title, "Call Jane back this morning");
assert.equal(nextStepWhen(morningCall?.dueAt, beforeOpen), "Due in 1 hour");

const saturday = atWeekday(6, 14, 0);
const afterHours = nextStepFor({ ...fresh, openedAt: saturday.toISOString(), now: saturday });
assert.match(afterHours?.title ?? "", /Monday morning/);
assert.equal(new Date(afterHours?.dueAt ?? "").getDay(), 1);
assert.equal(new Date(afterHours?.dueAt ?? "").getHours(), 8);

assert.equal(nextStepFor({ ...fresh, humanTouched: true })?.id, "schedule");
assert.equal(openNextSteps({ ...fresh, humanTouched: true }).some((step) => step.id === "call"), false);

const noted = readNextStepFacts({
  job: { id: "job-note", status: "precon", opportunityId: "opp-note" },
  opportunity: { id: "opp-note", stage: "pursuing", createdAt: midday.toISOString() },
  activities: [
    { entityType: "opportunity", entityId: "opp-note", type: "note", body: "Opened pursuit. Next step: Call back within 5 minutes." },
    { entityType: "job", entityId: "job-note", type: "note", body: "Job opened from the pipeline. Costs and receipts post to this job." },
    { entityType: "opportunity", entityId: "opp-note", type: "note", body: "Lead opened for Jane. Lead source: Website." },
  ],
  now: midday,
});
assert.equal(noted.humanTouched, false);
assert.equal(nextStepFor(noted)?.id, "call");

const worked = readNextStepFacts({
  job: { id: "job-note", status: "precon", opportunityId: "opp-note" },
  opportunity: { id: "opp-note", stage: "pursuing", createdAt: midday.toISOString() },
  activities: [
    { entityType: "opportunity", entityId: "opp-note", type: "note", body: "Opened pursuit. Next step: Call back within 5 minutes." },
    { entityType: "opportunity", entityId: "opp-note", type: "note", body: "Spoke with Jane about the south slope." },
  ],
  now: midday,
});
assert.equal(worked.humanTouched, true);
assert.equal(nextStepFor(worked)?.id, "schedule");

const photos = readNextStepFacts({
  job: { id: "job-photo", status: "precon", opportunityId: "opp-photo" },
  opportunity: { id: "opp-photo", stage: "pursuing" },
  photoCount: 3,
  now: midday,
});
assert.equal(photos.inspected, true);
assert.equal(nextStepFor(photos)?.id, "estimate");

const drafted = readNextStepFacts({
  job: { id: "job-draft", status: "precon", opportunityId: "opp-draft" },
  opportunity: { id: "opp-draft", stage: "pursuing" },
  estimates: [{ jobId: "job-draft", opportunityId: "opp-draft", status: "draft" }],
  now: midday,
});
assert.equal(nextStepFor(drafted)?.id, "send");

const sentOn = atWeekday(3, 15, 0);
const follow = nextStepFor({
  ...fresh,
  contacted: true,
  texted: true,
  inspected: true,
  hasSent: true,
  sentAt: sentOn.toISOString(),
  now: sentOn,
});
assert.equal(follow?.id, "follow_up");
const followDue = new Date(follow?.dueAt ?? "");
assert.equal(followDue.getDay(), 4);
assert.equal(followDue.getHours(), 15);

const production = nextStepFor({
  ...fresh,
  stage: "awarded",
  contractValue: 618,
  startDate: "2026-07-01",
  now: midday,
});
assert.equal(production?.id, "production");
assert.equal(new Date(production?.dueAt ?? "").getHours(), 8);
assert.equal(new Date(production?.dueAt ?? "").getDate(), 1);

assert.equal(displayNextStep("Call back within 5 minutes."), "");
assert.equal(displayNextStep("Walk Thursday"), "Walk Thursday");
assert.equal(displayNextStep("Cabinets land Thursday. Keep Nora off the old layout."), "");

console.log("next-steps.test.ts ok");
