"use client";

import type { ReactNode } from "react";
import { MapAlertList, type AlertListJob } from "@/components/map-alert-list";
import { MapJobResultList, type MapJobHail, type MapListSort } from "@/components/map-job-list";
import type { AlertChip } from "@/lib/weather/alerts";
import { formatHailInches } from "@/lib/weather/hail-point";
import { PROJECT_PIN_COLORS } from "@/lib/project-map";
import { WORK_COLUMN_LABELS, type WorkColumn } from "@/lib/work-board";
import type { WeatherAlert } from "@/lib/weather/types";
import type { Job, Opportunity } from "@/lib/types";
import { cn } from "@/lib/utils";

const STAGE_FILTERS: WorkColumn[] = ["lead", "inspection", "proposal_sent", "in_progress", "supplementing", "punch", "complete"];

export type CommandStormRow = {
  id: string;
  inches: number;
  color: string;
  date: string;
  site: string;
  lat: number;
  lng: number;
  hidden: boolean;
};

export function CommandMapPanel({
  expanded,
  onToggleExpanded,
  tab,
  onTab,
  jobCount,
  stormCount,
  warningCount,
  jobs,
  opportunities,
  hailByJob,
  hailReady,
  selectedJobId,
  notes,
  onSelectJob,
  swathCount,
  inSwath,
  onToggleSwath,
  stages,
  onToggleStage,
  stageCounts,
  year,
  years,
  onYear,
  sort,
  onSort,
  footer,
  storms,
  onFocusStorm,
  onToggleStorm,
  swathNote,
  alerts,
  alertJobs,
  textCrew,
  texting,
  canTextCrew,
}: {
  expanded: boolean;
  onToggleExpanded: () => void;
  tab: "jobs" | "storms" | "warnings";
  onTab: (tab: "jobs" | "storms" | "warnings") => void;
  jobCount: number;
  stormCount: number;
  warningCount: number;
  jobs: Job[];
  opportunities: Opportunity[];
  hailByJob?: ReadonlyMap<string, MapJobHail>;
  hailReady: boolean;
  selectedJobId?: string | null;
  notes?: ReadonlyMap<string, AlertChip[]>;
  onSelectJob: (id: string) => void;
  swathCount: number;
  inSwath: boolean;
  onToggleSwath: () => void;
  stages: WorkColumn[];
  onToggleStage: (column: WorkColumn) => void;
  stageCounts: Partial<Record<WorkColumn, number>>;
  year: number | "all";
  years: number[];
  onYear: (year: number | "all") => void;
  sort: MapListSort;
  onSort: (sort: MapListSort) => void;
  footer?: ReactNode;
  storms: CommandStormRow[];
  onFocusStorm: (storm: CommandStormRow) => void;
  onToggleStorm: (id: string) => void;
  swathNote: string;
  alerts: WeatherAlert[];
  alertJobs: AlertListJob[];
  textCrew?: () => void;
  texting?: boolean;
  canTextCrew?: boolean;
}) {
  return (
    <aside className="flex h-full min-h-0 flex-col">
      <button
        type="button"
        className="flex w-full shrink-0 flex-col items-center pt-2 lg:hidden"
        onClick={onToggleExpanded}
        aria-expanded={expanded}
      >
        <span className="h-1.5 w-10 rounded-full bg-[#d4d4d8]" />
        <span className="sr-only">{expanded ? "Collapse the list" : "Expand the list"}</span>
      </button>
      <div className="flex shrink-0 items-end gap-4 border-b border-[#eee] px-4 pt-3">
        <TabButton label="Jobs" count={jobCount} active={tab === "jobs"} onClick={() => onTab("jobs")} />
        <TabButton label="Storms" count={stormCount} active={tab === "storms"} onClick={() => onTab("storms")} />
        <TabButton label="Warnings" count={warningCount} active={tab === "warnings"} onClick={() => onTab("warnings")} />
      </div>
      {tab === "jobs" ? (
        <div className="shrink-0 space-y-2 px-3 pt-3">
          <div className="flex gap-1.5 overflow-x-auto pb-0.5">
            <button
              type="button"
              aria-pressed={inSwath}
              onClick={onToggleSwath}
              className={cn(
                "inline-flex h-7 shrink-0 items-center rounded-full px-2.5 text-xs font-medium",
                inSwath ? "bg-[#181818] text-white" : "bg-[#fdecee] text-[#9f1239]",
              )}
            >
              In hail swath · {swathCount}
            </button>
            {STAGE_FILTERS.filter((column) => (stageCounts[column] ?? 0) > 0 || stages.includes(column)).map((column) => {
              const on = stages.includes(column);
              return (
                <button
                  key={column}
                  type="button"
                  aria-pressed={on}
                  onClick={() => onToggleStage(column)}
                  className={cn(
                    "inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full border px-2.5 text-xs",
                    on ? "border-transparent bg-[#181818] text-white" : "border-[#e6e6e6] bg-white text-[#3f3f46]",
                  )}
                >
                  <span className="size-1.5 rounded-full" style={{ background: on ? "#fff" : PROJECT_PIN_COLORS[column] }} />
                  {WORK_COLUMN_LABELS[column]} {stageCounts[column] ?? 0}
                </button>
              );
            })}
          </div>
          <label className="flex items-center justify-between gap-2 text-xs text-[#706e6b]">
            <span>{jobs.length} {jobs.length === 1 ? "job" : "jobs"}</span>
            <span className="flex items-center gap-1.5">
              <select
                value={sort}
                onChange={(event) => onSort(event.target.value === "name" ? "name" : "recent")}
                aria-label="Sort jobs"
                className="h-7 rounded-full border border-[#e6e6e6] bg-white px-2 text-xs text-[#181818]"
              >
                <option value="recent">Recent</option>
                <option value="name">Name</option>
              </select>
              <select
                value={String(year)}
                onChange={(event) => {
                  const next = event.target.value;
                  onYear(next === "all" ? "all" : Number(next));
                }}
                aria-label="Project year"
                className="h-7 rounded-full border border-[#e6e6e6] bg-white px-2 text-xs text-[#181818]"
              >
                {years.map((item) => (
                  <option key={item} value={item}>{item}</option>
                ))}
                <option value="all">All years</option>
              </select>
            </span>
          </label>
        </div>
      ) : null}
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-2" role="region" aria-label={tab === "warnings" ? "Warnings" : tab === "storms" ? "Storms" : "Jobs"}>
        {tab === "jobs" ? (
          <MapJobResultList
            jobs={jobs}
            opportunities={opportunities}
            selectedJobId={selectedJobId}
            notes={notes}
            hailByJob={hailByJob}
            hailReady={hailReady}
            onSelect={onSelectJob}
          />
        ) : null}
        {tab === "storms" ? (
          <StormList storms={storms} note={swathNote} onFocus={onFocusStorm} onToggle={onToggleStorm} />
        ) : null}
        {tab === "warnings" ? (
          <div className="space-y-2">
            {canTextCrew && textCrew ? (
              <button
                type="button"
                disabled={texting}
                onClick={textCrew}
                className="w-full rounded-lg border border-[#e6e6e6] px-3 py-2 text-left text-sm font-medium hover:bg-[#fafafa] disabled:opacity-60"
              >
                {texting ? "Texting the crew…" : "Text the crew"}
              </button>
            ) : null}
            <MapAlertList alerts={alerts} jobs={alertJobs} onSelectJob={onSelectJob} />
          </div>
        ) : null}
        {footer}
      </div>
    </aside>
  );
}

