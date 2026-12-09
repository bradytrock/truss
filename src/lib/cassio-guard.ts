import { toE164 } from "./phone.ts";

export const CASSIO_SILENCE =
  "Stay silent. Do not mention the book, any person, a job, an estimate, or any amount.";

export type CassioAudience = "owner_dm" | "seeds" | "group" | "other" | "unknown";

export type CassioMessage = {
  chatId: string;
  handle: string;
  text: string;
  direction: string;
  ts: number;
};

const YES =
  /^(?:yes|yep|yeah|yup|ok|okay|sure|confirm|confirmed|save|save it|do it|go ahead|please do)(?:[, ]+(?:please|save(?: it)?|do it|go ahead|confirm(?:ed)?))*[.!\s]*$/i;
const MONEY =
  /\$\s?\d|\b(?:contract value|balance due|invoice total|amount due|gross margin|net profit|dollar amount)\b/i;

export function phonesMatch(left: string, right: string) {
  const a = toE164(left);
  const b = toE164(right);
  if (!a || !b) return false;
  return a === b || a.slice(-10) === b.slice(-10);
}

export function isOwnerHandle(handle: string, ownerPhones: string[]) {
  return ownerPhones.some((phone) => phonesMatch(handle, phone));
}

export function isCassioYes(text: string) {
  const cleaned = text.trim().replace(/\s+/g, " ");
  if (!cleaned || cleaned.length > 48) return false;
  if (/\b(?:but|instead|except|don't|dont|wait|change|actually|no)\b/i.test(cleaned)) return false;
  return YES.test(cleaned);
}

export function textHasFinancials(text: string) {
  return MONEY.test(text);
}

/** Drop prices so a note can be read in a group without repeating an amount. */
export function redactFinancials(text: string) {
  return text
    .replace(/\$\s?\d+(?:,\d{3})*(?:\.\d+)?/g, "")
    .replace(/\b(?:contract value|balance due|invoice total|amount due|gross margin|net profit|dollar amount)\b/gi, "")
    .replace(/\s{2,}/g, " ")
    .replace(/\s+([,.;])/g, "$1")
    .trim();
}

/** A Seeds-group line. Empty when the text mentions money, so the group gets nothing. */
export function publicSeedLine(text: string) {
  const stripped = text.replace(/\s+/g, " ").trim();
  if (!stripped || textHasFinancials(stripped)) return "";
  return stripped;
}

export function parseZerosettleMessages(payload: unknown): CassioMessage[] {
  const root = payload && typeof payload === "object" ? (payload as Record<string, unknown>) : {};
  const lists = [root.messages, root.data, Array.isArray(payload) ? payload : null];
  const found: CassioMessage[] = [];
  for (const list of lists) {
    if (!Array.isArray(list)) continue;
    for (const item of list) {
      if (!item || typeof item !== "object") continue;
      const row = item as Record<string, unknown>;
      const ts = typeof row.ts_ms === "number" ? row.ts_ms : 0;
      found.push({
        chatId: typeof row.chat_id === "string" ? row.chat_id : "",
        handle: typeof row.handle === "string" ? row.handle : "",
        text: typeof row.text === "string" ? row.text : "",
        direction: typeof row.direction === "string" ? row.direction : "",
        ts,
      });
    }
  }
  return found;
}

export type CassioChannel = "dm" | "seeds" | "group" | "unknown";

function channelOf(message: CassioMessage, seedChatId: string): CassioChannel {
  const chatId = message.chatId.trim();
  if (chatId) return seedChatId && chatId === seedChatId ? "seeds" : "group";
  if (!message.handle.trim()) return "unknown";
  return "dm";
}

function audienceFor(channel: CassioChannel, senderKnown: boolean): CassioAudience {
  if (channel === "dm") return senderKnown ? "owner_dm" : "other";
  if (channel === "seeds") return senderKnown ? "seeds" : "unknown";
  if (channel === "group") return "group";
  return "unknown";
}

/**
 * The newest inbound text, when every recent text is in the same chat.
 * Mixed or stale context returns no handle, so the book stays closed.
 */
export function cassioConversation(input: {
  messages: CassioMessage[];
  seedChatId?: string;
  now?: number;
}): { channel: CassioChannel; handle: string; text: string } {
  const now = input.now ?? Date.now();
  const seedChatId = (input.seedChatId ?? "").trim();
  const inbound = input.messages
    .filter((message) => message.direction === "in")
    .sort((a, b) => b.ts - a.ts);
  const newest = inbound[0];
  if (!newest) return { channel: "unknown", handle: "", text: "" };
  const fresh = (message: CassioMessage) => message.ts <= 0 || now - message.ts <= 120_000;
  if (!fresh(newest)) return { channel: "unknown", handle: "", text: "" };
  const recent = inbound.filter((message) => message.ts <= 0 || now - message.ts <= 20_000);
  const sample = recent.length > 0 ? recent : [newest];
  const kinds = new Set(sample.map((message) => channelOf(message, seedChatId)));
  if (kinds.size !== 1) return { channel: "unknown", handle: "", text: "" };
  const channel = kinds.values().next().value ?? "unknown";
  return { channel, handle: newest.handle.trim(), text: newest.text };
}

/**
 * A private text is answered only when the sending phone matches one profile.
 * The verified Seeds chat uses that same person. Any other group stays quiet.
 */
export function cassioAudience(input: {
  messages: CassioMessage[];
  seedChatId?: string;
  now?: number;
  senderKnown?: boolean;
}): CassioAudience {
  const conversation = cassioConversation(input);
  return audienceFor(conversation.channel, input.senderKnown === true);
}

export function cassioMayAnswer(audience: CassioAudience) {
  return audience === "owner_dm" || audience === "seeds";
}

export function guardToolText(audience: CassioAudience, text: string) {
  if (!cassioMayAnswer(audience)) return CASSIO_SILENCE;
  if (audience !== "owner_dm" && textHasFinancials(text)) return CASSIO_SILENCE;
  return text;
}
