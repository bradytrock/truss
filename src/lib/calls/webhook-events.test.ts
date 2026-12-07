import assert from "node:assert/strict";
import { inboundNumbersFromWebhook, isSipParticipant, sipAttribute } from "./webhook-events.ts";

assert.equal(sipAttribute({ "sip.phoneNumber": "+19455550100" }, "phoneNumber"), "+19455550100");
assert.equal(sipAttribute({ phoneNumber: "+19455550100" }, "phoneNumber"), "+19455550100");
assert.equal(sipAttribute(undefined, "phoneNumber"), "");

assert.equal(isSipParticipant({ identity: "sip_abc" }), true);
assert.equal(isSipParticipant({ identity: "staff_1", attributes: { "sip.callID": "c1" } }), true);
assert.equal(isSipParticipant({ identity: "staff_1" }), false);

const numbers = inboundNumbersFromWebhook({
  attributes: { phoneNumber: "(945) 555-0100", callID: "LK_1" },
  officeLine: "+19453823773",
});
assert.equal(numbers.fromNumber, "+19455550100");
assert.equal(numbers.toNumber, "+19453823773");
assert.equal(numbers.livekitSipCallId, "LK_1");
