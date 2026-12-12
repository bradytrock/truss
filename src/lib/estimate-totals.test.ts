import assert from "node:assert/strict";
import { BOARD_ESTIMATE_TAG_LABELS } from "./board-estimate-tags.ts";
import {
  boardEstimateTags,
  discountLineLabel,
  featuredEstimateForJob,
  estimateTotals,
  invoiceLinesFromEstimate,
  pricedEstimatePipelineValue,
  proposalHidesLinePrices,
  toClientFacingProposal,
} from "./estimate-totals.ts";
import type { Estimate, EstimateLine } from "./types.ts";

const estimate = {
  taxRate: 0,
  discountKind: "percent" as const,
  discountValue: 0,
  depositKind: "percent" as const,
  depositValue: 0,
  marginPercent: 20,
  subtotalOverride: null as number | null,
};

const lines = [
  {
    quantity: 1,
    unitCost: 1000,
    optional: false,
    selected: true,
    taxable: true,
    package: "" as const,
  },
];

const office = estimateTotals(estimate, lines);
assert.equal(office.lineSubtotal, 1000);
assert.equal(office.marginAmount, 200);
assert.equal(office.subtotal, 1200);
assert.equal(office.marginPercent, 20);

const client = toClientFacingProposal(estimate, lines);
assert.equal(client.estimate.marginPercent, 0);
assert.equal(client.lines[0]?.unitCost, 1200);
const shown = estimateTotals(client.estimate, client.lines);
assert.equal(shown.marginAmount, 0);
assert.equal(shown.marginPercent, 0);
assert.equal(shown.subtotal, 1200);
assert.equal(shown.total, 1200);

const lump = toClientFacingProposal({ ...estimate, subtotalOverride: 5000 }, lines);
assert.equal(lump.estimate.marginPercent, 0);
assert.equal(lump.lines[0]?.unitCost, 1000);
assert.equal(estimateTotals(lump.estimate, lump.lines).subtotal, 5000);
assert.equal(proposalHidesLinePrices({ subtotalOverride: 5000, hideLinePrices: false }), true);
assert.equal(proposalHidesLinePrices({ subtotalOverride: 0, hideLinePrices: false }), true);
assert.equal(proposalHidesLinePrices({ subtotalOverride: null, hideLinePrices: false }), false);
assert.equal(proposalHidesLinePrices({ hideLinePrices: false }), false);
assert.equal(proposalHidesLinePrices({ subtotalOverride: null, hideLinePrices: true }), true);
assert.equal(proposalHidesLinePrices(null), false);

const sharePage = toClientFacingProposal(
  { ...estimate, marginPercent: 30 },
  [{ ...lines[0]!, quantity: 26, unitCost: 900 }],
);
assert.equal(sharePage.estimate.marginPercent, 0);
const shareTotals = estimateTotals(sharePage.estimate, sharePage.lines);
assert.equal(shareTotals.lineSubtotal, 30420);
assert.equal(shareTotals.marginAmount, 0);
assert.equal(shareTotals.subtotal, 30420);

function estimateRow(partial: Partial<Estimate> & Pick<Estimate, "id" | "status">): Estimate {
  return {
    number: partial.number ?? partial.id,
    name: partial.name ?? partial.id,
    clientId: null,
    opportunityId: null,
    jobId: "job_1",
    contactId: null,
    secondContactId: null,
    notes: "",
    validUntil: null,
    sentAt: null,
    acceptedAt: null,
    secondAcceptedAt: null,
    ownerSignedAt: null,
    ownerSignedName: "",
    createdAt: "2026-09-01T00:00:00.000Z",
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
    packageMode: "",
    selectedPackage: "better",
    marginPercent: 0,
    subtotalOverride: null,
    hideLinePrices: false,
    ...partial,
  };
}

const draft = estimateRow({ id: "est_draft", number: "EST-1021", status: "draft" });
const signed = estimateRow({
  id: "est_signed",
  number: "EST-1018",
  status: "accepted",
  acceptedAt: "2026-09-10T00:00:00.000Z",
});
const featured = featuredEstimateForJob([draft, signed]);
assert.equal(featured?.id, "est_signed");
assert.equal(featuredEstimateForJob([draft])?.id, "est_draft");
assert.equal(featuredEstimateForJob([draft, { ...signed, archivedAt: "2026-09-16T00:00:00.000Z" }])?.id, "est_draft");

