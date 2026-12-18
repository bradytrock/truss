import { localYmd } from "@/lib/format";
import { acceptedAmountForJob } from "@/lib/estimate-totals";
import { isDeletedJob } from "@/lib/job-record";
import { boardValue, workColumnFor, WORK_COLUMNS, WORK_COLUMN_LABELS } from "@/lib/work-board";
import {
  LEAD_SOURCE_LABELS,
  PROJECT_TYPE_LABELS,
  closingRate,
  type CrmState,
  type Estimate,
  type EstimateLine,
  type Job,
  type LeadSource,
  type Opportunity,
  type PipelineStage,
  type ProjectType,
  type StaffMember,
} from "@/lib/types";
import { isJobWon, isOpportunityWon, jobWonAt } from "@/lib/won";
import { accessScope, narrowestScope, staffForReports, type AccessScope } from "@/lib/visibility";

export function yearOf(value: string | null | undefined) {
  if (!value) return null;
  const year = Number(value.slice(0, 4));
  return Number.isFinite(year) ? year : null;
}

export type DatePreset = "7" | "mtd" | "30" | "90" | "quarter" | "ytd" | "all";
export type ReportTab =
  | "overview"
  | "jobs"
  | "leads"
  | "workflow"
  | "pipeline"
  | "team"
  | "lost"
  | "cards"
  | "bd";

export const DATE_PRESETS: { id: DatePreset; label: string }[] = [
  { id: "7", label: "Last 7 days" },
  { id: "mtd", label: "Month to date" },
  { id: "30", label: "Last 30 days" },
  { id: "90", label: "Last 90 days" },
  { id: "ytd", label: "Year to date" },
  { id: "all", label: "All time" },
];

/**
 * Tabs in display order. `teamOnly` needs a seat that sees other people's
 * numbers; `bdOnly` is the BD / ROI report for business development seats
 * and company-wide seats.
 */
export const REPORT_TABS: { id: ReportTab; label: string; teamOnly?: boolean; bdOnly?: boolean }[] = [
  { id: "overview", label: "Overview" },
  { id: "jobs", label: "Jobs" },
  { id: "leads", label: "Lead performance" },
  { id: "workflow", label: "Workflow" },
  { id: "pipeline", label: "Pipeline" },
  { id: "team", label: "Team", teamOnly: true },
  { id: "lost", label: "Lost jobs" },
  { id: "cards", label: "Card activity" },
  { id: "bd", label: "BD / ROI", bdOnly: true },
];

/** Tabs that ignore the shared date range and say so in the header. */
export const UNDATED_REPORT_TABS: ReadonlySet<ReportTab> = new Set(["pipeline", "cards", "bd"]);

export const REPORT_SCOPE_LABELS: Record<AccessScope, string> = {
  own: "My jobs",
  bd: "My book",
  team: "My team",
  company: "Company",
};

export const REPORT_QUALIFIED_STAGES: ReadonlySet<PipelineStage> = new Set([
  "estimating",
  "inspection",
  "bid_submitted",
  "interview",
  "supplementing",
  "awarded",
]);

export type ReportBook = Pick<
  CrmState,
  "staff" | "jobs" | "opportunities" | "contacts" | "estimates" | "estimateLines" | "payments" | "expenses"
>;

export type SourceRow = {
  source: string;
  incoming: number;
  qualified: number;
  won: number;
  wonValue: number;
  avgWon: number;
  newToQualified: number;
  qualifiedClose: number;
};

export type TeamRow = {
  staff: StaffMember;
  won: number;
  wonValue: number;
  lost: number;
  assigned: number;
  qualified: number;
  closeRate: number;
  qualifiedClose: number;
  avgJob: number;
};

export type LostReasonRow = {
  reason: string;
  count: number;
  value: number;
  pctCount: number;
  pctValue: number;
  avgValue: number;
  avgDays: number;
};

