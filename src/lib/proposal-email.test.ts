import assert from "node:assert/strict";
import { renderProposalEmailHtml, renderProposalEmailText } from "./proposal-email.ts";

const input = {
  company: "T Rock Roofing",
  customer: "Dana Alvarez",
  number: "E-1042",
  name: "100 Main St",
  url: "https://app.example.com/e/token",
  street: "100 Main St",
  city: "Plano",
  state: "TX",
  postalCode: "75074",
  validUntil: "2026-10-15",
};

const html = renderProposalEmailHtml(input);
const text = renderProposalEmailText(input);

assert.match(html, /Hi Dana, your proposal from T Rock Roofing is&nbsp;ready\./);
assert.doesNotMatch(html, /your roof proposal is/);
assert.match(html, /Project address/);
assert.match(html, /100 Main St/);
assert.match(html, /Plano, TX 75074/);
assert.match(html, /Valid through/);
assert.match(html, /Oct 15, 2026/);
assert.match(html, /Pricing locked until then/);
assert.match(html, /PROPOSAL #E-1042/i);
assert.match(html, /Review &amp; sign your proposal/);
assert.match(html, /Choose your option/);
assert.match(html, /Compare the packages and upgrades/);
assert.match(html, /Materials, labor, warranty/);
assert.match(html, /get your project on the calendar/);
assert.match(html, /border:2px solid #407bd9/);
assert.doesNotMatch(html, /Takes about two minutes\. No account or app required\./);

const custom = renderProposalEmailHtml({
  ...input,
  headline: "Hello Dana — your T Rock Roofing estimate is here.",
  intro: "Open the estimate when you are ready.",
  buttonLabel: "View estimate",
});
assert.match(custom, /Hello Dana — your T Rock Roofing estimate is here\./);
assert.match(custom, /Open the estimate when you are ready\./);
assert.match(custom, /View estimate/);
assert.doesNotMatch(custom, /your proposal from T Rock Roofing is/);
assert.match(html, /https:\/\/app\.example\.com\/e\/token/);
assert.doesNotMatch(html, />Scope</);
assert.doesNotMatch(html, /Restoration/);
assert.doesNotMatch(html, /\$/);

assert.match(text, /Hi Dana, your proposal from T Rock Roofing is ready\./);
assert.doesNotMatch(text, /your roof proposal is/);
assert.match(text, /Proposal #E-1042/);
assert.match(text, /Project address/);
assert.match(text, /100 Main St/);
assert.match(text, /Valid through/);
assert.match(text, /Pricing locked until then/);
assert.match(text, /Review & sign your proposal:/);
assert.match(text, /https:\/\/app\.example\.com\/e\/token/);
assert.doesNotMatch(text, /^Scope$/m);
assert.doesNotMatch(text, /Restoration/);
assert.doesNotMatch(text, /\$/);

const withManager = renderProposalEmailHtml({
  ...input,
  owner: {
    name: "Brady Jones",
    email: "bjones@trockcontracting.com",
    phone: "4699319867",
  },
});
assert.match(withManager, /Brady put this together for your project\./);
assert.match(withManager, /Questions about anything in the proposal\?/);
assert.match(withManager, /bjones@trockcontracting\.com/);
assert.match(
  renderProposalEmailText({ ...input, validUntil: null }),
  /See proposal/,
);
assert.doesNotMatch(renderProposalEmailText({ ...input, validUntil: null }), /Pricing locked/);

console.log("proposal-email.test.ts ok");
