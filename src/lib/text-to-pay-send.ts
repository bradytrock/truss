import { sendOfficeText } from "@/lib/photon-server";
import { toE164 } from "@/lib/phone";
import {
  dedupeTextPayPhones,
  isUuid,
  textPayRecipientBlockReason,
  textToPayChargeCents,
  textToPaySendBlocked,
  textToPayWillSend,
  type TextPayPerson,
} from "@/lib/text-to-pay";
import { readTextPayInvoice, type TextPayClient } from "@/lib/text-to-pay-link";

export type TextPaySendResult = {
  to: string;
  name: string;
  contactId: string | null;
  ok: boolean;
  mocked?: boolean;
  handle?: string;
  error?: string;
};

type RecipientInput = { to?: string; name?: string; contactId?: string | null };

/**
 * Texts a payment link that was already created. Returns before Photon unless
 * the caller confirmed the send. Does not create a Checkout session.
 */
export async function sendInvoiceTextPay(input: {
  invoiceId: string;
  confirm: boolean;
  linkId: string;
  content: string;
  recipients: RecipientInput[];
}) {
  if (!textToPayWillSend({ phase: "send", confirmed: input.confirm })) {
    return {
      ok: false as const,
      status: 400,
      error: "Nothing was sent. Click Send to text the payment link.",
      results: [] as TextPaySendResult[],
    };
  }
  if (!isUuid(input.linkId)) {
    return { ok: false as const, status: 400, error: "That payment link is not on this invoice.", results: [] };
  }

  const read = await readTextPayInvoice(input.invoiceId);
  if (!read.ok) return { ...read, results: [] as TextPaySendResult[] };
  const { supabase, profile, invoice, amount } = read;
  if (invoice.status === "void") {
    return { ok: false as const, status: 400, error: "This invoice is void.", results: [] };
  }

  const linkResult = await supabase
    .from("invoice_text_pay_links")
    .select("id, amount, url, expires_at, paid_at, checkout_session_id, job_id")
    .eq("id", input.linkId)
    .eq("invoice_id", invoice.id)
    .maybeSingle();
  if (linkResult.error) return { ok: false as const, status: 400, error: linkResult.error.message, results: [] };
  const link = linkResult.data;
  if (!link) {
    return { ok: false as const, status: 404, error: "That payment link is not on this invoice.", results: [] };
  }
  if (link.paid_at) {
    return { ok: false as const, status: 400, error: "This payment link is already paid.", results: [] };
  }
  if (!link.expires_at || Date.parse(link.expires_at) <= Date.now()) {
    return {
      ok: false as const,
      status: 400,
      error: "That payment link expired. Close this and open Text to pay again.",
      results: [],
    };
  }
  if (textToPayChargeCents(Number(link.amount)) !== textToPayChargeCents(amount)) {
    return {
      ok: false as const,
      status: 400,
      error: "The balance changed. Close this and open Text to pay again so the link matches what's due.",
      results: [],
    };
  }

  const recipients = dedupeTextPayPhones(
    input.recipients.map((recipient) => ({
      to: typeof recipient.to === "string" ? recipient.to : "",
      name: typeof recipient.name === "string" ? recipient.name.trim() : "",
      contactId: isUuid(recipient.contactId) ? recipient.contactId : null,
    })),
  );
  const blocked = textToPaySendBlocked({
    content: input.content,
    url: link.url,
    recipients: recipients.map((recipient) => ({ phone: recipient.to })),
  });
  if (blocked) return { ok: false as const, status: 400, error: blocked, results: [] };

  const contacts = await contactsForRecipients(supabase, profile.company_id, recipients);
  for (const recipient of recipients) {
    const reason = textPayRecipientBlockReason({
      phone: recipient.to,
      contactId: recipient.contactId,
      contacts,
    });
    if (reason) return { ok: false as const, status: 400, error: reason, results: [] };
  }

  const content = input.content.trim();
  const actor = profile.full_name?.trim() || "Staff";
  const staffId = isUuid(profile.staff_id) ? profile.staff_id : null;

  const results: TextPaySendResult[] = [];
  for (const recipient of recipients) {
    let delivered: Awaited<ReturnType<typeof sendOfficeText>>;
    try {
      delivered = await sendOfficeText({ to: recipient.to, content });
    } catch (error) {
      results.push({
        to: recipient.to,
        name: recipient.name,
        contactId: recipient.contactId,
        ok: false,
        error: error instanceof Error ? error.message : "Could not reach Photon.",
      });
      continue;
    }
    if (!delivered.ok) {
      results.push({
        to: recipient.to,
        name: recipient.name,
        contactId: recipient.contactId,
        ok: false,
        error: delivered.error,
      });
      continue;
    }

    const phone = toE164(delivered.to) || recipient.to;
    const handle = delivered.handle.trim() || `textpay_${crypto.randomUUID()}`;
    const who = recipient.name || "homeowner";
    await supabase.from("invoice_text_pay_sends").insert({
      company_id: profile.company_id,
      link_id: link.id,
      invoice_id: invoice.id,
      phone,
      contact_id: recipient.contactId,
      recipient_name: who,
      sent_by: actor,
      sent_by_staff_id: staffId,
      message_handle: handle,
    });
    results.push({
      to: phone,
      name: who,
      contactId: recipient.contactId,
      ok: true,
      mocked: delivered.mocked,
      handle,
    });
  }

  const sent = results.filter((result) => result.ok);
  if (sent.length === 0) {
    return {
      ok: false as const,
      status: 502,
      error: results[0]?.error || "Could not send that text.",
      results,
    };
  }
  return { ok: true as const, status: 200, results };
}

async function contactsForRecipients(
  supabase: TextPayClient,
  companyId: string,
  recipients: { to: string; contactId: string | null }[],
) {
  const people: TextPayPerson[] = [];
  const seen = new Set<string>();
  function add(row: { id: string; name: string; title: string; phone: string; is_referral_partner: boolean } | null) {
    if (!row || seen.has(row.id)) return;
    seen.add(row.id);
    people.push({
      id: row.id,
      name: row.name,
      phone: row.phone,
      title: row.title,
      isReferralPartner: row.is_referral_partner,
    });
  }

  for (const recipient of recipients) {
    if (recipient.contactId) {
      const byId = await supabase
        .from("contacts")
        .select("id, name, title, phone, is_referral_partner")
        .eq("id", recipient.contactId)
        .eq("company_id", companyId)
        .maybeSingle();
      add(byId.data);
    }
    const last10 = recipient.to.replace(/\D/g, "").slice(-10);
    if (last10.length !== 10) continue;
    const pattern = `%${last10.slice(0, 3)}%${last10.slice(3, 6)}%${last10.slice(6)}%`;
    const byPhone = await supabase
      .from("contacts")
      .select("id, name, title, phone, is_referral_partner")
      .eq("company_id", companyId)
      .ilike("phone", pattern);
    for (const row of byPhone.data ?? []) add(row);
  }
  return people;
}
