import type { CompanySettings, Estimate, EstimateLine, EstimateSignatureEvent, Invoice, InvoiceLine, JobPhoto, Payment } from "@/lib/types";
import { companyEstimateTermsFor, companyInvoiceTermsFor, invoiceContractForDocument } from "@/lib/contract-types";
import { discountLineLabel, estimateTotals, groupEstimateLines, lineAmount, lineIncluded, proposalHidesLinePrices, toClientFacingProposal, totalsForPackage } from "@/lib/estimate-totals";
import {
  gbbPrintSections,
  isGbbEstimate,
  listEstimateOptions,
  resolveSelectedPackage,
  scopedEstimateLines,
} from "@/lib/estimate-packages";
import {
  buildGbbPdfModel,
  gbbAuthorizationCopy,
  gbbPdfLede,
  gbbReviewCue,
  type GbbPdfModel,
  type GbbPdfOption,
} from "@/lib/gbb-pdf-model";
import { formatDate, formatMoney, formatPhone, formatDateTimeUtc } from "@/lib/format";
import { formatJobSite } from "@/lib/leads";
import { photosForEstimateLine } from "@/lib/estimate-line-photos";
import { writePdfLetterhead, loadLogoForPdf } from "@/lib/letterhead-pdf";
import { invoiceBalance, invoiceTotal, lineAmount as invoiceLineAmount, paidOnInvoice } from "@/lib/money";
import { appendInvoiceAttachments, type InvoicePdfAttachment } from "@/lib/invoice-pdf-attachments";
import { downloadBlob } from "@/lib/share";
import { isSignaturePng } from "@/lib/estimate-signature";
import { estimateSignatureLines } from "@/lib/estimate-signers";
import {
  signatureEventLabel,
  signerRoleLabel,
} from "@/lib/estimate-signature-audit";
import {
  clauseTitleAndBody,
  filledEstimateTerms,
  filledInvoiceTerms,
  liveEstimateTerms,
  liveInvoiceTerms,
  parseTermsSections,
} from "@/lib/document-terms";
import type { ProjectManagerContact } from "@/lib/document-owner";
import {
  parseLineFormat,
  customerUnitLabel,
  lineHeading,
  shouldShowLineDescription,
  type FormatBlock,
  type InlineRun,
} from "@/lib/line-format";
import {
  INVOICE_BODY,
  INVOICE_INK,
  INVOICE_LINE,
  INVOICE_MUTED,
  INVOICE_PILL_SUB,
  INVOICE_RED,
  INVOICE_SOFT,
  PAPER_CARD,
  PAPER_INK,
  PAPER_INSET,
  PAPER_LINE,
  PAPER_MUTED,
  PAPER_RED,
  paperAuthorizationCopy,
  paperBalanceDueNote,
  paperCompanyLines,
  paperEstimateMeta,
  paperFooterLeft,
  paperInvoiceBand,
  paperInvoiceBillTo,
  paperInvoiceFooterRight,
  paperInvoicePaymentCopy,
  paperInvoiceQuestionsCopy,
  paperInvoiceThanks,
  paperIssuedAt,
  paperKindLabel,
  paperManagerCard,
  paperManagerLines,
  paperManagerSignatureDetail,
  paperOptionChoiceCopy,
  paperPreparedForCard,
  paperPreparedForLines,
  paperQtyLabel,
  paperRescissionCopy,
  paperSignatureCaption,
  paperSiteTitle,
  type PaperInvoiceHomeowner,
  type PaperKind,
  type PaperMetaItem,
  type PaperPartyCard,
  type PaperPartyPerson,
} from "@/lib/document-paper";

type PdfTextOptions = { align?: "left" | "right" | "center"; charSpace?: number };

type Doc = {
  setFont: (face: string, style?: string) => void;
  setFontSize: (size: number) => void;
  setTextColor: (r: number, g?: number, b?: number) => void;
  setFillColor: (r: number, g?: number, b?: number) => void;
  text: (text: string | string[], x: number, y: number, options?: PdfTextOptions) => void;
  setCharSpace: (space: number) => void;
  circle: (x: number, y: number, r: number, style?: string) => void;
  splitTextToSize: (text: string, width: number) => string[];
  getTextWidth: (text: string) => number;
  line: (x1: number, y1: number, x2: number, y2: number) => void;
  rect: (x: number, y: number, w: number, h: number, style?: string) => void;
  roundedRect: (x: number, y: number, w: number, h: number, rx: number, ry: number, style?: string) => void;
  setDrawColor: (r: number, g?: number, b?: number) => void;
  setLineWidth: (width: number) => void;
  addPage: () => void;
  setPage: (page: number) => void;
  getNumberOfPages: () => number;
  addImage: (
    imageData: string,
    format: string,
    x: number,
    y: number,
    w: number,
    h: number,
  ) => void;
  output: (type: "blob") => Blob;
  internal: { pageSize: { getWidth: () => number; getHeight: () => number } };
};

type EnsureFn = (y: number, needed: number) => number;
type PdfInk = Awaited<ReturnType<typeof loadLogoForPdf>>;

const TERMS_BODY_SIZE = 8.5;
const TERMS_LINE = 11;

function pdfSafe(value: string) {
  return String(value ?? "")
    .replace(/\u2192/g, "->")
    .replace(/\u2022/g, "-")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/\u2026/g, "...")
    .replace(/\u00A0/g, " ")
    .replace(/[^\u0000-\u00FF]/g, "");
}

async function createDoc() {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "pt", format: "letter" });
  const rawText = doc.text.bind(doc);
  const rawWidth = doc.getTextWidth.bind(doc);
  const rawSplit = doc.splitTextToSize.bind(doc);
  doc.text = ((text: string | string[], x: number, y: number, options?: PdfTextOptions) => {
    if (Array.isArray(text)) return rawText(text.map((line) => pdfSafe(line)), x, y, options);
    return rawText(pdfSafe(text), x, y, options);
  }) as typeof doc.text;
  doc.getTextWidth = ((text: string) => rawWidth(pdfSafe(text))) as typeof doc.getTextWidth;
  doc.splitTextToSize = ((text: string, size: number) => rawSplit(pdfSafe(text), size)) as typeof doc.splitTextToSize;
  // Character spacing is page state in PDF. Pin the default to 0 so a tracked
  // label does not spread the text drawn after it.
  doc.setCharSpace(0);
  return doc as unknown as Doc;
}

function pageWidth(doc: Doc) {
  return doc.internal.pageSize.getWidth();
}

function pageHeight(doc: Doc) {
  return doc.internal.pageSize.getHeight();
}

function contentRight(doc: Doc) {
  return pageWidth(doc) - PAPER_INSET;
}

function contentBottom(doc: Doc) {
  return pageHeight(doc) - 56;
}

function ink(doc: Doc, color: { r: number; g: number; b: number }) {
  doc.setTextColor(color.r, color.g, color.b);
}

function draw(doc: Doc, color: { r: number; g: number; b: number }) {
  doc.setDrawColor(color.r, color.g, color.b);
}

function fill(doc: Doc, color: { r: number; g: number; b: number }) {
  doc.setFillColor(color.r, color.g, color.b);
}

function writeRedRule(doc: Doc) {
  fill(doc, PAPER_RED);
  doc.rect(0, 0, pageWidth(doc), 5, "F");
}

function wrapText(doc: Doc, text: string, width: number, fontSize = 10, style: "normal" | "bold" = "normal") {
  doc.setFont("helvetica", style);
  doc.setFontSize(fontSize);
  const paragraphs = String(text ?? "").replace(/\r\n/g, "\n").split("\n");
  const lines: string[] = [];
  for (const paragraph of paragraphs) {
    if (!paragraph.trim()) {
      lines.push("");
      continue;
    }
    const wrapped = doc.splitTextToSize(paragraph, width);
    const pieces = (Array.isArray(wrapped) ? wrapped : [wrapped]).flatMap((piece) =>
      String(piece).split("\n"),
    );
    lines.push(...pieces);
  }
  return lines;
}

function writeParagraph(
  doc: Doc,
  text: string,
  y: number,
  width: number,
  fontSize: number,
  ensure: EnsureFn,
) {
  const lines = wrapText(doc, text, width, fontSize);
  const lineHeight = fontSize <= 8 ? 9.5 : 13;
  const blankHeight = fontSize <= 8 ? 6 : 8;
  const color = { r: 40, g: 40, b: 40 };
  for (const line of lines) {
    y = ensure(y, line ? lineHeight + 2 : 12);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(fontSize);
    ink(doc, color);
    if (line) doc.text(line, PAPER_INSET, y);
    y += line ? lineHeight : blankHeight;
  }
  return y + (fontSize <= 8 ? 6 : 8);
}

type PdfWord = { text: string; bold: boolean; spaceAfter: boolean; newline: boolean };

function flattenRuns(runs: InlineRun[]): PdfWord[] {
  const words: PdfWord[] = [];
  for (const run of runs) {
    const pieces = run.text.split(/(\n+)/);
    for (const piece of pieces) {
      if (!piece) continue;
      if (/^\n+$/.test(piece)) {
        words.push({ text: "", bold: Boolean(run.bold), spaceAfter: false, newline: true });
        continue;
      }
      const tokens = piece.split(/(\s+)/);
      for (const token of tokens) {
        if (!token) continue;
        if (/^\s+$/.test(token)) {
          if (words.length) words[words.length - 1].spaceAfter = true;
          continue;
        }
        words.push({ text: token, bold: Boolean(run.bold), spaceAfter: false, newline: false });
      }
    }
  }
  return words;
}

function piecesThatFit(doc: Doc, text: string, maxWidth: number) {
  if (maxWidth <= 0 || doc.getTextWidth(text) <= maxWidth) return [text];
  const parts: string[] = [];
  let chunk = "";
  for (const char of text) {
    const next = chunk + char;
    if (chunk && doc.getTextWidth(next) > maxWidth) {
      parts.push(chunk);
      chunk = char;
    } else {
      chunk = next;
    }
  }
  if (chunk) parts.push(chunk);
  return parts.length ? parts : [text];
}

function writeFormattedRuns(
  doc: Doc,
  runs: InlineRun[],
  x: number,
  startY: number,
  maxWidth: number,
  lineHeight: number,
  fontSize: number,
  ensure: EnsureFn,
) {
  const words = flattenRuns(runs);
  if (!words.length) return startY + lineHeight;
  let y = startY;
  let cx = x;
  let spacePending = false;
  const paintFont = (bold: boolean) => {
    doc.setFont("helvetica", bold ? "bold" : "normal");
    doc.setFontSize(fontSize);
  };
  for (const word of words) {
    if (word.newline) {
      y = ensure(y + lineHeight, lineHeight);
      cx = x;
      spacePending = false;
      continue;
    }
    paintFont(word.bold);
    const parts = piecesThatFit(doc, word.text, maxWidth);
    for (let index = 0; index < parts.length; index++) {
      const part = parts[index] ?? "";
      const gap = index === 0 && spacePending ? doc.getTextWidth(" ") : 0;
      const width = doc.getTextWidth(part);
      if ((cx > x && cx + gap + width > x + maxWidth) || index > 0) {
        y = ensure(y + lineHeight, lineHeight);
        cx = x;
        spacePending = false;
        paintFont(word.bold);
      } else if (gap) {
        cx += gap;
      }
      doc.text(part, cx, y);
      cx += width;
    }
    spacePending = word.spaceAfter;
  }
  return y + lineHeight;
}

function writeFormattedText(
  doc: Doc,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  options?: {
    fontSize?: number;
    lineHeight?: number;
    firstParagraphBold?: boolean;
    color?: { r: number; g: number; b: number };
    /** Size and color for every block after the first, e.g. a muted note under an item title. */
    noteStyle?: { fontSize: number; lineHeight: number; color: { r: number; g: number; b: number } };
    ensure?: EnsureFn;
  },
) {
  const blocks = parseLineFormat(text);
  if (!blocks.length) return y;
  const baseFontSize = options?.fontSize ?? 9;
  const baseLineHeight = options?.lineHeight ?? (baseFontSize <= 9 ? 11 : 12);
  const baseEnsure = options?.ensure ?? ((next: number) => next);
  let fontSize = baseFontSize;
  let lineHeight = baseLineHeight;
  let color = options?.color;
  const ensure: EnsureFn = (next, needed) => {
    const yAfter = baseEnsure(next, needed);
    if (color) ink(doc, color);
    doc.setFontSize(fontSize);
    return yAfter;
  };
  let ordered = 0;
  doc.setFontSize(fontSize);
  for (let index = 0; index < blocks.length; index++) {
    const block = blocks[index] as FormatBlock;
    if (index === 1 && options?.noteStyle) {
      fontSize = options.noteStyle.fontSize;
      lineHeight = options.noteStyle.lineHeight;
      color = options.noteStyle.color;
      ink(doc, color);
      doc.setFontSize(fontSize);
      y += 1;
    }
    y = ensure(y, lineHeight + 2);
    if (block.type === "li") {
      if (block.ordered) ordered += 1;
      else ordered = 0;
      const marker = block.ordered ? `${ordered}.` : "-";
      const indent = block.ordered ? 16 : 12;
      doc.setFont("helvetica", "normal");
      doc.setFontSize(fontSize);
      doc.text(marker, x, y);
      y = writeFormattedRuns(doc, block.runs, x + indent, y, maxWidth - indent, lineHeight, fontSize, ensure);
      continue;
    }
    ordered = 0;
    const runs =
      options?.firstParagraphBold && index === 0
        ? block.runs.map((run) => ({ ...run, bold: true }))
        : block.runs;
    y = writeFormattedRuns(doc, runs, x, y, maxWidth, lineHeight, fontSize, ensure);
  }
  return y;
}

