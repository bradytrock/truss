import assert from "node:assert/strict";
import {
  applyLineTotalsToClaim,
  claimTotals,
  emptyJobInsurance,
  insuranceActivityNote,
  jobInsurancePayload,
  parseChecks,
  parseDocuments,
  parseLineItems,
  parseSupplements,
  stampSupplementDates,
  suggestClaimStatus,
  supplementIsOpen,
  supplementLineDelta,
} from "./insurance.ts";
import type { JobInsurance } from "./insurance.ts";

const supplements = parseSupplements([
  { id: "s1", title: "Skylights", status: "submitted", requested: 2800, approved: 0 },
  { id: "", title: "skip" },
  "nope",
  { id: "s2", title: "Ridge vent", status: "nope", requested: "400", approved: 1800, lineIds: ["l1"] },
]);
assert.equal(supplements.length, 2);
assert.equal(supplements[0]?.status, "submitted");
assert.equal(supplements[0]?.lineIds.length, 0);
assert.equal(supplements[1]?.status, "draft");
assert.equal(supplements[1]?.requested, 400);
assert.deepEqual(supplements[1]?.lineIds, ["l1"]);

const lines = parseLineItems([
  { id: "l1", cat: "RFG", sel: "240", description: "Tear-off", quantity: 28, unit: "SQ", rcv: 2380, acv: 1900, depreciation: 480 },
  { id: "", description: "skip" },
]);
assert.equal(lines.length, 1);
assert.equal(lines[0]?.rcv, 2380);

const docs = parseDocuments([{ id: "d1", jobFileId: "f1", role: "scope", label: "Estimate.pdf" }]);
assert.equal(docs[0]?.role, "scope");
assert.equal(parseDocuments([{ id: "x" }]).length, 0);

const checks = parseChecks([{ id: "c1", kind: "acv", payee: "mortgage", amount: "24900", reference: "4412" }]);
assert.equal(checks[0]?.kind, "acv");
assert.equal(checks[0]?.amount, 24900);
assert.equal(parseChecks({ nope: true }).length, 0);

const claim: JobInsurance = {
  ...emptyJobInsurance("job_1", "ins_1"),
  rcv: 20000,
  acv: 17000,
  depreciation: 3000,
  recoverable: true,
  deductible: 1000,
  lineItems: [
    {
      id: "l1",
      cat: "RFG",
      sel: "240",
      description: "Tear-off",
      quantity: 28,
      unit: "SQ",
      unitPrice: 85,
      rcv: 2380,
      acv: 1900,
      depreciation: 480,
      section: "Roof",
      activity: "R",
      notes: "",
      source: "csv",
      supplementId: null,
    },
    {
      id: "l2",
      cat: "RFG",
      sel: "SKY",
      description: "Skylight",
      quantity: 2,
      unit: "EA",
      unitPrice: 1400,
      rcv: 2800,
      acv: 2800,
      depreciation: 0,
      section: "Roof",
      activity: "+",
      notes: "",
      source: "manual",
      supplementId: "s1",
    },
  ],
  documents: [
    {
      id: "d1",
      jobFileId: "f1",
      role: "scope",
      label: "Estimate.pdf",
      supplementId: null,
      attachedAt: "2026-08-01T12:00:00.000Z",
    },
  ],
  supplements: [
    {
      id: "s1",
      title: "Skylights",
      status: "submitted",
      requested: 2800,
      approved: 0,
      submittedAt: "2026-08-12",
      decidedAt: null,
      notes: "",
      lineIds: ["l2"],
    },
    {
      id: "s2",
      title: "Ridge vent",
      status: "approved",
      requested: 1800,
      approved: 1600,
      submittedAt: "2026-08-01",
      decidedAt: "2026-08-20",
      notes: "",
      lineIds: [],
    },
  ],
  checks: [
    {
      id: "c1",
      kind: "acv",
      payee: "mortgage",
      amount: 15000,
      receivedAt: "2026-08-22",
      reference: "4412",
      supplementId: null,
      notes: "",
    },
  ],
};

const totals = claimTotals(claim);
assert.equal(totals.approvedSupplements, 1600);
assert.equal(totals.openRequested, 2800);
assert.equal(totals.openCount, 1);
assert.equal(totals.rcvWithSupplements, 21600);
assert.equal(totals.netClaim, 20600);
assert.equal(totals.collected, 15000);
assert.equal(totals.outstanding, 5600);
assert.equal(totals.lineRcv, 2380);
assert.equal(totals.depreciationRemaining, 3000);
assert.equal(supplementIsOpen("draft"), true);
assert.equal(supplementIsOpen("denied"), false);
assert.equal(supplementLineDelta(claim, "s1").requested, 2800);
assert.equal(suggestClaimStatus(claim), "supplementing");

const stamped = stampSupplementDates({
  id: "s3",
  title: "Drip",
  status: "submitted",
  requested: 100,
  approved: 0,
  submittedAt: null,
  decidedAt: null,
  notes: "",
  lineIds: [],
}, "2026-09-01");
assert.equal(stamped.submittedAt, "2026-09-01");

const rolled = applyLineTotalsToClaim({
  ...emptyJobInsurance("job_2", "ins_2"),
  lineItems: claim.lineItems.filter((line) => !line.supplementId),
});
assert.equal(rolled.rcv, 2380);
assert.equal(rolled.acv, 1900);

const opened = insuranceActivityNote(undefined, claim);
assert.match(opened ?? "", /Opened the Insurance claim/);

const moved = insuranceActivityNote(claim, {
  ...claim,
  status: "approved",
  supplements: claim.supplements.map((item) =>
    item.id === "s1" ? { ...item, status: "partial", approved: 2100 } : item,
  ),
  checks: [
    ...claim.checks,
    {
      id: "c2",
      kind: "supplement",
      payee: "contractor",
      amount: 2100,
      receivedAt: "2026-09-01",
      reference: "8821",
      supplementId: "s1",
      notes: "",
    },
  ],
  lineItems: [
    ...claim.lineItems,
    {
      id: "l3",
      cat: "RFG",
      sel: "DRIP",
      description: "Drip edge",
      quantity: 120,
      unit: "LF",
      unitPrice: 4,
      rcv: 480,
      acv: 480,
      depreciation: 0,
      section: "Roof",
      activity: "+",
      notes: "",
      source: "manual",
      supplementId: null,
    },
  ],
});
assert.match(moved ?? "", /Claim is approved/);
assert.match(moved ?? "", /Skylights/);
assert.match(moved ?? "", /\$2,100/);
assert.match(moved ?? "", /8821/);
assert.match(moved ?? "", /scope line/);
assert.equal(insuranceActivityNote(claim, { ...claim, notes: "Called Al." }), null);

const payload = jobInsurancePayload(
  {
    ...emptyJobInsurance("job_1", "ins_1"),
    adjusterName: "  Al Brennan ",
    adjusterEmail: " al@summitclaims.co ",
    adjusterPhone: " (720) 555-8801 ",
    lineItems: lines,
    documents: docs,
  },
  "company_1",
);
assert.equal(payload.adjuster_name, "Al Brennan");
assert.equal(payload.adjuster_email, "al@summitclaims.co");
assert.equal(payload.adjuster_phone, "(720) 555-8801");
assert.equal("adjuster_contact_id" in payload, false);
assert.equal(Array.isArray(payload.line_items), true);
assert.equal(Array.isArray(payload.documents), true);

console.log("insurance.test.ts ok");
