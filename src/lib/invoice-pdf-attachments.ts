import type { InvoiceFile } from "@/lib/types";

const LETTER_WIDTH = 612;
const LETTER_HEIGHT = 792;
const PAGE_MARGIN = 48;

export type InvoicePdfAttachment = {
  name: string;
  mimeType?: string | null;
  url?: string | null;
  bytes?: Uint8Array;
  createdAt?: string | null;
};

/** Files on this invoice, oldest first, so the PDF reads in the order they were attached. */
export function filesForInvoicePdf(
  files: Array<Pick<InvoiceFile, "invoiceId" | "name" | "mimeType" | "url" | "createdAt">> | null | undefined,
  invoiceId: string,
): InvoicePdfAttachment[] {
  return (files ?? [])
    .filter((file) => file.invoiceId === invoiceId)
    .map((file) => ({
      name: file.name,
      mimeType: file.mimeType,
      url: file.url,
      createdAt: file.createdAt,
    }))
    .sort((a, b) => (a.createdAt || "").localeCompare(b.createdAt || ""));
}

export function invoiceAttachmentSkipMessage(names: string[]) {
  const label = names.map((name) => name.trim() || "Attachment").filter(Boolean);
  if (label.length === 0) return "";
  if (label.length === 1) return `Could not add ${label[0]} to the PDF.`;
  return `Could not add ${label.slice(0, -1).join(", ")} and ${label[label.length - 1]} to the PDF.`;
}

/**
 * Places invoice attachments after the invoice pages.
 * PDFs keep their pages. Images become letter pages. Plain text is set in the same size.
 * Word, Excel, and zip files are reported as skipped.
 */
export async function appendInvoiceAttachments(
  invoicePdf: Blob,
  files: InvoicePdfAttachment[],
): Promise<{ blob: Blob; skipped: string[] }> {
  if (files.length === 0) return { blob: invoicePdf, skipped: [] };
  const ordered = files.map((file, index) => ({ file, index })).sort((a, b) => {
    const at = a.file.createdAt || "";
    const bt = b.file.createdAt || "";
    if (at && bt && at !== bt) return at.localeCompare(bt);
    return a.index - b.index;
  });
  try {
    const { PDFDocument, StandardFonts, rgb } = await import("pdf-lib");
    const merged = await PDFDocument.load(await invoicePdf.arrayBuffer());
    const skipped: string[] = [];
    for (const { file } of ordered) {
      const name = file.name.trim() || "Attachment";
      try {
        const bytes = await loadAttachmentBytes(file);
        if (!bytes || bytes.byteLength === 0) {
          skipped.push(name);
          continue;
        }
        const placed = await placeAttachment(merged, bytes, file, { StandardFonts, rgb });
        if (!placed) skipped.push(name);
      } catch {
        skipped.push(name);
      }
    }
    if (skipped.length === ordered.length) return { blob: invoicePdf, skipped };
    const saved = await merged.save();
    return { blob: new Blob([toArrayBuffer(saved)], { type: "application/pdf" }), skipped };
  } catch {
    return {
      blob: invoicePdf,
      skipped: ordered.map(({ file }) => file.name.trim() || "Attachment"),
    };
  }
}

async function loadAttachmentBytes(file: InvoicePdfAttachment) {
  if (file.bytes && file.bytes.byteLength > 0) return file.bytes;
  const url = file.url?.trim() || "";
  if (!url) return null;
  const response = await fetch(url, { credentials: "same-origin" });
  if (!response.ok) return null;
  return new Uint8Array(await response.arrayBuffer());
}

type PdfLib = Pick<typeof import("pdf-lib"), "StandardFonts" | "rgb">;

async function placeAttachment(
  merged: import("pdf-lib").PDFDocument,
  bytes: Uint8Array,
  file: InvoicePdfAttachment,
  fonts: PdfLib,
) {
  if (isPdf(bytes, file)) {
    const { PDFDocument } = await import("pdf-lib");
    const source = await PDFDocument.load(bytes, { ignoreEncryption: true });
    const indices = source.getPageIndices();
    if (indices.length === 0) return false;
    const pages = await merged.copyPages(source, indices);
    for (const page of pages) merged.addPage(page);
    return true;
  }
  const image = await embeddableImage(bytes, file);
  if (image) {
    const embedded =
      image.kind === "jpg" ? await merged.embedJpg(image.bytes) : await merged.embedPng(image.bytes);
    const page = merged.addPage([LETTER_WIDTH, LETTER_HEIGHT]);
    const maxW = LETTER_WIDTH - PAGE_MARGIN * 2;
    const maxH = LETTER_HEIGHT - PAGE_MARGIN * 2;
    const scale = Math.min(maxW / embedded.width, maxH / embedded.height);
    const width = embedded.width * scale;
    const height = embedded.height * scale;
    page.drawImage(embedded, {
      x: (LETTER_WIDTH - width) / 2,
      y: (LETTER_HEIGHT - height) / 2,
      width,
      height,
    });
    return true;
  }
  if (isPlainText(bytes, file)) {
    await drawTextAttachment(merged, bytes, file.name, fonts);
    return true;
  }
  return false;
}

async function embeddableImage(bytes: Uint8Array, file: InvoicePdfAttachment) {
  const kind = imageKind(bytes, file);
  if (!kind) return null;
  if (typeof document !== "undefined") {
    const png = await rasterToPng(bytes, file.mimeType || kind);
    if (png) return { bytes: png, kind: "png" as const };
  }
  if (kind === "png" || kind === "jpg") return { bytes, kind };
  return null;
}

