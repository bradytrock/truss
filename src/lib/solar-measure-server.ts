import { catalogSellUnitPrice, effectiveCatalogMargin } from "@/lib/catalog-margin";
import { parseEagleviewMeasurements, type EagleviewMeasurements } from "@/lib/eagleview";
import { geocodeAddress } from "@/lib/geocode-server";
import { isValidLatLng, jobSiteQuery } from "@/lib/project-map-logic";
import { parseRoofDrawing } from "@/lib/roof-measure";
import { SATELLITE_CSS_SIZE, SATELLITE_ZOOM } from "@/lib/roof-measure-satellite";
import { fetchSatelliteImage } from "@/lib/roof-measure-satellite-server";
import { rateLimit } from "@/lib/share-rate-limit";
import { gridFromSolarLayers } from "@/lib/solar-imagery";
import {
  applyMeasurementAdjustments,
  coordKey,
  derivedFromLengths,
  deriveFromSegments,
  derivePinnedRoof,
  eagleviewShape,
  measurementFromDrawing,
  mergeEdgeHint,
  normalizeAddressKey,
  parseBuildingInsights,
  pinNearSegments,
  priceRangeForRoof,
  SATELLITE_DISCLAIMER,
  slimBuildingInsights,
  solarMeasurementIsCurrent,
  versionNote,
  type DerivedRoof,
  type GeoBounds,
  type MeasurementAdjustments,
  type MeasurementSource,
} from "@/lib/solar-roof";
import {
  combinedRoofFromStructures,
  metersBetween,
  parseStructurePins,
  resolveStoredRoof,
  roofFromApproxSquares,
  type MeasuredStructure,
  type MeasurementStructurePin,
} from "@/lib/solar-structures";
import { isStorageConfigured, uploadObject } from "@/lib/storage/object-store";
import type { Database, Json } from "@/lib/supabase/database.types";
import type { SupabaseClient } from "@supabase/supabase-js";

export const MEASUREMENT_MIGRATION = "supabase/migrations/20261208120000_satellite_roof_measurements.sql";
export const STRUCTURES_MIGRATION = "supabase/migrations/20261208210000_measurement_structures.sql";
const FRESH_MS = 30 * 24 * 60 * 60 * 1000;
const PENDING_STALE_MS = 3 * 60 * 1000;

type Client = SupabaseClient<Database>;
type MeasurementRow = Database["public"]["Tables"]["job_measurements"]["Row"];
type CacheRow = Database["public"]["Tables"]["solar_measurement_cache"]["Row"];

export type MeasurementView = {
  id: string;
  jobId: string;
  source: MeasurementSource;
  version: number;
  status: "pending" | "ready" | "failed";
  externalId: string;
  addressKey: string;
  createdAt: string;
  updatedAt: string;
  adjusted: boolean;
  error: string;
  imageUrl: string;
  imageWidth: number;
  imageHeight: number;
  versionNote: string;
  roof: DerivedRoof | null;
  structures: MeasuredStructure[];
};

type SolarImage = { bytes: Buffer; contentType: string; width: number; height: number };

type SolarFetch =
  | {
      ok: true;
      roof: DerivedRoof;
      insights: Json;
      image: SolarImage | null;
      segments: Json;
      roofFound: boolean;
      buildingId: string;
      componentKey: string;
    }
  | { ok: false; code: "no_coverage" | "upstream" | "missing_key"; error: string };

const inflight = new Map<string, Promise<SolarFetch>>();

export function solarApiKey() {
  return (process.env.GOOGLE_SOLAR_API_KEY || process.env.GOOGLE_MAPS_API_KEY || "").trim();
}

export function solarConfigured() {
  return Boolean(solarApiKey());
}

export function isMissingMeasurementTable(error: { message?: string; code?: string } | null | undefined) {
  if (!error) return false;
  if (error.code === "42P01" || error.code === "PGRST205") {
    const message = (error.message ?? "").toLowerCase();
    if (!message) return error.code === "42P01";
    return (
      message.includes("job_measurements") ||
      message.includes("solar_measurement_cache") ||
      message.includes("company_measure_settings") ||
      error.code === "42P01"
    );
  }
  const message = (error.message ?? "").toLowerCase();
  return (
    message.includes("job_measurements") ||
    message.includes("solar_measurement_cache") ||
    message.includes("company_measure_settings")
  );
}

export function missingMeasurementMessage() {
  return `Run ${MEASUREMENT_MIGRATION} in the Supabase SQL editor to save satellite measurements. EagleView and in-house traces still show here.`;
}

function asRecord(value: unknown): Record<string, unknown> {
  if (value && typeof value === "object" && !Array.isArray(value)) return value as Record<string, unknown>;
  return {};
}

function num(value: unknown) {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() && Number.isFinite(Number(value))) return Number(value);
  return null;
}

function isSource(value: string): value is MeasurementSource {
  return value === "eagleview" || value === "in_house" || value === "satellite_ai" || value === "manual";
}

function isFresh(iso: string) {
  const at = Date.parse(iso);
  return Number.isFinite(at) && Date.now() - at < FRESH_MS;
}

function cacheIsUsable(row: CacheRow) {
  if (!isFresh(row.fetched_at)) return false;
  if (row.not_found) return true;
  const derived = asRecord(row.derived);
  const version = typeof derived.calcVersion === "number" ? derived.calcVersion : 0;
  return solarMeasurementIsCurrent({ calcVersion: version });
}

function stripKey(text: string, key: string) {
  return (key ? text.replaceAll(key, "…") : text).slice(0, 240);
}

export function roofFromRow(row: MeasurementRow): DerivedRoof | null {
  const storedRecord = asRecord(asRecord(row.measurements).derived);
  const stored =
    storedRecord.totalSquares != null || storedRecord.diagram ? (storedRecord as unknown as DerivedRoof) : null;
  const resolved = resolveStoredRoof({
    adjusted: row.adjusted === true,
    derived: stored,
    structures: structuresFromRow(row),
  });
  if (resolved) return resolved;
  if (stored) return stored;
  if (row.status !== "ready") return null;
  const source = isSource(row.source) ? row.source : "manual";
  return derivedFromLengths({
    totalSquares: num(row.total_squares),
    totalAreaSqFt: num(row.total_area_sq_ft),
    wastePercent: num(row.waste_percent),
    pitchSummary: row.pitch_summary || row.predominant_pitch,
    ridgesLf: num(row.ridges_lf),
    hipsLf: num(row.hips_lf),
    valleysLf: num(row.valleys_lf),
    eavesLf: num(row.eaves_lf),
    rakesLf: num(row.rakes_lf),
    stepFlashingLf: num(row.step_flashing_lf),
    dripEdgeLf: num(row.drip_edge_lf),
    facets: row.facets,
    stories: row.stories,
    layers: row.layers,
    roofType: row.roof_type,
    disclaimer:
      source === "satellite_ai"
        ? SATELLITE_DISCLAIMER
        : source === "eagleview"
          ? "EagleView report."
          : source === "in_house"
            ? "In-house trace. Confirm the scale before you quote."
            : "Manual measurement.",
    note: row.roof_type || source,
    confidence: row.confidence === "high" || row.confidence === "medium" || row.confidence === "low" ? row.confidence : "medium",
    confidenceScore: row.confidence_score ?? undefined,
  });
}

