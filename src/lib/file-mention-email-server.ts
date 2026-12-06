import { appOrigin } from "@/lib/app-origin";
import { loadProfileCompany } from "@/lib/eagleview-server";
import { resolveSystemEmail } from "@/lib/email-templates";
import { loadCompanyEmailTemplates } from "@/lib/email-templates-server";
import {
  fileMentionDocumentName,
  fileMentionEmailSubject,
  fileMentionEmailText,
  fileMentionIdsForSend,
  fileMentionPath,
  fileMentionRecipients,
  fileMentionSettingsPath,
  parseFileMentionEmailRequest,
  renderFileMentionEmailHtml,
  safeMentionUrl,
  type FileMentionKind,
  type FileMentionStaff,
} from "@/lib/file-mention-email";
import { firstName } from "@/lib/phone";
import { channelOpen } from "@/lib/notification-prefs-api";
import { formatResendFrom, isResendConfigured, sendResendEmail } from "@/lib/resend-mail";
import { looksLikeEmail } from "@/lib/share-text";
import { resolveStoredFileUrl } from "@/lib/storage/urls";
import { createClient } from "@/lib/supabase/server";
import type { Database } from "@/lib/supabase/database.types";
import type { SupabaseClient } from "@supabase/supabase-js";

type Client = SupabaseClient<Database>;

type MentionResult = {
  ok: boolean;
  sent: number;
  failed: number;
  skipped: number;
  configured?: boolean;
  error?: string;
  status: 200 | 400 | 401 | 404 | 502;
};

function isKind(value: string): value is FileMentionKind {
  return value === "invoice" || value === "expense" || value === "payment";
}

function absoluteUrl(path: string, origin: string) {
  const base = origin.trim().replace(/\/+$/, "");
  if (!base || !path.startsWith("/")) return "";
  return safeMentionUrl(`${base}${path}`);
}

