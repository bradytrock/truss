"use client";

import { ChevronDown, LocateFixed, Maximize2, Minimize2, Search } from "lucide-react";
import { openCassio } from "@/lib/assistant/ask";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

export function CommandMapBar({
  query,
  onQuery,
  showRadar,
  showHail,
  showWarnings,
  showOutlook,
  showPins,
  showCrew,
  onLayer,
  onToggleCrew,
  warningCount,
  jobCount,
  radarSite,
  radarLabel,
  fullscreen,
  onToggleFullscreen,
  sharing,
  onToggleShare,
}: {
  query: string;
  onQuery: (value: string) => void;
  showRadar: boolean;
  showHail: boolean;
  showWarnings: boolean;
  showOutlook: boolean;
  showPins: boolean;
  showCrew: boolean;
  onLayer: (layer: "radar" | "warnings" | "hail" | "pins" | "outlook", next: boolean) => void;
  onToggleCrew: () => void;
  warningCount: number;
  jobCount: number;
  radarSite: string;
  radarLabel: string;
  fullscreen: boolean;
  onToggleFullscreen: () => void;
  sharing: boolean;
  onToggleShare: () => void;
}) {
  const actions = (
    <>
      <p className="inline-flex h-9 items-center gap-2 rounded-full border border-[#e6e6e6] bg-white px-3 text-xs font-medium shadow-sm">
        <span className="size-1.5 rounded-full bg-[#e11d48]" />
        <span className="sm:hidden">LIVE</span>
        <span className="hidden sm:inline">LIVE {radarSite} · {radarLabel}</span>
      </p>
      <button
        type="button"
        onClick={() => openCassio()}
        className="inline-flex h-9 items-center rounded-lg bg-[#e11d48] px-3 text-sm font-medium text-white shadow-sm hover:bg-[#be123c]"
      >
        Ask Cassio
      </button>
      <button
        type="button"
        onClick={onToggleFullscreen}
        aria-label={fullscreen ? "Exit full screen" : "Full screen"}
        className="inline-flex size-9 items-center justify-center rounded-lg border border-[#e6e6e6] bg-white shadow-sm"
      >
        {fullscreen ? <Minimize2 className="size-4" /> : <Maximize2 className="size-4" />}
      </button>
      <button
        type="button"
        onClick={onToggleShare}
        aria-pressed={sharing}
        aria-label={sharing ? "Stop sharing location" : "Share my location"}
        className={cn(
          "inline-flex size-9 items-center justify-center rounded-lg border shadow-sm",
          sharing ? "border-[#181818] bg-[#181818] text-white" : "border-[#e6e6e6] bg-white",
        )}
      >
        <LocateFixed className="size-4" />
      </button>
    </>
  );
  return (
    <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
      <div className="flex items-center gap-2">
      <label className="relative block min-w-0 flex-1 lg:w-[min(16rem,22vw)] lg:flex-none">
        <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-[#706e6b]" />
        <Input
          value={query}
          onChange={(event) => onQuery(event.target.value)}
          placeholder="Address, customer or job code"
          className="h-9 rounded-lg border-[#e6e6e6] bg-white pl-8 shadow-sm"
        />
      </label>
      <div className="flex shrink-0 items-center gap-2 lg:hidden">{actions}</div>
      </div>
      <div className="flex min-w-0 flex-1 items-center gap-2 overflow-x-auto pb-0.5">
      <LayerPill label="Radar" on={showRadar} onClick={() => onLayer("radar", !showRadar)} />
      <LayerPill label="Hail swaths" on={showHail} onClick={() => onLayer("hail", !showHail)} />
      <LayerPill
        label={warningCount ? `Warnings · ${warningCount}` : "Warnings"}
        on={showWarnings}
        onClick={() => onLayer("warnings", !showWarnings)}
      />
      <LayerPill label="SPC outlook" on={showOutlook} onClick={() => onLayer("outlook", !showOutlook)} />
      <button
        type="button"
        disabled
        title="Cell tracks are not on this feed."
        className="inline-flex h-9 shrink-0 cursor-not-allowed items-center rounded-full border border-[#e6e6e6] bg-white px-3 text-sm text-[#a1a1aa] shadow-sm"
      >
        Storm tracks
      </button>
      <LayerPill
        label={`Jobs · ${jobCount}`}
        on={showPins}
        onClick={() => onLayer("pins", !showPins)}
      />
      <LayerPill label="Crew" on={showCrew} onClick={onToggleCrew} />
      <Popover>
        <PopoverTrigger
          type="button"
          className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-[#e6e6e6] bg-white px-3 text-sm text-[#181818] shadow-sm"
        >
          Last 24 hours
          <ChevronDown className="size-3.5 opacity-60" />
        </PopoverTrigger>
        <PopoverContent align="start" className="w-64 p-3">
          <p className="text-sm font-medium">Last 24 hours</p>
          <p className="mt-1 text-xs leading-relaxed text-[#706e6b]">
            Hail on this map is the NOAA MESH grid for the last 24 hours. A longer window is not on this feed.
          </p>
        </PopoverContent>
      </Popover>
      </div>
      <div className="hidden shrink-0 items-center gap-2 lg:flex">{actions}</div>
    </div>
  );
}

function LayerPill({ label, on, onClick }: { label: string; on: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cn(
        "inline-flex h-9 shrink-0 items-center rounded-full px-3 text-sm shadow-sm",
        on ? "bg-[#181818] text-white" : "border border-[#e6e6e6] bg-white text-[#181818]",
      )}
    >
      {label}
    </button>
  );
}
