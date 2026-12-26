/**
 * Pure roof math for a satellite estimate.
 * Squares and pitch come from Solar API segment stats, scaled by the
 * buildingStats / wholeRoofStats ground-area ratio so unsegmented roof is
 * included (Google's recommended whole-building estimate). Edge lengths come
 * from plane adjacency (azimuth + bounding boxes) or, when a DSM is available,
 * from the labeled surface. Nothing in this file calls the network.
 */

import {
  edgeLengthFeet,
  facetPoints,
  measureRoof,
  pitchLabel,
  polygonAreaPx,
  slopeFactor,
  type RoofDrawing,
} from "./roof-measure.ts";

export const MEASUREMENT_SOURCES = ["eagleview", "in_house", "satellite_ai", "manual"] as const;
export type MeasurementSource = (typeof MEASUREMENT_SOURCES)[number];

export const WASTE_CHOICES = [8, 10, 12, 15, 17, 20] as const;

export const SATELLITE_DISCLAIMER =
  "Satellite estimate — verify before you quote. Not an EagleView report and not for insurance claims.";

const M_PER_DEG_LAT = 111_320;
const FT_PER_M = 3.280839895;
const SQFT_PER_M2 = 10.76391041671;

/**
 * Bump when square-count, edge-length, or imagery-alignment math changes.
 * Cached lookups without this version are fetched again.
 * 3: UTM data layers placed on the map, full eave/rake polylines, wall step flashing.
 */
export const SOLAR_MEASURE_VERSION = 3;

export type LatLng = { lat: number; lng: number };

export type SolarSegment = {
  pitchDegrees: number;
  azimuthDegrees: number;
  /** Sloped roof area (Solar `areaMeters2`). */
  areaMeters2: number;
  groundAreaMeters2: number;
  center: LatLng;
  bbox: { sw: LatLng; ne: LatLng };
  planeHeightMeters: number;
};

/** Solar `SizeAndSunshineStats` used for whole-building coverage. */
export type SolarAreaStats = {
  areaMeters2: number;
  groundAreaMeters2: number;
};

/**
 * Google recommends scaling whole-roof area by buildingGround / wholeRoofGround
 * so parts of the roof that never got a segment still count. Cap wild ratios.
 */
export function roofCoverageScale(input: {
  wholeRoof?: SolarAreaStats | null;
  building?: SolarAreaStats | null;
}) {
  const wholeGround = input.wholeRoof?.groundAreaMeters2 ?? 0;
  const buildingGround = input.building?.groundAreaMeters2 ?? 0;
  if (!(wholeGround > 0) || !(buildingGround > 0)) return 1;
  const ratio = buildingGround / wholeGround;
  if (!Number.isFinite(ratio) || ratio <= 1.005) return 1;
  return Math.min(ratio, 1.5);
}

/** Scale segment areas (and matching ground areas) by the coverage factor. */
export function scaleSegmentsForCoverage(segments: SolarSegment[], scale: number): SolarSegment[] {
  const safe = Number.isFinite(scale) && scale > 0 ? scale : 1;
  if (Math.abs(safe - 1) < 0.001) return segments;
  return segments.map((segment) => ({
    ...segment,
    areaMeters2: segment.areaMeters2 * safe,
    groundAreaMeters2: segment.groundAreaMeters2 * safe,
  }));
}

export type DiagramPoint = { x: number; y: number };

export type DiagramEdgeKind = "ridge" | "hip" | "valley" | "eave" | "rake" | "step_flashing" | "flashing";

export type RoofDiagram = {
  width: number;
  height: number;
  outline: "dsm" | "bbox" | "trace" | "none";
  planes: Array<{
    id: string;
    pitch: string;
    pitchRise: number;
    azimuth: number;
    sqFt: number;
    points: DiagramPoint[];
  }>;
  edges: Array<{
    kind: DiagramEdgeKind;
    feet: number;
    points: DiagramPoint[];
  }>;
};

export type PitchBand = { pitch: string; rise: number; sqFt: number; percent: number };

export type ConfidenceNote = { tone: "good" | "warn"; text: string };

export type DerivedRoof = {
  totalSquares: number;
  totalAreaSqFt: number;
  wastePercent: number;
  suggestedWastePercent: number;
  suggestedSquares: number;
  pitchSummary: string;
  predominantPitch: string;
  pitchRange: string;
  facets: number;
  ridgesLf: number;
  hipsLf: number;
  valleysLf: number;
  eavesLf: number;
  rakesLf: number;
  stepFlashingLf: number;
  /** Headwall / apron flashing. Missing on results saved before it was measured. */
  flashingLf?: number;
  dripEdgeLf: number;
  stories: number;
  layers: number;
  roofType: string;
  confidence: "high" | "medium" | "low";
  confidenceScore: number;
  confidenceNotes: ConfidenceNote[];
  imageryDate: string | null;
  imageryQuality: string;
  pitchBands: PitchBand[];
  steepSqFt: number;
  steepPercent: number;
  steepSquares: number;
  diagram: RoofDiagram;
  wasteReason: string;
  disclaimer: string;
  outline: RoofDiagram["outline"];
  planeFit: number;
  /** Which square-count formula produced this result. Missing means the first formula. */
  calcVersion: number;
  /**
   * The building-ground / whole-roof-ground factor already applied to segment
   * area. 1 means no extra roof. Do not multiply squares by this again.
   */
  areaScale: number;
};

export type EdgeLengths = {
  ridgesLf: number;
  hipsLf: number;
  valleysLf: number;
  eavesLf: number;
  rakesLf: number;
  stepFlashingLf: number;
  /** Headwall / apron flashing where a roof's level edge meets a wall. */
  flashingLf?: number;
};

export function round1(value: number) {
  return Math.round(value * 10) / 10;
}

export function round2(value: number) {
  return Math.round(value * 100) / 100;
}

function round0(value: number) {
  return Math.round(value);
}

export function pitchRiseFromDegrees(degrees: number) {
  if (!Number.isFinite(degrees)) return 0;
  const clamped = Math.min(75, Math.max(0, degrees));
  return 12 * Math.tan((clamped * Math.PI) / 180);
}

export function snapPitchRise(rise: number) {
  if (!Number.isFinite(rise) || rise <= 0) return 0;
  return Math.max(0, Math.round(rise));
}

export function pitchLabelFromRise(rise: number) {
  return `${snapPitchRise(rise)}/12`;
}

export function pitchLabelFromDegrees(degrees: number) {
  return pitchLabelFromRise(pitchRiseFromDegrees(degrees));
}

export function slopedSqFtFromMeters(areaMeters2: number) {
  if (!Number.isFinite(areaMeters2) || areaMeters2 <= 0) return 0;
  return areaMeters2 * SQFT_PER_M2;
}

export function squaresFromSqFt(sqFt: number) {
  if (!Number.isFinite(sqFt) || sqFt <= 0) return 0;
  return round2(sqFt / 100);
}

export function sqFtFromSquares(squares: number) {
  if (!Number.isFinite(squares) || squares <= 0) return 0;
  return round0(squares * 100);
}

/** 3 bundles per square, the usual architectural-shingle coverage. */
export function bundlesForSquares(squares: number) {
  if (!Number.isFinite(squares) || squares <= 0) return 0;
  return Math.round(squares * 3);
}

export function solarMeasurementIsCurrent(roof: { calcVersion?: number } | null | undefined) {
  return (roof?.calcVersion ?? 0) === SOLAR_MEASURE_VERSION;
}

/** True when the newest saved satellite result used an older square-count formula. */
export function satelliteResultIsStale(
  views: Array<{ source: string; status: string; adjusted: boolean; roof: { calcVersion?: number } | null }>,
) {
  const satellite = views.filter((view) => view.source === "satellite_ai");
  if (satellite.some((view) => view.status === "pending")) return false;
  const newest = satellite[satellite.length - 1];
  if (!newest || newest.status === "failed") return false;
  const ready = [...satellite].reverse().find((view) => view.status === "ready");
  if (!ready || ready.adjusted) return false;
  return !solarMeasurementIsCurrent(ready.roof);
}

export function orderFromWaste(squares: number, wastePercent: number) {
  const safeSquares = Number.isFinite(squares) ? Math.max(0, squares) : 0;
  const waste = Number.isFinite(wastePercent) ? Math.max(0, wastePercent) : 0;
  const orderSquares = round2(safeSquares * (1 + waste / 100));
  return {
    orderSquares,
    wasteSquares: round2(orderSquares - safeSquares),
    bundles: bundlesForSquares(orderSquares),
  };
}

export function snapWasteChoice(value: number) {
  let best: (typeof WASTE_CHOICES)[number] = 12;
  let distance = Infinity;
  for (const choice of WASTE_CHOICES) {
    const delta = Math.abs(choice - value);
    if (delta < distance) {
      distance = delta;
      best = choice;
    }
  }
  return best;
}

/**
 * Shingle waste comes from cuts: every hip and valley wastes a strip of
 * shingles on both sides, and more planes mean more starter and cut-offs.
 * A plain gable lands near 10%, a simple hip near 12-15%, a cut-up roof 17-20%.
 */
export function suggestedSatelliteWaste(input: {
  facets: number;
  hipsLf: number;
  valleysLf: number;
  squares: number;
}) {
  const facets = Math.max(0, input.facets);
  if (facets <= 1) return 8;
  const cutLf = Math.max(0, input.hipsLf) + Math.max(0, input.valleysLf);
  const squares = input.squares > 0 ? input.squares : 0;
  // Cut feet per square. Without squares, fall back to facet count alone.
  const cutPerSquare = squares > 0 ? cutLf / squares : 0;
  let waste = 10 + Math.min(8, cutPerSquare * 0.9) + Math.min(4, Math.max(0, facets - 2) * 0.35);
  if (input.valleysLf > 0) waste += 1;
  return snapWasteChoice(Math.min(20, waste));
}

export function roofTypeLabel(input: {
  facets: number;
  hipsLf: number;
  valleysLf: number;
  rakesLf: number;
  ridgesLf: number;
}) {
  if (input.facets <= 1) return "Shed";
  const hip = input.hipsLf >= 8;
  const rake = input.rakesLf >= 8;
  const valley = input.valleysLf >= 8;
  if (hip && rake && !valley) return "Hip with gable wing";
  if (hip && valley) return "Hip with valleys";
  if (hip) return "Hip";
  if (valley && input.facets > 6) return "Cut-up";
  if (valley) return "Cross gable";
  if (input.facets === 2 && input.ridgesLf > 0) return "Gable";
  if (input.facets <= 3) return "Gable";
  return "Complex";
}

/**
 * Story bands are eave height above the ground (about one story under 5.2m,
 * two under 8.2m). Solar's `planeHeightAtCenterMeters` is meters above sea
 * level. A lowest plane above 30m is still an elevation, not a tower, so it
 * cannot be read as a story count.
 */
export function storiesFromHeights(heightsMeters: number[]) {
  const heights = heightsMeters.filter((value) => Number.isFinite(value) && value > 0);
  if (!heights.length) return 1;
  const sorted = [...heights].sort((a, b) => a - b);
  const low = sorted[0] ?? 0;
  if (low > 30) return 1;
  const mid = sorted[Math.floor(sorted.length / 2)] ?? 0;
  if (mid < 5.2) return 1;
  if (mid < 8.2) return 2;
  return 3;
}

/** 20th percentile of DSM samples off the building, in meters above sea level. */
export function groundElevationMeters(dsm: Float32Array, mask: Uint8Array) {
  const samples: number[] = [];
  const step = Math.max(1, Math.floor(mask.length / 4000));
  for (let index = 0; index < mask.length; index += step) {
    if ((mask[index] ?? 0) > 0) continue;
    const height = dsm[index] ?? Number.NaN;
    if (Number.isFinite(height) && height > -50 && height < 9000) samples.push(height);
  }
  if (samples.length < 8) return null;
  samples.sort((a, b) => a - b);
  return samples[Math.floor(samples.length * 0.2)] ?? null;
}

export function heightsAboveGround(planeHeights: number[], ground: number | null) {
  if (ground == null || !Number.isFinite(ground)) return planeHeights;
  return planeHeights.map((height) => (Number.isFinite(height) ? height - ground : height));
}

export function wasteReason(input: { roofType: string; facets: number; valleysLf: number }) {
  const parts = [input.roofType.toLowerCase(), `${input.facets} facet${input.facets === 1 ? "" : "s"}`];
  if (input.valleysLf >= 1) parts.push(`${round0(input.valleysLf)}' valleys`);
  return parts.join(", ");
}

export function normalizeAddressKey(site: {
  street?: string;
  city?: string;
  state?: string;
  postalCode?: string;
  location?: string;
}) {
  const street = site.street?.trim() ?? "";
  const city = site.city?.trim() ?? "";
  const state = site.state?.trim() ?? "";
  const postal = site.postalCode?.trim() ?? "";
  const cityState = [city, state].filter(Boolean).join(", ");
  const locality = [cityState, postal].filter(Boolean).join(" ");
  const line = [street, locality].filter(Boolean).join(", ") || (site.location ?? "").trim();
  return line.toLowerCase().replace(/[.,#]/g, " ").replace(/\s+/g, " ").trim();
}

export function coordKey(lat: number, lng: number) {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return "";
  return `${lat.toFixed(4)},${lng.toFixed(4)}`;
}

export function imageryDateIso(value: { year?: number; month?: number; day?: number } | null | undefined) {
  const year = value?.year;
  const month = value?.month;
  const day = value?.day;
  if (!year || !month || !day) return null;
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function formatMeasureDate(iso: string | null | undefined, withYear = true) {
  if (!iso) return "";
  const [year, month, day] = iso.slice(0, 10).split("-").map(Number);
  if (!year || !month || !day) return "";
  return new Date(Date.UTC(year, month - 1, day)).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    ...(withYear ? { year: "numeric" } : {}),
    timeZone: "UTC",
  });
}

export function imageryAgeLabel(imageryDate: string | null, now = new Date()) {
  if (!imageryDate) return "";
  const [year, month, day] = imageryDate.slice(0, 10).split("-").map(Number);
  if (!year || !month || !day) return "";
  const then = Date.UTC(year, month - 1, day);
  const months = (now.getUTCFullYear() - year) * 12 + (now.getUTCMonth() - (month - 1));
  const dayAdjust = now.getUTCDate() < day ? 1 : 0;
  const age = Math.max(0, months - dayAdjust);
  if (Number.isNaN(then)) return "";
  if (age <= 0) return "this month";
  if (age === 1) return "1 month old";
  if (age < 12) return `${age} months old`;
  const years = Math.floor(age / 12);
  return years === 1 ? "1 year old" : `${years} years old`;
}

export function imageryIsBefore(imageryDate: string | null, eventDate: string | null | undefined) {
  if (!imageryDate || !eventDate) return false;
  const imagery = imageryDate.slice(0, 10);
  const event = eventDate.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(imagery) || !/^\d{4}-\d{2}-\d{2}$/.test(event)) return false;
  return imagery < event;
}

