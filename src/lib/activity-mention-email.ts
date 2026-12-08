import {
  FILE_MENTION_BRAND,
  fileMentionIdsForSend,
  fileMentionJobLine,
  fileMentionRecipients,
  formatMentionedAt,
  personInitials,
  safeMentionUrl,
  type FileMentionStaff,
} from "./file-mention-email.ts";
import { firstName } from "./phone.ts";
import { PRODUCT_NAME } from "./product.ts";

export type ActivityMentionEmailInput = {
  companyName: string;
  recipientName: string;
  authorName: string;
  authorInitials?: string;
  recordName: string;
  jobName?: string;
  jobCode?: string;
  commentBody: string;
  commentedAt?: string | null;
  timeZone?: string | null;
  activityUrl: string;
  settingsUrl: string;
  logoUrl?: string;
  headline?: string;
  intro?: string;
  button?: string;
};

export function activityMentionSettingsPath() {
  return "/settings/notifications";
}

export function activityMentionPath(input: {
  entityType: "opportunity" | "job" | "client";
  entityId: string;
}) {
  const id = input.entityId.trim();
  if (!id) return "/jobs";
  if (input.entityType === "job") {
    return `/jobs?job=${encodeURIComponent(id)}#job-activity`;
  }
  if (input.entityType === "opportunity") return `/opportunities/${encodeURIComponent(id)}`;
  return `/clients/${encodeURIComponent(id)}`;
}

export function parseActivityMentionEmailRequest(body: Record<string, unknown>) {
  const activityId = typeof body.activityId === "string" ? body.activityId.trim() : "";
  const raw = Array.isArray(body.mentionedStaffIds) ? body.mentionedStaffIds : [];
  const mentionedStaffIds = [
    ...new Set(
      raw
        .filter((id): id is string => typeof id === "string")
        .map((id) => id.trim())
        .filter(Boolean),
    ),
  ].slice(0, 20);
  return { activityId, mentionedStaffIds };
}

export function activityMentionEmailSubject(input: { authorName: string; recordName: string }) {
  const author = input.authorName.trim() || "A teammate";
  const record = input.recordName.trim() || "an activity note";
  return `${author} mentioned you on ${record}`.replace(/[\r\n]+/g, " ").trim();
}

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function displayAuthor(name: string) {
  return name.trim() || "A teammate";
}

function displayRecord(name: string) {
  return name.trim() || "an activity note";
}

function displayCompany(name: string) {
  return name.trim() || "your company";
}

