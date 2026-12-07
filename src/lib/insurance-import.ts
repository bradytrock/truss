/**
 * Import carrier estimate lines from CSV or Xactimate-style PDF text.
 * ESX binary files are not parsed here — they need the Xactimate Online API
 * (see xactimateEsxConfig / insurance panel empty state).
 */

import {
  emptyClaimLineItem,
  type ClaimLineItem,
  type ClaimLineSource,
} from "./insurance.ts";

function detectDelimiter(firstLine: string) {
  const tabs = (firstLine.match(/\t/g) ?? []).length;
  const semis = (firstLine.match(/;/g) ?? []).length;
  const commas = (firstLine.match(/,/g) ?? []).length;
  if (tabs > commas && tabs > semis) return "\t";
  if (semis > commas) return ";";
  return ",";
}

/** Local CSV/TSV splitter so unit tests do not need the @/ path alias. */
function parseDelimited(text: string, delimiter?: string): string[][] {
  const src = text.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  if (!src.trim()) return [];
  const firstLine = src.split("\n")[0] ?? "";
  const sep = delimiter ?? detectDelimiter(firstLine);
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let i = 0;
  let inQuotes = false;
  while (i < src.length) {
    const char = src[i] ?? "";
    if (inQuotes) {
      if (char === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i += 2;
          continue;
        }
        inQuotes = false;
        i += 1;
        continue;
      }
      field += char;
      i += 1;
      continue;
    }
    if (char === '"') {
      inQuotes = true;
      i += 1;
      continue;
    }
    if (char === sep) {
      row.push(field);
      field = "";
      i += 1;
      continue;
    }
    if (char === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
      i += 1;
      continue;
    }
    field += char;
    i += 1;
  }
  if (inQuotes) throw new Error("The file has a quote that never closes. Save again as CSV.");
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((entry) => entry.some((cell) => cell.trim()));
}

export type InsuranceImportIssue = {
  line: number;
  message: string;
};

export type InsuranceImportPreview = {
  lines: ClaimLineItem[];
  issues: InsuranceImportIssue[];
  source: ClaimLineSource;
  totals: { rcv: number; acv: number; depreciation: number };
};

export const INSURANCE_CSV_HEADERS = [
  "cat",
  "sel",
  "description",
  "quantity",
  "unit",
  "unit_price",
  "rcv",
  "acv",
  "depreciation",
  "section",
  "activity",
  "notes",
] as const;

export const INSURANCE_CSV_TEMPLATE = `${INSURANCE_CSV_HEADERS.join(",")}
RFG,240,Remove laminate composition shingles,28,SQ,85,2380,1900,480,Roof,R,
RFG,300S,Laminate composition shingles - r&r,28,SQ,425,11900,9520,2380,Roof,&,
RFG,RIDGC,Ridge cap - composition,86,LF,8.5,731,585,146,Roof,+,
`;

/** Env keys Brady must set on the host before .esx can be decoded. */
export const XACTIMATE_ESX_ENV_KEYS = [
  "XACTIMATE_API_KEY",
  "XACTIMATE_INSTANCE_URL",
] as const;

export function xactimateEsxConfigured(env: NodeJS.ProcessEnv | Record<string, string | undefined> = process.env) {
  return XACTIMATE_ESX_ENV_KEYS.every((key) => Boolean(String(env[key] ?? "").trim()));
}

export function xactimateEsxEmptyState() {
  return {
    title: "Xactimate .esx needs Verisk credentials",
    description:
      "ESX files are encrypted Xactimate projects. Truss will not invent line items from them. Set XACTIMATE_API_KEY and XACTIMATE_INSTANCE_URL on the host (Xactimate Online / Verisk API), or import a CSV / Xactimate PDF printout instead.",
    credentials: [...XACTIMATE_ESX_ENV_KEYS],
  };
}