export function viewFromRow(row: MeasurementRow, previousAt: string | null): MeasurementView {
  const source = isSource(row.source) ? row.source : "manual";
  const status = row.status === "ready" || row.status === "failed" ? row.status : "pending";
  return {
    id: row.id,
    jobId: row.job_id,
    source,
    version: row.version,
    status,
    externalId: row.external_id,
    addressKey: row.address_key,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    adjusted: row.adjusted,
    error: row.error,
    imageUrl: row.image_path,
    imageWidth: row.image_width,
    imageHeight: row.image_height,
    versionNote: versionNote(row.version, previousAt),
    roof: status === "ready" ? roofFromRow(row) : null,
    structures: structuresFromRow(row),
  };
}

function columnsFromRoof(
  roof: DerivedRoof,
  source: MeasurementSource,
  extras?: { structures?: MeasuredStructure[]; structureRoofs?: MeasuredStructure[] },
) {
  const shape = eagleviewShape(roof);
  const structures = extras?.structureRoofs ?? extras?.structures ?? [];
  return {
    imagery_date: roof.imageryDate,
    imagery_quality: roof.imageryQuality,
    confidence: roof.confidence,
    confidence_score: roof.confidenceScore,
    confidence_notes: roof.confidenceNotes as unknown as Json,
    total_squares: roof.totalSquares,
    total_area_sq_ft: roof.totalAreaSqFt,
    waste_percent: roof.wastePercent,
    suggested_waste_percent: roof.suggestedWastePercent,
    suggested_squares: roof.suggestedSquares,
    pitch_summary: roof.pitchSummary,
    predominant_pitch: roof.predominantPitch,
    pitch_range: roof.pitchRange,
    facets: roof.facets,
    ridges_lf: roof.ridgesLf,
    hips_lf: roof.hipsLf,
    valleys_lf: roof.valleysLf,
    eaves_lf: roof.eavesLf,
    rakes_lf: roof.rakesLf,
    step_flashing_lf: roof.stepFlashingLf,
    drip_edge_lf: roof.dripEdgeLf,
    stories: roof.stories,
    layers: roof.layers,
    roof_type: roof.roofType,
    measurements: {
      ...shape,
      source,
      derived: roof,
      structures,
      combined: roof,
    } as unknown as Json,
    diagram: roof.diagram as unknown as Json,
    structures: structures.map((item) => ({
      id: item.id,
      name: item.name,
      lat: item.lat,
      lng: item.lng,
      isMain: item.isMain,
      included: item.included,
      distanceM: item.distanceM,
      insideParcel: item.insideParcel,
      roofFound: item.roofFound,
      approxSquares: item.approxSquares,
      buildingId: item.buildingId,
      dedupeKey: item.dedupeKey ?? "",
      error: item.error,
      imageUrl: item.imageUrl ?? "",
      imageWidth: item.imageWidth ?? 0,
      imageHeight: item.imageHeight ?? 0,
    })) as unknown as Json,
    status: "ready" as const,
    error: "",
    updated_at: new Date().toISOString(),
  };
}

function structuresFromRow(row: MeasurementRow): MeasuredStructure[] {
  const fromMeasurements = asRecord(row.measurements).structures;
  const fromColumn = Array.isArray(row.structures) ? (row.structures as unknown[]) : [];
  const measurementList = Array.isArray(fromMeasurements) ? (fromMeasurements as unknown[]) : [];
  const measurementHasRoof = measurementList.some((item) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) return false;
    const roof = (item as { roof?: { totalSquares?: unknown } }).roof;
    return roof != null && roof.totalSquares != null;
  });
  const columnHasSquares = fromColumn.some((item) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) return false;
    const squares = (item as { approxSquares?: unknown }).approxSquares;
    return typeof squares === "number" && squares > 0;
  });
  // Pins saved without roofs must not hide per-structure squares stored on the column.
  const detailed = measurementHasRoof || !columnHasSquares ? measurementList : fromColumn;
  if (!detailed.length) {
    return parseStructurePins(row.structures).map((pin) => ({
      ...pin,
      distanceM: null,
      insideParcel: null,
      roofFound: false,
      approxSquares: null,
      roof: null,
      error: "",
      buildingId: "",
    }));
  }
  return detailed.flatMap((item) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) return [];
    const rowItem = item as Record<string, unknown>;
    const pin = parseStructurePins([item])[0];
    if (!pin) return [];
    const roofRaw = rowItem.roof;
    const parsedRoof =
      roofRaw && typeof roofRaw === "object" && !Array.isArray(roofRaw) && (roofRaw as { totalSquares?: unknown }).totalSquares != null
        ? (roofRaw as DerivedRoof)
        : null;
    const approxSquares = num(rowItem.approxSquares) ?? parsedRoof?.totalSquares ?? null;
    const roof = parsedRoof ?? (approxSquares != null ? roofFromApproxSquares(approxSquares, pin.name) : null);
    return [
      {
        ...pin,
        distanceM: num(rowItem.distanceM),
        insideParcel: typeof rowItem.insideParcel === "boolean" ? rowItem.insideParcel : null,
        roofFound: rowItem.roofFound === true || Boolean(roof),
        approxSquares,
        roof,
        error: typeof rowItem.error === "string" ? rowItem.error : "",
        buildingId: typeof rowItem.buildingId === "string" ? rowItem.buildingId : "",
        dedupeKey: typeof rowItem.dedupeKey === "string" ? rowItem.dedupeKey : "",
        imageUrl: typeof rowItem.imageUrl === "string" ? rowItem.imageUrl : "",
        imageWidth: num(rowItem.imageWidth) ?? 0,
        imageHeight: num(rowItem.imageHeight) ?? 0,
      },
    ];
  });
}

