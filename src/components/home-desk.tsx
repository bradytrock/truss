"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { CircleCheck, TriangleAlert } from "lucide-react";
import { Input } from "@/components/ui/input";
import { formatCurrencyFull } from "@/lib/format";
import type { DeskAction, DeskBadge, HomeDeskModel, HomeDeskRow } from "@/lib/home-desk";
import { digitsOnly } from "@/lib/phone";
import { cn } from "@/lib/utils";

const PREVIEW = 6;

const BADGE_CLASS: Record<DeskBadge, string> = {
  CALLBACK: "bg-[#f4ecdf] text-[#8a5a24]",
  OVERDUE: "bg-primary/10 text-primary",
  CLOSEOUT: "bg-[#e5eef8] text-[#1d4f8a]",
  APPROVE: "bg-[#e4f3e8] text-[#1c6b3c]",
  PROPOSALS: "bg-[#f3e6f6] text-[#6d3486]",
  REVIEW: "bg-[#f1eee8] text-[#6a5e52]",
};

const BAR_CLASS: Record<HomeDeskModel["stages"][number]["tone"], string> = {
  ink: "bg-foreground",
  rust: "bg-primary",
  gold: "bg-[#c4a15a]",
  quiet: "bg-[#e4e4e4]",
};

type FilterId = "all" | "calls" | "reviews" | "money";

export type NeedsYouHandlers = {
  busyId?: string | null;
  onCompleteTask: (taskId: string) => void;
  onClearRow: (row: { id: string; title: string; relatedId: string }) => void;
  onReturning: (noticeId: string, decision: "take" | "decline" | "dismiss" | "reassigned" | "kept") => void;
  onJobCode: (jobId: string, decision: "redo" | "keep" | "change", code?: string) => void;
};

/** Callbacks, overdue tasks, reviews and approvals — the list body without its card. */
export function NeedsYouBody({
  desk,
  busyId,
  onCompleteTask,
  onClearRow,
  onReturning,
  onJobCode,
}: { desk: HomeDeskModel } & NeedsYouHandlers) {
  const [filter, setFilter] = useState<FilterId>("all");
  const [expanded, setExpanded] = useState(false);
  const [changingJobId, setChangingJobId] = useState<string | null>(null);
  const [changeCode, setChangeCode] = useState("");
  const filtered = desk.rows.filter((row) => filter === "all" || row.buckets.includes(filter));
  const visible = expanded ? filtered : filtered.slice(0, PREVIEW);
  const hidden = filtered.slice(PREVIEW);

  function choose(next: FilterId) {
    setFilter(next);
    setExpanded(false);
  }

  return (
    <>
      <div className="px-5 pb-3">
        <div className="inline-flex flex-wrap rounded-full bg-muted p-0.5 text-[12.5px]">
          <FilterChip active={filter === "all"} onClick={() => choose("all")}>
            All {desk.counts.all}
          </FilterChip>
          <FilterChip active={filter === "calls"} onClick={() => choose("calls")}>
            Calls {desk.counts.calls}
          </FilterChip>
          <FilterChip active={filter === "reviews"} onClick={() => choose("reviews")}>
            Reviews {desk.counts.reviews}
          </FilterChip>
          <FilterChip active={filter === "money"} onClick={() => choose("money")}>
            Money {desk.counts.money}
          </FilterChip>
        </div>
      </div>
      {visible.length === 0 ? (
        <p className="border-t border-black/5 px-5 py-8 text-sm text-muted-foreground">Nothing in this list.</p>
      ) : (
        <ul>
          {visible.map((row) => (
            <DeskRow
              key={row.id}
              row={row}
              busyId={busyId}
              onCompleteTask={onCompleteTask}
              onClearRow={onClearRow}
              onReturning={onReturning}
              onJobCode={onJobCode}
              changingJobId={changingJobId}
              changeCode={changeCode}
              onChangeCode={setChangeCode}
              onStartChange={(jobId, suggested) => {
                setChangingJobId(jobId);
                setChangeCode(suggested);
              }}
              onStopChange={() => setChangingJobId(null)}
            />
          ))}
        </ul>
      )}
      <div className="flex items-center gap-3 border-t border-black/5 px-5 py-3 text-[13px]">
        {hidden.length > 0 ? (
          <button type="button" className="font-medium text-primary hover:underline" onClick={() => setExpanded(true)}>
            Show {hidden.length} more{hidden.every((row) => row.badge === "CALLBACK") ? " callbacks" : ""}
          </button>
        ) : expanded && filtered.length > PREVIEW ? (
          <button type="button" className="font-medium text-muted-foreground hover:underline" onClick={() => setExpanded(false)}>
            Show less
          </button>
        ) : (
          <span />
        )}
        <Link href="/tasks" className="text-muted-foreground hover:text-foreground hover:underline">
          All tasks
        </Link>
      </div>
    </>
  );
}

