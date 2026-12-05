"use client";

import { useState } from "react";
import { ChevronRight, X } from "lucide-react";
import { toast } from "sonner";
import { hailBin } from "@/lib/weather/hail";
import { milesBetween } from "@/lib/weather/geometry";
import {
  formatChipDate,
  formatHailInches,
  hailClock,
  hailReportText,
  type HailPopupHit,
  type HoverChip,
} from "@/lib/weather/hail-point";
import type { StormJobPin } from "@/components/storm-popup/job-pin-popup";

const NEAR_MILES = 1;

export function HailHoverChip({
  chip,
  pending,
}: {
  chip: HoverChip;
  pending: boolean;
}) {
  if (pending) return <ClearHailChip label="Reading the hail grid…" />;
  if (chip.kind === "clear") return <ClearHailChip label="No hail here in 24 hrs" />;
  return (
    <span className="inline-flex items-center gap-2 rounded-full bg-[#1c1c1e] px-3 py-1.5 text-sm whitespace-nowrap text-white shadow-[0_10px_28px_rgba(0,0,0,0.28)]">
      <span className="size-2.5 shrink-0 rounded-full" style={{ background: chip.color }} />
      <span className="font-semibold tracking-tight">{formatHailInches(chip.inches)}</span>
      <span className="text-white/65">{chip.date}</span>
    </span>
  );
}

function ClearHailChip({ label }: { label: string }) {
  return (
    <span className="inline-flex items-center gap-2 rounded-full bg-white px-3 py-1.5 text-sm whitespace-nowrap text-[#3f3f46] shadow-[0_10px_24px_rgba(0,0,0,0.16)]">
      <span className="size-2.5 shrink-0 rounded-full border-2 border-[#c5c5c8]" />
      {label}
    </span>
  );
}

