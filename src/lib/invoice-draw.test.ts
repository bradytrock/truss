import assert from "node:assert/strict";
import {
  dueDatePlusDays,
  invoiceDrawDefaults,
  invoiceLinesPayloadForConvert,
  isInvoiceDrawKind,
  parseConvertEstimateToInvoiceResult,
  parseCreateInvoiceDrawResult,
} from "./invoice-draw.ts";

assert.equal(isInvoiceDrawKind("deposit"), true);
assert.equal(isInvoiceDrawKind("progress"), true);
assert.equal(isInvoiceDrawKind("final"), true);
assert.equal(isInvoiceDrawKind("lines"), false);

assert.deepEqual(invoiceDrawDefaults("deposit", { jobName: "Whitby roof" }), {
  title: "Deposit",
  label: "Deposit",
  name: "Whitby roof — Deposit",
  dueInDays: 7,
});

assert.equal(invoiceDrawDefaults("progress", { percent: 50, jobName: "Whitby roof" }).name, "Whitby roof — Progress 50%");
assert.equal(
  invoiceDrawDefaults("progress", { percent: 50 }).title,
  "Progress billing · 50% complete",
);
assert.equal(invoiceDrawDefaults("final").dueInDays, 30);

const due = dueDatePlusDays(7, new Date("2026-12-01T12:00:00.000Z"));
assert.equal(due, "2026-12-08");

const parsed = parseCreateInvoiceDrawResult({
  ok: true,
  duplicate: false,
  invoice_id: "inv-1",
  number: "INV-1002",
  draw_kind: "deposit",
  draw_index: 1,
  amount: 1500,
});
assert.equal(parsed.ok, true);
assert.equal(parsed.number, "INV-1002");
assert.equal(parsed.draw_kind, "deposit");
assert.equal(parseCreateInvoiceDrawResult(null).ok, false);

const converted = parseConvertEstimateToInvoiceResult({
  ok: true,
  invoice_id: "inv-2",
  number: "INV-1003",
  line_count: 4,
});
assert.equal(converted.ok, true);
assert.equal(converted.line_count, 4);
assert.deepEqual(
  invoiceLinesPayloadForConvert([
    { description: "Roof", quantity: 1, unit: "LS", unitCost: 100, sortOrder: 0 },
  ]),
  [{ description: "Roof", quantity: 1, unit: "LS", unit_cost: 100, sort_order: 0 }],
);

console.log("invoice-draw.test.ts: ok");
