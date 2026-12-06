import { firstName } from "./phone.ts";
import { PRODUCT_NAME } from "./product.ts";

/** Same red as the app primary. */
export const FILE_MENTION_BRAND = "#d71c27";

export type FileMentionKind = "invoice" | "expense" | "payment";

export type FileMentionEmailInput = {
  companyName: string;
  recipientName: string;
  authorName: string;
  authorInitials?: string;
  fileName: string;
  jobName?: string;
  jobCode?: string;
  commentBody: string;
  commentedAt?: string | null;
  timeZone?: string | null;
  fileUrl: string;
  settingsUrl: string;
  logoUrl?: string;
  /** Absolute URL for the file glyph. Blank falls back to a short type label. */
  fileIconUrl?: string;
  /** Company override. Blank keeps “Hi, {first name}”. */
  headline?: string;
  /** Company override. Blank keeps the designed intro, with the author in bold. */
  intro?: string;
  /** Company override. Blank keeps “View file & reply →”. */
  button?: string;
};

export type FileMentionStaff = {
  id: string;
  name: string;
  email: string;
  initials?: string;
  locked?: boolean;
  timeZone?: string;
};

const RECEIPT_EXT = /\.[a-z0-9]{2,5}$/i;

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function looksLikeEmail(value: string) {
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 254) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed);
}

function safeTimeZone(value: string | null | undefined) {
  const trimmed = value?.trim() ?? "";
  if (!trimmed) return "";
  try {
    Intl.DateTimeFormat("en-US", { timeZone: trimmed }).format(new Date());
    return trimmed;
  } catch {
    return "";
  }
}

