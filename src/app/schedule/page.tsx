"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { ScheduleDispatchBoard } from "@/components/schedule-dispatch-board";
import { ScheduleTimesheetPanel } from "@/components/schedule-timesheet-panel";
import { ErrorBanner, LoadingScreen, PageHeader } from "@/components/page-chrome";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useCrm } from "@/lib/crm-store";
import { formatDate, localYmd, startOfWeek } from "@/lib/format";
import {
  DEFAULT_CREW_DAY_HOURS,
  buildCrewWeekSummary,
  findScheduleConflicts,
  type DispatchEventKind,
} from "@/lib/schedule-dispatch";
import { EVENT_KIND_LABELS } from "@/lib/types";

type ScheduleTab = "dispatch" | "timesheets";

const KIND_FILTERS: DispatchEventKind[] = ["production", "repair", "inspection", "punch", "site_walk"];

export default function SchedulePage() {
  const crm = useCrm();
  const [tab, setTab] = useState<ScheduleTab>("dispatch");
  const [anchor, setAnchor] = useState(() => startOfWeek(new Date()));
  const [kindFilter, setKindFilter] = useState<DispatchEventKind>("production");

  const weekLabel = useMemo(() => {
    const end = new Date(anchor);
    end.setDate(anchor.getDate() + 6);
    return `${formatDate(localYmd(anchor))} – ${formatDate(localYmd(end))}`;
  }, [anchor]);

  const summary = useMemo(
    () =>
      buildCrewWeekSummary({
        teams: crm.book.teams,
        staff: crm.book.staff,
        events: crm.events ?? [],
        anchor,
        capacityHours: DEFAULT_CREW_DAY_HOURS,
      }),
    [anchor, crm.book.staff, crm.book.teams, crm.events],
  );

  const conflicts = useMemo(
    () => findScheduleConflicts(crm.events ?? [], crm.book.staff),
    [crm.book.staff, crm.events],
  );

  const overloadedCrews = summary.filter((row) => row.overloadedDays > 0).length;

  if (!crm.hydrated) return <LoadingScreen />;

  return (
    <div className="space-y-5">
      {crm.hydrateError ? (
        <ErrorBanner message={crm.hydrateError} onRetry={() => void crm.reload()} />
      ) : null}
      <PageHeader
        eyebrow="Work"
        title="Schedule"
        description="Dispatch crews and subs onto job days, watch capacity, and clock field time against the work."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button nativeButton={false} variant="outline" size="sm" render={<Link href="/calendar" />}>
              Calendar
            </Button>
            <div className="flex items-center gap-1">
              <Button
                type="button"
                variant="outline"
                size="icon-sm"
                onClick={() => {
                  const next = new Date(anchor);
                  next.setDate(anchor.getDate() - 7);
                  setAnchor(startOfWeek(next));
                }}
              >
                <ChevronLeft className="size-4" />
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setAnchor(startOfWeek(new Date()))}
              >
                This week
              </Button>
              <Button
                type="button"
                variant="outline"
                size="icon-sm"
                onClick={() => {
                  const next = new Date(anchor);
                  next.setDate(anchor.getDate() + 7);
                  setAnchor(startOfWeek(next));
                }}
              >
                <ChevronRight className="size-4" />
              </Button>
            </div>
          </div>
        }
      />

      <div className="grid gap-px overflow-hidden rounded-sm border border-[#c9c9c9] bg-[#c9c9c9] sm:grid-cols-3">
        <div className="bg-white px-4 py-3">
          <p className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">Week</p>
          <p className="mt-1 text-sm font-medium text-[#181818]">{weekLabel}</p>
        </div>
        <div className="bg-white px-4 py-3">
          <p className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">Capacity</p>
          <p className="mt-1 text-sm font-medium text-[#181818]">
            {overloadedCrews === 0
              ? "All crews inside the day budget"
              : `${overloadedCrews} crew${overloadedCrews === 1 ? "" : "s"} over ${DEFAULT_CREW_DAY_HOURS}h`}
          </p>
        </div>
        <div className="bg-white px-4 py-3">
          <p className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">Conflicts</p>
          <p className="mt-1 text-sm font-medium text-[#181818]">
            {conflicts.length === 0
              ? "No overlapping assignees"
              : `${conflicts.length} overlapping assignment${conflicts.length === 1 ? "" : "s"}`}
          </p>
        </div>
      </div>

      <Tabs value={tab} onValueChange={(value) => setTab(value as ScheduleTab)}>
        <TabsList>
          <TabsTrigger value="dispatch">Dispatch board</TabsTrigger>
          <TabsTrigger value="timesheets">Timesheets</TabsTrigger>
        </TabsList>
      </Tabs>

      {tab === "dispatch" ? (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-1.5">
            {KIND_FILTERS.map((kind) => (
              <Button
                key={kind}
                type="button"
                size="sm"
                variant={kindFilter === kind ? "default" : "outline"}
                onClick={() => setKindFilter(kind)}
              >
                {EVENT_KIND_LABELS[kind]}
              </Button>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">
            New drops use <span className="font-medium text-foreground">{EVENT_KIND_LABELS[kindFilter]}</span>{" "}
            and sync to Google when the crew lead has Calendar linked. Customer reminders default to 24 hours
            before start.
          </p>
          <ScheduleDispatchBoard anchor={anchor} kindFilter={kindFilter} />
        </div>
      ) : (
        <ScheduleTimesheetPanel />
      )}
    </div>
  );
}
