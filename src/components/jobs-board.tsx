"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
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
import { GripVertical, Plus, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { KanbanScroller } from "@/components/board-scroll-slider";
import { EmptyState, RecordCode } from "@/components/page-chrome";
import { DeleteJobDialog } from "@/components/delete-job-dialog";
import { COLUMN_ACCENT, JobHealthPill, JobOpenLink, RepMark } from "@/components/jobs-desk-ui";
import { useCrmOptional } from "@/lib/crm-store";
import { formatCurrency, formatCurrencyFull } from "@/lib/format";
import {
  OPEN_BOARD_COLUMNS,
  compareJobsByActivity,
  isOpenWorkColumn,
  openShare,
  type JobsDeskLens,
  type JobsDeskRow,
} from "@/lib/jobs-desk";
import { WORK_COLUMN_LABELS, BOARD_COLUMN_PREVIEW, isWorkColumn, type WorkColumn } from "@/lib/work-board";
import { canDeleteJobs } from "@/lib/visibility";
import { isDeletedJob } from "@/lib/job-record";
import { confirmWorkColumnMove } from "@/lib/photo-checklist-client";
import { livePhotos } from "@/lib/photo-trash";
import type { Job } from "@/lib/types";
import { cn } from "@/lib/utils";

export const JOBS_COLUMN_PARAM = "column";

export function jobsBoardColumnHref(column: WorkColumn) {
  return `/jobs?${JOBS_COLUMN_PARAM}=${column}`;
}

export function JobsBoard({
  rows,
  lens,
  showClosed = false,
  focusColumn = null,
  onSelectJob,
  onCreate,
  onShowClosed,
  emptyTitle = "No jobs in this view",
  emptyDescription = "Try another filter, or clear the search. Cards come back as soon as something matches.",
}: {
  rows: JobsDeskRow[];
  lens: JobsDeskLens;
  showClosed?: boolean;
  /** Column to scroll into view once, e.g. when a report row deep-links here. */
  focusColumn?: WorkColumn | null;
  onSelectJob: (jobId: string) => void;
  onCreate: () => void;
  onShowClosed: () => void;
  emptyTitle?: string;
  emptyDescription?: string;
}) {
  const crm = useCrmOptional();
  const [activeId, setActiveId] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<Job | null>(null);
  const [openColumns, setOpenColumns] = useState<Set<WorkColumn>>(() => new Set());
  const canTrash = Boolean(crm && canDeleteJobs(crm.viewer) && !crm.impersonatedStaff);

  useEffect(() => {
    if (!crm || !focusColumn) return;
    const node = document.getElementById(`jobs-column-${focusColumn}`);
    node?.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
  }, [crm, focusColumn]);

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 8 } }));

  const byId = new Map(rows.map((row) => [row.job.id, row]));
  const active = byId.get(activeId ?? "") ?? null;

  function columnOf(jobId: string): WorkColumn | null {
    return byId.get(jobId)?.column ?? null;
  }

  function onDragStart(event: DragStartEvent) {
    setActiveId(String(event.active.id));
  }

  function onDragEnd(event: DragEndEvent) {
    setActiveId(null);
    const { active: dragged, over } = event;
    if (!over) return;
    const row = byId.get(String(dragged.id));
    if (!row) return;
    const job = row.job;

    const overId = String(over.id);
    const overColumn = isWorkColumn(overId) ? overId : (columnOf(overId) ?? null);
    if (!overColumn || overColumn === row.column) return;
    if (!crm) return;
    const book = crm;
    if (overColumn === "deleted") {
      if (!canTrash) return;
      setPendingDelete(job);
      return;
    }
    void (async () => {
      const proceed = await confirmWorkColumnMove({
        jobId: job.id,
        column: overColumn,
        companyId: book.user.companyId,
        trades: job.trades,
        livePhotoIds: new Set(livePhotos(book.photos, job.id).map((photo) => photo.id)),
      });
      if (!proceed) return;
      await book.moveWork(job.id, overColumn);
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

  if (rows.length === 0) {
    return (
      <EmptyState title={emptyTitle} description={emptyDescription} />
    );
  }

  const openTotal = rows.reduce((sum, row) => sum + (isOpenWorkColumn(row.column) ? row.value : 0), 0);
  const hold = rows.filter((row) => row.column === "on_hold").sort(compareJobsByActivity("desc"));
  const complete = rows.filter((row) => row.column === "complete").sort(compareJobsByActivity("desc"));
  const shelved: WorkColumn[] = canTrash
    ? ["unqualified", "lost", "deleted"]
    : ["unqualified", "lost"];

  const columns: { column: WorkColumn; cards: JobsDeskRow[] }[] = [];
  for (const column of OPEN_BOARD_COLUMNS) {
    const cards = rows.filter((row) => row.column === column).sort(compareJobsByActivity("desc"));
    if (lens !== "all" && cards.length === 0) continue;
    columns.push({ column, cards });
  }
  if (hold.length > 0) columns.push({ column: "on_hold", cards: hold });
  if (showClosed) {
    columns.push({
      column: "complete",
      cards: complete,
    });
    for (const column of shelved) {
      columns.push({
        column,
        cards: rows.filter((row) => row.column === column).sort(compareJobsByActivity("desc")),
      });
    }
  }

  return (
    <DndContext
      id="jobs-board"
      sensors={sensors}
      collisionDetection={closestCorners}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      onDragCancel={() => setActiveId(null)}
    >
      <div className="flex min-h-0 flex-1 flex-col">
        <KanbanScroller fill>
          <div className="flex items-stretch gap-3 pb-8">
            {columns.map(({ column, cards }) => {
              const opened = openColumns.has(column);
              const visibleCards = opened ? cards : cards.slice(0, BOARD_COLUMN_PREVIEW);
              const hiddenCount = cards.length - visibleCards.length;
              return (
                <JobColumn
                  key={column}
                  column={column}
                  count={cards.length}
                  total={cards.reduce((sum, row) => sum + row.value, 0)}
                  openTotal={openTotal}
                  hiddenCount={hiddenCount}
                  expanded={opened}
                  onToggle={() => {
                    setOpenColumns((current) => {
                      const next = new Set(current);
                      if (next.has(column)) next.delete(column);
                      else next.add(column);
                      return next;
                    });
                  }}
                  onCreate={onCreate}
                >
                  {visibleCards.map((row) => (
                    <JobCard key={row.job.id} row={row} onSelectJob={onSelectJob} />
                  ))}
                </JobColumn>
              );
            })}
            {showClosed ? null : (
              <CompleteRail
                count={complete.length}
                total={complete.reduce((sum, row) => sum + row.value, 0)}
                onOpen={onShowClosed}
              />
            )}
          </div>
        </KanbanScroller>
      </div>
      <DragOverlay>
        {active ? <JobCard row={active} overlay onSelectJob={onSelectJob} /> : null}
      </DragOverlay>
      <DeleteJobDialog
        job={pendingDelete}
        open={Boolean(pendingDelete)}
        onOpenChange={(open) => {
          if (!open) setPendingDelete(null);
        }}
      />
    </DndContext>
  );
}

function CompleteRail({ count, total, onOpen }: { count: number; total: number; onOpen: () => void }) {
  const { setNodeRef, isOver } = useDroppable({ id: "complete" });
  return (
    <button
      ref={setNodeRef}
      id="jobs-column-complete"
      type="button"
      onClick={onOpen}
      className={cn(
        "flex w-11 shrink-0 flex-col items-center gap-3 rounded-xl border border-black/6 bg-neutral-100 px-1 py-4 text-left",
        isOver && "border-primary/40 bg-primary/5",
      )}
      aria-label={`Show ${count} complete jobs, ${formatCurrency(total)}`}
    >
      <span className={cn("size-2 shrink-0 rounded-full", COLUMN_ACCENT.complete.dot)} aria-hidden />
      <span className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase [writing-mode:vertical-rl]">
        Complete · {count} · {formatCurrency(total)}
      </span>
    </button>
  );
}

function JobColumn({
  column,
  count,
  total,
  openTotal,
  hiddenCount,
  expanded,
  onToggle,
  onCreate,
  children,
}: {
  column: WorkColumn;
  count: number;
  total: number;
  openTotal: number;
  hiddenCount: number;
  expanded: boolean;
  onToggle: () => void;
  onCreate: () => void;
  children: ReactNode;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: column });
  const canToggle = hiddenCount > 0 || expanded;
  const share = openShare(isOpenWorkColumn(column) ? total : 0, openTotal);
  const headerRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const node = headerRef.current;
    const card = node?.parentElement?.querySelector("article");
    if (!node || !card) return;
    // Some browsers stick this header inside the horizontal scroller. A offset
    // then paints the stage name over the first card, so drop it.
    const overlaps = node.getBoundingClientRect().bottom > card.getBoundingClientRect().top + 1;
    node.style.top = overlaps ? "0px" : "";
  }, [count]);

  return (
    <div
      ref={setNodeRef}
      id={`jobs-column-${column}`}
      className={cn(
        "flex w-[17.25rem] shrink-0 flex-col rounded-xl border border-black/8 bg-white p-2 shadow-[0_1px_2px_rgba(0,0,0,0.03)]",
        isOver && "border-primary/40 bg-primary/5",
      )}
    >
      <div ref={headerRef} className="sticky top-0 z-10 shrink-0 bg-white px-1.5 pt-1 pb-2">
        <div className="flex items-center gap-1.5">
          <h2 className="flex min-w-0 flex-1 items-center gap-1.5 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
            <span className={cn("size-1.5 shrink-0 rounded-full", COLUMN_ACCENT[column].dot)} aria-hidden />
            <span className="truncate">{WORK_COLUMN_LABELS[column]}</span>
            <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-md bg-neutral-100 px-1.5 text-[11px] font-medium text-neutral-500 tabular-nums">
              {count}
            </span>
          </h2>
          <button
            type="button"
            className="inline-flex size-6 items-center justify-center rounded-md text-muted-foreground hover:bg-neutral-100"
            aria-label="New lead"
            onClick={onCreate}
          >
            <Plus className="size-3.5" />
          </button>
        </div>
        <p className="mt-2 font-heading text-[1.7rem] leading-none font-medium tabular-nums tracking-tight">
          {formatCurrency(total)}
        </p>
        {isOpenWorkColumn(column) ? (
          <div className="mt-2.5 flex items-center gap-2">
            <div className="h-[3px] min-w-0 flex-1 overflow-hidden rounded-full bg-black/[0.06]" aria-hidden>
              <div
                className={cn("h-full rounded-full", COLUMN_ACCENT[column].bar)}
                style={{ width: `${share.percent}%` }}
              />
            </div>
            <span className="shrink-0 text-[10px] text-muted-foreground tabular-nums">{share.label}</span>
          </div>
        ) : null}
      </div>
      <div className="flex flex-col gap-2">
        {count === 0 && isOver ? (
          <p className="py-6 text-center text-xs text-muted-foreground">Drop here</p>
        ) : null}
        {children}
      </div>
      {canToggle ? (
        <button
          type="button"
          className="mt-2 w-full rounded-lg bg-neutral-100 py-2 text-xs font-medium text-neutral-500 hover:bg-neutral-200/80"
          aria-expanded={expanded}
          onClick={onToggle}
        >
          {expanded ? "Show less" : `Show ${hiddenCount} more`}
        </button>
      ) : null}
    </div>
  );
}

