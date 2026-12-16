import { hasEstimateSignature } from "./estimate-signature.ts";
import { formatDateShort, localYmd, localYmdPlusDays } from "./format.ts";
import { isShelvedStage, type EstimateStatus, type JobStatus, type PipelineStage } from "./types.ts";
import type { WorkColumn } from "./work-board.ts";

/**
 * One sequence for the next thing to do on a job.
 * Sales runs call → text → inspection → estimate → send → supplement or follow-up → sold.
 * Setting an inspection on the calendar moves a lead to Inspection.
 * Sending the proposal moves the card to Proposal sent. This step opens that draft.
 * Submitting closeout moves the job to Complete.
 * Production starts only after the job is sold, then punch, closeout, and warranty.
 * The first open step is the next step. Call, text, and scheduling can sit together
 * before the inspection is on the calendar. The estimate waits for that visit.
 * A note, email, or meeting a person logged skips the call and the text.
 * The notes written when a lead is opened do not. Photos and a live estimate
 * already move past that intro, because they count as the visit or the draft.
 */
export const NEXT_STEP_IDS = [
  "call",
  "text",
  "schedule",
  "estimate",
  "send",
  "supplement",
  "follow_up",
  "sold",
  "production",
  "punch",
  "closeout",
  "warranty",
  "resume",
] as const;

export type NextStepId = (typeof NEXT_STEP_IDS)[number];

export type NextStep = {
  id: NextStepId;
  title: string;
  /** Button label. Empty when there is nothing to press. */
  action: string;
  /** Board column this action moves to. Null when the action stays on the record. */
  column: WorkColumn | null;
  /** Opportunity stage this action writes when it does not move a board column. */
  stage: PipelineStage | null;
  detail: string;
  /** When this step should be done. Null when the record has no clock for it. */
  dueAt: string | null;
  prompt: string;
};

export type NextStepFacts = {
  status?: JobStatus | null;
  stage?: PipelineStage | null;
  contractValue?: number;
  /** True once a call is logged. Omit when the caller has not looked. */
  contacted?: boolean;
  /** True once an outbound text is logged. */
  texted?: boolean;
  /** True when a visit is still on the calendar. */
  hasAppointment?: boolean;
  /** True when a visit already happened or site photos are on the job. */
  inspected?: boolean;
  hasDraft?: boolean;
  hasSent?: boolean;
  hasSigned?: boolean;
  /** An insurance claim exists and the carrier has not approved, closed, or denied it. */
  claimOpen?: boolean;
  firstName?: string;
  address?: string;
  code?: string;
  /** When the lead was opened. Drives the five-minute call clock. */
  openedAt?: string | null;
  /** Latest logged call. */
  lastCallAt?: string | null;
  /** A person logged a note, email, or meeting. Seed notes written at open do not count. */
  humanTouched?: boolean;
  /** Next visit still on the calendar. */
  appointmentAt?: string | null;
  /** When the live proposal went out. */
  sentAt?: string | null;
  /** Job start, used as the production clock. */
  startDate?: string | null;
  /** Clock for titles and deadlines. Defaults to the moment the step is read. */
  now?: Date;
};

const RELEASED_CLAIM = new Set(["approved", "depreciation", "closed", "denied"]);
const EARLY: readonly NextStepId[] = ["call", "text", "schedule"];
const SALES: readonly NextStepId[] = ["call", "text", "schedule", "estimate", "send", "supplement", "follow_up", "sold"];

type Gate = "open" | "done" | "skip" | "wait";

function booked(facts: NextStepFacts) {
  return facts.stage === "awarded" || (facts.contractValue ?? 0) > 0;
}

/** The inspection stage means the visit already happened, even without a calendar event. */
function visitDone(facts: NextStepFacts) {
  return facts.inspected === true || facts.stage === "inspection";
}

/** A draft, a sent proposal, or a visit already on file means the intro steps happened. */
function started(facts: NextStepFacts) {
  return Boolean(facts.hasDraft || facts.hasSent || facts.hasSigned || visitDone(facts));
}

