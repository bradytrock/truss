import { emptyMeasurements, pitchRiseFromSummary } from "./rules.ts";
import type { ScopeMeasurementInput } from "./types.ts";

export const ACCESSORY_KEYS = [
  "pipeJacks",
  "boxVents",
  "turbines",
  "ridgeVentLf",
  "powerVents",
  "exhaustCaps",
  "skylights",
  "chimneys",
  "satelliteDishes",
  "solarPanels",
] as const;

export type AccessoryKey = (typeof ACCESSORY_KEYS)[number];

export type AccessoryCount = {
  key: AccessoryKey;
  label: string;
  count: number;
  confidence: number;
  photoIds: string[];
  length: boolean;
};

export const ACCESSORY_LABELS: Record<AccessoryKey, string> = {
  pipeJacks: "Pipe jacks / boots",
  boxVents: "Box vents",
  turbines: "Turbines",
  ridgeVentLf: "Ridge vent",
  powerVents: "Power vents",
  exhaustCaps: "Exhaust caps",
  skylights: "Skylights",
  chimneys: "Chimneys",
  satelliteDishes: "Satellite dishes",
  solarPanels: "Solar panels",
};

const ALIASES: Record<string, AccessoryKey> = {
  pipejacks: "pipeJacks",
  pipejack: "pipeJacks",
  pipeboots: "pipeJacks",
  pipeboot: "pipeJacks",
  boxvents: "boxVents",
  boxvent: "boxVents",
  turbines: "turbines",
  turbine: "turbines",
  ridgevent: "ridgeVentLf",
  ridgeventlf: "ridgeVentLf",
  ridgeventlength: "ridgeVentLf",
  powervents: "powerVents",
  powervent: "powerVents",
  exhaustcaps: "exhaustCaps",
  exhaustcap: "exhaustCaps",
  skylights: "skylights",
  skylight: "skylights",
  chimneys: "chimneys",
  chimney: "chimneys",
  satellitedishes: "satelliteDishes",
  satellitedish: "satelliteDishes",
  solarpanels: "solarPanels",
  solarpanel: "solarPanels",
};

function alias(value: string): AccessoryKey | null {
  const token = value.toLowerCase().replace(/[^a-z]/g, "");
  return ALIASES[token] ?? null;
}

function clampConfidence(value: unknown) {
  const amount = typeof value === "number" ? value : typeof value === "string" ? Number(value) : 0;
  if (!Number.isFinite(amount)) return 0;
  if (amount > 1 && amount <= 100) return Math.round(amount) / 100;
  return Math.max(0, Math.min(1, Math.round(amount * 100) / 100));
}

function countOf(value: unknown) {
  const amount = typeof value === "number" ? value : typeof value === "string" ? Number(value) : 0;
  if (!Number.isFinite(amount) || amount < 0) return 0;
  return Math.round(amount * 10) / 10;
}

export function emptyAccessoryCounts(): AccessoryCount[] {
  return ACCESSORY_KEYS.map((key) => ({
    key,
    label: ACCESSORY_LABELS[key],
    count: 0,
    confidence: 0,
    photoIds: [],
    length: key === "ridgeVentLf",
  }));
}

export function parseAccessoryEstimate(value: unknown, allowedPhotoIds?: Set<string>): AccessoryCount[] {
  const base = new Map(emptyAccessoryCounts().map((item) => [item.key, item]));
  const rows = Array.isArray(value)
    ? value
    : value && typeof value === "object" && Array.isArray((value as { items?: unknown }).items)
      ? (value as { items: unknown[] }).items
      : value && typeof value === "object"
        ? Object.entries(value as Record<string, unknown>).map(([key, raw]) => ({ key, ...(typeof raw === "object" && raw ? (raw as object) : { count: raw }) }))
        : [];
  for (const row of rows) {
    if (!row || typeof row !== "object") continue;
    const record = row as Record<string, unknown>;
    const key = alias(typeof record.key === "string" ? record.key : "");
    if (!key) continue;
    const photoIds = Array.isArray(record.photoIds)
      ? record.photoIds.filter((id): id is string => typeof id === "string" && (!allowedPhotoIds || allowedPhotoIds.has(id)))
      : [];
    const current = base.get(key);
    if (!current) continue;
    base.set(key, {
      ...current,
      count: countOf(record.count ?? record.quantity ?? record.length),
      confidence: clampConfidence(record.confidence),
      photoIds,
    });
  }
  return ACCESSORY_KEYS.map((key) => base.get(key)!);
}