function writeCheckbox(doc: Doc, x: number, y: number) {
  draw(doc, PAPER_LINE);
  doc.setLineWidth(0.9);
  doc.rect(x, y - 8, 10, 10, "S");
}

function writeSignatureCertificate(
  doc: Doc,
  estimateNumber: string,
  events: EstimateSignatureEvent[],
  startY: number,
) {
  const trail = events.slice().sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  if (!trail.length) return startY;
  let y = startY;
  const right = contentRight(doc);
  const fallbackEnsure: EnsureFn = (next, needed) => {
    if (next + needed < contentBottom(doc)) return next;
    doc.addPage();
    return 54;
  };
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.setTextColor(90, 90, 90);
  doc.text("SIGNATURE RECORD", 54, y);
  y += 16;
  doc.setFont("times", "bold");
  doc.setFontSize(16);
  doc.setTextColor(28, 28, 28);
  doc.text(`Certificate of completion — ${estimateNumber}`, 54, y);
  y += 18;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(70, 70, 70);
  y = writeParagraph(
    doc,
    "This is the office audit trail for the electronic signatures on this proposal. Each homeowner received a unique link. The IP address, device, time, consent, and SHA-256 hash of the proposal at sign time are stored with the signature. Do not send this page to the homeowner.",
    y,
    504,
    9,
    fallbackEnsure,
  );
  y += 8;
  for (const event of trail) {
    y = fallbackEnsure(y, 88);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    doc.setTextColor(28, 28, 28);
    const who = [signatureEventLabel(event.kind), event.signerName, event.signerRole ? signerRoleLabel(event.signerRole) : ""]
      .filter(Boolean)
      .join(" · ");
    doc.text(who, 54, y);
    y += 13;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(70, 70, 70);
    const rows = [
      formatDateTimeUtc(event.createdAt),
      event.deliveryChannel === "paper" ? "Signed on paper" : "",
      event.capturedInOffice ? "Collected in the office" : "",
      event.ipAddress ? `IP ${event.ipAddress}` : "",
      event.timeZone ? `Time zone ${event.timeZone}` : "",
      event.deliveryChannel === "sms" && event.deliveryTo ? `Texted to ${event.deliveryTo}` : "",
      event.tokenSuffix ? `Link …${event.tokenSuffix}` : "",
      event.documentSha256 ? `SHA-256 ${event.documentSha256}` : "",
      event.userAgent ? event.userAgent : "",
      event.consentText ? event.consentText : "",
    ].filter(Boolean);
    for (const row of rows) {
      const wrapped = wrapText(doc, row, right - 54, 8);
      y = fallbackEnsure(y, wrapped.length * 11 + 2);
      doc.text(wrapped, 54, y);
      y += wrapped.length * 11;
    }
    y += 10;
  }
  return y;
}

type PaperHeader = {
  kind: PaperKind;
  number: string;
  title: string;
};

function writeSlimHeader(doc: Doc, header: PaperHeader) {
  writeRedRule(doc);
  const right = contentRight(doc);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  ink(doc, PAPER_RED);
  doc.text(`${paperKindLabel(header.kind)}  ${header.number}`, PAPER_INSET, 28);
  doc.setFont("helvetica", "normal");
  ink(doc, PAPER_MUTED);
  doc.text(header.title, right, 28, { align: "right" });
  draw(doc, PAPER_LINE);
  doc.setLineWidth(0.6);
  doc.line(PAPER_INSET, 36, right, 36);
  return 54;
}

function createPager(doc: Doc, header: PaperHeader) {
  const startContinue = () => writeSlimHeader(doc, header);
  const ensure: EnsureFn = (y, needed) => {
    if (y + needed < contentBottom(doc)) return y;
    doc.addPage();
    return startContinue();
  };
  return {
    ensure,
    addPage() {
      doc.addPage();
      return startContinue();
    },
  };
}

async function writeCoverHeader(
  doc: Doc,
  company: CompanySettings,
  kind: PaperKind,
  number: string,
  contact?: { phone?: string | null; email?: string | null } | null,
) {
  writeRedRule(doc);
  const right = contentRight(doc);
  const lines = paperCompanyLines({
    ...company,
    phone: contact?.phone?.trim() || company.phone,
    email: contact?.email?.trim() || company.email,
  });
  const logo = company.logoUrl?.trim() ? await loadLogoForPdf(company.logoUrl) : null;
  let textX = PAPER_INSET;
  let logoBottom = 20;
  if (logo) {
    const maxH = 32;
    const maxW = 56;
    const scale = Math.min(maxW / logo.width, maxH / logo.height);
    const w = logo.width * scale;
    const h = logo.height * scale;
    doc.addImage(logo.data, logo.format, PAPER_INSET, 16, w, h);
    textX = PAPER_INSET + w + 10;
    logoBottom = 16 + h;
  }
  const kindLabel = paperKindLabel(kind);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(14);
  const kindW = Math.max(doc.getTextWidth(kindLabel), 88);
  const textMax = Math.max(180, right - kindW - 16 - textX);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  ink(doc, PAPER_INK);
  doc.text(lines.name, textX, 26);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  ink(doc, PAPER_MUTED);
  let next = 38;
  const detail = [...lines.address, lines.contact, lines.license].filter(Boolean);
  for (const line of detail) {
    const wrapped = doc.splitTextToSize(line, textMax);
    doc.text(wrapped, textX, next);
    next += (Array.isArray(wrapped) ? wrapped.length : 1) * 10;
  }
  doc.setFont("helvetica", "bold");
  doc.setFontSize(14);
  ink(doc, PAPER_INK);
  doc.text(kindLabel, right, 28, { align: "right" });
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  ink(doc, PAPER_RED);
  doc.text(number, right, 42, { align: "right" });
  const ruleY = Math.max(next, logoBottom) + 6;
  draw(doc, PAPER_LINE);
  doc.setLineWidth(0.8);
  doc.line(PAPER_INSET, ruleY, right, ruleY);
  // 14pt Helvetica caps are about 10pt. Keep the street baseline under the rule.
  return ruleY + 16;
}

function writeSiteBlock(
  doc: Doc,
  site: ReturnType<typeof paperSiteTitle>,
  y: number,
) {
  doc.setFont("helvetica", "bold");
  doc.setFontSize(14);
  ink(doc, PAPER_INK);
  const title = doc.splitTextToSize(site.title, contentRight(doc) - PAPER_INSET);
  doc.text(title, PAPER_INSET, y);
  y += (Array.isArray(title) ? title.length : 1) * 16;
  if (site.locality) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    ink(doc, PAPER_MUTED);
    doc.text(site.locality, PAPER_INSET, y);
    y += 12;
  }
  return y + 8;
}

function writeMetaRow(doc: Doc, items: PaperMetaItem[], y: number) {
  const width = contentRight(doc) - PAPER_INSET;
  const col = width / Math.max(items.length, 1);
  items.forEach((item, index) => {
    const x = PAPER_INSET + index * col;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(6.5);
    ink(doc, PAPER_MUTED);
    doc.text(item.label.toUpperCase(), x, y);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9);
    ink(doc, PAPER_INK);
    doc.text(item.value, x, y + 12);
  });
  return y + 22;
}

function wrappedLines(doc: Doc, text: string, width: number) {
  const wrapped = doc.splitTextToSize(text, width);
  return (Array.isArray(wrapped) ? wrapped : [wrapped]).flatMap((piece) => String(piece).split("\n"));
}

function paintPartyPerson(
  doc: Doc,
  person: PaperPartyPerson,
  x: number,
  y: number,
  width: number,
  paint: boolean,
) {
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  const nameLines = wrappedLines(doc, person.name || "—", width);
  if (paint) {
    ink(doc, PAPER_INK);
    doc.text(nameLines, x, y);
  }
  y += nameLines.length * 12;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  for (const line of person.detail) {
    const parts = wrappedLines(doc, line, width);
    if (paint) {
      ink(doc, PAPER_INK);
      doc.text(parts, x, y);
    }
    y += parts.length * 11;
  }
  doc.setFont("helvetica", "bold");
  doc.setFontSize(6.5);
  const labelW = Math.max(doc.getTextWidth("PHONE"), doc.getTextWidth("EMAIL")) + 10;
  for (const row of person.rows) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    const valueLines = wrappedLines(doc, row.value, Math.max(36, width - labelW));
    if (paint) {
      doc.setFont("helvetica", "bold");
      doc.setFontSize(6.5);
      ink(doc, PAPER_MUTED);
      doc.text(row.label.toUpperCase(), x, y);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(8);
      ink(doc, PAPER_INK);
      doc.text(valueLines, x + labelW, y);
    }
    y += Math.max(valueLines.length, 1) * 11;
  }
  return y;
}

function layoutPartyCard(doc: Doc, card: PaperPartyCard, x: number, top: number, innerW: number, paint: boolean) {
  if (paint) {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(6.5);
    ink(doc, PAPER_MUTED);
    doc.text(card.label.toUpperCase(), x, top + 16);
  }
  let y = top + 28;
  card.people.forEach((person, index) => {
    y = paintPartyPerson(doc, person, x, y, innerW, paint);
    if (index < card.people.length - 1) {
      y += 6;
      if (paint) {
        draw(doc, { r: 220, g: 220, b: 220 });
        doc.setLineWidth(0.4);
        doc.line(x, y, x + innerW, y);
      }
      y += 12;
    }
  });
  return y + 10;
}

function writePartyCards(doc: Doc, left: PaperPartyCard, right: PaperPartyCard | null, y: number) {
  const rightEdge = contentRight(doc);
  const gap = 12;
  const colW = right ? (rightEdge - PAPER_INSET - gap) / 2 : rightEdge - PAPER_INSET;
  const innerW = colW - 20;
  const cards = right ? [left, right] : [left];
  const height = Math.max(...cards.map((card) => layoutPartyCard(doc, card, 0, 0, innerW, false)), 72);
  cards.forEach((card, index) => {
    const x = PAPER_INSET + index * (colW + gap);
    doc.setLineWidth(0.75);
    draw(doc, { r: 214, g: 214, b: 214 });
    doc.roundedRect(x, y, colW, height, 4, 4, "S");
    draw(doc, PAPER_RED);
    doc.setLineWidth(2.25);
    doc.line(x + 10, y + 1, x + colW - 10, y + 1);
    layoutPartyCard(doc, card, x + 10, y, innerW, true);
  });
  doc.setLineWidth(0.6);
  return y + height + 16;
}

type TableCols = {
  descX: number;
  descW: number;
  qtyX: number;
  unitX: number;
  rateX: number;
  amountX: number;
  hidePrices: boolean;
};

function tableCols(doc: Doc, hidePrices: boolean): TableCols {
  const right = contentRight(doc);
  if (hidePrices) {
    return {
      descX: PAPER_INSET,
      descW: right - PAPER_INSET - 92,
      qtyX: right - 48,
      unitX: right,
      rateX: right,
      amountX: right,
      hidePrices: true,
    };
  }
  return {
    descX: PAPER_INSET,
    descW: right - PAPER_INSET - 236,
    qtyX: right - 210,
    unitX: right - 164,
    rateX: right - 86,
    amountX: right - 6,
    hidePrices: false,
  };
}

function writeTableHeader(doc: Doc, cols: TableCols, y: number) {
  const right = contentRight(doc);
  fill(doc, PAPER_CARD);
  doc.rect(PAPER_INSET, y - 11, right - PAPER_INSET, 18, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7);
  ink(doc, PAPER_MUTED);
  doc.text("DESCRIPTION", cols.descX + 6, y);
  doc.text("QTY", cols.qtyX, y, { align: "right" });
  doc.text("UNIT", cols.unitX, y, { align: "right" });
  if (!cols.hidePrices) {
    doc.text("RATE", cols.rateX, y, { align: "right" });
    doc.text("AMOUNT", cols.amountX, y, { align: "right" });
  }
  return y + 16;
}

function writeMoneyCols(
  doc: Doc,
  cols: TableCols,
  y: number,
  qty: string,
  unit: string,
  rate: string,
  amount: string,
) {
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  ink(doc, PAPER_INK);
  doc.text(qty, cols.qtyX, y, { align: "right" });
  doc.text(customerUnitLabel(unit), cols.unitX, y, { align: "right" });
  if (!cols.hidePrices) {
    doc.text(rate, cols.rateX, y, { align: "right" });
    doc.setFont("helvetica", "bold");
    doc.text(amount, cols.amountX, y, { align: "right" });
  }
}

