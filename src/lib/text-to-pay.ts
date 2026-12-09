import { formatMoney } from "@/lib/format";
import {
  cardPayRemaining,
  pendingCardOnInvoice,
  postedPaidOnInvoice,
  roundCents,
} from "@/lib/payment-posting";
import { firstName, looksLikePhone, toE164 } from "@/lib/phone";
import { messageCarriesLink } from "@/lib/share-link";
import type { InvoiceLine, Payment } from "@/lib/types";

/** Stripe Checkout rejects charges under $0.50. */
export const TEXT_TO_PAY_MIN_CENTS = 50;

/** Checkout sessions can live at most 24 hours. Stay inside that window. */
export const TEXT_TO_PAY_LINK_TTL_SECONDS = 23 * 60 * 60;

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isUuid(value: string | null | undefined): value is string {
  return Boolean(value && UUID_RE.test(value));
}

export type TextPayPerson = {
  id: string;
  name: string;
  phone: string;
  title?: string;
  isReferralPartner?: boolean;
};

export type TextPaySendRecord = {
  id: string;
  phone: string;
  name: string;
  sentAt: string;
  sentBy: string;
};

export type TextPayLinkRecord = {
  id: string;
  amount: number;
  url: string;
  expiresAt: string | null;
  paidAt: string | null;
  paymentId: string | null;
  checkoutSessionId: string;
  createdBy: string;
  sends: TextPaySendRecord[];
};

export type TextPayStanding = "unpaid" | "pending" | "paid";

/** Posted balance minus pending card charges — the same figure the pay button uses. */
export function textToPayCollectible(input: { total: number; postedPaid: number; pending: number }) {
  const postedBalance = Math.max(0, roundCents(input.total) - roundCents(input.postedPaid));
  return cardPayRemaining(postedBalance, input.pending);
}

export function textToPayCollectibleFromBooks(
  invoiceId: string,
  lines: InvoiceLine[],
  payments: Payment[],
) {
  const total = lines
    .filter((line) => line.invoiceId === invoiceId)
    .reduce((sum, line) => sum + line.quantity * line.unitCost, 0);
  return textToPayCollectible({
    total,
    postedPaid: postedPaidOnInvoice(invoiceId, payments),
    pending: pendingCardOnInvoice(invoiceId, payments),
  });
}

function dollarsToCents(amount: number) {
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  return Math.round(amount * 100);
}

/** Cents Stripe will charge, or 0 when the balance cannot be charged. */
export function textToPayChargeCents(balance: number) {
  const cents = dollarsToCents(roundCents(balance));
  return cents >= TEXT_TO_PAY_MIN_CENTS ? cents : 0;
}

export function textToPayGuard(input: {
  balance: number;
  mobileCount: number;
  status?: string | null;
}): { ok: true; amountCents: number } | { ok: false; reason: string } {
  if (input.status === "void") {
    return { ok: false, reason: "This invoice is void." };
  }
  const amountCents = textToPayChargeCents(input.balance);
  if (amountCents < TEXT_TO_PAY_MIN_CENTS) {
    if (!(input.balance > 0)) {
      return { ok: false, reason: "Nothing left to collect on this invoice." };
    }
    return { ok: false, reason: "The balance is too small to charge by card." };
  }
  if (input.mobileCount < 1) {
    return {
      ok: false,
      reason: "Add a mobile number for the homeowner before texting a payment link.",
    };
  }
  return { ok: true, amountCents };
}

/** Homeowners with a mobile number. Adjusters and referral partners are left out. */
export function textToPayRecipientAllowed(input: { title?: string; isReferralPartner?: boolean }) {
  if (input.isReferralPartner) return false;
  return !/\badjuster\b/i.test(input.title ?? "");
}

export function textToPayRecipients<T extends TextPayPerson>(people: T[]) {
  return people.filter(
    (person) => textToPayRecipientAllowed(person) && looksLikePhone(person.phone),
  );
}

/**
 * Job homeowners first, including a second homeowner. Share contacts are only
 * a fallback when nobody on the job has a mobile number.
 */
export function textToPayAudience(input: { homeowners: TextPayPerson[]; shareContacts: TextPayPerson[] }) {
  const homeowners = textToPayRecipients(input.homeowners);
  if (homeowners.length > 0) return homeowners;
  return textToPayRecipients(input.shareContacts);
}

export function textToPayMessage(input: {
  company: string;
  customer: string;
  number: string;
  amount: number;
  url: string;
}) {
  const company = input.company.trim() || "Your contractor";
  const number = input.number.trim() || "your invoice";
  const amount = formatMoney(input.amount);
  const who = input.customer.trim();
  const hello = who ? `Hi ${firstName(who)},` : "Hi,";
  return `${hello} ${company} sent a link to pay ${amount} on invoice ${number}. Pay here: ${input.url}`;
}

export function textToPayExpiresAt(now = Date.now()) {
  const unix = Math.floor(now / 1000) + TEXT_TO_PAY_LINK_TTL_SECONDS;
  return { unix, iso: new Date(unix * 1000).toISOString() };
}

