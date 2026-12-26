"use client";

import { Suspense, useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Download, LayoutGrid, List, Plus } from "lucide-react";
import { JOBS_COLUMN_PARAM, JobsBoard } from "@/components/jobs-board";
import { JobsDeskToolbar } from "@/components/jobs-desk-toolbar";
import { JobsList, JobsStageSummary, exportJobsDesk, useJobsListColumns } from "@/components/jobs-list";
import { JobRecordWindow } from "@/components/job-window";
import { RecordErrorBoundary } from "@/components/record-error-boundary";
import { ErrorBanner, LoadingScreen } from "@/components/page-chrome";
import { CreateOpportunityDialog } from "@/components/create-records";
import { Button } from "@/components/ui/button";
import { useCrm } from "@/lib/crm-store";
import { formatCurrency } from "@/lib/format";
import { isOpenWorkColumn, listRowsForStage, type JobsDeskLens } from "@/lib/jobs-desk";
import { useJobsDesk } from "@/components/use-jobs-desk";
import {
  WORK_COLUMN_LABELS,
  canonicalizeWorkColumn,
  isShelvedWorkColumn,
  isWorkColumn,
  type WorkColumn,
} from "@/lib/work-board";
import {
  JOBS_OWNERS_PARAM,
  canFilterJobsByOwner,
  jobsOwnerFilterIds,
  parseJobsOwnerFilter,
  serializeJobsOwnerFilter,
  staffForJobsOwnerFilter,
} from "@/lib/visibility";
import { JOB_MARKETS, TRADE_MENU_ORDER, type JobMarket, type Trade } from "@/lib/types";
import { cn } from "@/lib/utils";

const LENSES: { id: JobsDeskLens; label: string; dot?: string; counted: boolean }[] = [
  { id: "all", label: "All jobs", counted: true },
  { id: "mine", label: "My jobs", counted: false },
  { id: "follow_up", label: "Needs follow-up", dot: "bg-sky-500", counted: true },
  { id: "aging", label: "Aging", dot: "bg-amber-500", counted: true },
  { id: "stale", label: "Stale", dot: "bg-red-500", counted: true },
  { id: "no_estimate", label: "No estimate", dot: "bg-neutral-300", counted: true },
];

export default function JobsPage() {
  return (
    <Suspense fallback={<LoadingScreen />}>
      <JobsBoardPage />
    </Suspense>
  );
}

