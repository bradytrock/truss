"use client";

import Link from "next/link";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  closestCorners,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { GripVertical, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { KanbanScroller } from "@/components/board-scroll-slider";
import { EmptyState, RecordCode } from "@/components/page-chrome";
import { DeleteJobDialog } from "@/components/delete-job-dialog";
import { useCrm } from "@/lib/crm-store";
import { boardEstimateTags } from "@/lib/estimate-totals";
import { formatCurrency, initials } from "@/lib/format";
import { leadSourceLabel } from "@/lib/leads";
import { phoneQueryMatches } from "@/lib/phone";
import { parseMarket, workMarket } from "@/lib/market";
import { unweightedContractValue } from "@/lib/pipeline-path";
import { estimatesForJob } from "@/lib/won";
import {
  WORK_COLUMNS,
  WORK_COLUMN_LABELS,
  BOARD_COLUMN_PREVIEW,
  boardCardAddress,
  boardCardCue,
  boardCardDetails,
  boardCardName,
  boardLensMatches,
  isShelvedWorkColumn,
  isWorkColumn,
  workColumnFor,
  type BoardCueTone,
  type BoardLens,
  type WorkColumn,
} from "@/lib/work-board";
import { canDeleteJobs, jobMatchesOwnerFilter } from "@/lib/visibility";
import { dedupeJobsByOpportunity, isDeletedJob, jobRecordHref } from "@/lib/job-record";
import { confirmWorkColumnMove } from "@/lib/photo-checklist-client";
import { livePhotos } from "@/lib/photo-trash";
import type { Estimate, EstimateLine, Job, Opportunity } from "@/lib/types";
import { cn } from "@/lib/utils";

function jobBoardFacts(
  crm: {
    getOpportunity: (id: string) => Opportunity | undefined;
    estimates?: Estimate[];
    estimateLines?: EstimateLine[];
  },
  job: Job,
) {
  const opportunity = job.opportunityId ? crm.getOpportunity(job.opportunityId) : undefined;
  const column = workColumnFor(job, opportunity);
  const estimate = boardEstimateTags(estimatesForJob(job, crm.estimates ?? []))[0] ?? null;
  const cue = boardCardCue({
    column,
    openedAt: opportunity?.createdAt || job.startDate,
    startedAt: job.startDate || opportunity?.createdAt,
    estimate,
  });
  return { opportunity, column, cue, value: contractOnBoard(crm, job) };
}

function contractOnBoard(
  crm: {
    getOpportunity: (id: string) => Opportunity | undefined;
    estimates?: Estimate[];
    estimateLines?: EstimateLine[];
  },
  job: Job,
) {
  const opportunity = job.opportunityId ? crm.getOpportunity(job.opportunityId) : undefined;
  return unweightedContractValue({
    job,
    opportunity,
    estimates: crm.estimates ?? [],
    lines: crm.estimateLines ?? [],
  });
}

const cueTone: Record<BoardCueTone, string> = {
  fresh: "bg-emerald-50 text-emerald-800",
  attention: "bg-sky-50 text-sky-800",
  steady: "bg-emerald-50 text-emerald-800",
  aging: "bg-amber-50 text-amber-900",
  stale: "bg-orange-50 text-orange-800",
  done: "bg-emerald-50 text-emerald-800",
  muted: "bg-neutral-100 text-neutral-500",
};

const COLUMN_ACCENT: Record<WorkColumn, { dot: string; bar: string }> = {
  lead: { dot: "bg-[#5c6b7a]", bar: "bg-[#2c2c2c]" },
  inspection: { dot: "bg-[#0891b2]", bar: "bg-[#0891b2]" },
  proposal_sent: { dot: "bg-[#7c5cbf]", bar: "bg-[#7c5cbf]" },
  in_progress: { dot: "bg-[#e07a2f]", bar: "bg-[#e07a2f]" },
  supplementing: { dot: "bg-[#3b82c4]", bar: "bg-[#3b82c4]" },
  punch: { dot: "bg-[#c43b6e]", bar: "bg-[#c43b6e]" },
  complete: { dot: "bg-[#2f9e6b]", bar: "bg-[#2f9e6b]" },
  on_hold: { dot: "bg-[#b0892e]", bar: "bg-[#b0892e]" },
  unqualified: { dot: "bg-neutral-400", bar: "bg-neutral-400" },
  lost: { dot: "bg-[#c43b6e]", bar: "bg-[#c43b6e]" },
  deleted: { dot: "bg-neutral-400", bar: "bg-neutral-400" },
};

const BOARD_LENSES: { id: BoardLens; label: string; dot: string }[] = [
  { id: "all", label: "All jobs", dot: "bg-neutral-900" },
  { id: "follow_up", label: "Needs follow-up", dot: "bg-sky-500" },
  { id: "aging", label: "Aging", dot: "bg-amber-500" },
  { id: "stale", label: "Stale", dot: "bg-red-500" },
  { id: "no_estimate", label: "No estimate", dot: "bg-neutral-400" },
];

const OWNER_DOTS = ["#7c5cbf", "#e07a2f", "#2f9e6b", "#3b82c4", "#c43b6e", "#b0892e"];

function ownerDot(key: string) {
  let hash = 0;
  for (const char of key) hash = (hash * 33 + char.charCodeAt(0)) >>> 0;
  return OWNER_DOTS[hash % OWNER_DOTS.length] ?? OWNER_DOTS[0];
}

export const JOBS_COLUMN_PARAM = "column";

export function jobsBoardColumnHref(column: WorkColumn) {
  return `/jobs?${JOBS_COLUMN_PARAM}=${column}`;
}

export function JobsBoard({
  query,
  ownerIds,
  showClosed = false,
  focusColumn = null,
  onSelectJob,
}: {
  query: string;
  ownerIds?: Set<string> | null;
  showClosed?: boolean;
  /** Column to scroll into view once, e.g. when a report row deep-links here. */
  focusColumn?: WorkColumn | null;
  onSelectJob: (jobId: string) => void;
}) {
  const crm = useCrm();
  const [activeId, setActiveId] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<Job | null>(null);
  const [openColumns, setOpenColumns] = useState<Set<WorkColumn>>(() => new Set());
  const [lens, setLens] = useState<BoardLens>("all");
  const canTrash = canDeleteJobs(crm.viewer) && !crm.impersonatedStaff;
  const columns = canTrash ? WORK_COLUMNS : WORK_COLUMNS.filter((column) => column !== "deleted");

  useEffect(() => {
    if (!focusColumn) return;
    const node = document.getElementById(`jobs-column-${focusColumn}`);
    node?.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
  }, [focusColumn, crm.hydrated]);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
  );

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return dedupeJobsByOpportunity(crm.jobs ?? []).filter((job) => {
      if (!canTrash && isDeletedJob(job)) return false;
      const opportunity = job.opportunityId ? crm.getOpportunity(job.opportunityId) : undefined;
      if (!jobMatchesOwnerFilter(job, opportunity, ownerIds, crm.book.staff)) return false;
      if (!needle) return true;
      const customer = crm.customerName(job);
      const linkedPhones = [job.primaryContactId, ...job.relatedContactIds]
        .map((id) => (id ? crm.book.contacts.find((contact) => contact.id === id)?.phone : undefined));
      if (opportunity?.primaryContactId) {
        linkedPhones.push(
          crm.book.contacts.find((contact) => contact.id === opportunity.primaryContactId)?.phone,
        );
      }
      if (linkedPhones.some((phone) => phoneQueryMatches(phone, query))) return true;
      return (
        (job.code ?? "").toLowerCase().includes(needle) ||
        (job.name ?? "").toLowerCase().includes(needle) ||
        (job.location ?? "").toLowerCase().includes(needle) ||
        customer.toLowerCase().includes(needle) ||
        (job.projectManager ?? "").toLowerCase().includes(needle) ||
        (opportunity?.code.toLowerCase().includes(needle) ?? false)
      );
    });
  }, [canTrash, crm, ownerIds, query]);

  const active = crm.jobs.find((job) => job.id === activeId) ?? null;

  function columnOf(job: Job): WorkColumn {
    const opportunity = job.opportunityId ? crm.getOpportunity(job.opportunityId) : undefined;
    return workColumnFor(job, opportunity);
  }

  function onDragStart(event: DragStartEvent) {
    setActiveId(String(event.active.id));
  }

  function onDragEnd(event: DragEndEvent) {
    setActiveId(null);
    const { active, over } = event;
    if (!over) return;
    const job = crm.jobs.find((item) => item.id === String(active.id));
    if (!job) return;

    const overId = String(over.id);
    const overColumn = isWorkColumn(overId)
      ? overId
      : (() => {
          const other = crm.jobs.find((item) => item.id === overId);
          return other ? columnOf(other) : null;
        })();

    if (!overColumn || overColumn === columnOf(job)) return;
    if (overColumn === "deleted") {
      if (!canTrash) return;
      setPendingDelete(job);
      return;
    }
    void (async () => {
      const proceed = await confirmWorkColumnMove({
        jobId: job.id,
        column: overColumn,
        companyId: crm.user.companyId,
        trades: job.trades,
        livePhotoIds: new Set(livePhotos(crm.photos, job.id).map((photo) => photo.id)),
      });
      if (!proceed) return;
      await crm.moveWork(job.id, overColumn);
      const label = WORK_COLUMN_LABELS[overColumn];
      toast.success(
        isDeletedJob(job)
          ? `${job.code || job.name} restored to ${label}.`
          : overColumn === "unqualified"
            ? `${job.code || job.name} marked unqualified.`
            : `${job.code || job.name} → ${label}.`,
      );
    })();
  }

  if (filtered.length === 0) {
    const searching = Boolean(query.trim());
    const noneSelected = ownerIds !== undefined && ownerIds !== null && ownerIds.size === 0;
    const peopleFilter = ownerIds !== undefined && ownerIds !== null;
    return (
      <EmptyState
        title={
          noneSelected
            ? "No people selected"
            : searching
              ? "No jobs match that search"
              : peopleFilter
                ? "No jobs for those people"
                : "No jobs yet"
        }
        description={
          noneSelected
            ? "Check the people whose pipelines you want on this board, or choose Select all."
            : searching
              ? "Try a job code, homeowner, phone, or city. People still checked in the filter stay in play."
              : peopleFilter
                ? "Those seats have nothing on this board. Check someone else, or Select all."
                : "Open a new lead. The card stays on this board from the first call through punch."
        }
      />
    );
  }

  const searching = Boolean(query.trim());
  const visibleColumns = columns.filter((column) => {
    if (!isShelvedWorkColumn(column)) return true;
    if (showClosed) return true;
    if (searching) return filtered.some((job) => columnOf(job) === column);
    return false;
  });
  const onBoard = filtered.filter((job) => visibleColumns.includes(columnOf(job)));
  const lensCounts: Record<BoardLens, number> = {
    all: onBoard.length,
    follow_up: 0,
    aging: 0,
    stale: 0,
    no_estimate: 0,
  };
  for (const job of onBoard) {
    const facts = jobBoardFacts(crm, job);
    if (facts.cue.tone === "attention") lensCounts.follow_up += 1;
    if (facts.cue.tone === "aging") lensCounts.aging += 1;
    if (facts.cue.tone === "stale") lensCounts.stale += 1;
    if (facts.value <= 0) lensCounts.no_estimate += 1;
  }
  const columnCards = visibleColumns
    .map((column) => {
      const cards = filtered.filter((job) => {
        if (columnOf(job) !== column) return false;
        if (lens === "all") return true;
        const facts = jobBoardFacts(crm, job);
        return boardLensMatches(lens, facts.cue, facts.value);
      });
      const total = cards.reduce((sum, job) => sum + contractOnBoard(crm, job), 0);
      return { column, cards, total };
    })
    .filter((entry) => lens === "all" || entry.cards.length > 0);

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        {BOARD_LENSES.map((item) => {
          const active = lens === item.id;
          return (
            <button
              key={item.id}
              type="button"
              aria-pressed={active}
              onClick={() => setLens(item.id)}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium",
                active
                  ? "border-neutral-900 bg-neutral-900 text-white"
                  : "border-black/10 bg-white text-neutral-700 hover:bg-neutral-50",
              )}
            >
              <span className={cn("size-1.5 rounded-full", active ? "bg-white" : item.dot)} />
              {item.label}
              <span
                className={cn(
                  "inline-flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-medium tabular-nums",
                  active ? "bg-white/20 text-white" : "bg-neutral-100 text-neutral-500",
                )}
              >
                {lensCounts[item.id]}
              </span>
            </button>
          );
        })}
      </div>
      <DndContext
        sensors={sensors}
        collisionDetection={closestCorners}
        onDragStart={onDragStart}
        onDragEnd={onDragEnd}
        onDragCancel={() => setActiveId(null)}
      >
        {columnCards.length === 0 ? (
          <EmptyState
            title="No jobs in this view"
            description="That filter does not match anything on the board. Choose All jobs to see every card again."
          />
        ) : (
          <div className="flex min-h-0 flex-1 flex-col">
          <KanbanScroller fill>
            <div className="flex items-start gap-3 pb-6">
              {columnCards.map(({ column, cards, total }) => {
                const opened = searching || openColumns.has(column);
                const visibleCards = opened ? cards : cards.slice(0, BOARD_COLUMN_PREVIEW);
                const hiddenCount = searching ? 0 : cards.length - visibleCards.length;
                return (
                  <JobColumn
                    key={column}
                    column={column}
                    count={cards.length}
                    total={total}
                    hiddenCount={hiddenCount}
                    expanded={!searching && openColumns.has(column)}
                    onToggle={() => {
                      setOpenColumns((current) => {
                        const next = new Set(current);
                        if (next.has(column)) next.delete(column);
                        else next.add(column);
                        return next;
                      });
                    }}
                  >
                    {visibleCards.map((job) => (
                      <JobCard
                        key={job.id}
                        job={job}
                        column={column}
                        customerName={crm.customerName(job)}
                        onSelectJob={onSelectJob}
                      />
                    ))}
                  </JobColumn>
                );
              })}
            </div>
          </KanbanScroller>
        </div>
        )}
      <DragOverlay>
        {active ? (
          <JobCard
            job={active}
            column={columnOf(active)}
            customerName={crm.customerName(active)}
            overlay
            onSelectJob={onSelectJob}
          />
        ) : null}
      </DragOverlay>
      <DeleteJobDialog
        job={pendingDelete}
        open={Boolean(pendingDelete)}
        onOpenChange={(open) => {
          if (!open) setPendingDelete(null);
        }}
      />
    </DndContext>
    </div>
  );
}