export function versionNote(version: number, previousAt: string | null) {
  if (version <= 1) return version === 1 ? "v1" : "";
  if (!previousAt) return `v${version}`;
  return `v${version} · replaced v${version - 1} (${formatMeasureDate(previousAt, false)})`;
}

export function sourceBadge(source: MeasurementSource, measuredAt: string) {
  const date = formatMeasureDate(measuredAt);
  if (source === "eagleview") return date ? `EagleView · ${date}` : "EagleView";
  if (source === "in_house") return date ? `In-house · ${date}` : "In-house";
  if (source === "manual") return date ? `Manual · ${date}` : "Manual";
  return date ? `AI measured · ${date}` : "AI measured";
}

/** Footprint padding above this (10%) means Solar missed enough roof to need a person's check. */
export const UNSEEN_ROOF_REVIEW_SCALE = 1.1;

/**
 * Whether a measurement should be checked by a person before it goes on an estimate.
 * Works on older stored reports too, since it only reads fields they already have.
 */
export function roofNeedsReview(roof: Pick<DerivedRoof, "confidence" | "imageryQuality" | "areaScale">): string[] {
  const reasons: string[] = [];
  if (roof.confidence === "low") reasons.push("Low confidence score");
  const quality = (roof.imageryQuality || "").toUpperCase();
  if (quality === "LOW" || quality === "BASE") reasons.push("Low-quality imagery");
  const scale = Number.isFinite(roof.areaScale) ? roof.areaScale : 1;
  if (scale > UNSEEN_ROOF_REVIEW_SCALE) {
    reasons.push(`~${Math.round((scale - 1) * 100)}% of the roof was estimated, not measured`);
  }
  return reasons;
}

export function scoreConfidence(input: {
  quality: string;
  imageryDate: string | null;
  facets: number;
  outline: RoofDiagram["outline"];
  planeFit: number;
  now?: Date;
  /** Shared seams that could not be labeled ridge/hip/valley. */
  unknownEdgeLf?: number;
}) {
  const quality = input.quality.toUpperCase();
  const notes: ConfidenceNote[] = [];
  let score = 0;
  if (quality === "HIGH") {
    score += 30;
    const month = Number(input.imageryDate?.slice(5, 7));
    notes.push({
      tone: "good",
      text: month >= 11 || month <= 3 ? "Sharp, leaf-off imagery" : "Sharp aerial imagery",
    });
  } else if (quality === "MEDIUM") {
    score += 20;
    notes.push({ tone: "good", text: "Imagery is clear enough to read the planes" });
  } else if (quality === "LOW" || quality === "BASE") {
    score += 8;
    notes.push({ tone: "warn", text: "Imagery quality is low — confirm pitch and edges" });
  } else {
    score += 12;
  }

  const now = input.now ?? new Date();
  let ageMonths = 18;
  if (input.imageryDate) {
    const [year, month, day] = input.imageryDate.split("-").map(Number);
    if (year && month) {
      ageMonths = (now.getUTCFullYear() - year) * 12 + (now.getUTCMonth() - (month - 1));
      if (day && now.getUTCDate() < day) ageMonths -= 1;
    }
  }
  if (!input.imageryDate) score += 8;
  else if (ageMonths <= 12) score += 20;
  else if (ageMonths <= 24) score += 14;
  else if (ageMonths <= 36) score += 8;
  else {
    score += 3;
    notes.push({ tone: "warn", text: "Imagery is more than 3 years old" });
  }

  if (input.facets >= 1 && input.facets <= 8) score += 15;
  else if (input.facets <= 14) score += 10;
  else if (input.facets <= 24) score += 6;
  else score += 3;

  if (input.outline === "dsm" || input.outline === "trace") {
    score += 20;
    notes.push({ tone: "good", text: "Pitch from the 3D surface model" });
  } else if (input.outline === "bbox") {
    score += 8;
    notes.push({ tone: "warn", text: "Outline is approximate — verify edges on the photo" });
    notes.push({ tone: "good", text: "Pitch from roof-segment stats" });
  } else {
    notes.push({ tone: "warn", text: "No roof outline — numbers only" });
    notes.push({ tone: "good", text: "Pitch from roof-segment stats" });
  }

  const fit = Number.isFinite(input.planeFit) ? input.planeFit : 1;
  if (input.outline === "dsm") {
    if (fit >= 0.75) score += 15;
    else if (fit >= 0.5) {
      score += 8;
      notes.push({ tone: "warn", text: "Some planes don't fit the surface — verify those facets" });
    } else {
      score += 3;
      notes.push({ tone: "warn", text: "Tree cover or clutter — verify the facets" });
    }
  } else {
    score += 8;
  }

  const unknownLf = Number.isFinite(input.unknownEdgeLf) ? Math.max(0, input.unknownEdgeLf ?? 0) : 0;
  if (unknownLf > 8) {
    score -= unknownLf > 40 ? 14 : 8;
    notes.push({
      tone: "warn",
      text: "Some roof seams couldn't be labeled — verify ridges, hips, and valleys",
    });
  }

  score = Math.max(0, Math.min(100, Math.round(score)));
  const confidence: DerivedRoof["confidence"] = score >= 75 ? "high" : score >= 50 ? "medium" : "low";
  if (confidence === "low") {
    notes.push({ tone: "warn", text: "Low confidence — order EagleView before a firm quote or a claim" });
  }
  return { score, confidence, notes };
}

export function priceRangeForRoof(input: {
  totalSquares: number;
  suggestedSquares: number;
  pricePerSquare: number | null;
  bookUnitPrices: number[];
}) {
  const measured = Number.isFinite(input.totalSquares) ? Math.max(0, input.totalSquares) : 0;
  const suggested = Number.isFinite(input.suggestedSquares) ? Math.max(measured, input.suggestedSquares) : measured;
  const setting = input.pricePerSquare;
  if (setting != null && Number.isFinite(setting) && setting > 0) {
    return {
      basis: "setting" as const,
      low: round0(measured * setting),
      high: round0(suggested * setting),
      lowPerSquare: round2(setting),
      highPerSquare: round2(setting),
    };
  }
  const prices = input.bookUnitPrices.filter((price) => Number.isFinite(price) && price > 0);
  if (!prices.length || measured <= 0) {
    return { basis: "none" as const, low: 0, high: 0, lowPerSquare: 0, highPerSquare: 0 };
  }
  const lowPerSquare = Math.min(...prices);
  const highPerSquare = Math.max(...prices);
  return {
    basis: "price_book" as const,
    low: round0(measured * lowPerSquare),
    high: round0(suggested * highPerSquare),
    lowPerSquare: round2(lowPerSquare),
    highPerSquare: round2(highPerSquare),
  };
}

export function mergeEdgeHint(base: EdgeLengths, hint: Partial<EdgeLengths> | null): EdgeLengths & { usedHint: boolean } {
  if (!hint) return { ...base, usedHint: false };
  let used = false;
  const next = { ...base };
  (Object.keys(base) as Array<keyof EdgeLengths>).forEach((key) => {
    const value = hint[key];
    if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > 4000) return;
    const current = base[key] ?? 0;
    if (current <= 0) {
      if (value > 0 && value < 1500) {
        next[key] = round1(value);
        used = true;
      }
      return;
    }
    const ratio = value / current;
    if (ratio >= 0.4 && ratio <= 2.2) {
      next[key] = round1(value);
      used = true;
    }
  });
  return { ...next, usedHint: used };
}

type Enu = { e: number; n: number };

function downslope(azimuth: number): Enu {
  const rad = (azimuth * Math.PI) / 180;
  return { e: Math.sin(rad), n: Math.cos(rad) };
}

function toEnu(lat: number, lng: number, originLat: number, originLng: number): Enu {
  const cos = Math.cos((originLat * Math.PI) / 180);
  return {
    e: (lng - originLng) * M_PER_DEG_LAT * Math.max(0.2, cos),
    n: (lat - originLat) * M_PER_DEG_LAT,
  };
}

export function fromEnu(originLat: number, originLng: number, e: number, n: number): LatLng {
  const cos = Math.cos((originLat * Math.PI) / 180);
  return {
    lat: originLat + n / M_PER_DEG_LAT,
    lng: originLng + e / (M_PER_DEG_LAT * Math.max(0.2, cos)),
  };
}

function azimuthDelta(a: number, b: number) {
  let delta = Math.abs(a - b) % 360;
  if (delta > 180) delta = 360 - delta;
  return delta;
}

function toward(from: Enu, to: Enu, azimuth: number) {
  const v = downslope(azimuth);
  const de = to.e - from.e;
  const dn = to.n - from.n;
  const len = Math.hypot(de, dn) || 1;
  return (de / len) * v.e + (dn / len) * v.n;
}

type Plane = {
  id: string;
  azimuth: number;
  pitchDegrees: number;
  rise: number;
  areaMeters2: number;
  ground: number;
  height: number;
  center: Enu;
  u: Enu;
  v: Enu;
  /** Eave (low side) length in plan. */
  L: number;
  /** High-side length in plan: L on a rectangle, shorter on a hip trapezoid, 0 on a hip-end triangle. */
  top: number;
  D: number;
  slopedSide: number;
  rect: Enu[];
  minE: number;
  maxE: number;
  minN: number;
  maxN: number;
};

function fitPlane(segment: SolarSegment, index: number, origin: LatLng): Plane | null {
  if (!Number.isFinite(segment.center.lat) || !Number.isFinite(segment.center.lng)) return null;
  const center = toEnu(segment.center.lat, segment.center.lng, origin.lat, origin.lng);
  const sw = toEnu(segment.bbox.sw.lat, segment.bbox.sw.lng, origin.lat, origin.lng);
  const ne = toEnu(segment.bbox.ne.lat, segment.bbox.ne.lng, origin.lat, origin.lng);
  const minE = Math.min(sw.e, ne.e);
  const maxE = Math.max(sw.e, ne.e);
  const minN = Math.min(sw.n, ne.n);
  const maxN = Math.max(sw.n, ne.n);
  const corners = [
    { e: minE, n: minN },
    { e: maxE, n: minN },
    { e: maxE, n: maxN },
    { e: minE, n: maxN },
  ];
  const azimuth = Number.isFinite(segment.azimuthDegrees) ? segment.azimuthDegrees : 0;
  const v = downslope(azimuth);
  const u = { e: v.n, n: -v.e };
  let minU = Infinity;
  let maxU = -Infinity;
  let minV = Infinity;
  let maxV = -Infinity;
  for (const corner of corners) {
    const pu = corner.e * u.e + corner.n * u.n;
    const pv = corner.e * v.e + corner.n * v.n;
    minU = Math.min(minU, pu);
    maxU = Math.max(maxU, pu);
    minV = Math.min(minV, pv);
    maxV = Math.max(maxV, pv);
  }
  const pitchDegrees = Number.isFinite(segment.pitchDegrees) ? Math.min(75, Math.max(0, segment.pitchDegrees)) : 0;
  const pitchRad = (pitchDegrees * Math.PI) / 180;
  const area = Number.isFinite(segment.areaMeters2) ? Math.max(0, segment.areaMeters2) : 0;
  const ground =
    segment.groundAreaMeters2 > 0
      ? segment.groundAreaMeters2
      : area * Math.cos(pitchRad);
  const extentU = Math.max(0.5, maxU - minU);
  const extentV = Math.max(0.5, maxV - minV);
  const fill = Math.max(ground, 0.01) / (extentU * extentV);
  // The Solar bbox is north-up, so it only traces a facet's own sides when the
  // facet faces a compass direction. Then a part-filled box is a hip trapezoid
  // or triangle: keep the full eave and run, and shorten the high side so the
  // area still matches. Otherwise shrink a rectangle to the area.
  const cardinal = azimuthDelta(azimuth, Math.round(azimuth / 90) * 90) <= 10;
  const trapezoid = cardinal && fill < 0.85 && fill >= 0.4;
  const scale = trapezoid ? 1 : Math.min(1.25, Math.sqrt(fill));
  const L = extentU * scale;
  const D = extentV * scale;
  const top = trapezoid ? Math.max(0, L * (2 * fill - 1)) : L;
  const slopedSide = D / Math.max(0.25, Math.cos(pitchRad));
  const halfL = L / 2;
  const halfD = D / 2;
  const at = (alongU: number, alongV: number): Enu => ({
    e: center.e + u.e * alongU + v.e * alongV,
    n: center.n + u.n * alongU + v.n * alongV,
  });
  return {
    id: `p${index + 1}`,
    azimuth,
    pitchDegrees,
    rise: pitchRiseFromDegrees(pitchDegrees),
    areaMeters2: area,
    ground,
    height: Number.isFinite(segment.planeHeightMeters) ? segment.planeHeightMeters : 0,
    center,
    u,
    v,
    L,
    top,
    D,
    slopedSide,
    rect: [at(-top / 2, -halfD), at(top / 2, -halfD), at(halfL, halfD), at(-halfL, halfD)],
    minE,
    maxE,
    minN,
    maxN,
  };
}