export function withTextToPayCheckoutFields(params: Record<string, string>, expiresAtUnix: number) {
  return {
    ...params,
    expires_at: String(expiresAtUnix),
    "metadata[source]": "text_to_pay",
    "payment_intent_data[metadata][source]": "text_to_pay",
  };
}

export function reusablePayLink<T extends Pick<TextPayLinkRecord, "amount" | "url" | "expiresAt" | "paidAt" | "checkoutSessionId">>(
  links: T[],
  amount: number,
  now = Date.now(),
) {
  const cents = textToPayChargeCents(amount);
  if (cents < TEXT_TO_PAY_MIN_CENTS) return null;
  const open = links.filter((link) => {
    if (link.paidAt) return false;
    if (!link.url || !link.checkoutSessionId) return false;
    if (textToPayChargeCents(link.amount) !== cents) return false;
    if (!link.expiresAt) return false;
    const expires = Date.parse(link.expiresAt);
    return Number.isFinite(expires) && expires > now;
  });
  open.sort((a, b) => (b.expiresAt ?? "").localeCompare(a.expiresAt ?? ""));
  return open[0] ?? null;
}

/**
 * A text leaves the building only when the staff member is on the send step
 * and has confirmed it. Preparing a link, previewing it, or closing the dialog
 * does not qualify.
 */
export function textToPayWillSend(input: { phase: "preview" | "send"; confirmed: boolean }) {
  return input.phase === "send" && input.confirmed === true;
}

export async function dispatchTextToPay<TLink, TDelivery>(input: {
  phase: "preview" | "send";
  confirmed: boolean;
  createLink: () => Promise<TLink>;
  deliver: (link: TLink) => Promise<TDelivery>;
}) {
  const link = await input.createLink();
  if (!textToPayWillSend(input)) return { link, sent: false as const };
  const delivery = await input.deliver(link);
  return { link, sent: true as const, delivery };
}

export function textToPaySendBlocked(input: {
  content: string;
  url: string;
  recipients: { phone: string }[];
}) {
  if (!input.url.trim()) return "Create a payment link before sending.";
  if (!messageCarriesLink(input.content, input.url)) {
    return "The text has to include the payment link.";
  }
  if (!input.recipients.some((recipient) => looksLikePhone(recipient.phone))) {
    return "Choose a mobile number.";
  }
  return null;
}

export function dedupeTextPayPhones<T extends { to: string }>(recipients: T[]) {
  const seen = new Set<string>();
  const kept: T[] = [];
  for (const recipient of recipients) {
    const phone = toE164(recipient.to);
    if (!phone || seen.has(phone)) continue;
    seen.add(phone);
    kept.push({ ...recipient, to: phone });
  }
  return kept;
}

export function textPayRecipientBlockReason(input: {
  phone: string;
  contactId?: string | null;
  contacts: TextPayPerson[];
}) {
  if (!looksLikePhone(input.phone)) return "Enter a valid mobile number.";
  const byId = input.contactId
    ? input.contacts.find((contact) => contact.id === input.contactId)
    : undefined;
  if (byId && !textToPayRecipientAllowed(byId)) {
    return "Text to pay goes to the homeowner. Adjusters are not texted.";
  }
  const target = toE164(input.phone);
  const phoneMatches = input.contacts.filter((contact) => toE164(contact.phone) === target);
  if (phoneMatches.some((contact) => !textToPayRecipientAllowed(contact))) {
    return "Text to pay goes to the homeowner. Adjusters are not texted.";
  }
  return null;
}

export function textToPayPaidLabel(input: {
  paidAt: string | null;
  payment?: { postingStatus?: string | null } | null;
}): TextPayStanding {
  const status = input.payment?.postingStatus;
  if (status === "rejected") return "unpaid";
  if (status === "pending") return "pending";
  if (status === "posted") return "paid";
  if (input.paidAt) return "pending";
  return "unpaid";
}

export function textPayPaymentForLink(
  link: Pick<TextPayLinkRecord, "paymentId" | "checkoutSessionId">,
  payments: Payment[],
) {
  return (
    payments.find(
      (payment) =>
        (link.paymentId && payment.id === link.paymentId) ||
        (link.checkoutSessionId && payment.stripeCheckoutSessionId === link.checkoutSessionId),
    ) ?? null
  );
}

/** The link staff should see: one that was texted or paid. An unsent draft stays quiet. */
export function textToPayStatusLink(links: TextPayLinkRecord[]) {
  const visible = links.filter((link) => link.sends.length > 0 || link.paidAt);
  if (visible.length === 0) return null;
  return [...visible].sort((a, b) => {
    const aAt = [...a.sends].sort((left, right) => right.sentAt.localeCompare(left.sentAt))[0]?.sentAt || a.paidAt || "";
    const bAt = [...b.sends].sort((left, right) => right.sentAt.localeCompare(left.sentAt))[0]?.sentAt || b.paidAt || "";
    return bAt.localeCompare(aAt);
  })[0];
}

export function textToPayChargeDollars(amountCents: number) {
  return Math.round(amountCents) / 100;
}
