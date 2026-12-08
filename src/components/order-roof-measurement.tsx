"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Home, MapPin, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { jobRecordHref } from "@/lib/job-record";
import { pointInParcelRing } from "@/lib/parcel-client";
import {
  defaultExtraName,
  metersBetween,
  newStructureId,
  pinCheckDistanceLabel,
  structureWarnings,
  type MeasurementStructurePin,
} from "@/lib/solar-structures";
import { cn } from "@/lib/utils";
import type { OrderMapMode } from "@/components/order-roof-measure-map";

const OrderRoofMeasureMap = dynamic(
  () => import("@/components/order-roof-measure-map").then((mod) => mod.OrderRoofMeasureMap),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-full min-h-[28rem] items-center justify-center bg-neutral-900 text-sm text-white/70">
        Loading the map…
      </div>
    ),
  },
);

type OrderPayload = {
  job: {
    id: string;
    code: string;
    name: string;
    status: string;
    street: string;
    city: string;
    state: string;
    postalCode: string;
    location: string;
    lat: number | null;
    lng: number | null;
    customerName: string;
    ownerName: string;
  };
  property: {
    ownerOfRecord: string;
    yearBuilt: number | null;
    lotSqFt: number | null;
    county: string;
    hailAtAddress: { sizeIn: number; date: string } | null;
  };
  parcel: { addressLabel: string; ring: Array<{ lat: number; lng: number }> } | null;
  features: {
    solarConfigured: boolean;
    parcelLines: boolean;
    streetView: boolean;
    maps: boolean;
  };
};

