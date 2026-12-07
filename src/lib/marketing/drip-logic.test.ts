import assert from "node:assert/strict";
import { MARKETING_DRIP_SEEDS, REVIEW_ASK_TEMPLATE } from "./templates.ts";
import { applyMarketingMerge, emptyMarketingMerge } from "./merge.ts";

assert.ok(MARKETING_DRIP_SEEDS.length >= 4);
assert.ok(MARKETING_DRIP_SEEDS.every((drip) => drip.id.startsWith("drip-")));
assert.ok(MARKETING_DRIP_SEEDS.some((drip) => drip.channel === "email"));
assert.ok(MARKETING_DRIP_SEEDS.some((drip) => drip.channel === "sms"));

const merge = emptyMarketingMerge();
merge.contactName = "Sam";
merge.companyName = "Trock";
merge.staffName = "Brady";
merge.reviewUrl = "https://g.page/r/test";

const ask = applyMarketingMerge(REVIEW_ASK_TEMPLATE, merge);
assert.ok(ask.includes("Sam"));
assert.ok(ask.includes("Brady"));
assert.ok(ask.includes("Trock"));
assert.ok(ask.includes("https://g.page/r/test"));
assert.equal(ask.includes("{{"), false);

const realtor = MARKETING_DRIP_SEEDS.find((drip) => drip.id === "drip-realtor-intro");
assert.ok(realtor);
const body = applyMarketingMerge(realtor!.body, {
  ...merge,
  partnerName: "Alex",
  staffCardUrl: "https://crmtrock.com/c/brady",
  staffPhone: "555-0100",
});
assert.ok(body.includes("Alex"));
assert.ok(body.includes("https://crmtrock.com/c/brady"));

console.log("drip-logic tests passed");
