/**
 * Mechanic's and materialman's lien deadlines.
 *
 * Dates this module calculates are planning estimates for the office.
 * They are not a legal opinion. The job and the company list both say
 * "verify with your attorney."
 *
 * Edit LIEN_DEADLINE_RULES to add a state. The desk uses the first row
 * whose state code matches. A second row for the same state is ignored
 * until the desk grows a role picker (original contractor vs subcontractor).
 */

export const LIEN_DATE_DISCLAIMER =
  "Estimate — verify with your attorney. These dates come from the lien rule table, not a filed legal opinion.";

/** Shown at the bottom of the job lien tile. */
export const LIEN_TILE_DISCLAIMER =
  "Dates are estimates from the lien rule table, not legal advice. Confirm deadlines and homestead requirements with your attorney before filing.";

export const DEFAULT_LIEN_STATE = "OK";

/** Open files that still need a filing or a release. */
export const LIEN_DUE_SOON_DAYS = 14;

export const LIEN_STATUSES = [
  "not_needed",
  "monitoring",
  "notice_sent",
  "filed",
  "released",
  "paid",
] as const;

export type LienStatus = (typeof LIEN_STATUSES)[number];

export const LIEN_STATUS_LABELS: Record<LienStatus, string> = {
  not_needed: "Not needed",
  monitoring: "Monitoring",
  notice_sent: "Notice sent",
  filed: "Filed",
  released: "Released",
  paid: "Paid",
};

/** The four stages on the lien tile. Paid and released share the last stage. */
export const LIEN_TILE_STAGES = ["monitoring", "notice_sent", "filed", "paid"] as const;

export const LIEN_TILE_STAGE_LABELS = ["Monitoring", "Notice sent", "Lien filed", "Paid / released"] as const;

export const HOMESTEAD_STATUSES = ["unknown", "confirmed", "not_homestead"] as const;
export type HomesteadStatus = (typeof HOMESTEAD_STATUSES)[number];

export const HOMESTEAD_LABELS: Record<HomesteadStatus, string> = {
  unknown: "Not confirmed",
  confirmed: "Confirmed",
  not_homestead: "Not a homestead",
};

/** Still on the books. Not needed, released, and paid are closed. */
export const OPEN_LIEN_STATUSES = ["monitoring", "notice_sent", "filed"] as const satisfies readonly LienStatus[];

const STATUS_RANK: Record<LienStatus, number> = {
  not_needed: 0,
  monitoring: 1,
  notice_sent: 2,
  filed: 3,
  released: 4,
  paid: 5,
};

export const WAIVER_DIRECTIONS = ["received", "given"] as const;
export type WaiverDirection = (typeof WAIVER_DIRECTIONS)[number];
export const WAIVER_DIRECTION_LABELS: Record<WaiverDirection, string> = {
  received: "Received",
  given: "Given",
};

export const WAIVER_CONDITIONS = ["conditional", "unconditional"] as const;
export type WaiverCondition = (typeof WAIVER_CONDITIONS)[number];
export const WAIVER_CONDITION_LABELS: Record<WaiverCondition, string> = {
  conditional: "Conditional",
  unconditional: "Unconditional",
};

export const WAIVER_SCOPES = ["partial", "final"] as const;
export type WaiverScope = (typeof WAIVER_SCOPES)[number];
export const WAIVER_SCOPE_LABELS: Record<WaiverScope, string> = {
  partial: "Partial",
  final: "Final",
};

export type LienRuleRole = "original_contractor" | "subcontractor" | "materialman";

export const LIEN_ROLE_LABELS: Record<LienRuleRole, string> = {
  original_contractor: "Original contractor",
  subcontractor: "Subcontractor",
  materialman: "Material supplier",
};

export type LienMonthDayDeadline = {
  /** Day of the target month, usually 15. Clamped when the month is shorter. */
  day: number;
  /** Calendar months after the month of last furnishing. 3 from December is March. */
  monthsAfter: number;
};