function statusLabel(status: string) {
  return status.replace(/_/g, " ").replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function monthYear(date = new Date()) {
  return date.toLocaleString("en-US", { month: "short", year: "numeric" });
}

export function OrderRoofMeasurement({ jobId }: { jobId: string }) {
  const router = useRouter();
  const [data, setData] = useState<OrderPayload | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [mode, setMode] = useState<OrderMapMode>("satellite");
  const [zoom, setZoom] = useState(20);
  const [pins, setPins] = useState<MeasurementStructurePin[]>([]);
  const [placingExtra, setPlacingExtra] = useState(false);
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [centerTick, setCenterTick] = useState(0);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    const response = await fetch(`/api/solar-measure/order?jobId=${encodeURIComponent(jobId)}`, { cache: "no-store" });
    const body = (await response.json().catch(() => null)) as OrderPayload & { error?: string } | null;
    if (!response.ok || !body) {
      setError(body?.error || "Could not load this job.");
      setLoading(false);
      return;
    }
    setData(body);
    if (!body.features.parcelLines && mode === "parcel") setMode("satellite");
    if (!body.features.streetView && mode === "street") setMode("satellite");
    setLoading(false);
  }, [jobId, mode]);

  useEffect(() => {
    // Fetch resolves before setState inside load().
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
    // Initial load only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jobId]);

  const center = useMemo(() => {
    void centerTick;
    if (data?.job.lat != null && data.job.lng != null) return { lat: data.job.lat, lng: data.job.lng };
    return { lat: 39.8283, lng: -98.5795 };
  }, [centerTick, data]);

  const addressLine = useMemo(() => {
    if (!data) return "";
    return [data.job.street, data.job.city, data.job.state, data.job.postalCode].filter(Boolean).join(", ") || data.job.location;
  }, [data]);

  const streetViewUrl = useMemo(() => {
    if (!data?.features.streetView || center.lat == null) return null;
    const key = ""; // Embed uses the Maps Embed API via a public maps URL when key is server-side only.
    void key;
    return `https://www.google.com/maps?q=&layer=c&cbll=${center.lat},${center.lng}&cbp=11,0,0,0,0&output=svembed`;
  }, [center.lat, center.lng, data?.features.streetView]);

  const mainPin = pins.find((pin) => pin.isMain) ?? null;
  const canRun = Boolean(mainPin && checked && data?.features.solarConfigured && !busy);

  const warnings = useMemo(() => {
    if (!data) return [];
    const address = data.job.lat != null && data.job.lng != null ? { lat: data.job.lat, lng: data.job.lng } : null;
    return pins.flatMap((pin) =>
      structureWarnings({
        pin,
        address,
        insideParcel:
          data.parcel?.ring?.length ? pointInParcelRing(pin, data.parcel.ring) : null,
        roofFound: null,
      }),
    );
  }, [data, pins]);

  function placeOrMove(next: { lat: number; lng: number }) {
    setPins((current) => {
      if (placingExtra) {
        setPlacingExtra(false);
        return [
          ...current,
          {
            id: newStructureId(),
            name: defaultExtraName(current),
            lat: next.lat,
            lng: next.lng,
            isMain: false,
            included: true,
          },
        ];
      }
      const main = current.find((pin) => pin.isMain);
      if (!main) {
        return [
          {
            id: newStructureId(),
            name: "Main structure",
            lat: next.lat,
            lng: next.lng,
            isMain: true,
            included: true,
          },
        ];
      }
      return current.map((pin) => (pin.isMain ? { ...pin, lat: next.lat, lng: next.lng } : pin));
    });
  }

  async function runMeasurement() {
    if (!canRun || !mainPin) return;
    setBusy(true);
    const response = await fetch("/api/solar-measure", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        jobId,
        refresh: true,
        reason: "order",
        structures: pins,
      }),
    });
    const body = (await response.json().catch(() => null)) as { error?: string; measurement?: { id?: string } } | null;
    setBusy(false);
    if (!response.ok) {
      toast.error(body?.error || "Could not start the measurement.");
      return;
    }
    toast.success("Measuring from satellite…");
    router.push(jobRecordHref(jobId, { tab: "files" }));
  }

  if (loading) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-[#f4f4f5] text-sm text-muted-foreground">
        Loading order form…
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="mx-auto flex min-h-dvh max-w-lg flex-col items-center justify-center gap-3 bg-[#f4f4f5] px-4 text-center">
        <p className="text-sm text-red-700">{error || "Could not load this job."}</p>
        <Link
          href={jobRecordHref(jobId)}
          className="inline-flex h-8 items-center rounded-md border border-border bg-background px-2.5 text-sm font-medium hover:bg-muted"
        >
          Back to job
        </Link>
      </div>
    );
  }

  const cityLine = [data.job.city, data.job.state, data.job.postalCode].filter(Boolean).join(", ");
  const propertyRows = [
    data.property.ownerOfRecord ? { label: "Owner of record", value: data.property.ownerOfRecord } : null,
    data.property.yearBuilt ? { label: "Year built", value: String(data.property.yearBuilt) } : null,
    data.property.lotSqFt
      ? {
          label: "Lot size",
          value: `${data.property.lotSqFt.toLocaleString("en-US")} sq ft`,
        }
      : null,
    data.property.hailAtAddress
      ? {
          label: "Hail at address",
          value: `${data.property.hailAtAddress.sizeIn}" · ${data.property.hailAtAddress.date}`,
        }
      : null,
  ].filter(Boolean) as Array<{ label: string; value: string }>;

  const modes: Array<{ id: OrderMapMode; label: string; show: boolean }> = [
    { id: "satellite", label: "Satellite", show: true },
    { id: "parcel", label: "Parcel lines", show: data.features.parcelLines },
    { id: "street", label: "Street View", show: data.features.streetView },
  ];

  return (
    <div className="min-h-dvh bg-[#f4f4f5] text-foreground">
      <div className="mx-auto flex w-full max-w-[1400px] flex-col gap-4 px-4 py-4 sm:px-6 lg:px-8">
        <header className="rounded-2xl border border-black/8 bg-white p-4 shadow-sm sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex min-w-0 items-start gap-3">
              <div className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-neutral-100 text-neutral-700">
                <Home className="size-5" aria-hidden />
              </div>
              <div className="min-w-0">
                <p className="text-xs text-muted-foreground">
                  <Link href="/jobs" className="hover:underline">
                    Jobs
                  </Link>
                  <span className="mx-1.5">›</span>
                  <Link href={jobRecordHref(jobId)} className="hover:underline">
                    {data.job.customerName || data.job.name}
                    {addressLine ? ` — ${addressLine}` : ""}
                  </Link>
                </p>
                <h1 className="mt-1 text-xl font-semibold tracking-tight sm:text-2xl">Order Roof Measurement</h1>
                <p className="mt-1 text-sm text-muted-foreground">
                  {data.job.code || "Job"} · {statusLabel(data.job.status)} · Owner: {data.job.ownerName || "—"} · Satellite
                  report
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Link
                href={jobRecordHref(jobId, { tab: "files" })}
                className="inline-flex h-8 items-center rounded-md border border-border bg-background px-2.5 text-sm font-medium hover:bg-muted"
              >
                Cancel
              </Link>
              <Button
                type="button"
                className="bg-red-600 text-white hover:bg-red-700"
                disabled={!canRun}
                onClick={() => void runMeasurement()}
              >
                {busy ? "Starting…" : "Run measurement"}
              </Button>
            </div>
          </div>
          {!data.features.solarConfigured ? (
            <p className="mt-3 text-sm text-amber-800">Add GOOGLE_SOLAR_API_KEY on the host to run a satellite measurement.</p>
          ) : null}
        </header>

        <div className="grid gap-4 lg:grid-cols-[minmax(0,1.7fr)_minmax(18rem,0.9fr)]">
          <section className="overflow-hidden rounded-2xl border border-black/8 bg-white shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b px-3 py-2">
              <div className="inline-flex rounded-lg bg-neutral-100 p-0.5">
                {modes
                  .filter((item) => item.show)
                  .map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      className={cn(
                        "rounded-md px-3 py-1.5 text-xs font-medium",
                        mode === item.id ? "bg-white text-foreground shadow-sm" : "text-muted-foreground",
                      )}
                      onClick={() => setMode(item.id)}
                    >
                      {item.label}
                    </button>
                  ))}
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setZoom(20);
                  setCenterTick((value) => value + 1);
                }}
              >
                Re-center on address
              </Button>
            </div>
            <div className="relative bg-[#0b1220]">
              <div className="pointer-events-none absolute top-3 left-3 z-[500] max-w-[min(100%-1.5rem,22rem)] rounded-full bg-neutral-950/85 px-3 py-2 text-xs text-white shadow">
                <span className="inline-flex items-start gap-2">
                  <MapPin className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                  <span>
                    Click the roof you&apos;re measuring. The pin must sit on the main roof
                    {data.features.parcelLines ? ", inside the yellow parcel line" : ""}.
                  </span>
                </span>
              </div>
              <div className="pointer-events-none absolute right-3 bottom-3 z-[500] rounded-full bg-neutral-950/80 px-3 py-1.5 text-[11px] text-white/90">
                Imagery {monthYear()} · Zoom {Math.round(zoom)}
              </div>
              <OrderRoofMeasureMap
                center={center}
                zoom={zoom}
                mode={mode}
                pins={pins}
                parcelRing={data.parcel?.ring ?? null}
                parcelLabel={data.parcel?.addressLabel || data.job.street || "Parcel"}
                placingExtra={placingExtra}
                streetViewUrl={streetViewUrl}
                onMapClick={placeOrMove}
                onPinMove={(id, next) => {
                  setPins((current) => current.map((pin) => (pin.id === id ? { ...pin, ...next } : pin)));
                }}
                onZoomChange={setZoom}
              />
            </div>
          </section>

          <aside className="flex flex-col gap-4">
            <p className="rounded-2xl border border-black/8 bg-white px-4 py-3 text-sm text-muted-foreground shadow-sm">
              Parcel lines aren&apos;t connected yet. Confirm the pin sits on the homeowner&apos;s roof before you run the measurement.
            </p>
            <section className="rounded-2xl border border-black/8 bg-white p-4 shadow-sm">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-sm font-semibold">Property</h2>
                <Link href={jobRecordHref(jobId)} className="text-xs font-medium text-red-700 hover:underline">
                  Edit address
                </Link>
              </div>
              <p className="mt-3 text-sm font-medium">{data.job.street || data.job.location || "No street on file"}</p>
              <p className="mt-1 text-sm text-muted-foreground">
                {cityLine || "—"}
                {data.property.county ? ` · ${data.property.county}` : ""}
              </p>
              {propertyRows.length ? (
                <div className="mt-4 grid grid-cols-2 gap-3">
                  {propertyRows.map((row) => (
                    <div key={row.label}>
                      <p className="text-[11px] tracking-wide text-muted-foreground uppercase">{row.label}</p>
                      <p className="mt-1 text-sm font-medium">{row.value}</p>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="mt-3 text-xs text-muted-foreground">
                  Owner, year built, lot size, and hail show here when already on the job (e.g. Pay at Close records).
                </p>
              )}
            </section>

            <section className="rounded-2xl border border-black/8 bg-white p-4 shadow-sm">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-sm font-semibold">Pin check</h2>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={!mainPin}
                  onClick={() => setPlacingExtra(true)}
                >
                  <Plus className="size-3.5" aria-hidden />
                  Add structure
                </Button>
              </div>
              {placingExtra ? (
                <p className="mt-2 text-xs text-amber-800">Click the map to drop the next structure pin.</p>
              ) : null}
              <ul className="mt-3 divide-y">
                {!pins.length ? (
                  <li className="py-3 text-sm text-muted-foreground">No pin yet. Click the main roof on the map.</li>
                ) : null}
                {pins.map((pin) => {
                  const distance =
                    data.job.lat != null && data.job.lng != null
                      ? metersBetween({ lat: data.job.lat, lng: data.job.lng }, pin)
                      : null;
                  const inside =
                    data.parcel?.ring?.length ? pointInParcelRing(pin, data.parcel.ring) : null;
                  return (
                    <li key={pin.id} className="space-y-2 py-3">
                      <div className="flex items-start gap-2">
                        <Input
                          value={pin.name}
                          onChange={(event) => {
                            const name = event.target.value;
                            setPins((current) => current.map((item) => (item.id === pin.id ? { ...item, name } : item)));
                          }}
                          className="h-8"
                          aria-label="Structure name"
                        />
                        {!pin.isMain ? (
                          <Button
                            type="button"
                            size="icon-sm"
                            variant="ghost"
                            aria-label={`Remove ${pin.name}`}
                            onClick={() => setPins((current) => current.filter((item) => item.id !== pin.id))}
                          >
                            <Trash2 className="size-3.5" />
                          </Button>
                        ) : null}
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {pin.isMain ? "Main structure" : "Additional structure"} · {pinCheckDistanceLabel(distance)}
                        {inside == null ? "" : inside ? " · Inside parcel" : " · Outside parcel"}
                        {" · Roof found — pending measure"}
                      </p>
                      {!pin.isMain ? (
                        <label className="flex items-center gap-2 text-xs">
                          <input
                            type="checkbox"
                            checked={pin.included}
                            onChange={(event) => {
                              const included = event.target.checked;
                              setPins((current) =>
                                current.map((item) => (item.id === pin.id ? { ...item, included } : item)),
                              );
                            }}
                          />
                          Include in combined total
                        </label>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
              {warnings.length ? (
                <ul className="mt-2 space-y-1">
                  {warnings.map((warning) => (
                    <li key={`${warning.structureId}-${warning.code}`} className="text-xs text-amber-800">
                      {warning.message}
                    </li>
                  ))}
                </ul>
              ) : null}
              <label className="mt-4 flex items-start gap-2 rounded-xl border bg-neutral-50 px-3 py-3 text-sm">
                <input
                  type="checkbox"
                  className="mt-1"
                  checked={checked}
                  onChange={(event) => setChecked(event.target.checked)}
                />
                <span>I&apos;ve checked the satellite image and this is the homeowner&apos;s house.</span>
              </label>
            </section>
          </aside>
        </div>
      </div>
    </div>
  );
}
