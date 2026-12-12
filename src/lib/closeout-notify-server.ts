import { appOrigin } from "@/lib/app-origin";
import { systemEmailHtml, systemEmailText } from "@/lib/email-templates";
import { loadProfileCompany } from "@/lib/eagleview-server";
import { jobRecordHref } from "@/lib/job-record";
import {
  closeoutNoticeRecipients,
  isNotificationGroupKey,
  type NotificationGroupKey,
  type NotificationGroupMember,
} from "@/lib/notification-groups";
import { formatResendFrom, sendResendEmail } from "@/lib/resend-mail";
import { looksLikeEmail } from "@/lib/share-text";
import { createClient } from "@/lib/supabase/server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function notifyCloseoutFromRequest(body: Record<string, unknown>) {
  const jobId = typeof body.jobId === "string" ? body.jobId.trim() : "";
  if (!UUID.test(jobId)) {
    return { status: 400 as const, ok: false, error: "Missing job.", sent: 0, skipped: 0 };
  }

  const supabase = await createClient();
  const { user, profile, error } = await loadProfileCompany(supabase);
  if (!user || !profile?.company_id) {
    return { status: 401 as const, ok: false, error: error || "Sign in first.", sent: 0, skipped: 0 };
  }
  const companyId = profile.company_id;

  const [{ data: job, error: jobError }, { data: staffRows, error: staffError }, groupResult, { data: company }] =
    await Promise.all([
      supabase.from("jobs").select("id, code, name, project_manager").eq("id", jobId).eq("company_id", companyId).maybeSingle(),
      supabase.from("team_members").select("id, name, email, role, locked").eq("company_id", companyId),
      supabase.from("notification_group_members").select("staff_id, group_key").eq("company_id", companyId).eq("group_key", "closeouts"),
      supabase.from("companies").select("name, email").eq("id", companyId).maybeSingle(),
    ]);

  if (jobError || staffError) {
    return { status: 400 as const, ok: false, error: jobError?.message || staffError?.message || "Could not load the job.", sent: 0, skipped: 0 };
  }
  if (!job) {
    return { status: 404 as const, ok: false, error: "That job is gone.", sent: 0, skipped: 0 };
  }

  const groupsByStaff = new Map<string, NotificationGroupKey[]>();
  if (!groupResult.error) {
    for (const row of groupResult.data ?? []) {
      if (!isNotificationGroupKey(row.group_key)) continue;
      const current = groupsByStaff.get(row.staff_id) ?? [];
      current.push(row.group_key);
      groupsByStaff.set(row.staff_id, current);
    }
  }

  const staff: NotificationGroupMember[] = (staffRows ?? []).map((row) => ({
    id: row.id,
    name: row.name ?? "",
    email: row.email ?? "",
    role: row.role ?? "",
    locked: Boolean(row.locked),
    notificationGroups: groupsByStaff.get(row.id) ?? [],
  }));
  const recipients = closeoutNoticeRecipients({ projectManager: job.project_manager }, staff).filter((member) =>
    looksLikeEmail(member.email),
  );
  if (recipients.length === 0) {
    return { status: 200 as const, ok: true, sent: 0, skipped: 1 };
  }

  const code = job.code?.trim() || job.name?.trim() || "This job";
  const subject = `Closeout submitted for ${code}`;
  const message = `${code} has a new closeout. The project manager and the Closeouts group can open it on the job.`;
  const origin = await appOrigin();
  const url = `${origin}${jobRecordHref(job.id, { tab: "closeout" })}`;
  const from = formatResendFrom({
    senderName: "Office",
    companyName: company?.name?.trim() || "Truss",
  });
  const companyReply = looksLikeEmail(company?.email ?? "") ? company!.email.trim() : "";

  let sent = 0;
  let skipped = 0;
  for (const member of recipients) {
    const to = member.email.trim();
    const result = await sendResendEmail({
      to,
      subject,
      text: systemEmailText({ headline: subject, message, url }),
      html: systemEmailHtml({
        headline: subject,
        message,
        button: "Open closeout",
        url,
      }),
      from,
      replyTo: companyReply || to,
    });
    if (result.ok) sent += 1;
    else skipped += 1;
  }
  return { status: 200 as const, ok: true, sent, skipped };
}
