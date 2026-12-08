"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Check } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useCrm } from "@/lib/crm-store";
import { parseEagleviewMeasurements } from "@/lib/eagleview";
import { jobSiteQuery } from "@/lib/project-map-logic";
import {
  loadRemoteRoofReport,
  preferRoofReport,
  readLocalRoofReport,
  roofImageSrc,
  type StoredRoofReport,
} from "@/lib/roof-measure-store";
import {
  bundlesForSquares,
  derivedFromLengths,
  formatMeasureDate,
  imageryAgeLabel,
  imageryIsBefore,
  measurementFromDrawing,
  orderFromWaste,
  SATELLITE_DISCLAIMER,
  sourceBadge,
  WASTE_CHOICES,
  type DerivedRoof,
  type DiagramEdgeKind,
  type MeasurementSource,
  type RoofDiagram,
} from "@/lib/solar-roof";
import type { MeasuredStructure } from "@/lib/solar-structures";
import { cn } from "@/lib/utils";

type MeasurementView = {
  id: string;
  source: MeasurementSource;
  version: number;
  status: "pending" | "ready" | "failed";
  externalId: string;
  createdAt: string;
  updatedAt: string;
  error: string;
  imageUrl: string;
  imageWidth: number;
  imageHeight: number;
  versionNote: string;
  roof: DerivedRoof | null;
  structures?: MeasuredStructure[];
};

const EDGE_COLOR: Record<DiagramEdgeKind, string> = {
  ridge: "#dc2626",
  hip: "#f97316",
  valley: "#3b82f6",
  eave: "#22c55e",
  rake: "#a855f7",
  step_flashing: "#737373",
};

const EDGE_ROWS: Array<{ kind: DiagramEdgeKind | "drip"; label: string; color: string }> = [
  { kind: "ridge", label: "Ridge", color: EDGE_COLOR.ridge },
  { kind: "hip", label: "Hip", color: EDGE_COLOR.hip },
  { kind: "valley", label: "Valley", color: EDGE_COLOR.valley },
  { kind: "eave", label: "Eave", color: EDGE_COLOR.eave },
  { kind: "rake", label: "Rake", color: EDGE_COLOR.rake },
  { kind: "step_flashing", label: "Step flashing", color: "#a3a3a3" },
  { kind: "drip", label: "Drip edge (eave + rake)", color: "#d4d4d4" },
];

const PITCH_COLORS = ["#dc2626", "#7c3aed", "#2563eb", "#ea580c", "#16a34a"];

