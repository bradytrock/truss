import assert from "node:assert/strict";
import { fillMaterialOrder, fillMaterialOrderLine } from "./material-orders.ts";
import { jobMaterialCostSnapshot, materialOrdersCost } from "./material-order-cost.ts";
import type { Expense } from "./types.ts";

const draft = fillMaterialOrder({
  id: "mo-draft",
  number: "MO-1",
  jobId: "job-1",
  status: "draft",
});
const sent = fillMaterialOrder({
  id: "mo-sent",
  number: "MO-2",
  jobId: "job-1",
  status: "sent",
  sentAt: "2026-12-01T12:00:00.000Z",
});
const returned = fillMaterialOrder({
  id: "mo-ret",
  number: "MO-3",
  jobId: "job-1",
  status: "returned",
  sentAt: "2026-12-01T12:00:00.000Z",
  confirmedAt: "2026-12-02T12:00:00.000Z",
  deliveredAt: "2026-12-03T12:00:00.000Z",
  returnedAt: "2026-12-05T12:00:00.000Z",
});

const lines = [
  fillMaterialOrderLine({
    id: "l1",
    materialOrderId: "mo-draft",
    name: "Draft nails",
    quantity: 1,
    unitCost: 50,
  }),
  fillMaterialOrderLine({
    id: "l2",
    materialOrderId: "mo-sent",
    name: "Shingles",
    quantity: 10,
    unitCost: 40,
  }),
  fillMaterialOrderLine({
    id: "l3",
    materialOrderId: "mo-ret",
    name: "Ridge",
    quantity: 2,
    unitCost: 25,
  }),
];

assert.equal(materialOrdersCost({ orders: [draft, sent, returned], lines, placedOnly: true }), 450);

const expenses: Expense[] = [
  {
    id: "ex-1",
    number: "EXP-1",
    invoiceNumber: "",
    jobId: "job-1",
    vendor: "ABC",
    account: "materials",
    amount: 200,
    method: "credit_card",
    incurredAt: "2026-12-04",
    memo: "",
    receiptUrl: "",
    receiptStoragePath: null,
    qbStatus: "not_in_qb",
    qbTxnId: "",
    qbTxnKind: "",
    extractedByAi: false,
    createdAt: "2026-12-04T12:00:00.000Z",
    createdBy: "Sam",
  },
];

const snap = jobMaterialCostSnapshot({
  jobId: "job-1",
  orders: [draft, sent, returned],
  lines,
  expenses,
});
assert.equal(snap.ordered, 450);
assert.equal(snap.orderedCount, 2);
assert.equal(snap.draftCount, 1);
assert.equal(snap.returnedCount, 1);
assert.equal(snap.billed, 200);
assert.equal(snap.open, 250);

console.log("material-order-cost.test.ts ok");
