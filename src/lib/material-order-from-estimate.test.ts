import assert from "node:assert/strict";
import {
  isMaterialEstimateLine,
  materialEstimateLinesForOrder,
  materialOrderLinesFromEstimate,
} from "./material-order-from-estimate.ts";
import type { CatalogItem, Estimate, EstimateLine } from "./types.ts";

const catalog: CatalogItem[] = [
  {
    id: "mat-1",
    name: "Timberline HDZ",
    description: "",
    kind: "material",
    unit: "BD",
    unitCost: 42,
    marginPercent: 20,
    costCode: "SHINGLE",
  },
  {
    id: "lab-1",
    name: "Tear-off labor",
    description: "",
    kind: "labor",
    unit: "SQ",
    unitCost: 85,
    marginPercent: 0,
    costCode: "LABOR",
  },
];

const estimate: Estimate = {
  id: "est-1",
  number: "EST-1001",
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
  packageMode: "",
  selectedPackage: "",
  marginPercent: 0,
  subtotalOverride: null,
  hideLinePrices: false,
  contractTypeId: null,
};

function line(
  partial: Partial<EstimateLine> & Pick<EstimateLine, "id" | "title" | "catalogItemId">,
): EstimateLine {
  return {
    estimateId: "est-1",
    description: "",
    quantity: 10,
    unit: "EA",
    unitCost: 100,
    sortOrder: 1,
    groupName: "",
    optional: false,
    selected: true,
    taxable: true,
    package: "",
    photoIds: [],
    ...partial,
  };
}

assert.equal(isMaterialEstimateLine(line({ id: "1", title: "Shingles", catalogItemId: "mat-1" }), catalog), true);
assert.equal(isMaterialEstimateLine(line({ id: "2", title: "Tear-off", catalogItemId: "lab-1" }), catalog), false);
assert.equal(
  isMaterialEstimateLine(line({ id: "3", title: "Custom ridge vent", catalogItemId: null }), catalog),
  true,
);
assert.equal(
  isMaterialEstimateLine(line({ id: "4", title: "Install labor", catalogItemId: null }), catalog),
  false,
);

const lines = [
  line({ id: "1", title: "Shingles", catalogItemId: "mat-1", quantity: 90, unitCost: 55, sortOrder: 1 }),
  line({ id: "2", title: "Tear-off", catalogItemId: "lab-1", quantity: 30, sortOrder: 2 }),
  line({
    id: "3",
    title: "Optional drip edge",
    catalogItemId: null,
    optional: true,
    selected: false,
    groupName: "Materials",
    sortOrder: 3,
  }),
];

assert.equal(materialEstimateLinesForOrder(estimate, lines, catalog).length, 1);

const orderLines = materialOrderLinesFromEstimate({
  orderId: "mo-1",
  estimate,
  estimateLines: lines,
  catalog,
});
assert.equal(orderLines.length, 1);
assert.equal(orderLines[0]?.name, "Timberline HDZ");
assert.equal(orderLines[0]?.quantity, 90);
assert.equal(orderLines[0]?.unitCost, 42);
assert.equal(orderLines[0]?.unit, "BD");

console.log("material-order-from-estimate.test.ts ok");
