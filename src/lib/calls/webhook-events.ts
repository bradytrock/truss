import { toE164 } from "../phone.ts";

export function sipAttribute(attrs: Record<string, string> | undefined, key: string) {
  if (!attrs) return "";
  return attrs[key] || attrs[`sip.${key}`] || "";
}

export function isSipParticipant(options: {
  identity?: string;
  attributes?: Record<string, string>;
}) {
  const identity = options.identity || "";
  const attrs = options.attributes || {};
  return (
    identity.startsWith("sip_") ||
    Boolean(sipAttribute(attrs, "callID") || sipAttribute(attrs, "phoneNumber") || attrs["sip.callID"])
  );
}

export function inboundNumbersFromWebhook(options: {
  attributes?: Record<string, string>;
  participantName?: string;
  officeLine?: string;
}) {
  const attrs = options.attributes || {};
  const fromNumber =
    toE164(sipAttribute(attrs, "phoneNumber") || sipAttribute(attrs, "trunkPhoneNumber") || options.participantName || "") ||
    sipAttribute(attrs, "phoneNumber") ||
    "";
  const toNumber =
    toE164(options.officeLine || "") || toE164(sipAttribute(attrs, "trunkPhoneNumber")) || "";
  return {
    fromNumber,
    toNumber,
    livekitSipCallId: sipAttribute(attrs, "callID"),
  };
}
