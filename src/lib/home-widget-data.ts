import { amountForEstimate } from "@/lib/estimate-totals";
import { formatCurrency, formatCurrencyFull, formatPhone } from "@/lib/format";
import type { HomeDeskModel } from "@/lib/home-desk";
import { dedupeJobsByOpportunity, isDeletedJob, jobAddress, jobRecordHref } from "@/lib/job-record";
import { messagesHref } from "@/lib/job-messages";
import { marketForEstimate } from "@/lib/market";
import { buildCrewWeekSummary } from "@/lib/schedule-dispatch";
import type { Estimate, EstimateLine, EstimateSignatureEvent, Job, Opportunity, ScheduleEvent, StaffMember, Team } from "@/lib/types";

export type HomeContact = { id: string; name: string; phone: string };

/* ---------- Proposals to chase ---------- */

export type ChaseRow = {
  id: string;
  number: string;
  title: string;
  place: string;
  amount: number;
  /** Days since it went out. */
  waiting: number;
  views: number;
  /** "Opened 3× · sent 6 days ago" */
  detail: string;
  href: string;
  textHref: string;
  phone: string;
  /** Hot when the homeowner opened it in the last two days. */
  hot: boolean;
};

export function proposalsToChase(input: {
  now?: Date;
  estimates: Estimate[];
  lines: EstimateLine[];
  signatureEvents: EstimateSignatureEvent[];
  jobs: Job[];
  opportunities: Opportunity[];
  contacts: HomeContact[];
  customerName: (job: Job) => string;
}): ChaseRow[] {
  const now = input.now ?? new Date();
  const jobs = new Map(input.jobs.filter((job) => !isDeletedJob(job)).map((job) => [job.id, job]));
  const opportunities = new Map(input.opportunities.map((item) => [item.id, item]));
  const contacts = new Map(input.contacts.map((contact) => [contact.id, contact]));
  const opens = new Map<string, string[]>();
  for (const event of input.signatureEvents) {
    if (event.kind !== "opened" || !event.estimateId) continue;
    const list = opens.get(event.estimateId) ?? [];
    list.push(event.createdAt);
    opens.set(event.estimateId, list);
  }
  const rows: ChaseRow[] = [];
  for (const estimate of input.estimates) {
    if (estimate.archivedAt) continue;
    if (estimate.status !== "sent" && estimate.status !== "viewed") continue;
    const job = estimate.jobId ? jobs.get(estimate.jobId) : undefined;
    if (estimate.jobId && !job) continue;
    const opportunity = estimate.opportunityId
      ? opportunities.get(estimate.opportunityId)
      : job?.opportunityId
        ? opportunities.get(job.opportunityId)
        : undefined;
    const contact =
      (estimate.contactId && contacts.get(estimate.contactId)) ||
      (job?.primaryContactId && contacts.get(job.primaryContactId)) ||
      (opportunity?.primaryContactId && contacts.get(opportunity.primaryContactId)) ||
      undefined;
    const sentAt = estimate.sentAt || estimate.createdAt;
    const waiting = daysBetween(sentAt, now);
    const viewed = (opens.get(estimate.id) ?? []).sort();
    const lastView = viewed.at(-1);
    const hot = Boolean(lastView && now.getTime() - new Date(lastView).getTime() <= 48 * 3_600_000);
    const title = (job && input.customerName(job)) || contact?.name || job?.name || opportunity?.name || "Proposal";
    const amount = amountForEstimate(estimate, input.lines, marketForEstimate(estimate, input.jobs, input.opportunities));
    const bits = [
      viewed.length ? `Opened ${viewed.length}×` : "Not opened yet",
      waiting <= 0 ? "sent today" : `sent ${waiting} day${waiting === 1 ? "" : "s"} ago`,
    ];
    rows.push({
      id: estimate.id,
      number: estimate.number || "",
      title,
      place: job ? jobAddress(job) || job.location : opportunity?.location || "",
      amount,
      waiting,
      views: viewed.length,
      detail: bits.join(" · "),
      href: `/estimates/${estimate.id}`,
      textHref: job || contact ? messagesHref({ job: job?.id, contact: contact?.id, compose: true }) : "",
      phone: contact?.phone || "",
      hot,
    });
  }
  return rows.sort((left, right) => {
    if (left.hot !== right.hot) return left.hot ? -1 : 1;
    if (right.views !== left.views) return right.views - left.views;
    return right.waiting - left.waiting;
  });
}

