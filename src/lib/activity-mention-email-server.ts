import {
  activityMentionEmailSubject,
  activityMentionEmailText,
  activityMentionIdsForSend,
  activityMentionPath,
  activityMentionRecipients,
  activityMentionSettingsPath,
  parseActivityMentionEmailRequest,
  renderActivityMentionEmailHtml,
  type ActivityMentionStaff,
} from "@/lib/activity-mention-email";
import { appOrigin } from "@/lib/app-origin";
import { loadProfileCompany } from "@/lib/eagleview-server";
import { resolveSystemEmail } from "@/lib/email-templates";
import { loadCompanyEmailTemplates } from "@/lib/email-templates-server";
import { safeMentionUrl } from "@/lib/file-mention-email";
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

async function loadRecordLabel(
  supabase: Client,
  companyId: string,
  entityType: "opportunity" | "job" | "client",
  entityId: string,
) {
  if (entityType === "job") {
    const { data } = await supabase
      .from("jobs")
      .select("name, code")
      .eq("id", entityId)
      .eq("company_id", companyId)
      .maybeSingle();
    return {
      recordName: [data?.code?.trim() ?? "", data?.name?.trim() ?? ""].filter(Boolean).join(" · ") || "Job activity",
      jobName: data?.name?.trim() ?? "",
      jobCode: data?.code?.trim() ?? "",
    };
  }
  if (entityType === "opportunity") {
    const { data } = await supabase
      .from("opportunities")
      .select("name, code")
      .eq("id", entityId)
      .eq("company_id", companyId)
      .maybeSingle();
    return {
      recordName: [data?.code?.trim() ?? "", data?.name?.trim() ?? ""].filter(Boolean).join(" · ") || "Lead activity",
      jobName: data?.name?.trim() ?? "",
      jobCode: data?.code?.trim() ?? "",
    };
  }
  const { data } = await supabase
    .from("clients")
    .select("name")
    .eq("id", entityId)
    .eq("company_id", companyId)
    .maybeSingle();
  return {
    recordName: data?.name?.trim() || "Client activity",
    jobName: data?.name?.trim() ?? "",
    jobCode: "",
  };
}