const billed = estimateRow({ id: "est_bill", status: "accepted", name: "Shadowridge roof" });
const billedLine: EstimateLine = {
  id: "line_bill",
  estimateId: billed.id,
  catalogItemId: null,
  title: "Architectural shingles",
  description: "",
  quantity: 32,
  unit: "LS",
  unitCost: 450,
  sortOrder: 0,
  groupName: "",
  optional: false,
  selected: true,
  taxable: true,
  package: "",
  photoIds: [],
};
const invoiceLines = invoiceLinesFromEstimate(billed, [billedLine]);
assert.equal(invoiceLines[0]?.unit, "");
assert.equal(invoiceLines[0]?.quantity, 32);

const squares = invoiceLinesFromEstimate(billed, [{ ...billedLine, unit: "sq" }]);
assert.equal(squares[0]?.unit, "sq");

assert.deepEqual(boardEstimateTags([estimateRow({ id: "s", status: "sent" })]), ["sent"]);
assert.deepEqual(boardEstimateTags([estimateRow({ id: "v", status: "viewed" })]), ["viewed"]);
assert.deepEqual(boardEstimateTags([signed]), ["signed"]);
assert.deepEqual(boardEstimateTags([draft]), []);
assert.deepEqual(boardEstimateTags([estimateRow({ id: "d", status: "declined" })]), []);
assert.deepEqual(boardEstimateTags([{ ...signed, archivedAt: "2026-09-16T00:00:00.000Z" }]), []);
assert.deepEqual(
  boardEstimateTags([
    estimateRow({ id: "s", status: "sent" }),
    estimateRow({ id: "s2", status: "sent" }),
    estimateRow({ id: "v", status: "viewed" }),
    signed,
  ]),
  ["signed"],
);
assert.deepEqual(
  boardEstimateTags([
    estimateRow({ id: "s", status: "sent" }),
    estimateRow({ id: "v", status: "viewed" }),
  ]),
  ["viewed"],
);
assert.deepEqual(
  boardEstimateTags([
    estimateRow({
      id: "partial",
      status: "viewed",
      acceptedAt: "2026-09-12T00:00:00.000Z",
      secondContactId: "contact_2",
      secondAcceptedAt: null,
    }),
  ]),
  ["viewed"],
);
assert.equal(BOARD_ESTIMATE_TAG_LABELS.signed, "Estimate Signed");
assert.equal(BOARD_ESTIMATE_TAG_LABELS.sent, "Estimate Sent");
assert.equal(BOARD_ESTIMATE_TAG_LABELS.viewed, "Estimate Viewed");

const pricedDraft = estimateRow({
  id: "priced",
  status: "draft",
  opportunityId: "opp_1",
});
const pricedLine: EstimateLine = {
  id: "line_priced",
  estimateId: "priced",
  catalogItemId: null,
  title: "Roof",
  description: "",
  quantity: 1,
  unitCost: 12500,
  unit: "ea",
  optional: false,
  selected: true,
  taxable: false,
  sortOrder: 0,
  package: "",
  photoIds: [],
  groupName: "",
};
assert.equal(pricedEstimatePipelineValue("priced", [pricedDraft], [pricedLine]), 12500);
assert.equal(pricedEstimatePipelineValue("priced", [pricedDraft], []), 0);
assert.equal(
  pricedEstimatePipelineValue(
    "priced",
    [{ ...pricedDraft, status: "declined" }],
    [pricedLine],
  ),
  0,
);

// Negative unit prices are credits (e.g. contracted back to homeowner), not document discounts.
const creditEstimate = {
  taxRate: 0,
  discountKind: "percent" as const,
  discountValue: 0,
  depositKind: "percent" as const,
  depositValue: 0,
  marginPercent: 0,
  subtotalOverride: null as number | null,
};
const creditLines = [
  {
    quantity: 1,
    unitCost: 32995.71,
    optional: false,
    selected: true,
    taxable: false,
    package: "" as const,
  },
  {
    quantity: 1,
    unitCost: -1760,
    optional: false,
    selected: true,
    taxable: false,
    package: "" as const,
  },
];
const credited = estimateTotals(creditEstimate, creditLines);
assert.equal(credited.lineSubtotal, 31235.71);
assert.equal(credited.discount, 0);
assert.equal(credited.total, 31235.71);