/** Plan length of a hip/valley over a run when the planes' downslopes differ by delta degrees. */
function hipPlanFromRun(run: number, delta: number) {
  const half = (Math.min(130, Math.max(50, delta)) * Math.PI) / 360;
  return run / Math.cos(half);
}

function boxesTouch(a: Plane, b: Plane) {
  const gap = 2;
  return a.minE - gap <= b.maxE && a.maxE + gap >= b.minE && a.minN - gap <= b.maxN && a.maxN + gap >= b.minN;
}

function intervalOverlap(a0: number, a1: number, b0: number, b1: number) {
  return Math.max(0, Math.min(a1, b1) - Math.max(a0, b0));
}

type LengthDraft = {
  ridgeM: number;
  hipM: number;
  valleyM: number;
  eaveM: number;
  rakeM: number;
  shared: Array<{ kind: DiagramEdgeKind; a: Enu; b: Enu; meters: number }>;
};

function edgeLengthsFromPlanes(planes: Plane[]): LengthDraft {
  const highLeft = planes.map((plane) => plane.top);
  const lowLeft = planes.map((plane) => plane.L);
  const rakeLeft = planes.map((plane) => plane.slopedSide * 2);
  let ridgeM = 0;
  let hipM = 0;
  let valleyM = 0;
  const shared: LengthDraft["shared"] = [];

  for (let i = 0; i < planes.length; i += 1) {
    for (let j = i + 1; j < planes.length; j += 1) {
      const a = planes[i];
      const b = planes[j];
      if (!a || !b || !boxesTouch(a, b)) continue;
      const delta = azimuthDelta(a.azimuth, b.azimuth);
      const towardA = toward(a.center, b.center, a.azimuth);
      const towardB = toward(b.center, a.center, b.azimuth);
      const high = towardA < -0.15 && towardB < -0.15;
      const low = towardA > 0.15 && towardB > 0.15;
      if (!high && !low) continue;
      if (delta >= 150) {
        const axis = a.u;
        const a0 = a.center.e * axis.e + a.center.n * axis.n;
        const b0 = b.center.e * axis.e + b.center.n * axis.n;
        // A ridge runs along the high sides, a valley along the low sides.
        const halfA = (high ? a.top : a.L) / 2;
        const halfB = (high ? b.top : b.L) / 2;
        const overlap = intervalOverlap(a0 - halfA, a0 + halfA, b0 - halfB, b0 + halfB);
        if (overlap < 0.4) continue;
        const meters = Math.min(overlap, halfA * 2, halfB * 2);
        if (high) {
          ridgeM += meters;
          highLeft[i] = Math.max(0, (highLeft[i] ?? 0) - meters);
          highLeft[j] = Math.max(0, (highLeft[j] ?? 0) - meters);
          shared.push({ kind: "ridge", a: a.rect[0], b: a.rect[1], meters });
        } else {
          valleyM += meters;
          lowLeft[i] = Math.max(0, (lowLeft[i] ?? 0) - meters);
          lowLeft[j] = Math.max(0, (lowLeft[j] ?? 0) - meters);
          shared.push({ kind: "valley", a: a.rect[3], b: a.rect[2], meters });
        }
      } else if (delta >= 50 && delta <= 130) {
        // Hip/valley is diagonal in plan — not a rafter. It bisects the two
        // downslope directions, so plan = run / cos(delta / 2) (run·√2 at 90°);
        // true length = sqrt(plan² + rise²).
        const pitch = ((a.pitchDegrees + b.pitchDegrees) / 2) * (Math.PI / 180);
        const run = Math.min(a.D, b.D);
        const plan = hipPlanFromRun(run, delta);
        const rise = run * Math.tan(pitch);
        const meters = Math.hypot(plan, rise);
        // The seam takes one sloped side of each plane away from the rakes.
        if (high) {
          hipM += meters;
          rakeLeft[i] = Math.max(0, (rakeLeft[i] ?? 0) - a.slopedSide);
          rakeLeft[j] = Math.max(0, (rakeLeft[j] ?? 0) - b.slopedSide);
          shared.push({ kind: "hip", a: a.rect[1], b: a.rect[2], meters });
        } else {
          valleyM += meters;
          rakeLeft[i] = Math.max(0, (rakeLeft[i] ?? 0) - a.slopedSide);
          rakeLeft[j] = Math.max(0, (rakeLeft[j] ?? 0) - b.slopedSide);
          shared.push({ kind: "valley", a: a.rect[1], b: a.rect[2], meters });
        }
      }
    }
  }

  let eaveM = 0;
  let rakeM = 0;
  let leftoverHigh = 0;
  planes.forEach((plane, index) => {
    const low = lowLeft[index] ?? 0;
    const high = highLeft[index] ?? 0;
    eaveM += low;
    rakeM += rakeLeft[index] ?? 0;
    if (plane.pitchDegrees < 2) eaveM += high;
    else leftoverHigh += high;
  });
  ridgeM += leftoverHigh;
  return { ridgeM, hipM, valleyM, eaveM, rakeM, shared };
}

function metersToFeet(meters: number) {
  return round1(meters * FT_PER_M);
}

export type GeoBounds = { west: number; south: number; east: number; north: number; width: number; height: number };

export function projectLatLng(lat: number, lng: number, bounds: GeoBounds): DiagramPoint {
  const spanX = bounds.east - bounds.west;
  const spanY = bounds.north - bounds.south;
  if (!Number.isFinite(spanX) || !Number.isFinite(spanY) || Math.abs(spanX) < 1e-12 || Math.abs(spanY) < 1e-12) {
    return { x: bounds.width / 2, y: bounds.height / 2 };
  }
  return {
    x: ((lng - bounds.west) / spanX) * bounds.width,
    y: ((bounds.north - lat) / spanY) * bounds.height,
  };
}

/** A roof photo is a few hundred meters, so a real geographic box is a small lat/lng span. */
export function boundsAreGeographic(
  bounds: Pick<GeoBounds, "west" | "south" | "east" | "north">,
  center?: LatLng | null,
) {
  const west = Math.min(bounds.west, bounds.east);
  const east = Math.max(bounds.west, bounds.east);
  const south = Math.min(bounds.south, bounds.north);
  const north = Math.max(bounds.south, bounds.north);
  if (![west, east, south, north].every((value) => Number.isFinite(value))) return false;
  if (west < -180 || east > 180 || south < -90 || north > 90) return false;
  const spanX = east - west;
  const spanY = north - south;
  if (spanX < 1e-7 || spanY < 1e-7 || spanX > 0.05 || spanY > 0.05) return false;
  if (center) {
    if (center.lng < west - spanX || center.lng > east + spanX || center.lat < south - spanY || center.lat > north + spanY) {
      return false;
    }
  }
  return true;
}

/** North-up frame centered on the building when the GeoTIFF box is not longitude/latitude. */
export function frameBounds(center: LatLng, width: number, height: number, metersPerPixel: number): GeoBounds {
  const mpp = Number.isFinite(metersPerPixel) && metersPerPixel > 0 ? metersPerPixel : 0.25;
  const halfE = (Math.max(1, width) * mpp) / 2;
  const halfN = (Math.max(1, height) * mpp) / 2;
  const cos = Math.cos((center.lat * Math.PI) / 180);
  const dLat = halfN / M_PER_DEG_LAT;
  const dLng = halfE / (M_PER_DEG_LAT * Math.max(0.2, cos));
  return {
    west: center.lng - dLng,
    east: center.lng + dLng,
    south: center.lat - dLat,
    north: center.lat + dLat,
    width,
    height,
  };
}

export function usableGeoBounds(bounds: GeoBounds, center: LatLng | null, metersPerPixel: number): GeoBounds {
  if (boundsAreGeographic(bounds, center)) {
    return {
      west: Math.min(bounds.west, bounds.east),
      east: Math.max(bounds.west, bounds.east),
      south: Math.min(bounds.south, bounds.north),
      north: Math.max(bounds.south, bounds.north),
      width: bounds.width,
      height: bounds.height,
    };
  }
  if (center) return frameBounds(center, bounds.width, bounds.height, metersPerPixel);
  return bounds;
}

function fitProjector(points: Enu[], size = 640, pad = 48) {
  if (!points.length) {
    return () => ({ x: size / 2, y: size / 2 });
  }
  let minE = Infinity;
  let maxE = -Infinity;
  let minN = Infinity;
  let maxN = -Infinity;
  for (const point of points) {
    minE = Math.min(minE, point.e);
    maxE = Math.max(maxE, point.e);
    minN = Math.min(minN, point.n);
    maxN = Math.max(maxN, point.n);
  }
  const spanE = Math.max(1, maxE - minE);
  const spanN = Math.max(1, maxN - minN);
  const scale = (size - pad * 2) / Math.max(spanE, spanN);
  return (point: Enu) => ({
    x: pad + (point.e - minE) * scale,
    y: pad + (maxN - point.n) * scale,
  });
}

function diagramFromPlanes(
  planes: Plane[],
  shared: LengthDraft["shared"],
  origin: LatLng,
  bounds: GeoBounds | null,
  outline: RoofDiagram["outline"],
): RoofDiagram {
  const all = planes.flatMap((plane) => plane.rect);
  const projectEnu = bounds
    ? (point: Enu) => {
        const ll = fromEnu(origin.lat, origin.lng, point.e, point.n);
        return projectLatLng(ll.lat, ll.lng, bounds);
      }
    : fitProjector(all);
  const width = bounds?.width ?? 640;
  const height = bounds?.height ?? 640;
  const edges: RoofDiagram["edges"] = [];
  planes.forEach((plane) => {
    const low = [plane.rect[3], plane.rect[2]];
    const high = [plane.rect[0], plane.rect[1]];
    const sideA = [plane.rect[1], plane.rect[2]];
    const sideB = [plane.rect[0], plane.rect[3]];
    if (low[0] && low[1]) {
      edges.push({
        kind: "eave",
        feet: metersToFeet(plane.L),
        points: [projectEnu(low[0]), projectEnu(low[1])],
      });
    }
    if (plane.pitchDegrees >= 2 && plane.top >= 0.4 && high[0] && high[1]) {
      edges.push({
        kind: "ridge",
        feet: metersToFeet(plane.top),
        points: [projectEnu(high[0]), projectEnu(high[1])],
      });
    }
    if (sideA[0] && sideA[1]) {
      edges.push({
        kind: "rake",
        feet: metersToFeet(plane.slopedSide),
        points: [projectEnu(sideA[0]), projectEnu(sideA[1])],
      });
    }
    if (sideB[0] && sideB[1]) {
      edges.push({
        kind: "rake",
        feet: metersToFeet(plane.slopedSide),
        points: [projectEnu(sideB[0]), projectEnu(sideB[1])],
      });
    }
  });
  for (const edge of shared) {
    edges.push({
      kind: edge.kind,
      feet: metersToFeet(edge.meters),
      points: [projectEnu(edge.a), projectEnu(edge.b)],
    });
  }
  return {
    width,
    height,
    outline,
    planes: planes.map((plane) => ({
      id: plane.id,
      pitch: pitchLabelFromRise(plane.rise),
      pitchRise: snapPitchRise(plane.rise),
      azimuth: plane.azimuth,
      sqFt: round0(slopedSqFtFromMeters(plane.areaMeters2)),
      points: plane.rect.map(projectEnu),
    })),
    edges,
  };
}

function pitchBandsFromPlanes(planes: Array<{ rise: number; sqFt: number }>, totalSqFt: number): PitchBand[] {
  const groups = new Map<number, number>();
  for (const plane of planes) {
    const rise = snapPitchRise(plane.rise);
    groups.set(rise, (groups.get(rise) ?? 0) + plane.sqFt);
  }
  const bands = [...groups.entries()]
    .map(([rise, sqFt]) => ({
      pitch: `${rise}/12`,
      rise,
      sqFt: round0(sqFt),
      percent: totalSqFt > 0 ? Math.round((sqFt / totalSqFt) * 100) : 0,
    }))
    .sort((a, b) => b.sqFt - a.sqFt);
  return bands;
}

