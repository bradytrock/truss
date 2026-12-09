import assert from "node:assert/strict";
import {
  adjustmentBlock,
  blankCloseoutDraft,
  closeoutAccountingNotes,
  closeoutChecklist,
  closeoutContractBasis,
  closeoutFinalAmount,
  closeoutFormStatus,
  closeoutRemainingLabel,
  closeoutSecondContacts,
  defaultCloseoutJobType,
  joistInvoiceFilename,
  parseCloseoutDraft,
  pricedAdjustments,
} from "./closeout-submit.ts";
import { formatMoney } from "./format.ts";
import type { Estimate, EstimateLine } from "./types.ts";

function estimate(partial: Partial<Estimate> = {}): Estimate {
  return {
    id: "est-1",
    number: "E-1042",
    name: "Roof",
    clientId: null,
    opportunityId: null,
    jobId: "job-1",
    contactId: null,
    secondContactId: null,
    status: "accepted",
    notes: "",
    validUntil: null,
    sentAt: null,
    acceptedAt: "2026-11-01T12:00:00.000Z",
    secondAcceptedAt: null,
    ownerSignedAt: null,
    ownerSignedName: "",
    ownerSignedImage: "",
    ownerSignedStaffId: null,
    ownerSignedTitle: "",
    createdAt: "2026-10-01T12:00:00.000Z",
    taxRate: 0,
    discountKind: "percent",
    discountValue: 0,
    discountDescription: "",
    depositKind: "percent",
    depositValue: 0,
    intro: "",
    terms: "",
    street: "",
    city: "",
    state: "",
    postalCode: "",
    shareToken: "",
    secondShareToken: "",
    signatureName: "",
    signatureImage: "",
    secondSignatureName: "",
    secondSignatureImage: "",
    packageMode: "gbb",
    selectedPackage: "good",
    marginPercent: 0,
    subtotalOverride: 18450,
    hideLinePrices: false,
    contractTypeId: null,
    ...partial,
  };
}

function line(partial: Partial<EstimateLine> = {}): EstimateLine {
  return {
    id: "line-1",
    estimateId: "est-1",
    catalogItemId: null,
    title: "Roof",
    description: "",
    quantity: 1,
    unit: "job",
    unitCost: 18450,
    sortOrder: 0,
    groupName: "Good",
    optional: false,
    selected: true,
    taxable: false,
    package: "good",
    photoIds: [],
    ...partial,
  };
}

const job = { id: "job-1", opportunityId: null, contractValue: 1000, market: "residential" as const };

const signed = closeoutContractBasis({
  jobType: "straight_bid",
  job,
  estimates: [estimate()],
  lines: [line()],
  claim: null,
});
assert.equal(signed.zsow, 18450);
assert.equal(signed.caption, "From signed estimate E-1042 · Good tier");

const contractOnly = closeoutContractBasis({
  jobType: "straight_bid",
  job,
  estimates: [],
  lines: [],
  claim: null,
});
assert.equal(contractOnly.zsow, 1000);
assert.equal(contractOnly.caption, "From the job contract");

const claim = closeoutContractBasis({
  jobType: "insurance",
  job,
  estimates: [estimate()],
  lines: [line()],
  claim: {
    carrier: "State Farm",
    rcv: 20000,
    acv: 18000,
    deductible: 1000,
    depreciation: 2000,
    recoverable: true,
    supplements: [],
    checks: [],
    lineItems: [],
  },
});
assert.equal(claim.zsow, 19000);
assert.equal(claim.caption, "From the State Farm claim");
assert.equal(
  closeoutContractBasis({ jobType: "insurance", job, estimates: [], lines: [], claim: null }).caption,
  "No insurance claim on this job",
);
assert.equal(defaultCloseoutJobType(true), "insurance");
assert.equal(defaultCloseoutJobType(false), "straight_bid");

const adjustments = [
  { id: "a", kind: "addition" as const, description: "Replace 3 sheets rotted decking", amount: "285" },
  { id: "d", kind: "deduction" as const, description: "Gutters — subcontracted to homeowner", amount: "1140" },
  { id: "empty", kind: "addition" as const, description: "", amount: "" },
];
assert.equal(closeoutFinalAmount(18450, adjustments), 17595);
assert.equal(pricedAdjustments(adjustments).length, 2);
assert.equal(adjustmentBlock(adjustments), null);
assert.equal(
  adjustmentBlock([{ id: "bad", kind: "addition", description: "Decking", amount: "" }]),
  "Enter a dollar amount on each adjustment.",
);
assert.equal(
  adjustmentBlock([{ id: "bad", kind: "deduction", description: "", amount: "10" }]),
  "Describe each addition or deduction.",
);

const open = closeoutChecklist(blankCloseoutDraft("straight_bid"));
assert.equal(open.contactsReady, true);
assert.equal(open.amountsReady, true);
assert.equal(open.ventsReady, false);
assert.equal(open.acknowledgmentReady, false);
assert.equal(open.remaining, 2);
assert.equal(closeoutRemainingLabel(open.remaining), "2 items left before you can send.");

const ready = closeoutChecklist({
  ...blankCloseoutDraft("straight_bid"),
  ventNote: "Roof has no plumbing vents.",
  acknowledged: true,
});
assert.equal(ready.ready, true);
assert.equal(ready.ventsDetail, "Reason added");
assert.equal(closeoutRemainingLabel(0), "Ready to send.");
assert.equal(closeoutRemainingLabel(1), "1 item left before you can send.");

const notes = closeoutAccountingNotes({
  notes: "Homeowner is out of town next week.",
  jobType: "straight_bid",
  zsow: 18450,
  finalAmount: 17595,
  adjustments: pricedAdjustments(adjustments),
  secondContact: "Sam Lee · sam@example.com",
  invoiceName: joistInvoiceFilename("BJ110426-A"),
});
assert.equal(notes.includes(formatMoney(18450)), true);
assert.equal(notes.includes("Addition — Replace 3 sheets rotted decking"), true);
assert.equal(notes.includes("Deduction — Gutters — subcontracted to homeowner"), true);
assert.equal(notes.includes("Second contact: Sam Lee · sam@example.com"), true);
assert.equal(notes.endsWith("Homeowner is out of town next week."), true);
assert.equal(joistInvoiceFilename("BJ110426-A"), "Joist invoice — BJ110426-A adjustments.pdf");
assert.equal(closeoutFormStatus("complete").label, "Build complete");
assert.equal(closeoutFormStatus("punch").label, "Punch list");

const contacts = closeoutSecondContacts(
  { clientId: "client-1", primaryContactId: "c1", relatedContactIds: ["c3"] },
  [
    { id: "c1", name: "Dana", clientId: "client-1" },
    { id: "c2", name: "Sam", clientId: "client-1" },
    { id: "c3", name: "Alex", clientId: null },
    { id: "c4", name: "Other", clientId: "client-9" },
  ],
);
assert.deepEqual(
  contacts.map((contact) => contact.id),
  ["c3", "c2"],
);

const saved = parseCloseoutDraft({
  version: 1,
  draft: {
    jobType: "insurance",
    secondContactId: "c2",
    adjustments,
    ventMode: "reason",
    ventPhotoIds: [],
    ventNote: "No vents",
    notes: "Hold the invoice",
    acknowledged: true,
  },
});
assert.equal(saved?.jobType, "insurance");
assert.equal(saved?.acknowledged, true);
assert.equal(saved?.adjustments.length, 3);
assert.equal(parseCloseoutDraft({ jobType: "nope" }), null);

console.log("closeout submit tests passed");
