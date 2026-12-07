import assert from "node:assert/strict";
import { nextExpenseNumber, nextExpenseSequence } from "./expense-number.ts";

assert.equal(nextExpenseSequence([]), 1001);
assert.equal(nextExpenseSequence(["EXP-1001", "EXP-1044"]), 1045);
assert.equal(nextExpenseNumber(["EXP-1001"]), "EXP-1002");

console.log("expense-number.test.ts: ok");