function assembleDerived(input: {
  planes: Array<{ rise: number; sqFt: number; height: number }>;
  lengths: EdgeLengths;
  imageryDate: string | null;
  imageryQuality: string;
  diagram: RoofDiagram;
  outline: RoofDiagram["outline"];
  planeFit: number;
  coverageScale?: number;
  unknownEdgeLf?: number;
  now?: Date;
}): DerivedRoof {
  const totalSqFt = round0(input.planes.reduce((sum, plane) => sum + plane.sqFt, 0));
  const totalSquares = squaresFromSqFt(totalSqFt);
  const bands = pitchBandsFromPlanes(input.planes, totalSqFt);
  const predominant = bands[0];
  const significant = bands.filter((band) => band.percent >= 8);
  const rises = (significant.length ? significant : bands).map((band) => band.rise);
  const minRise = rises.length ? Math.min(...rises) : 0;
  const maxRise = rises.length ? Math.max(...rises) : 0;
  const predominantPitch = predominant?.pitch ?? "0/12";
  const pitchRange = minRise === maxRise ? predominantPitch : `${minRise}/12–${maxRise}/12`;
  const steepSqFt = round0(
    input.planes.filter((plane) => snapPitchRise(plane.rise) >= 8).reduce((sum, plane) => sum + plane.sqFt, 0),
  );
  const facets = input.planes.length;
  const roofType = roofTypeLabel({
    facets,
    hipsLf: input.lengths.hipsLf,
    valleysLf: input.lengths.valleysLf,
    rakesLf: input.lengths.rakesLf,
    ridgesLf: input.lengths.ridgesLf,
  });
  const waste = suggestedSatelliteWaste({
    facets,
    hipsLf: input.lengths.hipsLf,
    valleysLf: input.lengths.valleysLf,
    squares: totalSquares,
  });
  const order = orderFromWaste(totalSquares, waste);
  const confidence = scoreConfidence({
    quality: input.imageryQuality,
    imageryDate: input.imageryDate,
    facets,
    outline: input.outline,
    planeFit: input.planeFit,
    now: input.now,
    unknownEdgeLf: input.unknownEdgeLf,
  });
  const coverageScale = Number.isFinite(input.coverageScale) ? (input.coverageScale as number) : 1;
  const notes = [...confidence.notes];
  let confidenceScore = confidence.score;
  if (coverageScale > 1.005) {
    const pct = Math.round((coverageScale - 1) * 100);
    if (coverageScale > UNSEEN_ROOF_REVIEW_SCALE) {
      // Solar returned no planes for this part of the roof. Area is padded from the
      // building footprint, but its pitch is assumed, so this should not read as good.
      confidenceScore = Math.max(0, confidenceScore - (coverageScale > 1.25 ? 15 : 8));
      notes.push({
        tone: "warn",
        text: `~${pct}% of the roof wasn't seen as planes — area is estimated and its pitch is assumed. Confirm pitch before applying.`,
      });
    } else {
      notes.push({
        tone: "good",
        text: `Includes ~${pct}% roof outside segment coverage (building footprint)`,
      });
    }
  }
  const confidenceLevel: DerivedRoof["confidence"] =
    confidenceScore >= 75 ? "high" : confidenceScore >= 50 ? "medium" : "low";
  if (confidenceLevel === "low" && confidence.confidence !== "low") {
    notes.push({ tone: "warn", text: "Low confidence — order EagleView before a firm quote or a claim" });
  }
  const drip = round1(input.lengths.eavesLf + input.lengths.rakesLf);
  return {
    totalSquares,
    totalAreaSqFt: totalSqFt,
    wastePercent: waste,
    suggestedWastePercent: waste,
    suggestedSquares: order.orderSquares,
    pitchSummary: pitchRange,
    predominantPitch,
    pitchRange,
    facets,
    ridgesLf: input.lengths.ridgesLf,
    hipsLf: input.lengths.hipsLf,
    valleysLf: input.lengths.valleysLf,
    eavesLf: input.lengths.eavesLf,
    rakesLf: input.lengths.rakesLf,
    stepFlashingLf: input.lengths.stepFlashingLf,
    flashingLf: input.lengths.flashingLf ?? 0,
    dripEdgeLf: drip,
    stories: storiesFromHeights(input.planes.map((plane) => plane.height)),
    layers: 1,
    roofType,
    confidence: confidenceLevel,
    confidenceScore,
    confidenceNotes: notes,
    imageryDate: input.imageryDate,
    imageryQuality: input.imageryQuality,
    pitchBands: bands,
    steepSqFt,
    steepPercent: totalSqFt > 0 ? Math.round((steepSqFt / totalSqFt) * 100) : 0,
    steepSquares: squaresFromSqFt(steepSqFt),
    diagram: input.diagram,
    wasteReason: wasteReason({ roofType, facets, valleysLf: input.lengths.valleysLf }),
    disclaimer: SATELLITE_DISCLAIMER,
    outline: input.outline,
    planeFit: input.planeFit,
    calcVersion: SOLAR_MEASURE_VERSION,
    areaScale: coverageScale > 0 ? coverageScale : 1,
  };
}

export function deriveFromSegments(
  segments: SolarSegment[],
  options: {
    imageryDate?: string | null;
    imageryQuality?: string;
    bounds?: GeoBounds | null;
    outline?: RoofDiagram["outline"];
    planeFit?: number;
    wholeRoof?: SolarAreaStats | null;
    building?: SolarAreaStats | null;
    coverageScale?: number;
    now?: Date;
  } = {},
): DerivedRoof {
  const coverageScale =
    options.coverageScale != null && Number.isFinite(options.coverageScale)
      ? Math.max(1, options.coverageScale)
      : roofCoverageScale({ wholeRoof: options.wholeRoof, building: options.building });
  const scaled = scaleSegmentsForCoverage(segments, coverageScale);
  const origin = segmentOrigin(scaled);
  const planes = scaled
    .map((segment, index) => fitPlane(segment, index, origin))
    .filter((plane): plane is Plane => plane != null && plane.areaMeters2 > 0);
  const lengths = edgeLengthsFromPlanes(planes);
  const edgeFeet: EdgeLengths = {
    ridgesLf: metersToFeet(lengths.ridgeM),
    hipsLf: metersToFeet(lengths.hipM),
    valleysLf: metersToFeet(lengths.valleyM),
    eavesLf: metersToFeet(lengths.eaveM),
    rakesLf: metersToFeet(lengths.rakeM),
    stepFlashingLf: 0,
  };
  const outline = options.outline ?? "bbox";
  const diagram = diagramFromPlanes(planes, lengths.shared, origin, options.bounds ?? null, outline);
  return assembleDerived({
    planes: planes.map((plane) => ({
      rise: plane.rise,
      sqFt: slopedSqFtFromMeters(plane.areaMeters2),
      height: plane.height,
    })),
    lengths: edgeFeet,
    imageryDate: options.imageryDate ?? null,
    imageryQuality: options.imageryQuality ?? "",
    diagram,
    outline,
    planeFit: options.planeFit ?? (outline === "dsm" ? 1 : 0.6),
    coverageScale,
    now: options.now,
  });
}

export function metersPerPixel(bounds: GeoBounds) {
  const lat = ((bounds.north + bounds.south) / 2) * (Math.PI / 180);
  const mppX =
    (Math.abs(bounds.east - bounds.west) * M_PER_DEG_LAT * Math.cos(lat)) / Math.max(1, bounds.width);
  const mppY = (Math.abs(bounds.north - bounds.south) * M_PER_DEG_LAT) / Math.max(1, bounds.height);
  return (mppX + mppY) / 2 || 0.25;
}

function segmentOrigin(segments: SolarSegment[]): LatLng {
  if (!segments.length) return { lat: 0, lng: 0 };
  const lat = segments.reduce((sum, segment) => sum + segment.center.lat, 0) / segments.length;
  const lng = segments.reduce((sum, segment) => sum + segment.center.lng, 0) / segments.length;
  return { lat, lng };
}

function asAreaStats(value: unknown): SolarAreaStats | null {
  const row = asRecord(value);
  const area = asFinite(row.areaMeters2) ?? 0;
  const ground = asFinite(row.groundAreaMeters2) ?? 0;
  if (area <= 0 && ground <= 0) return null;
  return { areaMeters2: Math.max(0, area), groundAreaMeters2: Math.max(0, ground) };
}

export function parseBuildingInsights(value: unknown): {
  segments: SolarSegment[];
  imageryDate: string | null;
  imageryQuality: string;
  center: LatLng | null;
  wholeRoof: SolarAreaStats | null;
  building: SolarAreaStats | null;
  coverageScale: number;
} {
  const row = asRecord(value);
  const potential = asRecord(row.solarPotential);
  // Cached slim rows store stats at the top level; live Solar puts them under solarPotential.
  const wholeRoof =
    asAreaStats(potential.wholeRoofStats) ??
    asAreaStats(row.wholeRoofStats) ??
    null;
  const building =
    asAreaStats(potential.buildingStats) ??
    asAreaStats(row.buildingStats) ??
    null;
  const rawSegments = Array.isArray(potential.roofSegmentStats)
    ? potential.roofSegmentStats
    : Array.isArray(row.roofSegmentStats)
      ? row.roofSegmentStats
      : [];
  const segments: SolarSegment[] = [];
  for (const item of rawSegments) {
    const segment = asRecord(item);
    const stats = asRecord(segment.stats);
    const center = asLatLng(segment.center);
    const box = asRecord(segment.boundingBox);
    const sw = asLatLng(box.sw);
    const ne = asLatLng(box.ne);
    if (!center || !sw || !ne) continue;
    const area = asFinite(stats.areaMeters2) ?? 0;
    if (area <= 0) continue;
    segments.push({
      pitchDegrees: asFinite(segment.pitchDegrees) ?? 0,
      azimuthDegrees: asFinite(segment.azimuthDegrees) ?? 0,
      areaMeters2: area,
      groundAreaMeters2: asFinite(stats.groundAreaMeters2) ?? 0,
      center,
      bbox: { sw, ne },
      planeHeightMeters: asFinite(segment.planeHeightAtCenterMeters) ?? 0,
    });
  }
  const center = asLatLng(row.center);
  return {
    segments,
    imageryDate: imageryDateIso(asRecord(row.imageryDate)),
    imageryQuality: typeof row.imageryQuality === "string" ? row.imageryQuality : "",
    center,
    wholeRoof,
    building,
    coverageScale: roofCoverageScale({ wholeRoof, building }),
  };
}

/** Drop panel layouts and financials so the cache row stays a roof measurement. */
export function slimBuildingInsights(value: unknown) {
  const parsed = parseBuildingInsights(value);
  const raw = asRecord(value);
  return {
    name: typeof raw.name === "string" ? raw.name : "",
    imageryDate: asRecord(raw.imageryDate),
    imageryQuality: parsed.imageryQuality,
    center: parsed.center,
    wholeRoofStats: parsed.wholeRoof,
    buildingStats: parsed.building,
    roofSegmentStats: parsed.segments.map((segment) => ({
      pitchDegrees: segment.pitchDegrees,
      azimuthDegrees: segment.azimuthDegrees,
      planeHeightAtCenterMeters: segment.planeHeightMeters,
      center: segment.center,
      boundingBox: segment.bbox,
      stats: { areaMeters2: segment.areaMeters2, groundAreaMeters2: segment.groundAreaMeters2 },
    })),
  };
}

function asRecord(value: unknown): Record<string, unknown> {
  if (value && typeof value === "object" && !Array.isArray(value)) return value as Record<string, unknown>;
  return {};
}

function asFinite(value: unknown) {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() && Number.isFinite(Number(value))) return Number(value);
  return null;
}

function asLatLng(value: unknown): LatLng | null {
  const row = asRecord(value);
  const lat = asFinite(row.latitude ?? row.lat);
  const lng = asFinite(row.longitude ?? row.lng);
  if (lat == null || lng == null) return null;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
  return { lat, lng };
}

export type RasterGrid = {
  width: number;
  height: number;
  metersPerPixel: number;
  mask: Uint8Array;
  dsm: Float32Array | null;
};

/** A plane's Solar bounding box in grid pixels. */
export type PixelBox = { minCol: number; maxCol: number; minRow: number; maxRow: number };

export type RasterPlane = {
  id: string;
  /** Limits which pixels the plane may claim. Without it the plane can claim any roof pixel. */
  bbox?: PixelBox;
  col: number;
  row: number;
  pitchDegrees: number;
  azimuthDegrees: number;
  heightMeters: number;
  areaMeters2: number;
};

/**
 * Keep only the 4-connected roof component under a seed pixel.
 * Neighbor buildings in the Solar mask otherwise inflate edges and planeFit.
 * When the seed is off-mask, the nearest mask pixel within searchRadiusPx is used.
 */
export function keepConnectedMaskComponent(
  mask: Uint8Array,
  width: number,
  height: number,
  seedCol: number,
  seedRow: number,
  searchRadiusPx = 12,
): Uint8Array {
  const size = width * height;
  const next = new Uint8Array(size);
  if (width < 1 || height < 1 || mask.length < size) return next;

  let startCol = Math.round(seedCol);
  let startRow = Math.round(seedRow);
  const inBounds = (col: number, row: number) => col >= 0 && row >= 0 && col < width && row < height;
  const onMask = (col: number, row: number) => inBounds(col, row) && (mask[row * width + col] ?? 0) > 0;

  if (!onMask(startCol, startRow)) {
    let bestDist = Infinity;
    let found = false;
    const radius = Math.max(0, Math.floor(searchRadiusPx));
    for (let dy = -radius; dy <= radius; dy += 1) {
      for (let dx = -radius; dx <= radius; dx += 1) {
        const col = startCol + dx;
        const row = startRow + dy;
        if (!onMask(col, row)) continue;
        const dist = dx * dx + dy * dy;
        if (dist < bestDist) {
          bestDist = dist;
          startCol = col;
          startRow = row;
          found = true;
        }
      }
    }
    if (!found) return next;
  }

  const queue = [startRow * width + startCol];
  next[queue[0]!] = 1;
  let head = 0;
  while (head < queue.length) {
    const index = queue[head]!;
    head += 1;
    const row = Math.floor(index / width);
    const col = index - row * width;
    const neighbors = [
      index - width,
      index + width,
      col > 0 ? index - 1 : -1,
      col + 1 < width ? index + 1 : -1,
    ];
    for (const neighbor of neighbors) {
      if (neighbor < 0 || neighbor >= size) continue;
      if (next[neighbor]) continue;
      if ((mask[neighbor] ?? 0) <= 0) continue;
      next[neighbor] = 1;
      queue.push(neighbor);
    }
  }
  return next;
}

/** Segments whose centers land on a mask (the pin's roof, not the neighbor). */
export function segmentsOnMask(
  segments: SolarSegment[],
  bounds: GeoBounds,
  mask: Uint8Array,
  width: number,
  height: number,
  searchRadiusPx = 4,
): SolarSegment[] {
  return segments.filter((segment) => {
    const pixel = projectLatLng(segment.center.lat, segment.center.lng, bounds);
    return maskHasRoofAt(mask, width, height, pixel.x, pixel.y, searchRadiusPx);
  });
}

export function structureComponentKey(buildingId: string, parts: string[]) {
  if (!parts.length) return "";
  const id = buildingId.trim() || "pin";
  return `${id}|${[...parts].sort().join(";")}`;
}