export type LienDeadlineRule = {
  /** Two-letter state code, e.g. "OK". */
  state: string;
  name: string;
  role: LienRuleRole;
  /**
   * Calendar months after last furnishing. Used when the month-day rule is unset.
   * Leave null and set filingDaysAfterLastFurnished for a day-count state.
   */
  filingMonthsAfterLastFurnished: number | null;
  /** Calendar days after last furnishing, used only when the other filing rules are unset. */
  filingDaysAfterLastFurnished: number | null;
  /**
   * Affidavit due on a fixed day of a later calendar month.
   * The 15th day of the 3rd month after December is March 15.
   * Checked before the month-count and day-count fields.
   */
  filingDayOfMonthAfterLastFurnished?: LienMonthDayDeadline | null;
  /**
   * Calendar days after first furnishing for a pre-lien notice.
   * Null means this rule does not calculate a pre-lien due date
   * (the office can still type one).
   */
  preLienDaysAfterFirstFurnished: number | null;
  /** Calendar days after the affidavit is filed to send a copy to the owner. */
  ownerCopyDaysAfterFiling?: number | null;
  /** Whole years after the filing deadline to bring a foreclosure suit. */
  foreclosureYearsAfterFilingDeadline?: number | null;
  /** Short cite on the lien tile, e.g. "Texas Prop. Code ch. 53". */
  citation?: string;
  summary: string;
};

export const LIEN_DEADLINE_RULES: readonly LienDeadlineRule[] = [
  {
    state: "OK",
    name: "Oklahoma",
    role: "original_contractor",
    filingMonthsAfterLastFurnished: 4,
    filingDaysAfterLastFurnished: null,
    preLienDaysAfterFirstFurnished: null,
    summary:
      "Oklahoma, original contractor: a lien statement is due 4 months after the date labor or materials were last furnished.",
  },
  {
    state: "TX",
    name: "Texas",
    role: "original_contractor",
    filingMonthsAfterLastFurnished: null,
    filingDaysAfterLastFurnished: null,
    // Office planning row for the lien tile. Confirm the month count with counsel.
    filingDayOfMonthAfterLastFurnished: { day: 15, monthsAfter: 3 },
    preLienDaysAfterFirstFurnished: null,
    ownerCopyDaysAfterFiling: 5,
    foreclosureYearsAfterFilingDeadline: 1,
    citation: "Texas Prop. Code ch. 53",
    summary:
      "Texas, original contractor: a lien affidavit is due on the 15th day of the 3rd month after completion. Send a copy to the owner within 5 days of filing. Suit to foreclose is 1 year after the filing deadline.",
  },
];

export const US_STATES: readonly { code: string; name: string }[] = [
  ["AL", "Alabama"],
  ["AK", "Alaska"],
  ["AZ", "Arizona"],
  ["AR", "Arkansas"],
  ["CA", "California"],
  ["CO", "Colorado"],
  ["CT", "Connecticut"],
  ["DE", "Delaware"],
  ["DC", "District of Columbia"],
  ["FL", "Florida"],
  ["GA", "Georgia"],
  ["HI", "Hawaii"],
  ["ID", "Idaho"],
  ["IL", "Illinois"],
  ["IN", "Indiana"],
  ["IA", "Iowa"],
  ["KS", "Kansas"],
  ["KY", "Kentucky"],
  ["LA", "Louisiana"],
  ["ME", "Maine"],
  ["MD", "Maryland"],
  ["MA", "Massachusetts"],
  ["MI", "Michigan"],
  ["MN", "Minnesota"],
  ["MS", "Mississippi"],
  ["MO", "Missouri"],
  ["MT", "Montana"],
  ["NE", "Nebraska"],
  ["NV", "Nevada"],
  ["NH", "New Hampshire"],
  ["NJ", "New Jersey"],
  ["NM", "New Mexico"],
  ["NY", "New York"],
  ["NC", "North Carolina"],
  ["ND", "North Dakota"],
  ["OH", "Ohio"],
  ["OK", "Oklahoma"],
  ["OR", "Oregon"],
  ["PA", "Pennsylvania"],
  ["RI", "Rhode Island"],
  ["SC", "South Carolina"],
  ["SD", "South Dakota"],
  ["TN", "Tennessee"],
  ["TX", "Texas"],
  ["UT", "Utah"],
  ["VT", "Vermont"],
  ["VA", "Virginia"],
  ["WA", "Washington"],
  ["WV", "West Virginia"],
  ["WI", "Wisconsin"],
  ["WY", "Wyoming"],
].map(([code, name]) => ({ code, name }));

export type LienUrgency = "overdue" | "due_soon" | "ok" | "none";

export type DeadlineKind = "pre_lien" | "filing";