export function chaseSummary(rows: ChaseRow[]) {
  const amount = rows.reduce((sum, row) => sum + row.amount, 0);
  if (!rows.length) return "Nothing unsigned";
  return `${rows.length} unsigned · ${formatCurrency(amount)}`;
}

/* ---------- Hot signals ---------- */

export type HotSignal = {
  id: string;
  who: string;
  number: string;
  /** "12m ago" */
  when: string;
  at: string;
  views: number;
  href: string;
  phone: string;
  textHref: string;
};

/** Homeowners who opened a proposal in the last 48 hours, most recent first. */
export function hotSignals(input: {
  now?: Date;
  estimates: Estimate[];
  signatureEvents: EstimateSignatureEvent[];
  jobs: Job[];
  contacts: HomeContact[];
  hours?: number;
}): HotSignal[] {
  const now = input.now ?? new Date();
  const window = (input.hours ?? 48) * 3_600_000;
  const estimates = new Map(input.estimates.filter((estimate) => !estimate.archivedAt).map((estimate) => [estimate.id, estimate]));
  const jobs = new Map(input.jobs.map((job) => [job.id, job]));
  const contacts = new Map(input.contacts.map((contact) => [contact.id, contact]));
  const byEstimate = new Map<string, EstimateSignatureEvent[]>();
  for (const event of input.signatureEvents) {
    if (event.kind !== "opened") continue;
    const estimate = estimates.get(event.estimateId);
    if (!estimate || estimate.status === "accepted" || estimate.status === "declined") continue;
    const age = now.getTime() - new Date(event.createdAt).getTime();
    if (!Number.isFinite(age) || age < -3_600_000) continue;
    const list = byEstimate.get(event.estimateId) ?? [];
    list.push(event);
    byEstimate.set(event.estimateId, list);
  }
  const rows: HotSignal[] = [];
  for (const [estimateId, events] of byEstimate) {
    const sorted = [...events].sort((left, right) => right.createdAt.localeCompare(left.createdAt));
    const latest = sorted[0];
    if (now.getTime() - new Date(latest.createdAt).getTime() > window) continue;
    const estimate = estimates.get(estimateId) as Estimate;
    const job = estimate.jobId ? jobs.get(estimate.jobId) : undefined;
    const contact =
      (latest.contactId && contacts.get(latest.contactId)) ||
      (estimate.contactId && contacts.get(estimate.contactId)) ||
      (job?.primaryContactId && contacts.get(job.primaryContactId)) ||
      undefined;
    rows.push({
      id: `hot-${estimateId}`,
      who: latest.signerName.trim() || contact?.name || "A homeowner",
      number: estimate.number || "",
      when: relative(latest.createdAt, now),
      at: latest.createdAt,
      views: sorted.length,
      href: job ? jobRecordHref(job.id) : `/estimates/${estimate.id}`,
      phone: contact?.phone && formatPhone(contact.phone) !== "—" ? contact.phone : "",
      textHref: job || contact ? messagesHref({ job: job?.id, contact: contact?.id, compose: true }) : "",
    });
  }
  return rows.sort((left, right) => right.at.localeCompare(left.at));
}

/* ---------- Unscheduled jobs ---------- */

export type UnscheduledJob = {
  id: string;
  title: string;
  code: string;
  stage: "precon" | "in_progress";
  place: string;
  href: string;
};