/** Rows of the money bucket only: approvals, items sent back, proposals to nudge. */
export function MoneyQueueBody({
  desk,
  busyId,
  onCompleteTask,
  onClearRow,
  onReturning,
  onJobCode,
}: { desk: HomeDeskModel } & NeedsYouHandlers) {
  const rows = moneyQueueRows(desk);
  if (rows.length === 0) {
    return <p className="px-5 py-8 text-sm text-muted-foreground">Nothing waiting on approval.</p>;
  }
  return (
    <ul>
      {rows.map((row) => (
        <li key={row.id} className="flex items-center gap-3 border-t border-black/5 px-5 py-3 first:border-t-0">
          <div className="min-w-0 flex-1">
            {row.titleHref ? (
              <Link href={row.titleHref} className="block truncate text-[14px] font-semibold text-foreground hover:underline">
                {row.title}
              </Link>
            ) : (
              <p className="truncate text-[14px] font-semibold text-foreground">{row.title}</p>
            )}
            {row.detail ? <p className="truncate text-[12.5px] text-muted-foreground">{row.detail}</p> : null}
          </div>
          <RowActions
            row={{ ...row, actions: row.actions.filter((action) => action.type !== "done" && action.type !== "clear").slice(-1) }}
            busyId={busyId}
            onCompleteTask={onCompleteTask}
            onClearRow={onClearRow}
            onReturning={onReturning}
            onJobCode={onJobCode}
            changingJobId={null}
            onStartChange={() => undefined}
          />
        </li>
      ))}
    </ul>
  );
}

export function moneyQueueRows(desk: HomeDeskModel) {
  return desk.rows.filter((row) => row.buckets.includes("money") || row.id.startsWith("acct-"));
}

function DeskRow({
  row,
  busyId,
  onCompleteTask,
  onClearRow,
  onReturning,
  onJobCode,
  changingJobId,
  changeCode,
  onChangeCode,
  onStartChange,
  onStopChange,
}: {
  row: HomeDeskRow;
  changingJobId: string | null;
  changeCode: string;
  onChangeCode: (value: string) => void;
  onStartChange: (jobId: string, suggested: string) => void;
  onStopChange: () => void;
} & NeedsYouHandlers) {
  return (
    <li className="border-t border-black/5 px-4 py-3 sm:px-5">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <span
          className={cn(
            "w-fit shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold tracking-[0.08em]",
            BADGE_CLASS[row.badge],
          )}
        >
          {row.badge}
        </span>
        <div className="min-w-0 flex-1">
          {row.titleHref ? (
            <Link href={row.titleHref} className="block truncate text-[14px] font-semibold text-foreground hover:underline">
              {row.title}
            </Link>
          ) : (
            <p className="truncate text-[14px] font-semibold text-foreground">{row.title}</p>
          )}
          {row.detail ? <p className="truncate text-[12.5px] text-muted-foreground">{row.detail}</p> : null}
        </div>
        <div className="flex flex-wrap items-center gap-2 sm:justify-end">
          <span
            className={cn(
              "text-[12.5px]",
              row.statusTone === "late" ? "font-medium text-primary" : "text-muted-foreground",
            )}
          >
            {row.status}
          </span>
          <RowActions
            row={row}
            busyId={busyId}
            onCompleteTask={onCompleteTask}
            onClearRow={onClearRow}
            onReturning={onReturning}
            onJobCode={onJobCode}
            changingJobId={changingJobId}
            onStartChange={onStartChange}
          />
        </div>
      </div>
      {changingJobId && row.actions.some((action) => action.type === "change-code" && action.jobId === changingJobId) ? (
        <form
          className="mt-2 flex flex-wrap items-center gap-2 sm:pl-[6.2rem]"
          onSubmit={(event) => {
            event.preventDefault();
            if (!changeCode.trim()) return;
            onJobCode(changingJobId, "change", changeCode.trim());
            onStopChange();
          }}
        >
          <Input
            value={changeCode}
            onChange={(event) => onChangeCode(event.target.value)}
            aria-label="New job code"
            className="h-8 w-40"
          />
          <button type="submit" className={solidButton} disabled={!changeCode.trim() || busyId === changingJobId}>
            Save code
          </button>
          <button type="button" className={ghostButton} onClick={onStopChange}>
            Cancel
          </button>
        </form>
      ) : null}
    </li>
  );
}

