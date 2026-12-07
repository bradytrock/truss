/** Default spoken/displayed disclosure for Texas two-party recording consent. */
export const DEFAULT_CALL_CONSENT_NOTICE =
  "This call may be recorded or transcribed for quality and our job records. Continuing means you agree.";

export type CallRecordingStatus = "" | "none" | "pending" | "ready" | "failed" | "unavailable";

export function normalizeConsentNotice(value: string | null | undefined) {
  const trimmed = (value ?? "").trim();
  return trimmed || DEFAULT_CALL_CONSENT_NOTICE;
}

export function shouldShowConsentBanner(options: {
  recordingEnabled: boolean;
  direction: "inbound" | "outbound";
  playOnOutbound: boolean;
  playOnInbound: boolean;
}) {
  if (!options.recordingEnabled) return false;
  return options.direction === "outbound" ? options.playOnOutbound : options.playOnInbound;
}

export function recordingStatusLabel(status: string | null | undefined) {
  switch ((status ?? "").trim()) {
    case "pending":
      return "Recording processing";
    case "ready":
      return "Recording ready";
    case "failed":
      return "Recording failed";
    case "unavailable":
      return "Recording unavailable";
    case "none":
    case "":
      return "Not recorded";
    default:
      return status?.trim() || "Not recorded";
  }
}

/** Host env needed before LiveKit Cloud can store call recordings. */
export function callingCredentialChecklist(env: {
  livekitConfigured: boolean;
  photonLinked: boolean;
  officeLineSet: boolean;
  trunksProvisioned: boolean;
  recordingEnabled: boolean;
}) {
  return [
    {
      id: "livekit",
      label: "LIVEKIT_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET on the host",
      ready: env.livekitConfigured,
    },
    {
      id: "photon",
      label: "Photon project linked under Settings → Photon",
      ready: env.photonLinked,
    },
    {
      id: "office-line",
      label: "Office calling line saved (E.164)",
      ready: env.officeLineSet,
    },
    {
      id: "trunks",
      label: "LiveKit inbound + outbound SIP trunks provisioned",
      ready: env.trunksProvisioned,
    },
    {
      id: "recording",
      label: "Call recording (optional) — enable in Calling settings after LiveKit egress is available",
      ready: !env.recordingEnabled || env.livekitConfigured,
    },
  ] as const;
}
