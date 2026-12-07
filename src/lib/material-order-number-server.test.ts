import assert from "node:assert/strict";
import {
  isMaterialOrderIdConflict,
  isMissingMaterialOrderNumberTrigger,
  MATERIAL_ORDER_NUMBERS_SQL,
  missingMaterialOrderNumberTriggerMessage,
} from "./supabase/schema-errors.ts";
import { materialOrderInsert, materialOrderLegacyInsert } from "./supabase/mappers.ts";
import { fillMaterialOrder } from "./material-orders.ts";

const order = fillMaterialOrder({
  id: "11111111-1111-4111-8111-111111111111",
  number: "MO-Job-1001",
  jobId: "22222222-2222-4222-8222-222222222222",
});

const withoutNumber = materialOrderInsert(order, "33333333-3333-4333-8333-333333333333");
assert.equal("number" in withoutNumber, false);
assert.equal(withoutNumber.id, order.id);

const withNumber = materialOrderInsert(order, "33333333-3333-4333-8333-333333333333", {
  includeNumber: true,
});
assert.equal(withNumber.number, "MO-Job-1001");

const legacyOmit = materialOrderLegacyInsert(order, "33333333-3333-4333-8333-333333333333", {
  includeNumber: false,
});
assert.equal("number" in legacyOmit, false);

assert.equal(
  isMissingMaterialOrderNumberTrigger({
    code: "23502",
    message: 'null value in column "number" of relation "material_orders" violates not-null constraint',
  }),
  true,
);
assert.equal(
  isMaterialOrderIdConflict({
    code: "23505",
    message: "duplicate key value violates unique constraint \"material_orders_pkey\"",
  }),
  true,
);
assert.match(missingMaterialOrderNumberTriggerMessage(), new RegExp(MATERIAL_ORDER_NUMBERS_SQL));

console.log("material-order-number-server.test.ts ok");