/** Unweighted contract value per board column. */
export function PipelineStagesBody({ desk, compact = false }: { desk: HomeDeskModel; compact?: boolean }) {
  const maxStage = Math.max(...desk.stages.map((stage) => stage.value), 1);
  return (
    <div className="px-5 pb-5">
      {compact ? (
        <ul className="space-y-2">
          {desk.stages.map((stage) => (
            <li key={stage.id} className="flex items-center justify-between gap-3 text-[13px]">
              <span className="text-foreground/80">{stage.label}</span>
              <span className="font-semibold tabular-nums text-foreground">{formatCurrencyFull(stage.value)}</span>
            </li>
          ))}
        </ul>
      ) : (
        <ul className="space-y-2.5">
          {desk.stages.map((stage) => (
            <li key={stage.id} className="grid grid-cols-[7.5rem_minmax(0,1fr)_5.5rem] items-center gap-3 text-[13px] sm:grid-cols-[8.5rem_minmax(0,1fr)_6.5rem]">
              <span className="text-foreground/80">{stage.label}</span>
              <span className="h-1.5 overflow-hidden rounded-full bg-muted">
                <span
                  className={cn("block h-full rounded-full", stage.value > 0 ? BAR_CLASS[stage.tone] : "bg-transparent")}
                  style={{ width: stage.value > 0 ? `${Math.max(2, Math.round((stage.value / maxStage) * 100))}%` : "0%" }}
                />
              </span>
              <span className="text-right font-medium tabular-nums text-foreground">
                {formatCurrencyFull(stage.value)}
              </span>
            </li>
          ))}
        </ul>
      )}
      {desk.pipelineWarning ? (
        <div className="mt-4 flex flex-col gap-2 rounded-xl bg-[#fbf4e8] px-3 py-2.5 text-[13px] text-[#6d5330] sm:flex-row sm:items-center">
          <TriangleAlert className="size-4 shrink-0 text-[#b5812f]" />
          <p className="min-w-0 flex-1">{desk.pipelineWarning.text}</p>
          <Link href={desk.pipelineWarning.href} className="shrink-0 font-semibold text-primary hover:underline">
            {desk.pipelineWarning.action} →
          </Link>
        </div>
      ) : null}
    </div>
  );
}