export type UnscheduledModel = {
  inProgress: number;
  precon: number;
  /** "15 jobs in progress and 63 in precon have no date on the calendar." */
  summary: string;
  jobs: UnscheduledJob[];
};

/** Active jobs with nothing on the calendar from today on. */
export function unscheduledJobs(input: {
  now?: Date;
  jobs: Job[];
  events: ScheduleEvent[];
  customerName: (job: Job) => string;
}): UnscheduledModel {
  const now = input.now ?? new Date();
  const since = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const scheduled = new Set<string>();
  for (const event of input.events) {
    if (!event.jobId) continue;
    const start = new Date(event.startsAt).getTime();
    if (Number.isFinite(start) && start >= since) scheduled.add(event.jobId);
  }
  const jobs = dedupeJobsByOpportunity(input.jobs)
    .filter((job) => !isDeletedJob(job))
    .filter((job) => (job.status === "precon" || job.status === "in_progress") && !scheduled.has(job.id))
    .sort((left, right) => (left.status === right.status ? left.startDate.localeCompare(right.startDate) : left.status === "in_progress" ? -1 : 1));
  const inProgress = jobs.filter((job) => job.status === "in_progress").length;
  const precon = jobs.length - inProgress;
  const parts: string[] = [];
  if (inProgress) parts.push(`${inProgress} job${inProgress === 1 ? "" : "s"} in progress`);
  if (precon) parts.push(`${precon} in precon`);
  return {
    inProgress,
    precon,
    summary: parts.length ? `${parts.join(" and ")} ${jobs.length === 1 ? "has" : "have"} nothing on the calendar yet.` : "Every active job has a date on the calendar.",
    jobs: jobs.map((job) => ({
      id: job.id,
      title: input.customerName(job) || job.name || job.code,
      code: job.code,
      stage: job.status as "precon" | "in_progress",
      place: jobAddress(job) || job.location,
      href: jobRecordHref(job.id),
    })),
  };
}

/* ---------- Crew schedule ---------- */

export type CrewScheduleRow = {
  key: string;
  label: string;
  scheduledHours: number;
  capacityHours: number;
  overloadedDays: number;
  openSlots: number;
  href: string;
};

export function crewScheduleModel(input: {
  teams: Team[];
  staff: StaffMember[];
  events: ScheduleEvent[];
  now?: Date;
}): { summary: string; rows: CrewScheduleRow[] } {
  const rows = buildCrewWeekSummary({
    teams: input.teams,
    staff: input.staff,
    events: input.events,
    anchor: input.now ?? new Date(),
  })
    .filter((row) => row.lane.key !== "unassigned" || row.scheduledHours > 0)
    .map((row) => ({
      key: row.lane.key,
      label: row.lane.label,
      scheduledHours: row.scheduledHours,
      capacityHours: row.capacityHours,
      overloadedDays: row.overloadedDays,
      openSlots: row.openSlots,
      href: "/schedule",
    }));
  const overloaded = rows.filter((row) => row.overloadedDays > 0).length;
  const open = rows.reduce((sum, row) => sum + row.openSlots, 0);
  const summary =
    rows.length === 0
      ? "Add crews in Settings to see capacity on the dispatch board."
      : overloaded > 0
        ? `${overloaded} crew${overloaded === 1 ? "" : "s"} over capacity this week · ${open} open day slot${open === 1 ? "" : "s"}.`
        : `${open} open crew-day slot${open === 1 ? "" : "s"} this week.`;
  return { summary, rows };
}

/* ---------- Inspections due ---------- */

export type InspectionDueRow = {
  id: string;
  title: string;
  code: string;
  place: string;
  href: string;
};

