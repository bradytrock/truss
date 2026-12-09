import { formatMoney } from "@/lib/format";
import {
  closeoutJobTypeLabel,
  joistInvoiceFilename,
  type CloseoutJobType,
  type PricedCloseoutAdjustment,
} from "@/lib/closeout-submit";

type Doc = {
  setFont: (face: string, style?: string) => void;
  setFontSize: (size: number) => void;
  setTextColor: (r: number, g?: number, b?: number) => void;
  text: (text: string | string[], x: number, y: number, options?: { align?: "left" | "right" | "center" }) => void;
  splitTextToSize: (text: string, width: number) => string[];
  line: (x1: number, y1: number, x2: number, y2: number) => void;
  output: (type: "blob") => Blob;
  internal: { pageSize: { getWidth: () => number; getHeight: () => number } };
};

export type JoistInvoicePdfInput = {
  companyName: string;
  jobCode: string;
  clientName: string;
  address: string;
  projectManager: string;
  jobType: CloseoutJobType;
  zsow: number;
  lines: PricedCloseoutAdjustment[];
  finalAmount: number;
};

const INK = { r: 28, g: 28, b: 28 };
const MUTED = { r: 110, g: 110, b: 110 };
const RED = { r: 196, g: 18, b: 28 };

function pdfSafe(value: string) {
  return String(value ?? "")
    .replace(/\u2022/g, "-")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/\u2212/g, "-")
    .replace(/\u2026/g, "...")
    .replace(/\u00A0/g, " ")
    .replace(/[^\u0000-\u00FF]/g, "");
}

async function createDoc() {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "pt", format: "letter" });
  const rawText = doc.text.bind(doc);
  const rawSplit = doc.splitTextToSize.bind(doc);
  doc.text = ((text: string | string[], x: number, y: number, options?: { align?: "left" | "right" | "center" }) => {
    if (Array.isArray(text)) return rawText(text.map((line) => pdfSafe(line)), x, y, options);
    return rawText(pdfSafe(text), x, y, options);
  }) as typeof doc.text;
  doc.splitTextToSize = ((text: string, size: number) => rawSplit(pdfSafe(text), size)) as typeof doc.splitTextToSize;
  return doc as unknown as Doc;
}

function signedAmount(line: PricedCloseoutAdjustment) {
  const formatted = formatMoney(line.amount);
  return line.kind === "deduction" ? `-${formatted}` : `+${formatted}`;
}

/** Adjustment invoice saved on the job when a closeout is sent. */
export async function buildJoistInvoicePdf(input: JoistInvoicePdfInput) {
  const doc = await createDoc();
  const width = doc.internal.pageSize.getWidth();
  const left = 48;
  const right = width - 48;
  let y = 56;

  doc.setFont("times", "bold");
  doc.setFontSize(11);
  doc.setTextColor(RED.r, RED.g, RED.b);
  doc.text((input.companyName || "Invoice").toUpperCase(), left, y);
  y += 28;
  doc.setTextColor(INK.r, INK.g, INK.b);
  doc.setFontSize(22);
  doc.text("Joist invoice", left, y);
  y += 18;
  doc.setFont("times", "normal");
  doc.setFontSize(11);
  doc.setTextColor(MUTED.r, MUTED.g, MUTED.b);
  doc.text("Adjustments from the signed contract, for accounting.", left, y);
  y += 28;

  const meta = [
    ["Job", input.jobCode || "—"],
    ["Client", input.clientName || "—"],
    ["Address", input.address || "—"],
    ["Project manager", input.projectManager || "—"],
    ["Job type", closeoutJobTypeLabel(input.jobType)],
  ];
  for (const [label, value] of meta) {
    doc.setFont("times", "bold");
    doc.setFontSize(10);
    doc.setTextColor(MUTED.r, MUTED.g, MUTED.b);
    doc.text(label, left, y);
    doc.setFont("times", "normal");
    doc.setTextColor(INK.r, INK.g, INK.b);
    const wrapped = doc.splitTextToSize(value, right - left - 120);
    doc.text(wrapped, left + 120, y);
    y += Math.max(16, wrapped.length * 14);
  }

  y += 10;
  doc.line(left, y, right, y);
  y += 22;
  doc.setFont("times", "bold");
  doc.setFontSize(12);
  doc.text("ZSOW (contract amount)", left, y);
  doc.text(formatMoney(input.zsow), right, y, { align: "right" });
  y += 22;

  doc.setFontSize(10);
  doc.setTextColor(MUTED.r, MUTED.g, MUTED.b);
  doc.text("Type", left, y);
  doc.text("Description", left + 90, y);
  doc.text("Amount", right, y, { align: "right" });
  y += 8;
  doc.line(left, y, right, y);
  y += 16;

  doc.setFont("times", "normal");
  doc.setTextColor(INK.r, INK.g, INK.b);
  if (input.lines.length === 0) {
    doc.setTextColor(MUTED.r, MUTED.g, MUTED.b);
    doc.text("No additions or deductions.", left, y);
    y += 18;
  } else {
    for (const line of input.lines) {
      const description = doc.splitTextToSize(line.description, right - left - 180);
      doc.setTextColor(INK.r, INK.g, INK.b);
      doc.text(line.kind === "deduction" ? "Deduction" : "Addition", left, y);
      doc.text(description, left + 90, y);
      doc.text(signedAmount(line), right, y, { align: "right" });
      y += Math.max(16, description.length * 14);
    }
  }

  y += 6;
  doc.line(left, y, right, y);
  y += 20;
  doc.setFont("times", "bold");
  doc.setFontSize(13);
  doc.setTextColor(INK.r, INK.g, INK.b);
  doc.text("Final amount to collect", left, y);
  doc.text(formatMoney(input.finalAmount), right, y, { align: "right" });
  y += 28;
  doc.setFont("times", "normal");
  doc.setFontSize(10);
  doc.setTextColor(MUTED.r, MUTED.g, MUTED.b);
  const note = doc.splitTextToSize(
    "Deductions are work subcontracted to the homeowner. This invoice is filed on the job. No separate upload is required.",
    right - left,
  );
  doc.text(note, left, y);

  return {
    blob: doc.output("blob"),
    name: joistInvoiceFilename(input.jobCode),
  };
}
