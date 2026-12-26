"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import { ArrowDown, ArrowUp, X } from "lucide-react";
import { toast } from "sonner";
import { COLUMN_ACCENT, JobHealthPill, JobStagePill, RepMark } from "@/components/jobs-desk-ui";
import { EmptyState } from "@/components/page-chrome";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Textarea } from "@/components/ui/textarea";
import { useCrmOptional } from "@/lib/crm-store";
import { formatCurrency, formatCurrencyFull } from "@/lib/format";
import {
  JOBS_LIST_PAGE,
  OPEN_BOARD_COLUMNS,
  compareJobsByActivity,
  isOpenWorkColumn,
  jobsDeskCsv,
  listHealthLabel,
  listRowsForStage,
  type JobsDeskRow,
  type JobsListColumnId,
} from "@/lib/jobs-desk";
import { confirmWorkColumnMove } from "@/lib/photo-checklist-client";
import { livePhotos } from "@/lib/photo-trash";
import { WORK_COLUMNS, WORK_COLUMN_LABELS, type WorkColumn } from "@/lib/work-board";
import type { StaffMember } from "@/lib/types";
import { cn } from "@/lib/utils";

const COLUMN_STORAGE = "truss.jobs.list.columns";
const barButton = "h-7 rounded-lg bg-white/10 px-2.5 text-white hover:bg-white/15 hover:text-white";
const columnListeners = new Set<() => void>();
let columnSnapshot = "";
let columnsLoaded = false;

function readColumnSnapshot() {
  if (!columnsLoaded && typeof window !== "undefined") {
    columnsLoaded = true;
    try {
      columnSnapshot = window.localStorage.getItem(COLUMN_STORAGE) ?? "";
    } catch {
      columnSnapshot = "";
    }
  }
  return columnSnapshot;
}

function writeColumnSnapshot(value: string) {
  columnsLoaded = true;
  columnSnapshot = value;
  try {
    window.localStorage.setItem(COLUMN_STORAGE, value);
  } catch {
    /* Private browsing can refuse storage. The choice still lasts for this tab. */
  }
  for (const listener of columnListeners) listener();
}

function hiddenFromSnapshot(raw: string) {
  if (!raw) return new Set<JobsListColumnId>();
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return new Set<JobsListColumnId>();
    return new Set(parsed.filter((id): id is JobsListColumnId => typeof id === "string"));
  } catch {
    return new Set<JobsListColumnId>();
  }
}

export function useJobsListColumns() {
  const raw = useSyncExternalStore(
    (listener) => {
      columnListeners.add(listener);
      return () => columnListeners.delete(listener);
    },
    readColumnSnapshot,
    () => "",
  );
  const hidden = useMemo(() => hiddenFromSnapshot(raw), [raw]);

  function toggle(id: JobsListColumnId) {
    const next = new Set(hidden);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    writeColumnSnapshot(JSON.stringify([...next]));
  }

  return { hidden, toggle };
}

export function exportJobsDesk(rows: readonly JobsDeskRow[]) {
  const csv = jobsDeskCsv(
    rows.map((row) => ({
      name: row.name,
      address: row.address,
      code: row.job.code,
      column: row.column,
      value: row.value,
      repName: row.repName,
      source: row.source,
      activityLabel: row.activityLabel,
      health: listHealthLabel(row.cue),
    })),
  );
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "jobs.csv";
  link.click();
  URL.revokeObjectURL(url);
}

