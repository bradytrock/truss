import { leadSourceLabel } from "@/lib/leads";
import { calendarDaysAgo } from "@/lib/format";
import {
  WORK_COLUMN_LABELS,
  boardLensMatches,
  isShelvedWorkColumn,
  type BoardCue,
  type WorkColumn,
} from "@/lib/work-board";
import type { Job, JobMarket } from "@/lib/types";

/** Lenses above the jobs desk. Mine is the viewer's own book; the rest match the board cues. */
export type JobsDeskLens = "all" | "mine" | "follow_up" | "aging" | "stale" | "no_estimate";

export type JobsDeskFacts = {
  column: WorkColumn;
  value: number;
  cue: BoardCue;
  activityAt: string | null;
  ownerId: string;
  sourceKey: string;
  market: JobMarket;
  trades: readonly string[];
  deleted: boolean;
};

/** One job, ready for a board card or a list row. */
export type JobsDeskRow = JobsDeskFacts & {
  job: Job;
  name: string;
  address: string;
  source: string;
  repMark: string;
  repName: string;
  activityLabel: string;
};

export type JobsDeskQuery = {
  lens: JobsDeskLens;
  viewerId: string;
  ownerIds?: Set<string> | null;
  /** Empty shows every source. `__none` is jobs with no source stored. */
  source: string;
  market: "" | JobMarket;
  trade: string;
};

/** Lead through punch, plus on hold. Complete and shelved work stay behind Show closed. */
export function isOpenWorkColumn(column: WorkColumn) {
  return column !== "complete" && !isShelvedWorkColumn(column);
}

export const OPEN_BOARD_COLUMNS: WorkColumn[] = [
  "lead",
  "inspection",
  "proposal_sent",
  "supplementing",
  "in_progress",
  "punch",
];

export const JOBS_LIST_PAGE = 25;

/** Columns a person can hide on the list. The job name stays. */
export const JOBS_LIST_COLUMNS = [
  { id: "code", label: "Code" },
  { id: "stage", label: "Stage" },
  { id: "value", label: "Value" },
  { id: "rep", label: "Rep" },
  { id: "source", label: "Source" },
  { id: "activity", label: "Activity" },
  { id: "health", label: "Health" },
] as const;

export type JobsListColumnId = (typeof JOBS_LIST_COLUMNS)[number]["id"];

const NONE_SOURCE = "__none";

export function jobsDeskPasses(row: JobsDeskFacts, query: JobsDeskQuery) {
  if (query.ownerIds && !query.ownerIds.has(row.ownerId)) return false;
  if (query.source === NONE_SOURCE) {
    if (row.sourceKey) return false;
  } else if (query.source && row.sourceKey !== query.source) {
    return false;
  }
  if (query.market && row.market !== query.market) return false;
  if (query.trade && !row.trades.includes(query.trade)) return false;
  if (query.lens === "mine") return row.ownerId === query.viewerId;
  if (query.lens === "all") return true;
  return boardLensMatches(query.lens, row.cue, row.value);
}

export function jobsDeskLensCounts(rows: readonly JobsDeskFacts[], query: Omit<JobsDeskQuery, "lens">) {
  const base = rows.filter((row) => jobsDeskPasses(row, { ...query, lens: "all" }));
  const open = base.filter((row) => isOpenWorkColumn(row.column));
  return {
    all: base.length,
    follow_up: open.filter((row) => row.cue.tone === "attention").length,
    aging: open.filter((row) => row.cue.tone === "aging").length,
    stale: open.filter((row) => row.cue.tone === "stale").length,
    no_estimate: open.filter((row) => row.value <= 0).length,
  };
}

export function openBookStats(rows: readonly { column: WorkColumn; value: number }[]) {
  let count = 0;
  let value = 0;
  for (const row of rows) {
    if (!isOpenWorkColumn(row.column)) continue;
    count += 1;
    value += row.value;
  }
  return { count, value };
}

export function closedJobCount(rows: readonly { column: WorkColumn }[]) {
  return rows.filter((row) => !isOpenWorkColumn(row.column)).length;
}