function logoHtml(company: string, logoUrl: string) {
  const safeLogo = safeMentionUrl(logoUrl);
  if (safeLogo) {
    return `<img src="${escapeHtml(safeLogo)}" alt="${escapeHtml(company)}" height="32" style="display:block;height:32px;width:auto;border:0;outline:none;text-decoration:none;">`;
  }
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0">
    <tr>
      <td width="22" valign="middle" style="width:22px;padding:0 8px 0 0;">
        <div style="width:0;height:0;border-left:8px solid transparent;border-right:8px solid transparent;border-bottom:7px solid #3d6b4f;font-size:0;line-height:0;">&nbsp;</div>
        <div style="width:16px;height:8px;background:#3d6b4f;font-size:0;line-height:0;">&nbsp;</div>
      </td>
      <td valign="middle" style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:15px;line-height:20px;font-weight:600;color:#1f2937;letter-spacing:-0.01em;">${escapeHtml(company)}</td>
    </tr>
  </table>`;
}

export function activityMentionEmailText(input: ActivityMentionEmailInput) {
  const who = firstName(input.recipientName);
  const author = displayAuthor(input.authorName);
  const record = displayRecord(input.recordName);
  const job = fileMentionJobLine(input.jobName, input.jobCode);
  const when = formatMentionedAt(input.commentedAt, input.timeZone);
  const company = displayCompany(input.companyName);
  const intro = input.intro?.trim() || `${author} tagged you on an activity note.`;
  const headline = input.headline?.trim() || `Hi, ${who}`;
  const activityUrl = safeMentionUrl(input.activityUrl);
  const settingsUrl = safeMentionUrl(input.settingsUrl);
  const lines = [headline, "", intro, "", record];
  if (job) lines.push(job);
  lines.push("", [author, when].filter(Boolean).join(" — "), input.commentBody.trim(), "");
  if (activityUrl) lines.push(activityUrl, "");
  lines.push(`You're receiving this because you were tagged in a comment in ${company}'s workspace.`);
  if (settingsUrl) lines.push(`Manage notification settings: ${settingsUrl}`);
  return lines.join("\n");
}

export function renderActivityMentionEmailHtml(input: ActivityMentionEmailInput) {
  const company = displayCompany(input.companyName);
  const who = firstName(input.recipientName);
  const author = displayAuthor(input.authorName);
  const record = displayRecord(input.recordName);
  const job = fileMentionJobLine(input.jobName, input.jobCode);
  const when = formatMentionedAt(input.commentedAt, input.timeZone);
  const initials = personInitials(input.authorName, input.authorInitials);
  const headline = input.headline?.trim() || `Hi, ${who}`;
  const button = input.button?.trim() || "View activity →";
  const activityUrl = safeMentionUrl(input.activityUrl);
  const settingsUrl = safeMentionUrl(input.settingsUrl);
  const comment = escapeHtml(input.commentBody.trim()).replaceAll("\n", "<br>");
  const intro = input.intro?.trim()
    ? escapeHtml(input.intro.trim()).replaceAll("\n", "<br>")
    : `<strong style="color:#111827;">${escapeHtml(author)}</strong> tagged you on an activity note.`;
  const preheader = `${author} mentioned you on ${record}${job ? ` · ${job}` : ""}.`;
  const subject = escapeHtml(activityMentionEmailSubject({ authorName: author, recordName: record }));
  const jobHtml = job
    ? `<div style="margin-top:2px;font-size:13px;line-height:18px;color:#6b7280;">${escapeHtml(job)}</div>`
    : "";
  const whenHtml = when
    ? `<div style="margin-top:1px;font-size:12px;line-height:16px;color:#9ca3af;">${escapeHtml(when)}</div>`
    : "";
  const buttonHtml = activityUrl
    ? `<tr>
        <td class="px" style="padding:22px 28px 6px 28px;">
          <table role="presentation" cellpadding="0" cellspacing="0" border="0">
            <tr>
              <td bgcolor="${FILE_MENTION_BRAND}" style="background:${FILE_MENTION_BRAND};border-radius:8px;">
                <a href="${escapeHtml(activityUrl)}" style="display:inline-block;padding:13px 22px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:15px;line-height:20px;font-weight:700;color:#ffffff;text-decoration:none;">${escapeHtml(button)}</a>
              </td>
            </tr>
          </table>
        </td>
      </tr>
      <tr>
        <td class="px" style="padding:12px 28px 28px 28px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:13px;line-height:1.5;color:#6b7280;">
          Button not working? Open this link:<br>
          <a href="${escapeHtml(activityUrl)}" style="color:${FILE_MENTION_BRAND};text-decoration:underline;word-break:break-all;">${escapeHtml(activityUrl)}</a>
        </td>
      </tr>`
    : `<tr><td style="height:20px;font-size:0;line-height:0;">&nbsp;</td></tr>`;
  const settingsHtml = settingsUrl
    ? `<a href="${escapeHtml(settingsUrl)}" style="color:#6b7280;text-decoration:underline;">Manage notification settings</a>`
    : "Manage notification settings";

  return `<!DOCTYPE html>
<html lang="en" xmlns="http://www.w3.org/1999/xhtml">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="x-apple-disable-message-reformatting">
  <meta name="color-scheme" content="light only">
  <title>${subject}</title>
  <style>
    body { margin:0; padding:0; background:#f4f5f7; }
    a { text-decoration:none; }
    @media only screen and (max-width:620px) {
      .container { width:100% !important; }
      .px { padding-left:20px !important; padding-right:20px !important; }
    }
  </style>
</head>
<body style="margin:0;padding:0;background:#f4f5f7;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all;">
    ${escapeHtml(preheader)}&#8199;&#65279;&#847;&#8199;&#65279;&#847;&#8199;&#65279;&#847;
  </div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#f4f5f7;">
    <tr>
      <td align="center" style="padding:32px 16px;">
        <table role="presentation" class="container" width="560" cellpadding="0" cellspacing="0" border="0" style="width:560px;max-width:560px;">
          <tr>
            <td align="left" style="padding:0 4px 16px 4px;">
              ${logoHtml(company, input.logoUrl ?? "")}
            </td>
          </tr>
          <tr>
            <td style="background:#ffffff;border-radius:16px;border:1px solid #e7e8ec;overflow:hidden;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td bgcolor="${FILE_MENTION_BRAND}" style="height:4px;line-height:4px;font-size:0;background:${FILE_MENTION_BRAND};">&nbsp;</td>
                </tr>
                <tr>
                  <td class="px" style="padding:28px 28px 0 28px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
                    <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                      <tr>
                        <td bgcolor="#fdecee" style="background:#fdecee;border-radius:999px;padding:6px 12px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:11px;line-height:14px;font-weight:700;letter-spacing:0.08em;color:${FILE_MENTION_BRAND};">
                          @&nbsp;YOU WERE MENTIONED
                        </td>
                      </tr>
                    </table>
                    <h1 style="margin:18px 0 8px 0;font-size:28px;line-height:1.2;font-weight:800;letter-spacing:-0.03em;color:#111827;">${escapeHtml(headline)}</h1>
                    <p style="margin:0;font-size:16px;line-height:1.5;color:#1f2937;">${intro}</p>
                  </td>
                </tr>
                <tr>
                  <td class="px" style="padding:18px 28px 0 28px;">
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#ffffff;border:1px solid #e6e8ee;border-radius:12px;">
                      <tr>
                        <td valign="middle" style="padding:14px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
                          <div style="font-size:15px;line-height:20px;font-weight:700;color:#111827;">${escapeHtml(record)}</div>
                          ${jobHtml}
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
                <tr>
                  <td class="px" style="padding:12px 28px 0 28px;">
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#f7f8fa;border-radius:12px;border-left:4px solid ${FILE_MENTION_BRAND};">
                      <tr>
                        <td style="padding:16px 16px 16px 14px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
                          <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                            <tr>
                              <td width="36" height="36" bgcolor="#1c2430" align="center" valign="middle" style="width:36px;height:36px;background:#1c2430;border-radius:18px;font-size:12px;line-height:36px;font-weight:700;color:#ffffff;">${escapeHtml(initials)}</td>
                              <td style="padding-left:10px;">
                                <div style="font-size:14px;line-height:18px;font-weight:700;color:#111827;">${escapeHtml(author)}</div>
                                ${whenHtml}
                              </td>
                            </tr>
                          </table>
                          <div style="margin-top:12px;font-size:15px;line-height:1.55;color:#374151;">${comment}</div>
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
                ${buttonHtml}
              </table>
            </td>
          </tr>
          <tr>
            <td align="center" style="padding:22px 24px 0 24px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:12px;line-height:1.7;color:#9ca3af;">
              You're receiving this because you were tagged in a comment in ${escapeHtml(company)}'s workspace.<br>
              ${settingsHtml}<br>
              <span style="color:#b6bcc6;">© ${escapeHtml(PRODUCT_NAME)}</span>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export async function requestActivityMentionEmail(input: {
  activityId: string;
  mentionedStaffIds?: string[];
}) {
  const activityId = input.activityId.trim();
  if (!activityId) return;
  try {
    await fetch("/api/activities/mention-email", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        activityId,
        mentionedStaffIds: input.mentionedStaffIds ?? [],
      }),
    });
  } catch {
    // The note is already saved. A missed email should not block it.
  }
}

export {
  fileMentionIdsForSend as activityMentionIdsForSend,
  fileMentionRecipients as activityMentionRecipients,
  type FileMentionStaff as ActivityMentionStaff,
};
