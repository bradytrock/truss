/**
 * Multi-structure satellite pins and combined totals.
 * Pure helpers — no network.
 */

import {
  applyMeasurementAdjustments,
  coordKey,
  derivedFromLengths,
  orderFromWaste,
  round1,
  round2,
  snapWasteChoice,
  SOLAR_MEASURE_VERSION,
  solarMeasurementIsCurrent,
  squaresFromSqFt,
  type DerivedRoof,
  type LatLng,
} from "./solar-roof.ts";

export const STRUCTURE_NAME_PRESETS = ["Garage", "Shop", "Barn"] as const;

export type MeasurementStructurePin = {
  id: string;
  name: string;
  lat: number;
  lng: number;
  isMain: boolean;
  included: boolean;
};

export type MeasuredStructure = MeasurementStructurePin & {
  distanceM: number | null;
  insideParcel: boolean | null;
  roofFound: boolean;
  approxSquares: number | null;
  roof: DerivedRoof | null;
  error: string;
  buildingId: string;
  /** Same key means the same roof component, so it is counted once. */
  dedupeKey?: string;
  imageUrl?: string;
  imageWidth?: number;
  imageHeight?: number;
};

export type StructureWarning = {
  structureId: string;
  code: "outside_parcel" | "far_from_address" | "off_roof";
  message: string;
};

const FAR_FROM_ADDRESS_M = 50;

export function metersBetween(a: LatLng, b: LatLng) {
  const cos = Math.cos((a.lat * Math.PI) / 180);
  const north = (b.lat - a.lat) * 111_320;
  const east = (b.lng - a.lng) * 111_320 * cos;
  return Math.hypot(north, east);
}