const onlyCredits = estimateTotals(creditEstimate, [
  { quantity: 1, unitCost: -500, optional: false, selected: true, taxable: true, package: "" as const },
  { quantity: 2, unitCost: -100, optional: false, selected: true, taxable: true, package: "" as const },
]);
assert.equal(onlyCredits.lineSubtotal, -700);
assert.equal(onlyCredits.total, 0);

const creditInvoice = invoiceLinesFromEstimate(
  estimateRow({
    id: "est_credit",
    status: "accepted",
    name: "Credit back",
    discountKind: "amount",
    discountValue: 0,
  }),
  [
    {
      id: "line_work",
      estimateId: "est_credit",
      catalogItemId: null,
      title: "Roof",
      description: "",
      quantity: 1,
      unit: "LS",
      unitCost: 10000,
      sortOrder: 0,
      groupName: "Scope",
      optional: false,
      selected: true,
      taxable: false,
      package: "",
      photoIds: [],
    },
    {
      id: "line_credit",
      estimateId: "est_credit",
      catalogItemId: null,
      title: "Chimney Cap",
      description: "Contracted back to homeowner",
      quantity: 1,
      unit: "LS",
      unitCost: -1760,
      sortOrder: 1,
      groupName: "Contracted back to homeowner",
      optional: false,
      selected: true,
      taxable: false,
      package: "",
      photoIds: [],
    },
  ],
);
assert.equal(creditInvoice.length, 2);
assert.equal(creditInvoice[1]?.unitCost, -1760);
assert.ok(!creditInvoice.some((line) => /discount/i.test(line.description)));

assert.equal(discountLineLabel({ discountKind: "amount", discountValue: 100 }), "Discount");
assert.equal(discountLineLabel({ discountKind: "percent", discountValue: 10 }), "Discount (10%)");
assert.equal(
  discountLineLabel({
    discountKind: "amount",
    discountValue: 1760,
    discountDescription: "Contracted back to homeowner – chimney cap",
  }),
  "Contracted back to homeowner – chimney cap",
);
assert.equal(
  discountLineLabel({ discountKind: "percent", discountValue: 15, discountDescription: "  Military discount  " }),
  "Military discount",
);

const labeled = estimateRow({
  id: "est_labeled",
  status: "accepted",
  name: "Labeled discount",
  discountKind: "amount",
  discountValue: 500,
  discountDescription: "Military discount",
});
const labeledLines = invoiceLinesFromEstimate(labeled, [
  {
    id: "line_roof",
    estimateId: labeled.id,
    catalogItemId: null,
    title: "Roof",
    description: "",
    quantity: 1,
    unit: "LS",
    unitCost: 10000,
    sortOrder: 0,
    groupName: "",
    optional: false,
    selected: true,
    taxable: false,
    package: "",
    photoIds: [],
  },
]);
assert.equal(labeledLines.at(-1)?.description, "Military discount");
assert.equal(labeledLines.at(-1)?.unitCost, -500);

const shingleLine: EstimateLine = {
  id: "line_shingle",
  estimateId: "est_lump_invoice",
  catalogItemId: null,
  title: "CertainTeed Landmark AR",
  description: "Lifetime warranty",
  quantity: 27,
  unit: "sq",
  unitCost: 136.84,
  sortOrder: 0,
  groupName: "",
  optional: false,
  selected: true,
  taxable: true,
  package: "",
  photoIds: [],
};
const itemizedInvoice = invoiceLinesFromEstimate(
  estimateRow({ id: "est_itemized", status: "accepted", name: "Itemized roof", subtotalOverride: null, hideLinePrices: false }),
  [{ ...shingleLine, estimateId: "est_itemized" }],
);
assert.equal(itemizedInvoice[0]?.description.includes("CertainTeed Landmark AR"), true);
assert.equal(itemizedInvoice[0]?.quantity, 27);
assert.equal(itemizedInvoice[0]?.unitCost, 136.84);

const lumpInvoice = invoiceLinesFromEstimate(
  estimateRow({
    id: "est_lump_invoice",
    status: "accepted",
    name: "Heirship roof",
    subtotalOverride: 9565.76,
    hideLinePrices: false,
  }),
  [shingleLine],
);
assert.equal(lumpInvoice.length, 1);
assert.equal(lumpInvoice[0]?.description, "Heirship roof");
assert.equal(lumpInvoice[0]?.quantity, 1);
assert.equal(lumpInvoice[0]?.unitCost, 9565.76);
assert.ok(!lumpInvoice.some((line) => line.unitCost === 136.84));

console.log("estimate-totals.test.ts ok");
