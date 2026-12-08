/**
 * Optional parcel outline lookup.
 * Set REGRID_API_TOKEN to enable. Without it, the Parcel lines toggle stays hidden.
 */

export type ParcelOutline = {
  addressLabel: string;
  ring: Array<{ lat: number; lng: number }>;
  source: "regrid";
};

export function parcelConfigured() {
  return Boolean(process.env.REGRID_API_TOKEN?.trim());
}

export function mapsConfigured() {
  return Boolean((process.env.GOOGLE_MAPS_API_KEY || process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY || "").trim());
}

export function streetViewConfigured() {
  return mapsConfigured();
}

function asRecord(value: unknown): Record<string, unknown> {
  if (value && typeof value === "object" && !Array.isArray(value)) return value as Record<string, unknown>;
  return {};
}

function ringFromGeometry(geometry: unknown): Array<{ lat: number; lng: number }> {
  const geo = asRecord(geometry);
  const type = typeof geo.type === "string" ? geo.type : "";
  const coords = geo.coordinates;
  let ring: unknown[] = [];
  if (type === "Polygon" && Array.isArray(coords) && Array.isArray(coords[0])) {
    ring = coords[0] as unknown[];
  } else if (type === "MultiPolygon" && Array.isArray(coords) && Array.isArray(coords[0]) && Array.isArray(coords[0][0])) {
    ring = coords[0][0] as unknown[];
  }
  const out: Array<{ lat: number; lng: number }> = [];
  for (const point of ring) {
    if (!Array.isArray(point) || point.length < 2) continue;
    const lng = Number(point[0]);
    const lat = Number(point[1]);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    out.push({ lat, lng });
  }
  return out;
}

export { pointInParcelRing } from "@/lib/parcel-client";

export async function lookupParcelNear(input: {
  lat: number;
  lng: number;
  addressLabel?: string;
}): Promise<ParcelOutline | null> {
  const token = process.env.REGRID_API_TOKEN?.trim();
  if (!token) return null;
  try {
    const url = new URL("https://app.regrid.com/api/v2/parcels/point");
    url.searchParams.set("lat", String(input.lat));
    url.searchParams.set("lon", String(input.lng));
    url.searchParams.set("radius", "40");
    url.searchParams.set("token", token);
    const response = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(12000) });
    if (!response.ok) return null;
    const body = asRecord(await response.json());
    const parcels = asRecord(body.parcels);
    const features = Array.isArray(parcels.features) ? parcels.features : Array.isArray(body.features) ? body.features : [];
    const first = features[0];
    if (!first || typeof first !== "object") return null;
    const feature = asRecord(first);
    const ring = ringFromGeometry(feature.geometry);
    if (ring.length < 3) return null;
    const props = asRecord(feature.properties);
    const fields = asRecord(props.fields ?? props);
    const label =
      (typeof fields.address === "string" && fields.address) ||
      (typeof fields.situs_address === "string" && fields.situs_address) ||
      (typeof props.address === "string" && props.address) ||
      input.addressLabel ||
      "Parcel";
    return { addressLabel: label, ring, source: "regrid" };
  } catch {
    return null;
  }
}