export async function sendActivityMentionEmails(body: Record<string, unknown>): Promise<MentionResult> {
  const parsed = parseActivityMentionEmailRequest(body);
  if (!parsed.activityId) {
    return { ok: false, sent: 0, failed: 0, skipped: 0, error: "Missing activity.", status: 400 };
  }

  const supabase = await createClient();
  const { user, profile, error } = await loadProfileCompany(supabase);
  if (!user || !profile?.company_id) {
    return { ok: false, sent: 0, failed: 0, skipped: 0, error: error || "Sign in first.", status: 401 };
  }

  const { data: activity, error: activityError } = await supabase
    .from("activities")
    .select("id, company_id, entity_type, entity_id, body, author, author_staff_id, mentioned_staff_ids, created_at")
    .eq("id", parsed.activityId)
    .eq("company_id", profile.company_id)
    .maybeSingle();
  if (activityError) {
    const message = (activityError.message ?? "").toLowerCase();
    if (message.includes("author_staff_id") || message.includes("mentioned_staff_ids")) {
      return {
        ok: false,
        sent: 0,
        failed: 0,
        skipped: 1,
        error: "Activity mentions are not on this database yet.",
        status: 404,
      };
    }
    return { ok: false, sent: 0, failed: 0, skipped: 0, error: activityError.message, status: 502 };
  }
  if (!activity) {
    return { ok: false, sent: 0, failed: 0, skipped: 1, error: "That activity is gone.", status: 404 };
  }

  const entityType =
    activity.entity_type === "job" || activity.entity_type === "opportunity" || activity.entity_type === "client"
      ? activity.entity_type
      : null;
  if (!entityType) {
    return { ok: false, sent: 0, failed: 0, skipped: 1, error: "That activity is gone.", status: 404 };
  }

  const authorStaffId = (activity.author_staff_id ?? profile.staff_id ?? "").trim();
  const mentionedIds = activityMentionIdsForSend({
    storedIds: activity.mentioned_staff_ids ?? [],
    clientIds: parsed.mentionedStaffIds,
    authorStaffId,
    actorStaffId: profile.staff_id,
  });
  if (mentionedIds.length === 0) {
    return { ok: true, sent: 0, failed: 0, skipped: 1, configured: isResendConfigured(), status: 200 };
  }

  const [{ data: company }, { data: staffRows }, record] = await Promise.all([
    supabase
      .from("companies")
      .select("name, email, logo_url, logo_storage_path, card_logo_url, card_logo_storage_path")
      .eq("id", profile.company_id)
      .maybeSingle(),
    supabase
      .from("team_members")
      .select("id, name, email, initials, locked, time_zone")
      .eq("company_id", profile.company_id),
    loadRecordLabel(supabase, profile.company_id, entityType, activity.entity_id),
  ]);

  const staff: ActivityMentionStaff[] = (staffRows ?? []).map((member) => ({
    id: member.id,
    name: member.name ?? "",
    email: member.email ?? "",
    initials: member.initials ?? "",
    locked: Boolean(member.locked),
    timeZone: member.time_zone ?? "",
  }));
  const recipients = activityMentionRecipients({
    mentionedIds,
    authorStaffId,
    staff,
  });
  if (recipients.length === 0) {
    return { ok: true, sent: 0, failed: 0, skipped: 1, configured: isResendConfigured(), status: 200 };
  }

  const origin = await appOrigin();
  const activityUrl = absoluteUrl(
    activityMentionPath({ entityType, entityId: activity.entity_id }),
    origin,
  );
  const settingsUrl = absoluteUrl(activityMentionSettingsPath(), origin);
  const companyName = company?.name?.trim() || "Truss";
  const authorName = activity.author?.trim() || "A teammate";
  const recordName = record.recordName;
  const author = staff.find((member) => member.id === authorStaffId);
  const replyTo =
    (company?.email && looksLikeEmail(company.email) ? company.email.trim() : "") ||
    (author?.email && looksLikeEmail(author.email) ? author.email.trim() : "") ||
    (user.email && looksLikeEmail(user.email) ? user.email.trim() : "");
  const from = formatResendFrom({ senderName: authorName, companyName });
  const templates = await loadCompanyEmailTemplates(supabase, profile.company_id);
  const stored = templates.activity_mention ?? templates.file_mention ?? {};
  const logoUrl = company ? companyLogoUrl(company) : "";

  let sent = 0;
  let failed = 0;
  let skipped = 0;
  for (const recipient of recipients) {
    if (!(await channelOpen(supabase, recipient.id, "activity_mention", "email"))) {
      skipped += 1;
      continue;
    }
    const copy = resolveSystemEmail("activity_mention", templates, {
      name: firstName(recipient.name),
      company: companyName,
      author: authorName,
      record: recordName,
      job: record.jobName,
      code: record.jobCode,
    });
    const emailInput = {
      companyName,
      recipientName: recipient.name,
      authorName,
      authorInitials: author?.initials,
      recordName,
      jobName: record.jobName,
      jobCode: record.jobCode,
      commentBody: activity.body ?? "",
      commentedAt: activity.created_at,
      timeZone: recipient.timeZone,
      activityUrl,
      settingsUrl,
      logoUrl,
      headline: stored.headline?.trim() ? copy.headline : undefined,
      intro: stored.message?.trim() ? copy.message : undefined,
      button: stored.button?.trim() ? copy.button : undefined,
    };
    const result = await sendResendEmail({
      to: recipient.email,
      subject: stored.subject?.trim()
        ? copy.subject
        : activityMentionEmailSubject({ authorName, recordName }),
      text: activityMentionEmailText(emailInput),
      html: renderActivityMentionEmailHtml(emailInput),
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
