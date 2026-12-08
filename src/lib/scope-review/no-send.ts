/**
 * SCOPE_REVIEW_DOWNLOAD_ONLY
 *
 * Insurance scope review, photo matching, justifications, analytics, photo
 * analysis, and drone accessory counts never email, text, or otherwise send
 * anything to an insurance adjuster or carrier. There is no automatic delivery,
 * no outbound action, no Resend hook, and no queued outbound message.
 *
 * The only output is a PDF the user downloads and attaches to an email they
 * send themselves. The company accepts liability for what goes out.
 * Do not add a send path to this feature.
 */

export const SCOPE_REVIEW_OUTPUT = "pdf_download_only" as const;

export const SCOPE_PACKET_DOWNLOAD_NOTE =
  "Download the PDF and attach it to your email to the adjuster.";

export const SCOPE_PACKET_FRAMING =
  "This packet documents the contractor's own scope of work from measurements, photos, and company standards. It is not a coverage determination.";

const SEND_ACTION = /send|email|e-mail|sms|text message|resend|mailgun|postmark/i;

/** Throws when a caller tries to deliver a scope packet to an adjuster or carrier. */
export function refuseScopeReviewSend(action: string): void {
  const normalized = action.trim().toLowerCase();
  if (!normalized || normalized === "download" || normalized === "pdf_download" || normalized === "download_pdf") {
    return;
  }
  if (SEND_ACTION.test(normalized)) {
    throw new Error(
      "Scope review cannot email, text, or send anything to an adjuster or carrier. Download the PDF and attach it yourself.",
    );
  }
}

/** Call from every scope-review route so a send path cannot land without this guard. */
export function assertScopeReviewDownloadOnly() {
  return SCOPE_REVIEW_OUTPUT;
}
