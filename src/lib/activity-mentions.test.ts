import assert from "node:assert/strict";
import { activityMentionNotices, activityMentionedStaff } from "./activity-mentions.ts";
import type { Activity, Job, Opportunity, StaffMember } from "./types.ts";

function staff(id: string, name: string): StaffMember {
  return {
    id,
    name,
    initials: name
      .split(" ")
      .map((part) => part[0] ?? "")
      .join("")
      .slice(0, 2)
      .toUpperCase(),
    title: "PM",
    role: "project_manager",
    email: `${id}@example.com`,
    phone: "",
    locked: false,
  } as StaffMember;
}

function activity(partial: Partial<Activity> & Pick<Activity, "id" | "body">): Activity {
  return {
    entityType: "job",
    entityId: "job-1",
    type: "note",
    createdAt: "2026-12-08T12:00:00.000Z",
    author: "Brady Jones",
    authorStaffId: "brady",
    mentionedStaffIds: [],
    ...partial,
  };
}

const brady = staff("brady", "Brady Jones");
const mason = staff("mason", "Mason Reed");
const dustin = staff("dustin", "Dustin Cole");
const roster = [brady, mason, dustin];

const job = {
  id: "job-1",
  code: "BJ101426-A",
  name: "Jones – 545 Arrowwood",
} as Job;

const opportunity = {
  id: "opp-1",
  code: "L-22",
  name: "Smith lead",
} as Opportunity;

{
  const note = activity({
    id: "a1",
    body: "@Mason Reed can you check the ridge?",
    mentionedStaffIds: ["mason"],
  });
  const notices = activityMentionNotices({
    staff: mason,
    roster,
    activities: [note],
    jobs: [job],
    opportunities: [],
  });
  assert.equal(notices.length, 1);
  assert.equal(notices[0]?.title, "BJ101426-A · Jones – 545 Arrowwood");
  assert.match(notices[0]?.href ?? "", /job=job-1/);
  assert.match(notices[0]?.href ?? "", /#job-activity/);
  assert.match(notices[0]?.preview ?? "", /ridge/);
}

{
  const note = activity({
    id: "a2",
    body: "@Mason Reed please review",
    mentionedStaffIds: ["mason"],
  });
  const self = activityMentionNotices({
    staff: brady,
    roster,
    activities: [note],
    jobs: [job],
    opportunities: [],
  });
  assert.equal(self.length, 0, "author should not get a mention notice for their own note");
}

{
  const note = activity({
    id: "a3",
    body: "Ping @Dustin Cole",
    author: "Mason Reed",
    authorStaffId: "mason",
    mentionedStaffIds: [],
  });
  const notices = activityMentionNotices({
    staff: dustin,
    roster,
    activities: [note],
    jobs: [job],
    opportunities: [],
  });
  assert.equal(notices.length, 1, "body @mentions still notify when ids were not stored");
}

{
  const note = activity({
    id: "a4",
    entityType: "opportunity",
    entityId: "opp-1",
    body: "@Brady Jones",
    author: "Mason Reed",
    authorStaffId: "mason",
    mentionedStaffIds: ["brady"],
  });
  const notices = activityMentionNotices({
    staff: brady,
    roster,
    activities: [note],
    jobs: [],
    opportunities: [opportunity],
  });
  assert.equal(notices[0]?.href, "/opportunities/opp-1");
  assert.match(notices[0]?.title ?? "", /Smith lead/);
}

{
  const note = activity({
    id: "a5",
    body: "@Mason Reed and @Dustin Cole",
    mentionedStaffIds: ["mason", "dustin"],
  });
  const tagged = activityMentionedStaff(note, roster);
  assert.deepEqual(
    tagged.map((member) => member.id).sort(),
    ["dustin", "mason"],
  );
}

console.log("activity-mentions.test.ts: ok");