export function staticMapBounds(lat: number, lng: number, width: number, height: number): GeoBounds {
  const world = 256 * 2 ** SATELLITE_ZOOM;
  const half = SATELLITE_CSS_SIZE / 2;
  const x = ((lng + 180) / 360) * world;
  const latRad = (lat * Math.PI) / 180;
  const merc = Math.log(Math.tan(Math.PI / 4 + latRad / 2));
  const y = world * (0.5 - merc / (2 * Math.PI));
  const west = ((x - half) / world) * 360 - 180;
  const east = ((x + half) / world) * 360 - 180;
  const north = (Math.atan(Math.sinh(Math.PI * (1 - (2 * (y - half)) / world))) * 180) / Math.PI;
  const south = (Math.atan(Math.sinh(Math.PI * (1 - (2 * (y + half)) / world))) * 180) / Math.PI;
  return { west, south, east, north, width, height };
}

function withKey(url: string, key: string) {
  const next = new URL(url);
  if (!next.searchParams.get("key")) next.searchParams.set("key", key);
  return next.toString();
}

async function fetchBuffer(url: string, key: string) {
  const response = await fetch(withKey(url, key), { cache: "no-store", signal: AbortSignal.timeout(25000) });
  if (!response.ok) return null;
  const length = Number(response.headers.get("content-length") ?? 0);
  if (length > 20_000_000) return null;
  const bytes = await response.arrayBuffer();
  if (bytes.byteLength > 20_000_000) return null;
  return bytes;
}

async function fetchBuildingInsights(lat: number, lng: number, key: string) {
  const url = new URL("https://solar.googleapis.com/v1/buildingInsights:findClosest");
  url.searchParams.set("location.latitude", String(lat));
  url.searchParams.set("location.longitude", String(lng));
  url.searchParams.set("requiredQuality", "LOW");
  url.searchParams.set("key", key);
  const response = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(20000) });
  const text = await response.text();
  if (response.status === 404 || text.includes("NOT_FOUND")) {
    return { ok: false as const, code: "no_coverage" as const, error: "No building within about 50 meters of this address." };
  }
  if (!response.ok) {
    const denied = response.status === 403 || text.includes("PERMISSION_DENIED") || text.toLowerCase().includes("solar");
    return {
      ok: false as const,
      code: "upstream" as const,
      error: denied
        ? "Enable the Solar API for this Google key, and allow the Solar API on the key restrictions."
        : `Solar lookup failed (${response.status}). ${stripKey(text, key)}`,
    };
  }
  try {
    return { ok: true as const, body: JSON.parse(text) as unknown };
  } catch {
    return { ok: false as const, code: "upstream" as const, error: "Solar returned a response this app could not read." };
  }
}

function coverageRadius(segments: ReturnType<typeof parseBuildingInsights>["segments"], center: { lat: number; lng: number }) {
  let farthest = 30;
  const cos = Math.cos((center.lat * Math.PI) / 180);
  for (const segment of segments) {
    for (const point of [segment.center, segment.bbox.sw, segment.bbox.ne]) {
      const north = (point.lat - center.lat) * 111_320;
      const east = (point.lng - center.lng) * 111_320 * cos;
      farthest = Math.max(farthest, Math.hypot(north, east));
    }
  }
  return Math.min(100, Math.ceil(farthest + 8));
}

async function fetchSolarRoof(lat: number, lng: number, key: string): Promise<SolarFetch> {
  const insights = await fetchBuildingInsights(lat, lng, key);
  if (!insights.ok && insights.code === "upstream") return insights;
  const parsed = insights.ok ? parseBuildingInsights(insights.body) : null;
  const segments = parsed?.segments ?? [];
  const seed = { lat, lng };
  const center = parsed?.center ?? seed;
  const coverage = {
    wholeRoof: parsed?.wholeRoof,
    building: parsed?.building,
    coverageScale: parsed?.coverageScale,
  };
  const buildingId =
    insights.ok && typeof asRecord(insights.body).name === "string" ? String(asRecord(insights.body).name) : "";
  // Only start from the full building when this pin actually sits on those planes.
  // A garage pin that resolved to the house must not copy the house squares.
  let roof: DerivedRoof | null =
    segments.length && pinNearSegments(seed, segments, 25)
      ? deriveFromSegments(segments, {
          imageryDate: parsed?.imageryDate,
          imageryQuality: parsed?.imageryQuality,
          outline: "bbox",
          ...coverage,
        })
      : null;
  let componentKey = "";
  let image: SolarImage | null = null;
  let roofFound = Boolean(roof);
  const layerAttempts = [
    { quality: "HIGH", pixelSize: "0.1" },
    { quality: "LOW", pixelSize: "0.25" },
  ];
  try {
    for (const attempt of layerAttempts) {
      if (image) break;
      const layersUrl = new URL("https://solar.googleapis.com/v1/dataLayers:get");
      layersUrl.searchParams.set("location.latitude", String(seed.lat));
      layersUrl.searchParams.set("location.longitude", String(seed.lng));
      layersUrl.searchParams.set("radiusMeters", String(segments.length ? Math.max(coverageRadius(segments, seed), 40) : 50));
      layersUrl.searchParams.set("view", "IMAGERY_LAYERS");
      layersUrl.searchParams.set("requiredQuality", attempt.quality);
      layersUrl.searchParams.set("pixelSizeMeters", attempt.pixelSize);
      layersUrl.searchParams.set("key", key);
      const layersResponse = await fetch(layersUrl, { cache: "no-store", signal: AbortSignal.timeout(20000) });
      if (!layersResponse.ok) continue;
      const layers = asRecord(await layersResponse.json());
      const rgbUrl = typeof layers.rgbUrl === "string" ? layers.rgbUrl : "";
      const maskUrl = typeof layers.maskUrl === "string" ? layers.maskUrl : "";
      const dsmUrl = typeof layers.dsmUrl === "string" ? layers.dsmUrl : "";
      if (!rgbUrl || !maskUrl || !dsmUrl) continue;
      const [rgb, mask, dsm] = await Promise.all([
        fetchBuffer(rgbUrl, key),
        fetchBuffer(maskUrl, key),
        fetchBuffer(dsmUrl, key),
      ]);
      if (!rgb || !mask || !dsm) continue;
      // The layers are cut around the pin, so frame them on the pin, not the building center.
      const grid = await gridFromSolarLayers({ rgb, mask, dsm, center: seed });
      if (!grid) continue;
      image = { bytes: grid.png, contentType: "image/png", width: grid.bounds.width, height: grid.bounds.height };
      const pinned = derivePinnedRoof({
        segments,
        seed,
        grid: grid.grid,
        bounds: grid.bounds,
        imageryDate: parsed?.imageryDate ?? null,
        imageryQuality: parsed?.imageryQuality ?? "",
        buildingId,
        ...coverage,
      });
      if (pinned.roof) {
        roof = pinned.roof;
        componentKey = pinned.componentKey;
        roofFound = pinned.roofFound;
      } else if (!pinned.roofFound && !pinNearSegments(seed, segments, 18)) {
        roof = null;
        componentKey = "";
        roofFound = false;
      }
    }
  } catch {
    // Data layers are optional. Segment totals still stand when the pin is on them.
  }
  if (!image && roof) {
    const photo = await fetchSatelliteImage(center.lat, center.lng);
    if (photo.ok) {
      const bounds = staticMapBounds(center.lat, center.lng, photo.width, photo.height);
      image = { bytes: Buffer.from(photo.bytes), contentType: photo.contentType, width: photo.width, height: photo.height };
      if (!componentKey) {
        const pinned = derivePinnedRoof({
          segments,
          seed,
          grid: null,
          bounds,
          imageryDate: parsed?.imageryDate ?? null,
          imageryQuality: parsed?.imageryQuality ?? "",
          buildingId,
          ...coverage,
        });
        if (pinned.roof && pinNearSegments(seed, segments, 25)) {
          roof = pinned.roof;
          componentKey = pinned.componentKey;
        }
      }
    }
  }
  if (!roof) {
    const message = insights.ok
      ? "No roof under this pin."
      : insights.error || "No building within about 50 meters of this pin.";
    return { ok: false, code: "no_coverage", error: message };
  }
  // Same building and same area is one roof. A different footprint under another pin still adds.
  if (buildingId) componentKey = `${buildingId}|${Math.round(roof.totalAreaSqFt)}`;
  roof = await maybeRefineEdges(image, roof);
  const insightsJson = insights.ok ? (slimBuildingInsights(insights.body) as unknown as Json) : {};
  return {
    ok: true,
    roof,
    insights: insightsJson,
    image,
    segments: asRecord(insightsJson).roofSegmentStats as Json,
    roofFound,
    buildingId,
    componentKey,
  };
}

