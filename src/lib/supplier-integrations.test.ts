import assert from "node:assert/strict";
import {
  matchSupplierProvider,
  supplierCredentialGaps,
  supplierProviderDefinition,
  supplierSubmitState,
} from "./supplier-integrations.ts";

assert.equal(matchSupplierProvider("ABC Supply")?.id, "abc_supply");
assert.equal(matchSupplierProvider("SRS Distribution")?.id, "srs_roof_hub");
assert.equal(matchSupplierProvider("Beacon Roofing Supply")?.id, "beacon_pro");
assert.equal(matchSupplierProvider("Joe's Gutters"), null);

const abc = supplierProviderDefinition("abc_supply");
assert.ok(abc);
assert.equal(abc.apiReady, false);
assert.ok(abc.partnerNeeds.length >= 4);
assert.deepEqual(
  supplierCredentialGaps(abc, { accountNumber: "", branch: "Dallas", username: "office", apiKey: "secret" }),
  ["Account number"],
);

const emailOnly = supplierSubmitState({ vendor: "ABC Supply" });
assert.equal(emailOnly.mode, "email");
assert.match(emailOnly.message, /not connected/i);

const saved = supplierSubmitState({
  vendor: "Beacon PRO+",
  connection: {
    provider: "beacon_pro",
    accountNumber: "1",
    branch: "",
    username: "u",
    apiKeyHint: "••••1234",
    notes: "",
    linked: true,
    linkedAt: "2026-12-07T00:00:00.000Z",
    linkedBy: "Brady",
    updatedAt: "2026-12-07T00:00:00.000Z",
  },
});
assert.equal(saved.mode, "email_until_api");
assert.match(saved.message, /still email/i);

console.log("supplier-integrations.test.ts ok");