export function segmentComponentParts(segments: Array<{ center: LatLng }>) {
  return segments.map((segment) => `${segment.center.lat.toFixed(5)},${segment.center.lng.toFixed(5)}`);
}

function maskCentroidKey(mask: Uint8Array, width: number, height: number, bounds: GeoBounds) {
  let count = 0;
  let sumCol = 0;
  let sumRow = 0;
  for (let row = 0; row < height; row += 1) {
    for (let col = 0; col < width; col += 1) {
      if ((mask[row * width + col] ?? 0) <= 0) continue;
      count += 1;
      sumCol += col;
      sumRow += row;
    }
  }
  if (!count) return "";
  const x = sumCol / count;
  const y = sumRow / count;
  const lng = bounds.west + (x / Math.max(1, bounds.width)) * (bounds.east - bounds.west);
  const lat = bounds.north - (y / Math.max(1, bounds.height)) * (bounds.north - bounds.south);
  return `mask:${lat.toFixed(4)},${lng.toFixed(4)}`;
}

/** Footprint squares when Solar returned no planes for the roof under the pin. */
function roofFromConnectedMask(input: {
  grid: RasterGrid;
  bounds: GeoBounds;
  imageryDate: string | null;
  imageryQuality: string;
  now?: Date;
}): DerivedRoof | null {
  const { mask, width, height, metersPerPixel } = input.grid;
  let pixels = 0;
  let sumCol = 0;
  let sumRow = 0;
  for (let row = 0; row < height; row += 1) {
    for (let col = 0; col < width; col += 1) {
      if ((mask[row * width + col] ?? 0) <= 0) continue;
      pixels += 1;
      sumCol += col;
      sumRow += row;
    }
  }
  const ground = pixels * metersPerPixel * metersPerPixel;
  if (!(ground >= 8)) return null;
  const traced = traceRoofRaster(input.grid, [
    {
      id: "outline",
      col: sumCol / pixels,
      row: sumRow / pixels,
      pitchDegrees: 0,
      azimuthDegrees: 0,
      heightMeters: 3,
      areaMeters2: ground,
    },
  ]);
  const lengths =
    traced.planeFit >= 0.35
      ? traced.lengths
      : { ridgesLf: 0, hipsLf: 0, valleysLf: 0, eavesLf: 0, rakesLf: 0, stepFlashingLf: 0 };
  const roof = assembleDerived({
    planes: [{ rise: 0, sqFt: slopedSqFtFromMeters(ground), height: 3 }],
    lengths,
    imageryDate: input.imageryDate,
    imageryQuality: input.imageryQuality,
    diagram: {
      width: input.bounds.width,
      height: input.bounds.height,
      outline: "dsm",
      planes: [],
      edges: traced.planeFit >= 0.35 ? traced.edges : [],
    },
    outline: "dsm",
    planeFit: traced.planeFit,
    coverageScale: 1,
    now: input.now,
  });
  roof.confidenceNotes = [
    ...roof.confidenceNotes,
    {
      tone: "good",
      text: "Squares estimated from the roof outline under this pin. Solar did not return planes for this structure.",
    },
  ];
  return roof;
}

export function maskHasRoofAt(
  mask: Uint8Array,
  width: number,
  height: number,
  col: number,
  row: number,
  searchRadiusPx = 6,
): boolean {
  const c0 = Math.round(col);
  const r0 = Math.round(row);
  const radius = Math.max(0, Math.floor(searchRadiusPx));
  for (let dy = -radius; dy <= radius; dy += 1) {
    for (let dx = -radius; dx <= radius; dx += 1) {
      const c = c0 + dx;
      const r = r0 + dy;
      if (c < 0 || r < 0 || c >= width || r >= height) continue;
      if ((mask[r * width + c] ?? 0) > 0) return true;
    }
  }
  return false;
}

/** Below this pitch a plane is treated as flat: every exterior edge is an eave. */
const FLAT_PITCH_DEGREES = 2;
/** Height jump across a seam that means a wall, not a ridge, hip, or valley. */
const WALL_STEP_METERS = 1.2;
/** Height error (m) above which a DSM pixel does not belong to a plane. */
const PLANE_FIT_TOLERANCE_METERS = 1.75;

type TraceKind = "ridge" | "hip" | "valley" | "eave" | "rake" | "step_flashing" | "flashing";

type TraceLengths = Record<TraceKind, number>;

function emptyTraceLengths(): TraceLengths {
  return { ridge: 0, hip: 0, valley: 0, eave: 0, rake: 0, step_flashing: 0, flashing: 0 };
}

function isFlatPlane(plane: RasterPlane) {
  return !(plane.pitchDegrees >= FLAT_PITCH_DEGREES);
}

function boxDistancePx(box: PixelBox, x: number, y: number) {
  const dx = x < box.minCol ? box.minCol - x : x > box.maxCol ? x - box.maxCol : 0;
  const dy = y < box.minRow ? box.minRow - y : y > box.maxRow ? y - box.maxRow : 0;
  return Math.hypot(dx, dy);
}

/**
 * Give every roof pixel the plane whose 3D surface it sits on.
 * A plane may only claim pixels near its own Solar bounding box: an infinite
 * plane otherwise matches pixels on the far side of the house, which splits
 * every plane into islands and turns seams into lines across the whole roof.
 */
function labelRoofPixels(grid: RasterGrid, planes: RasterPlane[], useBoxes = true) {
  const { width, height, metersPerPixel: mpp } = grid;
  const labels = new Int16Array(width * height);
  labels.fill(-1);
  const padPx = Math.max(4, 1.5 / Math.max(mpp, 1e-6));
  for (let row = 0; row < height; row += 1) {
    for (let col = 0; col < width; col += 1) {
      const index = row * width + col;
      if ((grid.mask[index] ?? 0) <= 0) continue;
      const x = col + 0.5;
      const y = row + 0.5;
      const measured = grid.dsm ? grid.dsm[index] : Number.NaN;
      const hasHeight = measured != null && Number.isFinite(measured);
      let best = -1;
      let bestScore = Infinity;
      let bestErr = 0;
      for (let planeIndex = 0; planeIndex < planes.length; planeIndex += 1) {
        const plane = planes[planeIndex];
        if (!plane) continue;
        const outside = useBoxes && plane.bbox ? boxDistancePx(plane.bbox, x, y) : 0;
        if (outside > padPx) continue;
        const distance = Math.hypot(x - plane.col, y - plane.row) * mpp;
        let score: number;
        let err = 0;
        if (hasHeight) {
          err = Math.abs((measured as number) - planeHeightAt(plane, { x, y }, mpp));
          score = err + outside * mpp * 0.5 + distance * 0.01;
        } else {
          score = distance + outside * mpp * 2;
        }
        if (score < bestScore) {
          bestScore = score;
          bestErr = err;
          best = planeIndex;
        }
      }
      if (best < 0) continue;
      if (hasHeight && bestErr > PLANE_FIT_TOLERANCE_METERS) continue;
      labels[index] = best;
    }
  }
  return labels;
}

function labeledShare(grid: RasterGrid, labels: Int16Array) {
  let roof = 0;
  let labeled = 0;
  for (let index = 0; index < labels.length; index += 1) {
    if ((grid.mask[index] ?? 0) <= 0) continue;
    roof += 1;
    if ((labels[index] ?? -1) >= 0) labeled += 1;
  }
  return roof > 0 ? labeled / roof : 0;
}

const NEIGHBORS_4 = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
] as const;

/**
 * Close the thin unlabeled gaps the DSM leaves along ridges and valleys, so
 * the two planes still share a seam. Pixels well above the neighboring plane
 * (chimneys, trees) stay unlabeled.
 */
function fillSeamGaps(grid: RasterGrid, planes: RasterPlane[], labels: Int16Array) {
  const { width, height, metersPerPixel: mpp } = grid;
  const passes = Math.max(1, Math.ceil(0.75 / Math.max(mpp, 1e-6)));
  for (let pass = 0; pass < passes; pass += 1) {
    const updates: Array<[number, number]> = [];
    for (let row = 0; row < height; row += 1) {
      for (let col = 0; col < width; col += 1) {
        const index = row * width + col;
        if (labels[index] !== -1 || (grid.mask[index] ?? 0) <= 0) continue;
        const measured = grid.dsm ? grid.dsm[index] : Number.NaN;
        let best = -1;
        let bestErr = Infinity;
        for (const [dx, dy] of NEIGHBORS_4) {
          const c = col + dx;
          const r = row + dy;
          if (c < 0 || r < 0 || c >= width || r >= height) continue;
          const label = labels[r * width + c] ?? -1;
          if (label < 0) continue;
          const plane = planes[label];
          if (!plane) continue;
          let err = 0;
          if (measured != null && Number.isFinite(measured)) {
            const above = measured - planeHeightAt(plane, { x: col + 0.5, y: row + 0.5 }, mpp);
            if (above > 1) continue;
            err = Math.abs(above);
          }
          if (err < bestErr) {
            bestErr = err;
            best = label;
          }
        }
        if (best >= 0) updates.push([index, best]);
      }
    }
    if (!updates.length) break;
    for (const [index, label] of updates) labels[index] = label;
  }
}

/** Two passes of a 3×3 majority vote remove single-pixel speckle on plane borders. */
function majorityFilter(labels: Int16Array, width: number, height: number) {
  for (let pass = 0; pass < 2; pass += 1) {
    const source = labels.slice();
    for (let row = 0; row < height; row += 1) {
      for (let col = 0; col < width; col += 1) {
        const index = row * width + col;
        const own = source[index] ?? -1;
        if (own < 0) continue;
        const counts = new Map<number, number>();
        for (let dy = -1; dy <= 1; dy += 1) {
          for (let dx = -1; dx <= 1; dx += 1) {
            if (!dx && !dy) continue;
            const c = col + dx;
            const r = row + dy;
            if (c < 0 || r < 0 || c >= width || r >= height) continue;
            const label = source[r * width + c] ?? -1;
            if (label < 0) continue;
            counts.set(label, (counts.get(label) ?? 0) + 1);
          }
        }
        let top = own;
        let topCount = 0;
        for (const [label, count] of counts) {
          if (count > topCount) {
            top = label;
            topCount = count;
          }
        }
        if (top !== own && topCount >= 5) labels[index] = top;
      }
    }
  }
}

/**
 * One Solar plane is one connected patch of roof. Keep each plane's largest
 * patch, then hand the stray islands to whichever plane surrounds them.
 */
function removeLabelIslands(labels: Int16Array, width: number, height: number, planeCount: number, minPixels: number) {
  const size = width * height;
  const component = new Int32Array(size).fill(-1);
  const componentLabel: number[] = [];
  const componentSize: number[] = [];
  for (let start = 0; start < size; start += 1) {
    const label = labels[start] ?? -1;
    if (label < 0 || component[start] !== -1) continue;
    const id = componentLabel.length;
    componentLabel.push(label);
    let count = 0;
    const queue = [start];
    component[start] = id;
    while (queue.length) {
      const index = queue.pop() as number;
      count += 1;
      const row = Math.floor(index / width);
      const col = index - row * width;
      for (const [dx, dy] of NEIGHBORS_4) {
        const c = col + dx;
        const r = row + dy;
        if (c < 0 || r < 0 || c >= width || r >= height) continue;
        const next = r * width + c;
        if (component[next] !== -1 || labels[next] !== label) continue;
        component[next] = id;
        queue.push(next);
      }
    }
    componentSize.push(count);
  }
  const keep = new Array<number>(planeCount).fill(-1);
  componentLabel.forEach((label, id) => {
    const current = keep[label] ?? -1;
    if (current < 0 || (componentSize[id] ?? 0) > (componentSize[current] ?? 0)) keep[label] = id;
  });
  const orphan: number[] = [];
  for (let index = 0; index < size; index += 1) {
    const id = component[index] ?? -1;
    if (id < 0) continue;
    const label = componentLabel[id] ?? -1;
    if (keep[label] === id && (componentSize[id] ?? 0) >= minPixels) continue;
    labels[index] = -2;
    orphan.push(index);
  }
  // Grow the kept planes into the orphaned pixels, nearest plane first.
  let frontier = orphan;
  while (frontier.length) {
    const updates: Array<[number, number]> = [];
    const rest: number[] = [];
    for (const index of frontier) {
      const row = Math.floor(index / width);
      const col = index - row * width;
      let picked = -1;
      for (const [dx, dy] of NEIGHBORS_4) {
        const c = col + dx;
        const r = row + dy;
        if (c < 0 || r < 0 || c >= width || r >= height) continue;
        const label = labels[r * width + c] ?? -1;
        if (label >= 0) {
          picked = label;
          break;
        }
      }
      if (picked >= 0) updates.push([index, picked]);
      else rest.push(index);
    }
    if (!updates.length) break;
    for (const [index, label] of updates) labels[index] = label;
    frontier = rest;
  }
  for (const index of frontier) labels[index] = -1;
}

/** Straighten a pixel staircase. A closed loop is split in two so it cannot collapse. */
function simplifyChain(points: DiagramPoint[], epsilon: number) {
  if (points.length < 3) return points.slice();
  const first = points[0]!;
  const last = points[points.length - 1]!;
  if (first.x !== last.x || first.y !== last.y) return rdp(points, epsilon);
  let far = 0;
  let farDist = -1;
  for (let i = 1; i < points.length - 1; i += 1) {
    const point = points[i]!;
    const dist = Math.hypot(point.x - first.x, point.y - first.y);
    if (dist > farDist) {
      farDist = dist;
      far = i;
    }
  }
  if (far <= 0) return points.slice();
  const left = rdp(points.slice(0, far + 1), epsilon);
  const right = rdp(points.slice(far), epsilon);
  return left.slice(0, -1).concat(right);
}