export interface JobLien {
  id: string;
  jobId: string;
  ownerName: string;
  propertyAddress: string;
  state: string;
  firstFurnishedDate: string | null;
  lastFurnishedDate: string | null;
  preLienNoticeDueDate: string | null;
  preLienNoticeSentDate: string | null;
  lienFilingDeadline: string | null;
  lienFiledDate: string | null;
  lienReleaseDate: string | null;
  status: LienStatus;
  amountOwed: number;
  /** County clerk the affidavit would be filed with. Office note, not a lookup. */
  countyRecorder: string;
  homestead: HomesteadStatus;
  notes: string;
  updatedAt: string;
}

export interface LienWaiver {
  id: string;
  jobId: string;
  lienId: string;
  direction: WaiverDirection;
  condition: WaiverCondition;
  scope: WaiverScope;
  waiverDate: string | null;
  amount: number;
  party: string;
  storagePath: string;
  fileName: string;
  contentType: string;
  createdAt: string;
  updatedAt: string;
}

export type LienListFilter = "open" | "attention" | "all" | LienStatus;

export type LienTrackerJob = {
  id: string;
  name: string;
  code: string;
  location: string;
};

export type LienTrackerRow = {
  lien: JobLien;
  job: LienTrackerJob | null;
  urgency: LienUrgency;
  deadlineKind: DeadlineKind | null;
  deadline: string | null;
  daysUntil: number | null;
};

type DateParts = { y: number; m: number; d: number };

export function isLienStatus(value: string): value is LienStatus {
  return (LIEN_STATUSES as readonly string[]).includes(value);
}

export function isHomesteadStatus(value: string): value is HomesteadStatus {
  return (HOMESTEAD_STATUSES as readonly string[]).includes(value);
}

/** A real state on the job site. Blank and unknown text stay null so they do not become Oklahoma. */
export function knownStateCode(value: string | null | undefined) {
  const raw = (value ?? "").trim();
  if (!raw) return null;
  const upper = raw.toUpperCase();
  if (US_STATES.some((item) => item.code === upper)) return upper;
  const byName = US_STATES.find((item) => item.name.toLowerCase() === raw.toLowerCase());
  return byName?.code ?? null;
}

export function lienStateName(value: string | null | undefined) {
  const code = knownStateCode(value) ?? normalizeLienState(value);
  return US_STATES.find((item) => item.code === code)?.name ?? code;
}

/** Property state when it is a known state and the lien file is using a different one. */
export function lienStateMismatch(lienState: string | null | undefined, propertyState: string | null | undefined) {
  const property = knownStateCode(propertyState);
  if (!property) return null;
  if (normalizeLienState(lienState) === property) return null;
  return property;
}

export function isWaiverDirection(value: string): value is WaiverDirection {
  return (WAIVER_DIRECTIONS as readonly string[]).includes(value);
}

export function isWaiverCondition(value: string): value is WaiverCondition {
  return (WAIVER_CONDITIONS as readonly string[]).includes(value);
}

export function isWaiverScope(value: string): value is WaiverScope {
  return (WAIVER_SCOPES as readonly string[]).includes(value);
}

export function lienIsOpen(status: LienStatus) {
  return (OPEN_LIEN_STATUSES as readonly LienStatus[]).includes(status);
}

export function normalizeLienState(value: string | null | undefined) {
  const raw = (value ?? "").trim();
  if (!raw) return DEFAULT_LIEN_STATE;
  const upper = raw.toUpperCase();
  if (US_STATES.some((item) => item.code === upper)) return upper;
  const byName = US_STATES.find((item) => item.name.toLowerCase() === raw.toLowerCase());
  if (byName) return byName.code;
  if (/^[A-Z]{2}$/.test(upper)) return upper;
  return DEFAULT_LIEN_STATE;
}

export function isoDateOnly(value: string | null | undefined) {
  if (!value) return null;
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(value.trim());
  return match ? match[1] : null;
}

