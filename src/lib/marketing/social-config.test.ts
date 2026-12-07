import assert from "node:assert/strict";
import {
  isMetaConfigured,
  metaAppId,
  socialConfigStatus,
  socialIntegrationNeeds,
} from "./social-config.ts";
import { marketingTrackPath, safeAttributionDestination, summarizeAttributions } from "./attribution.ts";

assert.equal(typeof metaAppId(), "string");
assert.equal(typeof isMetaConfigured(), "boolean");

const needs = socialIntegrationNeeds({ googleOAuthConfigured: false, metaConfigured: false });
assert.ok(needs.some((item) => item.key === "META_APP_ID"));
assert.ok(needs.some((item) => item.key === "GOOGLE_CLIENT_ID"));
assert.ok(needs.some((item) => item.key === "meta_review"));

const ready = socialConfigStatus(true);
assert.equal(ready.googleConfigured, true);
assert.ok(Array.isArray(ready.needs));

assert.equal(marketingTrackPath("abc123token"), "/api/marketing/r/abc123token");
assert.equal(
  marketingTrackPath("abc123token", "https://example.com/card"),
  "/api/marketing/r/abc123token?to=https%3A%2F%2Fexample.com%2Fcard",
);

assert.equal(
  safeAttributionDestination("https://crmtrock.com/c/brady", "https://crmtrock.com"),
  "https://crmtrock.com/c/brady",
);
assert.equal(
  safeAttributionDestination("javascript:alert(1)", "https://crmtrock.com"),
  "https://crmtrock.com",
);
assert.equal(
  safeAttributionDestination("/c/brady", "https://crmtrock.com"),
  "https://crmtrock.com/c/brady",
);

const summary = summarizeAttributions([
  { kind: "click" },
  { kind: "click" },
  { kind: "lead" },
  { kind: "cta" },
  { kind: "view" },
]);
assert.equal(summary.clicks, 3);
assert.equal(summary.leads, 1);
assert.equal(summary.ctas, 1);

console.log("marketing social-config + attribution tests passed");