function writeTotalsStack(
  doc: Doc,
  rows: Array<[string, string]>,
  pill: { label: string; amount: string },
  y: number,
  ensure: EnsureFn,
) {
  const right = contentRight(doc);
  const boxLeft = right - 200;
  y = ensure(y, rows.length * 13 + 36);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  ink(doc, PAPER_MUTED);
  for (const [label, value] of rows) {
    doc.text(label, boxLeft, y);
    doc.text(value, right, y, { align: "right" });
    y += 13;
  }
  y += 4;
  fill(doc, PAPER_INK);
  doc.roundedRect(boxLeft, y - 14, 200, 24, 3, 3, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.setTextColor(255, 255, 255);
  doc.text(pill.label, boxLeft + 10, y + 2);
  doc.text(pill.amount, right - 10, y + 2, { align: "right" });
  return y + 18;
}

function writeSignCta(doc: Doc, y: number, page: number) {
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  ink(doc, PAPER_RED);
  doc.text(`Sign on page ${page} ->`, contentRight(doc), y, { align: "right" });
}

function repeatingTableEnsure(doc: Doc, ensure: EnsureFn, cols: TableCols): EnsureFn {
  return (y, needed) => {
    const before = doc.getNumberOfPages();
    const next = ensure(y, needed);
    if (doc.getNumberOfPages() === before) return next;
    return writeTableHeader(doc, cols, next);
  };
}

function stampFooters(doc: Doc, company: CompanySettings) {
  const left = paperFooterLeft(company);
  const pages = doc.getNumberOfPages();
  const y = pageHeight(doc) - 28;
  const right = contentRight(doc);
  for (let page = 1; page <= pages; page++) {
    doc.setPage(page);
    draw(doc, { r: 220, g: 220, b: 220 });
    doc.setLineWidth(0.5);
    doc.line(PAPER_INSET, y - 10, right, y - 10);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    ink(doc, PAPER_MUTED);
    doc.text(left, PAPER_INSET, y);
    doc.text(`Page ${page} of ${pages}`, right, y, { align: "right" });
  }
}

type TermPiece = { kind: "heading" | "line" | "gap"; text: string };

function termPieces(doc: Doc, terms: string, colW: number): TermPiece[] {
  const sections = parseTermsSections(terms);
  const source = sections.length
    ? sections
    : [{ heading: "", body: terms, key: "all", payment: false, marked: false }];
  const pieces: TermPiece[] = [];
  for (const section of source) {
    let body = section.body;
    if (section.heading.trim()) {
      const split = clauseTitleAndBody(section.heading);
      for (const headLine of wrapText(doc, split.title, colW, 8.5, "bold")) {
        if (headLine) pieces.push({ kind: "heading", text: headLine });
      }
      if (split.body) body = body.trim() ? `${split.body}\n${body}` : split.body;
    }
    for (const line of wrapText(doc, body, colW, TERMS_BODY_SIZE)) {
      pieces.push(line ? { kind: "line", text: line } : { kind: "gap", text: "" });
    }
    pieces.push({ kind: "gap", text: "" });
  }
  while (pieces.length && pieces[pieces.length - 1]?.kind === "gap") pieces.pop();
  return pieces;
}

function pieceHeight(piece: TermPiece) {
  if (piece.kind === "heading") return 13;
  if (piece.kind === "gap") return 6;
  return TERMS_LINE;
}

function writeTermPiece(doc: Doc, piece: TermPiece, x: number, y: number) {
  if (piece.kind === "heading") {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.5);
    ink(doc, PAPER_INK);
    doc.text(piece.text, x, y);
    return;
  }
  if (piece.kind === "line") {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(TERMS_BODY_SIZE);
    ink(doc, { r: 45, g: 45, b: 45 });
    doc.text(piece.text, x, y);
  }
}

function writeTermsSections(
  doc: Doc,
  terms: string,
  startY: number,
  pager: ReturnType<typeof createPager>,
) {
  const gap = 20;
  const colW = (contentRight(doc) - PAPER_INSET - gap) / 2;
  const leftX = PAPER_INSET;
  const rightX = PAPER_INSET + colW + gap;
  const pieces = termPieces(doc, terms, colW);
  let col = 0;
  let y = startY;
  let colTop = startY;
  let leftBottom = startY;
  let rightBottom = startY;

  const xOf = () => (col === 0 ? leftX : rightX);
  const nextColumn = () => {
    if (col === 0) {
      leftBottom = y;
      col = 1;
      y = colTop;
      return;
    }
    rightBottom = y;
    colTop = pager.addPage();
    col = 0;
    y = colTop;
    leftBottom = colTop;
    rightBottom = colTop;
  };

  for (let i = 0; i < pieces.length; i++) {
    const piece = pieces[i] as TermPiece;
    const next = pieces[i + 1];
    const needed =
      piece.kind === "heading" && next ? pieceHeight(piece) + pieceHeight(next) : pieceHeight(piece);
    if (y + needed > contentBottom(doc)) nextColumn();
    writeTermPiece(doc, piece, xOf(), y);
    y += pieceHeight(piece);
  }
  if (col === 0) leftBottom = y;
  else rightBottom = y;
  return Math.max(leftBottom, rightBottom);
}

function signatureInkHeight(inkImage: PdfInk, colWidth: number) {
  if (!inkImage) return 48;
  return Math.min(44, (inkImage.height / Math.max(inkImage.width, 1)) * Math.min(200, colWidth));
}

function drawSignatureBlock(
  doc: Doc,
  input: {
    image: PdfInk;
    x: number;
    y: number;
    width: number;
    caption: string;
    name: string;
    detail?: string;
    signedAt?: string | null;
    paper?: boolean;
    paperFileName?: string | null;
  },
) {
  const dateW = 108;
  const gap = 18;
  const sigW = input.width - dateW - gap;
  let y = input.y;
  if (input.image) {
    const h = signatureInkHeight(input.image, sigW);
    doc.addImage(input.image.data, input.image.format, input.x, y, Math.min(180, sigW), h);
    y += h + 4;
  } else if (input.paper) {
    doc.setFont("times", "italic");
    doc.setFontSize(14);
    ink(doc, PAPER_INK);
    doc.text("Signed on paper", input.x, y + 16);
    if (input.paperFileName) {
      doc.setFont("helvetica", "normal");
      doc.setFontSize(8);
      ink(doc, PAPER_MUTED);
      const [first] = wrapText(doc, input.paperFileName, sigW, 8);
      if (first) doc.text(first, input.x, y + 30);
    }
    y += 44;
  } else {
    y += 26;
  }
  draw(doc, { r: 190, g: 190, b: 190 });
  doc.setLineWidth(0.6);
  doc.line(input.x, y, input.x + sigW, y);
  doc.line(input.x + sigW + gap, y, input.x + input.width, y);
  y += 11;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  ink(doc, PAPER_MUTED);
  const caption = input.signedAt ? `${input.caption} · ${formatDate(input.signedAt)}` : input.caption;
  doc.text(caption, input.x, y);
  doc.text("Date", input.x + sigW + gap, y);
  y += 13;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  ink(doc, PAPER_INK);
  const nameLines = wrappedLines(doc, input.name || "—", sigW);
  doc.text(nameLines, input.x, y);
  y += nameLines.length * 12;
  if (input.detail?.trim()) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    ink(doc, PAPER_MUTED);
    const detailLines = wrappedLines(doc, input.detail, input.width);
    doc.text(detailLines, input.x, y);
    y += detailLines.length * 10;
  }
  return y + 14;
}

async function writePaperAuthorization(
  doc: Doc,
  estimate: Parameters<typeof estimateSignatureLines>[0],
  names: {
    contractor?: string | null;
    primary: string;
    second?: string | null;
  },
  manager: ProjectManagerContact | null | undefined,
  companyName: string,
  totalLabel: string,
  y: number,
  ensure: EnsureFn,
) {
  const right = contentRight(doc);
  y = ensure(y, 220);
  const page = doc.getNumberOfPages();
  doc.setFont("helvetica", "bold");
  doc.setFontSize(13);
  ink(doc, PAPER_INK);
  doc.text("AUTHORIZATION", PAPER_INSET, y);
  y += 18;
  const barH = 32;
  fill(doc, PAPER_CARD);
  doc.roundedRect(PAPER_INSET, y, right - PAPER_INSET, barH, 4, 4, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  ink(doc, PAPER_MUTED);
  doc.text("CONTRACT TOTAL", PAPER_INSET + 12, y + 20);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(13);
  ink(doc, PAPER_INK);
  doc.text(totalLabel, right - 12, y + 21, { align: "right" });
  y += barH + 16;
  y = writeParagraph(doc, paperAuthorizationCopy(companyName), y, right - PAPER_INSET, 9, ensure);
  y = writeParagraph(doc, paperRescissionCopy(), y, right - PAPER_INSET, 8, ensure);
  const secondName = names.second?.trim() || estimate.secondSignatureName.trim() || null;
  const lines = estimateSignatureLines(estimate, {
    contractor: names.contractor,
    primary: names.primary,
    second: secondName,
  });
  const homeowners = lines.filter((line) => line.party === "homeowner");
  const contractor = lines.find((line) => line.party === "contractor");
  const width = right - PAPER_INSET;
  for (const line of homeowners) {
    const image = isSignaturePng(line.image) ? await loadLogoForPdf(line.image) : null;
    y = ensure(y, 78);
    y = drawSignatureBlock(doc, {
      image,
      x: PAPER_INSET,
      y,
      width,
      caption: "Homeowner signature",
      name: line.name,
      signedAt: line.signedAt,
      paper: line.paper,
      paperFileName: line.paperFileName,
    });
  }
  const pmName = manager?.name.trim() || contractor?.name || names.contractor || companyName;
  const pmImage =
    contractor && isSignaturePng(contractor.image) ? await loadLogoForPdf(contractor.image) : null;
  y = ensure(y, 92);
  y = drawSignatureBlock(doc, {
    image: pmImage,
    x: PAPER_INSET,
    y,
    width,
    caption: paperSignatureCaption(manager?.title || (contractor?.caption === "Prepared by" ? "" : contractor?.caption)),
    name: pmName,
    detail: paperManagerSignatureDetail(manager, companyName),
    signedAt: contractor?.signedAt,
    paper: contractor?.paper,
    paperFileName: contractor?.paperFileName,
  });
  return { y: y + 8, page };
}

type Rgb = { r: number; g: number; b: number };
const GBB_BLACK: Rgb = { r: 17, g: 17, b: 17 };
const GBB_WASH: Rgb = { r: 255, g: 241, b: 242 };
const GBB_HAIR: Rgb = { r: 226, g: 226, b: 226 };
const GBB_SOFT: Rgb = { r: 243, g: 243, b: 243 };
const GBB_ON_BLACK: Rgb = { r: 188, g: 188, b: 188 };
const GBB_WHITE: Rgb = { r: 255, g: 255, b: 255 };

type GbbPageRefs = {
  selection: number;
  termsStart: number | null;
  termsEnd: number | null;
  sign: number;
};

type EstimatePdfSource = {
  estimate: Estimate;
  lines: EstimateLine[];
  company: CompanySettings;
  customer: string;
  customerPhone?: string | null;
  customerEmail?: string | null;
  secondCustomerPhone?: string | null;
  secondCustomerEmail?: string | null;
  projectManager?: ProjectManagerContact | null;
  primaryCustomer?: string;
  secondCustomer?: string | null;
  contractorName?: string;
  jobCode?: string | null;
  files?: Array<{ name: string }>;
};

function writeTracked(
  doc: Doc,
  text: string,
  x: number,
  y: number,
  size: number,
  color: Rgb,
  space = 0.35,
) {
  doc.setFont("helvetica", "bold");
  doc.setFontSize(size);
  ink(doc, color);
  doc.setCharSpace(space);
  doc.text(text.toUpperCase(), x, y);
  doc.setCharSpace(0);
}

function drawCheckBox(doc: Doc, x: number, y: number, size: number, checked: boolean, onDark: boolean) {
  doc.setLineWidth(1);
  draw(doc, onDark ? { r: 210, g: 210, b: 210 } : { r: 130, g: 130, b: 130 });
  if (checked) {
    fill(doc, onDark ? GBB_WHITE : PAPER_INK);
    doc.roundedRect(x, y, size, size, 1.4, 1.4, "FD");
    doc.setLineWidth(1.3);
    draw(doc, onDark ? PAPER_INK : GBB_WHITE);
    doc.line(x + 2, y + size * 0.52, x + size * 0.4, y + size - 2);
    doc.line(x + size * 0.4, y + size - 2, x + size - 1.7, y + 2.2);
  } else {
    doc.roundedRect(x, y, size, size, 1.4, 1.4, "S");
  }
}

function reservedLines(doc: Doc, texts: string[], width: number, fontSize: number) {
  let count = 1;
  for (const text of texts) {
    count = Math.max(count, wrapText(doc, text, width, fontSize).filter(Boolean).length);
  }
  return count;
}

function writeGbbContinueHeader(doc: Doc, number: string, title: string) {
  writeRedRule(doc);
  const right = contentRight(doc);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  ink(doc, PAPER_RED);
  doc.text(`ESTIMATE  ${number}`, PAPER_INSET, 28);
  doc.setFont("helvetica", "normal");
  ink(doc, PAPER_MUTED);
  const titleLine = wrappedLines(doc, title, right - PAPER_INSET - 150)[0] ?? "";
  doc.text(titleLine, right, 28, { align: "right" });
  draw(doc, GBB_HAIR);
  doc.setLineWidth(0.6);
  doc.line(PAPER_INSET, 38, right, 38);
  return 54;
}

async function drawGbbCoverHeader(doc: Doc, company: CompanySettings, number: string) {
  writeRedRule(doc);
  const right = contentRight(doc);
  const lines = paperCompanyLines(company);
  const logo = company.logoUrl?.trim() ? await loadLogoForPdf(company.logoUrl) : null;
  let textX = PAPER_INSET;
  let bottom = 22;
  if (logo) {
    const scale = Math.min(64 / logo.width, 36 / logo.height);
    const w = logo.width * scale;
    const h = logo.height * scale;
    doc.addImage(logo.data, logo.format, PAPER_INSET, 16, w, h);
    textX = PAPER_INSET + w + 10;
    bottom = 16 + h;
  }
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  ink(doc, PAPER_INK);
  const nameWidth = Math.max(160, right - textX - 130);
  const nameLines = wrappedLines(doc, lines.name, nameWidth);
  doc.text(nameLines, textX, 26);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  ink(doc, PAPER_MUTED);
  const phone = formatPhone(company.phone);
  const contact = [phone && phone !== "—" ? phone : "", company.website?.trim() || company.email?.trim() || ""]
    .filter(Boolean)
    .join(" · ");
  let next = 26 + nameLines.length * 12;
  for (const line of [lines.address.join(" · "), contact, lines.license].filter(Boolean)) {
    const wrapped = wrappedLines(doc, line, nameWidth);
    doc.text(wrapped, textX, next);
    next += wrapped.length * 10;
  }
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  ink(doc, PAPER_RED);
  doc.text("ESTIMATE", right, 26, { align: "right" });
  doc.setFontSize(16);
  ink(doc, PAPER_INK);
  doc.text(number, right, 44, { align: "right" });
  const ruleY = Math.max(next, bottom, 52) + 8;
  draw(doc, GBB_HAIR);
  doc.setLineWidth(0.7);
  doc.line(PAPER_INSET, ruleY, right, ruleY);
  return ruleY + 18;
}

function gbbPeopleHeight(doc: Doc, people: PaperPartyCard["people"], innerW: number) {
  let height = 26;
  for (const person of people) {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10.5);
    height += wrappedLines(doc, person.name || "—", innerW).length * 13;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    for (const row of person.rows) height += wrappedLines(doc, row.value, innerW).length * 11;
    height += 6;
  }
  return Math.max(68, height + 8);
}