export function inspectionsDue(input: {
  now?: Date;
  jobs: Job[];
  events: ScheduleEvent[];
  customerName: (job: Job) => string;
}): { summary: string; jobs: InspectionDueRow[] } {
  const now = input.now ?? new Date();
  const since = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const booked = new Set<string>();
  for (const event of input.events) {
    if (!event.jobId || event.kind !== "inspection") continue;
    const start = Date.parse(event.startsAt);
    if (Number.isFinite(start) && start >= since) booked.add(event.jobId);
  }
  const jobs = dedupeJobsByOpportunity(input.jobs)
    .filter((job) => !isDeletedJob(job))
    .filter((job) => job.status === "precon" || job.status === "in_progress" || job.status === "punch")
    .filter((job) => !booked.has(job.id))
    .slice(0, 12)
    .map((job) => ({
      id: job.id,
      title: input.customerName(job) || job.name || job.code,
      code: job.code,
      place: jobAddress(job) || job.location,
      href: jobRecordHref(job.id),
    }));
  const summary =
    jobs.length === 0
      ? "Every active job already has an inspection booked from today on."
      : `${jobs.length} job${jobs.length === 1 ? "" : "s"} still need an inspection on the calendar.`;
  return { summary, jobs };
}

/* ---------- Cassio brief ---------- */

/** Two sentences: where things stand, then the one thing to do first. */
export function cassioBrief(desk: HomeDeskModel): { status: string; next: string } {
  const { calls, reviews, money } = desk.counts;
  const waiting: string[] = [];
  if (calls) waiting.push(`${calls} callback${calls === 1 ? "" : "s"}`);
  if (reviews) waiting.push(`${reviews} review${reviews === 1 ? "" : "s"}`);
  if (money) waiting.push(`${money} money item${money === 1 ? "" : "s"}`);
  const listed = waiting.length ? `${joinList(waiting)} waiting` : "nothing waiting on you";
  const goal =
    desk.signed.quota > 0
      ? `${formatCurrency(desk.signed.amount)} signed this month, ${desk.signed.percent}% of the ${formatCurrency(desk.signed.quota)} goal with ${desk.signed.daysLeft} day${desk.signed.daysLeft === 1 ? "" : "s"} left`
      : `${formatCurrency(desk.signed.amount)} signed this month across ${desk.signed.count} contract${desk.signed.count === 1 ? "" : "s"}`;
  const status = `You have ${listed}, and ${goal}.`;

  let next: string;
  if (desk.proposals.count > 0) {
    next = `Start with the ${desk.proposals.count} unsigned proposal${desk.proposals.count === 1 ? "" : "s"} — ${formatCurrencyFull(desk.proposals.amount)} is sitting with homeowners.`;
  } else if (calls > 0) {
    next = `Start with the callbacks; ${desk.upcoming.length === 0 ? "the calendar is clear" : `you have ${desk.upcoming.length} thing${desk.upcoming.length === 1 ? "" : "s"} left today`}.`;
  } else if (desk.jobs.missingContract > 0) {
    next = `Fill in the contract value on ${desk.jobs.missingContract} active job${desk.jobs.missingContract === 1 ? "" : "s"} so the pipeline reads true.`;
  } else if (desk.attention.length > 0) {
    next = `Clean up ${desk.attention.length} flagged job record${desk.attention.length === 1 ? "" : "s"} before they spread.`;
  } else {
    next = "Nothing is on fire. Work the open leads.";
  }
  return { status, next };
}

/* ---------- helpers ---------- */

function joinList(items: string[]) {
  if (items.length <= 1) return items.join("");
  if (items.length === 2) return `${items[0]} and ${items[1]}`;
  return `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;
}

function daysBetween(iso: string | null | undefined, now: Date) {
  if (!iso) return 0;
  const then = new Date(iso).getTime();
  if (!Number.isFinite(then)) return 0;
  return Math.max(0, Math.floor((now.getTime() - then) / 86_400_000));
}

function relative(iso: string, now: Date) {
  const diffMin = Math.round((now.getTime() - new Date(iso).getTime()) / 60_000);
  if (diffMin < 1) return "just now";
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.round(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.round(diffHr / 24);
  return `${diffDay}d ago`;
}