function JobsBoardPage() {
  const crm = useCrm();
  const router = useRouter();
  const searchParams = useSearchParams();
  const [query, setQuery] = useState("");
  const [create, setCreate] = useState(false);
  const focusColumn = canonicalizeWorkColumn(searchParams.get(JOBS_COLUMN_PARAM) ?? "");
  const [showClosed, setShowClosed] = useState(
    () => Boolean(focusColumn && (focusColumn === "complete" || isShelvedWorkColumn(focusColumn))),
  );
  const columns = useJobsListColumns();
  const jobId = searchParams.get("job");
  const openJob = jobId ? (crm.getJob(jobId) ?? crm.book.jobs.find((job) => job.id === jobId)) : undefined;
  const viewer = crm.effectiveStaff;
  const canFilterOwners = canFilterJobsByOwner(viewer);
  const people = useMemo(
    () => (viewer && canFilterOwners ? staffForJobsOwnerFilter(viewer, crm.book.staff) : []),
    [canFilterOwners, crm.book.staff, viewer],
  );
  const allowedOwnerIds = useMemo(() => jobsOwnerFilterIds(people), [people]);
  const ownerIds = useMemo(() => {
    if (!canFilterOwners) return undefined;
    return parseJobsOwnerFilter(searchParams.get(JOBS_OWNERS_PARAM), allowedOwnerIds);
  }, [allowedOwnerIds, canFilterOwners, searchParams]);

  const view = searchParams.get("view") === "list" ? "list" : "board";
  const lens = parseLens(searchParams.get("lens"));
  const source = searchParams.get("source") ?? "";
  const market = parseMarketParam(searchParams.get("market"));
  const trade = parseTradeParam(searchParams.get("trade"));
  const requestedStage = parseStage(searchParams.get("stage"));
  const stage = requestedStage && (showClosed || isOpenWorkColumn(requestedStage)) ? requestedStage : null;

  const desk = useJobsDesk({
    query,
    ownerIds,
    lens,
    source,
    market,
    trade,
  });

  const replaceParams = useCallback(
    (mutate: (params: URLSearchParams) => void) => {
      const params = new URLSearchParams(searchParams.toString());
      mutate(params);
      const qs = params.toString();
      router.replace(qs ? `/jobs?${qs}` : "/jobs", { scroll: false });
    },
    [router, searchParams],
  );

  const selectJob = useCallback(
    (id: string) => {
      replaceParams((params) => {
        params.set("job", id);
        params.delete("doc");
      });
    },
    [replaceParams],
  );

  const closeJob = useCallback(() => {
    replaceParams((params) => {
      params.delete("job");
      params.delete("tab");
      params.delete("doc");
    });
  }, [replaceParams]);

  const closeDoc = useCallback(() => {
    replaceParams((params) => {
      params.delete("doc");
      if (!params.get("tab")) params.set("tab", "files");
    });
  }, [replaceParams]);

  const setOwnerFilter = useCallback(
    (next: Set<string> | null) => {
      replaceParams((params) => {
        const serialized = serializeJobsOwnerFilter(next, allowedOwnerIds);
        if (serialized === null) params.delete(JOBS_OWNERS_PARAM);
        else params.set(JOBS_OWNERS_PARAM, serialized);
      });
    },
    [allowedOwnerIds, replaceParams],
  );

  useEffect(() => {
    if (!crm.hydrated || !jobId || openJob) return;
    const timer = window.setTimeout(() => {
      const found = crm.getJob(jobId) ?? crm.book.jobs.find((job) => job.id === jobId);
      if (!found) closeJob();
    }, 50);
    return () => window.clearTimeout(timer);
  }, [closeJob, crm, jobId, openJob]);

  const setParam = useCallback(
    (key: string, value: string) => {
      replaceParams((params) => {
        if (!value) params.delete(key);
        else params.set(key, value);
      });
    },
    [replaceParams],
  );

  if (!crm.hydrated) return <LoadingScreen />;

  const listed = listRowsForStage(desk.rows, showClosed, stage);
  const empty = emptyDeskCopy({
    query,
    ownerIds,
    lens,
    source,
    market,
    trade,
  });

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4">
      {crm.hydrateError ? <ErrorBanner message={crm.hydrateError} onRetry={() => void crm.reload()} /> : null}
      <div className="flex shrink-0 flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <h1 className="text-[1.65rem] leading-none font-semibold tracking-tight text-[#181818]">Jobs</h1>
          <p className="mt-1.5 text-sm text-[#706e6b]">
            {desk.openCount} open · {formatCurrency(desk.openValue)} on the board
            {ownerIds ? " for the people you picked" : ""}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1">
            <ViewButton active={view === "board"} onClick={() => setParam("view", "")} label="Board" icon={<LayoutGrid className="size-3.5" />} />
            <ViewButton active={view === "list"} onClick={() => setParam("view", "list")} label="List" icon={<List className="size-3.5" />} />
          </div>
          {view === "list" ? (
            <Button type="button" variant="outline" className="rounded-lg bg-white" onClick={() => exportJobsDesk(listed)}>
              <Download className="size-3.5" />
              Export
            </Button>
          ) : null}
          <Button type="button" className="rounded-lg" onClick={() => setCreate(true)}>
            <Plus className="size-3.5" />
            New lead
          </Button>
        </div>
      </div>

      <div className="flex shrink-0 flex-wrap gap-x-4 border-b">
        {LENSES.map((item) => {
          const active = lens === item.id;
          const count = lensCount(item.id, desk.lensCounts);
          return (
            <button
              key={item.id}
              type="button"
              aria-pressed={active}
              onClick={() => setParam("lens", item.id === "all" ? "" : item.id)}
              className={cn(
                "-mb-px inline-flex items-center gap-1.5 border-b-2 px-0.5 pb-2 text-sm",
                active ? "border-neutral-900 font-semibold text-neutral-950" : "border-transparent text-neutral-500 hover:text-neutral-800",
              )}
            >
              {item.dot ? <span className={cn("size-1.5 rounded-full", item.dot)} aria-hidden /> : null}
              {item.label}
              {count !== undefined ? (
                <span className="rounded-md bg-neutral-100 px-1.5 py-0.5 text-xs font-medium text-neutral-500 tabular-nums">
                  {count}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>

      {view === "list" ? (
        <JobsStageSummary rows={desk.rows} showClosed={showClosed} stage={stage} onStage={(next) => setParam("stage", next ?? "")} />
      ) : null}

      <JobsDeskToolbar
        mode={view}
        query={query}
        onQuery={setQuery}
        canFilterOwners={canFilterOwners}
        people={people}
        ownerIds={ownerIds ?? null}
        onOwners={setOwnerFilter}
        source={source}
        sourceOptions={desk.sourceOptions}
        onSource={(value) => setParam("source", value)}
        market={market}
        trade={trade}
        onMarket={(value) => setParam("market", value)}
        onTrade={(value) => setParam("trade", value)}
        showClosed={showClosed}
        closedCount={desk.closedCount}
        onShowClosed={setShowClosed}
        hiddenColumns={columns.hidden}
        onToggleColumn={columns.toggle}
      />

      <RecordErrorBoundary
        fallbackTitle="The board could not open"
        fallbackDescription="Reload the page. A single bad card should not keep Jobs hidden."
      >
        <div className="flex min-h-0 flex-1 flex-col">
          {view === "list" ? (
            <JobsList
              rows={desk.rows}
              showClosed={showClosed}
              stage={stage}
              hiddenColumns={columns.hidden}
              canAssign={canFilterOwners}
              people={people}
              onSelectJob={selectJob}
              emptyTitle={stage ? `No jobs in ${WORK_COLUMN_LABELS[stage].toLowerCase()}` : empty.title}
              emptyDescription={
                stage
                  ? "Pick another stage, or All open stages, to see the rest of the book."
                  : empty.description
              }
            />
          ) : (
            <JobsBoard
              rows={desk.rows}
              lens={lens}
              showClosed={showClosed}
              focusColumn={focusColumn}
              onSelectJob={selectJob}
              onCreate={() => setCreate(true)}
              onShowClosed={() => setShowClosed(true)}
              emptyTitle={empty.title}
              emptyDescription={empty.description}
            />
          )}
        </div>
      </RecordErrorBoundary>
      {openJob ? (
        <JobRecordWindow
          key={openJob.id}
          job={openJob}
          onClose={searchParams.get("doc") ? closeDoc : closeJob}
        />
      ) : null}
      <CreateOpportunityDialog open={create} onOpenChange={setCreate} />
    </div>
  );
}

function ViewButton({
  active,
  onClick,
  label,
  icon,
}: {
  active: boolean;
  onClick: () => void;
  label: string;
  icon: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-sm font-medium",
        active
          ? "border-black/10 bg-white text-neutral-950 shadow-sm"
          : "border-transparent bg-neutral-100 text-neutral-600 hover:text-neutral-900",
      )}
    >
      {icon}
      {label}
    </button>
  );
}

function emptyDeskCopy(input: {
  query: string;
  ownerIds: Set<string> | null | undefined;
  lens: JobsDeskLens;
  source: string;
  market: string;
  trade: string;
}) {
  const noneSelected = input.ownerIds !== undefined && input.ownerIds !== null && input.ownerIds.size === 0;
  const searching = Boolean(input.query.trim());
  const peopleFilter = input.ownerIds !== undefined && input.ownerIds !== null;
  const narrowed = Boolean(input.source || input.market || input.trade || input.lens !== "all");
  if (noneSelected) {
    return {
      title: "No people selected",
      description: "Check the people whose pipelines you want on this board, or choose Select all.",
    };
  }
  if (searching) {
    return {
      title: "No jobs match that search",
      description: "Try a job code, homeowner, phone, or address. People still checked in the filter stay in play.",
    };
  }
  if (narrowed) {
    return {
      title: "No jobs in this view",
      description: "That filter does not match anything on the board. Choose All jobs to see every card again.",
    };
  }
  if (peopleFilter) {
    return {
      title: "No jobs for those people",
      description: "Those seats have nothing on this board. Check someone else, or Select all.",
    };
  }
  return {
    title: "No jobs yet",
    description: "Open a new lead. The card stays on this board from the first call through punch.",
  };
}

function lensCount(
  id: JobsDeskLens,
  counts: { all: number; follow_up: number; aging: number; stale: number; no_estimate: number },
) {
  if (id === "mine") return undefined;
  return counts[id];
}

function parseLens(value: string | null): JobsDeskLens {
  if (value === "mine" || value === "follow_up" || value === "aging" || value === "stale" || value === "no_estimate") {
    return value;
  }
  return "all";
}

function parseMarketParam(value: string | null): "" | JobMarket {
  if (value && (JOB_MARKETS as readonly string[]).includes(value)) return value as JobMarket;
  return "";
}

function parseTradeParam(value: string | null): Trade | "" {
  if (value && (TRADE_MENU_ORDER as readonly string[]).includes(value)) return value as Trade;
  return "";
}

function parseStage(value: string | null): WorkColumn | null {
  if (value && isWorkColumn(value)) return value;
  return null;
}
