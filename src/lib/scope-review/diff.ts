import type {
  CarrierScopeLine,
  GapFlag,
  GapSummary,
  PriceSource,
  ScopeGap,
  ScopeRule,
  ShouldBeLine,
} from "./types.ts";

/**
 * Prices come from the carrier's own unit price on a matching line, or from the
 * company price stored on the rule. This module does not read or bundle a
 * Xactimate price list.
 */
export function priceQuantity(input: {
  quantity: number;
  carrierUnitPrice: number | null;
  companyPrice: number | null;
  allowCarrierPrice: boolean;
}): { unitPrice: number | null; priceSource: PriceSource; amount: number | null } {
  const qty = Number.isFinite(input.quantity) ? input.quantity : 0;
  if (qty <= 0) return { unitPrice: null, priceSource: "blank", amount: 0 };
  if (input.allowCarrierPrice && input.carrierUnitPrice != null && input.carrierUnitPrice > 0) {
    return {
      unitPrice: roundMoney(input.carrierUnitPrice),
      priceSource: "carrier",
      amount: roundMoney(qty * input.carrierUnitPrice),
    };
  }
  if (input.companyPrice != null && input.companyPrice > 0) {
    return {
      unitPrice: roundMoney(input.companyPrice),
      priceSource: "company",
      amount: roundMoney(qty * input.companyPrice),
    };
  }
  return { unitPrice: null, priceSource: "blank", amount: null };
}