export function JobMeasurementsSection({ jobId, disabled }: { jobId: string; disabled?: boolean }) {
  const crm = useCrm();
  const job = crm.jobs.find((item) => item.id === jobId);
  const [remote, setRemote] = useState<MeasurementView[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [missing, setMissing] = useState(false);
  const [missingMessage, setMissingMessage] = useState("");
  const [solarOn, setSolarOn] = useState(true);
  const [selectedId, setSelectedId] = useState("");
  const [hideLabels, setHideLabels] = useState(false);
  const [roofOverride, setRoofOverride] = useState<{ id: string; roof: DerivedRoof } | null>(null);
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState("");
  const [compareOpen, setCompareOpen] = useState(false);
  const [report, setReport] = useState<StoredRoofReport | null>(null);
  const [canSetPrice, setCanSetPrice] = useState(false);
  const [pricePerSquare, setPricePerSquare] = useState("");

  const opportunityId = job?.opportunityId;
  const estimates = crm.estimates.filter(
    (estimate) =>
      !estimate.archivedAt &&
      (estimate.jobId === jobId || (opportunityId && estimate.opportunityId === opportunityId)),
  );

  const load = useCallback(async () => {
    const response = await fetch(`/api/solar-measure?jobId=${encodeURIComponent(jobId)}`, { cache: "no-store" });
    const body = (await response.json().catch(() => null)) as {
      measurements?: MeasurementView[];
      missing?: boolean;
      message?: string;
      solarConfigured?: boolean;
      canSetPrice?: boolean;
      pricePerSquare?: number | null;
      error?: string;
    } | null;
    if (!response.ok || !body) {
      setLoaded(true);
      return;
    }
    setRemote(body.measurements ?? []);
    setMissing(Boolean(body.missing));
    setMissingMessage(body.message || "");
    setSolarOn(body.solarConfigured !== false);
    setCanSetPrice(Boolean(body.canSetPrice));
    setPricePerSquare(body.pricePerSquare != null ? String(body.pricePerSquare) : "");
    setLoaded(true);
  }, [jobId]);

  useEffect(() => {
    // The request resolves before any setState in load().
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      await Promise.resolve();
      const local = readLocalRoofReport(jobId);
      if (cancelled) return;
      setReport(local);
      const result = await loadRemoteRoofReport(jobId);
      if (cancelled || !result.ok) return;
      setReport(preferRoofReport(local, result.report));
    })();
    return () => {
      cancelled = true;
    };
  }, [jobId]);

  const fallbacks = useMemo(() => fallbackViews(jobId, crm.eagleviewOrders ?? [], report), [crm.eagleviewOrders, jobId, report]);
  const measurements = useMemo(() => {
    const sources = new Set(remote.map((item) => item.source));
    return [...remote, ...fallbacks.filter((item) => !sources.has(item.source))];
  }, [fallbacks, remote]);
  const pending = measurements.some((item) => item.status === "pending");

  useEffect(() => {
    if (!pending) return;
    const timer = window.setInterval(() => void load(), 2000);
    return () => window.clearInterval(timer);
  }, [pending, load]);

  const readySources = measurements.filter((item) => item.status === "ready" || item.status === "failed" || item.status === "pending");
  const newestReady = [...readySources].reverse().find((item) => item.status === "ready");
  const newestPending = [...readySources].reverse().find((item) => item.status === "pending");
  const selected =
    readySources.find((item) => item.id === selectedId) ??
    (newestPending && (!newestReady || newestPending.createdAt >= newestReady.createdAt) ? newestPending : newestReady) ??
    readySources[0] ??
    null;
  const roof = roofOverride && selected && roofOverride.id === selected.id ? roofOverride.roof : selected?.roof ?? null;

  const startDate = job?.startDate || "";
  const lossDate = (crm.jobInsurance ?? []).find((claim) => claim.jobId === jobId)?.dateOfLoss || "";
  const predatesStart = Boolean(roof && imageryIsBefore(roof.imageryDate, startDate));
  const predatesLoss = Boolean(roof && imageryIsBefore(roof.imageryDate, lossDate));
  const otherCaptures = measurements.filter(
    (item) =>
      item.status === "ready" &&
      item.id !== selected?.id &&
      item.roof?.imageryDate &&
      item.roof.imageryDate !== roof?.imageryDate,
  );

  const orderHref = `/jobs/${jobId}/measure/order`;

  async function downloadReport() {
    if (!selected || selected.id.includes(":")) {
      toast.error(missing ? missingMessage : "Save this measurement before downloading a report.");
      return;
    }
    setBusy("pdf");
    const response = await fetch(`/api/solar-measure/report?id=${encodeURIComponent(selected.id)}`);
    if (!response.ok) {
      const body = (await response.json().catch(() => null)) as { error?: string } | null;
      setBusy("");
      toast.error(body?.error || "Could not build the report.");
      return;
    }
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `roof-measurement-v${selected.version}.pdf`;
    link.click();
    URL.revokeObjectURL(url);
    setBusy("");
  }

  async function chooseWaste(waste: number) {
    if (!roof || !selected) return;
    const next = { ...roof, wastePercent: waste, suggestedSquares: orderFromWaste(roof.totalSquares, waste).orderSquares };
    setRoofOverride({ id: selected.id, roof: next });
    if (selected.id.includes(":")) return;
    const response = await fetch("/api/solar-measure", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ measurementId: selected.id, wastePercent: waste }),
    });
    const body = (await response.json().catch(() => null)) as { error?: string; roof?: DerivedRoof } | null;
    if (!response.ok) {
      toast.error(body?.error || "Could not save the waste factor.");
      return;
    }
    if (body?.roof) setRoofOverride({ id: selected.id, roof: body.roof });
  }

  async function saveAdjustments(form: FormData) {
    if (!selected || selected.id.includes(":")) {
      toast.error("This copy is read-only until the measurement table is saved.");
      return;
    }
    const number = (name: string) => {
      const raw = String(form.get(name) ?? "").trim();
      if (!raw) return undefined;
      const value = Number(raw);
      return Number.isFinite(value) ? value : undefined;
    };
    setBusy("save");
    const response = await fetch("/api/solar-measure", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        measurementId: selected.id,
        adjustments: {
          totalSquares: number("squares"),
          predominantPitch: String(form.get("pitch") ?? "") || undefined,
          facets: number("facets"),
          ridgesLf: number("ridge"),
          hipsLf: number("hip"),
          valleysLf: number("valley"),
          eavesLf: number("eave"),
          rakesLf: number("rake"),
          stepFlashingLf: number("step"),
          stories: number("stories"),
          layers: number("layers"),
          roofType: String(form.get("roofType") ?? "") || undefined,
        },
      }),
    });
    const body = (await response.json().catch(() => null)) as { error?: string; roof?: DerivedRoof } | null;
    setBusy("");
    if (!response.ok || !body?.roof) {
      toast.error(body?.error || "Could not save those numbers.");
      return;
    }
    setRoofOverride({ id: selected.id, roof: body.roof });
    toast.success("Measurement updated.");
  }

  async function savePrice() {
    const price = pricePerSquare.trim() ? Number(pricePerSquare) : null;
    const response = await fetch("/api/solar-measure", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pricePerSquare: price }),
    });
    const body = (await response.json().catch(() => null)) as { error?: string } | null;
    if (!response.ok) toast.error(body?.error || "Could not save the price.");
    else toast.success("Price per square saved for instant quotes.");
  }

  async function applyTo(estimateId: string) {
    if (!selected || !roof) return;
    setBusy("apply");
    setPicking(false);
    const synthetic = selected.id.includes(":");
    const response = await fetch(
      synthetic ? (selected.source === "in_house" ? "/api/roof-measure/apply" : "/api/eagleview/apply") : "/api/solar-measure/apply",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          synthetic
            ? selected.source === "in_house"
              ? { jobId, estimateId, includeWaste: true }
              : { orderId: selected.externalId, estimateId, includeWaste: true }
            : { jobId, estimateId, measurementId: selected.id, wastePercent: roof.wastePercent },
        ),
      },
    );
    const body = (await response.json().catch(() => null)) as { error?: string; quantity?: number } | null;
    setBusy("");
    if (!response.ok) {
      toast.error(body?.error || "Could not apply these measurements.");
      return;
    }
    toast.success(`Applied ${body?.quantity ?? roof.suggestedSquares} squares to the estimate.`);
  }

  function apply() {
    if (!estimates.length) {
      toast.error("Create an estimate on this job, then apply these measurements.");
      return;
    }
    if (estimates.length === 1) {
      const only = estimates[0];
      if (only) void applyTo(only.id);
      return;
    }
    setPicking((open) => !open);
  }

  const address = job ? jobSiteQuery(job) : "";

  return (
    <section className="rounded-2xl border bg-card p-4 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-semibold tracking-tight">Measurements</h2>
            {selected?.status === "ready" && roof ? (
              <span className={cn("rounded-full px-2 py-0.5 text-xs font-medium", badgeClass(selected.source))}>
                {sourceBadge(selected.source, selected.createdAt)}
              </span>
            ) : null}
            {selected?.versionNote ? <span className="text-xs text-muted-foreground">{selected.versionNote}</span> : null}
          </div>
          {selected?.source === "satellite_ai" ? (
            <p className="mt-1 max-w-xl text-xs text-muted-foreground">{SATELLITE_DISCLAIMER}</p>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {disabled || !address ? (
            <Button type="button" variant="outline" size="sm" disabled>
              Order / re-measure
            </Button>
          ) : (
            <Link
              href={orderHref}
              className="inline-flex h-7 items-center rounded-md border border-border bg-background px-2.5 text-[0.8rem] font-medium hover:bg-muted"
            >
              Order / re-measure
            </Link>
          )}
          <Button type="button" variant="outline" size="sm" disabled={disabled || !roof || busy === "pdf"} onClick={() => void downloadReport()}>
            Report PDF
          </Button>
          <Button type="button" size="sm" className="bg-red-600 text-white hover:bg-red-700" disabled={disabled || !roof || busy === "apply"} onClick={apply}>
            Apply to estimate
          </Button>
        </div>
      </div>

      {picking && estimates.length > 1 ? (
        <div className="mt-3 flex flex-wrap gap-2">
          {estimates.map((estimate) => (
            <Button key={estimate.id} type="button" size="sm" variant="outline" onClick={() => void applyTo(estimate.id)}>
              {estimate.name || "Estimate"}
            </Button>
          ))}
        </div>
      ) : null}

      {sourcesOf(measurements).length > 1 ? (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {sourcesOf(measurements).map((source) => (
            <button
              key={source}
              type="button"
              className={cn(
                "rounded-full border px-2.5 py-1 text-xs",
                selected?.source === source ? "border-neutral-900 bg-neutral-900 text-white" : "bg-background text-muted-foreground",
              )}
              onClick={() => {
                const next =
                  [...measurements].reverse().find((item) => item.source === source && item.status === "ready") ??
                  [...measurements].reverse().find((item) => item.source === source);
                if (next) {
                  setSelectedId(next.id);
                  setRoofOverride(null);
                  setPicking(false);
                  setCompareOpen(false);
                }
              }}
            >
              {sourceLabel(source)}
            </button>
          ))}
        </div>
      ) : null}

      {missing && missingMessage ? <p className="mt-3 text-sm text-amber-800">{missingMessage}</p> : null}
      {!solarOn && !missing ? (
        <p className="mt-3 text-sm text-muted-foreground">Add GOOGLE_SOLAR_API_KEY on the host to measure from satellite. EagleView and in-house traces still show here.</p>
      ) : null}

      {!selected && loaded ? (
        <div className="mt-4 rounded-xl border border-dashed px-4 py-10 text-center">
          <p className="text-sm font-medium">{address ? "No measurement yet" : "Add a street address to measure this roof."}</p>
          {address && !disabled ? (
            <Link
              href={orderHref}
              className="mt-3 inline-flex h-8 items-center rounded-md bg-red-600 px-3 text-sm font-medium text-white hover:bg-red-700"
            >
              Order roof measurement
            </Link>
          ) : null}
        </div>
      ) : null}

      {selected?.status === "pending" ? (
        <p className="mt-4 text-sm text-muted-foreground">Measuring the roof from satellite. This usually takes a few seconds.</p>
      ) : null}
      {selected?.status === "failed" ? <p className="mt-4 text-sm text-red-700">{selected.error || "The satellite measurement did not complete."}</p> : null}

      {selected?.status === "ready" && roof ? (
        <>
          <div className="mt-4 grid gap-4 lg:grid-cols-[1.4fr_1fr]">
            <div>
              <RoofFigure
                imageUrl={roofImageSrc(selected.imageUrl)}
                diagram={roof.diagram}
                hideLabels={hideLabels}
                imageryDate={roof.imageryDate}
                predatesLabel={predatesStart ? startDate : predatesLoss ? lossDate : ""}
                predatesKind={predatesStart ? "job start" : "date of loss"}
                onToggleLabels={() => setHideLabels((value) => !value)}
              />
            </div>
            <div className="grid content-start gap-3 sm:grid-cols-2">
              <Stat label="Roof area" value={`${formatSq(roof.totalSquares)} sq`} detail={`${roof.totalAreaSqFt.toLocaleString("en-US")} sq ft · ${roof.facets} facets`} />
              <Stat label="Primary pitch" value={roof.predominantPitch} detail={roof.pitchRange && roof.pitchRange !== roof.predominantPitch ? `Range ${roof.pitchRange}` : "Single pitch"} />
              <Stat
                label="Order qty"
                value={`${formatSq(orderFromWaste(roof.totalSquares, roof.wastePercent).orderSquares)} sq`}
                detail={`at ${roof.wastePercent}% waste · ${bundlesForSquares(orderFromWaste(roof.totalSquares, roof.wastePercent).orderSquares)} bundles`}
              />
              <Stat label="Stories · layers" value={`${roof.stories} · ${roof.layers}`} detail={roof.roofType} />
              {selected.source === "satellite_ai" && (selected.structures?.length ?? 0) > 1 ? (
                <div className="rounded-xl border p-3 sm:col-span-2">
                  <p className="text-xs font-medium tracking-wide text-muted-foreground">STRUCTURES</p>
                  <ul className="mt-2 divide-y text-sm">
                    {(selected.structures ?? [])
                      .filter((item) => item.included !== false)
                      .map((item) => (
                        <li key={item.id} className="flex items-center justify-between gap-3 py-1.5">
                          <span>
                            {item.name}
                            {item.isMain ? " · Main" : ""}
                            {!item.roofFound ? " · Check pin" : ""}
                          </span>
                          <span className="font-medium">
                            {item.approxSquares != null ? `${formatSq(item.approxSquares)} sq` : item.error || "—"}
                          </span>
                        </li>
                      ))}
                    <li className="flex items-center justify-between gap-3 py-1.5 font-semibold">
                      <span>Combined</span>
                      <span>{formatSq(roof.totalSquares)} sq · {roof.wastePercent}% waste</span>
                    </li>
                  </ul>
                </div>
              ) : null}
              <div className="rounded-xl border p-3 sm:col-span-2">
                <div className="flex items-center justify-between gap-3 text-xs font-medium tracking-wide text-muted-foreground">
                  <span>CONFIDENCE</span>
                  <span className="text-sm text-foreground">
                    {roof.confidenceScore}% <span className="font-semibold">{confidenceLabel(roof.confidence)}</span>
                  </span>
                </div>
                <div className="mt-2 h-2 overflow-hidden rounded-full bg-neutral-100">
                  <div
                    className={cn("h-full rounded-full", roof.confidence === "low" ? "bg-red-500" : roof.confidence === "medium" ? "bg-amber-500" : "bg-emerald-500")}
                    style={{ width: `${Math.max(0, Math.min(100, roof.confidenceScore))}%` }}
                  />
                </div>
                <ul className="mt-3 space-y-1.5 text-sm">
                  {roof.confidenceNotes.map((note) => (
                    <li key={note.text} className="flex items-start gap-2">
                      {note.tone === "good" ? <Check className="mt-0.5 size-3.5 shrink-0 text-emerald-600" /> : <span className="mt-0.5 text-amber-600">!</span>}
                      <span>{note.text}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="rounded-xl border p-3 sm:col-span-2">
                <p className="text-xs font-medium tracking-wide text-muted-foreground">IMAGERY DATE</p>
                <p className="mt-1 text-lg font-semibold">{roof.imageryDate ? formatMeasureDate(roof.imageryDate) : "Not recorded"}</p>
                {roof.imageryDate ? <p className="text-sm text-muted-foreground">{imageryAgeLabel(roof.imageryDate)}</p> : null}
                {predatesStart || predatesLoss ? (
                  <p className="mt-2 text-sm text-amber-800">
                    Taken before the {formatMeasureDate(predatesStart ? startDate : lossDate, false)} {predatesStart ? "job start" : "date of loss"} — storm damage won&apos;t show. Confirm with site photos.
                  </p>
                ) : null}
                {otherCaptures.length ? (
                  <button type="button" className="mt-2 text-sm font-medium text-red-700" onClick={() => setCompareOpen((open) => !open)}>
                    Compare {otherCaptures.length} other capture{otherCaptures.length === 1 ? "" : "s"} →
                  </button>
                ) : null}
                {compareOpen ? (
                  <div className="mt-2 flex flex-wrap gap-2">
                    {otherCaptures.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        className="rounded-full border px-2 py-1 text-xs"
                        onClick={() => {
                          setSelectedId(item.id);
                          setRoofOverride(null);
                          setCompareOpen(false);
                        }}
                      >
                        {item.roof?.imageryDate ? formatMeasureDate(item.roof.imageryDate) : sourceLabel(item.source)}
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
            </div>
          </div>

          <div className="mt-5 grid gap-6 border-t pt-4 lg:grid-cols-3">
            <div>
              <h3 className="text-sm font-semibold">Edge lengths</h3>
              <ul className="mt-2 divide-y text-sm">
                {EDGE_ROWS.map((row) => (
                  <li key={row.label} className="flex items-center justify-between py-1.5">
                    <span className="flex items-center gap-2">
                      <span className="size-2.5 rounded-full" style={{ background: row.color }} />
                      {row.label}
                    </span>
                    <span className="tabular-nums">{Math.round(edgeFeet(roof, row.kind))} ft</span>
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <h3 className="text-sm font-semibold">Pitch breakdown</h3>
              <ul className="mt-3 space-y-2">
                {roof.pitchBands.map((band, index) => (
                  <li key={`${band.pitch}-${index}`}>
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium">{band.pitch}</span>
                      <span className="text-muted-foreground">
                        {band.sqFt.toLocaleString("en-US")} sq ft · {band.percent}%
                      </span>
                    </div>
                    <div className="mt-1 h-2 overflow-hidden rounded-full bg-neutral-100">
                      <div className="h-full rounded-full" style={{ width: `${band.percent}%`, background: PITCH_COLORS[index % PITCH_COLORS.length] }} />
                    </div>
                  </li>
                ))}
              </ul>
              {roof.steepSqFt > 0 ? (
                <p className="mt-3 text-xs text-muted-foreground">
                  Steep (≥ 8/12) {roof.steepPercent}% · charge steep fee on {formatSq(roof.steepSquares)} sq
                </p>
              ) : null}
            </div>
            <div>
              <h3 className="text-sm font-semibold">Waste factor</h3>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {WASTE_CHOICES.map((choice) => (
                  <button
                    key={choice}
                    type="button"
                    disabled={disabled}
                    className={cn(
                      "rounded-full px-2.5 py-1 text-xs font-medium",
                      roof.wastePercent === choice ? "bg-neutral-900 text-white" : "bg-neutral-100 text-neutral-700",
                    )}
                    onClick={() => void chooseWaste(choice)}
                  >
                    {choice}%
                  </button>
                ))}
              </div>
              <p className="mt-2 text-xs text-muted-foreground">
                AI suggests {roof.suggestedWastePercent}% — {roof.wasteReason}.
              </p>
              <div className="mt-3 rounded-xl bg-neutral-50 px-3 py-2 text-sm">
                <Row label="Measured" value={`${formatSq(roof.totalSquares)} sq`} />
                <Row label={`+ Waste (${roof.wastePercent}%)`} value={`${formatSq(orderFromWaste(roof.totalSquares, roof.wastePercent).wasteSquares)} sq`} />
                <Row
                  label="Order"
                  strong
                  value={`${formatSq(orderFromWaste(roof.totalSquares, roof.wastePercent).orderSquares)} sq · ${bundlesForSquares(orderFromWaste(roof.totalSquares, roof.wastePercent).orderSquares)} bdl`}
                />
              </div>
            </div>
          </div>

          <details className="mt-4 text-sm">
            <summary className="cursor-pointer text-muted-foreground">Adjust numbers</summary>
            <form
              key={selected.id}
              className="mt-3 grid gap-2 sm:grid-cols-4"
              onSubmit={(event) => {
                event.preventDefault();
                void saveAdjustments(new FormData(event.currentTarget));
              }}
            >
              <Field name="squares" label="Squares" defaultValue={String(roof.totalSquares)} />
              <Field name="pitch" label="Primary pitch" defaultValue={roof.predominantPitch} />
              <Field name="facets" label="Facets" defaultValue={String(roof.facets)} />
              <Field name="roofType" label="Roof type" defaultValue={roof.roofType} />
              <Field name="stories" label="Stories" defaultValue={String(roof.stories)} />
              <Field name="layers" label="Layers" defaultValue={String(roof.layers)} />
              <Field name="ridge" label="Ridge ft" defaultValue={String(roof.ridgesLf)} />
              <Field name="hip" label="Hip ft" defaultValue={String(roof.hipsLf)} />
              <Field name="valley" label="Valley ft" defaultValue={String(roof.valleysLf)} />
              <Field name="eave" label="Eave ft" defaultValue={String(roof.eavesLf)} />
              <Field name="rake" label="Rake ft" defaultValue={String(roof.rakesLf)} />
              <Field name="step" label="Step flashing ft" defaultValue={String(roof.stepFlashingLf)} />
              <div className="sm:col-span-4">
                <Button type="submit" size="sm" variant="outline" disabled={disabled || busy === "save"}>
                  Save adjustments
                </Button>
              </div>
            </form>
            {canSetPrice ? (
              <div className="mt-3 flex flex-wrap items-end gap-2">
                <label className="text-xs text-muted-foreground">
                  Instant quote price per square
                  <Input className="mt-1 h-8 w-32" inputMode="decimal" value={pricePerSquare} onChange={(event) => setPricePerSquare(event.target.value)} />
                </label>
                <Button type="button" size="sm" variant="outline" onClick={() => void savePrice()}>
                  Save price
                </Button>
              </div>
            ) : null}
          </details>
        </>
      ) : null}
    </section>
  );
}

function RoofFigure({
  imageUrl,
  diagram,
  hideLabels,
  imageryDate,
  predatesLabel,
  predatesKind,
  onToggleLabels,
}: {
  imageUrl: string;
  diagram: RoofDiagram;
  hideLabels: boolean;
  imageryDate: string | null;
  predatesLabel: string;
  predatesKind: string;
  onToggleLabels: () => void;
}) {
  const width = diagram.width || 640;
  const height = diagram.height || 400;
  const rises = diagram.planes.map((plane) => plane.pitchRise);
  const maxRise = Math.max(1, ...rises, 1);
  const labeled = diagram.edges
    .filter((edge) => edge.feet >= 8 && edge.points.length >= 2)
    .sort((a, b) => b.feet - a.feet)
    .slice(0, 14);
  const font = Math.max(12, width / 46);
  const [failedUrl, setFailedUrl] = useState("");
  const imageFailed = Boolean(imageUrl) && failedUrl === imageUrl;
  return (
    <div>
      <div
        className="relative overflow-hidden rounded-xl bg-[#1c3a2a]"
        style={{ aspectRatio: `${width} / ${height}` }}
      >
        {imageUrl && !imageFailed ? (
          // The aerial is the measurement background. Next/Image would require remote patterns for every storage host.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={imageUrl}
            alt="Satellite view of the roof"
            className="absolute inset-0 h-full w-full object-cover text-transparent"
            onError={() => setFailedUrl(imageUrl)}
          />
        ) : null}
        {diagram.planes.length || diagram.edges.length ? (
          <svg viewBox={`0 0 ${width} ${height}`} className="absolute inset-0 h-full w-full" preserveAspectRatio="xMidYMid meet">
            {diagram.planes.map((plane) => (
              <polygon
                key={plane.id}
                points={plane.points.map((point) => `${point.x},${point.y}`).join(" ")}
                fill={`rgba(120, 53, 15, ${0.35 + (plane.pitchRise / maxRise) * 0.4})`}
                stroke="none"
              />
            ))}
            {diagram.edges.map((edge, index) => (
              <polyline
                key={`${edge.kind}-${index}`}
                points={edge.points.map((point) => `${point.x},${point.y}`).join(" ")}
                fill="none"
                stroke={EDGE_COLOR[edge.kind]}
                strokeWidth={Math.max(2, width / 180)}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            ))}
            {hideLabels
              ? null
              : diagram.planes.map((plane) => {
                  const center = centroid(plane.points);
                  return (
                    <Label key={`pitch-${plane.id}`} x={center.x} y={center.y} text={plane.pitch} font={font} />
                  );
                })}
            {hideLabels
              ? null
              : labeled.map((edge, index) => {
                  const center = midpoint(edge.points);
                  return <Label key={`len-${index}`} x={center.x} y={center.y} text={`${Math.round(edge.feet)}'`} font={font} />;
                })}
          </svg>
        ) : null}
        <div className="absolute top-3 left-3 flex flex-wrap gap-1.5">
          {imageryDate ? <span className="rounded-full bg-neutral-950/80 px-2 py-1 text-[11px] font-medium text-white">Imagery {formatMeasureDate(imageryDate)}</span> : null}
          {predatesLabel ? (
            <span className="rounded-full bg-amber-200 px-2 py-1 text-[11px] font-medium text-amber-950">
              Predates {formatMeasureDate(predatesLabel, false)} {predatesKind}
            </span>
          ) : null}
        </div>
        <button type="button" className="absolute top-3 right-3 rounded-full bg-white px-2.5 py-1 text-[11px] font-medium shadow" onClick={onToggleLabels}>
          {hideLabels ? "Show labels" : "Hide labels"}
        </button>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
        {(["ridge", "hip", "valley", "eave", "rake"] as const).map((kind) => (
          <span key={kind} className="inline-flex items-center gap-1">
            <span className="size-2 rounded-full" style={{ background: EDGE_COLOR[kind] }} />
            {kind[0]?.toUpperCase()}
            {kind.slice(1)}
          </span>
        ))}
        <span className="ml-auto">Facet shade = pitch</span>
      </div>
    </div>
  );
}

function Label({ x, y, text, font }: { x: number; y: number; text: string; font: number }) {
  const width = text.length * font * 0.62 + font * 0.8;
  const height = font * 1.35;
  return (
    <g>
      <rect x={x - width / 2} y={y - height / 2} width={width} height={height} rx={font * 0.28} fill="#111" />
      <text x={x} y={y + font * 0.32} textAnchor="middle" fill="white" fontSize={font} fontWeight={600} fontFamily="ui-sans-serif, system-ui, sans-serif">
        {text}
      </text>
    </g>
  );
}

function Stat({ label, value, detail }: { label: string; value: string; detail: string }) {
  return (
    <div className="rounded-xl border p-3">
      <p className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">{label}</p>
      <p className="mt-1 text-2xl font-semibold tracking-tight">{value}</p>
      <p className="text-xs text-muted-foreground">{detail}</p>
    </div>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={cn("flex items-center justify-between py-0.5", strong && "border-t pt-1 font-semibold")}>
      <span>{label}</span>
      <span className="tabular-nums">{value}</span>
    </div>
  );
}

function Field({ name, label, defaultValue }: { name: string; label: string; defaultValue: string }) {
  return (
    <label className="text-xs text-muted-foreground">
      {label}
      <Input name={name} defaultValue={defaultValue} className="mt-1 h-8" />
    </label>
  );
}

function centroid(points: Array<{ x: number; y: number }>) {
  if (!points.length) return { x: 0, y: 0 };
  const sum = points.reduce((acc, point) => ({ x: acc.x + point.x, y: acc.y + point.y }), { x: 0, y: 0 });
  return { x: sum.x / points.length, y: sum.y / points.length };
}

function midpoint(points: Array<{ x: number; y: number }>) {
  const mid = points[Math.floor(points.length / 2)] ?? points[0];
  const prev = points[Math.max(0, Math.floor(points.length / 2) - 1)] ?? mid;
  if (!mid || !prev) return { x: 0, y: 0 };
  return { x: (mid.x + prev.x) / 2, y: (mid.y + prev.y) / 2 };
}

function edgeFeet(roof: DerivedRoof, kind: DiagramEdgeKind | "drip") {
  if (kind === "drip") return roof.dripEdgeLf;
  if (kind === "ridge") return roof.ridgesLf;
  if (kind === "hip") return roof.hipsLf;
  if (kind === "valley") return roof.valleysLf;
  if (kind === "eave") return roof.eavesLf;
  if (kind === "rake") return roof.rakesLf;
  return roof.stepFlashingLf;
}

function formatSq(value: number) {
  return value.toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}

function confidenceLabel(value: DerivedRoof["confidence"]) {
  if (value === "high") return "High";
  if (value === "medium") return "Medium";
  return "Low";
}

function sourceLabel(source: MeasurementSource) {
  if (source === "eagleview") return "EagleView";
  if (source === "in_house") return "In-house";
  if (source === "manual") return "Manual";
  return "Satellite";
}

function badgeClass(source: MeasurementSource) {
  if (source === "eagleview") return "bg-sky-100 text-sky-900";
  if (source === "in_house") return "bg-emerald-100 text-emerald-900";
  if (source === "manual") return "bg-neutral-100 text-neutral-800";
  return "bg-violet-100 text-violet-900";
}

function sourcesOf(measurements: MeasurementView[]) {
  const sources: MeasurementSource[] = [];
  for (const item of measurements) {
    if (!sources.includes(item.source)) sources.push(item.source);
  }
  return sources;
}

function fallbackViews(jobId: string, orders: Array<{ id: string; jobId: string; status: string; totalSquares: number | null; wastePercent: number | null; pitchSummary: string; measurements: unknown; createdAt: string; updatedAt: string }>, report: StoredRoofReport | null) {
  const views: MeasurementView[] = [];
  const measured = orders.filter((order) => order.jobId === jobId && (order.status === "ready" || (order.totalSquares ?? 0) > 0));
  measured.forEach((order, index) => {
    const parsed = parseEagleviewMeasurements(order.measurements);
    const squares = parsed.totalSquares ?? order.totalSquares ?? 0;
    if (!squares) return;
    views.push({
      id: `eagleview:${order.id}`,
      source: "eagleview",
      version: measured.length - index,
      status: "ready",
      externalId: order.id,
      createdAt: order.createdAt,
      updatedAt: order.updatedAt,
      error: "",
      imageUrl: "",
      imageWidth: 0,
      imageHeight: 0,
      versionNote: index === 0 ? `v${measured.length - index}` : "",
      roof: derivedFromLengths({
        totalSquares: squares,
        totalAreaSqFt: parsed.totalAreaSqFt,
        wastePercent: parsed.wastePercent ?? order.wastePercent,
        pitchSummary: parsed.pitchSummary || order.pitchSummary,
        ridgesLf: parsed.ridgesLf,
        hipsLf: parsed.hipsLf,
        valleysLf: parsed.valleysLf,
        eavesLf: parsed.eavesLf,
        rakesLf: parsed.rakesLf,
        stepFlashingLf: parsed.stepFlashingLf,
        dripEdgeLf: parsed.dripEdgeLf,
        facets: parsed.facets,
        disclaimer: "EagleView report.",
        note: "EagleView report",
        confidence: "high",
        confidenceScore: 95,
      }),
      structures: [],
    });
  });
  if (report?.status === "ready" && report.drawing.facets.length) {
    views.push({
      id: `in_house:${jobId}`,
      source: "in_house",
      version: 1,
      status: "ready",
      externalId: report.id ?? "",
      createdAt: report.updatedAt,
      updatedAt: report.updatedAt,
      error: "",
      imageUrl: report.imagePath,
      imageWidth: report.imageWidth,
      imageHeight: report.imageHeight,
      versionNote: "v1",
      roof: measurementFromDrawing(report.drawing, report.imageWidth, report.imageHeight),
      structures: [],
    });
  }
  return views;
}
