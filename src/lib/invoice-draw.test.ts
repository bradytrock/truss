import assert from "node:assert/strict";
import {
  dueDatePlusDays,
  invoiceDrawDefaults,
  isInvoiceDrawKind,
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

console.log("invoice-draw.test.ts: ok");