function JobCard({
  row,
  overlay,
  onSelectJob,
}: {
  row: JobsDeskRow;
  overlay?: boolean;
  onSelectJob: (jobId: string) => void;
}) {
  const crm = useCrmOptional();
  const canTrash = Boolean(crm && canDeleteJobs(crm.viewer) && !crm.impersonatedStaff);
  const job = row.job;
  const deleted = row.deleted;
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: job.id,
    disabled: overlay,
  });

  return (
    <article
      ref={setNodeRef}
      className={cn(
        "group relative rounded-xl border border-black/8 bg-card shadow-[0_1px_2px_rgba(0,0,0,0.04)]",
        isDragging && !overlay && "opacity-40",
        overlay && "w-[17.25rem] shadow-md",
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
        aria-label={`Open ${row.name}`}
      >
        <div className="flex items-start justify-between gap-3">
          <p className="min-w-0 truncate text-sm font-semibold leading-tight text-[#181818]">{row.name}</p>
          {row.value > 0 ? (
            <p className="shrink-0 text-sm font-semibold leading-tight tabular-nums tracking-tight">
              {formatCurrencyFull(row.value)}
            </p>
          ) : (
            <span className="shrink-0 text-xs font-medium text-neutral-400">No estimate</span>
          )}
        </div>
        {row.address ? (
          <p className="mt-0.5 truncate text-xs leading-tight text-muted-foreground" title={row.address}>
            {row.address}
          </p>
        ) : null}
        <p className="mt-0.5 flex items-center gap-1.5 text-[11px] text-muted-foreground">
          <span className="min-w-0 truncate" title={row.source}>
            {row.source}
          </span>
          {row.market === "commercial" ? (
            <span className="shrink-0 rounded-md bg-muted px-1.5 py-0.5 text-xs font-medium text-muted-foreground">
              Commercial
            </span>
          ) : null}
        </p>
        <div className="mt-2 flex items-center gap-1.5">
          <RepMark mark={row.repMark} title={row.repName} />
          <RecordCode code={job.code} className="min-w-0 truncate" />
          <span className="ml-auto">
            <JobHealthPill cue={row.cue} surface="board" />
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
              void crm?.restoreJob(job.id).then((ok) => {
                if (ok) toast.success(`${job.code || job.name} is back on the board.`);
              });
            }}
          >
            <RotateCcw className="size-3" />
            Restore
          </Button>
          {job.deletedReason ? (
            <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{job.deletedReason}</p>
          ) : null}
        </div>
      ) : deleted && job.deletedReason ? (
        <p className="px-3 pb-2.5 line-clamp-2 text-xs text-muted-foreground">{job.deletedReason}</p>
      ) : null}
    </article>
  );
}
