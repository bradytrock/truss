import { appOrigin } from "@/lib/app-origin";
import { loadProfileCompany } from "@/lib/eagleview-server";
import { applyMarketingMerge, buildMarketingMerge } from "@/lib/marketing/merge";
import {
  emailCampaignHtml,
  emailCampaignText,
} from "@/lib/marketing/email-campaigns";
import { formatResendFrom, sendResendEmail } from "@/lib/resend-mail";
import { looksLikeEmail } from "@/lib/share-text";
import { looksLikePhone } from "@/lib/phone";
import { sendOfficeText } from "@/lib/photon-server";
import { marketingDb } from "@/lib/marketing/db";
import { REVIEW_ASK_TEMPLATE } from "@/lib/marketing/templates";
import { mapCompany, mapContact, mapJob, mapStaff } from "@/lib/supabase/mappers";
import { createClient } from "@/lib/supabase/server";

export { REVIEW_ASK_TEMPLATE };

export type ReviewRequestRecord = {
  id: string;
  jobId: string | null;
  contactId: string | null;
  channel: "sms" | "email" | "copy";
  status: string;
  message: string;
  reviewUrl: string;
  error: string;
  sentByName: string;
  createdAt: string;
};

async function marketingAuth() {
  const raw = await createClient();
  const supabase = marketingDb(raw);
  const { profile, error } = await loadProfileCompany(raw);
  if (!profile?.company_id) {
    return { supabase, error: error || "Sign in to continue.", status: 401 as const };
  }
  return { supabase, profile, error: null, status: 200 as const };
}

export async function listReviewRequests() {
  const auth = await marketingAuth();
  if (!auth.profile) return { error: auth.error, status: auth.status };
  const { data, error } = await auth.supabase
    .from("marketing_review_requests")
    .select("*")
    .eq("company_id", auth.profile.company_id)
    .order("created_at", { ascending: false })
    .limit(100);
  if (error) {
    return {
      status: 200 as const,
      requests: [] as ReviewRequestRecord[],
      schemaReady: !/relation|does not exist|schema cache/i.test(error.message),
      schemaError: error.message,
    };
  }
  return {
    status: 200 as const,
    schemaReady: true,
    requests: ((data ?? []) as Record<string, unknown>[]).map((row) => ({
      id: String(row.id || ""),
      jobId: (row.job_id as string | null | undefined) ?? null,
      contactId: (row.contact_id as string | null | undefined) ?? null,
      channel: (row.channel as ReviewRequestRecord["channel"]) || "sms",
      status: String(row.status || ""),
      message: String(row.message || ""),
      reviewUrl: String(row.review_url || ""),
      error: String(row.error || ""),
      sentByName: String(row.sent_by_name || ""),
      createdAt: String(row.created_at || ""),
    })),
  };
}

export async function sendReviewRequest(input: {
  jobId?: string | null;
  contactId?: string | null;
  channel: "sms" | "email" | "copy";
  reviewUrl: string;
  message?: string;
}) {
  const auth = await marketingAuth();
  if (!auth.profile) return { error: auth.error, status: auth.status };
  if (!input.reviewUrl.trim()) {
    return { error: "Add a Google review URL under Settings → Locations first.", status: 400 as const };
  }

  const [{ data: companyRow }, { data: staffRow }, { data: jobRow }, { data: contactRow }] = await Promise.all([
    auth.supabase.from("companies").select("*").eq("id", auth.profile.company_id).maybeSingle(),
    auth.profile.staff_id
      ? auth.supabase.from("team_members").select("*").eq("id", auth.profile.staff_id).maybeSingle()
      : Promise.resolve({ data: null }),
    input.jobId
      ? auth.supabase.from("jobs").select("*").eq("id", input.jobId).maybeSingle()
      : Promise.resolve({ data: null }),
    input.contactId
      ? auth.supabase.from("contacts").select("*").eq("id", input.contactId).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);
  if (!companyRow) return { error: "Could not load the company.", status: 400 as const };

  const company = mapCompany(companyRow);
  const staff = staffRow ? mapStaff(staffRow) : null;
  const job = jobRow ? mapJob(jobRow) : null;
  let contact = contactRow ? mapContact(contactRow) : null;
  if (!contact && job?.primaryContactId) {
    const { data } = await auth.supabase.from("contacts").select("*").eq("id", job.primaryContactId).maybeSingle();
    contact = data ? mapContact(data) : null;
  }

  const merge = buildMarketingMerge({
    company,
    staff,
    job,
    contact,
    reviewUrl: input.reviewUrl,
    origin: await appOrigin(),
  });
  const message = applyMarketingMerge(input.message?.trim() || REVIEW_ASK_TEMPLATE, merge);
  const senderName = staff?.name || auth.profile.full_name || company.name;

  let status = "sent";
  let error = "";
  let mocked = false;

  try {
    if (input.channel === "copy") {
      status = "sent";
    } else if (input.channel === "sms") {
      const to = contact?.phone || "";
      if (!looksLikePhone(to)) throw new Error("That contact needs a mobile number.");
      const result = await sendOfficeText({ to, content: message });
      if (!result.ok) throw new Error(result.error);
      mocked = Boolean(result.mocked);
      status = mocked ? "mocked" : "sent";
    } else {
      const to = contact?.email || "";
      if (!looksLikeEmail(to)) throw new Error("That contact needs an email.");
      const subject = `Thanks from ${company.name} — quick review?`;
      const html = emailCampaignHtml({
        company: company.name,
        subject,
        body: message,
        staffName: senderName,
        staffTitle: staff?.title,
        staffPhone: staff?.phone || company.phone,
        staffEmail: staff?.email || "",
        unsubscribeUrl: `${await appOrigin()}/unsubscribe/review`,
        logoUrl: company.cardLogoUrl || company.logoUrl || "",
      });
      const text = emailCampaignText({
        body: message,
        staffName: senderName,
        staffPhone: staff?.phone || company.phone,
        unsubscribeUrl: `${await appOrigin()}/unsubscribe/review`,
      });
      const result = await sendResendEmail({
        to,
        subject,
        html,
        text,
        from: formatResendFrom({ senderName, companyName: company.name }),
        replyTo: staff?.email || undefined,
      });
      if (!result.ok) throw new Error(result.error);
      mocked = Boolean(result.mocked);
      status = mocked ? "mocked" : "sent";
    }
  } catch (err) {
    status = "failed";
    error = err instanceof Error ? err.message : "Could not send the review ask.";
  }

  const { data, error: insertError } = await auth.supabase
    .from("marketing_review_requests")
    .insert({
      company_id: auth.profile.company_id,
      job_id: job?.id || null,
      contact_id: contact?.id || null,
      channel: input.channel,
      status,
      message,
      review_url: input.reviewUrl,
      error,
      sent_by_staff_id: auth.profile.staff_id,
      sent_by_name: senderName,
    })
    .select("*")
    .maybeSingle();

  if (insertError) {
    if (status === "failed") return { error, status: 400 as const };
    return {
      error: /relation|does not exist|schema cache/i.test(insertError.message)
        ? "Ask was sent, but apply the marketing review migration to track it."
        : insertError.message,
      status: 400 as const,
      mocked,
    };
  }

  if (status === "failed") return { error, status: 400 as const, request: data };
  return { status: 200 as const, ok: true, mocked, request: data };
}
