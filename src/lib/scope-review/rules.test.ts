import assert from "node:assert/strict";
import { applyAcceptedAccessories, measurementsFromReportNumbers, parseAccessoryEstimate } from "./accessories.ts";
import { buildShouldBeScope, defaultScopeRules, emptyMeasurements, parseScopeRules, pitchRiseFromSummary } from "./rules.ts";

const measured = emptyMeasurements({
  squares: 28,
  wastePercent: 15,
  pitchRise: 8,
  pitchSummary: "8/12",
  stories: 2,
  ridgeLf: 40,
  hipLf: 30,
  valleyLf: 50,
  eaveLf: 120,
  rakeLf: 80,
  stepFlashingLf: 24,
  flashingLf: 16,
  pipeJacks: 4,
  vents: 3,
  tearOffLayers: 2,
  penetrationSource: "measurement",
  reportLabel: "EagleView",
});

const lines = buildShouldBeScope(measured, defaultScopeRules());
const qty = (key: string) => lines.find((line) => line.ruleKey === key);

assert.equal(qty("field_shingles")?.quantity, 32.2);
assert.equal(qty("field_shingles")?.unit, "SQ");
assert.equal(qty("starter")?.quantity, 200);
assert.match(qty("starter")?.measurementDetail ?? "", /rakes/i);
assert.equal(qty("ridge_cap")?.quantity, 70);
assert.equal(qty("drip_edge")?.quantity, 200);
assert.equal(qty("ice_water_eaves")?.quantity, 720);
assert.equal(qty("ice_water_valleys")?.quantity, 300);
assert.equal(qty("underlayment")?.quantity, 32.2);
assert.equal(qty("step_flashing")?.quantity, 24);
assert.equal(qty("counter_flashing")?.quantity, 16);
assert.equal(qty("pipe_jacks")?.quantity, 4);
assert.equal(qty("vents")?.quantity, 3);
assert.match(qty("steep_charge")?.description ?? "", /7\/12/);
assert.equal(qty("steep_charge")?.quantity, 32.2);
assert.equal(qty("high_roof")?.quantity, 32.2);
assert.equal(qty("tear_off")?.quantity, 56);
assert.equal(qty("overhead_profit")?.quantity, 20);
assert.equal(qty("overhead_profit")?.pricing, "percent");
assert.match(qty("drip_edge")?.citation.source ?? "", /R905\.2\.8\.5/);

const gentleRules = parseScopeRules([{ key: "overhead_profit", params: { minComponents: 30 } }]);
const gentle = buildShouldBeScope(
  emptyMeasurements({ ...measured, pitchRise: 4, stories: 1, tearOffLayers: 0 }),
  gentleRules,
);
assert.equal(gentle.find((line) => line.ruleKey === "steep_charge"), undefined);
assert.equal(gentle.find((line) => line.ruleKey === "high_roof"), undefined);
assert.equal(gentle.find((line) => line.ruleKey === "tear_off"), undefined);
assert.equal(gentle.find((line) => line.ruleKey === "overhead_profit"), undefined);

const rules = parseScopeRules([
  { key: "drip_edge", enabled: false, companyPrice: 3.5, citation: { kind: "code", source: "Local amendment", text: "City drip edge standard." } },
  { key: "ice_water_eaves", enabled: false },
  { key: "not-a-rule", enabled: false },
]);
assert.equal(rules.find((item) => item.key === "drip_edge")?.enabled, false);
assert.equal(rules.find((item) => item.key === "drip_edge")?.companyPrice, 3.5);
assert.equal(rules.find((item) => item.key === "drip_edge")?.citation.source, "Local amendment");
assert.equal(rules.find((item) => item.key === "field_shingles")?.enabled, true);
const withoutDrip = buildShouldBeScope(measured, rules);
assert.equal(withoutDrip.find((line) => line.ruleKey === "drip_edge"), undefined);
assert.equal(withoutDrip.find((line) => line.ruleKey === "ice_water_eaves"), undefined);

assert.equal(pitchRiseFromSummary("Predominant 6/12"), 6);
assert.equal(pitchRiseFromSummary(""), 0);

const fromArea = measurementsFromReportNumbers({
  totalAreaSqFt: 2800,
  wastePercent: 10,
  pitchSummary: "6/12",
  eavesLf: 100,
  reportLabel: "In-house roof measurement",
});
assert.equal(fromArea.squares, 28);
assert.equal(fromArea.pitchRise, 6);
assert.equal(fromArea.eaveLf, 100);

const counts = parseAccessoryEstimate({
  items: [
    { key: "pipeJacks", count: 6, confidence: 0.8, photoIds: ["p1"] },
    { key: "boxVents", count: 4, confidence: 72, photoIds: ["p2"] },
    { key: "ridgeVentLf", count: 38, confidence: 0.4, photoIds: ["p1"] },
  ],
});
assert.equal(counts.find((item) => item.key === "pipeJacks")?.count, 6);
assert.equal(counts.find((item) => item.key === "boxVents")?.confidence, 0.72);
const overridden = applyAcceptedAccessories(measured, counts, "ai_accepted");
assert.equal(overridden.pipeJacks, 6);
assert.equal(overridden.boxVents, 4);
assert.equal(overridden.ridgeVentLf, 38);
assert.equal(overridden.vents, 0);
assert.equal(overridden.penetrationSource, "ai_accepted");
const withAccessories = buildShouldBeScope(overridden, defaultScopeRules());
assert.equal(withAccessories.find((line) => line.ruleKey === "pipe_jacks")?.quantity, 6);
assert.equal(withAccessories.find((line) => line.ruleKey === "box_vents")?.quantity, 4);
assert.equal(withAccessories.find((line) => line.ruleKey === "ridge_vent")?.quantity, 38);
assert.equal(withAccessories.find((line) => line.ruleKey === "vents"), undefined);