export type WorkflowRow = {
  label: string;
  winRate: number;
  won: number;
  lost: number;
  pending: number;
  total: number;
  wonValue: number;
  lostValue: number;
  pendingValue: number;
  totalValue: number;
  share: number;
};

export type PipelineRow = {
  id: string;
  label: string;
  count: number;
  value: number;
};

export type MonthlyRow = { key: string; label: string; count: number; value: number };

export type LostJobRow = {
  id: string;
  name: string;
  location: string;
  source: string;
  owner: string;
  value: number;
  reason: string;
  createdAt: string;
  days: number | null;
};

export type PerformanceReport = {
  year: number;
  scope: AccessScope;
  range: { start: string | null; end: string };
  kpis: {
    totalJobs: number;
    totalValue: number;
    avgJob: number;
    lostCount: number;
    lostAvg: number;
    lostTotal: number;
    highestLost: number;
    highestLostJob: { name: string; reason: string } | null;
    topLostReason: string;
    topLostReasonCount: number;
    daysToLoss: number;
    incoming: number;
    unqualified: number;
    /** Leads that moved past Lead in this range, including Inspection. */
    qualified: number;
    /** Leads opened in this range that went on to sign. Drives close rates. */
    wonLeads: number;
    daysToSold: number;
    newToQualified: number;
    qualifiedClose: number;
    closeRate: number;
    wonCount: number;
    wonValue: number;
    daysToComplete: number;
  };
  /** Month key (YYYY-MM) of the range end, so charts can mark the month still in progress. */
  currentMonthKey: string;
  monthlyWon: MonthlyRow[];
  monthlyOpened: MonthlyRow[];
  monthlyCash: MonthlyRow[];
  bySource: SourceRow[];
  byTeam: TeamRow[];
  lostReasons: LostReasonRow[];
  lostJobs: LostJobRow[];
  byProjectType: WorkflowRow[];
  pipeline: PipelineRow[];
  highlights: {
    topCloser: TeamRow | null;
    biggestJob: { name: string; value: number; owner: string } | null;
    mostAssigned: TeamRow | null;
    mostQualified: TeamRow | null;
  };
};

export function rangeForPreset(preset: DatePreset, now = new Date()) {
  const end = localYmd(now);
  if (preset === "all") return { start: null as string | null, end };
  if (preset === "mtd") {
    return { start: `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-01`, end };
  }
  if (preset === "ytd") return { start: `${now.getFullYear()}-01-01`, end };
  if (preset === "quarter") {
    const startMonth = Math.floor(now.getMonth() / 3) * 3;
    return { start: `${now.getFullYear()}-${String(startMonth + 1).padStart(2, "0")}-01`, end };
  }
  const days = preset === "7" ? 7 : preset === "30" ? 30 : 90;
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - days);
  return { start: localYmd(start), end };
}

function ymd(iso: string | null | undefined) {
  return iso ? iso.slice(0, 10) : "";
}

function inRange(iso: string | null | undefined, start: string | null, end: string) {
  const value = ymd(iso);
  if (!value) return false;
  if (start && value < start) return false;
  return value <= end;
}

export function isInReportRange(iso: string | null | undefined, range: { start: string | null; end: string }) {
  return inRange(iso, range.start, range.end);
}

function monthKey(iso: string) {
  return iso.slice(0, 7);
}

