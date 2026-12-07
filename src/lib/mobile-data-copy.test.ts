import assert from "node:assert/strict";
import { mapMobileClaimStatus, mapMobileSupplementStatus } from "./mobile-data-copy.ts";

assert.equal(mapMobileClaimStatus("filed"), "intake");
assert.equal(mapMobileClaimStatus("approved"), "approved");
assert.equal(mapMobileClaimStatus("supplementing"), "supplementing");
assert.equal(mapMobileClaimStatus("unknown"), "intake");

assert.equal(mapMobileSupplementStatus("requested"), "submitted");
assert.equal(mapMobileSupplementStatus("approved"), "approved");
assert.equal(mapMobileSupplementStatus("draft"), "draft");

console.log("mobile-data-copy.test.ts: ok");
