import type { CompanySettings, Job, JobPhoto } from "@/lib/types";
import type { JobInsurance } from "@/lib/insurance";
import { formatMoney } from "@/lib/format";
import { loadLogoForPdf, writePdfLetterhead } from "@/lib/letterhead-pdf";
import { downloadBlob } from "@/lib/share";
import { gapSummary } from "@/lib/scope-review/diff";
import {
  SCOPE_PACKET_DOWNLOAD_NOTE,
  SCOPE_PACKET_FRAMING,
  assertScopeReviewDownloadOnly,
} from "@/lib/scope-review/no-send";
import type { ScopeGap } from "@/lib/scope-review/types";

/**
 * SCOPE_REVIEW_DOWNLOAD_ONLY
 * This PDF is downloaded by the user. It is never emailed or texted to an adjuster or carrier.
 */
export type ScopePacketInput = {
  company: CompanySettings;
  job: Job;
  claim: JobInsurance;
  items: ScopeGap[];
  photos: JobPhoto[];
  reportLabel: string;
};

type Doc = {
  setFont: (face: string, style?: string) => void;
  setFontSize: (size: number) => void;
  setTextColor: (r: number, g?: number, b?: number) => void;
  setFillColor: (r: number, g?: number, b?: number) => void;
  setDrawColor: (r: number, g?: number, b?: number) => void;
  text: (text: string | string[], x: number, y: number, options?: { align?: "left" | "right" | "center" }) => void;
  splitTextToSize: (text: string, width: number) => string[];
  line: (x1: number, y1: number, x2: number, y2: number) => void;
  rect: (x: number, y: number, w: number, h: number, style?: string) => void;
  addImage: (data: string, format: string, x: number, y: number, w: number, h: number) => void;
  addPage: () => void;
  output: (type: "blob") => Blob;
  internal: { pageSize: { getWidth: () => number; getHeight: () => number } };
};

const INK = { r: 28, g: 28, b: 28 };
const MUTED = { r: 90, g: 90, b: 90 };
const RED = { r: 153, g: 27, b: 27 };

function pdfSafe(value: string) {
  return value
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/\u2026/g, "...")
    .replace(/[^\u0000-\u00FF]/g, "");
}

function money(value: number | null) {
  return value == null ? "—" : formatMoney(value);
}