export function safeMentionUrl(value: string | null | undefined) {
  const trimmed = value?.trim() ?? "";
  if (!/^https?:\/\//i.test(trimmed)) return "";
  try {
    const url = new URL(trimmed);
    if (url.protocol !== "http:" && url.protocol !== "https:") return "";
    return url.href;
  } catch {
    return "";
  }
}

export function personInitials(name: string, stored?: string | null) {
  const given = stored?.trim() ?? "";
  if (given) return given.slice(0, 3).toUpperCase();
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ""}${parts[parts.length - 1][0] ?? ""}`.toUpperCase();
}

/** “Dec 3, 2026 at 2:14 PM” in the recipient’s zone. */
export function formatMentionedAt(iso: string | null | undefined, timeZone?: string | null) {
  const raw = iso?.trim() ?? "";
  if (!raw) return "";
  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) return "";
  const zone = safeTimeZone(timeZone);
  const options = zone ? { timeZone: zone } : {};
  const datePart = new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    ...options,
  }).format(date);
  const timePart = new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    minute: "2-digit",
    ...options,
  }).format(date);
  return `${datePart} at ${timePart}`;
}

export function receiptDisplayName(pathOrUrl: string | null | undefined) {
  const raw = pathOrUrl?.trim() ?? "";
  if (!raw) return "";
  const path = raw.split("?")[0]?.split("#")[0] ?? "";
  const base = path.split("/").pop() ?? "";
  let name = base;
  try {
    name = decodeURIComponent(base);
  } catch {
    name = base;
  }
  name = name
    .replace(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}[-_]/i, "")
    .trim();
  if (!name || name.length > 180 || !RECEIPT_EXT.test(name)) return "";
  if (/^[0-9a-f-]{16,}\.[a-z0-9]+$/i.test(name)) return "";
  return name;
}

export function fileMentionDocumentName(input: {
  kind: FileMentionKind;
  number?: string | null;
  name?: string | null;
  vendor?: string | null;
  reference?: string | null;
  receiptPath?: string | null;
  receiptUrl?: string | null;
}) {
  const receipt = receiptDisplayName(input.receiptPath) || receiptDisplayName(input.receiptUrl);
  if (receipt) return receipt;
  if (input.kind === "invoice") {
    const number = input.number?.trim() ?? "";
    const name = input.name?.trim() ?? "";
    if (number) return `Invoice ${number}`;
    return name || "Invoice";
  }
  if (input.kind === "expense") {
    const vendor = input.vendor?.trim() ?? "";
    const number = input.number?.trim() ?? "";
    if (vendor) return vendor;
    if (number) return `Expense ${number}`;
    return "Expense";
  }
  const reference = input.reference?.trim() ?? "";
  if (reference) return `Payment ${reference}`;
  return "Payment";
}

export function fileMentionJobLine(jobName?: string | null, jobCode?: string | null) {
  return [jobName?.trim() ?? "", jobCode?.trim() ?? ""].filter(Boolean).join(" · ");
}

export function fileMentionPath(input: { jobId?: string | null; kind: FileMentionKind; recordId: string }) {
  const recordId = input.recordId.trim();
  if (!recordId) return "/accounting?tab=review";
  const jobId = input.jobId?.trim() ?? "";
  if (jobId) {
    return `/jobs?job=${encodeURIComponent(jobId)}&tab=files&doc=${encodeURIComponent(`${input.kind}:${recordId}`)}`;
  }
  if (input.kind === "invoice") return `/accounting?tab=review&invoice=${encodeURIComponent(recordId)}`;
  if (input.kind === "expense") return `/accounting?tab=expenses&expense=${encodeURIComponent(recordId)}`;
  return `/accounting/approve/payment/${encodeURIComponent(recordId)}`;
}

export function fileMentionSettingsPath() {
  return "/settings/notifications";
}

/**
 * Stored mention ids win. A client list is only used when the row has none
 * and the signed-in seat is the author — that is the path when the mentions
 * column is not on the database yet.
 */
export function fileMentionIdsForSend(input: {
  storedIds: string[];
  clientIds: string[];
  authorStaffId: string;
  actorStaffId: string | null | undefined;
}) {
  const stored = [...new Set(input.storedIds.map((id) => id.trim()).filter(Boolean))].slice(0, 20);
  if (stored.length > 0) return stored;
  const actor = input.actorStaffId?.trim() ?? "";
  const author = input.authorStaffId.trim();
  if (!actor || !author || actor !== author) return [];
  return [...new Set(input.clientIds.map((id) => id.trim()).filter(Boolean))].slice(0, 20);
}

export function fileMentionRecipients(input: {
  mentionedIds: string[];
  authorStaffId: string;
  staff: FileMentionStaff[];
}) {
  const author = input.authorStaffId.trim();
  const seen = new Set<string>();
  const out: FileMentionStaff[] = [];
  for (const id of input.mentionedIds) {
    const staffId = id.trim();
    if (!staffId || staffId === author) continue;
    const member = input.staff.find((item) => item.id === staffId);
    if (!member || member.locked) continue;
    const email = member.email.trim();
    if (!looksLikeEmail(email)) continue;
    const key = email.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ ...member, email });
  }
  return out;
}

export function parseFileMentionEmailRequest(body: Record<string, unknown>) {
  const commentId = typeof body.commentId === "string" ? body.commentId.trim() : "";
  const raw = Array.isArray(body.mentionedStaffIds) ? body.mentionedStaffIds : [];
  const mentionedStaffIds = [
    ...new Set(
      raw
        .filter((id): id is string => typeof id === "string")
        .map((id) => id.trim())
        .filter(Boolean),
    ),
  ].slice(0, 20);
  return { commentId, mentionedStaffIds };
}

function displayAuthor(name: string) {
  return name.trim() || "A teammate";
}

function displayFile(name: string) {
  return name.trim() || "a file";
}

function displayCompany(name: string) {
  return name.trim() || "your company";
}

function safeIconUrl(value: string) {
  const trimmed = value.trim();
  if (/^data:image\/png;base64,[a-zA-Z0-9+/=]+$/.test(trimmed)) return trimmed;
  return safeMentionUrl(trimmed);
}

function fileChipLabel(fileName: string) {
  const match = /\.([a-z0-9]{2,5})$/i.exec(fileName.trim());
  const ext = match?.[1]?.toUpperCase() ?? "";
  if (ext === "JPEG") return "JPG";
  if (ext === "PNG" || ext === "GIF" || ext === "WEBP" || ext === "HEIC") return "IMG";
  if (ext === "PDF" || ext === "DOC" || ext === "DOCX" || ext === "XLS" || ext === "XLSX" || ext === "CSV") {
    return ext === "DOCX" ? "DOC" : ext === "XLSX" ? "XLS" : ext;
  }
  return "FILE";
}

export function fileMentionEmailSubject(input: { authorName: string; fileName: string }) {
  const author = displayAuthor(input.authorName);
  const file = displayFile(input.fileName);
  return `${author} mentioned you on ${file}`.replace(/[\r\n]+/g, " ").trim();
}

export function fileMentionEmailText(input: FileMentionEmailInput) {
  const who = firstName(input.recipientName);
  const author = displayAuthor(input.authorName);
  const file = displayFile(input.fileName);
  const job = fileMentionJobLine(input.jobName, input.jobCode);
  const when = formatMentionedAt(input.commentedAt, input.timeZone);
  const company = displayCompany(input.companyName);
  const intro = input.intro?.trim() || `${author} has left a comment on a file for you.`;
  const headline = input.headline?.trim() || `Hi, ${who}`;
  const fileUrl = safeMentionUrl(input.fileUrl);
  const settingsUrl = safeMentionUrl(input.settingsUrl);
  const lines = [headline, "", intro, "", file];
  if (job) lines.push(job);
  lines.push("", [author, when].filter(Boolean).join(" — "), input.commentBody.trim(), "");
  if (fileUrl) lines.push(fileUrl, "");
  lines.push(`You're receiving this because you were tagged in a comment in ${company}'s workspace.`);
  if (settingsUrl) lines.push(`Manage notification settings: ${settingsUrl}`);
  return lines.join("\n");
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

export function renderFileMentionEmailHtml(input: FileMentionEmailInput) {
  const company = displayCompany(input.companyName);
  const who = firstName(input.recipientName);
  const author = displayAuthor(input.authorName);
  const file = displayFile(input.fileName);
  const job = fileMentionJobLine(input.jobName, input.jobCode);
  const when = formatMentionedAt(input.commentedAt, input.timeZone);
  const initials = personInitials(input.authorName, input.authorInitials);
  const headline = input.headline?.trim() || `Hi, ${who}`;
  const button = input.button?.trim() || "View file & reply →";
  const fileUrl = safeMentionUrl(input.fileUrl);
  const settingsUrl = safeMentionUrl(input.settingsUrl);
  const comment = escapeHtml(input.commentBody.trim()).replaceAll("\n", "<br>");
  const chip = fileChipLabel(file);
  const icon = safeIconUrl(input.fileIconUrl ?? "");
  const chipHtml = icon
    ? `<img src="${escapeHtml(icon)}" width="22" height="22" alt="" style="display:block;width:22px;height:22px;border:0;outline:none;">`
    : escapeHtml(chip);
  const intro = input.intro?.trim()
    ? escapeHtml(input.intro.trim()).replaceAll("\n", "<br>")
    : `<strong style="color:#111827;">${escapeHtml(author)}</strong> has left a comment on a file for you.`;
  const preheader = `${author} mentioned you on ${file}${job ? ` · ${job}` : ""}.`;
  const subject = escapeHtml(fileMentionEmailSubject({ authorName: author, fileName: file }));
  const jobHtml = job
    ? `<div style="margin-top:2px;font-size:13px;line-height:18px;color:#6b7280;">${escapeHtml(job)}</div>`
    : "";
  const whenHtml = when
    ? `<div style="margin-top:1px;font-size:12px;line-height:16px;color:#9ca3af;">${escapeHtml(when)}</div>`
    : "";
  const buttonHtml = fileUrl
    ? `<tr>
        <td class="px" style="padding:22px 28px 6px 28px;">
          <table role="presentation" cellpadding="0" cellspacing="0" border="0">
            <tr>
              <td bgcolor="${FILE_MENTION_BRAND}" style="background:${FILE_MENTION_BRAND};border-radius:8px;">
                <a href="${escapeHtml(fileUrl)}" style="display:inline-block;padding:13px 22px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:15px;line-height:20px;font-weight:700;color:#ffffff;text-decoration:none;">${escapeHtml(button)}</a>
              </td>
            </tr>
          </table>
        </td>
      </tr>
      <tr>
        <td class="px" style="padding:12px 28px 28px 28px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:13px;line-height:1.5;color:#6b7280;">
          Button not working? Open this link:<br>
          <a href="${escapeHtml(fileUrl)}" style="color:${FILE_MENTION_BRAND};text-decoration:underline;word-break:break-all;">${escapeHtml(fileUrl)}</a>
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
                        <td width="56" valign="middle" style="width:56px;padding:14px 0 14px 14px;">
                          <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                            <tr>
                              <td width="40" height="40" bgcolor="#f3f4f6" align="center" valign="middle" style="width:40px;height:40px;background:#f3f4f6;border-radius:10px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:10px;line-height:40px;font-weight:700;letter-spacing:0.04em;color:#6b7280;">${chipHtml}</td>
                            </tr>
                          </table>
                        </td>
                        <td valign="middle" style="padding:14px 14px 14px 4px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
                          <div style="font-size:15px;line-height:20px;font-weight:700;color:#111827;">${escapeHtml(file)}</div>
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

export async function requestFileMentionEmail(input: { commentId: string; mentionedStaffIds?: string[] }) {
  const commentId = input.commentId.trim();
  if (!commentId) return;
  try {
    await fetch("/api/files/mention-email", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        commentId,
        mentionedStaffIds: input.mentionedStaffIds ?? [],
      }),
    });
  } catch {
    // The note is already saved. A missed email should not block it.
  }
}