export function isoDateFromLocalDate(date: Date) {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

function parseIsoDate(value: string | null | undefined): DateParts | null {
  const iso = isoDateOnly(value);
  if (!iso) return null;
  const [year, month, day] = iso.split("-").map(Number);
  if (!year || month < 1 || month > 12 || day < 1 || day > 31) return null;
  return { y: year, m: month, d: day };
}

function formatIsoDate(parts: DateParts) {
  return `${parts.y}-${String(parts.m).padStart(2, "0")}-${String(parts.d).padStart(2, "0")}`;
}

function daysInMonth(year: number, month: number) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** Day of the Nth calendar month after `iso`'s month. December + 3 months, day 15, is March 15. */
export function dayOfNthMonthAfter(iso: string, monthsAfter: number, day: number) {
  const parts = parseIsoDate(iso);
  if (!parts || !Number.isFinite(monthsAfter) || !Number.isFinite(day)) return null;
  const total = parts.y * 12 + (parts.m - 1) + monthsAfter;
  const year = Math.floor(total / 12);
  const month = (total % 12) + 1;
  const clamped = Math.min(Math.max(1, Math.trunc(day)), daysInMonth(year, month));
  return formatIsoDate({ y: year, m: month, d: clamped });
}

function ordinal(n: number) {
  const mod = n % 100;
  if (mod >= 11 && mod <= 13) return `${n}th`;
  switch (n % 10) {
    case 1:
      return `${n}st`;
    case 2:
      return `${n}nd`;
    case 3:
      return `${n}rd`;
    default:
      return `${n}th`;
  }
}

/** Short line under the filing dot on the lien timeline. */
export function filingDeadlinePhrase(rule: LienDeadlineRule | null) {
  const monthDay = rule?.filingDayOfMonthAfterLastFurnished;
  if (monthDay) {
    return `${ordinal(monthDay.day)} day of ${ordinal(monthDay.monthsAfter)} month after completion`;
  }
  if (rule?.filingMonthsAfterLastFurnished != null) {
    const count = rule.filingMonthsAfterLastFurnished;
    return count === 1 ? "1 month after last furnishing" : `${count} months after last furnishing`;
  }
  if (rule?.filingDaysAfterLastFurnished != null) {
    const count = rule.filingDaysAfterLastFurnished;
    return count === 1 ? "1 day after last furnishing" : `${count} days after last furnishing`;
  }
  return null;
}

/** Add calendar months. Day 31 lands on the last day when the target month is shorter. */
export function addCalendarMonths(iso: string, months: number) {
  const parts = parseIsoDate(iso);
  if (!parts || !Number.isFinite(months)) return null;
  const total = parts.y * 12 + (parts.m - 1) + months;
  const year = Math.floor(total / 12);
  const month = (total % 12) + 1;
  const day = Math.min(parts.d, daysInMonth(year, month));
  return formatIsoDate({ y: year, m: month, d: day });
}

export function addCalendarDays(iso: string, days: number) {
  const parts = parseIsoDate(iso);
  if (!parts || !Number.isFinite(days)) return null;
  const utc = Date.UTC(parts.y, parts.m - 1, parts.d) + days * 86_400_000;
  const next = new Date(utc);
  return formatIsoDate({
    y: next.getUTCFullYear(),
    m: next.getUTCMonth() + 1,
    d: next.getUTCDate(),
  });
}

/** Whole calendar days from `fromIso` to `toIso`. Negative when `toIso` is earlier. */
export function daysBetween(fromIso: string, toIso: string) {
  const from = parseIsoDate(fromIso);
  const to = parseIsoDate(toIso);
  if (!from || !to) return null;
  const start = Date.UTC(from.y, from.m - 1, from.d);
  const end = Date.UTC(to.y, to.m - 1, to.d);
  return Math.round((end - start) / 86_400_000);
}

export function lienRuleForState(
  state: string | null | undefined,
  rules: readonly LienDeadlineRule[] = LIEN_DEADLINE_RULES,
) {
  const code = normalizeLienState(state);
  return rules.find((rule) => rule.state.toUpperCase() === code) ?? null;
}

export function computedFilingDeadline(
  record: Pick<JobLien, "state" | "lastFurnishedDate">,
  rules: readonly LienDeadlineRule[] = LIEN_DEADLINE_RULES,
) {
  const last = isoDateOnly(record.lastFurnishedDate);
  if (!last) return null;
  const rule = lienRuleForState(record.state, rules);
  if (!rule) return null;
  if (rule.filingDayOfMonthAfterLastFurnished) {
    const { day, monthsAfter } = rule.filingDayOfMonthAfterLastFurnished;
    return dayOfNthMonthAfter(last, monthsAfter, day);
  }
  if (rule.filingMonthsAfterLastFurnished != null) {
    return addCalendarMonths(last, rule.filingMonthsAfterLastFurnished);
  }
  if (rule.filingDaysAfterLastFurnished != null) {
    return addCalendarDays(last, rule.filingDaysAfterLastFurnished);
  }
  return null;
}

/**
 * Filing date for the tile. Uses last furnishing when it is set, otherwise
 * first furnishing, so the office can see a deadline before completion is locked.
 * The saved deadline still waits for last furnishing.
 */
export function projectedFilingDeadline(
  record: Pick<JobLien, "state" | "firstFurnishedDate" | "lastFurnishedDate">,
  rules: readonly LienDeadlineRule[] = LIEN_DEADLINE_RULES,
) {
  const anchor = isoDateOnly(record.lastFurnishedDate) ?? isoDateOnly(record.firstFurnishedDate);
  if (!anchor) return null;
  return computedFilingDeadline({ state: record.state, lastFurnishedDate: anchor }, rules);
}

export function filingDeadlineIsLocked(record: Pick<JobLien, "lastFurnishedDate">) {
  return Boolean(isoDateOnly(record.lastFurnishedDate));
}

export function foreclosureDeadline(filingDeadline: string | null, rule: LienDeadlineRule | null) {
  if (!filingDeadline || !rule?.foreclosureYearsAfterFilingDeadline) return null;
  return addCalendarMonths(filingDeadline, rule.foreclosureYearsAfterFilingDeadline * 12);
}

export type LienReminder = {
  date: string;
  label: string;
  audience: "pm" | "office";
};

/** The two reminders drawn on the lien tile, counted back from the filing deadline. */
export function lienReminderDates(deadline: string | null): LienReminder[] {
  if (!deadline) return [];
  const monthOut = addCalendarDays(deadline, -30);
  const weekOut = addCalendarDays(deadline, -7);
  const reminders: LienReminder[] = [];
  if (monthOut) {
    reminders.push({ date: monthOut, label: "30 days before filing deadline", audience: "pm" });
  }
  if (weekOut) {
    reminders.push({ date: weekOut, label: "7 days before filing deadline", audience: "office" });
  }
  return reminders;
}

export function computedPreLienDue(
  record: Pick<JobLien, "state" | "firstFurnishedDate">,
  rules: readonly LienDeadlineRule[] = LIEN_DEADLINE_RULES,
) {
  const first = isoDateOnly(record.firstFurnishedDate);
  if (!first) return null;
  const rule = lienRuleForState(record.state, rules);
  if (!rule || rule.preLienDaysAfterFirstFurnished == null) return null;
  return addCalendarDays(first, rule.preLienDaysAfterFirstFurnished);
}

/** What the dates alone imply, before Not needed / Paid and a higher manual status. */
export function suggestLienStatus(
  record: Pick<JobLien, "preLienNoticeSentDate" | "lienFiledDate" | "lienReleaseDate">,
): LienStatus {
  if (isoDateOnly(record.lienReleaseDate)) return "released";
  if (isoDateOnly(record.lienFiledDate)) return "filed";
  if (isoDateOnly(record.preLienNoticeSentDate)) return "notice_sent";
  return "monitoring";
}

/**
 * Move status forward when dates are ahead of it.
 * Not needed and Paid stay put. A status the office set further along stays put.
 */
export function resolveLienStatus(record: JobLien): LienStatus {
  if (!isLienStatus(record.status)) return suggestLienStatus(record);
  if (record.status === "not_needed" || record.status === "paid") return record.status;
  const suggested = suggestLienStatus(record);
  return STATUS_RANK[record.status] >= STATUS_RANK[suggested] ? record.status : suggested;
}

function blankDate(value: string | null | undefined) {
  return isoDateOnly(value);
}

export function withLienDeadlines(
  record: JobLien,
  rules: readonly LienDeadlineRule[] = LIEN_DEADLINE_RULES,
): JobLien {
  const state = normalizeLienState(record.state);
  const drafted: JobLien = {
    ...record,
    state,
    ownerName: record.ownerName.trim(),
    propertyAddress: record.propertyAddress.trim(),
    notes: record.notes,
    amountOwed: Number.isFinite(record.amountOwed) ? record.amountOwed : 0,
    countyRecorder: (record.countyRecorder ?? "").trim(),
    homestead: isHomesteadStatus(record.homestead) ? record.homestead : "unknown",
    firstFurnishedDate: blankDate(record.firstFurnishedDate),
    lastFurnishedDate: blankDate(record.lastFurnishedDate),
    preLienNoticeSentDate: blankDate(record.preLienNoticeSentDate),
    lienFiledDate: blankDate(record.lienFiledDate),
    lienReleaseDate: blankDate(record.lienReleaseDate),
    lienFilingDeadline: null,
    preLienNoticeDueDate: blankDate(record.preLienNoticeDueDate),
    status: isLienStatus(record.status) ? record.status : "monitoring",
  };
  drafted.lienFilingDeadline = computedFilingDeadline(drafted, rules);
  const computedNotice = computedPreLienDue(drafted, rules);
  if (computedNotice) drafted.preLienNoticeDueDate = computedNotice;
  drafted.status = resolveLienStatus(drafted);
  return drafted;
}

export function nearestActionableDeadline(record: JobLien): { kind: DeadlineKind; date: string } | null {
  if (!lienIsOpen(record.status)) return null;
  const candidates: { kind: DeadlineKind; date: string }[] = [];
  const noticeDue = isoDateOnly(record.preLienNoticeDueDate);
  const filing = isoDateOnly(record.lienFilingDeadline);
  if (
    record.status === "monitoring" &&
    noticeDue &&
    !isoDateOnly(record.preLienNoticeSentDate)
  ) {
    candidates.push({ kind: "pre_lien", date: noticeDue });
  }
  if (
    (record.status === "monitoring" || record.status === "notice_sent") &&
    filing &&
    !isoDateOnly(record.lienFiledDate)
  ) {
    candidates.push({ kind: "filing", date: filing });
  }
  candidates.sort((a, b) => a.date.localeCompare(b.date));
  return candidates[0] ?? null;
}

export function lienUrgency(record: JobLien, today: string): LienUrgency {
  const nearest = nearestActionableDeadline(record);
  if (!nearest) return "none";
  const days = daysBetween(today, nearest.date);
  if (days == null) return "none";
  if (days < 0) return "overdue";
  if (days <= LIEN_DUE_SOON_DAYS) return "due_soon";
  return "ok";
}

export function lienUrgencyLabel(record: JobLien, today: string) {
  const nearest = nearestActionableDeadline(record);
  if (!nearest) return null;
  const days = daysBetween(today, nearest.date);
  if (days == null) return null;
  const which = nearest.kind === "pre_lien" ? "Pre-lien" : "Filing deadline";
  if (days < 0) {
    const late = Math.abs(days);
    return late === 1 ? `${which} 1 day overdue` : `${which} ${late} days overdue`;
  }
  if (days === 0) return `${which} due today`;
  if (days === 1) return `${which} due tomorrow`;
  if (days <= LIEN_DUE_SOON_DAYS) return `${which} due in ${days} days`;
  return null;
}

export function lienAttentionCount(liens: readonly JobLien[], today: string) {
  return liens.filter((item) => {
    const urgency = lienUrgency(item, today);
    return urgency === "overdue" || urgency === "due_soon";
  }).length;
}

export function emptyJobLien(
  jobId: string,
  extras?: { id?: string; ownerName?: string; propertyAddress?: string; updatedAt?: string },
): JobLien {
  return {
    id: extras?.id ?? "",
    jobId,
    ownerName: extras?.ownerName ?? "",
    propertyAddress: extras?.propertyAddress ?? "",
    state: DEFAULT_LIEN_STATE,
    firstFurnishedDate: null,
    lastFurnishedDate: null,
    preLienNoticeDueDate: null,
    preLienNoticeSentDate: null,
    lienFilingDeadline: null,
    lienFiledDate: null,
    lienReleaseDate: null,
    status: "monitoring",
    amountOwed: 0,
    countyRecorder: "",
    homestead: "unknown",
    notes: "",
    updatedAt: extras?.updatedAt ?? new Date(0).toISOString(),
  };
}

export function emptyLienWaiver(
  jobId: string,
  extras?: { id?: string; lienId?: string; updatedAt?: string },
): LienWaiver {
  const now = extras?.updatedAt ?? new Date(0).toISOString();
  return {
    id: extras?.id ?? "",
    jobId,
    lienId: extras?.lienId ?? "",
    direction: "received",
    condition: "conditional",
    scope: "partial",
    waiverDate: null,
    amount: 0,
    party: "",
    storagePath: "",
    fileName: "",
    contentType: "",
    createdAt: now,
    updatedAt: now,
  };
}

export function waiverTitle(waiver: Pick<LienWaiver, "condition" | "scope" | "direction">) {
  return `${WAIVER_CONDITION_LABELS[waiver.condition]} ${WAIVER_SCOPE_LABELS[waiver.scope].toLowerCase()} · ${WAIVER_DIRECTION_LABELS[waiver.direction].toLowerCase()}`;
}

export function jobLienPayload(record: JobLien, companyId: string) {
  const next = withLienDeadlines(record);
  return {
    id: next.id,
    company_id: companyId,
    job_id: next.jobId,
    owner_name: next.ownerName,
    property_address: next.propertyAddress,
    state: next.state,
    first_furnished_date: next.firstFurnishedDate,
    last_furnished_date: next.lastFurnishedDate,
    pre_lien_notice_due_date: next.preLienNoticeDueDate,
    pre_lien_notice_sent_date: next.preLienNoticeSentDate,
    lien_filing_deadline: next.lienFilingDeadline,
    lien_filed_date: next.lienFiledDate,
    lien_release_date: next.lienReleaseDate,
    status: next.status,
    amount_owed: next.amountOwed,
    county_recorder: next.countyRecorder.trim(),
    homestead: isHomesteadStatus(next.homestead) ? next.homestead : "unknown",
    notes: next.notes,
    updated_at: next.updatedAt,
  };
}

export function lienWaiverPayload(waiver: LienWaiver, companyId: string) {
  return {
    id: waiver.id,
    company_id: companyId,
    job_id: waiver.jobId,
    lien_id: waiver.lienId || null,
    direction: waiver.direction,
    condition: waiver.condition,
    scope: waiver.scope,
    waiver_date: isoDateOnly(waiver.waiverDate),
    amount: Number.isFinite(waiver.amount) ? waiver.amount : 0,
    party: waiver.party.trim(),
    storage_path: waiver.storagePath,
    file_name: waiver.fileName,
    content_type: waiver.contentType,
    updated_at: waiver.updatedAt,
  };
}

export function lienActivityNote(previous: JobLien | undefined, next: JobLien) {
  if (!previous) return `Lien tracking started (${LIEN_STATUS_LABELS[next.status]}).`;
  if (previous.status !== next.status) {
    return `Lien status is ${LIEN_STATUS_LABELS[next.status]}.`;
  }
  if (previous.lienFilingDeadline !== next.lienFilingDeadline && next.lienFilingDeadline) {
    return `Lien filing deadline estimate is ${next.lienFilingDeadline}. Verify with your attorney.`;
  }
  return null;
}

export function buildLienTrackerRows(input: {
  liens: readonly JobLien[];
  jobs: readonly LienTrackerJob[];
  filter: LienListFilter;
  today: string;
  query?: string;
}): LienTrackerRow[] {
  const jobs = new Map(input.jobs.map((job) => [job.id, job]));
  const needle = input.query?.trim().toLowerCase() ?? "";
  const rows = input.liens.map((lien) => {
    const job = jobs.get(lien.jobId) ?? null;
    const nearest = nearestActionableDeadline(lien);
    return {
      lien,
      job,
      urgency: lienUrgency(lien, input.today),
      deadlineKind: nearest?.kind ?? null,
      deadline: nearest?.date ?? null,
      daysUntil: nearest ? daysBetween(input.today, nearest.date) : null,
    } satisfies LienTrackerRow;
  });
  return rows
    .filter((row) => {
      if (input.filter === "open" && !lienIsOpen(row.lien.status)) return false;
      if (input.filter === "attention" && row.urgency !== "overdue" && row.urgency !== "due_soon") return false;
      if (input.filter !== "open" && input.filter !== "attention" && input.filter !== "all") {
        if (row.lien.status !== input.filter) return false;
      }
      if (!needle) return true;
      const haystack = [
        row.job?.name,
        row.job?.code,
        row.job?.location,
        row.lien.ownerName,
        row.lien.propertyAddress,
        row.lien.state,
        LIEN_STATUS_LABELS[row.lien.status],
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return haystack.includes(needle);
    })
    .sort((a, b) => {
      if (a.daysUntil == null && b.daysUntil == null) {
        return (a.job?.code ?? "").localeCompare(b.job?.code ?? "");
      }
      if (a.daysUntil == null) return 1;
      if (b.daysUntil == null) return -1;
      if (a.daysUntil !== b.daysUntil) return a.daysUntil - b.daysUntil;
      return (a.job?.code ?? "").localeCompare(b.job?.code ?? "");
    });
}