/** Share of open contract value, for the thin bar under a column total. */
export function openShare(value: number, openTotal: number) {
  if (openTotal <= 0 || value <= 0) return { percent: 0, label: "0% of open" };
  const percent = (value / openTotal) * 100;
  const label = percent < 1 ? "<1% of open" : `${Math.round(percent)}% of open`;
  return { percent: Math.min(100, percent), label };
}

export function activityIndex(
  activities: readonly { entityType: string; entityId: string; createdAt: string }[],
) {
  const map = new Map<string, string>();
  for (const activity of activities) {
    const key = `${activity.entityType}:${activity.entityId}`;
    const prev = map.get(key);
    if (!prev || activity.createdAt > prev) map.set(key, activity.createdAt);
  }
  return map;
}

export function latestActivityAt(
  index: ReadonlyMap<string, string>,
  jobId: string,
  opportunityId: string | null,
  fallback: string | null,
) {
  const jobAt = index.get(`job:${jobId}`) ?? "";
  const opportunityAt = opportunityId ? (index.get(`opportunity:${opportunityId}`) ?? "") : "";
  const latest = jobAt > opportunityAt ? jobAt : opportunityAt;
  return latest || fallback || null;
}

export function activityAgeLabel(iso: string | null, now = new Date()) {
  if (!iso) return "No activity";
  const days = calendarDaysAgo(iso, now);
  if (days === null) return "No activity";
  if (days <= 0) return "Today";
  return `${days}d ago`;
}

/** Board cards shorten a viewed proposal to Follow up and keep the age on the other cues. */
export function boardPillLabel(cue: BoardCue) {
  if (cue.tone === "attention") return "Follow up";
  return cue.label;
}

/** The list already has an activity column, so steady cues drop the repeated age. */
export function listHealthLabel(cue: BoardCue) {
  if (cue.tone === "steady" || cue.tone === "fresh") {
    return cue.label.split(" · ")[0] ?? cue.label;
  }
  return cue.label;
}

export function jobSourceLine(sourceKey: string, referralName?: string | null) {
  const label = leadSourceLabel(sourceKey);
  if (!label) return "Not set";
  const referral = referralName?.trim() ?? "";
  if (referral && (sourceKey === "referral" || sourceKey === "realtor")) {
    return `${label} · ${referral}`;
  }
  return label;
}

export function compareJobsByActivity<T extends { activityAt: string | null; name: string }>(
  direction: "asc" | "desc",
) {
  return (left: T, right: T) => {
    const a = left.activityAt ?? "";
    const b = right.activityAt ?? "";
    if (a !== b) {
      if (!a) return 1;
      if (!b) return -1;
      const order = a < b ? -1 : 1;
      return direction === "asc" ? order : -order;
    }
    return left.name.localeCompare(right.name);
  };
}

export function listRowsForStage<T extends { column: WorkColumn }>(
  rows: readonly T[],
  showClosed: boolean,
  stage: WorkColumn | null,
) {
  return rows.filter((row) => {
    if (stage) return row.column === stage;
    if (showClosed) return true;
    return isOpenWorkColumn(row.column);
  });
}

function csvCell(value: string) {
  if (/[",\n]/.test(value)) return `"${value.replaceAll('"', '""')}"`;
  return value;
}

export type JobsDeskCsvRow = {
  name: string;
  address: string;
  code: string;
  column: WorkColumn;
  value: number;
  repName: string;
  source: string;
  activityLabel: string;
  health: string;
};

export function jobsDeskCsv(rows: readonly JobsDeskCsvRow[]) {
  const header = ["Job", "Address", "Code", "Stage", "Value", "Rep", "Source", "Activity", "Health"];
  const lines = rows.map((row) =>
    [
      row.name,
      row.address,
      row.code,
      WORK_COLUMN_LABELS[row.column],
      String(Math.round(row.value)),
      row.repName,
      row.source,
      row.activityLabel,
      row.health,
    ]
      .map(csvCell)
      .join(","),
  );
  return [header.join(","), ...lines].join("\n");
}

export { NONE_SOURCE };