function JobColumn({
  column,
  count,
  total,
  hiddenCount,
  expanded,
  onToggle,
  children,
}: {
  column: WorkColumn;
  count: number;
  total: number;
  hiddenCount: number;
  expanded: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: column });
  const canToggle = hiddenCount > 0 || expanded;
  const headerRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const node = headerRef.current;
    const card = node?.parentElement?.querySelector("article");
    if (!node || !card) return;
    // Some browsers stick this header inside the horizontal scroller. A 3.5rem
    // offset then paints the stage name over the first card, so drop it.
    const overlaps = node.getBoundingClientRect().bottom > card.getBoundingClientRect().top + 1;
    node.style.top = overlaps ? "0px" : "";
  }, [count]);

  return (
    <div
      ref={setNodeRef}
      id={`jobs-column-${column}`}
      className={cn(
        "flex w-[16.5rem] shrink-0 flex-col rounded-xl border border-black/8 bg-[#f6f6f6] p-2",
        isOver && "border-primary/40 bg-primary/5",
      )}
    >
      <div ref={headerRef} className="sticky top-0 z-10 shrink-0 bg-[#f6f6f6] px-0.5 pb-2">
        <div className="flex items-center justify-between gap-2">
          <h2 className="flex min-w-0 items-center gap-1.5 pt-0.5 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
            <span className={cn("size-1.5 shrink-0 rounded-full", COLUMN_ACCENT[column].dot)} aria-hidden />
            <span className="truncate">{WORK_COLUMN_LABELS[column]}</span>
          </h2>
          <span className="inline-flex h-6 min-w-6 shrink-0 items-center justify-center rounded-full bg-black/6 px-2 text-xs font-medium tabular-nums text-muted-foreground">
            {count}
          </span>
        </div>
        <p className="mt-1 font-heading text-[1.65rem] leading-none font-medium tabular-nums tracking-tight">
          {formatCurrency(total)}
        </p>
        <div className="mt-2 h-[3px] overflow-hidden rounded-full bg-black/[0.06]" aria-hidden>
          <div className={cn("h-full w-8 rounded-full", COLUMN_ACCENT[column].bar)} />
        </div>
      </div>
      <div className="flex flex-col gap-2">
        {count === 0 && isOver ? (
          <p className="py-6 text-center text-[11px] text-muted-foreground">Drop here</p>
        ) : null}
        {children}
      </div>
      {canToggle ? (
        <button
          type="button"
          className="mt-2 w-full rounded-lg border border-black/10 bg-card py-2 text-xs font-medium text-muted-foreground hover:bg-white"
          aria-expanded={expanded}
          onClick={onToggle}
        >
          {expanded ? "Show less" : `Show ${hiddenCount} more`}
        </button>
      ) : null}
    </div>
  );
}