function person(facts: NextStepFacts) {
  return facts.firstName?.trim() || "them";
}

function salesGate(id: NextStepId, facts: NextStepFacts): Gate {
  switch (id) {
    case "call":
      if (facts.contacted === true || facts.humanTouched === true || started(facts)) return "done";
      if (facts.contacted === false) return "open";
      return "skip";
    case "text":
      if (facts.texted === true || facts.humanTouched === true || started(facts)) return "done";
      if (facts.texted === false) return "open";
      return "skip";
    case "schedule":
      if (facts.hasAppointment === true || started(facts)) return "done";
      if (facts.hasAppointment === false) return "open";
      return "skip";
    case "estimate":
      if (facts.hasDraft || facts.hasSent || facts.hasSigned) return "done";
      if (facts.hasAppointment === false && !visitDone(facts)) return "wait";
      if (facts.hasDraft === false || facts.hasSent === false || facts.hasSigned === false) return "open";
      return "skip";
    case "send":
      if (facts.hasSent || facts.hasSigned) return "done";
      if (facts.hasDraft) return "open";
      if (facts.hasDraft === false) return "wait";
      return "skip";
    case "supplement":
      if (facts.claimOpen !== true) return "skip";
      if (facts.hasSigned) return "done";
      if (facts.hasSent || facts.stage === "supplementing" || facts.stage === "estimating") return "open";
      return "wait";
    case "follow_up":
      if (facts.hasSigned) return "done";
      if (facts.hasSent) return "open";
      if (facts.hasSent === false) return "wait";
      return "skip";
    case "sold":
      if (booked(facts)) return "done";
      if (facts.hasSigned) return "open";
      if (facts.hasSigned === false) return "wait";
      return "skip";
    default:
      return "skip";
  }
}

const CALL_WINDOW_MS = 5 * 60_000;
const TEXT_AFTER_CALL_MS = 15 * 60_000;
const OPEN_HOUR = 8;
const CLOSE_HOUR = 18;
const SAME_DAY_HOUR = 17;

const STOCK_NEXT_STEPS = new Set(["call back within 5 minutes", "qualify the bid"]);

/** Notes the app writes when a lead or job is opened. They are not a person working the lead. */
const SEED_NOTE_PREFIXES = [
  "opened pursuit.",
  "job opened from the pipeline.",
  "lead opened for ",
  "seed opened from contacts",
  "seed opened for ",
];

function clock(facts: NextStepFacts) {
  return facts.now ?? new Date();
}

function parseTime(value: string | null | undefined) {
  if (!value) return null;
  const date = new Date(value.includes("T") ? value : `${value.slice(0, 10)}T12:00:00`);
  return Number.isNaN(date.getTime()) ? null : date;
}

function stamp(date: Date | null) {
  return date ? date.toISOString() : null;
}

function atHour(base: Date, hour: number) {
  const next = new Date(base);
  next.setHours(hour, 0, 0, 0);
  return next;
}

function weekday(date: Date) {
  const day = date.getDay();
  return day !== 0 && day !== 6;
}

/** The next morning the office is open, including this morning when the lead landed early. */
function nextOpenMorning(from: Date) {
  const next = new Date(from);
  if (weekday(next) && next.getHours() < OPEN_HOUR) return atHour(next, OPEN_HOUR);
  next.setDate(next.getDate() + 1);
  while (!weekday(next)) next.setDate(next.getDate() + 1);
  return atHour(next, OPEN_HOUR);
}

function speedToLeadDue(openedAt: string | null | undefined) {
  const opened = parseTime(openedAt);
  if (!opened) return null;
  const afterHours = !weekday(opened) || opened.getHours() >= CLOSE_HOUR || opened.getHours() < OPEN_HOUR;
  if (afterHours) return nextOpenMorning(opened);
  return new Date(opened.getTime() + CALL_WINDOW_MS);
}

