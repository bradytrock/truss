import assert from "node:assert/strict";
import {
  activityMentionEmailSubject,
  activityMentionEmailText,
  activityMentionIdsForSend,
  activityMentionPath,
  activityMentionRecipients,
  parseActivityMentionEmailRequest,
  renderActivityMentionEmailHtml,
} from "./activity-mention-email.ts";

assert.equal(
  activityMentionPath({ entityType: "job", entityId: "job 1" }),
  "/jobs?job=job%201#job-activity",
);
assert.equal(activityMentionPath({ entityType: "opportunity", entityId: "opp-1" }), "/opportunities/opp-1");
assert.equal(activityMentionPath({ entityType: "client", entityId: "c-1" }), "/clients/c-1");

assert.deepEqual(parseActivityMentionEmailRequest({ activityId: " a1 ", mentionedStaffIds: ["x", "x", ""] }), {
  activityId: "a1",
  mentionedStaffIds: ["x"],
});

assert.deepEqual(
  activityMentionIdsForSend({
    storedIds: ["mason"],
    clientIds: ["ignored"],
    authorStaffId: "brady",
    actorStaffId: "brady",
  }),
  ["mason"],
);

assert.deepEqual(
  activityMentionRecipients({
    mentionedIds: ["brady", "mason", "ghost"],
    authorStaffId: "brady",
    staff: [
      { id: "brady", name: "Brady", email: "brady@example.com" },
      { id: "mason", name: "Mason", email: "mason@example.com" },
    ],
  }).map((member) => member.id),
  ["mason"],
  "author is never emailed",
);

const sample = {
  companyName: "T Rock Roofing",
  recipientName: "Mason Reed",
  authorName: "Brady Jones",
  authorInitials: "BJ",
  recordName: "BJ101426-A · Jones residence",
  jobName: "Jones residence",
  jobCode: "BJ101426-A",
  commentBody: "@Mason Reed can you look at this note?",
  commentedAt: "2026-12-08T18:00:00.000Z",
  timeZone: "America/Chicago",
  activityUrl: "https://crmtrock.com/jobs?job=job-1#job-activity",
  settingsUrl: "https://crmtrock.com/settings/notifications",
};

assert.equal(
  activityMentionEmailSubject({ authorName: "Brady Jones", recordName: sample.recordName }),
  "Brady Jones mentioned you on BJ101426-A · Jones residence",
);

const text = activityMentionEmailText(sample);
assert.match(text, /Hi, Mason/);
assert.match(text, /tagged you on an activity note/);
assert.match(text, /BJ101426-A/);
assert.match(text, /crmtrock\.com\/jobs\?job=job-1#job-activity/);

const html = renderActivityMentionEmailHtml({
  ...sample,
  authorName: "Brady <Jones>",
  commentBody: sample.commentBody + "\n<script>alert(1)</script>",
});
assert.match(html, /YOU WERE MENTIONED/i);
assert.match(html, /Brady &lt;Jones&gt;/);
assert.match(html, /View activity/);
assert.doesNotMatch(html, /<script>/);

console.log("activity-mention-email.test.ts: ok");