function drawGbbPartyCard(
  doc: Doc,
  label: string,
  people: PaperPartyCard["people"],
  x: number,
  y: number,
  width: number,
  height: number,
) {
  fill(doc, PAPER_CARD);
  doc.roundedRect(x, y, width, height, 8, 8, "F");
  writeTracked(doc, label, x + 12, y + 16, 7, PAPER_MUTED, 0.7);
  let cursor = y + 32;
  const innerW = width - 24;
  for (const person of people) {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10.5);
    ink(doc, PAPER_INK);
    const names = wrappedLines(doc, person.name || "—", innerW);
    doc.text(names, x + 12, cursor);
    cursor += names.length * 13;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    for (const row of person.rows) {
      const bits = wrappedLines(doc, row.value, innerW);
      doc.text(bits, x + 12, cursor);
      cursor += bits.length * 11;
    }
    cursor += 6;
  }
}

function gbbCardHeight(doc: Doc, option: GbbPdfOption, width: number) {
  const inner = width - 20;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  const productLines = Math.min(3, Math.max(1, wrappedLines(doc, option.product, inner).length));
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.5);
  const noteLines = Math.min(2, Math.max(1, wrappedLines(doc, option.priceNote, inner).length));
  let specs = 0;
  if (option.specs.length) {
    specs += 8;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    for (const spec of option.specs) {
      specs += 10 + Math.min(2, Math.max(1, wrappedLines(doc, spec.value, inner).length)) * 10 + 3;
    }
  }
  return 16 + 13 + productLines * 12 + 16 + noteLines * 9 + specs + 22 + 18;
}

function drawGbbOptionCard(
  doc: Doc,
  option: GbbPdfOption,
  x: number,
  y: number,
  width: number,
  height: number,
  checked: boolean,
) {
  const premium = option.tone === "premium";
  const value = option.tone === "value";
  const fg = premium ? GBB_WHITE : PAPER_INK;
  const muted = premium ? GBB_ON_BLACK : PAPER_MUTED;
  if (premium) {
    fill(doc, GBB_BLACK);
    doc.roundedRect(x, y, width, height, 8, 8, "F");
  } else {
    fill(doc, GBB_WHITE);
    draw(doc, value ? PAPER_RED : GBB_HAIR);
    doc.setLineWidth(value ? 1.6 : 0.9);
    doc.roundedRect(x, y, width, height, 8, 8, "FD");
  }
  const inner = width - 20;
  let cursor = y + 18;
  writeTracked(doc, option.grade, x + 10, cursor, 7.5, muted, 0.7);
  cursor += 13;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  ink(doc, fg);
  const productLines = wrappedLines(doc, option.product, inner).slice(0, 3);
  doc.text(productLines, x + 10, cursor);
  cursor += productLines.length * 12 + 2;
  doc.setFontSize(13);
  doc.text(formatMoney(option.total), x + 10, cursor);
  cursor += 14;
  doc.setFont("helvetica", option.priceNoteEmphasis ? "bold" : "normal");
  doc.setFontSize(7.5);
  ink(doc, option.priceNoteEmphasis && !premium ? PAPER_RED : muted);
  const noteLines = wrappedLines(doc, option.priceNote, inner).slice(0, 2);
  doc.text(noteLines, x + 10, cursor);
  cursor += noteLines.length * 9 + 4;
  if (option.specs.length) {
    draw(doc, premium ? { r: 55, g: 55, b: 55 } : GBB_HAIR);
    doc.setLineWidth(0.6);
    doc.line(x + 10, cursor, x + width - 10, cursor);
    cursor += 12;
    for (const spec of option.specs) {
      doc.setFont("helvetica", "normal");
      doc.setFontSize(7);
      ink(doc, muted);
      doc.text(spec.label, x + 10, cursor);
      cursor += 9;
      doc.setFont("helvetica", "bold");
      doc.setFontSize(8);
      ink(doc, fg);
      const valueLines = wrappedLines(doc, spec.value, inner).slice(0, 2);
      doc.text(valueLines, x + 10, cursor);
      cursor += valueLines.length * 10 + 3;
    }
  }
  const buttonH = 22;
  const buttonY = y + height - buttonH - 10;
  const buttonX = x + 10;
  const buttonW = width - 20;
  fill(doc, premium ? { r: 42, g: 42, b: 42 } : value ? GBB_WASH : GBB_SOFT);
  doc.roundedRect(buttonX, buttonY, buttonW, buttonH, 5, 5, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  const labelW = doc.getTextWidth(option.selectLabel);
  const pairX = buttonX + Math.max(8, (buttonW - (labelW + 16)) / 2);
  drawCheckBox(doc, pairX, buttonY + 6, 10, checked, premium);
  ink(doc, fg);
  doc.text(option.selectLabel, pairX + 14, buttonY + 15);
  if (option.badge) {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(6.5);
    doc.setCharSpace(0.4);
    const badge = "BEST VALUE";
    const badgeW = doc.getTextWidth(badge) + 12;
    doc.setCharSpace(0);
    const badgeX = x + (width - badgeW) / 2;
    const badgeY = y - 7;
    fill(doc, PAPER_RED);
    doc.roundedRect(badgeX, badgeY, badgeW, 14, 2, 2, "F");
    doc.setTextColor(255, 255, 255);
    doc.setCharSpace(0.4);
    doc.text(badge, badgeX + 6, badgeY + 10);
    doc.setCharSpace(0);
  }
}

function drawGbbCards(doc: Doc, options: GbbPdfOption[], y: number, selectedKey: string) {
  const n = options.length;
  const gap = 8;
  const available = contentRight(doc) - PAPER_INSET;
  let cardW = (available - gap * (n - 1)) / Math.max(n, 1);
  if (n === 1) cardW = Math.min(230, available);
  if (n === 2) cardW = Math.min(250, (available - gap) / 2);
  const height = Math.max(...options.map((option) => gbbCardHeight(doc, option, cardW)));
  const top = y + 8;
  options.forEach((option, index) => {
    drawGbbOptionCard(doc, option, PAPER_INSET + index * (cardW + gap), top, cardW, height, option.key === selectedKey);
  });
  return top + height + 14;
}

function drawGbbIncluded(doc: Doc, items: string[], y: number) {
  if (!items.length) return y;
  writeTracked(doc, "Included in every option", PAPER_INSET, y, 7.5, PAPER_MUTED, 0.35);
  y += 16;
  const columns = 3;
  const gap = 10;
  const colW = (contentRight(doc) - PAPER_INSET - gap * (columns - 1)) / columns;
  items.forEach((item, index) => {
    const col = index % columns;
    const row = Math.floor(index / columns);
    const x = PAPER_INSET + col * (colW + gap);
    const baseline = y + row * 14;
    fill(doc, PAPER_RED);
    doc.circle(x + 2.2, baseline - 2, 1.7, "F");
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    ink(doc, PAPER_INK);
    doc.text(wrappedLines(doc, item, colW - 14)[0] ?? item, x + 9, baseline);
  });
  return y + Math.ceil(items.length / columns) * 14 + 2;
}

type GbbDetailCols = {
  left: number;
  right: number;
  width: number;
  descX: number;
  descW: number;
  qtyX: number;
  unitX: number;
  rateX: number;
  amountX: number;
  hidePrices: boolean;
};

function gbbDetailCols(doc: Doc, hidePrices: boolean): GbbDetailCols {
  const left = PAPER_INSET;
  const right = contentRight(doc);
  const width = right - left;
  if (hidePrices) {
    return { left, right, width, descX: left + 8, descW: width - 120, qtyX: right - 64, unitX: right - 10, rateX: right, amountX: right, hidePrices };
  }
  return {
    left,
    right,
    width,
    descX: left + 8,
    descW: width - 248,
    qtyX: right - 188,
    unitX: right - 142,
    rateX: right - 72,
    amountX: right - 8,
    hidePrices,
  };
}

function paintGbbDetailChunk(
  doc: Doc,
  cols: GbbDetailCols,
  grade: string,
  rows: Array<{ title: string; qty: string; unit: string; rate: string; amount: string; height: number }>,
  showTotal: boolean,
  totalText: string,
  y: number,
) {
  const headerH = 20;
  const totalH = showTotal ? 22 : 0;
  const chunkH = headerH + rows.reduce((sum, row) => sum + row.height, 0) + totalH;
  fill(doc, GBB_WHITE);
  draw(doc, GBB_HAIR);
  doc.setLineWidth(0.8);
  doc.roundedRect(cols.left, y, cols.width, Math.max(chunkH, headerH), 6, 6, "FD");
  fill(doc, PAPER_CARD);
  doc.rect(cols.left + 1, y + 5, cols.width - 2, 14, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7);
  ink(doc, PAPER_MUTED);
  doc.text("DESCRIPTION", cols.descX, y + 14);
  doc.text("QTY", cols.qtyX, y + 14, { align: "right" });
  doc.text("UNIT", cols.unitX, y + 14, { align: "right" });
  if (!cols.hidePrices) {
    doc.text("RATE", cols.rateX, y + 14, { align: "right" });
    doc.text("AMOUNT", cols.amountX, y + 14, { align: "right" });
  }
  let cursor = y + headerH;
  rows.forEach((row, index) => {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    ink(doc, PAPER_INK);
    const lines = wrappedLines(doc, row.title, cols.descW);
    doc.text(lines, cols.descX, cursor + 12);
    doc.text(row.qty, cols.qtyX, cursor + 12, { align: "right" });
    doc.text(row.unit, cols.unitX, cursor + 12, { align: "right" });
    if (!cols.hidePrices) {
      doc.text(row.rate, cols.rateX, cursor + 12, { align: "right" });
      doc.setFont("helvetica", "bold");
      doc.text(row.amount, cols.amountX, cursor + 12, { align: "right" });
    }
    cursor += row.height;
    if (index < rows.length - 1 || showTotal) {
      draw(doc, { r: 236, g: 236, b: 236 });
      doc.setLineWidth(0.4);
      doc.line(cols.left + 8, cursor, cols.right - 8, cursor);
    }
  });
  if (showTotal) {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9);
    ink(doc, PAPER_INK);
    doc.text(`${grade} total`, cols.descX, cursor + 15);
    doc.text(totalText, cols.amountX, cursor + 15, { align: "right" });
  }
  return y + chunkH;
}

function drawGbbDetailBanner(doc: Doc, option: GbbPdfOption, hidePrices: boolean, y: number) {
  const right = contentRight(doc);
  const grade = option.grade.toUpperCase();
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  ink(doc, PAPER_RED);
  doc.setCharSpace(0.45);
  doc.text(grade, PAPER_INSET, y);
  const gradeW = doc.getTextWidth(grade);
  doc.setCharSpace(0);
  const price = formatMoney(option.total);
  doc.setFontSize(12);
  ink(doc, PAPER_INK);
  const priceW = hidePrices ? 0 : doc.getTextWidth(price);
  if (!hidePrices) doc.text(price, right, y, { align: "right" });
  const titleX = PAPER_INSET + gradeW + 8;
  const titleW = Math.max(80, right - titleX - priceW - 10);
  const titleLines = wrappedLines(doc, option.detailTitle, titleW);
  doc.text(titleLines, titleX, y);
  return y + Math.max(16, titleLines.length * 14) + 6;
}

