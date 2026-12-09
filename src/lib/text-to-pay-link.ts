import { loadProfileCompany } from "@/lib/eagleview-server";
import { newShareToken } from "@/lib/share";
import { createClient } from "@/lib/supabase/server";
import { checkoutSessionParams, requestOrigin, type StripeOpenBalance } from "@/lib/stripe-checkout";
import { stripeForm, stripeSecretKey } from "@/lib/stripe-server";
import {
  isUuid,
  reusablePayLink,
  textToPayChargeCents,
  textToPayChargeDollars,
  textToPayCollectible,
  textToPayExpiresAt,
  withTextToPayCheckoutFields,
  type TextPayLinkRecord,
  type TextPaySendRecord,
} from "@/lib/text-to-pay";
import { parsePaymentPostingStatus } from "@/lib/payment-posting";

const MIGRATION = "supabase/migrations/20261209223000_invoice_text_to_pay.sql";

export function missingTextPayTable(error: { message?: string; code?: string } | null | undefined) {
  if (!error) return false;
  const message = (error.message ?? "").toLowerCase();
  return error.code === "42P01" || error.code === "PGRST205" || message.includes("invoice_text_pay");
}

export function missingTextPayMessage() {
  return `Text to pay needs a database update. Run ${MIGRATION} in the SQL editor.`;
}

type LinkRow = {
  id: string;
  amount: number | string;
  url: string;
  expires_at: string | null;
  paid_at: string | null;
  payment_id: string | null;
  checkout_session_id: string;
  created_by: string;
  job_id: string | null;
};

type SendRow = {
  id: string;
  link_id: string;
  phone: string;
  recipient_name: string;
  sent_at: string;
  sent_by: string;
};

type ServerClient = Awaited<ReturnType<typeof createClient>>;

export type TextPayClient = ServerClient;

export function mapTextPayLink(row: LinkRow, sends: SendRow[]): TextPayLinkRecord {
  const mapped: TextPaySendRecord[] = sends
    .filter((send) => send.link_id === row.id)
    .map((send) => ({
      id: send.id,
      phone: send.phone,
      name: send.recipient_name,
      sentAt: send.sent_at,
      sentBy: send.sent_by,
    }))
    .sort((a, b) => a.sentAt.localeCompare(b.sentAt));
  return {
    id: row.id,
    amount: Number(row.amount),
    url: row.url,
    expiresAt: row.expires_at,
    paidAt: row.paid_at,
    paymentId: row.payment_id,
    checkoutSessionId: row.checkout_session_id,
    createdBy: row.created_by,
    sends: mapped,
  };
}

export async function requireTextPayUser() {
  const supabase = await createClient();
  const loaded = await loadProfileCompany(supabase);
  if (!loaded.profile || !loaded.user) {
    return {
      ok: false as const,
      status: loaded.user ? 403 : 401,
      error: loaded.error || "Sign in to continue.",
    };
  }
  return { ok: true as const, supabase, profile: loaded.profile };
}

export async function loadInvoiceTextPayLinks(supabase: ServerClient, invoiceId: string) {
  const links = await supabase
    .from("invoice_text_pay_links")
    .select("id, amount, url, expires_at, paid_at, payment_id, checkout_session_id, created_by, job_id")
    .eq("invoice_id", invoiceId)
    .order("created_at", { ascending: false });
  if (links.error) return { ok: false as const, error: links.error };
  const sends = await supabase
    .from("invoice_text_pay_sends")
    .select("id, link_id, phone, recipient_name, sent_at, sent_by")
    .eq("invoice_id", invoiceId)
    .order("sent_at", { ascending: true });
  if (sends.error) return { ok: false as const, error: sends.error };
  const sendRows = (sends.data ?? []) as SendRow[];
  return {
    ok: true as const,
    links: ((links.data ?? []) as LinkRow[]).map((row) => mapTextPayLink(row, sendRows)),
  };
}

function tableError(error: { message?: string; code?: string }) {
  if (missingTextPayTable(error)) return { ok: false as const, status: 400, error: missingTextPayMessage() };
  return { ok: false as const, status: 400, error: error.message };
}

export async function loadInvoiceTextPay(invoiceId: string) {
  if (!isUuid(invoiceId)) return { ok: false as const, status: 404, error: "Invoice not found." };
  const auth = await requireTextPayUser();
  if (!auth.ok) return { ok: false as const, status: auth.status, error: auth.error };
  const loaded = await loadInvoiceTextPayLinks(auth.supabase, invoiceId);
  if (!loaded.ok) return tableError(loaded.error);
  return { ok: true as const, links: loaded.links };
}

