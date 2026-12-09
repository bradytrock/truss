import { systemEmailHtml, systemEmailText } from "@/lib/email-templates";
import { isInternalPermitMailbox } from "@/lib/permits";
import { sendResendEmail } from "@/lib/resend-mail";

export type PermitEmailMessage = {
  to: string;
  subject: string;
  body: string;
  href: string;
  replyTo?: string;
};

/**
 * Email only. The address has to be a mailbox on the company staff list
 * passed in as `allowed`. Anything else is dropped.
 */
export async function deliverPermitEmails(input: {
  messages: PermitEmailMessage[];
  allowed: ReadonlySet<string>;
  origin: string;
  fromName: string;
}) {
  let sent = 0;
  let skipped = 0;
  for (const message of input.messages) {
    const to = message.to.trim().toLowerCase();
    if (!input.allowed.has(to) || !isInternalPermitMailbox(to)) {
      skipped += 1;
      continue;
    }
    const path = message.href.startsWith("/permits") ? message.href : "/permits";
    const url = `${input.origin}${path}`;
    const replyTo = message.replyTo && isInternalPermitMailbox(message.replyTo) ? message.replyTo : to;
    const result = await sendResendEmail({
      to,
      subject: message.subject,
      text: systemEmailText({ headline: message.subject, message: message.body, url }),
      html: systemEmailHtml({
        headline: message.subject,
        message: message.body,
        button: "Open permit",
        url,
      }),
      from: input.fromName,
      replyTo,
    });
    if (result.ok) sent += 1;
    else skipped += 1;
  }
  return { sent, skipped };
}