function drawGbbSelection(
  doc: Doc,
  model: GbbPdfModel,
  y: number,
  selectedKey: string,
  cue: string,
  ensure: EnsureFn,
) {
  const width = contentRight(doc) - PAPER_INSET;
  const rowH = 36;
  const headerH = 34;
  const boxH = headerH + 10 + model.options.length * (rowH + 4) + 8;
  y = ensure(y, boxH + 22);
  const page = doc.getNumberOfPages();
  fill(doc, GBB_BLACK);
  doc.roundedRect(PAPER_INSET, y, width, boxH, 8, 8, "F");
  fill(doc, GBB_WHITE);
  doc.roundedRect(PAPER_INSET + 1.2, y + headerH, width - 2.4, boxH - headerH - 1.2, 6, 6, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(13);
  doc.setTextColor(255, 255, 255);
  doc.text("Select your option", PAPER_INSET + 14, y + 22);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(190, 190, 190);
  doc.text("Check one - it becomes your contract total", contentRight(doc) - 14, y + 21, { align: "right" });
  let cursor = y + headerH + 8;
  for (const option of model.options) {
    const rowX = PAPER_INSET + 10;
    const rowW = width - 20;
    if (option.tone === "value") {
      fill(doc, GBB_WASH);
      doc.roundedRect(rowX, cursor, rowW, rowH, 6, 6, "F");
    }
    drawCheckBox(doc, rowX + 8, cursor + 11, 12, option.key === selectedKey, false);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    ink(doc, PAPER_INK);
    doc.text(option.grade, rowX + 28, cursor + 16);
    let textX = rowX + 28 + doc.getTextWidth(option.grade) + 8;
    if (option.badge) {
      doc.setFont("helvetica", "bold");
      doc.setFontSize(6);
      doc.setCharSpace(0.3);
      const badge = "BEST VALUE";
      const badgeW = doc.getTextWidth(badge) + 8;
      doc.setCharSpace(0);
      fill(doc, PAPER_RED);
      doc.roundedRect(textX, cursor + 7, badgeW, 11, 2, 2, "F");
      doc.setTextColor(255, 255, 255);
      doc.setCharSpace(0.3);
      doc.text(badge, textX + 4, cursor + 15);
      doc.setCharSpace(0);
      textX += badgeW + 6;
    }
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    ink(doc, PAPER_MUTED);
    doc.text(wrappedLines(doc, option.subtitle, Math.max(40, rowW - 150))[0] ?? "", rowX + 28, cursor + 28);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(12);
    ink(doc, PAPER_INK);
    doc.text(formatMoney(option.total), rowX + rowW - 10, cursor + 22, { align: "right" });
    cursor += rowH + 4;
  }
  y = boxH + y + 14;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  ink(doc, PAPER_RED);
  doc.text(cue, contentRight(doc), y, { align: "right" });
  return { y: y + 16, page };
}

async function drawGbbEstimatePdf(input: EstimatePdfSource, refs: GbbPageRefs) {
  const doc = await createDoc();
  const found: GbbPageRefs = { selection: refs.selection, termsStart: null, termsEnd: null, sign: refs.sign };
  const site = paperSiteTitle({
    street: input.estimate.street,
    city: input.estimate.city,
    state: input.estimate.state,
    postalCode: input.estimate.postalCode,
    name: input.estimate.name,
    kindTitle: "Estimate",
  });
  const continueTitle =
    [input.estimate.street, input.estimate.city].map((part) => part?.trim() ?? "").filter(Boolean).join(", ") || site.title;
  const addPage = () => {
    doc.addPage();
    return writeGbbContinueHeader(doc, input.estimate.number, continueTitle);
  };
  const ensure: EnsureFn = (y, needed) => (y + needed < contentBottom(doc) ? y : addPage());
  const totalFor = (key: string) => totalsForPackage(input.estimate, input.lines, key).total;
  const model = buildGbbPdfModel({
    estimateName: input.estimate.name,
    intro: input.estimate.intro,
    lines: input.lines,
    totalFor,
  });
  const locked =
    input.estimate.status === "accepted" ||
    Boolean(input.estimate.signatureImage?.trim()) ||
    Boolean(input.estimate.acceptedAt);
  const selectedKey = locked ? resolveSelectedPackage(input.estimate, input.lines) : "";
  const ledeFor = (page: number) =>
    gbbPdfLede({
      intro: input.estimate.intro,
      count: model.optionCount,
      squares: model.squares,
      roofing: model.roofing,
      page,
    });

  let y = await drawGbbCoverHeader(doc, input.company, input.estimate.number);
  const kicker = input.estimate.name?.trim() ?? "";
  const showKicker =
    Boolean(kicker) &&
    kicker.toLowerCase() !== site.title.toLowerCase() &&
    !site.title.toLowerCase().startsWith(kicker.toLowerCase());
  if (showKicker) {
    writeTracked(doc, kicker, PAPER_INSET, y, 8, PAPER_MUTED, 0.4);
    y += 16;
  }
  const meta = [
    { label: "Issued", value: paperIssuedAt(input.estimate) ? formatDate(paperIssuedAt(input.estimate)) : "—" },
    { label: "Valid until", value: input.estimate.validUntil ? formatDate(input.estimate.validUntil) : "—" },
    { label: "Job", value: input.jobCode?.trim() || "—" },
  ];
  const metaW = 228;
  const leftW = contentRight(doc) - PAPER_INSET - metaW - 12;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(20);
  ink(doc, PAPER_INK);
  const streetLines = wrappedLines(doc, site.title, leftW);
  doc.text(streetLines, PAPER_INSET, y);
  meta.forEach((item, index) => {
    const x = contentRight(doc) - metaW + index * (metaW / meta.length);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    ink(doc, PAPER_MUTED);
    doc.text(item.label, x, y - 1);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9);
    ink(doc, PAPER_INK);
    doc.text(item.value, x, y + 12);
  });
  y += streetLines.length * 24;
  if (site.locality) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9.5);
    ink(doc, PAPER_MUTED);
    doc.text(site.locality, PAPER_INSET, y);
    y += 14;
  }
  y += 8;
  const prepared = paperPreparedForCard({
    customer: input.customer,
    primary: input.primaryCustomer,
    second: input.secondCustomer,
    phone: input.customerPhone,
    email: input.customerEmail,
    secondPhone: input.secondCustomerPhone,
    secondEmail: input.secondCustomerEmail,
  });
  const managerCard = paperManagerCard(input.projectManager, input.company.phone);
  const managerName = managerCard.people[0]?.name?.trim() ?? "";
  const showManager = Boolean(managerName && managerName !== "—");
  const gap = 10;
  const cards = showManager ? 2 : 1;
  const cardW = (contentRight(doc) - PAPER_INSET - gap * (cards - 1)) / cards;
  const partyH = Math.max(
    gbbPeopleHeight(doc, prepared.people, cardW - 24),
    showManager ? gbbPeopleHeight(doc, managerCard.people, cardW - 24) : 0,
  );
  drawGbbPartyCard(doc, "Prepared for", prepared.people, PAPER_INSET, y, cardW, partyH);
  if (showManager) {
    drawGbbPartyCard(doc, "Your project manager", managerCard.people, PAPER_INSET + cardW + gap, y, cardW, partyH);
  }
  y += partyH + 18;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  ink(doc, PAPER_INK);
  doc.text(model.heading, PAPER_INSET, y);
  y += 16;
  const ledeWidth = contentRight(doc) - PAPER_INSET;
  const ledeCount = reservedLines(doc, [ledeFor(refs.selection), ledeFor(99)], ledeWidth, 9);
  const ledeLines = wrapText(doc, ledeFor(refs.selection), ledeWidth, 9).filter(Boolean);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  ink(doc, { r: 70, g: 70, b: 70 });
  ledeLines.forEach((line, index) => doc.text(line, PAPER_INSET, y + index * 12));
  y += ledeCount * 12 + 10;
  y = drawGbbCards(doc, model.options, y, selectedKey);
  const includedH = model.included.length ? 16 + Math.ceil(model.included.length / 3) * 14 + 8 : 0;
  if (includedH && y + includedH >= contentBottom(doc)) y = addPage();
  const includedOnCover = doc.getNumberOfPages() === 1;
  y = drawGbbIncluded(doc, model.included, y);
  if (includedOnCover || y + 120 >= contentBottom(doc)) y = addPage();

  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  ink(doc, PAPER_INK);
  doc.text("Line-item detail", PAPER_INSET, y);
  y += 16;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  ink(doc, PAPER_MUTED);
  doc.text("Every item that makes up each option total, largest first.", PAPER_INSET, y);
  y += 18;
  const cols = gbbDetailCols(doc, Boolean(input.estimate.hideLinePrices));
  for (const option of model.options) {
    const totals = totalsForPackage(input.estimate, input.lines, option.key);
    const rows = option.lines.map((line) => {
      doc.setFont("helvetica", "normal");
      doc.setFontSize(8.5);
      const pieces = wrappedLines(doc, line.title, cols.descW);
      return {
        title: line.title,
        qty: paperQtyLabel(line.quantity),
        unit: customerUnitLabel(line.unit),
        rate: formatMoney(line.rate),
        amount: formatMoney(line.amount),
        height: Math.max(18, pieces.length * 11 + 6),
      };
    });
    if (totals.discount > 0) {
      rows.push({
        title: discountLineLabel(input.estimate),
        qty: "",
        unit: "",
        rate: "",
        amount: `-${formatMoney(totals.discount)}`,
        height: 18,
      });
    }
    if (totals.tax > 0) {
      rows.push({
        title: `Tax (${input.estimate.taxRate}%)`,
        qty: "",
        unit: "",
        rate: "",
        amount: formatMoney(totals.tax),
        height: 18,
      });
    }
    const leadRows = Math.min(rows.length, 5);
    const leadH =
      32 +
      20 +
      rows.slice(0, leadRows).reduce((sum, row) => sum + row.height, 0) +
      (leadRows === rows.length ? 22 : 0);
    if (rows.length && y + leadH >= contentBottom(doc)) y = addPage();
    y = drawGbbDetailBanner(doc, option, cols.hidePrices, y);
    let index = 0;
    while (index < rows.length) {
      if (contentBottom(doc) - y < 48) y = addPage();
      let count = 0;
      let used = 20;
      while (index + count < rows.length) {
        const rowH = rows[index + count]!.height;
        const isLast = index + count + 1 === rows.length;
        if (used + rowH + (isLast ? 22 : 0) >= contentBottom(doc) - y) break;
        used += rowH;
        count += 1;
      }
      if (count === 0) {
        if (y > 80) {
          y = addPage();
          continue;
        }
        count = 1;
      }
      if (index > 0 && y < 80) {
        doc.setFont("helvetica", "bold");
        doc.setFontSize(8);
        ink(doc, PAPER_RED);
        doc.text(`${option.grade.toUpperCase()} continued`, PAPER_INSET, y);
        y += 12;
      }
      const showTotal = index + count >= rows.length;
      y = paintGbbDetailChunk(doc, cols, option.grade, rows.slice(index, index + count), showTotal, formatMoney(totals.total), y) + 8;
      index += count;
    }
    y += 8;
  }

  const cue = gbbReviewCue({ termsStart: refs.termsStart, termsEnd: refs.termsEnd, signPage: refs.sign });
  const selection = drawGbbSelection(doc, model, y, selectedKey, cue, ensure);
  found.selection = selection.page;
  y = selection.y;
  const optionalCount = input.lines.filter((line) => line.optional && !line.selected).length;
  if (optionalCount > 0) {
    y = writeParagraph(
      doc,
      input.estimate.hideLinePrices
        ? `${optionalCount} optional item${optionalCount === 1 ? "" : "s"} not in this total.`
        : `${optionalCount} optional item${optionalCount === 1 ? "" : "s"} not in these totals.`,
      y,
      contentRight(doc) - PAPER_INSET,
      8,
      ensure,
    );
  }
  if (input.estimate.notes?.trim()) {
    y = ensure(y + 4, 24);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    ink(doc, PAPER_MUTED);
    doc.text("NOTES", PAPER_INSET, y);
    y += 12;
    y = writeParagraph(doc, input.estimate.notes, y, contentRight(doc) - PAPER_INSET, 9, ensure);
  }
  const attachmentNames = (input.files ?? []).map((file) => file.name.trim()).filter(Boolean);
  if (attachmentNames.length) {
    y = ensure(y + 4, 24);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    ink(doc, PAPER_MUTED);
    doc.text("ATTACHMENTS", PAPER_INSET, y);
    y += 12;
    y = writeParagraph(doc, attachmentNames.join("\n"), y, contentRight(doc) - PAPER_INSET, 9, ensure);
  }

  const estimateTerms = liveEstimateTerms({
    estimate: input.estimate,
    companyDefault: companyEstimateTermsFor(input.company, input.estimate.contractTypeId),
  });
  const filledTerms = filledEstimateTerms({
    template: estimateTerms,
    estimate: input.estimate,
    lines: input.lines,
    customer: input.customer,
    company: input.company,
  });
  if (filledTerms.trim()) {
    y = addPage();
    found.termsStart = doc.getNumberOfPages();
    doc.setFont("helvetica", "bold");
    doc.setFontSize(16);
    ink(doc, PAPER_INK);
    doc.text("TERMS", PAPER_INSET, y);
    y += 18;
    writeTermsSections(doc, filledTerms, y, { ensure, addPage });
    found.termsEnd = doc.getNumberOfPages();
  }

  y = addPage();
  found.sign = doc.getNumberOfPages();
  doc.setFont("helvetica", "bold");
  doc.setFontSize(20);
  ink(doc, PAPER_INK);
  doc.text("Authorization", PAPER_INSET, y);
  y += 18;
  const authWidth = contentRight(doc) - PAPER_INSET;
  const authReal = gbbAuthorizationCopy(input.company.name, refs.selection);
  const authWide = gbbAuthorizationCopy(input.company.name, 99);
  const authCount = reservedLines(doc, [authReal, authWide], authWidth, 9.5);
  const authLines = wrapText(doc, authReal, authWidth, 9.5).filter(Boolean);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);
  ink(doc, { r: 45, g: 45, b: 45 });
  authLines.forEach((line, index) => doc.text(line, PAPER_INSET, y + index * 13));
  y += authCount * 13 + 12;

  const chipGap = 8;
  const chipW = (authWidth - chipGap * (model.options.length - 1)) / Math.max(model.options.length, 1);
  const chipH = 52;
  model.options.forEach((option, index) => {
    const x = PAPER_INSET + index * (chipW + chipGap);
    const value = option.tone === "value";
    fill(doc, value ? GBB_WASH : GBB_WHITE);
    draw(doc, value ? PAPER_RED : GBB_HAIR);
    doc.setLineWidth(value ? 1.5 : 0.9);
    doc.roundedRect(x, y, chipW, chipH, 8, 8, "FD");
    drawCheckBox(doc, x + 10, y + 18, 12, option.key === selectedKey, false);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    ink(doc, PAPER_INK);
    doc.text(option.grade, x + 30, y + 22);
    doc.setFontSize(11);
    doc.text(formatMoney(option.total), x + 30, y + 38);
  });
  y += chipH + 12;
  const barH = 36;
  fill(doc, GBB_BLACK);
  doc.roundedRect(PAPER_INSET, y, authWidth, barH, 8, 8, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.setTextColor(255, 255, 255);
  doc.setCharSpace(0.6);
  doc.text("CONTRACT TOTAL", PAPER_INSET + 14, y + 23);
  doc.setCharSpace(0);
  const chosen = model.options.find((option) => option.key === selectedKey);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(230, 230, 230);
  doc.text(
    chosen ? `= ${formatMoney(chosen.total)}` : "= the option checked above  ·  $ ________",
    contentRight(doc) - 14,
    y + 23,
    { align: "right" },
  );
  y += barH + 8;
  if (input.estimate.depositValue > 0) {
    const deposit =
      input.estimate.depositKind === "percent"
        ? `A ${input.estimate.depositValue}% deposit is due when you sign.`
        : `A ${formatMoney(input.estimate.depositValue)} deposit is due when you sign.`;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    ink(doc, PAPER_MUTED);
    doc.text(deposit, PAPER_INSET, y + 10);
    y += 18;
  }
  y += 8;
  const names = {
    contractor: input.contractorName || input.projectManager?.name || input.company.name,
    primary: input.primaryCustomer || input.customer,
    second: input.secondCustomer,
  };
  const signerLines = estimateSignatureLines(input.estimate, {
    contractor: names.contractor,
    primary: names.primary,
    second: names.second?.trim() || input.estimate.secondSignatureName.trim() || null,
  });
  const homeowners = signerLines.filter((line) => line.party === "homeowner");
  const contractor = signerLines.find((line) => line.party === "contractor");
  const pmName = input.projectManager?.name.trim() || contractor?.name || names.contractor || input.company.name;
  const pmImage = contractor && isSignaturePng(contractor.image) ? await loadLogoForPdf(contractor.image) : null;
  if (homeowners.length === 1) {
    const homeowner = homeowners[0]!;
    const image = isSignaturePng(homeowner.image) ? await loadLogoForPdf(homeowner.image) : null;
    const colW = (authWidth - 18) / 2;
    const start = y;
    const left = drawSignatureBlock(doc, {
      image,
      x: PAPER_INSET,
      y: start,
      width: colW,
      caption: "Homeowner signature",
      name: homeowner.name,
      signedAt: homeowner.signedAt,
      paper: homeowner.paper,
      paperFileName: homeowner.paperFileName,
    });
    const right = drawSignatureBlock(doc, {
      image: pmImage,
      x: PAPER_INSET + colW + 18,
      y: start,
      width: colW,
      caption: "Project manager signature",
      name: pmName,
      detail: paperManagerSignatureDetail(input.projectManager, input.company.name),
      signedAt: contractor?.signedAt,
      paper: contractor?.paper,
      paperFileName: contractor?.paperFileName,
    });
    y = Math.max(left, right);
  } else {
    for (const line of homeowners) {
      const image = isSignaturePng(line.image) ? await loadLogoForPdf(line.image) : null;
      y = ensure(y, 78);
      y = drawSignatureBlock(doc, {
        image,
        x: PAPER_INSET,
        y,
        width: authWidth,
        caption: "Homeowner signature",
        name: line.name,
        signedAt: line.signedAt,
        paper: line.paper,
        paperFileName: line.paperFileName,
      });
    }
    y = ensure(y, 92);
    y = drawSignatureBlock(doc, {
      image: pmImage,
      x: PAPER_INSET,
      y,
      width: authWidth,
      caption: "Project manager signature",
      name: pmName,
      detail: paperManagerSignatureDetail(input.projectManager, input.company.name),
      signedAt: contractor?.signedAt,
      paper: contractor?.paper,
      paperFileName: contractor?.paperFileName,
    });
  }
  y += 6;
  const rescission = wrapText(doc, paperRescissionCopy(), authWidth - 24, 8).filter(Boolean);
  const boxH = 22 + rescission.length * 11 + 10;
  y = ensure(y, boxH);
  fill(doc, PAPER_CARD);
  doc.roundedRect(PAPER_INSET, y, authWidth, boxH, 8, 8, "F");
  writeTracked(doc, "Your right to cancel", PAPER_INSET + 12, y + 16, 7, PAPER_MUTED, 0.6);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  ink(doc, { r: 50, g: 50, b: 50 });
  rescission.forEach((line, index) => doc.text(line, PAPER_INSET + 12, y + 30 + index * 11));

  stampFooters(doc, input.company);
  return { blob: doc.output("blob"), refs: found };
}

