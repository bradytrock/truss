import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { formatMoney } from "./format.ts";
import type { InvoiceLine, Payment } from "./types.ts";
import {
  dedupeTextPayPhones,
  dispatchTextToPay,
  reusablePayLink,
  textPayRecipientBlockReason,
  textToPayAudience,
  textToPayChargeCents,
  textToPayCollectible,
  textToPayCollectibleFromBooks,
  textToPayGuard,
  textToPayMessage,
  textToPayPaidLabel,
  textToPayRecipients,
  textToPaySendBlocked,
  textToPayStatusLink,
  textToPayWillSend,
  withTextToPayCheckoutFields,
  type TextPayLinkRecord,
} from "./text-to-pay.ts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

function line(amount: number): InvoiceLine {
  return {
    id: "line",
    invoiceId: "inv",
    description: "Roof",
    quantity: 1,
    unit: "LS",
    unitCost: amount,
    sortOrder: 0,
  };
}

function payment(partial: Partial<Payment> & Pick<Payment, "amount" | "postingStatus">): Payment {
  return {
    id: partial.id ?? "pay",
    invoiceId: "inv",
    jobId: "job",
    amount: partial.amount,
    method: partial.method ?? "card",
    paidAt: partial.paidAt ?? "2026-12-09T12:00:00.000Z",
    reference: "",
    receiptUrl: "",
    receiptStoragePath: null,
    qbStatus: "not_in_qb",
    createdBy: "stripe",
    postingStatus: partial.postingStatus,
    stripeCheckoutSessionId: partial.stripeCheckoutSessionId,
  };
}

assert.equal(textToPayChargeCents(0), 0);
assert.equal(textToPayChargeCents(-20), 0);
assert.equal(textToPayChargeCents(0.49), 0);
assert.equal(textToPayChargeCents(0.5), 50);
assert.equal(textToPayChargeCents(1250.5), 125050);
assert.equal(textToPayChargeCents(Number.NaN), 0);

assert.equal(textToPayCollectible({ total: 1000, postedPaid: 400, pending: 100 }), 500);
assert.equal(textToPayCollectible({ total: 1000, postedPaid: 400, pending: 600 }), 0);
assert.equal(
  textToPayCollectibleFromBooks("inv", [line(1000)], [payment({ amount: 250, postingStatus: "posted" })]),
  750,
);
assert.equal(
  textToPayCollectibleFromBooks("inv", [line(1000)], [
    payment({ amount: 250, postingStatus: "posted" }),
    payment({ id: "pending", amount: 750, postingStatus: "pending" }),
  ]),
  0,
);

assert.deepEqual(textToPayGuard({ balance: 0, mobileCount: 1, status: "sent" }), {
  ok: false,
  reason: "Nothing left to collect on this invoice.",
});
assert.equal(textToPayGuard({ balance: 0.25, mobileCount: 2 }).ok, false);
assert.equal(textToPayGuard({ balance: 800, mobileCount: 0, status: "sent" }).ok, false);
assert.equal(textToPayGuard({ balance: 800, mobileCount: 1, status: "void" }).ok, false);
const ready = textToPayGuard({ balance: 800, mobileCount: 2, status: "sent" });
assert.equal(ready.ok, true);
if (ready.ok) assert.equal(ready.amountCents, 80000);

const jane = { id: "jane", name: "Jane Homeowner", phone: "(214) 555-0100", title: "Homeowner" };
const sam = { id: "sam", name: "Sam Homeowner", phone: "2145550199", title: "" };
const adjuster = { id: "adj", name: "Pat Adjuster", phone: "(214) 555-0177", title: "Insurance adjuster" };
const partner = {
  id: "ref",
  name: "Riley Agent",
  phone: "(214) 555-0166",
  title: "Realtor",
  isReferralPartner: true,
};
const noPhone = { id: "quiet", name: "Quiet Owner", phone: "", title: "Homeowner" };

assert.deepEqual(
  textToPayRecipients([jane, sam, adjuster, partner, noPhone]).map((person) => person.id),
  ["jane", "sam"],
);
assert.deepEqual(
  textToPayAudience({
    homeowners: [jane, sam, adjuster],
    shareContacts: [{ id: "other", name: "Other", phone: "(303) 555-0101", title: "Homeowner" }],
  }).map((person) => person.id),
  ["jane", "sam"],
);
assert.deepEqual(
  textToPayAudience({
    homeowners: [noPhone, adjuster],
    shareContacts: [sam],
  }).map((person) => person.id),
  ["sam"],
);

