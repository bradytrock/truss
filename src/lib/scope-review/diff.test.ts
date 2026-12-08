import assert from "node:assert/strict";
import { buildShouldBeScope, defaultScopeRules, emptyMeasurements, parseScopeRules } from "./rules.ts";
import { compareScope, gapSummary, priceQuantity, reconcileRevision, sanitizeJustification } from "./diff.ts";
import { parseCarrierScopeLines } from "./parse.ts";
import type { CarrierScopeLine, ScopeRule } from "./types.ts";

let n = 0;
const ids = () => `g${++n}`;

const measured = emptyMeasurements({
  squares: 28,
  wastePercent: 15,
  pitchRise: 4,
  stories: 1,
  eaveLf: 120,
  rakeLf: 80,
  valleyLf: 0,
  tearOffLayers: 1,
  pipeJacks: 0,
  vents: 0,
});

function rulesWith(patch: Partial<ScopeRule> & { key: ScopeRule["key"] }) {
  return parseScopeRules([patch]);
}

const shouldBe = buildShouldBeScope(measured, rulesWith({ key: "field_shingles", companyPrice: 450 }));
const carrier: CarrierScopeLine[] = [
  {
    id: "c1",
    code: "RFG|300",
    description: "Laminate composition shingles",
    quantity: 30,
    unit: "SQ",
    unitPrice: 400,
    total: 12000,
    rcv: 12000,
    acv: 10000,
    depreciation: 2000,
    op: false,
  },
  {
    id: "c2",
    code: "RFG|240",
    description: "3-tab composition shingles",
    quantity: 28,
    unit: "SQ",
    unitPrice: 180,
    total: 5040,
    rcv: 5040,
    acv: 4000,
    depreciation: 1040,
    op: false,
  },
];

const short = compareScope({
  shouldBe: buildShouldBeScope(measured, defaultScopeRules()),
  carrierLines: [carrier[0]!],
  idFactory: ids,
});
const field = short.find((item) => item.ruleKey === "field_shingles");
assert.equal(field?.flag, "short");
assert.equal(field?.requestedQty, 2.2);
assert.equal(field?.unitPrice, 400);
assert.equal(field?.priceSource, "carrier");
assert.equal(field?.requestedAmount, 880);
assert.equal(field?.included, true);

const drip = short.find((item) => item.ruleKey === "drip_edge");
assert.equal(drip?.flag, "missing");
assert.equal(drip?.priceSource, "blank");
assert.equal(drip?.requestedAmount, null);
assert.match(drip?.justification ?? "", /not on the carrier scope/i);
assert.doesNotMatch(drip?.justification ?? "", /negotiat/i);

const pricedDripRules = rulesWith({ key: "drip_edge", companyPrice: 2.25 });
const priced = compareScope({
  shouldBe: buildShouldBeScope(measured, pricedDripRules),
  carrierLines: [],
  idFactory: ids,
});
const dripPriced = priced.find((item) => item.ruleKey === "drip_edge");
assert.equal(dripPriced?.priceSource, "company");
assert.equal(dripPriced?.requestedAmount, 450);

const wrong = compareScope({
  shouldBe,
  carrierLines: [carrier[1]!],
  idFactory: ids,
});
const grade = wrong.find((item) => item.ruleKey === "field_shingles");
assert.equal(grade?.flag, "wrong_material");
assert.equal(grade?.priceSource, "company");
assert.equal(grade?.unitPrice, 450);
assert.equal(grade?.requestedAmount, 14490);
assert.notEqual(grade?.unitPrice, 180);

const blank = priceQuantity({ quantity: 10, carrierUnitPrice: null, companyPrice: null, allowCarrierPrice: true });
assert.equal(blank.priceSource, "blank");
assert.equal(blank.amount, null);

const onlyCarrier = priceQuantity({ quantity: 2, carrierUnitPrice: 11, companyPrice: 99, allowCarrierPrice: true });
assert.equal(onlyCarrier.priceSource, "carrier");
assert.equal(onlyCarrier.amount, 22);

const parsed = parseCarrierScopeLines([
  { code: "RFG|DRIP", description: "Drip edge", quantity: "200", unit: "LF", unitPrice: "2.25", rcv: 450, acv: 400 },
  { description: "", quantity: 1 },
]);
assert.equal(parsed.length, 1);
assert.equal(parsed[0]?.quantity, 200);
assert.equal(parsed[0]?.depreciation, 50);

const base = compareScope({
  shouldBe: buildShouldBeScope(measured, pricedDripRules),
  carrierLines: [],
  idFactory: ids,
}).map((item) => (item.ruleKey === "drip_edge" ? item : { ...item, included: false, status: "excluded" as const }));

const rules = pricedDripRules.map((item) => ({ key: item.key, code: item.code, matchHints: item.matchHints }));
const full = reconcileRevision({
  items: base,
  previousLines: [],
  nextLines: parsed,
  rules,
});
const approved = full.find((item) => item.ruleKey === "drip_edge");
assert.equal(approved?.status, "approved");
assert.equal(approved?.recoveredAmount, 450);

const partial = reconcileRevision({
  items: base,
  previousLines: [],
  nextLines: [{ ...parsed[0]!, quantity: 80, total: 180, rcv: 180 }],
  rules,
});
assert.equal(partial.find((item) => item.ruleKey === "drip_edge")?.status, "partial");
assert.equal(partial.find((item) => item.ruleKey === "drip_edge")?.recoveredAmount, 180);

const still = reconcileRevision({
  items: base,
  previousLines: [],
  nextLines: [],
  rules,
});
assert.equal(still.find((item) => item.ruleKey === "drip_edge")?.status, "outstanding");
assert.equal(still.find((item) => item.ruleKey === "drip_edge")?.recoveredAmount, 0);

const summary = gapSummary(full);
assert.ok(summary.recovered >= 450);
assert.equal(sanitizeJustification("Pay this. We will negotiate the claim. The length is 200 ft."), "Pay this. The length is 200 ft.");
