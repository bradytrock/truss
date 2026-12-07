import assert from "node:assert/strict";
import { fillMaterialOrder, materialOrderStatusPatch, parseMaterialOrderStatus } from "./material-orders.ts";
import { materialOrderStatusLabel } from "./material-order-presentation.ts";

assert.equal(parseMaterialOrderStatus("returned"), "returned");
assert.equal(materialOrderStatusLabel("returned"), "Returned");

const draft = fillMaterialOrder({ id: "mo-1", number: "MO-1", jobId: "job-1" });
assert.equal(draft.estimateId, null);
assert.equal(draft.confirmedAt, null);

const at = "2026-12-07T15:00:00.000Z";
assert.deepEqual(materialOrderStatusPatch(draft, "sent", at), {
  status: "sent",
  sentAt: at,
  confirmedAt: null,
  deliveredAt: null,
  returnedAt: null,
});

const sent = fillMaterialOrder({ ...draft, status: "sent", sentAt: "2026-12-01T00:00:00.000Z" });
const confirmed = materialOrderStatusPatch(sent, "confirmed", at);
assert.equal(confirmed.sentAt, "2026-12-01T00:00:00.000Z");
assert.equal(confirmed.confirmedAt, at);

const delivered = fillMaterialOrder({
  ...sent,
  status: "delivered",
  confirmedAt: "2026-12-02T00:00:00.000Z",
  deliveredAt: "2026-12-03T00:00:00.000Z",
});
const returned = materialOrderStatusPatch(delivered, "returned", at);
assert.equal(returned.status, "returned");
assert.equal(returned.returnedAt, at);
assert.equal(returned.deliveredAt, "2026-12-03T00:00:00.000Z");

assert.deepEqual(materialOrderStatusPatch(delivered, "draft", at), {
  status: "draft",
  sentAt: null,
  confirmedAt: null,
  deliveredAt: null,
  returnedAt: null,
});

console.log("material-orders-lifecycle.test.ts ok");