async function maybeRefineEdges(image: SolarImage | null, roof: DerivedRoof) {
  if (process.env.SOLAR_EDGE_AI !== "1" || !image || roof.outline === "dsm" || roof.outline === "trace") return roof;
  const key = process.env.OPENAI_API_KEY?.trim();
  if (!key) return roof;
  try {
    const dataUrl = `data:${image.contentType};base64,${image.bytes.toString("base64")}`;
    const response = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      signal: AbortSignal.timeout(20000),
      body: JSON.stringify({
        model: "gpt-4o-mini",
        temperature: 0,
        max_tokens: 300,
        response_format: { type: "json_object" },
        messages: [
          {
            role: "user",
            content: [
              {
                type: "text",
                text: "Estimate roof edge lengths in feet for the centered house. Return JSON {ridgesLf,hipsLf,valleysLf,eavesLf,rakesLf}. Use 0 when an edge type is not visible.",
              },
              { type: "image_url", image_url: { url: dataUrl, detail: "low" } },
            ],
          },
        ],
      }),
    });
    if (!response.ok) return roof;
    const body = (await response.json()) as { choices?: Array<{ message?: { content?: string } }> };
    const parsed = JSON.parse(body.choices?.[0]?.message?.content ?? "{}") as Record<string, unknown>;
    const hint = mergeEdgeHint(
      {
        ridgesLf: roof.ridgesLf,
        hipsLf: roof.hipsLf,
        valleysLf: roof.valleysLf,
        eavesLf: roof.eavesLf,
        rakesLf: roof.rakesLf,
        stepFlashingLf: roof.stepFlashingLf,
      },
      {
        ridgesLf: num(parsed.ridgesLf) ?? undefined,
        hipsLf: num(parsed.hipsLf) ?? undefined,
        valleysLf: num(parsed.valleysLf) ?? undefined,
        eavesLf: num(parsed.eavesLf) ?? undefined,
        rakesLf: num(parsed.rakesLf) ?? undefined,
      },
    );
    if (!hint.usedHint) return roof;
    const next = applyMeasurementAdjustments(roof, hint);
    next.confidenceNotes = [...roof.confidenceNotes, { tone: "good", text: "Edge lengths checked against the aerial photo" }];
    return next;
  } catch {
    return roof;
  }
}

/** Pin cache identity. Finer than the address key, and versioned so an old single-building row is not reused for every pin. */
function pinCacheCoord(lat: number, lng: number) {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return "";
  return `${lat.toFixed(5)},${lng.toFixed(5)}|v2`;
}

function fetchOnce(companyId: string, addressKey: string, lat: number, lng: number, key: string) {
  const token = `${companyId}:${addressKey}:${pinCacheCoord(lat, lng)}`;
  const existing = inflight.get(token);
  if (existing) return existing;
  const promise = fetchSolarRoof(lat, lng, key).finally(() => inflight.delete(token));
  inflight.set(token, promise);
  return promise;
}

async function storeImage(
  companyId: string,
  jobId: string,
  measurementId: string,
  image: SolarImage | null,
  suffix = "",
) {
  if (!image || !isStorageConfigured()) return { path: "", width: image?.width ?? 0, height: image?.height ?? 0 };
  try {
    const ext = image.contentType.includes("png") ? "png" : "jpg";
    const uploaded = await uploadObject({
      companyId,
      kind: "job-files",
      path: `measurements/${jobId}/${measurementId}${suffix ? `-${suffix}` : ""}.${ext}`,
      body: image.bytes,
      contentType: image.contentType,
    });
    return { path: uploaded.url, width: image.width, height: image.height };
  } catch {
    return { path: "", width: image.width, height: image.height };
  }
}