const url = "https://checkout.stripe.com/c/pay/cs_test_abc";
const message = textToPayMessage({
  company: "Summit Roofing",
  customer: "Jane Homeowner",
  number: "INV-1042",
  amount: 1250.5,
  url,
});
assert.match(message, /^Hi Jane,/);
assert.ok(message.includes("Summit Roofing"));
assert.ok(message.includes(formatMoney(1250.5)));
assert.ok(message.includes("INV-1042"));
assert.ok(message.includes(url));
assert.match(
  textToPayMessage({ company: "", customer: "", number: "", amount: 10, url }),
  /^Hi, Your contractor sent a link to pay/,
);

const now = Date.parse("2026-12-09T12:00:00.000Z");
const openLink = {
  id: "link-open",
  amount: 1250.5,
  url,
  expiresAt: "2026-12-10T10:00:00.000Z",
  paidAt: null,
  checkoutSessionId: "cs_test_abc",
};
assert.equal(reusablePayLink([openLink], 1250.5, now)?.id, "link-open");
assert.equal(reusablePayLink([openLink], 900, now), null);
assert.equal(reusablePayLink([{ ...openLink, paidAt: "2026-12-09T15:00:00.000Z" }], 1250.5, now), null);
assert.equal(
  reusablePayLink([{ ...openLink, expiresAt: "2026-12-09T11:00:00.000Z" }], 1250.5, now),
  null,
);
assert.equal(reusablePayLink([openLink], 1250.5, Date.parse(openLink.expiresAt)), null);

const params = withTextToPayCheckoutFields(
  {
    mode: "payment",
    "line_items[0][price_data][unit_amount]": "125050",
    success_url: "https://crmtrock.com/share/i/tok_abc?paid=1",
    "metadata[kind]": "invoice",
    "metadata[company_id]": "11111111-1111-4111-8111-111111111111",
    "metadata[invoice_id]": "22222222-2222-4222-8222-222222222222",
    "metadata[job_id]": "33333333-3333-4333-8333-333333333333",
    "payment_intent_data[metadata][invoice_id]": "22222222-2222-4222-8222-222222222222",
  },
  1_800_000_000,
);
assert.equal(params["metadata[kind]"], "invoice");
assert.equal(params["metadata[company_id]"], "11111111-1111-4111-8111-111111111111");
assert.equal(params["metadata[invoice_id]"], "22222222-2222-4222-8222-222222222222");
assert.equal(params["metadata[job_id]"], "33333333-3333-4333-8333-333333333333");
assert.equal(params["payment_intent_data[metadata][invoice_id]"], "22222222-2222-4222-8222-222222222222");
assert.equal(params["line_items[0][price_data][unit_amount]"], "125050");
assert.equal(params["metadata[source]"], "text_to_pay");
assert.equal(params["payment_intent_data[metadata][source]"], "text_to_pay");
assert.equal(params.expires_at, "1800000000");
assert.equal(params.success_url, "https://crmtrock.com/share/i/tok_abc?paid=1");

assert.equal(textToPayWillSend({ phase: "preview", confirmed: false }), false);
assert.equal(textToPayWillSend({ phase: "preview", confirmed: true }), false);
assert.equal(textToPayWillSend({ phase: "send", confirmed: false }), false);
assert.equal(textToPayWillSend({ phase: "send", confirmed: true }), true);

let deliveries = 0;
const preview = await dispatchTextToPay({
  phase: "preview",
  confirmed: true,
  createLink: async () => ({ url }),
  deliver: async () => {
    deliveries += 1;
    return "sent";
  },
});
assert.equal(preview.sent, false);
assert.equal(deliveries, 0);

const unconfirmed = await dispatchTextToPay({
  phase: "send",
  confirmed: false,
  createLink: async () => ({ url }),
  deliver: async () => {
    deliveries += 1;
    return "sent";
  },
});
assert.equal(unconfirmed.sent, false);
assert.equal(deliveries, 0);

const sent = await dispatchTextToPay({
  phase: "send",
  confirmed: true,
  createLink: async () => ({ url }),
  deliver: async () => {
    deliveries += 1;
    return "sent";
  },
});
assert.equal(sent.sent, true);
assert.equal(deliveries, 1);
if (sent.sent) assert.equal(sent.delivery, "sent");

assert.equal(textToPaySendBlocked({ content: message, url, recipients: [] }), "Choose a mobile number.");
assert.equal(
  textToPaySendBlocked({ content: "Pay us when you can.", url, recipients: [{ phone: jane.phone }] }),
  "The text has to include the payment link.",
);
assert.equal(textToPaySendBlocked({ content: message, url, recipients: [{ phone: jane.phone }] }), null);