export function JobsStageSummary({
  rows,
  showClosed,
  stage,
  onStage,
}: {
  rows: JobsDeskRow[];
  showClosed: boolean;
  stage: WorkColumn | null;
  onStage: (stage: WorkColumn | null) => void;
}) {
  const open = rows.filter((row) => isOpenWorkColumn(row.column));
  const chips: { column: WorkColumn; cards: JobsDeskRow[] }[] = OPEN_BOARD_COLUMNS.map((column) => ({
    column,
    cards: rows.filter((row) => row.column === column),
  }));
  const hold = rows.filter((row) => row.column === "on_hold");
  if (hold.length > 0) chips.push({ column: "on_hold", cards: hold });
  if (showClosed) {
    for (const column of ["complete", "unqualified", "lost", "deleted"] as const) {
      const cards = rows.filter((row) => row.column === column);
      if (column === "complete" || cards.length > 0) chips.push({ column, cards });
    }
  }
  const allCount = showClosed ? rows.length : open.length;
  const allSelected = stage === null;

  return (
    <div className="flex shrink-0 gap-2 overflow-x-auto pb-0.5">
      <button
        type="button"
        aria-pressed={allSelected}
        onClick={() => onStage(null)}
        className={cn(
          "min-w-40 shrink-0 rounded-xl px-4 py-3 text-left",
          allSelected ? "bg-neutral-950 text-white" : "border border-black/8 bg-white text-neutral-900",
        )}
      >
        <p className={cn("text-xs", allSelected ? "text-white/70" : "text-muted-foreground")}>
          {showClosed ? "All stages" : "All open stages"}
        </p>
        <p className="mt-1 text-lg leading-none font-semibold tabular-nums">{allCount} jobs</p>
      </button>
      {chips.map(({ column, cards }) => {
        const selected = stage === column;
        const total = cards.reduce((sum, row) => sum + row.value, 0);
        return (
          <button
            key={column}
            type="button"
            aria-pressed={selected}
            onClick={() => onStage(selected ? null : column)}
            className={cn(
              "min-w-36 shrink-0 rounded-xl px-4 py-3 text-left",
              selected ? "bg-neutral-950 text-white" : "border border-black/8 bg-white text-neutral-900",
            )}
          >
            <p className="flex items-center gap-1.5 text-xs">
              <span className={cn("size-1.5 rounded-full", COLUMN_ACCENT[column].dot)} aria-hidden />
              <span className={selected ? "text-white/80" : "text-muted-foreground"}>
                {WORK_COLUMN_LABELS[column]} · {cards.length}
              </span>
            </p>
            <p className="mt-1 text-lg leading-none font-semibold tabular-nums">{formatCurrency(total)}</p>
          </button>
        );
      })}
    </div>
  );
}