async function renderGbbEstimatePdf(input: EstimatePdfSource) {
  let refs: GbbPageRefs = { selection: 3, termsStart: 4, termsEnd: 5, sign: 6 };
  let blob: Blob | null = null;
  for (let pass = 0; pass < 3; pass += 1) {
    const drawn = await drawGbbEstimatePdf(input, refs);
    blob = drawn.blob;
    const same =
      drawn.refs.selection === refs.selection &&
      drawn.refs.termsStart === refs.termsStart &&
      drawn.refs.termsEnd === refs.termsEnd &&
      drawn.refs.sign === refs.sign;
    refs = drawn.refs;
    if (same) break;
  }
  return blob ?? new Blob();
}

export async function buildEstimatePdf(raw: {
  estimate: Estimate;
  lines: EstimateLine[];
  company: CompanySettings;
  customer: string;
  customerPhone?: string | null;
  customerEmail?: string | null;
  secondCustomerPhone?: string | null;
  secondCustomerEmail?: string | null;
  projectManager?: ProjectManagerContact | null;
  primaryCustomer?: string;
  secondCustomer?: string | null;
  contractorName?: string;
  photos?: JobPhoto[];
  jobCode?: string | null;
  files?: Array<{ name: string }>;
}) {
  const clientFacing = toClientFacingProposal(raw.estimate, raw.lines);
  const input = { ...raw, estimate: clientFacing.estimate, lines: clientFacing.lines };
  if (isGbbEstimate(input.estimate) && listEstimateOptions(input.lines).length > 0) {
    return renderGbbEstimatePdf(input);
  }
  const doc = await createDoc();
  const site = paperSiteTitle({
    street: input.estimate.street,
    city: input.estimate.city,
    state: input.estimate.state,
    postalCode: input.estimate.postalCode,
    name: input.estimate.name,
    kindTitle: "Estimate",
  });
  const header: PaperHeader = { kind: "estimate", number: input.estimate.number, title: site.title };
  const pager = createPager(doc, header);
  const gbb = isGbbEstimate(input.estimate);
  const visibleLines = gbb ? input.lines : scopedEstimateLines(input.estimate, input.lines);
  const totals = estimateTotals(input.estimate, input.lines);
  const estimateOptions = listEstimateOptions(input.lines);
  const hidePrices = proposalHidesLinePrices(input.estimate);
  const cols = tableCols(doc, hidePrices);

  function writeIntro(note: string, y: number) {
    const chunks = note
      .replace(/\r\n/g, "\n")
      .split(/\n{2,}/)
      .map((chunk) => chunk.trim())
      .filter(Boolean);
    let next = y;
    for (const chunk of chunks) {
      next = writeFormattedText(doc, chunk, PAPER_INSET, next, contentRight(doc) - PAPER_INSET, {
        fontSize: 9,
        lineHeight: 12,
        color: PAPER_INK,
        ensure: pager.ensure,
      });
      next += 6;
    }
    return next;
  }

  let y = await writeCoverHeader(doc, input.company, "estimate", input.estimate.number, input.projectManager);
  y = writeSiteBlock(doc, site, y);
  if (!gbb && input.estimate.intro?.trim()) {
    y = writeIntro(input.estimate.intro, y);
  }
  y = writeMetaRow(
    doc,
    paperEstimateMeta({
      number: input.estimate.number,
      issuedAt: paperIssuedAt(input.estimate),
      validUntil: input.estimate.validUntil,
      jobCode: input.jobCode,
    }),
    y,
  );
  y = writePartyCards(
    doc,
    paperPreparedForCard({
      customer: input.customer,
      primary: input.primaryCustomer,
      second: input.secondCustomer,
      phone: input.customerPhone,
      email: input.customerEmail,
      secondPhone: input.secondCustomerPhone,
      secondEmail: input.secondCustomerEmail,
    }),
    paperManagerCard(input.projectManager, input.company.phone),
    y,
  );

  if (gbb && input.estimate.intro?.trim()) {
    y = writeIntro(input.estimate.intro, y);
  }
  if (gbb && estimateOptions.length > 0) {
    y = writeParagraph(
      doc,
      paperOptionChoiceCopy(),
      y,
      contentRight(doc) - PAPER_INSET,
      9,
      pager.ensure,
    );
  }

  y = pager.ensure(y, 36);
  y = writeTableHeader(doc, cols, y);
  const ensureRow = repeatingTableEnsure(doc, pager.ensure, cols);

  const pdfGroups = gbb
    ? gbbPrintSections(visibleLines)
    : groupEstimateLines(visibleLines).map((group, _, all) => ({
        kind: "shared" as const,
        key: "",
        name: all.length > 1 ? group.name : "",
        lines: group.lines,
      }));

  for (const group of pdfGroups) {
    y = ensureRow(y, group.kind === "option" ? 44 : 28);
    if (group.kind === "option") {
      const amount = totalsForPackage(input.estimate, input.lines, group.key).total;
      writeCheckbox(doc, PAPER_INSET, y);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(10);
      ink(doc, PAPER_INK);
      doc.text(group.name.toUpperCase(), PAPER_INSET + 16, y);
      doc.text(formatMoney(amount), cols.amountX, y, { align: "right" });
      y += 16;
    } else if (pdfGroups.length > 1 && group.name) {
      doc.setFont("helvetica", "bold");
      doc.setFontSize(8);
      ink(doc, PAPER_MUTED);
      doc.text(group.name.toUpperCase(), PAPER_INSET, y);
      y += 12;
    }
    for (const line of group.lines) {
      const included = lineIncluded(line);
      const heading = lineHeading(line);
      const detail = shouldShowLineDescription(line) ? line.description : "";
      doc.setFont("helvetica", included ? "bold" : "normal");
      doc.setFontSize(10);
      const headingLines = doc.splitTextToSize(heading, cols.descW);
      const headingPieces = (Array.isArray(headingLines) ? headingLines : [headingLines]).flatMap((piece) =>
        String(piece).split("\n"),
      );
      const headingH = Math.max(12, Math.max(headingPieces.length, 1) * 12);
      y = ensureRow(y, headingH + 2);
      doc.setFont("helvetica", included ? "bold" : "normal");
      doc.setFontSize(10);
      ink(doc, included ? PAPER_INK : PAPER_MUTED);
      headingPieces.forEach((text, index) => {
        doc.text(text, cols.descX, y + index * 12);
      });
      writeMoneyCols(
        doc,
        cols,
        y,
        paperQtyLabel(line.quantity),
        line.unit || "",
        formatMoney(line.unitCost),
        formatMoney(lineAmount(line)),
      );
      y += headingH;
      if (detail) {
        const detailColor = { r: 70, g: 70, b: 70 };
        ink(doc, detailColor);
        y = writeFormattedText(doc, detail, cols.descX, y, cols.descW, {
          fontSize: 8.5,
          lineHeight: 11,
          color: detailColor,
          ensure: ensureRow,
        });
      }
      if (line.optional) {
        y = ensureRow(y, 12);
        doc.setFont("helvetica", "normal");
        doc.setFontSize(8);
        ink(doc, PAPER_MUTED);
        doc.text(included ? "Optional — selected" : "Optional — not in this total", cols.descX, y);
        y += 12;
      }
      const linePhotos = photosForEstimateLine(line, input.photos ?? []);
      if (linePhotos.length) {
        const thumb = 72;
        const gap = 8;
        const perRow = 4;
        for (let index = 0; index < linePhotos.length; index += perRow) {
          y = ensureRow(y, thumb + 10);
          const row = linePhotos.slice(index, index + perRow);
          for (let col = 0; col < row.length; col++) {
            const photo = row[col];
            const image = await loadLogoForPdf(photo.imageUrl);
            const x = cols.descX + col * (thumb + gap);
            if (image) {
              const scale = Math.min(thumb / image.width, thumb / image.height);
              doc.addImage(image.data, image.format, x, y, image.width * scale, image.height * scale);
            }
          }
          y += thumb + 8;
        }
      }
      y += 8;
    }
    y += 4;
  }

  draw(doc, { r: 220, g: 220, b: 220 });
  doc.setLineWidth(0.6);
  doc.line(PAPER_INSET, y, contentRight(doc), y);
  y += 12;

  const summaryRows: Array<[string, string]> = [];
  if (gbb && estimateOptions.length > 0) {
    y = writeParagraph(doc, "The option you check is the contract total.", y, contentRight(doc) - PAPER_INSET, 9, pager.ensure);
    for (const option of estimateOptions) {
      const amount = totalsForPackage(input.estimate, input.lines, option.key).total;
      summaryRows.push([option.name, formatMoney(amount)]);
    }
    if (input.estimate.depositKind === "percent" && input.estimate.depositValue > 0) {
      summaryRows.push([`Deposit due (${input.estimate.depositValue}%)`, "of the option you check"]);
    } else if (totals.deposit > 0) {
      summaryRows.push(["Deposit due", formatMoney(totals.deposit)]);
    }
  } else {
    if (totals.discount > 0 || totals.tax > 0) {
      summaryRows.push(["Subtotal", formatMoney(totals.subtotal)]);
    }
    if (totals.discount > 0) {
      summaryRows.push([
        discountLineLabel(input.estimate),
        `-${formatMoney(totals.discount)}`,
      ]);
    }
    if (totals.tax > 0) summaryRows.push([`Tax (${input.estimate.taxRate}%)`, formatMoney(totals.tax)]);
    if (totals.deposit > 0) {
      summaryRows.push([
        input.estimate.depositKind === "percent"
          ? `Deposit due (${input.estimate.depositValue}%)`
          : "Deposit due",
        formatMoney(totals.deposit),
      ]);
    }
  }
  y = writeTotalsStack(
    doc,
    summaryRows,
    { label: "TOTAL", amount: formatMoney(totals.total) },
    y,
    pager.ensure,
  );
  y += 6;
  y = pager.ensure(y, 14);
  const signCue = { page: doc.getNumberOfPages(), y };
  y += 16;
  if (totals.optionalCount > 0) {
    y = writeParagraph(
      doc,
      proposalHidesLinePrices(input.estimate)
        ? `${totals.optionalCount} optional item${totals.optionalCount === 1 ? "" : "s"} not in this total.`
        : `${formatMoney(totals.optionalTotal)} in optional work is not in this total.`,
      y,
      contentRight(doc) - PAPER_INSET,
      8,
      pager.ensure,
    );
  }
  if (input.estimate.notes?.trim()) {
    y = pager.ensure(y + 6, 24);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    ink(doc, PAPER_MUTED);
    doc.text("NOTES", PAPER_INSET, y);
    y += 12;
    y = writeParagraph(doc, input.estimate.notes, y, contentRight(doc) - PAPER_INSET, 9, pager.ensure);
  }
  const attachmentNames = (input.files ?? []).map((file) => file.name.trim()).filter(Boolean);
  if (attachmentNames.length) {
    y = pager.ensure(y + 6, 24);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    ink(doc, PAPER_MUTED);
    doc.text("ATTACHMENTS", PAPER_INSET, y);
    y += 12;
    y = writeParagraph(
      doc,
      attachmentNames.join("\n"),
      y,
      contentRight(doc) - PAPER_INSET,
      9,
      pager.ensure,
    );
  }

  const estimateTerms = liveEstimateTerms({
    estimate: input.estimate,
    companyDefault: companyEstimateTermsFor(input.company, input.estimate.contractTypeId),
  });
  const filledTerms = filledEstimateTerms({
    template: estimateTerms,
    estimate: input.estimate,
    lines: visibleLines,
    customer: input.customer,
    company: input.company,
  });
  if (filledTerms.trim()) {
    y = pager.addPage();
    doc.setFont("helvetica", "bold");
    doc.setFontSize(13);
    ink(doc, PAPER_INK);
    doc.text("TERMS", PAPER_INSET, y);
    y += 18;
    writeTermsSections(doc, filledTerms, y, pager);
  }

  y = pager.addPage();
  const authorization = await writePaperAuthorization(
    doc,
    input.estimate,
    {
      contractor: input.contractorName || input.projectManager?.name || input.company.name,
      primary: input.primaryCustomer || input.customer,
      second: input.secondCustomer,
    },
    input.projectManager,
    input.company.name,
    formatMoney(totals.total),
    y,
    pager.ensure,
  );

  doc.setPage(signCue.page);
  writeSignCta(doc, signCue.y, authorization.page);
  stampFooters(doc, input.company);
  return doc.output("blob");
}