export function newStructureId() {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return `s_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function defaultExtraName(existing: Array<{ name: string }>) {
  const used = new Set(existing.map((item) => item.name.trim().toLowerCase()));
  for (const preset of STRUCTURE_NAME_PRESETS) {
    if (!used.has(preset.toLowerCase())) return preset;
  }
  let index = 2;
  while (used.has(`structure ${index}`)) index += 1;
  return `Structure ${index}`;
}

export function parseStructurePins(value: unknown): MeasurementStructurePin[] {
  if (!Array.isArray(value)) return [];
  const out: MeasurementStructurePin[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const row = item as Record<string, unknown>;
    const lat = typeof row.lat === "number" ? row.lat : Number(row.lat);
    const lng = typeof row.lng === "number" ? row.lng : Number(row.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    if (Math.abs(lat) > 90 || Math.abs(lng) > 180) continue;
    if (lat === 0 && lng === 0) continue;
    const name = typeof row.name === "string" && row.name.trim() ? row.name.trim() : "Structure";
    const id = typeof row.id === "string" && row.id.trim() ? row.id.trim() : newStructureId();
    out.push({
      id,
      name,
      lat,
      lng,
      isMain: row.isMain === true || row.is_main === true,
      included: row.included !== false,
    });
  }
  const mains = out.filter((item) => item.isMain);
  if (mains.length === 0 && out[0]) out[0] = { ...out[0], isMain: true, included: true };
  if (mains.length > 1) {
    let seen = false;
    for (let i = 0; i < out.length; i += 1) {
      const item = out[i];
      if (!item?.isMain) continue;
      if (!seen) {
        seen = true;
        continue;
      }
      out[i] = { ...item, isMain: false };
    }
  }
  return out;
}

export function structureWarnings(input: {
  pin: MeasurementStructurePin;
  address: LatLng | null;
  insideParcel: boolean | null;
  roofFound?: boolean | null;
}): StructureWarning[] {
  const warnings: StructureWarning[] = [];
  if (input.insideParcel === false) {
    warnings.push({
      structureId: input.pin.id,
      code: "outside_parcel",
      message: `${input.pin.name} sits outside the parcel line.`,
    });
  }
  if (input.address) {
    const distance = metersBetween(input.address, input.pin);
    if (distance > FAR_FROM_ADDRESS_M) {
      warnings.push({
        structureId: input.pin.id,
        code: "far_from_address",
        message: `${input.pin.name} is about ${Math.round(distance)} m from the address.`,
      });
    }
  }
  if (input.roofFound === false) {
    warnings.push({
      structureId: input.pin.id,
      code: "off_roof",
      message: `${input.pin.name} does not sit on a detected roof. Check the pin before you quote.`,
    });
  }
  return warnings;
}

export function pinCheckDistanceLabel(meters: number | null) {
  if (meters == null || !Number.isFinite(meters)) return "—";
  if (meters < 1) return "<1 m from address";
  if (meters < 1000) return `${Math.round(meters)} m from address`;
  return `${(meters / 1000).toFixed(1)} km from address`;
}

export type StructureRoofInput = {
  name: string;
  included: boolean;
  roof: DerivedRoof | null;
  buildingId?: string;
  dedupeKey?: string;
};

/**
 * Included roofs that should add into the job total.
 * Two pins on the same Solar building and the same footprint count once.
 * Two different roofs — even from the same building id — both count.
 */
export function roofsForCombinedTotal(items: StructureRoofInput[]): StructureRoofInput[] {
  const seen = new Set<string>();
  const out: StructureRoofInput[] = [];
  for (const item of items) {
    if (!item.included || !item.roof) continue;
    const key =
      item.dedupeKey ||
      (item.buildingId ? `${item.buildingId}|${Math.round(item.roof.totalAreaSqFt)}` : "");
    if (key) {
      if (seen.has(key)) continue;
      seen.add(key);
    }
    out.push(item);
  }
  return out;
}

export function combinedRoofFromStructures(items: StructureRoofInput[]): DerivedRoof | null {
  const included = roofsForCombinedTotal(items);
  if (!included.length) return null;
  return aggregateStructureRoofs(included);
}

/**
 * The number written on the measurement row. Prefer the sum of included
 * structure roofs when the stored derived roof is only the main structure.
 * A manual adjustment keeps the edited roof.
 */
export function resolveStoredRoof(input: {
  adjusted?: boolean;
  derived: DerivedRoof | null;
  structures: StructureRoofInput[];
}): DerivedRoof | null {
  const summed = combinedRoofFromStructures(input.structures);
  if (input.adjusted) return input.derived ?? summed;
  if (!summed) return input.derived;
  const storedSquares = input.derived?.totalSquares ?? 0;
  if (summed.totalSquares > storedSquares + 0.05) return summed;
  return input.derived ?? summed;
}

/** Fields copied onto job_measurements when a multi-structure run finishes. */
export function persistedTotalsFromStructures(items: StructureRoofInput[]) {
  const roof = combinedRoofFromStructures(items);
  if (!roof) return null;
  return {
    totalSquares: roof.totalSquares,
    totalAreaSqFt: roof.totalAreaSqFt,
    ridgesLf: roof.ridgesLf,
    hipsLf: roof.hipsLf,
    valleysLf: roof.valleysLf,
    eavesLf: roof.eavesLf,
    rakesLf: roof.rakesLf,
    stepFlashingLf: roof.stepFlashingLf,
    dripEdgeLf: roof.dripEdgeLf,
    facets: roof.facets,
    wastePercent: roof.wastePercent,
    suggestedSquares: roof.suggestedSquares,
    derived: roof,
  };
}

/** Rebuild a roof when the row kept approx squares but dropped the roof object. */
export function roofFromApproxSquares(squares: number, name: string): DerivedRoof | null {
  if (!Number.isFinite(squares) || squares <= 0) return null;
  return derivedFromLengths({
    totalSquares: squares,
    totalAreaSqFt: squares * 100,
    disclaimer: "Per-structure squares",
    note: name || "Structure",
  });
}

/** Weighted waste by squares across included roofs; lengths and areas sum. */
export function aggregateStructureRoofs(
  items: Array<{ name: string; included: boolean; roof: DerivedRoof | null }>,
): DerivedRoof | null {
  const included = items.filter((item) => item.included && item.roof);
  if (!included.length) return null;
  if (included.length === 1) {
    const only = included[0]!.roof!;
    return {
      ...only,
      calcVersion: only.calcVersion ?? 0,
      areaScale: only.areaScale ?? 1,
      confidenceNotes: [
        ...only.confidenceNotes,
        ...(items.length > 1
          ? [{ tone: "good" as const, text: `Combined from ${included[0]!.name} (other structures excluded)` }]
          : []),
      ],
    };
  }

  let totalArea = 0;
  let ridges = 0;
  let hips = 0;
  let valleys = 0;
  let eaves = 0;
  let rakes = 0;
  let step = 0;
  let wallFlashing = 0;
  let facets = 0;
  let steepSqFt = 0;
  let wasteWeight = 0;
  let wasteSum = 0;
  const bands = new Map<string, { pitch: string; rise: number; sqFt: number }>();
  const notes: DerivedRoof["confidenceNotes"] = [];
  let imageryDate: string | null = null;
  let imageryQuality = "";
  let stories = 1;
  let layers = 1;
  let roofType = "Multi-structure";
  let planeFit = 0;
  let outline: DerivedRoof["outline"] = "dsm";
  let confidenceScore = 100;
  let confidence: DerivedRoof["confidence"] = "high";
  const diagramPlanes: DerivedRoof["diagram"]["planes"] = [];
  const diagramEdges: DerivedRoof["diagram"]["edges"] = [];
  let diagramWidth = 0;
  let diagramHeight = 0;

  for (const item of included) {
    const roof = item.roof!;
    totalArea += roof.totalAreaSqFt;
    ridges += roof.ridgesLf;
    hips += roof.hipsLf;
    valleys += roof.valleysLf;
    eaves += roof.eavesLf;
    rakes += roof.rakesLf;
    step += roof.stepFlashingLf;
    wallFlashing += roof.flashingLf ?? 0;
    facets += roof.facets;
    steepSqFt += roof.steepSqFt;
    const weight = Math.max(0.01, roof.totalSquares);
    wasteWeight += weight;
    wasteSum += roof.wastePercent * weight;
    planeFit += roof.planeFit;
    stories = Math.max(stories, roof.stories);
    layers = Math.max(layers, roof.layers);
    if (!imageryDate && roof.imageryDate) imageryDate = roof.imageryDate;
    if (!imageryQuality && roof.imageryQuality) imageryQuality = roof.imageryQuality;
    if (roof.outline === "bbox" || roof.outline === "none") outline = roof.outline === "none" ? outline : "bbox";
    confidenceScore = Math.min(confidenceScore, roof.confidenceScore);
    if (roof.confidence === "low") confidence = "low";
    else if (roof.confidence === "medium" && confidence !== "low") confidence = "medium";
    for (const band of roof.pitchBands) {
      const prior = bands.get(band.pitch);
      if (prior) prior.sqFt += band.sqFt;
      else bands.set(band.pitch, { pitch: band.pitch, rise: band.rise, sqFt: band.sqFt });
    }
    diagramWidth = Math.max(diagramWidth, roof.diagram.width);
    diagramHeight = Math.max(diagramHeight, roof.diagram.height);
    for (const plane of roof.diagram.planes) {
      diagramPlanes.push({ ...plane, id: `${item.name}:${plane.id}` });
    }
    diagramEdges.push(...roof.diagram.edges);
    notes.push({ tone: "good", text: `${item.name}: ${round2(roof.totalSquares)} sq` });
  }

  const totalSquares = squaresFromSqFt(totalArea);
  const waste = snapWasteChoice(wasteWeight > 0 ? wasteSum / wasteWeight : 10);
  const pitchBands = [...bands.values()]
    .map((band) => ({
      pitch: band.pitch,
      rise: band.rise,
      sqFt: Math.round(band.sqFt),
      percent: totalArea > 0 ? Math.round((band.sqFt / totalArea) * 100) : 0,
    }))
    .sort((a, b) => b.sqFt - a.sqFt);
  const predominantPitch = pitchBands[0]?.pitch || "0/12";
  const rises = pitchBands.map((band) => band.rise);
  const minRise = rises.length ? Math.min(...rises) : 0;
  const maxRise = rises.length ? Math.max(...rises) : 0;
  const pitchRange = !rises.length || minRise === maxRise ? predominantPitch : `${minRise}/12–${maxRise}/12`;
  const largest = included.reduce((best, item) =>
    (item.roof?.totalSquares ?? 0) > (best.roof?.totalSquares ?? 0) ? item : best,
  );
  roofType = included.length > 1 ? "Multi-structure" : largest.roof?.roofType || roofType;
  const calcVersion = included.every((item) => solarMeasurementIsCurrent(item.roof)) ? SOLAR_MEASURE_VERSION : 0;

  return {
    totalSquares: round2(totalSquares),
    totalAreaSqFt: Math.round(totalArea),
    wastePercent: waste,
    suggestedWastePercent: waste,
    suggestedSquares: orderFromWaste(totalSquares, waste).orderSquares,
    pitchSummary: pitchRange,
    predominantPitch,
    pitchRange,
    facets,
    ridgesLf: round1(ridges),
    hipsLf: round1(hips),
    valleysLf: round1(valleys),
    eavesLf: round1(eaves),
    rakesLf: round1(rakes),
    stepFlashingLf: round1(step),
    flashingLf: round1(wallFlashing),
    dripEdgeLf: round1(eaves + rakes),
    stories,
    layers,
    roofType,
    confidence,
    confidenceScore,
    confidenceNotes: [
      { tone: "good", text: `Combined ${included.length} structures (waste weighted by squares)` },
      ...notes,
    ],
    imageryDate,
    imageryQuality,
    pitchBands,
    steepSqFt: Math.round(steepSqFt),
    steepPercent: totalArea > 0 ? Math.round((steepSqFt / totalArea) * 100) : 0,
    steepSquares: squaresFromSqFt(steepSqFt),
    diagram: {
      width: diagramWidth || 640,
      height: diagramHeight || 640,
      outline,
      planes: diagramPlanes,
      edges: diagramEdges,
    },
    wasteReason: "Weighted average of included structure waste choices",
    disclaimer: largest.roof?.disclaimer || "",
    outline,
    planeFit: included.length ? planeFit / included.length : 0,
    // Each structure was already scaled by its own building/whole-roof ratio.
    calcVersion,
    areaScale: 1,
  };
}

export function structureCacheKey(addressKey: string, lat: number, lng: number) {
  return `${addressKey}|${coordKey(lat, lng)}`;
}

export function withStructureWaste(roof: DerivedRoof, wastePercent: number): DerivedRoof {
  return applyMeasurementAdjustments(roof, { wastePercent });
}
