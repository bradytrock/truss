import assert from "node:assert/strict";
import {
  DEFAULT_CALL_CONSENT_NOTICE,
  callingCredentialChecklist,
  normalizeConsentNotice,
  recordingStatusLabel,
  shouldShowConsentBanner,
} from "./compliance.ts";

assert.equal(normalizeConsentNotice(""), DEFAULT_CALL_CONSENT_NOTICE);
assert.equal(normalizeConsentNotice("  Custom notice.  "), "Custom notice.");

assert.equal(
  shouldShowConsentBanner({
    recordingEnabled: false,
    direction: "outbound",
    playOnOutbound: true,
    playOnInbound: true,
  }),
  false,
);
assert.equal(
  shouldShowConsentBanner({
    recordingEnabled: true,
    direction: "outbound",
    playOnOutbound: true,
    playOnInbound: false,
  }),
  true,
);
assert.equal(
  shouldShowConsentBanner({
    recordingEnabled: true,
    direction: "inbound",
    playOnOutbound: true,
    playOnInbound: false,
  }),
  false,
);

assert.equal(recordingStatusLabel("ready"), "Recording ready");
assert.equal(recordingStatusLabel(""), "Not recorded");

const checklist = callingCredentialChecklist({
  livekitConfigured: false,
  photonLinked: true,
  officeLineSet: true,
  trunksProvisioned: false,
  recordingEnabled: false,
});
assert.equal(checklist.find((item) => item.id === "livekit")?.ready, false);
assert.equal(checklist.find((item) => item.id === "photon")?.ready, true);
assert.equal(checklist.find((item) => item.id === "trunks")?.ready, false);