function shiftMonthKey(key: string, delta: number) {
  const [year, month] = key.split("-").map(Number);
  const date = new Date(year, month - 1 + delta, 1, 12);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

function monthKeysInRange(start: string | null, end: string, earliest?: string | null) {
  const endKey = monthKey(end);
  let firstKey = start ? monthKey(start) : earliest ? monthKey(earliest) : shiftMonthKey(endKey, -11);
  if (!start && earliest) {
    const floor = shiftMonthKey(endKey, -23);
    if (firstKey < floor) firstKey = floor;
  }
  if (!firstKey || firstKey > endKey) firstKey = endKey;
  const keys: string[] = [];
  let cursor = firstKey;
  while (cursor <= endKey) {
    keys.push(cursor);
    const next = shiftMonthKey(cursor, 1);
    if (next === cursor) break;
    cursor = next;
  }
  return keys;
}

function emptyMonth(key: string, withYear: boolean) {
  return { key, label: monthLabel(key, withYear), opened: 0, won: 0, wonValue: 0, cash: 0, spend: 0 };
}

/** "Jan" inside a single year; "Jan 26" once the chart spans a year boundary. */
export function monthLabel(key: string, withYear: boolean) {
  const [year, month] = key.split("-");
  return new Date(Number(year), Number(month) - 1, 1).toLocaleDateString(
    "en-US",
    withYear ? { month: "short", year: "2-digit" } : { month: "short" },
  );
}

function daysBetween(from: string | null | undefined, to: string | null | undefined) {
  const a = ymd(from);
  const b = ymd(to);
  if (!a || !b) return null;
  const ms = Date.parse(`${b}T12:00:00`) - Date.parse(`${a}T12:00:00`);
  if (!Number.isFinite(ms)) return null;
  return Math.max(0, Math.round(ms / 86_400_000));
}

function avg(values: number[]) {
  if (!values.length) return 0;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function sourceKey(record: { leadSource?: LeadSource | "" }) {
  return record.leadSource || "unsourced";
}

function sourceLabel(key: string) {
  if (key === "unsourced") return "Unsourced";
  return LEAD_SOURCE_LABELS[key as LeadSource] ?? key;
}

function jobOwner(job: Job, staff: StaffMember[]) {
  return (
    staff.find((member) => member.id === job.ownerStaffId) ??
    staff.find((member) => member.name === job.projectManager || member.name === job.salesRep)
  );
}

function opportunityOwner(opportunity: Opportunity, staff: StaffMember[]) {
  return (
    staff.find((member) => member.id === opportunity.ownerStaffId) ??
    staff.find((member) => member.name === opportunity.estimator)
  );
}

/** Team leaderboard credits the production seat once. Business development is reported on BD / ROI, so a BD owner falls through to the estimator. */
export function leaderboardOwner(opportunity: Opportunity, staff: StaffMember[]) {
  const owner = staff.find((member) => member.id === opportunity.ownerStaffId);
  const estimator = staff.find((member) => member.name === opportunity.estimator);
  return [owner, estimator].find((member) => member && member.role !== "business_development");
}

function jobBookValue(
  job: Job,
  estimates: Estimate[],
  lines: EstimateLine[],
  opportunities: Opportunity[],
) {
  const opportunity = opportunities.find((item) => item.id === job.opportunityId);
  const signed = acceptedAmountForJob(job, estimates, lines, job.market);
  return boardValue(job, opportunity, signed);
}

function wonAmount(
  job: Job,
  estimates: Estimate[],
  lines: EstimateLine[],
  opportunities: Opportunity[],
) {
  const signed = acceptedAmountForJob(job, estimates, lines, job.market);
  if (signed > 0) return signed;
  if (job.contractValue > 0) return job.contractValue;
  return opportunities.find((item) => item.id === job.opportunityId)?.value ?? 0;
}

export function wonAmountForOpportunity(
  opportunity: Opportunity,
  jobs: Job[],
  estimates: Estimate[],
  lines: EstimateLine[],
) {
  const job = jobs.find((item) => item.opportunityId === opportunity.id);
  if (job) return wonAmount(job, estimates, lines, [opportunity]);
  const signed = acceptedAmountForJob(
    { id: "", opportunityId: opportunity.id },
    estimates,
    lines,
    opportunity.market,
  );
  if (signed > 0) return signed;
  return opportunity.value;
}

export function buildPerformance(
  book: ReportBook,
  viewer: StaffMember,
  preset: DatePreset,
  now = new Date(),
  viewScope?: AccessScope,
): PerformanceReport {
  const range = rangeForPreset(preset, now);
  const scope = narrowestScope(accessScope(viewer.role), viewScope);
  // Jobs and leads are already limited by scopeBook in the CRM store.
  // Re-filter only by date here so superintendent-assigned work still counts.
  const roster = staffForReports(viewer, book.staff, viewScope);

  const liveJobs = book.jobs.filter((job) => !isDeletedJob(job));
  const estimates = book.estimates ?? [];
  const estimateLines = book.estimateLines ?? [];
  const payments = book.payments ?? [];
  const expenses = book.expenses ?? [];
  const jobs = liveJobs.filter((job) => inRange(job.startDate, range.start, range.end));
  const opportunities = book.opportunities.filter((item) =>
    inRange(item.createdAt, range.start, range.end)
  );
  const soldJobs = liveJobs.filter((job) =>
    inRange(jobWonAt(job, estimates, book.opportunities), range.start, range.end),
  );
  const soldIds = new Set(soldJobs.map((job) => job.id));
  const lost = opportunities.filter((item) => item.stage === "lost");
  const unqualified = opportunities.filter((item) => item.stage === "unqualified");
  const qualified = opportunities.filter((item) => REPORT_QUALIFIED_STAGES.has(item.stage));
  const wonOpps = opportunities.filter((item) => isOpportunityWon(item, estimates, liveJobs));

  const lostValues = lost.map((item) => item.value);
  const lossDays = lost
    .map((item) => daysBetween(item.createdAt, range.end))
    .filter((value): value is number => value !== null);
  const soldDays = soldJobs
    .map((job) => {
      const linked = job.opportunityId
        ? book.opportunities.find((item) => item.id === job.opportunityId)
        : undefined;
      const wonAt = jobWonAt(job, estimates, book.opportunities);
      return daysBetween(linked?.createdAt ?? wonAt, wonAt);
    })
    .filter((value): value is number => value !== null);
  const completeDays = soldJobs
    .filter((job) => job.status === "complete")
    .map((job) => daysBetween(job.startDate, job.substantialCompletion))
    .filter((value): value is number => value !== null);

  const reasonMap = new Map<string, { count: number; value: number; days: number[] }>();
  for (const item of lost) {
    const reason = item.lostReason?.trim() || "No reason recorded";
    const bucket = reasonMap.get(reason) ?? { count: 0, value: 0, days: [] };
    bucket.count += 1;
    bucket.value += item.value;
    const days = daysBetween(item.createdAt, range.end);
    if (days !== null) bucket.days.push(days);
    reasonMap.set(reason, bucket);
  }
  const lostTotal = lostValues.reduce((sum, value) => sum + value, 0);
  const lostReasons: LostReasonRow[] = [...reasonMap.entries()]
    .map(([reason, bucket]) => ({
      reason,
      count: bucket.count,
      value: bucket.value,
      pctCount: lost.length ? bucket.count / lost.length : 0,
      pctValue: lostTotal ? bucket.value / lostTotal : 0,
      avgValue: bucket.count ? bucket.value / bucket.count : 0,
      avgDays: avg(bucket.days),
    }))
    .sort((a, b) => b.value - a.value);

  const earliest =
    [
      ...liveJobs.map((job) => job.startDate),
      ...book.opportunities.map((item) => item.createdAt),
      ...payments.map((item) => item.paidAt),
      ...expenses.map((item) => item.incurredAt),
    ]
      .filter(Boolean)
      .sort()[0] ?? null;
  const monthKeys = monthKeysInRange(range.start, range.end, earliest);
  const spansYears = new Set(monthKeys.map((key) => key.slice(0, 4))).size > 1;
  const monthBuckets = new Map(monthKeys.map((key) => [key, emptyMonth(key, spansYears)]));
  function intoMonth(iso: string | null | undefined) {
    if (!iso) return undefined;
    return monthBuckets.get(monthKey(iso));
  }
  for (const job of liveJobs) {
    const bucket = intoMonth(job.startDate);
    if (bucket) bucket.opened += 1;
  }
  for (const job of soldJobs) {
    const bucket = intoMonth(jobWonAt(job, estimates, book.opportunities));
    if (!bucket) continue;
    bucket.won += 1;
    bucket.wonValue += wonAmount(job, estimates, estimateLines, book.opportunities);
  }
  for (const payment of payments) {
    const bucket = intoMonth(payment.paidAt);
    if (bucket) bucket.cash += payment.amount;
  }
  for (const expense of expenses) {
    const bucket = intoMonth(expense.incurredAt);
    if (bucket) bucket.spend += expense.amount;
  }
  const monthly = monthKeys.map((key) => monthBuckets.get(key)!);
  const monthlyWon = monthly.map((row) => ({
    key: row.key,
    label: row.label,
    count: row.won,
    value: row.wonValue,
  }));
  const monthlyOpened = monthly.map((row) => ({
    key: row.key,
    label: row.label,
    count: row.opened,
    value: row.opened,
  }));
  const monthlyCash = monthly.map((row) => ({
    key: row.key,
    label: row.label,
    count: 0,
    value: row.cash,
  }));

  const sourceMap = new Map<string, SourceRow>();
  for (const opportunity of opportunities) {
    const key = sourceKey(opportunity);
    const row = sourceMap.get(key) ?? {
      source: sourceLabel(key),
      incoming: 0,
      qualified: 0,
      won: 0,
      wonValue: 0,
      avgWon: 0,
      newToQualified: 0,
      qualifiedClose: 0,
    };
    row.incoming += 1;
    if (REPORT_QUALIFIED_STAGES.has(opportunity.stage)) row.qualified += 1;
    if (opportunity.stage !== "unqualified" && isOpportunityWon(opportunity, estimates, liveJobs)) {
      row.won += 1;
      row.wonValue += wonAmountForOpportunity(opportunity, liveJobs, estimates, estimateLines);
    }
    sourceMap.set(key, row);
  }
  const bySource = [...sourceMap.values()]
    .map((row) => ({
      ...row,
      avgWon: row.won ? row.wonValue / row.won : 0,
      newToQualified: row.incoming ? row.qualified / row.incoming : 0,
      qualifiedClose: row.qualified ? row.won / row.qualified : 0,
    }))
    .sort((a, b) => b.incoming - a.incoming);

  const teamMap = new Map<string, TeamRow>();
  for (const member of roster) {
    if (member.role === "business_development") continue;
    teamMap.set(member.id, {
      staff: member,
      won: 0,
      wonValue: 0,
      lost: 0,
      assigned: 0,
      qualified: 0,
      closeRate: 0,
      qualifiedClose: 0,
      avgJob: 0,
    });
  }
  for (const opportunity of opportunities) {
    const owner = leaderboardOwner(opportunity, book.staff);
    if (!owner || !teamMap.has(owner.id)) continue;
    const row = teamMap.get(owner.id)!;
    row.assigned += 1;
    if (opportunity.stage !== "unqualified" && REPORT_QUALIFIED_STAGES.has(opportunity.stage)) row.qualified += 1;
    if (opportunity.stage === "lost") row.lost += 1;
    if (opportunity.stage !== "unqualified" && isOpportunityWon(opportunity, estimates, liveJobs)) {
      row.won += 1;
      row.wonValue += wonAmountForOpportunity(opportunity, liveJobs, estimates, estimateLines);
    }
  }
  const byTeam = [...teamMap.values()]
    .map((row) => {
      return {
        ...row,
        closeRate: closingRate(row.won, row.lost),
        qualifiedClose: row.qualified ? row.won / row.qualified : 0,
        avgJob: row.won ? row.wonValue / row.won : 0,
      };
    })
    .filter((row) => row.assigned > 0 || row.won > 0)
    .sort((a, b) => b.wonValue - a.wonValue);

  const typeBuckets = new Map<
    string,
    { won: number; lost: number; pending: number; wonValue: number; lostValue: number; pendingValue: number }
  >();
  function typeBucket(label: string) {
    const current = typeBuckets.get(label) ?? {
      won: 0,
      lost: 0,
      pending: 0,
      wonValue: 0,
      lostValue: 0,
      pendingValue: 0,
    };
    typeBuckets.set(label, current);
    return current;
  }
  for (const job of soldJobs) {
    const label = job.projectType ? PROJECT_TYPE_LABELS[job.projectType as ProjectType] : "Unspecified";
    const bucket = typeBucket(label);
    bucket.won += 1;
    bucket.wonValue += wonAmount(job, estimates, estimateLines, book.opportunities);
  }
  for (const job of jobs) {
    if (soldIds.has(job.id) || isJobWon(job, estimates, book.opportunities)) continue;
    const linked = job.opportunityId
      ? book.opportunities.find((item) => item.id === job.opportunityId)
      : undefined;
    if (linked?.stage === "unqualified") continue;
    const label = job.projectType ? PROJECT_TYPE_LABELS[job.projectType as ProjectType] : "Unspecified";
    const bucket = typeBucket(label);
    bucket.pending += 1;
    bucket.pendingValue += jobBookValue(job, estimates, estimateLines, book.opportunities);
  }
  for (const item of lost) {
    const bucket = typeBucket(PROJECT_TYPE_LABELS[item.projectType]);
    bucket.lost += 1;
    bucket.lostValue += item.value;
  }
  const typeRows = [...typeBuckets.entries()].map(([label, bucket]) => {
    const total = bucket.won + bucket.lost + bucket.pending;
    const totalValue = bucket.wonValue + bucket.lostValue + bucket.pendingValue;
    return {
      label,
      winRate: closingRate(bucket.won, bucket.lost),
      won: bucket.won,
      lost: bucket.lost,
      pending: bucket.pending,
      total,
      wonValue: bucket.wonValue,
      lostValue: bucket.lostValue,
      pendingValue: bucket.pendingValue,
      totalValue,
      share: 0,
    };
  });
  const grand = typeRows.reduce((sum, row) => sum + row.totalValue, 0) || 1;
  const byProjectType = typeRows
    .map((row) => ({ ...row, share: row.totalValue / grand }))
    .sort((a, b) => b.totalValue - a.totalValue);

  const pipeline: PipelineRow[] = WORK_COLUMNS.filter((column) => column !== "deleted").map((column) => {
    const rows = liveJobs.filter((job) => {
      const opportunity = job.opportunityId
        ? book.opportunities.find((item) => item.id === job.opportunityId)
        : undefined;
      return workColumnFor(job, opportunity) === column;
    });
    return {
      id: column,
      label: WORK_COLUMN_LABELS[column],
      count: rows.length,
      value: rows.reduce(
        (sum, job) => sum + jobBookValue(job, estimates, estimateLines, book.opportunities),
        0,
      ),
    };
  });

  const lostJobs: LostJobRow[] = lost.map((item) => {
    const owner = opportunityOwner(item, book.staff);
    return {
      id: item.id,
      name: item.name,
      location: item.location,
      source: sourceLabel(sourceKey(item)),
      owner: owner?.name ?? item.estimator,
      value: item.value,
      reason: item.lostReason?.trim() || "No reason recorded",
      createdAt: item.createdAt,
      days: daysBetween(item.createdAt, range.end),
    };
  });

  const topCloser =
    [...byTeam].sort((a, b) => b.closeRate - a.closeRate || b.wonValue - a.wonValue)[0] ?? null;
  const mostAssigned = [...byTeam].sort((a, b) => b.assigned - a.assigned)[0] ?? null;
  const mostQualified = [...byTeam].sort((a, b) => b.qualified - a.qualified)[0] ?? null;
  const biggest = [...soldJobs].sort(
    (a, b) =>
      wonAmount(b, estimates, estimateLines, book.opportunities) -
      wonAmount(a, estimates, estimateLines, book.opportunities),
  )[0];
  const countedWins = wonOpps.filter((item) => item.stage !== "unqualified");
  const soldValue = soldJobs.reduce(
    (sum, job) => sum + wonAmount(job, estimates, estimateLines, book.opportunities),
    0,
  );
  const highestLostLead = [...lost].sort((a, b) => b.value - a.value)[0];
  const topReason = [...lostReasons].sort((a, b) => b.count - a.count || b.value - a.value)[0];

  return {
    year: now.getFullYear(),
    scope,
    range,
    kpis: {
      totalJobs: soldJobs.length,
      totalValue: soldValue,
      avgJob: soldJobs.length ? soldValue / soldJobs.length : 0,
      lostCount: lost.length,
      lostAvg: avg(lostValues),
      lostTotal,
      highestLost: highestLostLead?.value ?? 0,
      highestLostJob: highestLostLead
        ? { name: highestLostLead.name, reason: highestLostLead.lostReason?.trim() || "No reason recorded" }
        : null,
      topLostReason: topReason?.reason ?? "—",
      topLostReasonCount: topReason?.count ?? 0,
      daysToLoss: avg(lossDays),
      incoming: opportunities.length,
      unqualified: unqualified.length,
      qualified: qualified.length,
      wonLeads: countedWins.length,
      daysToSold: avg(soldDays),
      newToQualified: opportunities.length ? qualified.length / opportunities.length : 0,
      qualifiedClose: qualified.length ? countedWins.length / qualified.length : 0,
      closeRate: closingRate(countedWins.length, lost.length),
      wonCount: soldJobs.length,
      wonValue: soldValue,
      daysToComplete: avg(completeDays),
    },
    currentMonthKey: monthKey(range.end),
    monthlyWon,
    monthlyOpened,
    monthlyCash,
    bySource,
    byTeam,
    lostReasons,
    lostJobs,
    byProjectType,
    pipeline,
    highlights: {
      topCloser,
      biggestJob: biggest
        ? {
            name: biggest.name,
            value: wonAmount(biggest, estimates, estimateLines, book.opportunities),
            owner: jobOwner(biggest, book.staff)?.name ?? biggest.projectManager,
          }
        : null,
      mostAssigned,
      mostQualified,
    },
  };
}

export function formatShare(value: number) {
  return `${(value * 100).toFixed(1)}%`;
}

/** "Jan 1 – Nov 23, 2026" inside one year; "Nov 1, 2025 – Jan 15, 2026" across years. */
export function rangeLabel(range: { start: string | null; end: string }) {
  const end = new Date(`${range.end}T12:00:00`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
  if (!range.start) return `Through ${end}`;
  const sameYear = range.start.slice(0, 4) === range.end.slice(0, 4);
  const start = new Date(`${range.start}T12:00:00`).toLocaleDateString(
    "en-US",
    sameYear ? { month: "short", day: "numeric" } : { month: "short", day: "numeric", year: "numeric" },
  );
  return `${start} – ${end}`;
}

/** Lost-job rows narrowed by a reason and a free-text needle over job name and address. */
export function filterLostJobs(rows: LostJobRow[], reason: string | null, query: string) {
  const needle = query.trim().toLowerCase();
  return rows.filter((row) => {
    if (reason && row.reason !== reason) return false;
    if (!needle) return true;
    return row.name.toLowerCase().includes(needle) || row.location.toLowerCase().includes(needle);
  });
}

export type TeamSortKey = "wonValue" | "won" | "closeRate" | "qualifiedClose" | "avgJob";

export function sortTeamRows(rows: TeamRow[], key: TeamSortKey, direction: "asc" | "desc" = "desc") {
  const sign = direction === "desc" ? -1 : 1;
  return [...rows].sort((a, b) => {
    const diff = a[key] - b[key];
    if (diff !== 0) return diff * sign;
    return b.wonValue - a.wonValue || a.staff.name.localeCompare(b.staff.name);
  });
}