export function canonicalUnit(unit: string) {
  const token = unit.trim().toLowerCase().replace(/[^a-z#]+/g, "");
  if (token === "sq" || token === "sqs" || token === "square" || token === "squares") return "SQ";
  if (token === "lf" || token === "lnft" || token === "ft" || token === "feet" || token === "foot") return "LF";
  if (token === "sf" || token === "sqft" || token === "sqfeet") return "SF";
  if (token === "ea" || token === "each" || token === "pc" || token === "pcs") return "EA";
  if (token === "%" || token === "percent" || token === "pct") return "%";
  return unit.trim().toUpperCase();
}

export function unitsCompatible(left: string, right: string) {
  return canonicalUnit(left) === canonicalUnit(right);
}

function roundMoney(value: number) {
  return Math.round(value * 100) / 100;
}

function norm(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function tolerance(should: number) {
  return Math.max(0.05, Math.abs(should) * 0.01);
}

function isOpLine(line: CarrierScopeLine) {
  if (line.op) return true;
  const text = norm(line.description);
  const unit = canonicalUnit(line.unit);
  return unit === "%" && /overhead|profit|o p/.test(text);
}

export function scoreRuleLine(rule: Pick<ScopeRule, "key" | "code" | "matchHints">, line: CarrierScopeLine) {
  if (rule.key === "overhead_profit") {
    return isOpLine(line) ? 8 : 0;
  }
  if (isOpLine(line)) return 0;
  const hay = norm(`${line.code} ${line.description}`);
  let score = 0;
  const code = norm(rule.code);
  if (code && norm(line.code) === code) score += 8;
  else if (code && hay.includes(code.replace(/\|/g, " "))) score += 4;
  for (const hint of rule.matchHints) {
    const token = norm(hint);
    if (token && hay.includes(token)) score += token.length >= 8 ? 4 : 2;
  }
  if (rule.key === "field_shingles" && /remove|tear/.test(hay)) score -= 6;
  if (rule.key === "tear_off" && /remove|tear/.test(hay)) score += 4;
  if (rule.key === "ice_water_valleys" && hay.includes("valley")) score += 4;
  if (rule.key === "ice_water_eaves" && hay.includes("valley")) score -= 4;
  if (rule.key === "ice_water_eaves" && /eave/.test(hay)) score += 3;
  if (rule.key === "counter_flashing" && hay.includes("step")) score -= 5;
  if (rule.key === "step_flashing" && hay.includes("step")) score += 3;
  if (rule.key === "ridge_cap" && hay.includes("ridge vent")) score -= 6;
  if (rule.key === "ridge_vent" && hay.includes("ridge vent")) score += 4;
  if (rule.key === "solar_panels" && hay.includes("solar") && !hay.includes("panel") && hay.includes("tube")) score -= 3;
  return score;
}

/** One carrier line per rule. Highest score wins, and a line is used once. */
export function matchCarrierLines(rules: Array<Pick<ScopeRule, "key" | "code" | "matchHints">>, lines: CarrierScopeLine[]) {
  const pairs: Array<{ key: string; index: number; score: number }> = [];
  rules.forEach((rule) => {
    lines.forEach((line, index) => {
      const score = scoreRuleLine(rule, line);
      if (score >= 3) pairs.push({ key: rule.key, index, score });
    });
  });
  pairs.sort((a, b) => b.score - a.score || a.index - b.index);
  const byRule = new Map<string, CarrierScopeLine>();
  const used = new Set<number>();
  for (const pair of pairs) {
    if (byRule.has(pair.key) || used.has(pair.index)) continue;
    const line = lines[pair.index];
    if (!line) continue;
    byRule.set(pair.key, line);
    used.add(pair.index);
  }
  return byRule;
}

function wrongMaterial(line: ShouldBeLine, carrier: CarrierScopeLine) {
  if (!line.rejectTerms.length && !line.expectedMaterial) return false;
  const hay = norm(`${carrier.code} ${carrier.description}`);
  const rejected = line.rejectTerms.some((term) => hay.includes(norm(term)));
  if (!rejected) return false;
  if (line.expectedMaterial && hay.includes(norm(line.expectedMaterial))) return false;
  return true;
}

export function templateJustification(input: {
  flag: GapFlag;
  description: string;
  unit: string;
  shouldQty: number;
  carrierQty: number;
  expectedMaterial: string;
  carrierMaterial: string;
  citationText: string;
}) {
  const cite = input.citationText.trim();
  if (input.flag === "missing") {
    return `The measurement report shows ${input.shouldQty} ${input.unit} for ${input.description}. That quantity is not on the carrier scope. ${cite}`.trim();
  }
  if (input.flag === "short") {
    return `The measurement report shows ${input.shouldQty} ${input.unit} for ${input.description}. The carrier scope lists ${input.carrierQty} ${input.unit}. ${cite}`.trim();
  }
  if (input.flag === "wrong_material") {
    const theirs = input.carrierMaterial.trim() || "a different material";
    const ours = input.expectedMaterial.trim() || input.description;
    return `The contractor's scope of work calls for ${ours}. The carrier scope lists ${theirs}. ${cite}`.trim();
  }
  return `The carrier scope already covers ${input.description}. ${cite}`.trim();
}

function newId() {
  return `gap_${Math.random().toString(36).slice(2, 10)}`;
}

export function compareScope(input: {
  shouldBe: ShouldBeLine[];
  carrierLines: CarrierScopeLine[];
  idFactory?: () => string;
}): ScopeGap[] {
  const ids = input.idFactory ?? newId;
  const rules = input.shouldBe.map((line) => ({
    key: line.ruleKey,
    code: line.code,
    matchHints: line.matchHints,
  }));
  const matched = matchCarrierLines(rules, input.carrierLines);
  const gaps: ScopeGap[] = [];

  for (const line of input.shouldBe) {
    if (line.pricing === "percent") continue;
    const carrier = matched.get(line.ruleKey) ?? null;
    const compatible = carrier ? unitsCompatible(line.unit, carrier.unit) : false;
    const carrierQty = carrier && compatible ? carrier.quantity : 0;
    const materialMismatch = carrier ? wrongMaterial(line, carrier) : false;
    let flag: GapFlag = "ok";
    if (!carrier || !compatible) flag = "missing";
    else if (materialMismatch) flag = "wrong_material";
    else if (carrierQty < line.quantity - tolerance(line.quantity)) flag = "short";

    const requestedQty =
      flag === "ok" ? 0 : flag === "wrong_material" || flag === "missing" ? line.quantity : roundMoney(line.quantity - carrierQty);
    const priced = priceQuantity({
      quantity: requestedQty,
      carrierUnitPrice: carrier && compatible ? carrier.unitPrice : null,
      companyPrice: line.companyPrice,
      allowCarrierPrice: flag === "short",
    });
    const included = flag !== "ok";
    gaps.push({
      id: ids(),
      ruleKey: line.ruleKey,
      lineType: line.ruleKey,
      code: line.code,
      description: line.description,
      unit: line.unit,
      shouldQty: line.quantity,
      carrierQty,
      requestedQty,
      approvedQty: 0,
      unitPrice: priced.unitPrice,
      priceSource: priced.priceSource,
      carrierMaterial: carrier?.description ?? "",
      expectedMaterial: line.expectedMaterial,
      flag,
      included,
      status: included ? "outstanding" : "excluded",
      justification: templateJustification({
        flag,
        description: line.description,
        unit: line.unit,
        shouldQty: line.quantity,
        carrierQty,
        expectedMaterial: line.expectedMaterial,
        carrierMaterial: carrier?.description ?? "",
        citationText: line.citation.text,
      }),
      justificationOrigin: "template",
      citation: line.citation,
      measurementLabel: line.measurementLabel,
      measurementDetail: line.measurementDetail,
      photoIds: [],
      photoMatch: "none",
      requestedAmount: priced.amount,
      approvedAmount: 0,
      recoveredAmount: 0,
    });
  }

  const op = input.shouldBe.find((line) => line.pricing === "percent");
  if (op) {
    const carrier = matched.get(op.ruleKey) ?? null;
    const carrierPercent = carrier && (canonicalUnit(carrier.unit) === "%" || carrier.op) ? carrier.quantity : 0;
    const requestedPercent = Math.max(0, op.quantity - carrierPercent);
    const flag: GapFlag = !carrier ? "missing" : requestedPercent > tolerance(op.quantity) ? "short" : "ok";
    const base = gaps
      .filter((gap) => gap.included && gap.requestedAmount != null)
      .reduce((sum, gap) => sum + (gap.requestedAmount ?? 0), 0);
    const amount = flag === "ok" ? 0 : base > 0 ? roundMoney(base * (requestedPercent / 100)) : null;
    gaps.push({
      id: ids(),
      ruleKey: op.ruleKey,
      lineType: op.ruleKey,
      code: op.code,
      description: op.description,
      unit: "%",
      shouldQty: op.quantity,
      carrierQty: carrierPercent,
      requestedQty: flag === "ok" ? 0 : requestedPercent,
      approvedQty: 0,
      unitPrice: flag === "ok" ? null : requestedPercent,
      priceSource: amount == null ? "blank" : "company",
      carrierMaterial: carrier?.description ?? "",
      expectedMaterial: "",
      flag,
      included: flag !== "ok",
      status: flag === "ok" ? "excluded" : "outstanding",
      justification: templateJustification({
        flag,
        description: `${op.quantity}% overhead and profit`,
        unit: "%",
        shouldQty: op.quantity,
        carrierQty: carrierPercent,
        expectedMaterial: "",
        carrierMaterial: carrier?.description ?? "",
        citationText: op.citation.text,
      }),
      justificationOrigin: "template",
      citation: op.citation,
      measurementLabel: op.measurementLabel,
      measurementDetail: op.measurementDetail,
      photoIds: [],
      photoMatch: "none",
      requestedAmount: amount,
      approvedAmount: 0,
      recoveredAmount: 0,
    });
  }

  return gaps;
}

function extended(line: CarrierScopeLine | null | undefined) {
  if (!line) return 0;
  if (line.total != null && line.total > 0) return line.total;
  if (line.rcv > 0) return line.rcv;
  if (line.unitPrice != null && line.unitPrice > 0) return roundMoney(line.quantity * line.unitPrice);
  return 0;
}

/**
 * When a revised carrier scope arrives, mark each previously requested item
 * approved, partially approved, or still outstanding. Dollars recovered are the
 * increase in the carrier's own extended price for that line.
 */
export function reconcileRevision(input: {
  items: ScopeGap[];
  previousLines: CarrierScopeLine[];
  nextLines: CarrierScopeLine[];
  rules: Array<Pick<ScopeRule, "key" | "code" | "matchHints">>;
}): ScopeGap[] {
  const previous = matchCarrierLines(input.rules, input.previousLines);
  const next = matchCarrierLines(input.rules, input.nextLines);
  return input.items.map((item) => {
    if (!item.included || item.status === "excluded") return item;
    const before = previous.get(item.ruleKey) ?? null;
    const after = next.get(item.ruleKey) ?? null;
    const afterQty = after && (item.unit === "%" || unitsCompatible(item.unit, after.unit)) ? after.quantity : 0;
    const oldExtended = extended(before);
    const newExtended = extended(after);
    const recovered = roundMoney(Math.max(0, newExtended - oldExtended));
    let status: ScopeGap["status"] = "outstanding";
    if (after && afterQty >= item.shouldQty - tolerance(item.shouldQty)) status = "approved";
    else if (after && afterQty > item.carrierQty + tolerance(item.carrierQty)) status = "partial";
    const approvedAmount =
      status === "approved" ? (item.requestedAmount ?? (recovered > 0 ? recovered : 0)) : status === "partial" ? recovered : 0;
    return {
      ...item,
      carrierQty: after ? afterQty : 0,
      approvedQty: status === "approved" ? item.shouldQty : afterQty,
      status,
      approvedAmount,
      recoveredAmount: status === "outstanding" ? 0 : recovered,
    };
  });
}

export function gapSummary(items: ScopeGap[]): GapSummary {
  const included = items.filter((item) => item.included && item.status !== "excluded");
  const priced = included.filter((item) => item.requestedAmount != null);
  return {
    included: included.length,
    requested: roundMoney(priced.reduce((sum, item) => sum + (item.requestedAmount ?? 0), 0)),
    unpriced: included.length - priced.length,
    approved: roundMoney(items.reduce((sum, item) => sum + (item.approvedAmount ?? 0), 0)),
    recovered: roundMoney(items.reduce((sum, item) => sum + item.recoveredAmount, 0)),
  };
}

export function sanitizeJustification(text: string) {
  const cleaned = text
    .replace(/\s+/g, " ")
    .trim()
    .split(/(?<=[.!?])\s+/)
    .filter((sentence) => !/negotiat/i.test(sentence))
    .join(" ")
    .trim();
  return cleaned.slice(0, 1200);
}