function normalizeHeader(value: string) {
  return value.trim().toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function money(raw: string) {
  const trimmed = raw.trim().replace(/[$,]/g, "");
  if (!trimmed) return 0;
  const amount = Number(trimmed);
  return Number.isFinite(amount) ? Math.round(amount * 100) / 100 : NaN;
}

function qty(raw: string) {
  const trimmed = raw.trim().replace(/,/g, "");
  if (!trimmed) return 0;
  const amount = Number(trimmed);
  return Number.isFinite(amount) ? amount : NaN;
}

function columnIndex(headers: string[], aliases: Set<string>) {
  for (let i = 0; i < headers.length; i += 1) {
    if (aliases.has(headers[i] ?? "")) return i;
  }
  return -1;
}

function cell(row: string[], index: number) {
  return index >= 0 ? (row[index] ?? "").trim() : "";
}

const CAT_HEADERS = new Set(["cat", "category", "component code", "component"]);
const SEL_HEADERS = new Set(["sel", "selector", "selector code", "item code", "code"]);
const DESC_HEADERS = new Set(["description", "desc", "item description", "line description", "item"]);
const QTY_HEADERS = new Set(["quantity", "qty", "calc", "calculation"]);
const UNIT_HEADERS = new Set(["unit", "uom", "unit of measure"]);
const PRICE_HEADERS = new Set(["unit price", "unitprice", "price", "rate"]);
const RCV_HEADERS = new Set(["rcv", "replacement", "replacement cost", "total", "amount"]);
const ACV_HEADERS = new Set(["acv", "actual cash", "actual cash value"]);
const DEP_HEADERS = new Set(["depreciation", "dep", "deprec"]);
const SECTION_HEADERS = new Set(["section", "room", "area", "folder"]);
const ACTIVITY_HEADERS = new Set(["activity", "act", "action"]);
const NOTES_HEADERS = new Set(["notes", "note", "f9", "f9 note"]);

function lineFromCells(
  input: {
    cat: string;
    sel: string;
    description: string;
    quantity: number;
    unit: string;
    unitPrice: number;
    rcv: number;
    acv: number;
    depreciation: number;
    section: string;
    activity: string;
    notes: string;
  },
  source: ClaimLineSource,
  idFactory: () => string,
): ClaimLineItem | null {
  const description = input.description.trim();
  const cat = input.cat.trim().toUpperCase();
  const sel = input.sel.trim();
  if (!description && !cat && !sel) return null;
  const quantity = Number.isFinite(input.quantity) ? input.quantity : 0;
  const unitPrice = Number.isFinite(input.unitPrice) ? input.unitPrice : 0;
  let rcv = Number.isFinite(input.rcv) ? input.rcv : 0;
  if (!rcv && quantity && unitPrice) {
    rcv = Math.round(quantity * unitPrice * 100) / 100;
  }
  let acv = Number.isFinite(input.acv) ? input.acv : 0;
  let depreciation = Number.isFinite(input.depreciation) ? input.depreciation : 0;
  if (!acv && rcv && depreciation) acv = Math.round((rcv - depreciation) * 100) / 100;
  if (!depreciation && rcv && acv && rcv >= acv) depreciation = Math.round((rcv - acv) * 100) / 100;
  if (!acv && rcv) acv = rcv;
  return {
    ...emptyClaimLineItem(idFactory()),
    cat,
    sel,
    description: description || [cat, sel].filter(Boolean).join("|"),
    quantity,
    unit: input.unit.trim() || "EA",
    unitPrice,
    rcv,
    acv,
    depreciation,
    section: input.section.trim() || "General",
    activity: input.activity.trim() || "+",
    notes: input.notes.trim(),
    source,
  };
}

/** Parse a structured CSV / TSV export (or our template) into claim line items. */
export function parseInsuranceEstimateCsv(
  text: string,
  options?: { idFactory?: () => string; source?: ClaimLineSource },
): InsuranceImportPreview {
  const idFactory = options?.idFactory ?? (() => crypto.randomUUID());
  const source = options?.source ?? "csv";
  const issues: InsuranceImportIssue[] = [];
  let rows: string[][];
  try {
    rows = parseDelimited(text);
  } catch (error) {
    return {
      lines: [],
      issues: [{ line: 1, message: error instanceof Error ? error.message : "Could not read that CSV." }],
      source,
      totals: { rcv: 0, acv: 0, depreciation: 0 },
    };
  }
  if (rows.length === 0) {
    return { lines: [], issues: [{ line: 1, message: "The file is empty." }], source, totals: { rcv: 0, acv: 0, depreciation: 0 } };
  }

  const headers = (rows[0] ?? []).map(normalizeHeader);
  const looksLikeHeader =
    columnIndex(headers, DESC_HEADERS) >= 0 ||
    columnIndex(headers, CAT_HEADERS) >= 0 ||
    columnIndex(headers, RCV_HEADERS) >= 0;
  const dataRows = looksLikeHeader ? rows.slice(1) : rows;
  const headerRow = looksLikeHeader ? headers : INSURANCE_CSV_HEADERS.map((h) => normalizeHeader(h));

  const catIdx = columnIndex(headerRow, CAT_HEADERS);
  const selIdx = columnIndex(headerRow, SEL_HEADERS);
  const descIdx = columnIndex(headerRow, DESC_HEADERS);
  const qtyIdx = columnIndex(headerRow, QTY_HEADERS);
  const unitIdx = columnIndex(headerRow, UNIT_HEADERS);
  const priceIdx = columnIndex(headerRow, PRICE_HEADERS);
  const rcvIdx = columnIndex(headerRow, RCV_HEADERS);
  const acvIdx = columnIndex(headerRow, ACV_HEADERS);
  const depIdx = columnIndex(headerRow, DEP_HEADERS);
  const sectionIdx = columnIndex(headerRow, SECTION_HEADERS);
  const activityIdx = columnIndex(headerRow, ACTIVITY_HEADERS);
  const notesIdx = columnIndex(headerRow, NOTES_HEADERS);

  if (descIdx < 0 && catIdx < 0) {
    issues.push({
      line: 1,
      message: "Need a description or cat column. Use the CSV template from the Insurance tab.",
    });
  }

  const lines: ClaimLineItem[] = [];
  dataRows.forEach((row, index) => {
    const lineNo = (looksLikeHeader ? index + 2 : index + 1);
    const quantity = qty(cell(row, qtyIdx));
    const unitPrice = money(cell(row, priceIdx));
    const rcv = money(cell(row, rcvIdx));
    const acv = money(cell(row, acvIdx));
    const depreciation = money(cell(row, depIdx));
    if ([quantity, unitPrice, rcv, acv, depreciation].some((value) => Number.isNaN(value))) {
      issues.push({ line: lineNo, message: "A number on this row is not valid." });
      return;
    }
    const parsed = lineFromCells(
      {
        cat: cell(row, catIdx),
        sel: cell(row, selIdx),
        description: cell(row, descIdx),
        quantity,
        unit: cell(row, unitIdx),
        unitPrice,
        rcv,
        acv,
        depreciation,
        section: cell(row, sectionIdx),
        activity: cell(row, activityIdx),
        notes: cell(row, notesIdx),
      },
      source,
      idFactory,
    );
    if (!parsed) {
      issues.push({ line: lineNo, message: "Skipped an empty row." });
      return;
    }
    lines.push(parsed);
  });

  const totals = lines.reduce(
    (sum, line) => ({
      rcv: sum.rcv + line.rcv,
      acv: sum.acv + line.acv,
      depreciation: sum.depreciation + line.depreciation,
    }),
    { rcv: 0, acv: 0, depreciation: 0 },
  );
  return { lines, issues, source, totals };
}

/**
 * Best-effort parse of a Xactimate / Symbility PDF printout's extracted text.
 * Looks for cat|sel codes and trailing money columns; never invents prices from ESX.
 */
export function parseInsuranceEstimatePdfText(
  text: string,
  options?: { idFactory?: () => string },
): InsuranceImportPreview {
  const idFactory = options?.idFactory ?? (() => crypto.randomUUID());
  const issues: InsuranceImportIssue[] = [];
  const lines: ClaimLineItem[] = [];
  const src = text.replace(/\r\n/g, "\n");
  if (!src.trim()) {
    return {
      lines: [],
      issues: [{ line: 1, message: "No text could be read from that PDF." }],
      source: "pdf",
      totals: { rcv: 0, acv: 0, depreciation: 0 },
    };
  }

  // CAT|SEL  description ... qty unit  unitPrice  rcv  (optional acv / dep)
  const codeLine =
    /(?:^|\n)\s*([A-Z]{2,5})\s*[|\/]\s*([A-Z0-9.<>=&\-\/]+)\s+(.+?)\s+([\d,.]+)\s+([A-Z]{1,4})\s+([\d,.]+)\s+([\d,.]+)(?:\s+([\d,.]+))?(?:\s+([\d,.]+))?/gi;

  let match: RegExpExecArray | null;
  let lineNo = 0;
  while ((match = codeLine.exec(src)) !== null) {
    lineNo += 1;
    const quantity = qty(match[4] ?? "");
    const unitPrice = money(match[6] ?? "");
    const rcv = money(match[7] ?? "");
    const acv = money(match[8] ?? "");
    const depreciation = money(match[9] ?? "");
    if ([quantity, unitPrice, rcv].some((value) => Number.isNaN(value))) {
      issues.push({ line: lineNo, message: "Could not read numbers on a CAT|SEL row." });
      continue;
    }
    const parsed = lineFromCells(
      {
        cat: match[1] ?? "",
        sel: match[2] ?? "",
        description: (match[3] ?? "").replace(/\s+/g, " ").trim(),
        quantity,
        unit: match[5] ?? "EA",
        unitPrice,
        rcv,
        acv: Number.isNaN(acv) ? 0 : acv,
        depreciation: Number.isNaN(depreciation) ? 0 : depreciation,
        section: "",
        activity: "+",
        notes: "",
      },
      "pdf",
      idFactory,
    );
    if (parsed) lines.push(parsed);
  }

  // Fallback: description  qty  unit  amount (no codes) under a "Line Item" / "Coverage" block
  if (lines.length === 0) {
    const loose =
      /(?:^|\n)\s*([A-Za-z][A-Za-z0-9 .,\-\/()]{8,80}?)\s+([\d,.]+)\s+(SQ|SF|LF|EA|SY|CF)\s+\$?\s*([\d,.]+)/gi;
    while ((match = loose.exec(src)) !== null) {
      lineNo += 1;
      const quantity = qty(match[2] ?? "");
      const rcv = money(match[4] ?? "");
      if ([quantity, rcv].some((value) => Number.isNaN(value))) continue;
      const unitPrice = quantity ? Math.round((rcv / quantity) * 100) / 100 : rcv;
      const parsed = lineFromCells(
        {
          cat: "",
          sel: "",
          description: (match[1] ?? "").trim(),
          quantity,
          unit: match[3] ?? "EA",
          unitPrice,
          rcv,
          acv: 0,
          depreciation: 0,
          section: "",
          activity: "+",
          notes: "",
        },
        "pdf",
        idFactory,
      );
      if (parsed) lines.push(parsed);
    }
  }

  if (lines.length === 0) {
    issues.push({
      line: 1,
      message:
        "No line items found. Export a CSV from Xactimate, or use a digital PDF that prints CAT|SEL codes and amounts.",
    });
  }

  const totals = lines.reduce(
    (sum, line) => ({
      rcv: sum.rcv + line.rcv,
      acv: sum.acv + line.acv,
      depreciation: sum.depreciation + line.depreciation,
    }),
    { rcv: 0, acv: 0, depreciation: 0 },
  );
  return { lines, issues, source: "pdf", totals };
}

export function isEsxFileName(name: string) {
  return /\.esx$/i.test(name.trim());
}

export function isCsvFileName(name: string) {
  return /\.(csv|tsv|txt)$/i.test(name.trim());
}

export function isPdfFileName(name: string) {
  return /\.pdf$/i.test(name.trim());
}