export function HailBlipCard({
  lat,
  lng,
  hits,
  hiddenCount,
  pins,
  dropping,
  onClose,
  onInteract,
  onDropLead,
  onOpenJob,
}: {
  lat: number;
  lng: number;
  hits: HailPopupHit[];
  hiddenCount: number;
  pins: StormJobPin[];
  dropping: boolean;
  onClose: () => void;
  onInteract: () => void;
  onDropLead: () => void;
  onOpenJob: (id: string) => void;
}) {
  const ordered = [...hits].sort(
    (a, b) => b.maxBandIn - a.maxBandIn || Date.parse(b.passageAt) - Date.parse(a.passageAt),
  );
  const [pickedId, setPickedId] = useState<string | null>(null);
  const [nearbyOpen, setNearbyOpen] = useState(false);
  const selected = ordered.find((hit) => hit.stormId === pickedId) ?? ordered[0];
  if (!selected) return null;
  const band = hailBin(selected.maxBandIn);
  const color = band?.color ?? "#7e22ce";
  const nearby = pins
    .map((pin) => ({ pin, miles: milesBetween({ lat, lng }, { lat: pin.lat, lng: pin.lng }) }))
    .filter((row) => row.miles <= NEAR_MILES)
    .sort((a, b) => a.miles - b.miles);
  const leads = nearby.filter((row) => row.pin.stage === "Lead").length;
  const jobs = nearby.length - leads;
  const report = hailReportText({
    maxBandIn: selected.maxBandIn,
    stormDate: selected.stormDate,
    passageAt: selected.passageAt,
    radarSite: selected.radarSite,
    source: selected.source,
    lat,
    lng,
    report: selected.report,
  });
  const ground = selected.report != null;
  const footer = ground
    ? `${formatHailInches(selected.report?.sizeIn ?? selected.maxBandIn)} reported ${selected.report?.place ?? ""}`.trim()
    : selected.source === "mesh"
      ? "Radar estimate (MESH) · not a ground report"
      : "Radar estimate · not a ground report";

  return (
    <div
      role="dialog"
      aria-label={`${formatHailInches(selected.maxBandIn)} hail`}
      onPointerDown={(event) => {
        event.stopPropagation();
        onInteract();
      }}
      onClick={(event) => event.stopPropagation()}
      className="w-[min(18.5rem,calc(100vw-1.5rem))] rounded-2xl bg-white p-3 text-[#181818] shadow-[0_16px_40px_rgba(0,0,0,0.18)]"
    >
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-2 text-[15px] font-semibold tracking-tight">
            <span className="size-3 shrink-0 rounded-full" style={{ background: color }} />
            {formatHailInches(selected.maxBandIn)} hail
          </p>
          <p className="mt-0.5 pl-5 text-sm text-[#706e6b]">
            {band?.label ?? "Hail"} · {formatChipDate(selected.stormDate)}, {hailClock(selected.passageAt)}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close hail card"
          className="rounded-md p-1 text-[#706e6b] hover:bg-[#f4f4f5] hover:text-[#181818]"
        >
          <X className="size-4" />
        </button>
      </div>

      {ordered.length > 1 ? (
        <div className="mt-2 flex flex-wrap gap-1 pl-5">
          {ordered.map((hit) => {
            const on = hit.stormId === selected.stormId;
            return (
              <button
                key={hit.stormId}
                type="button"
                aria-pressed={on}
                onClick={() => setPickedId(hit.stormId)}
                className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${on ? "bg-[#181818] text-white" : "bg-[#f4f4f5] text-[#3f3f46]"}`}
              >
                {formatHailInches(hit.maxBandIn)} · {formatChipDate(hit.stormDate)}
              </button>
            );
          })}
        </div>
      ) : null}

      <button
        type="button"
        onClick={() => setNearbyOpen((value) => !value)}
        aria-expanded={nearbyOpen}
        className="mt-3 flex w-full items-center justify-between gap-2 rounded-lg bg-[#f3f4f6] px-3 py-2 text-left text-sm"
      >
        <span>
          {jobs} {jobs === 1 ? "job" : "jobs"} · {leads} {leads === 1 ? "lead" : "leads"} within 1 mi
        </span>
        <ChevronRight className={`size-4 shrink-0 text-[#706e6b] transition-transform ${nearbyOpen ? "rotate-90" : ""}`} />
      </button>
      {nearbyOpen ? (
        <div className="mt-1 rounded-lg border border-[#eee]">
          {nearby.length ? (
            <ul className="max-h-40 overflow-y-auto">
              {nearby.map(({ pin }) => (
                <li key={pin.id}>
                  <button
                    type="button"
                    onClick={() => onOpenJob(pin.id)}
                    className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm hover:bg-[#fafafa]"
                  >
                    <span className="size-2 shrink-0 rounded-full" style={{ background: pin.color }} />
                    <span className="min-w-0 flex-1 truncate">{pin.code || pin.name}</span>
                    <span className="shrink-0 text-xs text-[#706e6b]">{pin.stage}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="px-3 py-2 text-sm text-[#706e6b]">No saved jobs within a mile.</p>
          )}
          <button
            type="button"
            disabled={dropping}
            onClick={onDropLead}
            className="w-full border-t border-[#eee] px-3 py-2 text-left text-sm font-medium text-[#181818] hover:bg-[#fafafa] disabled:opacity-60"
          >
            {dropping ? "Dropping…" : "Drop lead here"}
          </button>
        </div>
      ) : null}

      <div className="mt-2 flex gap-2">
        <button
          type="button"
          onClick={() => void copyHailReport(report)}
          className="h-9 flex-1 rounded-lg bg-[#e11d48] text-sm font-medium text-white hover:bg-[#be123c]"
        >
          Hail report
        </button>
        <button
          type="button"
          onClick={() => void shareHailReport(report)}
          className="h-9 rounded-lg border border-[#e4e4e7] bg-white px-3 text-sm font-medium text-[#181818] hover:bg-[#fafafa]"
        >
          Share
        </button>
      </div>
      <p className="mt-2 text-center text-[11px] text-[#706e6b]">{footer}</p>
      {hiddenCount ? (
        <p className="mt-1 text-center text-[11px] text-[#a1a1aa]">
          {hiddenCount} hidden {hiddenCount === 1 ? "storm also covers" : "storms also cover"} this point.
        </p>
      ) : null}
    </div>
  );
}

async function copyHailReport(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast.success("Hail report copied.");
  } catch {
    toast.error("Could not copy the hail report.");
  }
}

async function shareHailReport(text: string) {
  if (typeof navigator.share === "function") {
    try {
      await navigator.share({ title: "Hail report", text });
      return;
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
    }
  }
  await copyHailReport(text);
}