async function rasterToPng(bytes: Uint8Array, mime: string) {
  if (typeof createImageBitmap !== "function" || typeof document === "undefined") return null;
  const blob = new Blob([toArrayBuffer(bytes)], { type: mime || "application/octet-stream" });
  const bitmap = await createImageBitmap(blob);
  try {
    const canvas = document.createElement("canvas");
    canvas.width = bitmap.width || 1;
    canvas.height = bitmap.height || 1;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.drawImage(bitmap, 0, 0);
    const png = await new Promise<Blob | null>((resolve) => canvas.toBlob((value) => resolve(value), "image/png"));
    if (!png) return null;
    return new Uint8Array(await png.arrayBuffer());
  } finally {
    bitmap.close();
  }
}

async function drawTextAttachment(
  merged: import("pdf-lib").PDFDocument,
  bytes: Uint8Array,
  name: string,
  fonts: PdfLib,
) {
  const font = await merged.embedFont(fonts.StandardFonts.Helvetica);
  const bold = await merged.embedFont(fonts.StandardFonts.HelveticaBold);
  const ink = fonts.rgb(0.11, 0.1, 0.09);
  const muted = fonts.rgb(0.44, 0.42, 0.39);
  const body = pdfSafe(new TextDecoder().decode(bytes));
  const title = pdfSafe(name.trim() || "Attachment");
  const maxW = LETTER_WIDTH - PAGE_MARGIN * 2;
  const lines = body.split(/\r?\n/).flatMap((line) => wrapLine(font, line, 10, maxW));
  const lineH = 13;
  let index = 0;
  const pageLines = Math.max(1, Math.floor((LETTER_HEIGHT - PAGE_MARGIN * 2 - 28) / lineH));
  do {
    const page = merged.addPage([LETTER_WIDTH, LETTER_HEIGHT]);
    page.drawText(title, { x: PAGE_MARGIN, y: LETTER_HEIGHT - PAGE_MARGIN, size: 12, font: bold, color: ink });
    let y = LETTER_HEIGHT - PAGE_MARGIN - 22;
    const slice = lines.slice(index, index + pageLines);
    if (slice.length === 0) {
      page.drawText("This file is empty.", { x: PAGE_MARGIN, y, size: 10, font, color: muted });
    }
    for (const line of slice) {
      page.drawText(line || " ", { x: PAGE_MARGIN, y, size: 10, font, color: ink });
      y -= lineH;
    }
    index += pageLines;
  } while (index < lines.length);
}

function wrapLine(font: { widthOfTextAtSize: (text: string, size: number) => number }, text: string, size: number, maxW: number) {
  const words = text.split(/\s+/).filter((word) => word.length > 0);
  if (words.length === 0) return [""];
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const pieces = font.widthOfTextAtSize(word, size) <= maxW ? [word] : breakWord(font, word, size, maxW);
    for (const piece of pieces) {
      const next = current ? `${current} ${piece}` : piece;
      if (font.widthOfTextAtSize(next, size) <= maxW) {
        current = next;
        continue;
      }
      if (current) lines.push(current);
      current = piece;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function breakWord(
  font: { widthOfTextAtSize: (text: string, size: number) => number },
  word: string,
  size: number,
  maxW: number,
) {
  const pieces: string[] = [];
  let chunk = "";
  for (const char of word) {
    const trial = chunk + char;
    if (chunk && font.widthOfTextAtSize(trial, size) > maxW) {
      pieces.push(chunk);
      chunk = char;
    } else {
      chunk = trial;
    }
  }
  if (chunk) pieces.push(chunk);
  return pieces;
}

function isPdf(bytes: Uint8Array, file: InvoicePdfAttachment) {
  if (isPng(bytes) || isJpeg(bytes) || isGif(bytes) || isWebp(bytes)) return false;
  if (bytes.length >= 4 && bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46) {
    return true;
  }
  const mime = (file.mimeType || "").toLowerCase();
  const name = file.name.toLowerCase();
  return mime === "application/pdf" || name.endsWith(".pdf");
}

function imageKind(bytes: Uint8Array, file: InvoicePdfAttachment): "png" | "jpg" | "gif" | "webp" | null {
  if (isPng(bytes)) return "png";
  if (isJpeg(bytes)) return "jpg";
  if (isGif(bytes)) return "gif";
  if (isWebp(bytes)) return "webp";
  const mime = (file.mimeType || "").toLowerCase();
  const name = file.name.toLowerCase();
  if (mime === "image/png" || name.endsWith(".png")) return "png";
  if (mime === "image/jpeg" || mime === "image/jpg" || /\.jpe?g$/.test(name)) return "jpg";
  if (mime === "image/gif" || name.endsWith(".gif")) return "gif";
  if (mime === "image/webp" || name.endsWith(".webp")) return "webp";
  return null;
}

function isPlainText(bytes: Uint8Array, file: InvoicePdfAttachment) {
  const mime = (file.mimeType || "").toLowerCase();
  const name = file.name.toLowerCase();
  const declared = mime.startsWith("text/") || mime === "application/csv" || /\.(txt|csv|md|log)$/.test(name);
  if (!declared) return false;
  const sample = bytes.subarray(0, 2000);
  let nuls = 0;
  for (const byte of sample) if (byte === 0) nuls += 1;
  return nuls < sample.length * 0.02;
}

function isPng(bytes: Uint8Array) {
  return bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
}

function isJpeg(bytes: Uint8Array) {
  return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
}

function isGif(bytes: Uint8Array) {
  return bytes.length >= 6 && bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46;
}

function isWebp(bytes: Uint8Array) {
  return (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  );
}

function pdfSafe(value: string) {
  return value
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/[^\t\n\r\u0020-\u007e\u00a0-\u00ff]/g, " ")
    .replace(/[\u0080-\u009f]/g, " ");
}

function toArrayBuffer(bytes: Uint8Array) {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}