assert.deepEqual(
  dedupeTextPayPhones([
    { to: "(214) 555-0100", name: "Jane" },
    { to: "+12145550100", name: "Jane again" },
    { to: "not a phone", name: "Nope" },
    { to: "2145550199", name: "Sam" },
  ]).map((row) => row.to),
  ["+12145550100", "+12145550199"],
);

assert.equal(
  textPayRecipientBlockReason({
    phone: adjuster.phone,
    contactId: adjuster.id,
    contacts: [adjuster, jane],
  }),
  "Text to pay goes to the homeowner. Adjusters are not texted.",
);
assert.equal(
  textPayRecipientBlockReason({
    phone: jane.phone,
    contactId: jane.id,
    contacts: [jane],
  }),
  null,
);
assert.equal(
  textPayRecipientBlockReason({
    phone: partner.phone,
    contacts: [partner],
  }),
  "Text to pay goes to the homeowner. Adjusters are not texted.",
);

assert.equal(textToPayPaidLabel({ paidAt: null, payment: null }), "unpaid");
assert.equal(textToPayPaidLabel({ paidAt: "2026-12-09T12:00:00.000Z", payment: { postingStatus: "pending" } }), "pending");
assert.equal(textToPayPaidLabel({ paidAt: "2026-12-09T12:00:00.000Z", payment: { postingStatus: "posted" } }), "paid");
assert.equal(textToPayPaidLabel({ paidAt: "2026-12-09T12:00:00.000Z", payment: { postingStatus: "rejected" } }), "unpaid");
assert.equal(textToPayPaidLabel({ paidAt: "2026-12-09T12:00:00.000Z", payment: null }), "pending");

function link(partial: Partial<TextPayLinkRecord> & Pick<TextPayLinkRecord, "id">): TextPayLinkRecord {
  return {
    id: partial.id,
    amount: partial.amount ?? 10,
    url: partial.url ?? url,
    expiresAt: partial.expiresAt ?? null,
    paidAt: partial.paidAt ?? null,
    paymentId: partial.paymentId ?? null,
    checkoutSessionId: partial.checkoutSessionId ?? "cs_test",
    createdBy: partial.createdBy ?? "Brady",
    sends: partial.sends ?? [],
  };
}

assert.equal(textToPayStatusLink([link({ id: "draft" })]), null);
assert.equal(
  textToPayStatusLink([
    link({
      id: "older",
      sends: [{ id: "s1", phone: "+12145550100", name: "Jane", sentAt: "2026-12-01T00:00:00.000Z", sentBy: "Ada" }],
    }),
    link({
      id: "newer",
      sends: [{ id: "s2", phone: "+12145550199", name: "Sam", sentAt: "2026-12-09T00:00:00.000Z", sentBy: "Brady" }],
    }),
  ])?.id,
  "newer",
);

const prepareRoute = readFileSync(path.join(root, "src/app/api/invoices/[id]/text-to-pay/route.ts"), "utf8");
const prepareLib = readFileSync(path.join(root, "src/lib/text-to-pay-link.ts"), "utf8");
const dialog = readFileSync(path.join(root, "src/components/text-to-pay-dialog.tsx"), "utf8");
assert.equal(prepareRoute.includes("sendOfficeText"), false);
assert.equal(prepareLib.includes("sendOfficeText"), false);
assert.equal(prepareRoute.includes("text-to-pay/send"), false);
assert.ok(prepareLib.includes("checkoutSessionParams"));
assert.ok(prepareLib.includes("withTextToPayCheckoutFields"));
const checkoutSource = readFileSync(path.join(root, "src/lib/stripe-checkout.ts"), "utf8");
for (const key of [
  "metadata[kind]",
  "metadata[company_id]",
  "metadata[invoice_id]",
  "metadata[job_id]",
  "payment_intent_data[metadata][invoice_id]",
]) {
  assert.ok(checkoutSource.includes(`"${key}"`), key);
}
const sendHandler = dialog.indexOf("async function sendTexts");
assert.ok(sendHandler > 0);
assert.equal(dialog.slice(0, sendHandler).includes("text-to-pay/send"), false);
assert.ok(dialog.slice(sendHandler).includes("text-to-pay/send"));
assert.ok(dialog.slice(sendHandler).includes("confirm: true"));

console.log("text-to-pay.test.ts: ok");