function JobOpenLink({
  jobId,
  overlay,
  onSelectJob,
  className,
  children,
  "aria-label": ariaLabel,
}: {
  jobId: string;
  overlay?: boolean;
  onSelectJob: (jobId: string) => void;
  className?: string;
  children: ReactNode;
  "aria-label"?: string;
}) {
  if (overlay) {
    return <div className={className}>{children}</div>;
  }
  return (
    <Link
      href={jobRecordHref(jobId)}
      scroll={false}
      className={className}
      aria-label={ariaLabel}
      onClick={(event) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) {
          return;
        }
        event.preventDefault();
        onSelectJob(jobId);
      }}
    >
      {children}
    </Link>
  );
}

function JobCard({
  job,
  column,
  customerName,
  overlay,
  onSelectJob,
}: {
  job: Job;
  column: WorkColumn;
  customerName: string;
  overlay?: boolean;
  onSelectJob: (jobId: string) => void;
}) {
  const crm = useCrm();
  const canTrash = canDeleteJobs(crm.viewer) && !crm.impersonatedStaff;
  const deleted = isDeletedJob(job);
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: job.id,
    disabled: overlay,
  });
  const opportunity = job.opportunityId ? crm.getOpportunity(job.opportunityId) : undefined;
  const market = parseMarket(workMarket(job, opportunity));
  const details = boardCardDetails({
    title: job.name,
    customerName,
    location: job.location,
    street: job.street,
    city: job.city,
    state: job.state,
    postalCode: job.postalCode,
  });
  const name = boardCardName(customerName, details.title || job.name);
  const address = boardCardAddress({
    street: job.street || details.streetLine,
    city: job.city || details.locality.split(",")[0]?.trim(),
    state: job.state,
    location: details.location || job.location,
  });
  const estimate = boardEstimateTags(estimatesForJob(job, crm.estimates ?? []))[0] ?? null;
  const cue = boardCardCue({
    column,
    openedAt: opportunity?.createdAt || job.startDate,
    startedAt: job.startDate || opportunity?.createdAt,
    estimate,
  });
  const value = contractOnBoard(crm, job);
  const owner =
    crm.book.staff.find((member) => member.id && member.id === job.ownerStaffId) ??
    crm.book.staff.find((member) => {
      const staffName = member.name.trim();
      return Boolean(staffName) && (staffName === job.projectManager || staffName === job.salesRep);
    });
  const mark = (owner?.initials || initials(owner?.name || job.projectManager || job.salesRep)).slice(0, 2);
  const sourceKey = job.leadSource || opportunity?.leadSource || "";
  const source = [
    leadSourceLabel(sourceKey),
    sourceKey === "referral" || sourceKey === "realtor" ? opportunity?.referralName?.trim() : "",
  ]
    .filter(Boolean)
    .join(" · ");
  const showAddress = Boolean(address && address !== name);

  return (
    <article
      ref={setNodeRef}
      className={cn(
        "group relative rounded-xl border border-black/8 bg-card shadow-[0_1px_2px_rgba(0,0,0,0.04)]",
        isDragging && !overlay && "opacity-40",
        overlay && "w-[16.5rem] shadow-md",
        deleted && "opacity-80",
      )}
    >
      {overlay ? null : (
        <button
          type="button"
          className="absolute top-2 left-1 z-10 cursor-grab touch-none rounded-md bg-card/95 p-0.5 text-muted-foreground opacity-0 shadow-sm group-hover:opacity-100 focus-visible:opacity-100"
          aria-label="Drag job"
          {...listeners}
          {...attributes}
        >
          <GripVertical className="size-3.5" />
        </button>
      )}
      <JobOpenLink
        jobId={job.id}
        overlay={overlay}
        onSelectJob={onSelectJob}
        className="block px-3 py-2.5 text-left"
        aria-label={`Open ${name}`}
      >
        <div className="flex items-start justify-between gap-3">
          <p className="min-w-0 truncate text-sm font-semibold leading-tight text-[#181818]">{name}</p>
          {value > 0 ? (
            <p className="shrink-0 text-sm font-semibold leading-tight tabular-nums tracking-tight">
              {formatCurrency(value)}
            </p>
          ) : (
            <span className="shrink-0 rounded-md bg-neutral-100 px-1.5 py-0.5 text-[10px] font-medium leading-tight text-neutral-500">
              No estimate
            </span>
          )}
        </div>
        {showAddress || job.code ? (
          <div className="mt-0.5 flex items-baseline justify-between gap-2">
            <p className="min-w-0 truncate text-xs leading-tight text-muted-foreground" title={showAddress ? address : undefined}>
              {showAddress ? address : ""}
            </p>
            <RecordCode code={job.code} className="max-w-[46%] shrink-0 truncate" />
          </div>
        ) : null}
        <div className="mt-2 flex items-center gap-1">
          {mark ? (
            <span className="inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-neutral-900 text-[8px] font-semibold tracking-wide text-white">
              {mark}
            </span>
          ) : null}
          {mark ? (
            <span
              className="size-1.5 shrink-0 rounded-full"
              style={{ backgroundColor: ownerDot(owner?.id || mark) }}
            />
          ) : null}
          {source ? (
            <span className="min-w-0 truncate text-[11px] text-muted-foreground" title={source}>
              {source}
            </span>
          ) : null}
          {market === "commercial" ? (
            <span className="shrink-0 rounded-md bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
              Commercial
            </span>
          ) : null}
          <span
            className={cn(
              "ml-auto inline-flex shrink-0 items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] leading-tight font-medium whitespace-nowrap",
              cueTone[cue.tone],
            )}
          >
            <span className="size-1.5 shrink-0 rounded-full bg-current" />
            {cue.label}
          </span>
        </div>
      </JobOpenLink>
      {canTrash && deleted && !overlay ? (
        <div
          className="px-3 pb-2.5"
          onPointerDown={(event) => event.stopPropagation()}
          onClick={(event) => event.stopPropagation()}
        >
          <Button
            type="button"
            variant="outline"
            size="xs"
            className="w-full"
            onClick={() => {
              void crm.restoreJob(job.id).then((ok) => {
                if (ok) toast.success(`${job.code || job.name} is back on the board.`);
              });
            }}
          >
            <RotateCcw className="size-3" />
            Restore
          </Button>
          {job.deletedReason ? (
            <p className="mt-1 line-clamp-2 text-[11px] text-muted-foreground">{job.deletedReason}</p>
          ) : null}
        </div>
      ) : deleted && job.deletedReason ? (
        <p className="px-3 pb-2.5 line-clamp-2 text-[11px] text-muted-foreground">{job.deletedReason}</p>
      ) : null}
    </article>
  );
}
