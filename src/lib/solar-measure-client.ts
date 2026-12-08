import { coordKey, normalizeAddressKey } from "@/lib/solar-roof";

const ADDRESS_FIELDS = ["street", "city", "state", "postalCode", "location", "lat", "lng"] as const;

export function addressFieldsChanged(
  before: {
    street?: string;
    city?: string;
    state?: string;
    postalCode?: string;
    location?: string;
    lat?: number | null;
    lng?: number | null;
  },
  patch: {
    street?: string;
    city?: string;
    state?: string;
    postalCode?: string;
    location?: string;
    lat?: number | null;
    lng?: number | null;
  },
) {
  return ADDRESS_FIELDS.some((field) => patch[field] !== undefined && patch[field] !== before[field]);
}

const queued = new Set<string>();

/** Fire-and-forget first pass. The server no-ops when this address was already measured. */
export function queueSatelliteMeasurement(
  jobId: string,
  site: {
    street?: string;
    city?: string;
    state?: string;
    postalCode?: string;
    location?: string;
    lat?: number | null;
    lng?: number | null;
  },
) {
  if (typeof window === "undefined") return;
  const id = jobId.trim();
  const key = normalizeAddressKey(site);
  const coords =
    site.lat != null && site.lng != null && Number.isFinite(site.lat) && Number.isFinite(site.lng)
      ? coordKey(site.lat, site.lng)
      : "";
  if (!id || (key.length < 8 && !coords)) return;
  const token = `${id}:${key}:${coords}`;
  if (queued.has(token)) return;
  queued.add(token);
  void fetch("/api/solar-measure", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jobId: id, reason: "address" }),
  }).catch(() => undefined);
}
