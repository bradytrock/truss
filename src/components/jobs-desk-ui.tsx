"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { boardPillLabel, listHealthLabel } from "@/lib/jobs-desk";
import { jobRecordHref } from "@/lib/job-record";
import { WORK_COLUMN_LABELS, type BoardCue, type BoardCueTone, type WorkColumn } from "@/lib/work-board";
import { cn } from "@/lib/utils";

export const COLUMN_ACCENT: Record<WorkColumn, { dot: string; bar: string }> = {
  lead: { dot: "bg-[#3f3f46]", bar: "bg-[#2c2c2c]" },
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

const CUE_TONE: Record<BoardCueTone, string> = {
  fresh: "bg-emerald-50 text-emerald-800",
  attention: "bg-sky-50 text-sky-800",
  steady: "bg-emerald-50 text-emerald-800",
  aging: "bg-amber-50 text-amber-800",
  stale: "bg-rose-50 text-rose-700",
  done: "bg-emerald-50 text-emerald-800",
  muted: "bg-neutral-100 text-neutral-500",
};

export function JobHealthPill({ cue, surface }: { cue: BoardCue; surface: "board" | "list" }) {
  const label = surface === "board" ? boardPillLabel(cue) : listHealthLabel(cue);
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center rounded-full px-1.5 py-0.5 leading-tight font-medium whitespace-nowrap",
        surface === "board" ? "text-[10px]" : "px-2 py-0.5 text-xs",
        CUE_TONE[cue.tone],
      )}
    >
      {label}
    </span>
  );
}

export function JobStagePill({ column }: { column: WorkColumn }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-neutral-100 px-2 py-0.5 text-xs font-medium text-neutral-800">
      <span className={cn("size-1.5 rounded-full", COLUMN_ACCENT[column].dot)} aria-hidden />
      {WORK_COLUMN_LABELS[column]}
    </span>
  );
}

export function RepMark({ mark, title, className }: { mark: string; title?: string; className?: string }) {
  if (!mark) return null;
  return (
    <span
      title={title || mark}
      className={cn(
        "inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-neutral-900 text-[8px] font-semibold tracking-wide text-white",
        className,
      )}
    >
      {mark}
    </span>
  );
}

export function JobOpenLink({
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
  if (overlay) return <div className={className}>{children}</div>;
  return (
    <Link
      href={jobRecordHref(jobId)}
      scroll={false}
      className={className}
      aria-label={ariaLabel}
      onClick={(event) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
        event.preventDefault();
        onSelectJob(jobId);
      }}
    >
      {children}
    </Link>
  );
}