/** Missing data, possible duplicates and mismatches. */
export function AttentionTableBody({ desk, limit }: { desk: HomeDeskModel; limit?: number }) {
  const rows = limit ? desk.attention.slice(0, limit) : desk.attention;
  const more = desk.attention.length - rows.length;
  if (desk.attention.length === 0) {
    return (
      <p className="flex items-center gap-2 px-5 pb-5 text-[13px] text-muted-foreground">
        <CircleCheck className="size-4 shrink-0 text-[#1c6b3c]" />
        All clean: no duplicates, missing addresses or customer mismatches.
      </p>
    );
  }
  return (
    <>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[40rem] text-left text-[13px]">
          <thead className="text-[10px] font-semibold tracking-[0.12em] text-muted-foreground uppercase">
            <tr>
              <th className="px-5 py-2 font-semibold">Job</th>
              <th className="px-2 py-2 font-semibold">Stage</th>
              <th className="px-2 py-2 font-semibold">Issue</th>
              <th className="px-2 py-2 font-semibold">PM</th>
              <th className="px-5 py-2 font-semibold" />
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id} className="border-t border-black/5 align-middle">
                <td className="px-5 py-3">
                  <Link href={row.href} className="font-semibold text-foreground hover:underline">
                    {row.title}
                    {row.missingAddress ? <span className="font-medium text-primary"> (no address)</span> : null}
                  </Link>
                  {row.code ? <div className="text-[12px] text-muted-foreground">{row.code}</div> : null}
                </td>
                <td className="px-2 py-3">
                  <span className="inline-flex whitespace-nowrap rounded-full border border-black/10 px-2 py-0.5 text-[12px] text-foreground/80">
                    {row.stage}
                  </span>
                </td>
                <td className="px-2 py-3 text-primary">{row.issue}</td>
                <td className="px-2 py-3 whitespace-nowrap text-foreground/80">{row.pm}</td>
                <td className="px-5 py-3 text-right">
                  {row.action.type === "link" ? (
                    <Link href={row.action.href} className={ghostButton}>
                      {row.action.label}
                    </Link>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {more > 0 ? (
        <p className="border-t border-black/5 px-5 py-3 text-[13px] text-muted-foreground">
          +{more} more ·{" "}
          <Link href="/jobs" className="font-medium text-primary hover:underline">
            All jobs
          </Link>
        </p>
      ) : null}
    </>
  );
}

/** Earlier, now, upcoming and tomorrow — the agenda body without its card. */
export function TodayBody({ desk }: { desk: HomeDeskModel }) {
  return (
    <>
      {desk.earlier.length > 0 ? (
        <div className="px-5 pt-1">
          <p className="text-[10px] font-semibold tracking-[0.14em] text-muted-foreground uppercase">Earlier</p>
          <ul className="mt-2 space-y-3">
            {desk.earlier.map((event) => (
              <EventLine key={event.id} event={event} />
            ))}
          </ul>
        </div>
      ) : null}
      <p className="mx-5 mt-3 flex items-center gap-2 text-[12px] font-semibold tracking-wide text-primary">
        <span className="size-1.5 rounded-full bg-primary" />
        {desk.nowLabel}
      </p>
      {desk.upcoming.length > 0 ? (
        <ul className="mt-3 space-y-3 px-5">
          {desk.upcoming.map((event) => (
            <EventLine key={event.id} event={event} />
          ))}
        </ul>
      ) : null}
      {desk.laterNote ? (
        <p className="mx-5 mt-3 rounded-xl bg-muted px-3 py-3 text-[13px] leading-relaxed text-muted-foreground">
          {desk.laterNote}
        </p>
      ) : null}
      {desk.tomorrow.length > 0 ? (
        <div className="px-5 pt-4 pb-5">
          <p className="text-[10px] font-semibold tracking-[0.14em] text-muted-foreground uppercase">{desk.tomorrowLabel}</p>
          <ul className="mt-2 space-y-3">
            {desk.tomorrow.map((item) => (
              <li key={item.id} className="grid grid-cols-[3.2rem_minmax(0,1fr)] gap-2">
                <span className="pt-0.5 text-[12px] text-muted-foreground">{item.kind}</span>
                <div className="min-w-0">
                  <Link href={item.href} className="block text-[13.5px] font-medium text-foreground hover:underline">
                    {item.title}
                  </Link>
                  {item.detail ? <p className="text-[12.5px] text-muted-foreground">{item.detail}</p> : null}
                </div>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <div className="h-4" />
      )}
    </>
  );
}

function EventLine({
  event,
}: {
  event: HomeDeskModel["earlier"][number];
}) {
  return (
    <li className="grid grid-cols-[4.75rem_minmax(0,1fr)] gap-2">
      <span className="pt-0.5 text-[12.5px] font-medium whitespace-nowrap tabular-nums text-foreground/80">{event.time}</span>
      <div className="min-w-0">
        <Link href={event.href} className="block truncate text-[13.5px] font-medium text-foreground hover:underline">
          {event.title}
        </Link>
        <p className="truncate text-[12.5px] text-muted-foreground">
          {[event.place, event.duration].filter(Boolean).join(" · ")}
        </p>
      </div>
    </li>
  );
}

export function FilterChip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "rounded-full px-2.5 py-1",
        active ? "bg-white font-medium text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
      )}
    >
      {children}
    </button>
  );
}

function RowActions({
  row,
  busyId,
  onCompleteTask,
  onClearRow,
  onReturning,
  onJobCode,
  changingJobId,
  onStartChange,
}: {
  row: HomeDeskRow;
  busyId?: string | null;
  onCompleteTask: (taskId: string) => void;
  onClearRow: (row: { id: string; title: string; relatedId: string }) => void;
  onReturning: (noticeId: string, decision: "take" | "decline" | "dismiss" | "reassigned" | "kept") => void;
  onJobCode: (jobId: string, decision: "redo" | "keep" | "change", code?: string) => void;
  changingJobId: string | null;
  onStartChange: (jobId: string, suggested: string) => void;
}) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {row.actions.map((action) => (
        <DeskButton
          key={actionKey(action)}
          action={action}
          busy={busyId != null && actionBusy(action, busyId)}
          hidden={action.type === "change-code" && changingJobId === action.jobId}
          onCompleteTask={onCompleteTask}
          onClearRow={onClearRow}
          onReturning={onReturning}
          onJobCode={onJobCode}
          onStartChange={onStartChange}
        />
      ))}
    </div>
  );
}