export function JobsList({
  rows,
  showClosed,
  stage,
  hiddenColumns,
  canAssign,
  people,
  onSelectJob,
  emptyTitle = "No jobs in this view",
  emptyDescription = "Try another stage, or clear the search. The count above stays on the jobs that match.",
}: {
  rows: JobsDeskRow[];
  showClosed: boolean;
  stage: WorkColumn | null;
  hiddenColumns: Set<JobsListColumnId>;
  canAssign: boolean;
  people: StaffMember[];
  onSelectJob: (jobId: string) => void;
  emptyTitle?: string;
  emptyDescription?: string;
}) {
  const crm = useCrmOptional();
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [page, setPage] = useState({ key: "", count: JOBS_LIST_PAGE });
  const [direction, setDirection] = useState<"asc" | "desc">("desc");
  const [followUp, setFollowUp] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  const listed = useMemo(
    () => listRowsForStage(rows, showClosed, stage).sort(compareJobsByActivity(direction)),
    [direction, rows, showClosed, stage],
  );
  const pageKey = `${showClosed}:${stage ?? ""}:${listed.map((row) => row.job.id).join("|")}`;
  const visibleCount = page.key === pageKey ? page.count : JOBS_LIST_PAGE;
  const shown = listed.slice(0, visibleCount);
  const shownValue = shown.reduce((sum, row) => sum + row.value, 0);
  const chosen = listed.filter((row) => selected.has(row.job.id));
  const chosenValue = chosen.reduce((sum, row) => sum + row.value, 0);
  const allSelected = listed.length > 0 && listed.every((row) => selected.has(row.job.id));
  const show = (id: JobsListColumnId) => !hiddenColumns.has(id);

  function toggleAll() {
    setSelected(allSelected ? new Set() : new Set(listed.map((row) => row.job.id)));
  }

  function toggleOne(id: string) {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function moveChosen(column: WorkColumn) {
    if (!crm || busy) return;
    setBusy(true);
    let moved = 0;
    try {
      for (const row of chosen) {
        if (row.column === column) continue;
        const proceed = await confirmWorkColumnMove({
          jobId: row.job.id,
          column,
          companyId: crm.user.companyId,
          trades: row.job.trades,
          livePhotoIds: new Set(livePhotos(crm.photos, row.job.id).map((photo) => photo.id)),
        });
        if (!proceed) break;
        await crm.moveWork(row.job.id, column);
        moved += 1;
      }
    } catch {
      toast.error("Could not move every selected job.");
    } finally {
      setBusy(false);
    }
    if (moved > 0) {
      toast.success(
        moved === 1 ? `1 job → ${WORK_COLUMN_LABELS[column]}.` : `${moved} jobs → ${WORK_COLUMN_LABELS[column]}.`,
      );
      setSelected(new Set());
    }
  }

  async function assignChosen(staffId: string) {
    const member = people.find((person) => person.id === staffId);
    if (!crm || !member || busy) return;
    setBusy(true);
    let assigned = 0;
    try {
      for (const row of chosen) {
        const ok = row.job.opportunityId
          ? await crm.assignOpportunityOwner(row.job.opportunityId, staffId)
          : await crm.updateJob(row.job.id, { ownerStaffId: staffId, projectManager: member.name });
        if (ok) assigned += 1;
      }
    } catch {
      toast.error("Could not assign every selected job.");
    } finally {
      setBusy(false);
    }
    if (assigned > 0) {
      toast.success(
        assigned === 1 ? `Assigned 1 job to ${member.name}.` : `Assigned ${assigned} jobs to ${member.name}.`,
      );
      setSelected(new Set());
    }
  }

  async function logFollowUp() {
    const body = note.trim();
    if (!crm || !body || busy) return;
    setBusy(true);
    let logged = 0;
    try {
      for (const row of chosen) {
        const ok = await crm.addActivity({
          entityType: "job",
          entityId: row.job.id,
          type: "note",
          body,
        });
        if (ok) logged += 1;
      }
    } catch {
      toast.error("Could not log the follow-up on every job.");
    } finally {
      setBusy(false);
    }
    if (logged > 0) {
      toast.success(logged === 1 ? "Follow-up logged on 1 job." : `Follow-up logged on ${logged} jobs.`);
      setNote("");
      setFollowUp(false);
      setSelected(new Set());
    }
  }

  const scope =
    stage !== null
      ? `${WORK_COLUMN_LABELS[stage].toLowerCase()} jobs`
      : showClosed
        ? "jobs"
        : "open jobs";

  if (listed.length === 0) {
    return (
      <EmptyState title={emptyTitle} description={emptyDescription} />
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      {chosen.length > 0 ? (
        <div className="flex shrink-0 flex-col gap-2 rounded-xl bg-neutral-950 px-3 py-2 text-sm text-white sm:flex-row sm:items-center">
          <p className="font-medium tabular-nums">
            {chosen.length} selected · {formatCurrencyFull(chosenValue)}
          </p>
          <div className="flex flex-wrap items-center gap-1.5 sm:ml-auto">
            <DropdownMenu>
              <DropdownMenuTrigger
                render={<Button type="button" size="sm" variant="ghost" className={barButton} disabled={busy} />}
              >
                Move stage
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="min-w-44">
                <DropdownMenuGroup>
                  {WORK_COLUMNS.filter((column) => column !== "deleted").map((column) => (
                    <DropdownMenuItem key={column} onClick={() => void moveChosen(column)}>
                      {WORK_COLUMN_LABELS[column]}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuGroup>
              </DropdownMenuContent>
            </DropdownMenu>
            {canAssign ? (
              <DropdownMenu>
                <DropdownMenuTrigger
                  render={<Button type="button" size="sm" variant="ghost" className={barButton} disabled={busy} />}
                >
                  Assign rep
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="max-h-80 min-w-52 overflow-y-auto">
                  <DropdownMenuGroup>
                    {people.map((member) => (
                      <DropdownMenuItem key={member.id} onClick={() => void assignChosen(member.id)}>
                        {member.name}
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuGroup>
                </DropdownMenuContent>
              </DropdownMenu>
            ) : null}
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className={barButton}
              disabled={busy}
              onClick={() => setFollowUp(true)}
            >
              Send follow-up
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className={barButton}
              onClick={() => exportJobsDesk(chosen)}
            >
              Export
            </Button>
            <button
              type="button"
              className="inline-flex size-7 items-center justify-center rounded-md text-white/80 hover:bg-white/10"
              aria-label="Clear selection"
              onClick={() => setSelected(new Set())}
            >
              <X className="size-4" />
            </button>
          </div>
        </div>
      ) : null}

      <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-black/8 bg-white">
        <div className="min-h-0 flex-1 overflow-auto">
          <table className="w-full min-w-[920px] border-collapse text-sm">
            <thead className="sticky top-0 z-10 bg-white">
              <tr className="border-b text-left text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
                <th className="w-10 px-3 py-2.5">
                  <Checkbox
                    checked={allSelected}
                    onCheckedChange={toggleAll}
                    aria-label={allSelected ? "Clear selected jobs" : "Select all jobs in this view"}
                    className="data-checked:border-neutral-900 data-checked:bg-neutral-900"
                  />
                </th>
                <th className="px-3 py-2.5 font-medium">Job</th>
                {show("code") ? <th className="px-3 py-2.5 font-medium">Code</th> : null}
                {show("stage") ? <th className="px-3 py-2.5 font-medium">Stage</th> : null}
                {show("value") ? <th className="px-3 py-2.5 text-right font-medium">Value</th> : null}
                {show("rep") ? <th className="px-3 py-2.5 font-medium">Rep</th> : null}
                {show("source") ? <th className="px-3 py-2.5 font-medium">Source</th> : null}
                {show("activity") ? (
                  <th className="px-3 py-2.5 font-medium">
                    <button
                      type="button"
                      className="inline-flex items-center gap-1 uppercase"
                      onClick={() => setDirection((current) => (current === "desc" ? "asc" : "desc"))}
                    >
                      Activity
                      {direction === "desc" ? <ArrowDown className="size-3" /> : <ArrowUp className="size-3" />}
                    </button>
                  </th>
                ) : null}
                {show("health") ? <th className="px-3 py-2.5 font-medium">Health</th> : null}
              </tr>
            </thead>
            <tbody>
              {shown.map((row) => {
                const checked = selected.has(row.job.id);
                return (
                  <tr
                    key={row.job.id}
                    className={cn("border-b border-black/5 hover:bg-neutral-50", checked && "bg-neutral-50")}
                    data-state={checked ? "selected" : undefined}
                  >
                    <td className="px-3 py-3">
                      <Checkbox
                        checked={checked}
                        onCheckedChange={() => toggleOne(row.job.id)}
                        aria-label={`Select ${row.name}`}
                        className="data-checked:border-neutral-900 data-checked:bg-neutral-900"
                      />
                    </td>
                    <td className="max-w-64 px-3 py-3">
                      <button type="button" className="block max-w-full text-left" onClick={() => onSelectJob(row.job.id)}>
                        <span className="block truncate font-semibold text-[#181818]">{row.name}</span>
                        {row.address ? (
                          <span className="mt-0.5 block truncate text-xs text-muted-foreground">{row.address}</span>
                        ) : null}
                      </button>
                    </td>
                    {show("code") ? (
                      <td className="px-3 py-3 font-mono text-xs tracking-wide text-muted-foreground">{row.job.code}</td>
                    ) : null}
                    {show("stage") ? (
                      <td className="px-3 py-3">
                        <JobStagePill column={row.column} />
                      </td>
                    ) : null}
                    {show("value") ? (
                      <td className="px-3 py-3 text-right font-semibold tabular-nums">
                        {row.value > 0 ? (
                          formatCurrencyFull(row.value)
                        ) : (
                          <span className="font-medium text-neutral-400">No estimate</span>
                        )}
                      </td>
                    ) : null}
                    {show("rep") ? (
                      <td className="px-3 py-3">
                        <RepMark mark={row.repMark} title={row.repName} className="size-6 text-[9px]" />
                      </td>
                    ) : null}
                    {show("source") ? (
                      <td className="max-w-48 px-3 py-3">
                        <span className="block truncate text-neutral-700" title={row.source}>
                          {row.source}
                        </span>
                      </td>
                    ) : null}
                    {show("activity") ? (
                      <td className="px-3 py-3 whitespace-nowrap text-neutral-600">{row.activityLabel}</td>
                    ) : null}
                    {show("health") ? (
                      <td className="px-3 py-3">
                        <JobHealthPill cue={row.cue} surface="list" />
                      </td>
                    ) : null}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="grid shrink-0 grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 border-t bg-neutral-50/80 px-4 py-2.5 text-sm">
          <p className="text-muted-foreground">
            Showing {shown.length} of {listed.length} {scope}
          </p>
          {show("value") ? (
            <p className="font-semibold tabular-nums">{formatCurrencyFull(shownValue)}</p>
          ) : (
            <span />
          )}
          <div className="justify-self-end">
            {shown.length < listed.length ? (
              <button
                type="button"
                className="text-sm font-medium text-neutral-700 hover:text-neutral-950"
                onClick={() => setPage({ key: pageKey, count: visibleCount + JOBS_LIST_PAGE })}
              >
                Load more
              </button>
            ) : null}
          </div>
        </div>
      </div>

      <Dialog open={followUp} onOpenChange={setFollowUp}>
        <DialogContent>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void logFollowUp();
            }}
          >
            <DialogHeader>
              <DialogTitle>Send follow-up</DialogTitle>
              <DialogDescription>
                Logged as a note on {chosen.length === 1 ? "this job" : `${chosen.length} jobs`}. It does not text or email the homeowner.
              </DialogDescription>
            </DialogHeader>
            <Textarea
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder="What needs to happen next?"
              className="mt-3 min-h-24"
              autoFocus
            />
            <DialogFooter className="mt-4">
              <Button type="button" variant="outline" onClick={() => setFollowUp(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={busy || !note.trim()}>
                Log follow-up
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