/**
 * Where an edge sits on a plane. Boundary chains keep the plane on their
 * right in image space, so the inward normal comes from the direction alone.
 * slope: 1 when the edge runs straight down the roof (rake), 0 when level (eave/ridge).
 * inward: >0 when the roof falls away from the edge (high side), <0 on the low side.
 */
function edgeOnPlane(a: DiagramPoint, b: DiagramPoint, plane: RasterPlane, side: 1 | -1) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  const dirE = dx / len;
  const dirN = -dy / len;
  const inE = (-dy / len) * side;
  const inN = (-dx / len) * side;
  const v = downslope(plane.azimuthDegrees);
  return {
    slope: Math.abs(dirE * v.e + dirN * v.n),
    inward: inE * v.e + inN * v.n,
    inE,
    inN,
  };
}

/** True 3D length of a plan segment lying on a plane. */
function lengthOnPlane(planMeters: number, slope: number, plane: RasterPlane) {
  if (isFlatPlane(plane)) return planMeters;
  const tan = Math.tan((Math.min(75, Math.max(0, plane.pitchDegrees)) * Math.PI) / 180);
  const rise = planMeters * slope * tan;
  return Math.hypot(planMeters, rise);
}

function classifyExterior(geom: { slope: number; inward: number }, plane: RasterPlane): TraceKind {
  if (isFlatPlane(plane)) return "eave";
  if (geom.slope >= 0.6) return "rake";
  // Low side drips off the roof. A high side on the outside of the building is
  // the top of a shed roof: it gets drip edge like a rake, not ridge cap.
  return geom.inward < 0 ? "eave" : "rake";
}

function classifyWallSide(geom: { slope: number; inward: number }, plane: RasterPlane): TraceKind {
  if (!isFlatPlane(plane) && geom.slope >= 0.6) return "step_flashing";
  return "flashing";
}

function dsmBeside(grid: RasterGrid, mid: DiagramPoint, inE: number, inN: number, pixels: number) {
  return sampleDsmHeight(grid, { x: mid.x + inE * pixels, y: mid.y - inN * pixels });
}

type TracedPiece = { kind: TraceKind | null; a: DiagramPoint; b: DiagramPoint; planMeters: number; meters: number };

/** Short pieces between two of the same kind take that kind; same-kind runs become one edge. */
function mergePieces(pieces: TracedPiece[]) {
  for (let i = 1; i < pieces.length - 1; i += 1) {
    const piece = pieces[i]!;
    const before = pieces[i - 1]!;
    const after = pieces[i + 1]!;
    if (piece.planMeters < 1.25 && before.kind && before.kind === after.kind && piece.kind !== before.kind) {
      piece.kind = before.kind;
    }
  }
  // A short stub at either end of a chain is a pixel corner, not its own edge.
  if (pieces.length >= 2) {
    const first = pieces[0]!;
    const second = pieces[1]!;
    if (first.planMeters < 1.25 && second.planMeters > first.planMeters * 2) first.kind = second.kind;
    const last = pieces[pieces.length - 1]!;
    const prior = pieces[pieces.length - 2]!;
    if (last.planMeters < 1.25 && prior.planMeters > last.planMeters * 2) last.kind = prior.kind;
  }
  const runs: Array<{ kind: TraceKind | null; points: DiagramPoint[]; meters: number }> = [];
  for (const piece of pieces) {
    const last = runs[runs.length - 1];
    const lastPoint = last?.points[last.points.length - 1];
    if (last && last.kind === piece.kind && lastPoint && lastPoint.x === piece.a.x && lastPoint.y === piece.a.y) {
      last.points.push(piece.b);
      last.meters += piece.meters;
      continue;
    }
    runs.push({ kind: piece.kind, points: [piece.a, piece.b], meters: piece.meters });
  }
  return runs;
}

/** How far (m) a traced corner may move to reach the point where its three planes meet. */
const CORNER_SNAP_METERS = 0.6;

/**
 * Where a ridge meets two hips, the hip end narrows to less than a pixel and
 * the trace stops short, so the ridge measures long and the hips short. The
 * planes are known, so put the corner where the three of them intersect.
 * Returns the traced point when three planes do not meet near it.
 */
function snapSeamCorner(
  point: DiagramPoint,
  labels: Int16Array,
  width: number,
  height: number,
  planes: RasterPlane[],
  mpp: number,
): DiagramPoint {
  const around = new Set<number>();
  for (const [dx, dy] of [[-1, -1], [0, -1], [-1, 0], [0, 0]] as const) {
    const col = point.x + dx;
    const row = point.y + dy;
    if (col < 0 || row < 0 || col >= width || row >= height) return point;
    const label = labels[row * width + col] ?? -1;
    if (label < 0) return point;
    around.add(label);
  }
  if (around.size !== 3) return point;
  // Each plane near the corner is height + gx·dx + gy·dy, in pixels.
  const [first, second, third] = [...around].map((label) => {
    const plane = planes[label]!;
    const base = planeHeightAt(plane, point, mpp);
    return {
      base,
      gx: planeHeightAt(plane, { x: point.x + 1, y: point.y }, mpp) - base,
      gy: planeHeightAt(plane, { x: point.x, y: point.y + 1 }, mpp) - base,
    };
  }) as [PlaneAt, PlaneAt, PlaneAt];
  const a1 = first.gx - second.gx;
  const b1 = first.gy - second.gy;
  const c1 = second.base - first.base;
  const a2 = first.gx - third.gx;
  const b2 = first.gy - third.gy;
  const c2 = third.base - first.base;
  const det = a1 * b2 - a2 * b1;
  if (Math.abs(det) < 1e-9) return point;
  const dx = (c1 * b2 - c2 * b1) / det;
  const dy = (a1 * c2 - a2 * c1) / det;
  if (!(Math.hypot(dx, dy) * mpp <= CORNER_SNAP_METERS)) return point;
  return { x: point.x + dx, y: point.y + dy };
}

type PlaneAt = { base: number; gx: number; gy: number };

export function traceRoofRaster(grid: RasterGrid, planes: RasterPlane[]) {
  const { width, height, metersPerPixel: mpp } = grid;
  const empty = {
    labels: new Int16Array(Math.max(0, width * height)).fill(-1),
    planeFit: 0,
    polygons: [] as DiagramPoint[][],
    edges: [] as RoofDiagram["edges"],
    lengths: {
      ridgesLf: 0,
      hipsLf: 0,
      valleysLf: 0,
      eavesLf: 0,
      rakesLf: 0,
      stepFlashingLf: 0,
      flashingLf: 0,
    } as EdgeLengths,
    unknownEdgeLf: 0,
  };
  if (!planes.length || width < 2 || height < 2 || !(mpp > 0)) return empty;

  let labels = labelRoofPixels(grid, planes);
  if (planes.some((plane) => plane.bbox) && labeledShare(grid, labels) < 0.5) {
    // Boxes that miss most of the roof mean the imagery and segments are not
    // aligned; a misplaced box would drop real roof, so label without them.
    const open = labelRoofPixels(grid, planes, false);
    if (labeledShare(grid, open) > labeledShare(grid, labels)) labels = open;
  }
  fillSeamGaps(grid, planes, labels);
  majorityFilter(labels, width, height);
  removeLabelIslands(labels, width, height, planes.length, Math.max(6, 1 / (mpp * mpp)));

  let maskCount = 0;
  let fitCount = 0;
  for (let index = 0; index < width * height; index += 1) {
    if ((grid.mask[index] ?? 0) <= 0) continue;
    maskCount += 1;
    if ((labels[index] ?? -1) >= 0) fitCount += 1;
  }
  const planeFit = maskCount > 0 ? fitCount / maskCount : 0;

  const epsilon = Math.max(1, 0.35 / mpp);
  const wallProbe = Math.max(2, 0.6 / mpp);
  const polygons: DiagramPoint[][] = [];
  const edges: RoofDiagram["edges"] = [];
  const totals = emptyTraceLengths();
  let unknownMeters = 0;

  const emit = (runs: ReturnType<typeof mergePieces>) => {
    for (const run of runs) {
      if (!run.kind) {
        unknownMeters += run.meters;
        continue;
      }
      const feet = run.meters * FT_PER_M;
      totals[run.kind] += feet;
      if (feet < 1.5) continue;
      edges.push({ kind: run.kind, feet: round1(feet), points: run.points });
    }
  };

  for (let planeIndex = 0; planeIndex < planes.length; planeIndex += 1) {
    const plane = planes[planeIndex]!;
    polygons.push(simplifyClosed(outlineLabel(labels, grid.mask, width, height, planeIndex), 1.35));
    const grouped = new Map<number, Array<{ a: DiagramPoint; b: DiagramPoint }>>();
    for (const edge of boundaryEdges(labels, grid.mask, width, height, planeIndex)) {
      const list = grouped.get(edge.neighbor) ?? [];
      list.push({ a: edge.a, b: edge.b });
      grouped.set(edge.neighbor, list);
    }
    for (const [neighbor, segs] of grouped) {
      // Each seam is measured once, from the lower-numbered plane.
      if (neighbor >= 0 && neighbor < planeIndex) continue;
      const other = neighbor >= 0 ? planes[neighbor] ?? null : null;
      if (neighbor >= 0 && !other) continue;
      for (const raw of stitchSegments(segs)) {
        const start = raw[0]!;
        const end = raw[raw.length - 1]!;
        if (other && (start.x !== end.x || start.y !== end.y)) {
          raw[0] = snapSeamCorner(start, labels, width, height, planes, mpp);
          raw[raw.length - 1] = snapSeamCorner(end, labels, width, height, planes, mpp);
        }
        const line = simplifyChain(raw, epsilon);
        const lower: TracedPiece[] = [];
        const upper: TracedPiece[] = [];
        for (let i = 1; i < line.length; i += 1) {
          const a = line[i - 1]!;
          const b = line[i]!;
          const planMeters = segmentPlanMeters(a, b, mpp);
          if (planMeters <= 0) continue;
          const mine = edgeOnPlane(a, b, plane, 1);
          if (!other) {
            lower.push({
              kind: classifyExterior(mine, plane),
              a,
              b,
              planMeters,
              meters: lengthOnPlane(planMeters, mine.slope, plane),
            });
            continue;
          }
          const theirs = edgeOnPlane(a, b, other, -1);
          const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
          const mineH = dsmBeside(grid, mid, mine.inE, mine.inN, wallProbe) ?? planeHeightAt(plane, mid, mpp);
          const theirH = dsmBeside(grid, mid, theirs.inE, theirs.inN, wallProbe) ?? planeHeightAt(other, mid, mpp);
          const step = mineH - theirH;
          if (Math.abs(step) >= WALL_STEP_METERS) {
            // A wall: the upper roof's edge drips onto the lower roof, which
            // is flashed against the wall.
            const top = step > 0 ? { plane, geom: mine } : { plane: other, geom: theirs };
            const bottom = step > 0 ? { plane: other, geom: theirs } : { plane, geom: mine };
            upper.push({
              kind: classifyExterior(top.geom, top.plane),
              a,
              b,
              planMeters,
              meters: lengthOnPlane(planMeters, top.geom.slope, top.plane),
            });
            lower.push({
              kind: classifyWallSide(bottom.geom, bottom.plane),
              a,
              b,
              planMeters,
              meters: lengthOnPlane(planMeters, bottom.geom.slope, bottom.plane),
            });
            continue;
          }
          const meters = (lengthOnPlane(planMeters, mine.slope, plane) + lengthOnPlane(planMeters, theirs.slope, other)) / 2;
          let kind: TraceKind | null = null;
          const flatMine = isFlatPlane(plane);
          const flatTheirs = isFlatPlane(other);
          if (flatMine && flatTheirs) {
            kind = null;
          } else if (flatMine || flatTheirs) {
            const sloped = flatMine ? theirs : mine;
            kind = sloped.inward < -0.2 ? "eave" : null;
          } else if (mine.inward > 0.15 && theirs.inward > 0.15) {
            kind = Math.max(mine.slope, theirs.slope) < 0.4 ? "ridge" : "hip";
          } else if (mine.inward < -0.15 && theirs.inward < -0.15) {
            kind = "valley";
          }
          lower.push({ kind, a, b, planMeters, meters });
        }
        // Seams with no known kind (pitch breaks, split planes) are not shingle edges.
        if (other) {
          emit(mergePieces(lower));
          emit(mergePieces(upper).filter((run) => run.kind));
        } else {
          emit(mergePieces(lower));
        }
      }
    }
  }
  return {
    labels,
    planeFit,
    polygons,
    edges,
    lengths: {
      ridgesLf: round1(totals.ridge),
      hipsLf: round1(totals.hip),
      valleysLf: round1(totals.valley),
      eavesLf: round1(totals.eave),
      rakesLf: round1(totals.rake),
      stepFlashingLf: round1(totals.step_flashing),
      flashingLf: round1(totals.flashing),
    } satisfies EdgeLengths,
    unknownEdgeLf: round1(metersToFeet(unknownMeters)),
  };
}

function planeHeightAt(plane: RasterPlane, point: DiagramPoint, mpp: number) {
  const east = (point.x - plane.col) * mpp;
  const north = (plane.row - point.y) * mpp;
  const v = downslope(plane.azimuthDegrees);
  const along = east * v.e + north * v.n;
  const pitch = (Math.min(75, Math.max(0, plane.pitchDegrees)) * Math.PI) / 180;
  return plane.heightMeters - along * Math.tan(pitch);
}

function sampleDsmHeight(grid: RasterGrid, point: DiagramPoint): number | null {
  if (!grid.dsm) return null;
  const candidates = [
    [Math.floor(point.x), Math.floor(point.y)],
    [Math.floor(point.x - 1e-6), Math.floor(point.y - 1e-6)],
    [Math.round(point.x - 0.5), Math.round(point.y - 0.5)],
  ];
  for (const pair of candidates) {
    const col = pair[0] ?? 0;
    const row = pair[1] ?? 0;
    if (col < 0 || row < 0 || col >= grid.width || row >= grid.height) continue;
    if ((grid.mask[row * grid.width + col] ?? 0) <= 0) continue;
    const value = grid.dsm[row * grid.width + col];
    if (value == null || !Number.isFinite(value)) continue;
    return value;
  }
  return null;
}

