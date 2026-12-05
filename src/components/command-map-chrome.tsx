"use client";

import { Pause, Play } from "lucide-react";
import { HAIL_BINS } from "@/lib/weather/hail";
import { formatHailInches } from "@/lib/weather/hail-point";
import { cn } from "@/lib/utils";

type RadarFrameTick = { minutesAgo: number; label: string };

const DBZ_STOPS = [
  { label: "10", color: "#04e8e8" },
  { label: "20", color: "#01c501" },
  { label: "30", color: "#019001" },
  { label: "40", color: "#fdf802" },
  { label: "50", color: "#e8a000" },
  { label: "60", color: "#ff0000" },
  { label: "70", color: "#d600d6" },
] as const;

export function CommandMapLegend({
  showHail,
  showRadar,
  className,
}: {
  showHail: boolean;
  showRadar: boolean;
  className?: string;
}) {
  if (!showHail && !showRadar) return null;
  return (
    <div className={cn("w-[9.5rem] rounded-xl bg-white/95 p-3 text-[#181818] shadow-[0_8px_24px_rgba(0,0,0,0.12)]", className)}>
      {showHail ? (
        <div>
          <p className="text-[10px] font-semibold tracking-[0.14em] text-[#706e6b]">HAIL SIZE</p>
          <ul className="mt-2 space-y-1">
            {HAIL_BINS.map((bin, index) => {
              const label = formatHailInches(bin.inches);
              const sized = bin.inches < 1 && label.startsWith(".") ? `0${label}` : label;
              return (
                <li key={bin.inches} className="flex items-center gap-2 text-xs">
                  <span className="size-2.5 rounded-full" style={{ background: bin.color }} />
                  <span>{index === HAIL_BINS.length - 1 ? `${sized}+` : sized}</span>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
      {showRadar ? (
        <div className={showHail ? "mt-3" : ""}>
          <p className="text-[10px] font-semibold tracking-[0.14em] text-[#706e6b]">RADAR DBZ</p>
          <div
            className="mt-2 h-2 w-full rounded-full"
            style={{ background: `linear-gradient(90deg, ${DBZ_STOPS.map((stop) => stop.color).join(", ")})` }}
          />
          <div className="mt-1 flex justify-between text-[10px] text-[#706e6b]">
            <span>10</span>
            <span>40</span>
            <span>70</span>
          </div>
        </div>
      ) : null}
    </div>
  );
}

export function CommandMapTimeline({
  frames,
  frameIndex,
  playing,
  radarSite,
  fullscreen,
  onSelectFrame,
  onTogglePlaying,
}: {
  frames: RadarFrameTick[];
  frameIndex: number;
  playing: boolean;
  radarSite: string;
  fullscreen: boolean;
  onSelectFrame: (index: number) => void;
  onTogglePlaying: () => void;
}) {
  if (!frames.length) return null;
  const index = Math.min(frameIndex, frames.length - 1);
  const frame = frames[index];
  const span = Math.max(1, frames.length - 1);
  const pct = (index / span) * 100;
  const oldest = frames[0]?.minutesAgo ?? 50;
  return (
    <div
      className={cn(
        "pointer-events-auto absolute z-20 -translate-x-1/2",
        fullscreen
          ? "bottom-4 left-1/2 w-[min(40rem,calc(100%-6rem))]"
          : "bottom-[12.75rem] left-1/2 w-[min(34rem,calc(100%-1.5rem))] lg:bottom-4 lg:left-[calc(50%+7.5rem)] lg:w-[min(36rem,calc(100%-30rem))]",
      )}
    >
      <div className="flex items-center gap-3 rounded-full bg-[#1c1c1e] px-3 py-2 text-white shadow-[0_10px_28px_rgba(0,0,0,0.28)]">
        <button
          type="button"
          onClick={onTogglePlaying}
          className="flex size-8 shrink-0 items-center justify-center rounded-full bg-white text-[#181818]"
          aria-label={playing ? "Pause radar loop" : "Play radar loop"}
          aria-pressed={playing}
        >
          {playing ? <Pause className="size-3.5" /> : <Play className="size-3.5 fill-current" />}
        </button>
        <span className="w-12 shrink-0 text-[11px] text-white/55">-{oldest} min</span>
        <label className="relative h-4 min-w-0 flex-1">
          <span className="sr-only">Radar time</span>
          <span className="absolute top-1/2 right-0 left-0 h-1 -translate-y-1/2 rounded-full bg-white/20" />
          <span
            className="absolute top-1/2 left-0 h-1 -translate-y-1/2 rounded-full bg-[#e11d48]"
            style={{ width: `${pct}%` }}
          />
          <span
            className="absolute top-1/2 size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[#e11d48] bg-white"
            style={{ left: `${pct}%` }}
          />
          <input
            type="range"
            min={0}
            max={frames.length - 1}
            step={1}
            value={index}
            onChange={(event) => onSelectFrame(Number(event.target.value))}
            aria-valuetext={frame?.label ?? "Now"}
            className="absolute inset-0 cursor-pointer opacity-0"
          />
        </label>
        <span className="w-11 shrink-0 text-right text-[11px] whitespace-nowrap text-white/80">{index === frames.length - 1 ? "Now" : frame ? `-${frame.minutesAgo}m` : "Now"}</span>
        <span className="shrink-0 border-l border-white/15 pl-3 text-sm font-medium tabular-nums">{frameClock(frame?.minutesAgo ?? 0)}</span>
      </div>
      <p className="mt-1.5 text-center text-[11px] text-[#3f3f46]">10-min scans · {radarSite}</p>
    </div>
  );
}

function frameClock(minutesAgo: number) {
  const at = new Date(Date.now() - minutesAgo * 60_000);
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Chicago",
    hour: "numeric",
    minute: "2-digit",
  }).format(at);
}
