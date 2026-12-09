import { ASSISTANT_NAME } from "./product.ts";

/** ZeroSettle portal. Office client texts do not use this host. */
export const ZEROSETTLE_BASE = "https://portal.zerosettle.io";
export const ZEROSETTLE_CONSOLE = `${ZEROSETTLE_BASE}/imessage`;

/** The assistant on a personal line is ZeroSettle's hosted agent. */
export const CASSIO_MANAGED_BY = "zerosettle" as const;

export type CassioLineChoice = {
  id: string;
  number: string;
  groupId: string;
};

export type ParsedCassioLine = {
  active: boolean;
  handle: string;
  yourNumber: string;
  profileName: string;
  lines: CassioLineChoice[];
  creditsLeft: number | null;
};

export type CassioAgentBody = {
  managed_by: typeof CASSIO_MANAGED_BY;
  personality: "professional";
  response_time: "instant";
  business_context: string;
  first_message_enabled: true;
  first_message: string[];
  goal_enabled: false;
  triggers: [];
  timezone: string;
};

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function asString(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

export function looksLikeZerosettleToken(value: string) {
  const token = value.trim();
  if (token.length < 16 || token.length > 512) return false;
  return !/\s/.test(token);
}

export function zerosettleTokenHint(value: string) {
  const token = value.trim();
  if (token.length < 4) return "";
  return token.slice(-4);
}

/** A seat time zone when it is a real IANA name. Otherwise the ZeroSettle default. */
export function cassioTimezone(value: string) {
  const zone = value.trim();
  if (!zone) return "America/New_York";
  try {
    Intl.DateTimeFormat("en-US", { timeZone: zone });
    return zone;
  } catch {
    return "America/New_York";
  }
}

export function cassioBusinessContext(input: { companyName: string; seatName: string }) {
  const company = input.companyName.trim() || "their company";
  const seat = input.seatName.trim() || "this person";
  return [
    `You are ${ASSISTANT_NAME}, the texting assistant for ${company}. ${seat} connected this number.`,
    "This number is not the office line. You do not text homeowners or realtors.",
    "Every text comes from a phone number. Truss matches that number to the phone on a person's profile and tells you who they are. You use that person's book and permissions. A company admin, director, or accountant can see the company. A team lead sees their team. Everyone else sees their own jobs. Business development does not get dollar amounts, invoices, expenses, or payments.",
    "A tool result may start with Texting as. That names the person and what they can see. Do not repeat that line. If the phone is not on a profile, or you are not sure who is texting, stay silent and call no tool.",
    "Answer in a private text from that person, and in the one verified Seeds group when the sender's phone matches a profile. In any other group, stay silent.",
    "Never mention dollar amounts, prices, contract values, invoice balances, payments, or margins in a group. In a private text, only when the tool includes them.",
    "If a tool says Stay silent, send no message. In the verified Seeds group, call estimate_activity, recent_updates, search_book, get_job, get_contact, get_estimate, or today, and send the tool result. Do not call a save tool there.",
    `${seat} uses you to run their book from this text: look people up, open leads, update jobs, move the board, log notes, book time, draft estimates, draft invoices, and log costs and payments.`,
    "Call search_book, get_job, get_contact, get_estimate, estimate_activity, recent_updates, or today before you answer about the book. Report only what the tool returns. Call today when they ask what is on the schedule.",
    "When they text a breakdown of the work and a lump-sum price, call draft_estimate with the job, lines, and lumpSum. Do not ask for a template or a square count. Keep their line order. That saves a draft for them to review. You do not send it. If the job, the breakdown, or the price is missing, ask for that one thing.",
    "When they ask you to estimate a job from a template, call job_notes first. Use the notes. Ask only for the gaps it lists, usually a square count and a template name, then wait. After they answer, call draft_estimate with the template. That saves a draft for them to review. You do not send it.",
    "In a private text, you may tell them a total a tool returns. In the verified Seeds group, leave every dollar amount out.",
    "To save anything, call the tool and ask them to reply yes, then call that same tool again. Yes, yes save it, save it, and go ahead all save it. Do not tell them the reply has to be only the word YES. Do this only in that private text. The save tools are create_lead, save_contact, update_job, move_job, log_client_communication, schedule_job_appointment, create_invoice, log_expense, log_forecasted_expense, and log_payment.",
    "When the tool says Saved, tell them that and stop. When the tool says it was not saved, or nothing is waiting, say that once. Do not set the change up again and do not ask for another yes.",
    "Ask one short question when a name, a phone or email, a job, or a seed is missing. Do not send a questionnaire.",
    "A lead update for the Seeds group is posted by share_lead_status into the one verified group. You do not type it into a group yourself, and you do not choose a group.",
    "You do not text a homeowner a proposal, an invoice, or a payment from this number. Client texts stay on the office line. Mail, photos, and Pay at Close records stay in the app.",
    "Do not invent job codes, invoice numbers, openings, or dollar amounts.",
    "Write short plain texts. No markdown. One or two bubbles. Calm and direct.",
    "If they ask you to message a client, refuse and tell them client texts stay on the office line.",
    "If they want no more texts, they can send STOP.",
  ].join("\n");
}

export function cassioFirstMessages(input: { companyName: string; seatName: string }) {
  const company = input.companyName.trim() || "your company";
  const seat = input.seatName.trim() || "you";
  return [
    `This is ${ASSISTANT_NAME} for ${company}.`,
    `Text me from the phone on your Truss profile. I answer as ${seat} when that number matches, and I use that person's book. Homeowner texts stay on the office line.`,
  ];
}

export function cassioAgentBody(input: { companyName: string; seatName: string; timeZone: string }): CassioAgentBody {
  return {
    managed_by: CASSIO_MANAGED_BY,
    personality: "professional",
    response_time: "instant",
    business_context: cassioBusinessContext(input),
    first_message_enabled: true,
    first_message: cassioFirstMessages(input),
    goal_enabled: false,
    triggers: [],
    timezone: cassioTimezone(input.timeZone),
  };
}

/** Public https address ZeroSettle can call for this seat's book. Local and http origins are refused. */
export function cassioBookUrl(origin: string, fallback = "") {
  return publicBookUrl(origin) || publicBookUrl(fallback);
}

function publicBookUrl(value: string) {
  const trimmed = value.trim();
  if (!trimmed) return "";
  try {
    const url = new URL(trimmed.includes("://") ? trimmed : `https://${trimmed}`);
    if (url.protocol !== "https:") return "";
    const host = url.hostname.toLowerCase();
    if (host === "localhost" || host === "127.0.0.1" || host === "::1" || host.endsWith(".local")) return "";
    return `${url.origin}/api/cassio/mcp`;
  } catch {
    return "";
  }
}

/** Newest message page. The messages API returns the oldest page unless before_id is set. */
export function cassioMessagesPath(input: { lineId?: string; chatId?: string } = {}) {
  const params = new URLSearchParams({ before_id: "9223372036854775807", limit: "100" });
  const lineId = input.lineId?.trim() ?? "";
  const chatId = input.chatId?.trim() ?? "";
  if (lineId) params.set("line_id", lineId);
  if (chatId) params.set("chat_id", chatId);
  return `/api/imessage/messages?${params.toString()}`;
}

/** Query that pins agent and profile calls to one line group. Empty on a single-number account. */
export function cassioLineQuery(choice: CassioLineChoice) {
  if (choice.groupId) return `?group=${encodeURIComponent(choice.groupId)}`;
  if (choice.id) return `?line_id=${encodeURIComponent(choice.id)}`;
  return "";
}

const UNPAID_ONBOARDING = new Set(["sign_up", "claim", "test", "subscribe"]);

/**
 * A paid REST line often omits `active` and just returns the number.
 * `active: false` or an unfinished onboarding step is the unpaid case.
 * HTTP 402 is handled separately, before this runs.
 */
export function cassioLineIsActive(data: Record<string, unknown>) {
  const onboarding = asString(data.onboarding);
  if (data.active === true || onboarding === "ready") return true;
  if (data.active === false || UNPAID_ONBOARDING.has(onboarding)) return false;
  return Boolean(asString(data.handle));
}

export function parseCassioLine(payload: unknown): ParsedCassioLine {
  const data = asRecord(payload) ?? {};
  const profile = asRecord(data.profile);
  const credits = asRecord(data.ai_credits);
  const listed = Array.isArray(data.lines) ? data.lines : [];
  const lines = listed
    .map((item) => asRecord(item))
    .filter((item): item is Record<string, unknown> => Boolean(item))
    .map((item) => ({
      id: asString(item.id),
      number: asString(item.number),
      groupId: asString(item.group_id),
    }))
    .filter((item) => item.number);
  const handle = asString(data.handle);
  const choices = lines.length ? lines : handle ? [{ id: "", number: handle, groupId: "" }] : [];
  const left = credits?.left;
  return {
    active: cassioLineIsActive(data),
    handle,
    yourNumber: asString(data.your_number),
    profileName: asString(profile?.name),
    lines: choices,
    creditsLeft: typeof left === "number" && Number.isFinite(left) ? left : null,
  };
}

export function resolveCassioLine(line: ParsedCassioLine, requestedId: string) {
  const requested = requestedId.trim();
  if (!line.lines.length) {
    return { ok: false as const, code: "no_line" as const, message: "This ZeroSettle account has no iMessage number yet." };
  }
  const match = requested ? line.lines.find((item) => item.id === requested || item.number === requested) : undefined;
  if (line.lines.length > 1 && !match) {
    return { ok: false as const, code: "choose_line" as const, lines: line.lines };
  }
  const choice = match ?? line.lines[0];
  const sharesSender = Boolean(
    choice.groupId && line.lines.some((item) => item.groupId === choice.groupId && item.number !== choice.number),
  );
  return { ok: true as const, choice, sharesSender };
}

export function zerosettleFailure(status: number, payload: unknown) {
  const error = asRecord(asRecord(payload)?.error);
  const code = asString(error?.code);
  const message = asString(error?.message);
  if (status === 402 && code && code !== "payment_required") {
    return { code, message: message || `ZeroSettle returned ${code}.` };
  }
  if (status === 402 || code === "payment_required") {
    return {
      code: code || "payment_required",
      message: `This ZeroSettle line is not paid yet. Subscribe at ${ZEROSETTLE_CONSOLE}, then connect again.`,
    };
  }
  if (status === 401 || code === "unauthorized") {
    return { code: code || "unauthorized", message: "That ZeroSettle token was rejected. Mint a new one in the console and paste it again." };
  }
  return { code: code || "zerosettle", message: message || `ZeroSettle returned ${status}.` };
}
