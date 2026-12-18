import assert from "node:assert/strict";
import {
  NEW_ESTIMATE_MEASUREMENT_TARGET,
  appliedMeasurementEstimateId,
  eagleviewReportSummary,
  estimateMeasurementLabel,
  jobEstimatesForMeasurements,
} from "./estimate-measurement-prompt.ts";

const estimates = [
  { id: "e2", jobId: "job-1", opportunityId: "opp-1", number: "EST-12", name: "Insurance", status: "sent" },
  { id: "e1", jobId: "job-1", opportunityId: "opp-1", number: "EST-2", name: "Retail", status: "draft" },
  { id: "archived", jobId: "job-1", opportunityId: "opp-1", number: "EST-1", name: "Old", archivedAt: "2026-01-01" },
  { id: "other-job", jobId: "job-2", opportunityId: "opp-1", number: "EST-9", name: "Neighbor", status: "draft" },
  { id: "opp-only", jobId: null, opportunityId: "opp-1", number: "EST-3", name: "Opportunity draft", status: "draft" },
  { id: "other-opp", jobId: null, opportunityId: "opp-2", number: "EST-4", name: "Elsewhere", status: "draft" },
];

const listed = jobEstimatesForMeasurements(estimates, "job-1", "opp-1").map((item) => item.id);
assert.deepEqual(listed, ["e1", "opp-only", "e2"]);

assert.equal(estimateMeasurementLabel({ number: "EST-12", name: "Insurance" }), "EST-12 · Insurance");
assert.equal(estimateMeasurementLabel({ number: "EST-12", name: "est-12" }), "EST-12");
assert.equal(estimateMeasurementLabel({ number: "", name: "" }), "Estimate");

assert.equal(
  appliedMeasurementEstimateId({ createdEstimateId: "new", selectedId: null }),
  "new",
);
assert.equal(
  appliedMeasurementEstimateId({
    createdEstimateId: "new",
    selectedId: NEW_ESTIMATE_MEASUREMENT_TARGET,
  }),
  "new",
);
assert.equal(
  appliedMeasurementEstimateId({ createdEstimateId: "new", selectedId: "  " }),
  "new",
);
assert.equal(
  appliedMeasurementEstimateId({ createdEstimateId: "new", selectedId: "e2" }),
  "e2",
);

assert.equal(
  eagleviewReportSummary({
    totalSquares: 32.5,
    wastePercent: 15,
    pitchSummary: "6/12",
    measurements: { suggestedSquares: 37.4 },
  }),
  "32.5 squares · 37.4 with waste · 6/12",
);
assert.equal(
  eagleviewReportSummary({ totalSquares: 24, wastePercent: 10, pitchSummary: "  " }),
  "24 squares · 10% waste",
);
assert.equal(eagleviewReportSummary({ totalSquares: null, wastePercent: null, pitchSummary: "" }), "");

console.log("estimate measurement prompt tests passed");
