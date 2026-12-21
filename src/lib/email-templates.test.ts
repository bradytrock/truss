import assert from "node:assert/strict";
import {
  ESTIMATE_EMAIL_BUTTON,
  ESTIMATE_EMAIL_INTRO,
  clearEmailTemplate,
  emailTemplateFieldValue,
  emailTemplateHasOverride,
  estimateEmailHeadline,
  estimateManagerLine,
  parseEmailTemplates,
  resolveSystemEmail,
  systemEmailText,
  updateEmailTemplateDraft,
} from "./email-templates.ts";

const stored = parseEmailTemplates({
  estimate: { headline: "Hi {{name}}, {{company}} sent your estimate." },
  ignored: { subject: "nope" },
  invite: { subject: "   " },
});

assert.equal(stored.estimate?.headline, "Hi {{name}}, {{company}} sent your estimate.");
assert.equal(stored.invite, undefined);
assert.equal(emailTemplateHasOverride(stored, "estimate"), true);
assert.equal(emailTemplateHasOverride(stored, "invoice"), false);

const resolved = resolveSystemEmail("estimate", stored, {
  name: "Dana",
  company: "T Rock Roofing",
  addressClause: " for 100 Main St",
  managerLine: "",
});
assert.equal(resolved.headline, "Hi Dana, T Rock Roofing sent your estimate.");
assert.equal(resolved.subject, "Your Proposal from T Rock Roofing for 100 Main St");
assert.equal(resolved.button, ESTIMATE_EMAIL_BUTTON);
assert.equal(resolved.message, ESTIMATE_EMAIL_INTRO);

const defaults = resolveSystemEmail("estimate", {}, {
  name: "Dana",
  company: "T Rock Roofing",
  addressClause: "",
  managerLine: estimateManagerLine("Alex"),
});
assert.equal(defaults.headline, estimateEmailHeadline("Dana", "T Rock Roofing"));
assert.equal(defaults.subject, "Your Proposal from T Rock Roofing");
assert.equal(defaults.message, `${estimateManagerLine("Alex")}${ESTIMATE_EMAIL_INTRO}`);
assert.match(defaults.message, /^Alex put this together for your project\./);

assert.equal(
  emailTemplateFieldValue(stored, "estimate", "button"),
  ESTIMATE_EMAIL_BUTTON,
);
const edited = updateEmailTemplateDraft(stored, "invoice", "button", "Open invoice");
assert.equal(edited.invoice?.button, "Open invoice");
const reset = updateEmailTemplateDraft(edited, "invoice", "button", "View invoice");
assert.equal(reset.invoice, undefined);
assert.deepEqual(clearEmailTemplate(stored, "estimate"), {});
assert.equal(
  systemEmailText({ headline: "Hi Dana,", message: "Your estimate is ready.", url: "https://example.com/e" }),
  "Hi Dana,\n\nYour estimate is ready.\n\nhttps://example.com/e",
);
assert.equal(systemEmailText({ message: "Details only." }), "Details only.");

console.log("email-templates.test.ts ok");
