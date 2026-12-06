import assert from "node:assert/strict";
import {
  fileMentionDocumentName,
  fileMentionEmailSubject,
  fileMentionEmailText,
  fileMentionIdsForSend,
  fileMentionJobLine,
  fileMentionPath,
  fileMentionRecipients,
  formatMentionedAt,
  parseFileMentionEmailRequest,
  personInitials,
  renderFileMentionEmailHtml,
  safeMentionUrl,
} from "./file-mention-email.ts";

const sample = {
  companyName: "T-Rock Roofing",
  recipientName: "Brady Cole",
  authorName: "Dustin Cole",
  authorInitials: "DC",
  fileName: "Roof Inspection Report.pdf",
  jobName: "Henderson Residence",
  jobCode: "DC091626-B",
  commentBody:
    "@Brady can you double-check the ridge vent count on page 3 before we send this to the adjuster? I think we are short 2 sections.",
  commentedAt: "2026-12-03T20:14:00.000Z",
  timeZone: "America/Chicago",
  fileUrl: "https://crmtrock.com/jobs/DC091626-B/files/123",
  settingsUrl: "https://crmtrock.com/settings/notifications",
};

assert.equal(formatMentionedAt(sample.commentedAt, sample.timeZone), "Dec 3, 2026 at 2:14 PM");
assert.equal(formatMentionedAt("not-a-date", "America/Chicago"), "");
assert.match(formatMentionedAt(sample.commentedAt, "Not/AZone"), /Dec 3, 2026 at /);
assert.equal(personInitials("Dustin Cole"), "DC");
assert.equal(personInitials("Dustin Cole", "dc"), "DC");
assert.equal(fileMentionJobLine("Henderson Residence", "DC091626-B"), "Henderson Residence · DC091626-B");
assert.equal(fileMentionJobLine("  ", "DC091626-B"), "DC091626-B");

assert.equal(
  fileMentionEmailSubject({ authorName: "Dustin Cole", fileName: "Roof Inspection Report.pdf" }),
  "Dustin Cole mentioned you on Roof Inspection Report.pdf",
);
assert.equal(
  fileMentionDocumentName({
    kind: "expense",
    vendor: "ABC Supply",
    receiptPath: "jobs/8f3c2a1b-1111-4111-8111-abcdefabcdef-Roof Inspection Report.pdf",
  }),
  "Roof Inspection Report.pdf",
);
assert.equal(
  fileMentionDocumentName({ kind: "invoice", number: "1042", name: "Progress draw" }),
  "Invoice 1042",
);
assert.equal(
  fileMentionDocumentName({ kind: "expense", vendor: "ABC Supply", receiptPath: "jobs/file" }),
  "ABC Supply",
);
assert.equal(fileMentionDocumentName({ kind: "payment", reference: "4412" }), "Payment 4412");

assert.equal(
  fileMentionPath({ jobId: "job 1", kind: "invoice", recordId: "inv 9" }),
  "/jobs?job=job%201&tab=files&doc=invoice%3Ainv%209",
);
assert.equal(fileMentionPath({ kind: "expense", recordId: "exp-1" }), "/accounting?tab=expenses&expense=exp-1");

assert.equal(safeMentionUrl("javascript:alert(1)"), "");
assert.equal(safeMentionUrl("https://crmtrock.com/jobs/1"), "https://crmtrock.com/jobs/1");

const html = renderFileMentionEmailHtml({
  ...sample,
  authorName: "Dustin <Cole>",
  commentBody: sample.commentBody + "\n<script>alert(1)</script>",
});
assert.match(html, /YOU WERE MENTIONED/i);
assert.match(html, /Hi, Brady/);
assert.match(html, /Dustin &lt;Cole&gt;/);
assert.match(html, /Roof Inspection Report\.pdf/);
assert.match(html, /Henderson Residence/);
assert.match(html, /DC091626-B/);
assert.match(html, /double-check the ridge vent count/);
assert.match(html, /View file &amp; reply/);
assert.match(html, /https:\/\/crmtrock\.com\/jobs\/DC091626-B\/files\/123/);
assert.match(html, /Manage notification settings/);
assert.match(html, /TheRoofingCRM/);
assert.match(html, />DC</);
assert.doesNotMatch(html, /<script>/);
assert.doesNotMatch(html, /javascript:/);
const poisoned = renderFileMentionEmailHtml({
  ...sample,
  fileIconUrl: "javascript:alert(1)",
  logoUrl: "javascript:alert(2)",
});
assert.doesNotMatch(poisoned, /javascript:/);
assert.match(poisoned, />PDF</);

const text = fileMentionEmailText(sample);
assert.match(text, /Hi, Brady/);
assert.match(text, /Dustin Cole has left a comment on a file for you/);
assert.match(text, /Dec 3, 2026 at 2:14 PM/);
assert.match(text, /https:\/\/crmtrock\.com\/settings\/notifications/);

const custom = renderFileMentionEmailHtml({
  ...sample,
  headline: "Brady, accounting needs you",
  intro: "Please check page 3.",
  button: "Open the file",
});
assert.match(custom, /Brady, accounting needs you/);
assert.match(custom, /Please check page 3\./);
assert.match(custom, /Open the file/);
assert.doesNotMatch(custom, /has left a comment on a file for you/);

const staff = [
  { id: "brady", name: "Brady Cole", email: "brady@trock.test", initials: "BC", timeZone: "America/Chicago" },
  { id: "dustin", name: "Dustin Cole", email: "dustin@trock.test", initials: "DC" },
  { id: "books", name: "Avery Lane", email: "books@trock.test", locked: true },
  { id: "blank", name: "No Mail", email: "not-an-email" },
  { id: "dup", name: "Brady Again", email: "Brady@trock.test" },
];
assert.deepEqual(
  fileMentionRecipients({ mentionedIds: ["brady", "dustin", "books", "blank", "dup", "missing"], authorStaffId: "dustin", staff }).map(
    (member) => member.id,
  ),
  ["brady"],
);

assert.deepEqual(
  fileMentionIdsForSend({
    storedIds: ["brady"],
    clientIds: ["books", "brady"],
    authorStaffId: "dustin",
    actorStaffId: "dustin",
  }),
  ["brady"],
);
assert.deepEqual(
  fileMentionIdsForSend({
    storedIds: [],
    clientIds: ["brady"],
    authorStaffId: "dustin",
    actorStaffId: "someone-else",
  }),
  [],
);
assert.deepEqual(
  fileMentionIdsForSend({
    storedIds: [],
    clientIds: ["brady", "brady"],
    authorStaffId: "dustin",
    actorStaffId: "dustin",
  }),
  ["brady"],
);

assert.deepEqual(parseFileMentionEmailRequest({ commentId: " c1 ", mentionedStaffIds: ["a", "a", 3, ""] }), {
  commentId: "c1",
  mentionedStaffIds: ["a"],
});

console.log("file-mention-email.test.ts ok");