async function readCache(supabase: Client, companyId: string, addressKey: string, lat: number, lng: number) {
  const coord = pinCacheCoord(lat, lng);
  // Match this pin only. An address-level row is another building and must not be reused.
  const byCoord = await supabase
    .from("solar_measurement_cache")
    .select("*")
    .eq("company_id", companyId)
    .eq("address_key", addressKey)
    .eq("coord_key", coord)
    .maybeSingle();
  if (byCoord.error) return { error: byCoord.error, row: null as CacheRow | null };
  if (byCoord.data?.coord_key === coord) return { error: null, row: byCoord.data as CacheRow };
  return { error: null, row: null as CacheRow | null };
}

async function writeCache(supabase: Client, input: {
  companyId: string;
  addressKey: string;
  coord: string;
  lat: number;
  lng: number;
  result: SolarFetch;
  imagePath: string;
  imageWidth: number;
  imageHeight: number;
}) {
  const found = input.result.ok;
  const payload = {
    company_id: input.companyId,
    address_key: input.addressKey,
    coord_key: input.coord,
    lat: input.lat,
    lng: input.lng,
    insights: found ? input.result.insights : {},
    derived: found ? (input.result.roof as unknown as Json) : {},
    image_path: input.imagePath,
    image_width: input.imageWidth,
    image_height: input.imageHeight,
    not_found: !found && input.result.code === "no_coverage",
    error: found ? "" : input.result.error,
    fetched_at: new Date().toISOString(),
  };
  const upserted = await supabase.from("solar_measurement_cache").upsert(payload, {
    onConflict: "company_id,address_key,coord_key",
  });
  // Only the pre-migration table (no coord_key column) may fall back to one row per address.
  // A unique conflict on the pin key must not overwrite a different pin's building.
  if (upserted.error && /coord_key/i.test(upserted.error.message) && /column/i.test(upserted.error.message)) {
    await supabase.from("solar_measurement_cache").upsert(
      {
        company_id: payload.company_id,
        address_key: payload.address_key,
        lat: payload.lat,
        lng: payload.lng,
        insights: payload.insights,
        derived: payload.derived,
        image_path: payload.image_path,
        image_width: payload.image_width,
        image_height: payload.image_height,
        not_found: payload.not_found,
        error: payload.error,
        fetched_at: payload.fetched_at,
      },
      { onConflict: "company_id,address_key" },
    );
  }
}

async function locateJob(supabase: Client, companyId: string, jobId: string) {
  const { data: job, error } = await supabase
    .from("jobs")
    .select("id, company_id, street, city, state, postal_code, location, lat, lng, deleted_at")
    .eq("id", jobId)
    .eq("company_id", companyId)
    .maybeSingle();
  if (error || !job) return { ok: false as const, error: error?.message || "That job was not found." };
  const site = {
    street: job.street,
    city: job.city,
    state: job.state,
    postalCode: job.postal_code,
    location: job.location,
  };
  const addressKey = normalizeAddressKey(site);
  let lat = job.lat;
  let lng = job.lng;
  if (!isValidLatLng(lat ?? Number.NaN, lng ?? Number.NaN)) {
    const query = jobSiteQuery(site);
    const hit = query ? await geocodeAddress(query) : null;
    if (!hit) {
      return { ok: false as const, error: "Add a street address before measuring this roof." };
    }
    lat = hit.lat;
    lng = hit.lng;
    await supabase
      .from("jobs")
      .update({ lat, lng, geocoded_at: new Date().toISOString(), geocode_query: query })
      .eq("id", jobId)
      .eq("company_id", companyId);
  }
  if (addressKey.length < 8 && !isValidLatLng(lat ?? Number.NaN, lng ?? Number.NaN)) {
    return { ok: false as const, error: "Add a street address before measuring this roof." };
  }
  return {
    ok: true as const,
    job,
    addressKey: addressKey || `coord:${coordKey(lat as number, lng as number)}`,
    lat: lat as number,
    lng: lng as number,
  };
}

async function nextVersion(supabase: Client, jobId: string, source: MeasurementSource) {
  const { data } = await supabase
    .from("job_measurements")
    .select("version")
    .eq("job_id", jobId)
    .eq("source", source)
    .order("version", { ascending: false })
    .limit(1);
  return (data?.[0]?.version ?? 0) + 1;
}

export async function listJobMeasurements(supabase: Client, companyId: string, jobId: string) {
  await syncExternalMeasurements(supabase, companyId, jobId);
  const { data, error } = await supabase
    .from("job_measurements")
    .select("*")
    .eq("company_id", companyId)
    .eq("job_id", jobId)
    .order("created_at", { ascending: true });
  if (error) return { error, measurements: [] as MeasurementView[] };
  const rows = data ?? [];
  const previous = new Map<string, string>();
  const views = rows.map((row) => {
    const key = `${row.source}:${row.version - 1}`;
    const prior = rows.find((item) => item.source === row.source && item.version === row.version - 1);
    const note = viewFromRow(row, prior?.created_at ?? previous.get(key) ?? null);
    previous.set(`${row.source}:${row.version}`, row.created_at);
    return note;
  });
  return { error: null, measurements: views };
}

async function syncExternalMeasurements(supabase: Client, companyId: string, jobId: string) {
  const { data: orders, error: orderError } = await supabase
    .from("eagleview_orders")
    .select("id, status, total_squares, waste_percent, pitch_summary, measurements, updated_at, created_at")
    .eq("company_id", companyId)
    .eq("job_id", jobId);
  if (orderError) return;
  for (const order of orders ?? []) {
    const parsed = parseEagleviewMeasurements(order.measurements);
    const squares = parsed.totalSquares ?? num(order.total_squares);
    if (order.status !== "ready" && !(squares && squares > 0)) continue;
    if (!squares) continue;
    await upsertSnapshot(supabase, {
      companyId,
      jobId,
      source: "eagleview",
      externalId: order.id,
      measuredAt: order.updated_at || order.created_at,
      roof: roofFromEagleview({
        ...parsed,
        totalSquares: squares,
        wastePercent: parsed.wastePercent ?? num(order.waste_percent) ?? undefined,
        pitchSummary: parsed.pitchSummary || order.pitch_summary,
      }),
    });
  }
  const { data: report, error: reportError } = await supabase
    .from("roof_reports")
    .select("*")
    .eq("company_id", companyId)
    .eq("job_id", jobId)
    .maybeSingle();
  if (reportError || !report || report.status !== "ready") return;
  const drawing = parseRoofDrawing({
    points: report.points,
    edges: report.edges,
    facets: report.facets,
    feetPerPixel: report.feet_per_pixel,
    wastePercent: report.waste_percent,
  });
  if (!drawing.facets.length) return;
  const roof = measurementFromDrawing(drawing, report.image_width || 0, report.image_height || 0);
  await upsertSnapshot(supabase, {
    companyId,
    jobId,
    source: "in_house",
    externalId: report.id,
    measuredAt: report.updated_at,
    roof,
    imagePath: report.image_path,
    imageWidth: report.image_width,
    imageHeight: report.image_height,
  });
}