function segmentPlanMeters(a: DiagramPoint, b: DiagramPoint, mpp: number) {
  return Math.hypot(b.x - a.x, b.y - a.y) * mpp;
}

function polylineMeters(line: DiagramPoint[], mpp: number) {
  let meters = 0;
  for (let i = 1; i < line.length; i += 1) {
    const a = line[i - 1];
    const b = line[i];
    if (!a || !b) continue;
    meters += segmentPlanMeters(a, b, mpp);
  }
  return meters;
}

/**
 * Boundary edges of a labeled plane. Neighbor -1 is only the true exterior
 * (off-grid or mask=0). Unlabeled pixels still inside the building mask are
 * treated as non-edges so chimneys/dormers/noise don't inflate eaves/rakes.
 */
function boundaryEdges(
  labels: Int16Array,
  mask: Uint8Array,
  width: number,
  height: number,
  label: number,
) {
  const edges: Array<{ a: DiagramPoint; b: DiagramPoint; neighbor: number }> = [];
  const neighborAt = (row: number, col: number): number | null => {
    if (row < 0 || col < 0 || row >= height || col >= width) return -1;
    const index = row * width + col;
    const other = labels[index] ?? -1;
    if (other === label) return null;
    if (other >= 0) return other;
    if ((mask[index] ?? 0) <= 0) return -1;
    return null;
  };
  for (let row = 0; row < height; row += 1) {
    for (let col = 0; col < width; col += 1) {
      if (labels[row * width + col] !== label) continue;
      const north = neighborAt(row - 1, col);
      const south = neighborAt(row + 1, col);
      const west = neighborAt(row, col - 1);
      const east = neighborAt(row, col + 1);
      if (north != null) edges.push({ a: { x: col, y: row }, b: { x: col + 1, y: row }, neighbor: north });
      if (east != null) edges.push({ a: { x: col + 1, y: row }, b: { x: col + 1, y: row + 1 }, neighbor: east });
      if (south != null) edges.push({ a: { x: col + 1, y: row + 1 }, b: { x: col, y: row + 1 }, neighbor: south });
      if (west != null) edges.push({ a: { x: col, y: row + 1 }, b: { x: col, y: row }, neighbor: west });
    }
  }
  return edges;
}

/**
 * Join unit boundary segments into polylines. Open chains start where no
 * segment leads in, so a side is never cut into one-pixel pieces that fall
 * under the minimum edge length. Whatever is left is a closed loop.
 */
function stitchSegments(segments: Array<{ a: DiagramPoint; b: DiagramPoint }>) {
  const key = (point: DiagramPoint) => `${point.x},${point.y}`;
  const outgoing = new Map<string, number[]>();
  const incoming = new Map<string, number>();
  segments.forEach((segment, index) => {
    const from = key(segment.a);
    const list = outgoing.get(from) ?? [];
    list.push(index);
    outgoing.set(from, list);
    const to = key(segment.b);
    incoming.set(to, (incoming.get(to) ?? 0) + 1);
  });
  const used = new Uint8Array(segments.length);
  const lines: DiagramPoint[][] = [];
  const trace = (startIndex: number) => {
    const first = segments[startIndex];
    if (!first) return;
    used[startIndex] = 1;
    const line = [first.a, first.b];
    let current = first.b;
    for (let guard = 0; guard < segments.length + 2; guard += 1) {
      const options = outgoing.get(key(current)) ?? [];
      const nextIndex = options.find((option) => !used[option]);
      if (nextIndex == null) break;
      used[nextIndex] = 1;
      const next = segments[nextIndex];
      if (!next) break;
      current = next.b;
      line.push(current);
    }
    if (line.length >= 2) lines.push(line);
  };
  segments.forEach((segment, index) => {
    if (!used[index] && !incoming.get(key(segment.a))) trace(index);
  });
  segments.forEach((_, index) => {
    if (!used[index]) trace(index);
  });
  return lines;
}

function outlineLabel(
  labels: Int16Array,
  mask: Uint8Array,
  width: number,
  height: number,
  label: number,
) {
  const edges = boundaryEdges(labels, mask, width, height, label);
  const lines = stitchSegments(edges);
  lines.sort((a, b) => polylineMeters(b, 1) - polylineMeters(a, 1));
  return lines[0] ?? [];
}

function simplifyClosed(points: DiagramPoint[], epsilon: number) {
  if (points.length < 5) return points;
  const open = points[0] && points[points.length - 1] && points[0].x === points[points.length - 1]?.x && points[0].y === points[points.length - 1]?.y
    ? points.slice(0, -1)
    : points;
  const simplified = rdp(open, epsilon);
  if (simplified.length && simplified[0]) simplified.push(simplified[0]);
  return simplified;
}

function rdp(points: DiagramPoint[], epsilon: number): DiagramPoint[] {
  if (points.length < 3) return points.slice();
  const first = points[0];
  const last = points[points.length - 1];
  if (!first || !last) return points.slice();
  let maxDist = -1;
  let index = 0;
  for (let i = 1; i < points.length - 1; i += 1) {
    const point = points[i];
    if (!point) continue;
    const dist = pointLineDistance(point, first, last);
    if (dist > maxDist) {
      maxDist = dist;
      index = i;
    }
  }
  if (maxDist > epsilon) {
    const left = rdp(points.slice(0, index + 1), epsilon);
    const right = rdp(points.slice(index), epsilon);
    return left.slice(0, -1).concat(right);
  }
  return [first, last];
}

function pointLineDistance(point: DiagramPoint, a: DiagramPoint, b: DiagramPoint) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  // A closed loop starts and ends on one point: measure from that point.
  if (len < 1e-9) return Math.hypot(point.x - a.x, point.y - a.y);
  return Math.abs((point.x - a.x) * dy - (point.y - a.y) * dx) / len;
}

export function deriveWithRaster(input: {
  segments: SolarSegment[];
  grid: RasterGrid;
  imageryDate: string | null;
  imageryQuality: string;
  bounds: GeoBounds;
  wholeRoof?: SolarAreaStats | null;
  building?: SolarAreaStats | null;
  coverageScale?: number;
  /** When set, keep only the connected mask component under this pin. */
  seed?: LatLng | null;
  now?: Date;
}): DerivedRoof | null {
  const requestedScale =
    input.coverageScale != null && Number.isFinite(input.coverageScale)
      ? Math.max(1, input.coverageScale)
      : roofCoverageScale({ wholeRoof: input.wholeRoof, building: input.building });
  let grid = input.grid;
  let chosen = input.segments;
  let scale = requestedScale;
  if (input.seed) {
    const seedPx = projectLatLng(input.seed.lat, input.seed.lng, input.bounds);
    const filtered = keepConnectedMaskComponent(
      input.grid.mask,
      input.grid.width,
      input.grid.height,
      seedPx.x,
      seedPx.y,
    );
    grid = { ...input.grid, mask: filtered };
    const local = segmentsOnMask(input.segments, input.bounds, filtered, input.grid.width, input.grid.height);
    if (!local.length) {
      return roofFromConnectedMask({
        grid,
        bounds: input.bounds,
        imageryDate: input.imageryDate,
        imageryQuality: input.imageryQuality,
        now: input.now,
      });
    }
    // A subset must not be scaled up to the whole building, or every pin reports the same squares.
    if (local.length < input.segments.length) {
      chosen = local;
      scale = 1;
    }
  }
  const segments = scaleSegmentsForCoverage(chosen, scale);
  const ground = grid.dsm ? groundElevationMeters(grid.dsm, grid.mask) : null;
  const heights = heightsAboveGround(
    segments.map((segment) => segment.planeHeightMeters),
    ground,
  );
  const planes: RasterPlane[] = [];
  segments.forEach((segment, index) => {
    const pixel = projectLatLng(segment.center.lat, segment.center.lng, input.bounds);
    if (pixel.x < -2 || pixel.y < -2 || pixel.x > input.bounds.width + 2 || pixel.y > input.bounds.height + 2) return;
    const sw = projectLatLng(segment.bbox.sw.lat, segment.bbox.sw.lng, input.bounds);
    const ne = projectLatLng(segment.bbox.ne.lat, segment.bbox.ne.lng, input.bounds);
    const bbox: PixelBox | undefined =
      [sw.x, sw.y, ne.x, ne.y].every(Number.isFinite)
        ? {
            minCol: Math.min(sw.x, ne.x),
            maxCol: Math.max(sw.x, ne.x),
            minRow: Math.min(sw.y, ne.y),
            maxRow: Math.max(sw.y, ne.y),
          }
        : undefined;
    planes.push({
      id: `p${index + 1}`,
      bbox,
      col: pixel.x,
      row: pixel.y,
      pitchDegrees: segment.pitchDegrees,
      azimuthDegrees: segment.azimuthDegrees,
      heightMeters: segment.planeHeightMeters,
      areaMeters2: segment.areaMeters2,
    });
  });
  if (planes.length < 1) return null;
  const traced = traceRoofRaster(grid, planes);
  if (traced.planeFit < 0.35) {
    if (!input.seed) return null;
    return deriveFromSegments(chosen, {
      imageryDate: input.imageryDate,
      imageryQuality: input.imageryQuality,
      bounds: input.bounds,
      outline: "bbox",
      coverageScale: scale,
      now: input.now,
    });
  }
  const fallback = deriveFromSegments(chosen, {
    imageryDate: input.imageryDate,
    imageryQuality: input.imageryQuality,
    bounds: input.bounds,
    outline: "bbox",
    coverageScale: scale,
    now: input.now,
  });
  // Judge the trace against the roof it came from, not the rough box estimate.
  let roofPixels = 0;
  for (let index = 0; index < grid.mask.length; index += 1) if ((grid.mask[index] ?? 0) > 0) roofPixels += 1;
  const footprintSide = Math.sqrt(roofPixels * grid.metersPerPixel * grid.metersPerPixel) * FT_PER_M;
  const rasterEdges =
    traced.lengths.ridgesLf + traced.lengths.hipsLf + traced.lengths.valleysLf + traced.lengths.eavesLf + traced.lengths.rakesLf;
  const sane =
    footprintSide <= 0 ||
    (traced.lengths.eavesLf > 0 && rasterEdges > footprintSide * 2.5 && rasterEdges < footprintSide * 16);
  const lengths: EdgeLengths = sane ? traced.lengths : {
    ridgesLf: fallback.ridgesLf,
    hipsLf: fallback.hipsLf,
    valleysLf: fallback.valleysLf,
    eavesLf: fallback.eavesLf,
    rakesLf: fallback.rakesLf,
    stepFlashingLf: 0,
    flashingLf: 0,
  };
  const diagram: RoofDiagram = {
    width: input.bounds.width,
    height: input.bounds.height,
    outline: sane ? "dsm" : "bbox",
    planes: planes.map((plane, index) => ({
      id: plane.id,
      pitch: pitchLabelFromDegrees(plane.pitchDegrees),
      pitchRise: snapPitchRise(pitchRiseFromDegrees(plane.pitchDegrees)),
      azimuth: plane.azimuthDegrees,
      sqFt: round0(slopedSqFtFromMeters(plane.areaMeters2)),
      points: traced.polygons[index]?.length ? traced.polygons[index] : fallback.diagram.planes[index]?.points ?? [],
    })),
    edges: sane && traced.edges.length ? traced.edges : fallback.diagram.edges,
  };
  return assembleDerived({
    planes: segments.map((segment, index) => ({
      rise: pitchRiseFromDegrees(segment.pitchDegrees),
      sqFt: slopedSqFtFromMeters(segment.areaMeters2),
      height: heights[index] ?? segment.planeHeightMeters,
    })),
    lengths,
    imageryDate: input.imageryDate,
    imageryQuality: input.imageryQuality,
    diagram,
    outline: diagram.outline,
    planeFit: traced.planeFit,
    coverageScale: scale,
    unknownEdgeLf: sane ? traced.unknownEdgeLf : 0,
    now: input.now,
  });
}

export function pinNearSegments(pin: LatLng, segments: SolarSegment[], meters = 25) {
  const cos = Math.cos((pin.lat * Math.PI) / 180);
  return segments.some((segment) => {
    const north = (segment.center.lat - pin.lat) * 111_320;
    const east = (segment.center.lng - pin.lng) * 111_320 * Math.max(0.2, cos);
    if (Math.hypot(north, east) <= meters) return true;
    const latPad = meters / 111_320;
    const lngPad = meters / (111_320 * Math.max(0.2, cos));
    return (
      pin.lat >= segment.bbox.sw.lat - latPad &&
      pin.lat <= segment.bbox.ne.lat + latPad &&
      pin.lng >= segment.bbox.sw.lng - lngPad &&
      pin.lng <= segment.bbox.ne.lng + lngPad
    );
  });
}

/**
 * Squares for one pin: planes on the connected roof under the pin, or the
 * outline of that roof when Solar returned a different building's planes.
 * A pin that misses every roof returns no squares, so the house is not reused.
 */