function TabButton({
  label,
  count,
  active,
  onClick,
}: {
  label: string;
  count: number;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn("border-b-2 pb-2 text-sm", active ? "border-[#181818] font-semibold text-[#181818]" : "border-transparent text-[#706e6b]")}
    >
      {label} <span className={active ? "font-semibold" : ""}>{count}</span>
    </button>
  );
}

function StormList({
  storms,
  note,
  onFocus,
  onToggle,
}: {
  storms: CommandStormRow[];
  note: string;
  onFocus: (storm: CommandStormRow) => void;
  onToggle: (id: string) => void;
}) {
  if (!storms.length) {
    return <p className="px-1 py-2 text-sm text-[#706e6b]">{note || "No penny-size hail in the last 24 hours."}</p>;
  }
  return (
    <div>
      {note ? <p className="px-1 pb-2 text-[11px] text-[#706e6b]">{note}</p> : null}
      <ul className="divide-y divide-[#f0f0f0]">
        {storms.map((storm) => (
          <li key={storm.id} className={cn("flex items-center gap-2 py-2", storm.hidden && "opacity-45")}>
            <button type="button" onClick={() => onFocus(storm)} className="flex min-w-0 flex-1 items-center gap-2 text-left">
              <span className="size-2.5 shrink-0 rounded-full" style={{ background: storm.color }} />
              <span className="min-w-0">
                <span className="block text-sm font-semibold" style={{ color: storm.color }}>
                  {formatHailInches(storm.inches)} hail · {storm.date}
                </span>
                <span className="block text-xs text-[#706e6b]">{storm.site}</span>
              </span>
            </button>
            <button
              type="button"
              aria-pressed={!storm.hidden}
              onClick={() => onToggle(storm.id)}
              className="shrink-0 rounded-full border border-[#e6e6e6] px-2 py-1 text-[11px]"
            >
              {storm.hidden ? "Show" : "Hide"}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