function roofFromEagleview(measurements: EagleviewMeasurements): DerivedRoof {
  return derivedFromLengths({
    totalSquares: measurements.totalSquares,
    totalAreaSqFt: measurements.totalAreaSqFt,
    wastePercent: measurements.wastePercent,
    pitchSummary: measurements.pitchSummary,
    ridgesLf: measurements.ridgesLf,
    hipsLf: measurements.hipsLf,
    valleysLf: measurements.valleysLf,
    eavesLf: measurements.eavesLf,
    rakesLf: measurements.rakesLf,
    stepFlashingLf: measurements.stepFlashingLf,
    dripEdgeLf: measurements.dripEdgeLf,
    facets: measurements.facets,
    disclaimer: "EagleView report.",
    note: "EagleView report",
    confidence: "high",
    confidenceScore: 95,
  });
}

async function upsertSnapshot(supabase: Client, input: {
  companyId: string;
  jobId: string;
  source: MeasurementSource;
  externalId: string;
  measuredAt: string;
  roof: DerivedRoof;
  imagePath?: string;
  imageWidth?: number;
  imageHeight?: number;
}) {
  const { data: existing } = await supabase
    .from("job_measurements")
    .select("id, adjusted, updated_at, version")
    .eq("job_id", input.jobId)
    .eq("source", input.source)
    .eq("external_id", input.externalId)
    .maybeSingle();
  const columns = {
    ...columnsFromRoof(input.roof, input.source),
    image_path: input.imagePath ?? "",
    image_width: input.imageWidth ?? 0,
    image_height: input.imageHeight ?? 0,
  };
  if (!existing) {
    const version = await nextVersion(supabase, input.jobId, input.source);
    await supabase.from("job_measurements").insert({
      company_id: input.companyId,
      job_id: input.jobId,
      source: input.source,
      version,
      external_id: input.externalId,
      address_key: "",
      ...columns,
      created_at: input.measuredAt,
    });
    return;
  }
  if (existing.adjusted) return;
  if (Date.parse(existing.updated_at) >= Date.parse(input.measuredAt)) return;
  await supabase.from("job_measurements").update(columns).eq("id", existing.id);
}

function pinsForStart(
  inputPins: MeasurementStructurePin[] | undefined,
  fallback: { lat: number; lng: number },
): MeasurementStructurePin[] {
  const parsed = parseStructurePins(inputPins);
  if (parsed.length) return parsed;
  return [
    {
      id: "main",
      name: "Main structure",
      lat: fallback.lat,
      lng: fallback.lng,
      isMain: true,
      included: true,
    },
  ];
}

export async function startSatelliteMeasurement(supabase: Client, input: {
  companyId: string;
  jobId: string;
  refresh?: boolean;
  reason?: string;
  structures?: MeasurementStructurePin[];
}) {
  const located = await locateJob(supabase, input.companyId, input.jobId);
  if (!located.ok) return { ok: false as const, status: 400, error: located.error };
  const pins = pinsForStart(input.structures, { lat: located.lat, lng: located.lng });
  const main = pins.find((pin) => pin.isMain) ?? pins[0];
  if (!main) return { ok: false as const, status: 400, error: "Place a pin on the main roof before measuring." };

  const { data: rows, error } = await supabase
    .from("job_measurements")
    .select("*")
    .eq("company_id", input.companyId)
    .eq("job_id", input.jobId)
    .eq("source", "satellite_ai")
    .order("version", { ascending: false });
  if (error) {
    if (isMissingMeasurementTable(error)) {
      return { ok: false as const, status: 400, error: missingMeasurementMessage(), missing: true };
    }
    return { ok: false as const, status: 400, error: error.message };
  }
  // Address-triggered background runs stay opt-in until someone places pins on the order page.
  if (input.reason === "address" && !input.structures?.length) {
    const ready = (rows ?? []).find((row) => row.address_key === located.addressKey && row.status === "ready");
    return { ok: true as const, row: ready ?? null, started: false, skipped: true };
  }
  const sameAddress = (rows ?? []).filter((row) => row.address_key === located.addressKey);
  const pending = sameAddress.find((row) => row.status === "pending");
  const pendingFresh = pending && Date.now() - Date.parse(pending.updated_at) < PENDING_STALE_MS;
  if (pendingFresh && !input.refresh) return { ok: true as const, row: pending, started: false };
  const ready = sameAddress.find((row) => row.status === "ready");
  if (!input.refresh && ready && !input.structures?.length) return { ok: true as const, row: ready, started: false };
  if (!input.refresh && pending && !input.structures?.length) {
    return { ok: true as const, row: pending, started: true };
  }
  if (!solarConfigured()) {
    if (input.reason === "address") {
      return { ok: true as const, row: ready ?? pending ?? null, started: false, skipped: true };
    }
    return {
      ok: false as const,
      status: 400,
      error: "Add GOOGLE_SOLAR_API_KEY on the host to measure from satellite.",
    };
  }
  const version = (rows?.[0]?.version ?? 0) + 1;
  const structurePayload = pins.map((pin) => ({
    id: pin.id,
    name: pin.name,
    lat: pin.lat,
    lng: pin.lng,
    isMain: pin.isMain,
    included: pin.included,
  }));
  const inserted = await supabase
    .from("job_measurements")
    .insert({
      company_id: input.companyId,
      job_id: input.jobId,
      source: "satellite_ai",
      version,
      status: "pending",
      address_key: located.addressKey,
      lat: main.lat,
      lng: main.lng,
      structures: structurePayload as unknown as Json,
      measurements: { structures: structurePayload } as unknown as Json,
    })
    .select("*")
    .single();
  if (inserted.error || !inserted.data) {
    // Column may not exist yet — retry without structures column.
    if (/structures/i.test(inserted.error?.message ?? "")) {
      const fallback = await supabase
        .from("job_measurements")
        .insert({
          company_id: input.companyId,
          job_id: input.jobId,
          source: "satellite_ai",
          version,
          status: "pending",
          address_key: located.addressKey,
          lat: main.lat,
          lng: main.lng,
          measurements: { structures: structurePayload } as unknown as Json,
        })
        .select("*")
        .single();
      if (fallback.error || !fallback.data) {
        return { ok: false as const, status: 400, error: fallback.error?.message || "Could not start the measurement." };
      }
      return { ok: true as const, row: fallback.data, started: true };
    }
    return { ok: false as const, status: 400, error: inserted.error?.message || "Could not start the measurement." };
  }
  return { ok: true as const, row: inserted.data, started: true };
}