export function derivePinnedRoof(input: {
  segments: SolarSegment[];
  seed: LatLng;
  grid: RasterGrid | null;
  bounds: GeoBounds | null;
  imageryDate: string | null;
  imageryQuality: string;
  buildingId?: string;
  wholeRoof?: SolarAreaStats | null;
  building?: SolarAreaStats | null;
  coverageScale?: number;
  now?: Date;
}): { roof: DerivedRoof | null; componentKey: string; roofFound: boolean } {
  const buildingId = input.buildingId ?? "";
  if (input.grid && input.bounds) {
    const seedPx = projectLatLng(input.seed.lat, input.seed.lng, input.bounds);
    const onRoof = maskHasRoofAt(input.grid.mask, input.grid.width, input.grid.height, seedPx.x, seedPx.y, 6);
    if (!onRoof) return { roof: null, componentKey: "", roofFound: false };
    const filtered = keepConnectedMaskComponent(
      input.grid.mask,
      input.grid.width,
      input.grid.height,
      seedPx.x,
      seedPx.y,
    );
    const local = segmentsOnMask(input.segments, input.bounds, filtered, input.grid.width, input.grid.height);
    const roof = deriveWithRaster({
      segments: input.segments,
      grid: input.grid,
      imageryDate: input.imageryDate,
      imageryQuality: input.imageryQuality,
      bounds: input.bounds,
      wholeRoof: local.length === input.segments.length ? input.wholeRoof : null,
      building: local.length === input.segments.length ? input.building : null,
      coverageScale: local.length && local.length < input.segments.length ? 1 : input.coverageScale,
      seed: input.seed,
      now: input.now,
    });
    const parts = local.length ? segmentComponentParts(local) : [maskCentroidKey(filtered, input.grid.width, input.grid.height, input.bounds)];
    return {
      roof,
      componentKey: roof ? structureComponentKey(buildingId, parts.filter(Boolean)) : "",
      roofFound: true,
    };
  }
  if (!input.segments.length) return { roof: null, componentKey: "", roofFound: false };
  const roof = deriveFromSegments(input.segments, {
    imageryDate: input.imageryDate,
    imageryQuality: input.imageryQuality,
    wholeRoof: input.wholeRoof,
    building: input.building,
    coverageScale: input.coverageScale,
    now: input.now,
  });
  return {
    roof,
    componentKey: structureComponentKey(buildingId, segmentComponentParts(input.segments)),
    roofFound: true,
  };
}

export function diagramFromDrawing(drawing: RoofDrawing, width: number, height: number): RoofDiagram {
  const scale = drawing.feetPerPixel;
  return {
    width: width || 640,
    height: height || 640,
    outline: "trace",
    planes: drawing.facets.map((facet) => {
      const points = facetPoints(drawing, facet);
      const plan = scale && scale > 0 ? polygonAreaPx(points) * scale * scale : 0;
      const sqFt = plan * slopeFactor(facet.pitchRise);
      return {
        id: facet.id,
        pitch: pitchLabel(facet.pitchRise),
        pitchRise: snapPitchRise(facet.pitchRise),
        azimuth: 0,
        sqFt: round0(sqFt),
        points: points.map((point) => ({ x: point.x, y: point.y })),
      };
    }),
    edges: drawing.edges.flatMap((edge) => {
      const a = drawing.points.find((point) => point.id === edge.a);
      const b = drawing.points.find((point) => point.id === edge.b);
      if (!a || !b) return [];
      const kind = toDiagramKind(edge.kind);
      if (!kind) return [];
      return [{ kind, feet: round1(edgeLengthFeet(drawing, edge)), points: [{ x: a.x, y: a.y }, { x: b.x, y: b.y }] }];
    }),
  };
}

function toDiagramKind(kind: string): DiagramEdgeKind | null {
  if (kind === "ridge" || kind === "hip" || kind === "valley" || kind === "eave" || kind === "rake" || kind === "step_flashing" || kind === "flashing") {
    return kind;
  }
  if (kind === "drip") return "eave";
  return null;
}

export function measurementFromDrawing(drawing: RoofDrawing, width: number, height: number): DerivedRoof {
  const totals = measureRoof(drawing);
  const diagram = diagramFromDrawing(drawing, width, height);
  const bands = pitchBandsFromPlanes(
    diagram.planes.map((plane) => ({ rise: plane.pitchRise, sqFt: plane.sqFt })),
    totals.surfaceSqFt,
  );
  const rises = bands.map((band) => band.rise);
  const minRise = rises.length ? Math.min(...rises) : 0;
  const maxRise = rises.length ? Math.max(...rises) : 0;
  const predominantPitch = bands[0]?.pitch || totals.predominantPitch || "0/12";
  const pitchRange = !rises.length || minRise === maxRise ? predominantPitch : `${minRise}/12–${maxRise}/12`;
  const steepSqFt = round0(diagram.planes.filter((plane) => plane.pitchRise >= 8).reduce((sum, plane) => sum + plane.sqFt, 0));
  const waste = snapWasteChoice(drawing.wastePercent || 15);
  const squares = totals.squares;
  return {
    totalSquares: squares,
    totalAreaSqFt: round0(totals.surfaceSqFt),
    wastePercent: waste,
    suggestedWastePercent: waste,
    suggestedSquares: orderFromWaste(squares, waste).orderSquares,
    pitchSummary: pitchRange,
    predominantPitch,
    pitchRange,
    facets: totals.facetCount,
    ridgesLf: round1(totals.lengths.ridge),
    hipsLf: round1(totals.lengths.hip),
    valleysLf: round1(totals.lengths.valley),
    eavesLf: round1(totals.lengths.eave),
    rakesLf: round1(totals.lengths.rake),
    stepFlashingLf: round1(totals.lengths.step_flashing),
    flashingLf: round1(totals.lengths.flashing),
    // Drip edge runs along every eave and rake; edges marked "drip" add to that.
    dripEdgeLf: round1(totals.lengths.eave + totals.lengths.rake + totals.lengths.drip),
    stories: 1,
    layers: 1,
    roofType: roofTypeLabel({
      facets: totals.facetCount,
      hipsLf: totals.lengths.hip,
      valleysLf: totals.lengths.valley,
      rakesLf: totals.lengths.rake,
      ridgesLf: totals.lengths.ridge,
    }),
    confidence: "high",
    confidenceScore: 90,
    confidenceNotes: [{ tone: "good", text: "Traced on an aerial photo and scaled by the estimator" }],
    imageryDate: null,
    imageryQuality: "",
    pitchBands: bands,
    steepSqFt,
    steepPercent: totals.surfaceSqFt > 0 ? Math.round((steepSqFt / totals.surfaceSqFt) * 100) : 0,
    steepSquares: squaresFromSqFt(steepSqFt),
    diagram,
    wasteReason: "in-house trace",
    disclaimer: "In-house trace. Confirm the scale before you quote.",
    outline: "trace",
    planeFit: 1,
    calcVersion: 0,
    areaScale: 1,
  };
}

export type MeasurementAdjustments = {
  totalSquares?: number;
  predominantPitch?: string;
  facets?: number;
  ridgesLf?: number;
  hipsLf?: number;
  valleysLf?: number;
  eavesLf?: number;
  rakesLf?: number;
  stepFlashingLf?: number;
  stories?: number;
  layers?: number;
  roofType?: string;
  wastePercent?: number;
};

export function applyMeasurementAdjustments(base: DerivedRoof, patch: MeasurementAdjustments): DerivedRoof {
  const next = { ...base };
  if (patch.totalSquares != null && Number.isFinite(patch.totalSquares)) {
    const squares = Math.max(0, patch.totalSquares);
    const ratio = base.totalSquares > 0 ? squares / base.totalSquares : 1;
    next.totalSquares = round2(squares);
    next.totalAreaSqFt = sqFtFromSquares(next.totalSquares);
    next.pitchBands = base.pitchBands.map((band) => ({
      ...band,
      sqFt: round0(band.sqFt * ratio),
    }));
    next.steepSqFt = round0(base.steepSqFt * ratio);
    next.steepSquares = squaresFromSqFt(next.steepSqFt);
    next.steepPercent = next.totalAreaSqFt > 0 ? Math.round((next.steepSqFt / next.totalAreaSqFt) * 100) : 0;
  }
  if (patch.predominantPitch?.trim()) next.predominantPitch = patch.predominantPitch.trim();
  if (patch.facets != null && Number.isFinite(patch.facets)) next.facets = Math.max(0, Math.round(patch.facets));
  if (patch.ridgesLf != null) next.ridgesLf = round1(Math.max(0, patch.ridgesLf));
  if (patch.hipsLf != null) next.hipsLf = round1(Math.max(0, patch.hipsLf));
  if (patch.valleysLf != null) next.valleysLf = round1(Math.max(0, patch.valleysLf));
  if (patch.eavesLf != null) next.eavesLf = round1(Math.max(0, patch.eavesLf));
  if (patch.rakesLf != null) next.rakesLf = round1(Math.max(0, patch.rakesLf));
  if (patch.stepFlashingLf != null) next.stepFlashingLf = round1(Math.max(0, patch.stepFlashingLf));
  if (patch.stories != null) next.stories = Math.min(6, Math.max(1, Math.round(patch.stories)));
  if (patch.layers != null) next.layers = Math.min(6, Math.max(1, Math.round(patch.layers)));
  if (patch.roofType?.trim()) next.roofType = patch.roofType.trim();
  if (patch.wastePercent != null && Number.isFinite(patch.wastePercent)) {
    next.wastePercent = snapWasteChoice(patch.wastePercent);
  }
  next.dripEdgeLf = round1(next.eavesLf + next.rakesLf);
  next.suggestedSquares = orderFromWaste(next.totalSquares, next.wastePercent).orderSquares;
  next.pitchSummary = next.pitchRange || next.predominantPitch;
  return next;
}

export function derivedFromLengths(input: {
  totalSquares?: number | null;
  totalAreaSqFt?: number | null;
  wastePercent?: number | null;
  pitchSummary?: string | null;
  ridgesLf?: number | null;
  hipsLf?: number | null;
  valleysLf?: number | null;
  eavesLf?: number | null;
  rakesLf?: number | null;
  stepFlashingLf?: number | null;
  dripEdgeLf?: number | null;
  facets?: number | null;
  stories?: number | null;
  layers?: number | null;
  roofType?: string | null;
  disclaimer: string;
  note: string;
  confidence?: DerivedRoof["confidence"];
  confidenceScore?: number;
}): DerivedRoof {
  const squares = round2(input.totalSquares ?? (input.totalAreaSqFt ? input.totalAreaSqFt / 100 : 0));
  const area = input.totalAreaSqFt && input.totalAreaSqFt > 0 ? round0(input.totalAreaSqFt) : sqFtFromSquares(squares);
  const pitches = [...(input.pitchSummary ?? "").matchAll(/(\d+)\s*\/\s*12/g)].map((match) => Number(match[1]));
  const predominantPitch = pitches.length ? `${pitches[0]}/12` : input.pitchSummary?.trim() || "—";
  const pitchRange =
    pitches.length > 1 ? `${Math.min(...pitches)}/12–${Math.max(...pitches)}/12` : predominantPitch;
  const waste = snapWasteChoice(input.wastePercent ?? 10);
  const ridgesLf = round1(input.ridgesLf ?? 0);
  const hipsLf = round1(input.hipsLf ?? 0);
  const valleysLf = round1(input.valleysLf ?? 0);
  const eavesLf = round1(input.eavesLf ?? 0);
  const rakesLf = round1(input.rakesLf ?? 0);
  const facets = input.facets ?? 0;
  const roofType =
    input.roofType?.trim() ||
    roofTypeLabel({ facets, hipsLf, valleysLf, rakesLf, ridgesLf });
  const bands: PitchBand[] = pitches.length
    ? [
        {
          pitch: predominantPitch,
          rise: pitches[0] ?? 0,
          sqFt: area,
          percent: 100,
        },
      ]
    : [];
  return {
    totalSquares: squares,
    totalAreaSqFt: area,
    wastePercent: waste,
    suggestedWastePercent: waste,
    suggestedSquares: orderFromWaste(squares, waste).orderSquares,
    pitchSummary: pitchRange,
    predominantPitch,
    pitchRange,
    facets,
    ridgesLf,
    hipsLf,
    valleysLf,
    eavesLf,
    rakesLf,
    stepFlashingLf: round1(input.stepFlashingLf ?? 0),
    dripEdgeLf: round1(input.dripEdgeLf ?? eavesLf + rakesLf),
    stories: input.stories ?? 1,
    layers: input.layers ?? 1,
    roofType,
    confidence: input.confidence ?? "high",
    confidenceScore: input.confidenceScore ?? 90,
    confidenceNotes: [{ tone: "good", text: input.note }],
    imageryDate: null,
    imageryQuality: "",
    pitchBands: bands,
    steepSqFt: 0,
    steepPercent: 0,
    steepSquares: 0,
    diagram: { width: 0, height: 0, outline: "none", planes: [], edges: [] },
    wasteReason: input.note,
    disclaimer: input.disclaimer,
    outline: "none",
    planeFit: 1,
    calcVersion: 0,
    areaScale: 1,
  };
}

export function eagleviewShape(roof: Pick<
  DerivedRoof,
  | "totalSquares"
  | "totalAreaSqFt"
  | "wastePercent"
  | "suggestedSquares"
  | "pitchSummary"
  | "ridgesLf"
  | "hipsLf"
  | "valleysLf"
  | "eavesLf"
  | "rakesLf"
  | "dripEdgeLf"
  | "stepFlashingLf"
  | "facets"
  | "disclaimer"
>) {
  return {
    totalSquares: roof.totalSquares,
    totalAreaSqFt: roof.totalAreaSqFt,
    wastePercent: roof.wastePercent,
    suggestedSquares: roof.suggestedSquares,
    pitchSummary: roof.pitchSummary,
    ridgesLf: roof.ridgesLf,
    hipsLf: roof.hipsLf,
    valleysLf: roof.valleysLf,
    eavesLf: roof.eavesLf,
    rakesLf: roof.rakesLf,
    dripEdgeLf: roof.dripEdgeLf,
    stepFlashingLf: roof.stepFlashingLf,
    flashingLf: 0,
    parapetWallsLf: 0,
    facets: roof.facets,
    notes: roof.disclaimer,
    source: "satellite_ai" as const,
  };
}
