import type { Expense, JobFile, QbSyncStatus } from "@/lib/types";

export type JobFilesFilter = "all" | "measurements" | "uploads" | "bills" | "pages";

export const JOB_FILES_FILTERS: Array<{ id: JobFilesFilter; label: string }> = [
  { id: "all", label: "All" },
  { id: "measurements", label: "Measurements" },
  { id: "uploads", label: "Uploads" },
  { id: "bills", label: "Vendor bills" },
  { id: "pages", label: "Pages" },
];

/** Short extension-style label for the file chip (PDF, JPG, XLSX…). */
export function fileExtensionLabel(file: Pick<JobFile, "name" | "mimeType">) {
  const fromName = file.name.match(/\.([a-z0-9]{1,5})$/i)?.[1];
  if (fromName) return fromName.toUpperCase();
  const mime = file.mimeType.toLowerCase();
  if (mime === "application/pdf") return "PDF";
  if (mime.startsWith("image/")) return mime.slice(6).toUpperCase().slice(0, 4);
  if (mime.includes("spreadsheet") || mime.includes("excel")) return "XLS";
  if (mime.includes("word")) return "DOC";
  return "FILE";
}

/**
 * What kind of document an upload is, read from its name and type.
 * Job files have no stored category, so this is the best label we can give the Type column.
 */
export function fileTypeLabel(file: Pick<JobFile, "name" | "mimeType">) {
  const name = file.name.toLowerCase();
  const mime = file.mimeType.toLowerCase();
  if (/\beagle\s*view\b|eagleview/.test(name)) return "EagleView report";
  if (/\broof[-\s]?measure/.test(name)) return "Roof measurement";
  if (/\b(sow|tsow|scope of work|scope)\b/.test(name)) return "Scope of work";
  if (/\bwarranty\b/.test(name)) return "Warranty";
  if (/\b(certificate|completion)\b/.test(name)) return "Certificate";
  if (/\b(contract|agreement|proposal|estimate)\b/.test(name)) return "Contract";
  if (/\b(invoice|receipt|bill)\b/.test(name)) return "Receipt";
  if (/\b(claim|adjuster|insurance|policy)\b/.test(name)) return "Insurance";
  if (/\b(permit)\b/.test(name)) return "Permit";
  if (/\b(plan|drawing|blueprint|sketch)\b/.test(name)) return "Plans";
  if (mime.startsWith("image/")) return "Photo";
  if (mime.startsWith("video/")) return "Video";
  if (mime.includes("spreadsheet") || mime.includes("excel") || /\.(xlsx|xls|csv)$/.test(name)) return "Spreadsheet";
  if (mime.includes("zip") || mime.includes("compressed")) return "Archive";
  if (mime === "application/pdf" || name.endsWith(".pdf")) return "PDF";
  return "Document";
}

const VENDOR_SUFFIXES = new Set([
  "llc", "inc", "co", "corp", "corporation", "company", "ltd", "limited", "lp", "llp", "pllc", "pc", "the",
]);

/**
 * Collapse a vendor name so near-duplicates ("David's Remodeling LLC" / "Davids Remodeling",
 * "Roll-Off" / "Rolloff") compare equal. Anything after a DBA marker is used as the trade name,
 * since that is what shows on bills.
 */
export function vendorKey(name: string) {
  let value = name.toLowerCase().replace(/[’'`]/g, "");
  const dba = value.match(/\b(?:dba|d\/b\/a)\b\.?\s*(.+)$/);
  if (dba?.[1]) value = dba[1];
  const words = value
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .filter((word) => !VENDOR_SUFFIXES.has(word));
  return words.join("");
}

export type VendorGroup = {
  vendor: string;
  key: string;
  expenses: Expense[];
  total: number;
  synced: number;
  /** Vendor name of a differently-spelled group that looks like the same vendor. */
  similarTo: string | null;
};

export function groupExpensesByVendor(expenses: Expense[]): VendorGroup[] {
  const byName = new Map<string, Expense[]>();
  for (const expense of expenses) {
    const vendor = expense.vendor.trim() || "Unknown vendor";
    const list = byName.get(vendor) ?? [];
    list.push(expense);
    byName.set(vendor, list);
  }
  const groups: VendorGroup[] = Array.from(byName.entries()).map(([vendor, list]) => ({
    vendor,
    key: vendorKey(vendor),
    expenses: [...list].sort((a, b) => b.incurredAt.localeCompare(a.incurredAt)),
    total: list.reduce((sum, expense) => sum + expense.amount, 0),
    synced: list.filter((expense) => expense.qbStatus === "entered").length,
    similarTo: null,
  }));
  groups.sort((a, b) => b.expenses.length - a.expenses.length || b.total - a.total || a.vendor.localeCompare(b.vendor));

  // The biggest group with a given key is the canonical spelling; the rest point at it.
  const canonical = new Map<string, string>();
  for (const group of groups) {
    if (!group.key) continue;
    if (!canonical.has(group.key)) canonical.set(group.key, group.vendor);
    else group.similarTo = canonical.get(group.key) ?? null;
  }
  return groups;
}

export type QbSummary = {
  total: number;
  entered: number;
  needsReview: number;
  errors: number;
  label: string;
  tone: "done" | "quiet" | "danger";
};

export function qbSummary(statuses: QbSyncStatus[]): QbSummary {
  const total = statuses.length;
  const entered = statuses.filter((status) => status === "entered").length;
  const errors = statuses.filter((status) => status === "error").length;
  const needsReview = statuses.filter((status) => status === "not_in_qb" || status === "returned").length;
  if (total === 0) return { total, entered, needsReview, errors, label: "Nothing synced yet", tone: "quiet" };
  if (errors > 0) {
    return {
      total, entered, needsReview, errors,
      label: `${errors} rejected by QuickBooks`,
      tone: "danger",
    };
  }
  if (entered === total) {
    return { total, entered, needsReview, errors, label: `All ${total} in QuickBooks`, tone: "done" };
  }
  return { total, entered, needsReview, errors, label: `${entered} of ${total} in QuickBooks`, tone: "quiet" };
}

/** Case-insensitive "does this text mention the query" used by the Files search box. */
export function matchesSearch(query: string, ...fields: Array<string | null | undefined>) {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  return fields.some((field) => (field ?? "").toLowerCase().includes(needle));
}