export async function completeSatelliteMeasurement(input: { supabase: Client; companyId: string; measurementId: string }) {
  const { supabase, companyId, measurementId } = input;
  const { data: row } = await supabase
    .from("job_measurements")
    .select("*")
    .eq("id", measurementId)
    .eq("company_id", companyId)
    .maybeSingle();
  if (!row || row.status === "ready") return;
  await supabase.from("job_measurements").update({ updated_at: new Date().toISOString(), error: "" }).eq("id", row.id);
  const key = solarApiKey();
  const pins = parseStructurePins(row.structures).length
    ? parseStructurePins(row.structures)
    : parseStructurePins(asRecord(row.measurements).structures);
  const workPins =
    pins.length > 0
      ? pins
      : row.lat != null && row.lng != null
        ? [
            {
              id: "main",
              name: "Main structure",
              lat: row.lat,
              lng: row.lng,
              isMain: true,
              included: true,
            } satisfies MeasurementStructurePin,
          ]
        : [];
  if (!key || !workPins.length) {
    await failMeasurement(supabase, row.id, "Add GOOGLE_SOLAR_API_KEY on the host to measure from satellite.");
    return;
  }
  const addressKey = row.address_key || `coord:${coordKey(workPins[0]!.lat, workPins[0]!.lng)}`;
  const addressPoint =
    row.lat != null && row.lng != null
      ? { lat: row.lat, lng: row.lng }
      : { lat: workPins[0]!.lat, lng: workPins[0]!.lng };

  const measured: MeasuredStructure[] = [];
  for (const pin of workPins) {
    const cached = await readCache(supabase, companyId, addressKey, pin.lat, pin.lng);
    if (cached.error && isMissingMeasurementTable(cached.error)) {
      await failMeasurement(supabase, row.id, missingMeasurementMessage());
      return;
    }
    let result: SolarFetch | null = null;
    let imagePath = "";
    let imageWidth = 0;
    let imageHeight = 0;
    if (cached.row && cacheIsUsable(cached.row)) {
      if (cached.row.not_found || !asRecord(cached.row.derived).totalSquares) {
        measured.push({
          ...pin,
          distanceM: metersBetween(addressPoint, pin),
          insideParcel: null,
          roofFound: false,
          approxSquares: null,
          roof: null,
          error: cached.row.error || "No building within about 50 meters of this pin.",
          buildingId: "",
          imageUrl: cached.row.image_path,
          imageWidth: cached.row.image_width,
          imageHeight: cached.row.image_height,
        });
        continue;
      }
      const cachedRoof = cached.row.derived as unknown as DerivedRoof;
      const cachedName = typeof asRecord(cached.row.insights).name === "string" ? asRecord(cached.row.insights).name : "";
      const buildingId = typeof cachedName === "string" ? cachedName : "";
      result = {
        ok: true,
        roof: cachedRoof,
        insights: cached.row.insights,
        image: null,
        segments: [],
        roofFound: true,
        buildingId,
        componentKey: buildingId ? `${buildingId}|${Math.round(cachedRoof.totalAreaSqFt)}` : "",
      };
      imagePath = cached.row.image_path;
      imageWidth = cached.row.image_width;
      imageHeight = cached.row.image_height;
    } else {
      const limited = rateLimit(`solar-lookup:${companyId}`, 40, 60 * 60 * 1000);
      if (!limited.ok) {
        await failMeasurement(supabase, row.id, "Too many satellite lookups this hour. Try again in a little while.");
        return;
      }
      try {
        result = await fetchOnce(companyId, addressKey, pin.lat, pin.lng, key);
      } catch (error) {
        measured.push({
          ...pin,
          distanceM: metersBetween(addressPoint, pin),
          insideParcel: null,
          roofFound: false,
          approxSquares: null,
          roof: null,
          error: error instanceof Error ? error.message : "Solar lookup failed.",
          buildingId: "",
        });
        continue;
      }
      const stored = result.ok
        ? await storeImage(companyId, row.job_id, row.id, result.image, pin.id.slice(0, 8))
        : { path: "", width: 0, height: 0 };
      imagePath = stored.path;
      imageWidth = stored.width;
      imageHeight = stored.height;
      await writeCache(supabase, {
        companyId,
        addressKey,
        coord: pinCacheCoord(pin.lat, pin.lng),
        lat: pin.lat,
        lng: pin.lng,
        result,
        imagePath,
        imageWidth,
        imageHeight,
      });
    }
    if (!result || !result.ok) {
      measured.push({
        ...pin,
        distanceM: metersBetween(addressPoint, pin),
        insideParcel: null,
        roofFound: false,
        approxSquares: null,
        roof: null,
        error: result && !result.ok ? result.error : "Solar lookup failed.",
        buildingId: "",
        imageUrl: imagePath,
        imageWidth,
        imageHeight,
      });
      continue;
    }
    measured.push({
      ...pin,
      distanceM: metersBetween(addressPoint, pin),
      insideParcel: null,
      roofFound: result.roofFound,
      approxSquares: result.roof.totalSquares,
      roof: result.roof,
      error: result.roofFound ? "" : "Pin may be off the roof — confirm before quoting.",
      buildingId: result.buildingId,
      dedupeKey: result.componentKey,
      imageUrl: imagePath,
      imageWidth,
      imageHeight,
    });
  }

  const combined = combinedRoofFromStructures(measured);
  if (!combined) {
    await failMeasurement(
      supabase,
      row.id,
      measured.find((item) => item.error)?.error || "No building within about 50 meters of these pins.",
    );
    return;
  }
  const mainMeasured = measured.find((item) => item.isMain) ?? measured[0];
  const readyColumns = {
    ...columnsFromRoof(combined, "satellite_ai", { structureRoofs: measured }),
    segments: [] as Json,
    image_path: mainMeasured?.imageUrl || "",
    image_width: mainMeasured?.imageWidth || 0,
    image_height: mainMeasured?.imageHeight || 0,
    lat: mainMeasured?.lat ?? row.lat,
    lng: mainMeasured?.lng ?? row.lng,
  };
  const updated = await supabase.from("job_measurements").update(readyColumns).eq("id", row.id);
  if (updated.error && /structures/i.test(updated.error.message)) {
    const withoutStructures = { ...readyColumns };
    delete (withoutStructures as { structures?: Json }).structures;
    await supabase.from("job_measurements").update(withoutStructures).eq("id", row.id);
  }
}

