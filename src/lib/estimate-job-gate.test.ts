import assert from "node:assert/strict";
import {
  deliveryForEstimateJobType,
  emptyEstimateSeed,
  estimateJobChoices,
  estimateNeedsJob,
  estimateSeedNotes,
  previewEstimateJobCode,
  resolveEstimateJobId,
  splitHomeownerName,
  validateEstimateSeed,
  visibleEstimateJobs,
  type EstimateJobRecord,
} from "./estimate-job-gate.ts";

assert.equal(estimateNeedsJob(null), true);
assert.equal(estimateNeedsJob("  "), true);
assert.equal(estimateNeedsJob("job-1"), false);

assert.deepEqual(splitHomeownerName("  Jordan Ellis  "), { first: "Jordan", last: "Ellis" });
assert.deepEqual(splitHomeownerName("Jordan"), { first: "Jordan", last: "" });
assert.equal(deliveryForEstimateJobType("insurance"), "insurance_claim");
assert.equal(deliveryForEstimateJobType("retail"), "fixed_price");
assert.equal(deliveryForEstimateJobType("repair"), "fixed_price");
assert.equal(estimateSeedNotes({ jobType: "repair", doorKnock: true }), "Job type: Repair. Door knock.");
assert.equal(estimateSeedNotes({ jobType: "retail", doorKnock: false }), "Job type: Retail.");

const day = new Date(2026, 9, 1, 12, 0, 0);
assert.equal(previewEstimateJobCode({ assigneeName: "Jordan Ellis", existingCodes: [], when: day }), "JE100126-A");

function seed(patch: Partial<ReturnType<typeof emptyEstimateSeed>> = {}) {
  return { ...emptyEstimateSeed("staff-1"), homeownerName: "Jordan Ellis", street: "604 Wichita Trl", phone: "9725550100", leadSource: "phone", ...patch };
}

assert.equal(validateEstimateSeed(seed()), null);
assert.match(validateEstimateSeed(seed({ homeownerName: " " })), /homeowner/i);
assert.match(validateEstimateSeed(seed({ street: "" })), /address/i);
assert.match(validateEstimateSeed(seed({ phone: "", email: "" })), /phone or email/i);
assert.match(validateEstimateSeed(seed({ leadSource: "" })), /lead source/i);
assert.match(validateEstimateSeed(seed({ leadSource: "realtor" })), /referral partner/i);
assert.match(
  validateEstimateSeed(seed({ orderEagleview: true, city: "", postalCode: "" })),
  /EagleView/,
);
assert.equal(
  validateEstimateSeed(seed({ orderEagleview: true, city: "Flower Mound", state: "TX", postalCode: "75028" })),
  null,
);

function job(id: string, patch: Partial<EstimateJobRecord> = {}): EstimateJobRecord {
  return {
    id,
    code: `${id}-code`,
    name: `${id} residence`,
    street: "2412 Shady Oaks Ln",
    city: "Flower Mound",
    state: "TX",
    postalCode: "75028",
    status: "precon",
    opportunityId: `opp-${id}`,
    startDate: "2026-09-01",
    deletedAt: null,
    clientId: null,
    primaryContactId: `contact-${id}`,
    ...patch,
  };
}

const jobs = [
  job("old", { code: "DC091626-B" }),
  job("lost", { opportunityId: "opp-lost" }),
  job("deleted", { deletedAt: "2026-10-01T00:00:00.000Z" }),
  job("sent", { code: "8J112028-C" }),
  job("ordered"),
  job("plain"),
  job("newest", { code: "8J120126-A", startDate: "2026-12-01" }),
];

const choices = estimateJobChoices({
  jobs,
  opportunities: [
    { id: "opp-old", stage: "pursuing", createdAt: "2026-09-16T12:00:00.000Z" },
    { id: "opp-lost", stage: "lost", createdAt: "2026-11-01T12:00:00.000Z" },
    { id: "opp-deleted", stage: "pursuing", createdAt: "2026-11-02T12:00:00.000Z" },
    { id: "opp-sent", stage: "bid_submitted", createdAt: "2026-11-20T12:00:00.000Z" },
    { id: "opp-ordered", stage: "pursuing", createdAt: "2026-11-18T12:00:00.000Z" },
    { id: "opp-plain", stage: "pursuing", createdAt: "2026-11-10T12:00:00.000Z" },
    { id: "opp-newest", stage: "pursuing", createdAt: "2026-12-01T12:00:00.000Z" },
  ],
  estimates: [{ jobId: "sent", status: "sent" }, { jobId: "plain", status: "draft" }],
  eagleviewOrders: [
    { jobId: "old", status: "ready" },
    { jobId: "ordered", status: "in_progress" },
    { jobId: "sent", status: "ready" },
  ],
  customerName: (record) => (record.id === "old" ? "Martinez Residence" : record.name),
});

assert.deepEqual(
  choices.map((choice) => choice.id),
  ["newest", "sent", "ordered", "plain", "old"],
);
assert.equal(choices.find((choice) => choice.id === "old")?.title, "Martinez Residence");
assert.equal(choices.find((choice) => choice.id === "old")?.statusLabel, "Lead");
assert.equal(choices.find((choice) => choice.id === "sent")?.statusLabel, "Proposal sent");
assert.deepEqual(
  choices.find((choice) => choice.id === "sent")?.badges.map((badge) => badge.label),
  ["Estimate sent", "EagleView ready"],
);
assert.equal(choices.find((choice) => choice.id === "ordered")?.badges[0]?.label, "EagleView ordered");
assert.equal(choices.find((choice) => choice.id === "plain")?.badges[0]?.label, "No report");
assert.match(choices.find((choice) => choice.id === "old")?.address ?? "", /Shady Oaks/);

assert.deepEqual(
  visibleEstimateJobs(choices, "").map((choice) => choice.id),
  ["newest", "sent", "ordered", "plain", "old"],
);
assert.deepEqual(
  visibleEstimateJobs(choices, "8J112028").map((choice) => choice.id),
  ["sent"],
);
assert.equal(resolveEstimateJobId({ jobId: "sent", jobs }), "sent");
assert.equal(resolveEstimateJobId({ jobId: "missing", opportunityId: "opp-old", jobs }), "old");
assert.equal(resolveEstimateJobId({ jobId: "deleted", jobs }), null);
assert.equal(resolveEstimateJobId({ opportunityId: "opp-lost", jobs: choices }), null);

const many = Array.from({ length: 8 }, (_, index) =>
  job(`n${index}`, { opportunityId: `opp-n${index}`, startDate: `2026-01-0${index + 1}` }),
);
const manyChoices = estimateJobChoices({
  jobs: many,
  opportunities: many.map((item, index) => ({
    id: item.opportunityId ?? "",
    stage: "pursuing",
    createdAt: `2026-01-0${index + 1}T00:00:00.000Z`,
  })),
  estimates: [],
  eagleviewOrders: [],
  customerName: (record) => record.name,
});
assert.equal(visibleEstimateJobs(manyChoices, "").length, 6);
assert.equal(visibleEstimateJobs(manyChoices, "n0").length, 1);

console.log("estimate-job-gate.test.ts ok");
