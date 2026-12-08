import assert from "node:assert/strict";
import { approvalHints, latestFacts, summarizeScopeAnalytics, type AnalyticsFact } from "./analytics.ts";

function fact(partial: Partial<AnalyticsFact> & Pick<AnalyticsFact, "jobId" | "status">): AnalyticsFact {
  return {
    carrier: "Allstate",
    adjuster: "Jordan Lee",
    rep: "Avery Cole",
    lineType: "drip_edge",
    lineLabel: "Drip edge",
    included: true,
    decided: true,
    requestedAmount: 100,
    approvedAmount: partial.status === "approved" ? 100 : partial.status === "partial" ? 40 : 0,
    recoveredAmount: partial.status === "approved" ? 100 : partial.status === "partial" ? 40 : 0,
    ...partial,
  };
}

const drip = Array.from({ length: 10 }, (_, index) =>
  fact({ jobId: `job_${index}`, status: index === 0 ? "outstanding" : "approved" }),
);
const other = [
  fact({
    jobId: "job_a",
    status: "partial",
    carrier: "State Farm",
    adjuster: "Sam Patel",
    rep: "Riley Nguyen",
    lineType: "starter",
    lineLabel: "Starter",
    requestedAmount: 500,
    approvedAmount: 200,
    recoveredAmount: 200,
  }),
  fact({
    jobId: "job_a",
    status: "approved",
    carrier: "State Farm",
    adjuster: "Sam Patel",
    rep: "Riley Nguyen",
    lineType: "drip_edge",
    lineLabel: "Drip edge",
    requestedAmount: 300,
    approvedAmount: 300,
    recoveredAmount: 300,
  }),
];

const stats = summarizeScopeAnalytics([...drip, ...other]);
assert.equal(stats.totals.requested, 10 * 100 + 500 + 300);
assert.equal(stats.totals.approved, 9 * 100 + 200 + 300);
assert.equal(stats.totals.recovered, 9 * 100 + 200 + 300);

const allstate = stats.byCarrier.find((row) => row.key === "Allstate");
assert.equal(allstate?.decided, 10);
assert.equal(allstate?.approvedCount, 9);
assert.equal(allstate?.approvalRate, 0.9);

const adjuster = stats.byAdjuster.find((row) => row.key === "Jordan Lee");
assert.equal(adjuster?.approvedCount, 9);
const rep = stats.byRep.find((row) => row.key === "Avery Cole");
assert.equal(rep?.requested, 1000);
const claim = stats.byClaim.find((row) => row.key === "job_a");
assert.equal(claim?.requested, 800);
assert.equal(claim?.recovered, 500);

const hints = approvalHints([...drip, ...other], "Allstate");
assert.equal(hints.length, 1);
assert.equal(hints[0]?.text, "Allstate approved drip edge 9/10 times.");
assert.equal(approvalHints(drip.slice(0, 2), "Allstate").length, 0);
assert.equal(approvalHints(drip, "  ").length, 0);

const duplicated = latestFacts([
  fact({ jobId: "job_1", status: "approved", requestedAmount: 80, recoveredAmount: 80 }),
  fact({ jobId: "job_1", status: "outstanding", requestedAmount: 100, recoveredAmount: 0 }),
]);
assert.equal(duplicated.length, 1);
assert.equal(duplicated[0]?.status, "approved");
const once = summarizeScopeAnalytics(duplicated);
assert.equal(once.totals.requested, 80);