export async function downloadEstimatePdf(input: Parameters<typeof buildEstimatePdf>[0]) {
  downloadBlob(await buildEstimatePdf(input), `${input.estimate.number}.pdf`);
}

export async function downloadSignatureCertificatePdf(input: {
  estimate: Pick<Estimate, "number" | "name" | "street" | "city" | "state" | "postalCode" | "validUntil">;
  company: CompanySettings;
  customer: string;
  customerPhone?: string | null;
  customerEmail?: string | null;
  events: EstimateSignatureEvent[];
}) {
  const trail = input.events.slice().sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  if (!trail.length) {
    throw new Error("No signature record yet.");
  }
  const doc = await createDoc();
  const width = doc.internal.pageSize.getWidth();
  const right = width - 54;
  let y = await writePdfLetterhead(doc, input.company, 54, 54, { showContact: false });
  const site = formatJobSite(input.estimate);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(120, 120, 120);
  doc.text(input.estimate.number, 54, y);
  if (input.estimate.validUntil) {
    doc.text(`Valid until ${formatDate(input.estimate.validUntil)}`, right, y, { align: "right" });
  }
  y += 18;
  doc.setFont("times", "bold");
  doc.setFontSize(18);
  doc.setTextColor(28, 28, 28);
  const title = doc.splitTextToSize(site || input.estimate.name, 400);
  doc.text(title, 54, y);
  y += title.length * 20 + 6;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.setTextColor(70, 70, 70);
  doc.text(`Prepared for ${input.customer}`, 54, y);
  y += 14;
  const preparedForContact = paperPreparedForLines({
    phone: input.customerPhone,
    email: input.customerEmail,
  }).join(" · ");
  if (preparedForContact) {
    const contactLines = doc.splitTextToSize(preparedForContact, right - 54);
    doc.text(contactLines, 54, y);
    y += contactLines.length * 12 + 6;
  } else {
    y += 4;
  }
  writeSignatureCertificate(doc, input.estimate.number, trail, y);
  downloadBlob(doc.output("blob"), `${input.estimate.number}-signature-certificate.pdf`);
}

// ---------------------------------------------------------------------------
// Invoice sheet. Follows the invoice template: red rule, brand + INVOICE,
// summary band, three party columns, item table, totals with a balance pill,
// payment / questions info pinned to the foot of the page, and a thanks footer.
// ---------------------------------------------------------------------------

const INVOICE_LABEL_SIZE = 7.5;
const INVOICE_LABEL_SPACE = 0.7;
const INVOICE_TOTALS_WIDTH = 223;
const INVOICE_FOOTER_BASELINE = 34;

function invoiceContentBottom(doc: Doc) {
  return pageHeight(doc) - 64;
}

function writeInvoiceRule(doc: Doc) {
  fill(doc, INVOICE_RED);
  doc.rect(0, 0, pageWidth(doc), 6, "F");
}

/** Small tracked uppercase caption, like the template's `.label`. */
function writeInvoiceLabel(
  doc: Doc,
  text: string,
  x: number,
  y: number,
  options?: { align?: "left" | "right"; color?: { r: number; g: number; b: number }; size?: number },
) {
  doc.setFont("helvetica", "bold");
  doc.setFontSize(options?.size ?? INVOICE_LABEL_SIZE);
  ink(doc, options?.color ?? INVOICE_MUTED);
  doc.text(text.toUpperCase(), x, y, { align: options?.align ?? "left", charSpace: INVOICE_LABEL_SPACE });
}

function writeInvoiceSlimHeader(doc: Doc, number: string, title: string) {
  writeInvoiceRule(doc);
  const right = contentRight(doc);
  writeInvoiceLabel(doc, `Invoice ${number}`, PAPER_INSET, 30, { color: INVOICE_RED, size: 8 });
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  ink(doc, INVOICE_MUTED);
  doc.text(title, right, 30, { align: "right" });
  draw(doc, INVOICE_LINE);
  doc.setLineWidth(0.8);
  doc.line(PAPER_INSET, 38, right, 38);
  return 58;
}

function createInvoicePager(doc: Doc, number: string, title: string) {
  const startContinue = () => writeInvoiceSlimHeader(doc, number, title);
  const ensure: EnsureFn = (y, needed) => {
    if (y + needed < invoiceContentBottom(doc)) return y;
    doc.addPage();
    return startContinue();
  };
  return {
    ensure,
    addPage() {
      doc.addPage();
      return startContinue();
    },
  };
}

async function writeInvoiceCoverHeader(doc: Doc, company: CompanySettings, number: string) {
  writeInvoiceRule(doc);
  const right = contentRight(doc);
  const top = 44;
  const logo = company.logoUrl?.trim() ? await loadLogoForPdf(company.logoUrl) : null;
  let textX = PAPER_INSET;
  let bottom = top + 30;
  if (logo) {
    const box = 40;
    const scale = Math.min(box / logo.width, box / logo.height);
    const w = logo.width * scale;
    const h = logo.height * scale;
    doc.addImage(logo.data, logo.format, PAPER_INSET, top + (box - h) / 2, w, h);
    textX = PAPER_INSET + w + 11;
    bottom = Math.max(bottom, top + box);
  }
  doc.setFont("helvetica", "bold");
  doc.setFontSize(26);
  const titleW = doc.getTextWidth("INVOICE") + 24;
  const nameMax = Math.max(160, right - titleW - textX);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(14);
  ink(doc, INVOICE_INK);
  const name = doc.splitTextToSize(company.name.trim() || "Company", nameMax);
  const nameLines = Array.isArray(name) ? name : [name];
  let baseline = top + 17;
  for (const line of nameLines) {
    doc.text(line, textX, baseline);
    baseline += 16;
  }
  const site = company.website?.trim() || company.email?.trim() || "";
  if (site) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    ink(doc, INVOICE_MUTED);
    doc.text(site, textX, baseline - 3);
    baseline += 10;
  }
  bottom = Math.max(bottom, baseline - 6);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(26);
  ink(doc, INVOICE_INK);
  doc.text("INVOICE", right, top + 22, { align: "right", charSpace: 1 });
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10.5);
  ink(doc, INVOICE_RED);
  doc.text(number, right, top + 38, { align: "right" });
  return Math.max(bottom, top + 40);
}

function writeInvoiceBand(doc: Doc, items: PaperMetaItem[], y: number) {
  const right = contentRight(doc);
  const height = 46;
  const padX = 14;
  fill(doc, INVOICE_SOFT);
  doc.roundedRect(PAPER_INSET, y, right - PAPER_INSET, height, 6, 6, "F");
  const col = (right - PAPER_INSET) / Math.max(items.length, 1);
  items.forEach((item, index) => {
    const x = PAPER_INSET + index * col;
    if (index > 0) {
      draw(doc, INVOICE_LINE);
      doc.setLineWidth(0.8);
      doc.line(x, y + 10, x, y + height - 10);
    }
    const textX = x + (index > 0 ? 12 : padX);
    writeInvoiceLabel(doc, item.label, textX, y + 18);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    ink(doc, item.label.toLowerCase().startsWith("due") ? INVOICE_RED : INVOICE_INK);
    doc.text(item.value, textX, y + 34);
  });
  return y + height;
}

type InvoicePerson = { name: string; lines: string[] };
type InvoiceParty = { label: string; people: InvoicePerson[]; lines: string[] };

function invoiceParty(label: string, name: string, lines: string[]): InvoiceParty {
  return { label, people: [{ name, lines: [] }], lines };
}