async function failMeasurement(supabase: Client, id: string, error: string) {
  await supabase
    .from("job_measurements")
    .update({ status: "failed", error: error.slice(0, 400), updated_at: new Date().toISOString() })
    .eq("id", id);
}

export async function adjustMeasurement(supabase: Client, input: {
  companyId: string;
  measurementId: string;
  patch: MeasurementAdjustments;
}) {
  const { data: row, error } = await supabase
    .from("job_measurements")
    .select("*")
    .eq("id", input.measurementId)
    .eq("company_id", input.companyId)
    .maybeSingle();
  if (error || !row) return { ok: false as const, error: error?.message || "That measurement was not found." };
  const roof = roofFromRow(row);
  if (!roof || row.status !== "ready") return { ok: false as const, error: "This measurement is not ready to edit." };
  const next = applyMeasurementAdjustments(roof, input.patch);
  const source = isSource(row.source) ? row.source : "manual";
  const { error: updateError } = await supabase
    .from("job_measurements")
    .update({ ...columnsFromRoof(next, source, { structureRoofs: structuresFromRow(row) }), adjusted: true })
    .eq("id", row.id);
  if (updateError) return { ok: false as const, error: updateError.message };
  return { ok: true as const, roof: next };
}

export async function pricePerSquareFor(supabase: Client, companyId: string) {
  const { data, error } = await supabase
    .from("company_measure_settings")
    .select("price_per_square")
    .eq("company_id", companyId)
    .maybeSingle();
  if (error) return { error, price: null as number | null };
  return { error: null, price: num(data?.price_per_square) };
}

export async function bookSquarePrices(supabase: Client, companyId: string) {
  const { data: company } = await supabase
    .from("companies")
    .select("minimum_margin_percent")
    .eq("id", companyId)
    .maybeSingle();
  const { data: lists } = await supabase
    .from("price_lists")
    .select("id")
    .eq("company_id", companyId)
    .is("outdated_at", null)
    .order("effective_on", { ascending: false })
    .limit(1);
  const listId = lists?.[0]?.id;
  if (!listId) return [];
  const { data: items } = await supabase
    .from("catalog_items")
    .select("unit, unit_cost, margin_percent")
    .eq("company_id", companyId)
    .eq("price_list_id", listId);
  const prices: number[] = [];
  for (const item of items ?? []) {
    const unit = item.unit.trim().toLowerCase();
    if (unit !== "sq" && unit !== "square" && unit !== "squares") continue;
    prices.push(
      catalogSellUnitPrice(item.unit_cost, effectiveCatalogMargin(item.margin_percent, company?.minimum_margin_percent)),
    );
  }
  return prices;
}

export async function quoteRoofAtAddress(input: {
  supabase: Client;
  companyId: string;
  address: string;
  lat?: number | null;
  lng?: number | null;
}) {
  const limited = rateLimit(`solar-quote:${input.companyId}`, 20, 10 * 60 * 1000);
  if (!limited.ok) {
    return { ok: false as const, status: 429, error: "Too many quote lookups. Try again in a few minutes." };
  }
  const addressKey = normalizeAddressKey({ location: input.address });
  if (addressKey.length < 8 && !isValidLatLng(input.lat ?? Number.NaN, input.lng ?? Number.NaN)) {
    return { ok: false as const, status: 400, error: "Enter a street address." };
  }
  let lat = input.lat ?? null;
  let lng = input.lng ?? null;
  if (!isValidLatLng(lat ?? Number.NaN, lng ?? Number.NaN)) {
    const hit = await geocodeAddress(input.address);
    if (!hit) return { ok: false as const, status: 400, error: "That address could not be located." };
    lat = hit.lat;
    lng = hit.lng;
  }
  const keyName = addressKey || `coord:${coordKey(lat as number, lng as number)}`;
  const key = solarApiKey();
  if (!key) {
    return { ok: false as const, status: 400, error: "Add GOOGLE_SOLAR_API_KEY on the host to quote from satellite." };
  }
  const cached = await readCache(input.supabase, input.companyId, keyName, lat as number, lng as number);
  let roof: DerivedRoof | null = null;
  let cachedHit = false;
  if (cached.row && cacheIsUsable(cached.row)) {
    cachedHit = true;
    if (cached.row.not_found) {
      return { ok: false as const, status: 404, error: cached.row.error || "No building within about 50 meters of this address." };
    }
    roof = cached.row.derived as unknown as DerivedRoof;
  } else {
    const lookup = rateLimit(`solar-lookup:${input.companyId}`, 40, 60 * 60 * 1000);
    if (!lookup.ok) {
      return { ok: false as const, status: 429, error: "Too many satellite lookups this hour." };
    }
    let result: SolarFetch;
    try {
      result = await fetchOnce(input.companyId, keyName, lat as number, lng as number, key);
    } catch (error) {
      return {
        ok: false as const,
        status: 502,
        error: error instanceof Error ? error.message : "Solar lookup failed.",
      };
    }
    await writeCache(input.supabase, {
      companyId: input.companyId,
      addressKey: keyName,
      coord: pinCacheCoord(lat as number, lng as number),
      lat: lat as number,
      lng: lng as number,
      result,
      imagePath: "",
      imageWidth: 0,
      imageHeight: 0,
    });
    if (!result.ok) return { ok: false as const, status: result.code === "no_coverage" ? 404 : 502, error: result.error };
    roof = result.roof;
  }
  if (!roof?.totalSquares) {
    return { ok: false as const, status: 404, error: "No roof measurement came back for that address." };
  }
  const setting = await pricePerSquareFor(input.supabase, input.companyId);
  const range = priceRangeForRoof({
    totalSquares: roof.totalSquares,
    suggestedSquares: roof.suggestedSquares,
    pricePerSquare: setting.price,
    bookUnitPrices: await bookSquarePrices(input.supabase, input.companyId),
  });
  return { ok: true as const, roof, priceRange: range, cached: cachedHit, lat, lng };
}

export function measurementsForApply(roof: DerivedRoof): EagleviewMeasurements {
  return eagleviewShape(roof);
}