export async function downloadScopePacketPdf(input: ScopePacketInput) {
  assertScopeReviewDownloadOnly();
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "pt", format: "letter" }) as unknown as Doc;
  const rawText = doc.text.bind(doc);
  const rawSplit = doc.splitTextToSize.bind(doc);
  doc.text = ((value: string | string[], x: number, y: number, options?: { align?: "left" | "right" | "center" }) => {
    if (Array.isArray(value)) return rawText(value.map(pdfSafe), x, y, options);
    return rawText(pdfSafe(value), x, y, options);
  }) as typeof doc.text;
  doc.splitTextToSize = ((value: string, size: number) => rawSplit(pdfSafe(value), size)) as typeof doc.splitTextToSize;

  const width = doc.internal.pageSize.getWidth();
  const height = doc.internal.pageSize.getHeight();
  const inset = 48;
  const right = width - inset;
  const bottom = height - 48;
  let y = 36;

  const ensure = (needed: number) => {
    if (y + needed <= bottom) return;
    doc.addPage();
    y = 48;
  };

  doc.setFillColor(RED.r, RED.g, RED.b);
  doc.rect(0, 0, width, 6, "F");
  y = (await writePdfLetterhead(doc, input.company, 36, inset)) + 16;
  doc.setFont("times", "bold");
  doc.setFontSize(18);
  doc.setTextColor(INK.r, INK.g, INK.b);
  doc.text("Scope of work", inset, y);
  y += 16;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(MUTED.r, MUTED.g, MUTED.b);
  for (const line of doc.splitTextToSize(SCOPE_PACKET_FRAMING, right - inset)) {
    doc.text(line, inset, y);
    y += 12;
  }
  y += 8;

  const address = [input.job.street, input.job.city, input.job.state, input.job.postalCode].filter(Boolean).join(", ");
  const meta = [
    ["Job", input.job.name || input.job.code],
    ["Address", address || input.job.location],
    ["Carrier", input.claim.carrier],
    ["Claim", input.claim.claimNumber],
    ["Policy", input.claim.policyNumber],
    ["Date of loss", input.claim.dateOfLoss || ""],
    ["Adjuster", input.claim.adjusterName],
    ["Measurement report", input.reportLabel || "Not recorded"],
  ];
  doc.setFontSize(9);
  for (const [label, value] of meta) {
    if (!value) continue;
    ensure(14);
    doc.setTextColor(MUTED.r, MUTED.g, MUTED.b);
    doc.text(label, inset, y);
    doc.setTextColor(INK.r, INK.g, INK.b);
    doc.text(String(value), inset + 110, y);
    y += 13;
  }
  y += 8;

  const included = input.items.filter((item) => item.included && item.status !== "excluded" && item.flag !== "ok");
  const summary = gapSummary(included.length ? input.items.filter((item) => item.included) : input.items);
  ensure(36);
  doc.setFont("times", "bold");
  doc.setFontSize(13);
  doc.setTextColor(INK.r, INK.g, INK.b);
  doc.text("Requested additions", inset, y);
  y += 16;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.text(`Priced difference ${money(summary.requested)}. Unpriced lines ${summary.unpriced}. Recovered on revised scopes ${money(summary.recovered)}.`, inset, y);
  y += 16;

  doc.setFont("helvetica", "bold");
  doc.text("Item", inset, y);
  doc.text("Qty", inset + 250, y);
  doc.text("Amount", right, y, { align: "right" });
  y += 6;
  doc.setDrawColor(220, 220, 220);
  doc.line(inset, y, right, y);
  y += 14;
  doc.setFont("helvetica", "normal");
  for (const item of included) {
    ensure(16);
    const label = doc.splitTextToSize(item.description, 230)[0] || item.description;
    doc.text(label, inset, y);
    doc.text(`${item.requestedQty} ${item.unit}`, inset + 250, y);
    doc.text(money(item.requestedAmount), right, y, { align: "right" });
    y += 14;
  }
  if (!included.length) {
    doc.setTextColor(MUTED.r, MUTED.g, MUTED.b);
    doc.text("No additions are included.", inset, y);
    y += 14;
  }

  for (const item of included) {
    ensure(80);
    y += 8;
    doc.setFont("times", "bold");
    doc.setFontSize(12);
    doc.setTextColor(INK.r, INK.g, INK.b);
    doc.text(item.description, inset, y);
    y += 14;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.setTextColor(MUTED.r, MUTED.g, MUTED.b);
    doc.text(`${item.code} · ${item.measurementLabel} · ${item.status}`, inset, y);
    y += 13;
    doc.setTextColor(INK.r, INK.g, INK.b);
    for (const line of doc.splitTextToSize(item.measurementDetail, right - inset)) {
      ensure(12);
      doc.text(line, inset, y);
      y += 12;
    }
    const cite = [item.citation.source, item.citation.text].filter(Boolean).join(" — ");
    for (const line of doc.splitTextToSize(cite, right - inset)) {
      ensure(12);
      doc.setTextColor(MUTED.r, MUTED.g, MUTED.b);
      doc.text(line, inset, y);
      y += 12;
    }
    y += 4;
    doc.setTextColor(INK.r, INK.g, INK.b);
    for (const line of doc.splitTextToSize(item.justification, right - inset)) {
      ensure(12);
      doc.text(line, inset, y);
      y += 12;
    }
    const photos = input.photos.filter((photo) => item.photoIds.includes(photo.id)).slice(0, 2);
    for (const photo of photos) {
      ensure(150);
      const image = photo.imageUrl ? await loadLogoForPdf(photo.imageUrl) : null;
      if (image) {
        const maxW = 220;
        const maxH = 140;
        const scale = Math.min(maxW / image.width, maxH / image.height, 1);
        const w = image.width * scale;
        const h = image.height * scale;
        doc.addImage(image.data, image.format, inset, y, w, h);
        y += h + 8;
      }
      const caption = [photo.caption, photo.notes].filter((part) => part?.trim()).join(" — ");
      if (caption) {
        for (const line of doc.splitTextToSize(caption, right - inset)) {
          ensure(12);
          doc.setFontSize(8);
          doc.setTextColor(MUTED.r, MUTED.g, MUTED.b);
          doc.text(line, inset, y);
          y += 11;
        }
      }
    }
  }

  ensure(36);
  y += 12;
  doc.setFontSize(8);
  doc.setTextColor(MUTED.r, MUTED.g, MUTED.b);
  for (const line of doc.splitTextToSize(`${SCOPE_PACKET_FRAMING} ${SCOPE_PACKET_DOWNLOAD_NOTE}`, right - inset)) {
    doc.text(line, inset, y);
    y += 11;
  }

  const file = `${input.job.code || "scope"}-scope-of-work.pdf`;
  downloadBlob(doc.output("blob"), file);
}