function DeskButton({
  action,
  busy,
  hidden,
  onCompleteTask,
  onClearRow,
  onReturning,
  onJobCode,
  onStartChange,
}: {
  action: DeskAction;
  busy: boolean;
  hidden: boolean;
  onCompleteTask: (taskId: string) => void;
  onClearRow: (row: { id: string; title: string; relatedId: string }) => void;
  onReturning: (noticeId: string, decision: "take" | "decline" | "dismiss" | "reassigned" | "kept") => void;
  onJobCode: (jobId: string, decision: "redo" | "keep" | "change", code?: string) => void;
  onStartChange: (jobId: string, suggested: string) => void;
}) {
  if (hidden) return null;
  const className = actionSolid(action) ? solidButton : ghostButton;
  if (action.type === "link") {
    return (
      <Link href={action.href} className={className}>
        {action.label}
      </Link>
    );
  }
  if (action.type === "call") {
    return (
      <a href={`tel:${digitsOnly(action.phone)}`} className={solidButton}>
        {action.label}
      </a>
    );
  }
  if (action.type === "done") {
    return (
      <button type="button" className={ghostButton} disabled={busy} onClick={() => onCompleteTask(action.taskId)}>
        {busy ? "Saving…" : action.label}
      </button>
    );
  }
  if (action.type === "clear") {
    return (
      <button
        type="button"
        className={ghostButton}
        disabled={busy}
        onClick={() => onClearRow({ id: action.id, title: action.title, relatedId: action.relatedId })}
      >
        {busy ? "Saving…" : action.label}
      </button>
    );
  }
  if (action.type === "returning") {
    return (
      <button
        type="button"
        className={className}
        disabled={busy}
        onClick={() => onReturning(action.noticeId, action.decision)}
      >
        {busy ? "Saving…" : action.label}
      </button>
    );
  }
  if (action.type === "redo-code") {
    return (
      <button type="button" className={solidButton} disabled={busy} onClick={() => onJobCode(action.jobId, "redo", action.code)}>
        {busy ? "Saving…" : action.label}
      </button>
    );
  }
  if (action.type === "keep-code") {
    return (
      <button type="button" className={ghostButton} disabled={busy} onClick={() => onJobCode(action.jobId, "keep")}>
        {busy ? "Saving…" : action.label}
      </button>
    );
  }
  return (
    <button type="button" className={ghostButton} disabled={busy} onClick={() => onStartChange(action.jobId, action.suggested)}>
      {action.label}
    </button>
  );
}

function actionKey(action: DeskAction) {
  if (action.type === "link" || action.type === "call") return `${action.type}-${action.label}`;
  if (action.type === "done") return `done-${action.taskId}`;
  if (action.type === "clear") return `clear-${action.id}`;
  if (action.type === "returning") return `ret-${action.noticeId}-${action.decision}`;
  return `${action.type}-${action.jobId}`;
}

function actionBusy(action: DeskAction, busyId: string) {
  if (action.type === "done") return action.taskId === busyId;
  if (action.type === "clear") return action.id === busyId;
  if (action.type === "returning") return action.noticeId === busyId;
  if (action.type === "redo-code" || action.type === "keep-code" || action.type === "change-code") return action.jobId === busyId;
  return false;
}

function actionSolid(action: DeskAction) {
  return "solid" in action && Boolean(action.solid);
}

export const solidButton =
  "inline-flex h-7 items-center rounded-lg bg-foreground px-2.5 text-[12.5px] font-medium whitespace-nowrap text-white no-underline hover:bg-black disabled:opacity-50";
export const ghostButton =
  "inline-flex h-7 items-center rounded-lg border border-black/10 bg-white px-2.5 text-[12.5px] font-medium whitespace-nowrap text-foreground no-underline hover:bg-muted disabled:opacity-50";