export async function readTextPayInvoice(invoiceId: string) {
  if (!isUuid(invoiceId)) return { ok: false as const, status: 404, error: "Invoice not found." };
  const auth = await requireTextPayUser();
  if (!auth.ok) return auth;
  const { supabase, profile } = auth;

  const invoiceResult = await supabase.from("invoices").select("*").eq("id", invoiceId).maybeSingle();
  if (invoiceResult.error) return { ok: false as const, status: 400, error: invoiceResult.error.message };
  const invoice = invoiceResult.data;
  if (!invoice || invoice.company_id !== profile.company_id) {
    return { ok: false as const, status: 404, error: "Invoice not found." };
  }

  const [lineResult, paymentResult] = await Promise.all([
    supabase.from("invoice_lines").select("quantity, unit_cost").eq("invoice_id", invoice.id),
    supabase.from("payments").select("amount, posting_status").eq("invoice_id", invoice.id),
  ]);
  if (lineResult.error) return { ok: false as const, status: 400, error: lineResult.error.message };
  if (paymentResult.error) return { ok: false as const, status: 400, error: paymentResult.error.message };

  const total = (lineResult.data ?? []).reduce(
    (sum, line) => sum + Number(line.quantity) * Number(line.unit_cost),
    0,
  );
  const posted = (paymentResult.data ?? [])
    .filter((payment) => parsePaymentPostingStatus(payment.posting_status) === "posted")
    .reduce((sum, payment) => sum + Number(payment.amount), 0);
  const pending = (paymentResult.data ?? [])
    .filter((payment) => parsePaymentPostingStatus(payment.posting_status) === "pending")
    .reduce((sum, payment) => sum + Number(payment.amount), 0);
  const amount = textToPayCollectible({ total, postedPaid: posted, pending });

  return { ok: true as const, supabase, profile, invoice, amount };
}

export async function prepareInvoiceTextPay(input: { invoiceId: string; request: Request }) {
  const read = await readTextPayInvoice(input.invoiceId);
  if (!read.ok) return read;
  const { supabase, profile, invoice, amount } = read;
  if (invoice.status === "void") {
    return { ok: false as const, status: 400, error: "This invoice is void." };
  }

  const amountCents = textToPayChargeCents(amount);
  if (amountCents < 50) {
    return {
      ok: false as const,
      status: 400,
      error: amount > 0 ? "The balance is too small to charge by card." : "This invoice is already paid.",
    };
  }
  const charge = textToPayChargeDollars(amountCents);

  const existing = await loadInvoiceTextPayLinks(supabase, invoice.id);
  if (!existing.ok) return tableError(existing.error);
  const reusable = reusablePayLink(existing.links, charge);
  if (reusable) return { ok: true as const, reused: true, link: reusable };

  let token = invoice.share_token?.trim() ?? "";
  if (token.length < 6) {
    token = newShareToken();
    const saved = await supabase.from("invoices").update({ share_token: token }).eq("id", invoice.id);
    if (saved.error) return { ok: false as const, status: 400, error: saved.error.message };
  }

  const origin = requestOrigin(input.request);
  if (!origin) return { ok: false as const, status: 400, error: "Could not start the card payment." };

  await supabase.rpc("stripe_apply_company_revokes");
  const companySecret = await supabase.rpc("stripe_secret_for_token", { p_token: token });
  const secret =
    (typeof companySecret.data === "string" ? companySecret.data.trim() : "") || stripeSecretKey();
  if (!secret) {
    return {
      ok: false as const,
      status: 400,
      error: "Card payments are not connected yet. Add Stripe under Settings → Integrations.",
    };
  }

  const expiry = textToPayExpiresAt();
  const target: StripeOpenBalance = {
    ok: true,
    kind: "invoice",
    companyId: invoice.company_id,
    invoiceId: invoice.id,
    estimateId: invoice.estimate_id,
    jobId: invoice.job_id,
    amount: charge,
    label: `Invoice ${invoice.number}`,
    customer: invoice.name?.trim() || "Homeowner",
    sharePath: `/share/i/${token}`,
  };

  let session: Awaited<ReturnType<typeof stripeForm>>;
  try {
    session = await stripeForm(
      "checkout/sessions",
      withTextToPayCheckoutFields(checkoutSessionParams({ origin, target, token, amountCents }), expiry.unix),
      secret,
    );
  } catch (error) {
    return {
      ok: false as const,
      status: 502,
      error: error instanceof Error ? error.message : "Could not reach Stripe.",
    };
  }
  if (!session.ok) return { ok: false as const, status: 400, error: session.error };

  const url = typeof session.data.url === "string" ? session.data.url : "";
  const checkoutSessionId = typeof session.data.id === "string" ? session.data.id : "";
  if (!url || !checkoutSessionId.startsWith("cs_")) {
    return { ok: false as const, status: 400, error: "Stripe did not return a checkout link." };
  }

  const inserted = await supabase
    .from("invoice_text_pay_links")
    .insert({
      company_id: profile.company_id,
      invoice_id: invoice.id,
      job_id: invoice.job_id,
      amount: charge,
      checkout_session_id: checkoutSessionId,
      url,
      expires_at: expiry.iso,
      created_by: profile.full_name?.trim() || "Staff",
      created_by_staff_id: isUuid(profile.staff_id) ? profile.staff_id : null,
    })
    .select("id, amount, url, expires_at, paid_at, payment_id, checkout_session_id, created_by, job_id")
    .single();
  if (inserted.error || !inserted.data) {
    if (inserted.error && missingTextPayTable(inserted.error)) {
      return { ok: false as const, status: 400, error: missingTextPayMessage() };
    }
    if (inserted.error?.code === "23505") {
      const again = await loadInvoiceTextPayLinks(supabase, invoice.id);
      const found = again.ok ? again.links.find((link) => link.checkoutSessionId === checkoutSessionId) : null;
      if (found) return { ok: true as const, reused: true, link: found };
    }
    return {
      ok: false as const,
      status: 400,
      error: inserted.error?.message || "Could not save the payment link.",
    };
  }
  return { ok: true as const, reused: false, link: mapTextPayLink(inserted.data as LinkRow, []) };
}