function writeInvoiceParties(doc: Doc, cards: InvoiceParty[], y: number) {
  const right = contentRight(doc);
  const gap = 18;
  const count = Math.max(cards.length, 1);
  const colW = (right - PAPER_INSET - gap * (count - 1)) / count;
  let bottom = y;
  const writeBodyLines = (lines: string[], x: number, cy: number) => {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(10);
    ink(doc, INVOICE_BODY);
    for (const line of lines.filter(Boolean)) {
      const wrapped = doc.splitTextToSize(line, colW);
      const pieces = Array.isArray(wrapped) ? wrapped : [wrapped];
      for (const piece of pieces) {
        doc.text(piece, x, cy);
        cy += 14;
      }
    }
    return cy;
  };
  cards.forEach((card, index) => {
    const x = PAPER_INSET + index * (colW + gap);
    writeInvoiceLabel(doc, card.label, x, y);
    let cy = y + 15;
    for (const person of card.people) {
      doc.setFont("helvetica", "bold");
      doc.setFontSize(11);
      ink(doc, INVOICE_INK);
      const name = doc.splitTextToSize(person.name || "—", colW);
      const nameLines = Array.isArray(name) ? name : [name];
      for (const line of nameLines) {
        doc.text(line, x, cy);
        cy += 13;
      }
      cy = writeBodyLines(person.lines, x, cy);
      if (card.people.length > 1) cy += 2;
    }
    cy = writeBodyLines(card.lines.slice(0, 4), x, cy);
    bottom = Math.max(bottom, cy - 14);
  });
  return bottom;
}

type InvoiceCols = { descX: number; descW: number; qtyX: number; rateX: number; amountX: number };

function invoiceCols(doc: Doc): InvoiceCols {
  const right = contentRight(doc);
  const width = right - PAPER_INSET;
  const amountW = width * 0.14;
  const rateW = width * 0.14;
  const qtyW = width * 0.08;
  return {
    descX: PAPER_INSET,
    descW: width - amountW - rateW - qtyW - 10,
    qtyX: right - amountW - rateW,
    rateX: right - amountW,
    amountX: right,
  };
}

function writeInvoiceTableHeader(doc: Doc, cols: InvoiceCols, y: number) {
  const right = contentRight(doc);
  writeInvoiceLabel(doc, "Description", cols.descX, y);
  writeInvoiceLabel(doc, "Qty", cols.qtyX, y, { align: "right" });
  writeInvoiceLabel(doc, "Rate", cols.rateX, y, { align: "right" });
  writeInvoiceLabel(doc, "Amount", cols.amountX, y, { align: "right" });
  draw(doc, INVOICE_INK);
  doc.setLineWidth(1.4);
  doc.line(PAPER_INSET, y + 7, right, y + 7);
  return y + 7 + 11 + 10;
}

function repeatingInvoiceTableEnsure(doc: Doc, ensure: EnsureFn, cols: InvoiceCols): EnsureFn {
  return (y, needed) => {
    const before = doc.getNumberOfPages();
    const next = ensure(y, needed);
    if (doc.getNumberOfPages() === before) return next;
    return writeInvoiceTableHeader(doc, cols, next);
  };
}

function writeInvoiceMoneyCols(doc: Doc, cols: InvoiceCols, y: number, qty: string, rate: string, amount: string) {
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  ink(doc, INVOICE_BODY);
  doc.text(qty, cols.qtyX, y, { align: "right" });
  doc.text(rate, cols.rateX, y, { align: "right" });
  doc.setFont("helvetica", "bold");
  ink(doc, INVOICE_INK);
  doc.text(amount, cols.amountX, y, { align: "right" });
}

function writeInvoiceTotals(
  doc: Doc,
  rows: Array<[string, string]>,
  pill: { label: string; note: string; amount: string },
  y: number,
  ensure: EnsureFn,
) {
  const right = contentRight(doc);
  const left = right - INVOICE_TOTALS_WIDTH;
  const rowH = 17;
  const pillH = 42;
  y = ensure(y, rows.length * rowH + pillH + 14);
  doc.setFontSize(10);
  for (const [label, value] of rows) {
    doc.setFont("helvetica", "normal");
    ink(doc, INVOICE_MUTED);
    doc.text(label, left, y);
    doc.setFont("helvetica", "bold");
    ink(doc, INVOICE_INK);
    doc.text(value, right, y, { align: "right" });
    y += rowH;
  }
  y += 2;
  fill(doc, INVOICE_INK);
  doc.roundedRect(left, y - 6, INVOICE_TOTALS_WIDTH, pillH, 6, 6, "F");
  const textLeft = left + 13;
  const hasNote = Boolean(pill.note);
  writeInvoiceLabel(doc, pill.label, textLeft, y + (hasNote ? 12 : 19), {
    color: { r: 255, g: 255, b: 255 },
    size: 8,
  });
  if (hasNote) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    ink(doc, INVOICE_PILL_SUB);
    doc.text(pill.note, textLeft, y + 24);
  }
  doc.setFont("helvetica", "bold");
  doc.setFontSize(17);
  doc.setTextColor(255, 255, 255);
  doc.text(pill.amount, right - 13, y + 21, { align: "right" });
  return y - 6 + pillH;
}

function invoiceInfoLines(doc: Doc, lines: string[], width: number) {
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  return lines.flatMap((line) => {
    const wrapped = doc.splitTextToSize(line, width);
    return Array.isArray(wrapped) ? wrapped : [wrapped];
  });
}

/**
 * Payment and Questions columns above the footer. Sits at the foot of the page
 * when the content above leaves room, like the template's flex spacer.
 */
function writeInvoiceInfo(
  doc: Doc,
  left: { label: string; lines: string[] },
  right: { label: string; lines: string[] },
  y: number,
  ensure: EnsureFn,
) {
  const rightEdge = contentRight(doc);
  const gap = 21;
  const colW = (rightEdge - PAPER_INSET - gap) / 2;
  const leftLines = invoiceInfoLines(doc, left.lines, colW);
  const rightLines = invoiceInfoLines(doc, right.lines, colW);
  const lineH = 13;
  const bodyH = Math.max(leftLines.length, rightLines.length) * lineH;
  const blockH = 14 + 8 + 4 + bodyH;
  y = ensure(y + 18, blockH);
  const top = Math.max(y, invoiceContentBottom(doc) - blockH);
  draw(doc, INVOICE_LINE);
  doc.setLineWidth(0.8);
  doc.line(PAPER_INSET, top, rightEdge, top);
  const labelY = top + 14 + 8;
  const cols: Array<[number, { label: string }, string[]]> = [
    [PAPER_INSET, left, leftLines],
    [PAPER_INSET + colW + gap, right, rightLines],
  ];
  for (const [x, col, lines] of cols) {
    writeInvoiceLabel(doc, col.label, x, labelY);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    ink(doc, INVOICE_BODY);
    let cy = labelY + 4 + 10;
    for (const line of lines) {
      doc.text(line, x, cy);
      cy += lineH;
    }
  }
  return top + blockH;
}

function stampInvoiceFooters(doc: Doc, company: CompanySettings) {
  const thanks = paperInvoiceThanks(company.name);
  const address = paperInvoiceFooterRight(company);
  const pages = doc.getNumberOfPages();
  const y = pageHeight(doc) - INVOICE_FOOTER_BASELINE;
  const right = contentRight(doc);
  for (let page = 1; page <= pages; page++) {
    doc.setPage(page);
    const tail = pages > 1 ? `Page ${page} of ${pages}` : "";
    const rightText = [address, tail].filter(Boolean).join(" · ");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.5);
    const thanksW = doc.getTextWidth(thanks);
    doc.setFont("helvetica", "normal");
    const rightW = doc.getTextWidth(rightText);
    const stacked = thanksW + rightW + 16 > right - PAPER_INSET;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.5);
    ink(doc, INVOICE_INK);
    doc.text(thanks, PAPER_INSET, stacked ? y - 12 : y);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    ink(doc, INVOICE_MUTED);
    if (rightText) doc.text(rightText, stacked ? PAPER_INSET : right, y, { align: stacked ? "left" : "right" });
  }
}

function invoiceManagerLines(manager: ProjectManagerContact | null | undefined, companyPhone?: string) {
  return paperManagerLines(manager, companyPhone).filter(
    (line) => line !== (manager?.title?.trim() || "Project Manager"),
  );
}

export async function buildInvoicePdf(input: {
  invoice: Invoice;
  lines: InvoiceLine[];
  payments: Payment[];
  company: CompanySettings;
  customer: string;
  /** Homeowners on the job. Each prints under Bill to with their phone and email. */
  homeowners?: PaperInvoiceHomeowner[] | null;
  projectManager?: ProjectManagerContact | null;
  jobCode?: string | null;
  site?: {
    street?: string | null;
    city?: string | null;
    state?: string | null;
    postalCode?: string | null;
    name?: string | null;
  };
}) {
  const doc = await createDoc();
  const street = input.site?.street?.trim() || "";
  const site = paperSiteTitle({
    street,
    city: input.site?.city,
    state: input.site?.state,
    postalCode: input.site?.postalCode,
    name: input.site?.name || input.invoice.name,
    kindTitle: "Invoice",
  });
  const pager = createInvoicePager(doc, input.invoice.number, site.title);
  const total = invoiceTotal(input.invoice.id, input.lines);
  const paid = paidOnInvoice(input.invoice.id, input.payments);
  const balance = invoiceBalance(input.invoice.id, input.lines, input.payments);
  const cols = invoiceCols(doc);

  let y = await writeInvoiceCoverHeader(doc, input.company, input.invoice.number);
  y = writeInvoiceBand(
    doc,
    paperInvoiceBand({
      issuedAt: input.invoice.issuedAt,
      dueAt: input.invoice.dueAt,
      jobCode: input.jobCode,
      amountDue: formatMoney(balance),
    }),
    y + 26,
  );

  const addressLines = [street, site.locality].filter(Boolean);
  const parties: InvoiceParty[] = [
    paperInvoiceBillTo({ customer: input.customer, homeowners: input.homeowners, addressLines }),
  ];
  if (addressLines.length) {
    parties.push(
      invoiceParty(
        "Project address",
        street || site.title,
        street ? [site.locality].filter(Boolean) : addressLines,
      ),
    );
  }
  const managerName = input.projectManager?.name.trim() || "";
  if (managerName) {
    parties.push(
      invoiceParty("Project manager", managerName, invoiceManagerLines(input.projectManager, input.company.phone)),
    );
  }
  y = writeInvoiceParties(doc, parties, y + 25);

  y = pager.ensure(y + 29, 60);
  y = writeInvoiceTableHeader(doc, cols, y);
  const ensureRow = repeatingInvoiceTableEnsure(doc, pager.ensure, cols);
  const lines = [...input.lines].sort((a, b) => a.sortOrder - b.sortOrder);
  for (const line of lines) {
    y = ensureRow(y, 30);
    const unit = customerUnitLabel(line.unit || "");
    writeInvoiceMoneyCols(
      doc,
      cols,
      y,
      [paperQtyLabel(line.quantity), unit].filter(Boolean).join(" "),
      formatMoney(line.unitCost),
      formatMoney(invoiceLineAmount(line)),
    );
    y = writeFormattedText(doc, line.description, cols.descX, y, cols.descW, {
      fontSize: 10,
      lineHeight: 13,
      firstParagraphBold: true,
      color: INVOICE_INK,
      noteStyle: { fontSize: 9, lineHeight: 12, color: INVOICE_MUTED },
      ensure: ensureRow,
    });
    y -= 2;
    draw(doc, INVOICE_LINE);
    doc.setLineWidth(0.8);
    doc.line(PAPER_INSET, y, contentRight(doc), y);
    y += 20;
  }

  y = writeInvoiceTotals(
    doc,
    [
      ["Subtotal", formatMoney(total)],
      ["Payments received", formatMoney(paid)],
    ],
    {
      label: "Balance due",
      note: paperBalanceDueNote({ balance, total, dueAt: input.invoice.dueAt }),
      amount: formatMoney(balance),
    },
    y - 2,
    pager.ensure,
  );

  if (input.invoice.notes?.trim()) {
    y = pager.ensure(y + 20, 30);
    writeInvoiceLabel(doc, "Notes", PAPER_INSET, y);
    y += 14;
    y = writeParagraph(doc, input.invoice.notes, y, contentRight(doc) - PAPER_INSET, 9, pager.ensure);
  }

  y = writeInvoiceInfo(
    doc,
    {
      label: "Payment",
      lines: paperInvoicePaymentCopy({
        number: input.invoice.number,
        companyName: input.company.name,
        paymentNote: input.company.paymentNote,
      }),
    },
    { label: "Questions?", lines: paperInvoiceQuestionsCopy(input.projectManager, input.company) },
    y,
    pager.ensure,
  );

  const invoiceTerms = liveInvoiceTerms({
    invoice: input.invoice,
    companyDefault: companyInvoiceTermsFor(
      input.company,
      invoiceContractForDocument(input.company, input.invoice).id,
    ),
  });
  const paymentTerms = filledInvoiceTerms({
    template: invoiceTerms,
    invoice: input.invoice,
    lines: input.lines,
    payments: input.payments,
    customer: input.customer,
    company: input.company,
  });
  if (paymentTerms.trim()) {
    y = pager.addPage();
    doc.setFont("helvetica", "bold");
    doc.setFontSize(13);
    ink(doc, INVOICE_INK);
    doc.text("PAYMENT TERMS", PAPER_INSET, y);
    y += 18;
    writeTermsSections(doc, paymentTerms, y, pager);
  }

  stampInvoiceFooters(doc, input.company);
  return doc.output("blob");
}

export async function downloadInvoicePdf(
  input: Parameters<typeof buildInvoicePdf>[0] & { files?: InvoicePdfAttachment[] },
) {
  const invoicePdf = await buildInvoicePdf(input);
  const packed = await appendInvoiceAttachments(invoicePdf, input.files ?? []);
  downloadBlob(packed.blob, `${input.invoice.number}.pdf`);
  return packed.skipped;
}