function soonDue(now: Date) {
  if (weekday(now) && now.getHours() < SAME_DAY_HOUR) return atHour(now, SAME_DAY_HOUR);
  return nextOpenMorning(now);
}

function addBusinessDays(from: Date, days: number) {
  const next = new Date(from);
  let left = days;
  while (left > 0) {
    next.setDate(next.getDate() + 1);
    if (weekday(next)) left -= 1;
  }
  return next;
}

function sinceLabel(from: Date, now: Date) {
  const minutes = Math.max(1, Math.floor((now.getTime() - from.getTime()) / 60_000));
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? "" : "s"}`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return `${hours} hour${hours === 1 ? "" : "s"}`;
  const days = Math.floor(hours / 24);
  return `${days} day${days === 1 ? "" : "s"}`;
}

function named(who: string, withName: string, plain: string) {
  return who === "them" ? plain : withName;
}

function callCopy(who: string, facts: NextStepFacts) {
  const now = clock(facts);
  const opened = parseTime(facts.openedAt);
  const due = speedToLeadDue(facts.openedAt);
  const detail = "No call logged yet";
  if (!opened || !due) {
    const title = named(who, `Call ${who} back within 5 minutes`, "Call back within 5 minutes");
    return { title, detail, dueAt: stamp(due) };
  }
  if (now.getTime() < due.getTime()) {
    const morning = due.getHours() === OPEN_HOUR && due.getTime() - opened.getTime() > 20 * 60_000;
    if (!morning) {
      return {
        title: named(who, `Call ${who} back within 5 minutes`, "Call back within 5 minutes"),
        detail,
        dueAt: stamp(due),
      };
    }
    const dueDay = localYmd(due);
    const title =
      dueDay === localYmd(now)
        ? named(who, `Call ${who} back this morning`, "Call back this morning")
        : dueDay === localYmdPlusDays(1, now)
          ? named(who, `Call ${who} back in the morning`, "Call back in the morning")
          : named(
              who,
              `Call ${who} back ${due.toLocaleDateString("en-US", { weekday: "long" })} morning`,
              `Call back ${due.toLocaleDateString("en-US", { weekday: "long" })} morning`,
            );
    return { title, detail, dueAt: stamp(due) };
  }
  return {
    title: named(who, `Call ${who} — ${sinceLabel(opened, now)} since the lead`, `${sinceLabel(opened, now)} since the lead`),
    detail,
    dueAt: stamp(due),
  };
}

function textDue(facts: NextStepFacts) {
  const called = parseTime(facts.lastCallAt);
  if (called) return new Date(called.getTime() + TEXT_AFTER_CALL_MS);
  return speedToLeadDue(facts.openedAt);
}

function followUpDue(facts: NextStepFacts) {
  const sent = parseTime(facts.sentAt);
  if (!sent) return null;
  return addBusinessDays(sent, 1);
}

function productionDue(facts: NextStepFacts) {
  const start = facts.startDate?.trim().slice(0, 10) || "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(start)) return null;
  const day = parseTime(start);
  if (!day) return null;
  return atHour(day, OPEN_HOUR);
}

function estimateDue(facts: NextStepFacts) {
  return parseTime(facts.appointmentAt) ?? (facts.inspected ? soonDue(clock(facts)) : null);
}

function make(id: NextStepId, facts: NextStepFacts): NextStep {
  const who = person(facts);
  const place = facts.address?.trim() || "";
  const code = facts.code?.trim() || "";
  const on = code ? ` on ${code}` : "";
  switch (id) {
    case "call": {
      const spoken = callCopy(who, facts);
      return {
        id,
        title: spoken.title,
        action: "Call",
        column: null,
        stage: null,
        detail: spoken.detail,
        dueAt: spoken.dueAt,
        prompt: `${spoken.title}${place ? ` about ${place}` : ""}${on}`,
      };
    }
    case "text":
      return {
        id,
        title: `Text ${who} that we got the request`,
        action: "Text",
        column: null,
        stage: null,
        detail: "They have not heard from us",
        dueAt: stamp(textDue(facts)),
        prompt: `Text ${who} that we got the request${code ? ` about ${code}` : ""}`,
      };
    case "schedule":
      return {
        id,
        title: "Schedule a roof inspection",
        action: "Schedule inspection",
        column: null,
        stage: null,
        detail: "No inspection on the calendar",
        dueAt: stamp(soonDue(clock(facts))),
        prompt: `Schedule a roof inspection${place ? ` at ${place}` : ""} for ${who}${on}`,
      };
    case "estimate":
      return {
        id,
        title: "Draft a reroof estimate from the price book",
        action: "Draft estimate",
        column: null,
        stage: null,
        detail: "Inspection is set. No estimate yet",
        dueAt: stamp(estimateDue(facts)),
        prompt: `Draft a reroof estimate from the price book${on}`,
      };
    case "send":
      return {
        id,
        title: "Send the proposal",
        action: "Send proposal",
        column: null,
        stage: null,
        detail: "Draft is ready to send",
        dueAt: stamp(soonDue(clock(facts))),
        prompt: `Send the proposal${on}`,
      };
    case "supplement": {
      const already = facts.stage === "supplementing" || facts.stage === "estimating";
      return {
        id,
        title: "Supplement the claim",
        action: already ? "Follow up" : "Supplement",
        column: already ? null : "supplementing",
        stage: null,
        detail: already ? "Waiting on the carrier" : "Carrier has not released the claim",
        dueAt: null,
        prompt: `Supplement the claim${on}`,
      };
    }
    case "follow_up":
      return {
        id,
        title: "Follow up on the proposal",
        action: "Follow up",
        column: null,
        stage: null,
        detail: "Proposal is out",
        dueAt: stamp(followUpDue(facts)),
        prompt: `Follow up on the proposal${code ? ` for ${code}` : ""}`,
      };
    case "sold":
      return {
        id,
        title: "Mark the job sold",
        action: "Mark sold",
        column: null,
        stage: "awarded",
        detail: "Proposal is signed",
        dueAt: null,
        prompt: `Mark ${code || "the job"} sold`,
      };
    case "production":
      return {
        id,
        title: "Start production",
        action: "Start production",
        column: "in_progress",
        stage: null,
        detail: "Sold. Ready for the crew",
        dueAt: stamp(productionDue(facts)),
        prompt: `Start production${on}`,
      };
    case "punch":
      return {
        id,
        title: "Start punch",
        action: "Start punch",
        column: "punch",
        stage: null,
        detail: "Production is underway",
        dueAt: null,
        prompt: `Start the punch list${on}`,
      };
    case "closeout":
      return {
        id,
        title: "Close out",
        action: "Close out",
        column: "complete",
        stage: null,
        detail: "Punch is the last open work",
        dueAt: null,
        prompt: `Close out${code ? ` ${code}` : " the job"}`,
      };
    case "warranty":
      return {
        id,
        title: "Warranty",
        action: "",
        column: null,
        stage: null,
        detail: "Job is complete",
        dueAt: null,
        prompt: "",
      };
    case "resume":
      return {
        id,
        title: "Resume the job",
        action: "Resume",
        column: "in_progress",
        stage: null,
        detail: "On hold",
        dueAt: null,
        prompt: `Resume${code ? ` ${code}` : " the job"}`,
      };
  }
}

function isSeedNote(body: string) {
  const text = body.trim().toLowerCase();
  return SEED_NOTE_PREFIXES.some((prefix) => text.startsWith(prefix));
}

function isHumanTouch(activity: { type: string; body?: string }) {
  if (activity.type === "email" || activity.type === "meeting") return true;
  if (activity.type !== "note") return false;
  const body = activity.body?.trim() ?? "";
  if (!body) return false;
  return !isSeedNote(body);
}

/** A saved next step a person wrote. The stock "call within 5 minutes" line is not one. */
export function displayNextStep(value: string | null | undefined) {
  const text = (value ?? "").trim();
  if (!text || text.length > 42) return "";
  const key = text.replace(/\.+$/, "").trim().toLowerCase();
  if (STOCK_NEXT_STEPS.has(key)) return "";
  return text;
}

/** Eyebrow for a step deadline: "Due in 4 min", "13 min late", "Due tomorrow". */
export function nextStepWhen(dueAt: string | null | undefined, now = new Date()) {
  const due = parseTime(dueAt);
  if (!due || !dueAt) return "No date";
  const delta = due.getTime() - now.getTime();
  const minutes = Math.abs(Math.round(delta / 60_000));
  const timed = dueAt.includes("T");
  if (timed && minutes < 60) {
    if (Math.abs(delta) < 30_000) return "Due now";
    if (delta > 0) return minutes <= 1 ? "Due in 1 min" : `Due in ${minutes} min`;
    return minutes <= 1 ? "1 min late" : `${minutes} min late`;
  }
  if (timed && minutes < 60 * 12 && localYmd(due) === localYmd(now)) {
    const hours = Math.max(1, Math.round(minutes / 60));
    if (delta > 0) return hours === 1 ? "Due in 1 hour" : `Due in ${hours} hours`;
    return hours === 1 ? "1 hour late" : `${hours} hours late`;
  }
  const dueDay = localYmd(due);
  const today = localYmd(now);
  if (dueDay === today) return delta < 0 ? "Overdue" : "Due today";
  if (dueDay === localYmdPlusDays(1, now)) return "Due tomorrow";
  if (dueDay === localYmdPlusDays(-1, now)) return "Due yesterday";
  if (dueDay < today) return "Overdue";
  return `Due ${formatDateShort(dueAt)}`;
}

/** The one move that should happen next. Null when the job is lost, unqualified, or already done with no action. */
export function nextStepFor(facts: NextStepFacts): NextStep | null {
  if (isShelvedStage(facts.stage)) return null;
  if (facts.status === "on_hold") return make("resume", facts);
  if (facts.status === "complete") return make("warranty", facts);
  if (facts.status === "punch") return make("closeout", facts);
  if (facts.status === "in_progress") return make("punch", facts);
  if (booked(facts)) return make("production", facts);
  for (const id of SALES) {
    const gate = salesGate(id, facts);
    if (gate === "open") return make(id, facts);
    if (gate === "wait") return null;
  }
  if (facts.status === "precon" || !facts.status) return make("schedule", facts);
  return null;
}

/**
 * Steps that can happen now. A new lead gets the call, the text, and the inspection
 * together. The estimate stays off the list until a visit is on the calendar.
 */
export function openNextSteps(facts: NextStepFacts): NextStep[] {
  const step = nextStepFor(facts);
  if (!step) return [];
  if (!EARLY.includes(step.id)) return [step];
  const early = EARLY.filter((id) => salesGate(id, facts) === "open").map((id) => make(id, facts));
  return early.length ? early : [step];
}

const SENT: ReadonlySet<EstimateStatus> = new Set(["sent", "viewed", "accepted"]);

function onRecord(
  row: { jobId?: string | null; opportunityId?: string | null },
  jobId: string | null,
  opportunityId: string | null,
) {
  if (jobId && row.jobId === jobId) return true;
  if (opportunityId && row.opportunityId === opportunityId) return true;
  return false;
}

function signedEstimate(estimate: { status: EstimateStatus; signatureImage?: string | null; secondSignatureImage?: string | null }) {
  return (
    estimate.status === "accepted" ||
    hasEstimateSignature(estimate) ||
    hasEstimateSignature({ signatureImage: estimate.secondSignatureImage })
  );
}

/** Facts for one job or lead, from the records already on the book. */
export function readNextStepFacts(input: {
  job?: {
    id: string;
    status: JobStatus;
    contractValue?: number;
    opportunityId?: string | null;
    code?: string;
    startDate?: string | null;
  } | null;
  opportunity?: { id: string; stage: PipelineStage; nextStep?: string; code?: string; createdAt?: string } | null;
  estimates?: Array<{
    jobId: string | null;
    opportunityId: string | null;
    status: EstimateStatus;
    archivedAt?: string | null;
    signatureImage?: string | null;
    secondSignatureImage?: string | null;
    sentAt?: string | null;
  }>;
  events?: Array<{ jobId: string | null; opportunityId: string | null; startsAt: string }>;
  messages?: Array<{ jobId: string | null; opportunityId: string | null; direction: string }>;
  activities?: Array<{ entityType: string; entityId: string; type: string; body?: string; createdAt?: string }>;
  claimStatus?: string | null;
  photoCount?: number;
  firstName?: string;
  address?: string;
  now?: Date;
}): NextStepFacts {
  const jobId = input.job?.id ?? null;
  const opportunityId = input.opportunity?.id ?? input.job?.opportunityId ?? null;
  const now = input.now ?? new Date();
  const cutoff = now.getTime() - 60_000;
  const events = (input.events ?? []).filter((event) => onRecord(event, jobId, opportunityId));
  const upcoming = events
    .filter((event) => new Date(event.startsAt).getTime() >= cutoff)
    .sort((left, right) => left.startsAt.localeCompare(right.startsAt));
  const hasAppointment = upcoming.length > 0;
  const visited = events.some((event) => new Date(event.startsAt).getTime() < cutoff);
  const live = (input.estimates ?? []).filter(
    (estimate) => onRecord(estimate, jobId, opportunityId) && !estimate.archivedAt && estimate.status !== "declined",
  );
  const sentAt =
    live
      .filter((estimate) => SENT.has(estimate.status) || signedEstimate(estimate))
      .map((estimate) => estimate.sentAt || "")
      .filter(Boolean)
      .sort()
      .at(-1) ?? null;
  const texts = (input.messages ?? []).some(
    (message) => message.direction === "outbound" && onRecord(message, jobId, opportunityId),
  );
  const activityOnJob = (input.activities ?? []).filter((activity) => {
    if (jobId && activity.entityType === "job" && activity.entityId === jobId) return true;
    if (opportunityId && activity.entityType === "opportunity" && activity.entityId === opportunityId) return true;
    return false;
  });
  const claim = input.claimStatus?.trim() || "";
  const calls = activityOnJob
    .filter((activity) => activity.type === "call" && activity.createdAt)
    .sort((left, right) => (left.createdAt || "").localeCompare(right.createdAt || ""));
  return {
    status: input.job?.status ?? null,
    stage: input.opportunity?.stage ?? null,
    contractValue: input.job?.contractValue ?? 0,
    contacted: activityOnJob.some((activity) => activity.type === "call"),
    texted: texts || activityOnJob.some((activity) => activity.type === "text"),
    hasAppointment,
    inspected:
      visited ||
      (input.photoCount ?? 0) > 0 ||
      input.opportunity?.stage === "inspection" ||
      activityOnJob.some((activity) => activity.type === "site_walk"),
    hasDraft: live.some((estimate) => estimate.status === "draft"),
    hasSent: live.some((estimate) => SENT.has(estimate.status) || signedEstimate(estimate)),
    hasSigned: live.some((estimate) => signedEstimate(estimate)),
    claimOpen: Boolean(claim) && !RELEASED_CLAIM.has(claim),
    firstName: input.firstName,
    address: input.address,
    code: input.job?.code || input.opportunity?.code || "",
    openedAt: input.opportunity?.createdAt || null,
    lastCallAt: calls.at(-1)?.createdAt ?? null,
    humanTouched: activityOnJob.some((activity) => isHumanTouch(activity)),
    appointmentAt: upcoming[0]?.startsAt ?? null,
    sentAt,
    startDate: input.job?.startDate || null,
    now,
  };
}