/** Accepted counts override measurement penetrations. The source is recorded on the input. */
export function applyAcceptedAccessories(
  input: ScopeMeasurementInput,
  counts: AccessoryCount[] | null,
  source: "ai_accepted" | "user",
): ScopeMeasurementInput {
  if (!counts) return input;
  const byKey = new Map(counts.map((item) => [item.key, item.count]));
  const has = (key: AccessoryKey) => byKey.has(key);
  const specificVents = ["boxVents", "turbines", "powerVents", "exhaustCaps", "ridgeVentLf"].some((key) => (byKey.get(key as AccessoryKey) ?? 0) > 0);
  return {
    ...input,
    pipeJacks: has("pipeJacks") ? byKey.get("pipeJacks") ?? 0 : input.pipeJacks,
    boxVents: byKey.get("boxVents") ?? 0,
    turbines: byKey.get("turbines") ?? 0,
    ridgeVentLf: byKey.get("ridgeVentLf") ?? 0,
    powerVents: byKey.get("powerVents") ?? 0,
    exhaustCaps: byKey.get("exhaustCaps") ?? 0,
    skylights: byKey.get("skylights") ?? 0,
    chimneys: byKey.get("chimneys") ?? 0,
    satelliteDishes: byKey.get("satelliteDishes") ?? 0,
    solarPanels: byKey.get("solarPanels") ?? 0,
    vents: specificVents ? 0 : input.vents,
    penetrationSource: source,
  };
}

export function measurementsFromReportNumbers(input: {
  totalSquares?: number | null;
  suggestedSquares?: number | null;
  totalAreaSqFt?: number | null;
  wastePercent?: number | null;
  pitchSummary?: string | null;
  ridgesLf?: number | null;
  hipsLf?: number | null;
  valleysLf?: number | null;
  eavesLf?: number | null;
  rakesLf?: number | null;
  dripEdgeLf?: number | null;
  flashingLf?: number | null;
  stepFlashingLf?: number | null;
  reportLabel?: string;
  stories?: number;
  tearOffLayers?: number;
  pipeJacks?: number;
  vents?: number;
}): ScopeMeasurementInput {
  const waste = finite(input.wastePercent);
  let squares = finite(input.totalSquares);
  if (squares <= 0 && finite(input.totalAreaSqFt) > 0) squares = finite(input.totalAreaSqFt) / 100;
  if (squares <= 0 && finite(input.suggestedSquares) > 0) {
    squares = waste > 0 ? finite(input.suggestedSquares) / (1 + waste / 100) : finite(input.suggestedSquares);
  }
  return emptyMeasurements({
    squares: Math.round(squares * 100) / 100,
    areaSqFt: finite(input.totalAreaSqFt) || Math.round(squares * 100),
    wastePercent: waste,
    pitchRise: pitchRiseFromSummary(input.pitchSummary),
    pitchSummary: input.pitchSummary?.trim() || "",
    stories: Math.max(1, Math.round(finite(input.stories) || 1)),
    ridgeLf: finite(input.ridgesLf),
    hipLf: finite(input.hipsLf),
    valleyLf: finite(input.valleysLf),
    eaveLf: finite(input.eavesLf),
    rakeLf: finite(input.rakesLf),
    dripLf: finite(input.dripEdgeLf),
    stepFlashingLf: finite(input.stepFlashingLf),
    flashingLf: finite(input.flashingLf),
    pipeJacks: finite(input.pipeJacks),
    vents: finite(input.vents),
    tearOffLayers: Math.max(0, Math.round(finite(input.tearOffLayers) || 1)),
    penetrationSource: finite(input.pipeJacks) || finite(input.vents) ? "measurement" : "none",
    reportLabel: input.reportLabel?.trim() || "",
  });
}

function finite(value: number | null | undefined) {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}
