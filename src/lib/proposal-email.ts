import { websiteHref } from "@/lib/card";
import {
  ESTIMATE_EMAIL_BUTTON,
  ESTIMATE_EMAIL_INTRO,
  estimateEmailHeadline,
  estimateManagerLine,
} from "@/lib/email-templates";
import { formatCompanyAddress, formatDate, formatPhone } from "@/lib/format";
import { digitsOnly, firstName, toE164 } from "@/lib/phone";

export type ProposalEmailOwner = {
  name: string;
  title?: string;
  email?: string;
  phone?: string;
  photoUrl?: string;
};

function absoluteAssetUrl(url: string, origin = "") {
  const trimmed = url.trim();
  if (!trimmed) return "";
  if (/^https?:\/\//i.test(trimmed) || trimmed.startsWith("data:")) return trimmed;
  const base = origin.trim() || (typeof window !== "undefined" ? window.location.origin : "");
  if (!base) return trimmed;
  try {
    return new URL(trimmed, base.endsWith("/") ? base : `${base}/`).href;
  } catch {
    return trimmed;
  }
}

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function displayWebsite(value: string) {
  return value
    .trim()
    .replace(/^https?:\/\//i, "")
    .replace(/\/+$/, "");
}

function telValue(phone: string) {
  return toE164(phone) || digitsOnly(phone);
}

export type ProposalEmailInput = {
  company: string;
  customer: string;
  number: string;
  name: string;
  url: string;
  logoUrl?: string;
  owner?: ProposalEmailOwner | null;
  origin?: string;
  street?: string;
  city?: string;
  state?: string;
  postalCode?: string;
  validUntil?: string | null;
  /** Replaces the hero line. Blank keeps the built-in greeting. */
  headline?: string;
  /** Replaces the paragraph under the hero. Blank keeps the built-in intro. */
  intro?: string;
  /** Replaces the Review & sign your proposal label. Blank keeps the built-in label. */
  buttonLabel?: string;
  companyWebsite?: string;
  companyPhone?: string;
  companyStreet?: string;
  companyCity?: string;
  companyState?: string;
  companyPostalCode?: string;
};

export function renderProposalEmailHtml(input: ProposalEmailInput) {
  const company = input.company.trim() || "Your contractor";
  const companyEsc = escapeHtml(company);
  const customerFirst = escapeHtml(firstName(input.customer));
  const url = escapeHtml(input.url);
  const rawNumber = input.number.trim();
  const proposalRef = rawNumber
    ? escapeHtml(/^proposal\b/i.test(rawNumber) ? rawNumber : `Proposal #${rawNumber}`)
    : "";
  const street = escapeHtml(input.street?.trim() || input.name.trim() || "Your property");
  const city = escapeHtml(input.city?.trim() ?? "");
  const state = escapeHtml(input.state?.trim() ?? "");
  const zip = escapeHtml(input.postalCode?.trim() ?? "");
  const locality = [city, state].filter(Boolean).join(", ");
  const cityLine = [locality, zip].filter(Boolean).join(" ");
  const expiresRaw = input.validUntil ? formatDate(input.validUntil) : "";
  const hasExpiry = Boolean(expiresRaw && expiresRaw !== "—");
  const expires = escapeHtml(hasExpiry ? expiresRaw : "See proposal");

  const websiteRaw = input.companyWebsite?.trim() ?? "";
  const websiteUrl = websiteHref(websiteRaw);
  const websiteDisplay = displayWebsite(websiteRaw);
  const websiteHrefEsc = escapeHtml(websiteUrl);
  const websiteDisplayEsc = escapeHtml(websiteDisplay);

  const companyPhone = input.companyPhone?.trim() ?? "";
  const companyPhoneLabel = companyPhone ? formatPhone(companyPhone) : "";
  const companyPhoneTel = telValue(companyPhone);
  const companyAddress = formatCompanyAddress({
    street: input.companyStreet?.trim() ?? "",
    city: input.companyCity?.trim() ?? "",
    state: input.companyState?.trim() ?? "",
    postalCode: input.companyPostalCode?.trim() ?? "",
  });

  const logo = absoluteAssetUrl(input.logoUrl || "", input.origin);
  const logoSrc = escapeHtml(logo);
  const logoBlock = logo
    ? `<img src="${logoSrc}" width="150" alt="${companyEsc}" style="width:150px;height:auto;margin:0 auto;">`
    : `<span style="font-family:Helvetica,Arial,sans-serif;font-size:18px;line-height:22px;font-weight:bold;color:#1a1a1a;">${companyEsc}</span>`;
  const logoLinked = websiteUrl
    ? `<a href="${websiteHrefEsc}" style="text-decoration:none;">${logoBlock}</a>`
    : logoBlock;

  const owner = input.owner;
  const pmName = owner?.name?.trim() ?? "";
  const pmFirst = escapeHtml(firstName(pmName || "your project manager"));
  const defaultHeadline = estimateEmailHeadline(firstName(input.customer), company);
  const defaultIntro = `${estimateManagerLine(pmName ? firstName(pmName) : "")}${ESTIMATE_EMAIL_INTRO}`;
  const headlineHtml =
    !input.headline?.trim() || input.headline.trim() === defaultHeadline
      ? `Hi ${customerFirst}, your proposal from ${companyEsc} is&nbsp;ready.`
      : escapeHtml(input.headline.trim());
  const introHtml =
    !input.intro?.trim() || input.intro.trim() === defaultIntro
      ? `${pmName ? `${pmFirst} put this together for your project. ` : ""}${ESTIMATE_EMAIL_INTRO}`
      : escapeHtml(input.intro.trim()).replaceAll("\n", "<br>");
  const buttonHtml = escapeHtml(input.buttonLabel?.trim() || ESTIMATE_EMAIL_BUTTON);
  const pmFull = escapeHtml(pmName);
  const pmPhone = owner?.phone?.trim() ?? "";
  const pmPhoneLabel = pmPhone ? formatPhone(pmPhone) : "";
  const pmPhoneTel = telValue(pmPhone);
  const pmEmail = owner?.email?.trim() ?? "";
  const pmPhoto = absoluteAssetUrl(owner?.photoUrl || "", input.origin);

  const pmPhotoHtml = pmPhoto
    ? `<img src="${escapeHtml(pmPhoto)}" width="56" height="56" alt="" style="width:56px;height:56px;border-radius:28px;background:#d9d4cc;">`
    : `<div style="width:56px;height:56px;border-radius:28px;background:#d9d4cc;"></div>`;

  const pmLinks: string[] = [];
  if (pmPhoneTel) {
    pmLinks.push(
      `<a href="tel:${escapeHtml(pmPhoneTel)}" style="color:#a42827;font-weight:bold;text-decoration:none;">${escapeHtml(pmPhoneLabel)}</a>`,
    );
  }
  if (pmEmail) {
    pmLinks.push(
      `<a href="mailto:${escapeHtml(pmEmail)}" style="color:#a42827;font-weight:bold;text-decoration:none;">${escapeHtml(pmEmail)}</a>`,
    );
  }
  const pmContact =
    pmLinks.join(`\n                                  <span style="color:#c4bfb8;">&nbsp;&nbsp;|&nbsp;&nbsp;</span>\n                                  `);

  const pmBlock = pmName
    ? `
                <tr>
                  <td class="px" style="padding:0 44px 36px 44px;">
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#f6f4ef;border-radius:10px;">
                      <tr>
                        <td style="padding:20px 22px;">
                          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                            <tr>
                              <td width="56" valign="top">
                                ${pmPhotoHtml}
                              </td>
                              <td valign="top" style="padding-left:16px;font-family:Helvetica,Arial,sans-serif;">
                                <div style="font-size:11px;line-height:14px;font-weight:bold;letter-spacing:0.12em;text-transform:uppercase;color:#8a857f;">Your project manager</div>
                                <div style="padding-top:4px;font-size:17px;line-height:22px;font-weight:bold;color:#1a1a1a;">${pmFull}</div>
                                <div style="padding-top:2px;font-size:14px;line-height:20px;color:#4a4744;">Questions about anything in the proposal? Call or text me directly.</div>
                                ${
                                  pmContact
                                    ? `<div style="padding-top:10px;font-size:14px;line-height:20px;">
                                  ${pmContact}
                                </div>`
                                    : ""
                                }
                              </td>
                            </tr>
                          </table>
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>`
    : "";

  const footerWebsite = websiteUrl
    ? `<a href="${websiteHrefEsc}" style="color:#a09b95;text-decoration:underline;">${websiteDisplayEsc}</a>`
    : "";
  const footerPhone = companyPhoneTel
    ? `<a href="tel:${escapeHtml(companyPhoneTel)}" style="color:#a09b95;text-decoration:none;">${escapeHtml(companyPhoneLabel)}</a>`
    : "";
  const footerBits = [footerWebsite, footerPhone].filter(Boolean).join("\n              &nbsp;·&nbsp; ");

  return `<!DOCTYPE html>
<html lang="en" xmlns="http://www.w3.org/1999/xhtml" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta http-equiv="X-UA-Compatible" content="IE=edge">
  <meta name="x-apple-disable-message-reformatting">
  <meta name="color-scheme" content="light">
  <meta name="supported-color-schemes" content="light">
  <title>Your proposal from ${companyEsc}</title>
  <!--[if mso]>
  <noscript><xml><o:OfficeDocumentSettings><o:PixelsPerInch>96</o:PixelsPerInch></o:OfficeDocumentSettings></xml></noscript>
  <style>table,td,div,p,a{font-family:Arial,Helvetica,sans-serif !important;}</style>
  <![endif]-->
  <style>
    :root { color-scheme: light; supported-color-schemes: light; }
    body { margin:0; padding:0; -webkit-text-size-adjust:100%; -ms-text-size-adjust:100%; background:#efeee8; }
    table { border-collapse:collapse; mso-table-lspace:0; mso-table-rspace:0; }
    img { border:0; line-height:100%; outline:none; text-decoration:none; -ms-interpolation-mode:bicubic; display:block; }
    a { color:#a42827; }
    .btn:hover { background:#861f1e !important; }
    @media only screen and (max-width: 620px) {
      .container { width:100% !important; }
      .px { padding-left:24px !important; padding-right:24px !important; }
      .hero-title { font-size:26px !important; line-height:32px !important; }
      .stack { display:block !important; width:100% !important; }
      .stack-gap { padding-top:12px !important; padding-left:0 !important; }
    }
  </style>
</head>
<body style="margin:0;padding:0;background:#efeee8;">

  <div style="display:none;max-height:0;overflow:hidden;mso-hide:all;font-size:1px;line-height:1px;color:#efeee8;">
    Your roofing proposal for ${street} is ready to review and sign — takes about two minutes, no account needed.
    &#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;
  </div>

  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#efeee8;">
    <tr>
      <td align="center" style="padding:32px 12px;">

        <!--[if mso]><table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" align="center"><tr><td><![endif]-->
        <table role="presentation" class="container" width="600" cellpadding="0" cellspacing="0" border="0" style="width:600px;max-width:600px;">

          <tr>
            <td class="px" style="padding:4px 8px 22px 8px;" align="center">
              ${logoLinked}
            </td>
          </tr>

          <tr>
            <td style="background:#ffffff;border-radius:16px;box-shadow:0 1px 3px rgba(0,0,0,0.06);">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">

                <tr>
                  <td style="background:#141414;border-radius:16px 16px 0 0;">
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                      <tr>
                        <td class="px" style="padding:40px 44px 36px 44px;">
                          <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                            <tr>
                              <td style="background:#a42827;border-radius:4px;padding:5px 10px;font-family:Helvetica,Arial,sans-serif;font-size:11px;line-height:14px;font-weight:bold;letter-spacing:0.12em;text-transform:uppercase;color:#ffffff;">
                                Proposal ready
                              </td>
                              ${
                                proposalRef
                                  ? `<td style="padding-left:10px;font-family:Helvetica,Arial,sans-serif;font-size:12px;line-height:14px;font-weight:bold;letter-spacing:0.08em;text-transform:uppercase;color:#a3a3a3;">
                                ${proposalRef}
                              </td>`
                                  : ""
                              }
                            </tr>
                          </table>
                          <div class="hero-title" style="padding-top:18px;font-family:Helvetica,Arial,sans-serif;font-size:28px;line-height:34px;font-weight:bold;color:#ffffff;letter-spacing:-0.02em;">
                            ${headlineHtml}
                          </div>
                          <div style="padding-top:12px;font-family:Helvetica,Arial,sans-serif;font-size:16px;line-height:24px;color:#c8c8c8;">
                            ${introHtml}
                          </div>
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>

                <tr>
                  <td class="px" style="padding:32px 44px 0 44px;">
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border:2px solid #407bd9;border-radius:10px;">
                      <tr>
                        <td style="padding:20px 22px;">
                          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                            <tr>
                              <td class="stack" width="50%" valign="top" style="font-family:Helvetica,Arial,sans-serif;">
                                <div style="font-size:11px;line-height:14px;font-weight:bold;letter-spacing:0.12em;text-transform:uppercase;color:#8a857f;">Project address</div>
                                <div style="padding-top:6px;font-size:16px;line-height:22px;font-weight:bold;color:#1a1a1a;">${street}</div>
                                ${cityLine ? `<div style="font-size:15px;line-height:22px;color:#4a4744;">${cityLine}</div>` : ""}
                              </td>
                              <td class="stack stack-gap" width="50%" valign="top" style="padding-left:20px;font-family:Helvetica,Arial,sans-serif;">
                                <div style="font-size:11px;line-height:14px;font-weight:bold;letter-spacing:0.12em;text-transform:uppercase;color:#8a857f;">Valid through</div>
                                <div style="padding-top:6px;font-size:16px;line-height:22px;font-weight:bold;color:#1a1a1a;">${expires}</div>
                                ${hasExpiry ? `<div style="font-size:15px;line-height:22px;color:#4a4744;">Pricing locked until then</div>` : ""}
                              </td>
                            </tr>
                          </table>
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
                <tr>
                  <td class="px" align="center" style="padding:28px 44px 28px 44px;">
                    <!--[if mso]>
                    <v:roundrect xmlns:v="urn:schemas-microsoft-com:vml" xmlns:w="urn:schemas-microsoft-com:office:word" href="${url}" style="height:54px;v-text-anchor:middle;width:512px;" arcsize="50%" strokecolor="#a42827" fillcolor="#a42827">
                      <w:anchorlock/>
                      <center style="color:#ffffff;font-family:Arial,sans-serif;font-size:17px;font-weight:bold;">${buttonHtml}</center>
                    </v:roundrect>
                    <![endif]-->
                    <!--[if !mso]><!-->
                    <a href="${url}" class="btn" style="display:block;background:#a42827;border-radius:999px;padding:17px 24px;font-family:Helvetica,Arial,sans-serif;font-size:17px;line-height:20px;font-weight:bold;color:#ffffff;text-decoration:none;text-align:center;mso-hide:all;">
                      ${buttonHtml}
                    </a>
                    <!--<![endif]-->
                  </td>
                </tr>

                <tr>
                  <td class="px" style="padding:0 44px 32px 44px;border-top:1px solid #ece8e2;">
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:28px;">
                      <tr>
                        <td class="stack" width="33%" valign="top" style="padding-right:12px;font-family:Helvetica,Arial,sans-serif;">
                          <div style="font-family:Georgia,'Times New Roman',serif;font-size:22px;line-height:26px;color:#a42827;">1</div>
                          <div style="padding-top:6px;font-size:14px;line-height:20px;font-weight:bold;color:#1a1a1a;">Review the scope</div>
                          <div style="padding-top:2px;font-size:13px;line-height:19px;color:#6b6763;">Materials, labor, warranty, and what's included, line by line.</div>
                        </td>
                        <td class="stack stack-gap" width="33%" valign="top" style="padding:0 6px;font-family:Helvetica,Arial,sans-serif;">
                          <div style="font-family:Georgia,'Times New Roman',serif;font-size:22px;line-height:26px;color:#a42827;">2</div>
                          <div style="padding-top:6px;font-size:14px;line-height:20px;font-weight:bold;color:#1a1a1a;">Choose your option</div>
                          <div style="padding-top:2px;font-size:13px;line-height:19px;color:#6b6763;">Compare the packages and upgrades that fit your budget.</div>
                        </td>
                        <td class="stack stack-gap" width="33%" valign="top" style="padding-left:12px;font-family:Helvetica,Arial,sans-serif;">
                          <div style="font-family:Georgia,'Times New Roman',serif;font-size:22px;line-height:26px;color:#a42827;">3</div>
                          <div style="padding-top:6px;font-size:14px;line-height:20px;font-weight:bold;color:#1a1a1a;">Sign &amp; schedule</div>
                          <div style="padding-top:2px;font-size:13px;line-height:19px;color:#6b6763;">E-sign on your phone and we'll get your project on the calendar.</div>
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
${pmBlock}

              </table>
            </td>
          </tr>

          <tr>
            <td class="px" align="center" style="padding:28px 24px 8px 24px;font-family:Helvetica,Arial,sans-serif;font-size:12px;line-height:18px;color:#8a857f;">
              Button not working? Copy this link into your browser:<br>
              <a href="${url}" style="color:#6b6763;word-break:break-all;">${url}</a>
            </td>
          </tr>
          <tr>
            <td class="px" align="center" style="padding:16px 24px 0 24px;font-family:Helvetica,Arial,sans-serif;font-size:12px;line-height:18px;color:#a09b95;">
              <strong style="color:#6b6763;">${companyEsc}</strong>${companyAddress ? `<br>\n              ${escapeHtml(companyAddress)}` : ""}${footerBits ? `<br>\n              ${footerBits}` : ""}
            </td>
          </tr>
          <tr>
            <td align="center" style="padding:14px 24px 0 24px;font-family:Helvetica,Arial,sans-serif;font-size:11px;line-height:16px;color:#b3aea7;">
              You're receiving this because ${companyEsc} prepared a proposal for you. This is a transactional message about your project.
            </td>
          </tr>

        </table>
        <!--[if mso]></td></tr></table><![endif]-->

      </td>
    </tr>
  </table>
</body>
</html>`;
}

export function renderProposalEmailText(input: ProposalEmailInput) {
  const company = input.company.trim() || "Your contractor";
  const who = firstName(input.customer);
  const street = input.street?.trim() || input.name.trim() || "your property";
  const city = input.city?.trim() ?? "";
  const state = input.state?.trim() ?? "";
  const zip = input.postalCode?.trim() ?? "";
  const locality = [city, state].filter(Boolean).join(", ");
  const cityLine = [locality, zip].filter(Boolean).join(" ");
  const expiresRaw = input.validUntil ? formatDate(input.validUntil) : "";
  const hasExpiry = Boolean(expiresRaw && expiresRaw !== "—");
  const expires = hasExpiry ? expiresRaw : "See proposal";
  const pmName = input.owner?.name?.trim() ?? "";
  const rawNumber = input.number.trim();
  const parts = [
    `Your roofing proposal for ${street} is ready to review and sign — takes about two minutes, no account needed.`,
    "",
    input.headline?.trim() || estimateEmailHeadline(who, company),
    input.intro?.trim() ||
      `${estimateManagerLine(pmName ? firstName(pmName) : "")}${ESTIMATE_EMAIL_INTRO}`,
    "",
  ];
  if (rawNumber) {
    parts.push(/^proposal\b/i.test(rawNumber) ? rawNumber : `Proposal #${rawNumber}`, "");
  }
  parts.push("Project address", street);
  if (cityLine) parts.push(cityLine);
  parts.push("", "Valid through", expires);
  if (hasExpiry) parts.push("Pricing locked until then");
  parts.push("", `${input.buttonLabel?.trim() || ESTIMATE_EMAIL_BUTTON}:`, input.url);
  if (pmName) {
    parts.push("", "Your project manager", pmName, "Questions about anything in the proposal? Call or text me directly.");
    if (input.owner?.phone?.trim()) parts.push(formatPhone(input.owner.phone));
    if (input.owner?.email?.trim()) parts.push(input.owner.email.trim());
  }
  parts.push("", company);
  const companyAddress = formatCompanyAddress({
    street: input.companyStreet?.trim() ?? "",
    city: input.companyCity?.trim() ?? "",
    state: input.companyState?.trim() ?? "",
    postalCode: input.companyPostalCode?.trim() ?? "",
  });
  if (companyAddress) parts.push(companyAddress);
  if (input.companyWebsite?.trim()) parts.push(displayWebsite(input.companyWebsite));
  if (input.companyPhone?.trim()) parts.push(formatPhone(input.companyPhone));
  return parts.join("\n");
}
