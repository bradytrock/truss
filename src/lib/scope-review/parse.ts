import type { ClaimLineItem } from "../insurance.ts";
import type { CarrierScopeLine } from "./types.ts";

function money(value: unknown) {
  if (typeof value === "number" && Number.isFinite(value)) return Math.round(value * 100) / 100;
  if (typeof value === "string" && value.trim()) {
    const amount = Number(value.replace(/[$,]/g, ""));
    return Number.isFinite(amount) ? Math.round(amount * 100) / 100 : null;
  }
  return null;
}

function text(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

function asOp(description: string, unit: string) {
  const hay = `${description} ${unit}`.toLowerCase();
  return /overhead|o\s*&\s*p|profit/.test(hay) && (unit.trim() === "%" || /overhead|profit/.test(description.toLowerCase()));
}

export function parseCarrierScopeLines(value: unknown, idFactory?: () => string): CarrierScopeLine[] {
  const ids = idFactory ?? (() => `line_${Math.random().toString(36).slice(2, 10)}`);
  if (!Array.isArray(value)) return [];
  const lines: CarrierScopeLine[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const row = item as Record<string, unknown>;
    const description = text(row.description);
    const code = text(row.code) || [text(row.cat), text(row.sel)].filter(Boolean).join("|");
    if (!description && !code) continue;
    const quantity = money(row.quantity) ?? 0;
    const unit = text(row.unit) || "EA";
    const unitPrice = money(row.unitPrice ?? row.unit_price);
    const rcv = money(row.rcv) ?? 0;
    const acv = money(row.acv) ?? 0;
    const depreciation = money(row.depreciation) ?? Math.max(0, Math.round((rcv - acv) * 100) / 100);
    const total = money(row.total) ?? (unitPrice != null ? Math.round(quantity * unitPrice * 100) / 100 : rcv || null);
    lines.push({
      id: text(row.id) || ids(),
      code,
      description: description || code,
      quantity,
      unit,
      unitPrice,
      total,
      rcv,
      acv,
      depreciation,
      op: row.op === true || asOp(description, unit),
    });
  }
  return lines;
}

export function carrierLinesToClaimItems(lines: CarrierScopeLine[], idFactory?: () => string): ClaimLineItem[] {
  const ids = idFactory ?? (() => `cl_${Math.random().toString(36).slice(2, 10)}`);
  return lines.map((line) => {
    const [cat, sel] = line.code.includes("|") ? line.code.split("|") : [line.code, ""];
    return {
      id: ids(),
      cat: cat ?? "",
      sel: sel ?? "",
      description: line.description,
      quantity: line.quantity,
      unit: line.unit,
      unitPrice: line.unitPrice ?? 0,
      rcv: line.rcv || line.total || 0,
      acv: line.acv,
      depreciation: line.depreciation,
      section: line.op ? "O&P" : "Roof",
      activity: "+",
      notes: "",
      source: "pdf" as const,
      supplementId: null,
    };
  });
}

export function claimItemsToCarrierLines(items: ClaimLineItem[]): CarrierScopeLine[] {
  return items
    .filter((item) => !item.supplementId)
    .map((item) => ({
      id: item.id,
      code: [item.cat, item.sel].filter(Boolean).join("|"),
      description: item.description,
      quantity: item.quantity,
      unit: item.unit,
      unitPrice: item.unitPrice > 0 ? item.unitPrice : null,
      total: item.rcv > 0 ? item.rcv : null,
      rcv: item.rcv,
      acv: item.acv,
      depreciation: item.depreciation,
      op: /overhead|o\s*&\s*p/i.test(item.description),
    }));
}