function companyLogoUrl(company: {
  logo_url?: string | null;
  logo_storage_path?: string | null;
  card_logo_url?: string | null;
  card_logo_storage_path?: string | null;
}) {
  const candidates = [
    { storagePath: company.card_logo_storage_path, url: company.card_logo_url },
    { storagePath: company.logo_storage_path, url: company.logo_url },
  ];
  for (const candidate of candidates) {
    const raw = candidate.url?.trim() ?? "";
    if (/^https?:\/\//i.test(raw) && !/backblazeb2\.com/i.test(raw) && !/\.blob\.core\.windows\.net/i.test(raw)) {
      return raw;
    }
    const resolved = resolveStoredFileUrl({
      storagePath: candidate.storagePath,
      url: candidate.url,
      kind: "company-assets",
    });
    if (/^https?:\/\//i.test(resolved)) return resolved;
  }
  return "";
}

async function loadDocument(
  supabase: Client,
  companyId: string,
  kind: FileMentionKind,
  recordId: string,
) {
  if (kind === "invoice") {
    const { data, error } = await supabase
      .from("invoices")
      .select("id, number, name, job_id")
      .eq("company_id", companyId)
      .eq("id", recordId)
      .maybeSingle();
    if (error || !data) return null;
    return {
      jobId: data.job_id,
      fileName: fileMentionDocumentName({ kind, number: data.number, name: data.name }),
    };
  }
  if (kind === "expense") {
    const { data, error } = await supabase
      .from("expenses")
      .select("id, number, vendor, job_id, receipt_url, receipt_storage_path")
      .eq("company_id", companyId)
      .eq("id", recordId)
      .maybeSingle();
    if (error || !data) return null;
    return {
      jobId: data.job_id,
      fileName: fileMentionDocumentName({
        kind,
        number: data.number,
        vendor: data.vendor,
        receiptPath: data.receipt_storage_path,
        receiptUrl: data.receipt_url,
      }),
    };
  }
  const { data, error } = await supabase
    .from("payments")
    .select("id, reference, method, job_id, receipt_url, receipt_storage_path")
    .eq("company_id", companyId)
    .eq("id", recordId)
    .maybeSingle();
  if (error || !data) return null;
  return {
    jobId: data.job_id,
    fileName: fileMentionDocumentName({
      kind,
      reference: data.reference || data.method,
      receiptPath: data.receipt_storage_path,
      receiptUrl: data.receipt_url,
    }),
  };
}

export async function sendFileMentionEmails(body: Record<string, unknown>): Promise<MentionResult> {
  const parsed = parseFileMentionEmailRequest(body);
  if (!parsed.commentId) {
    return { ok: false, sent: 0, failed: 0, skipped: 0, error: "Missing comment.", status: 400 };
  }

  const supabase = await createClient();
  const { user, profile, error } = await loadProfileCompany(supabase);
  if (!user || !profile?.company_id) {
    return { ok: false, sent: 0, failed: 0, skipped: 0, error: error || "Sign in first.", status: 401 };
  }

  const { data: comment, error: commentError } = await supabase
    .from("qb_review_comments")
    .select("id, company_id, kind, record_id, body, author_staff_id, author_name, mentioned_staff_ids, created_at")
    .eq("id", parsed.commentId)
    .eq("company_id", profile.company_id)
    .maybeSingle();
  if (commentError) {
    return { ok: false, sent: 0, failed: 0, skipped: 0, error: commentError.message, status: 502 };
  }
  if (!comment || !isKind(comment.kind)) {
    return { ok: false, sent: 0, failed: 0, skipped: 1, error: "That comment is gone.", status: 404 };
  }

  const mentionedIds = fileMentionIdsForSend({
    storedIds: comment.mentioned_staff_ids ?? [],
    clientIds: parsed.mentionedStaffIds,
    authorStaffId: comment.author_staff_id ?? "",
    actorStaffId: profile.staff_id,
  });
  if (mentionedIds.length === 0) {
    return { ok: true, sent: 0, failed: 0, skipped: 1, configured: isResendConfigured(), status: 200 };
  }

  const [{ data: company }, { data: staffRows }, document] = await Promise.all([
    supabase
      .from("companies")
      .select("name, email, logo_url, logo_storage_path, card_logo_url, card_logo_storage_path")
      .eq("id", profile.company_id)
      .maybeSingle(),
    supabase
      .from("team_members")
      .select("id, name, email, initials, locked, time_zone")
      .eq("company_id", profile.company_id),
    loadDocument(supabase, profile.company_id, comment.kind, comment.record_id),
  ]);

  const staff: FileMentionStaff[] = (staffRows ?? []).map((member) => ({
    id: member.id,
    name: member.name ?? "",
    email: member.email ?? "",
    initials: member.initials ?? "",
    locked: Boolean(member.locked),
    timeZone: member.time_zone ?? "",
  }));
  const recipients = fileMentionRecipients({
    mentionedIds,
    authorStaffId: comment.author_staff_id ?? "",
    staff,
  });
  if (recipients.length === 0) {
    return { ok: true, sent: 0, failed: 0, skipped: 1, configured: isResendConfigured(), status: 200 };
  }

  const origin = await appOrigin();
  const filePath = fileMentionPath({
    jobId: document?.jobId,
    kind: comment.kind,
    recordId: comment.record_id,
  });
  const fileUrl = absoluteUrl(filePath, origin);
  const settingsUrl = absoluteUrl(fileMentionSettingsPath(), origin);
  let jobName = "";
  let jobCode = "";
  const jobId = document?.jobId?.trim() ?? "";
  if (jobId) {
    const { data: job } = await supabase
      .from("jobs")
      .select("name, code")
      .eq("id", jobId)
      .eq("company_id", profile.company_id)
      .maybeSingle();
    jobName = job?.name?.trim() ?? "";
    jobCode = job?.code?.trim() ?? "";
  }

  const companyName = company?.name?.trim() || "Truss";
  const authorName = comment.author_name?.trim() || "A teammate";
  const fileName = document?.fileName || "File";
  const author = staff.find((member) => member.id === (comment.author_staff_id ?? ""));
  const replyTo =
    (company?.email && looksLikeEmail(company.email) ? company.email.trim() : "") ||
    (author?.email && looksLikeEmail(author.email) ? author.email.trim() : "") ||
    (user.email && looksLikeEmail(user.email) ? user.email.trim() : "");
  const from = formatResendFrom({ senderName: authorName, companyName });
  const templates = await loadCompanyEmailTemplates(supabase, profile.company_id);
  const stored = templates.file_mention ?? {};
  const logoUrl = company ? companyLogoUrl(company) : "";

  let sent = 0;
  let failed = 0;
  let skipped = 0;
  for (const recipient of recipients) {
    if (!(await channelOpen(supabase, recipient.id, "file_mention", "email"))) {
      skipped += 1;
      continue;
    }
    const copy = resolveSystemEmail("file_mention", templates, {
      name: firstName(recipient.name),
      company: companyName,
      author: authorName,
      file: fileName,
      job: jobName,
      code: jobCode,
    });
    const emailInput = {
      companyName,
      recipientName: recipient.name,
      authorName,
      authorInitials: author?.initials,
      fileName,
      jobName,
      jobCode,
      commentBody: comment.body ?? "",
      commentedAt: comment.created_at,
      timeZone: recipient.timeZone,
      fileUrl,
      settingsUrl,
      logoUrl,
      fileIconUrl: absoluteUrl("/email/document.png", origin),
      headline: stored.headline?.trim() ? copy.headline : undefined,
      intro: stored.message?.trim() ? copy.message : undefined,
      button: stored.button?.trim() ? copy.button : undefined,
    };
    const result = await sendResendEmail({
      to: recipient.email,
      subject: stored.subject?.trim() ? copy.subject : fileMentionEmailSubject({ authorName, fileName }),
      text: fileMentionEmailText(emailInput),
      html: renderFileMentionEmailHtml(emailInput),
      from,
      replyTo,
    });
    if (result.ok) sent += 1;
    else failed += 1;
  }

  return {
    ok: failed === 0,
    sent,
    failed,
    skipped,
    configured: isResendConfigured(),
    status: failed > 0 && sent === 0 ? 502 : 200,
    error: failed > 0 && sent === 0 ? "Could not send that mention email." : undefined,
  };
}
