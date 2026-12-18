/**
 * Building permits for a job.
 *
 * Change the lead times in PERMIT_THRESHOLDS. The daily sweep, the expiring-soon
 * board, and the inactivity warning all read that object. The matching numbers
 * in supabase/migrations/20261209180000_permits.sql must stay in step with it.
 *
 * Notices go to internal company users only, and only by in-app notification
 * and email. This module has no phone, text, or external-contact path.
 */

export const PERMIT_TYPES = ["reroof", "repair", "new_construction", "other"] as const;
export type PermitType = (typeof PERMIT_TYPES)[number];

export const PERMIT_TYPE_LABELS: Record<PermitType, string> = {
  reroof: "Reroof",
  repair: "Repair",
  // The database check still stores this as new_construction.
  new_construction: "Decking / structural",
  other: "Other",
};

export const PERMIT_STATUSES = [
  "requested",
  "submitted",
  "issued",
  "inspection_scheduled",
  "inspection_passed",
  "inspection_failed",
  "closed",
  "denied",
  "cancelled",
  "expired",
] as const;
export type PermitStatus = (typeof PERMIT_STATUSES)[number];

export const PERMIT_STATUS_LABELS: Record<PermitStatus, string> = {
  requested: "Requested",
  submitted: "Submitted",
  issued: "Issued",
  inspection_scheduled: "Inspection scheduled",
  inspection_passed: "Inspection passed",
  inspection_failed: "Inspection failed",
  closed: "Closed",
  denied: "Denied",
  cancelled: "Cancelled",
  expired: "Expired",
};

/** A job can be completed only when every permit is one of these. */
export const PERMIT_JOB_CLEAR_STATUSES = ["closed", "cancelled", "denied"] as const;

export const PERMIT_INSPECTION_RESULTS = ["scheduled", "passed", "failed"] as const;
export type PermitInspectionResult = (typeof PERMIT_INSPECTION_RESULTS)[number];

export const PERMIT_INSPECTION_RESULT_LABELS: Record<PermitInspectionResult, string> = {
  scheduled: "Scheduled",
  passed: "Passed",
  failed: "Failed",
};

/** Roles an admin can pick for company-wide permit notices. */
export const PERMIT_NOTIFY_ROLES = ["company_admin", "accountant"] as const;
export type PermitNotifyRole = (typeof PERMIT_NOTIFY_ROLES)[number];

export const PERMIT_NOTIFY_ROLE_LABELS: Record<PermitNotifyRole, string> = {
  company_admin: "Company admin",
  accountant: "Accounting",
};

/**
 * Office seats. The request form only lists the Permits notification group;
 * these roles still label that list as office and pick a default when the
 * caller has not already limited the roster to the group. A title that says
 * office or permit counts even when the seat role is in the field.
 */
export const PERMIT_OFFICE_ROLES = ["accountant", "director", "team_admin", "company_admin"] as const;

export const PERMIT_CHANNELS = ["in_app", "email"] as const;
export type PermitChannel = (typeof PERMIT_CHANNELS)[number];

export const PERMIT_CLOSEOUT_EVENT = "permits:closeout-blocked";

/** Lead times for the daily permit sweep. Edit these to change the schedule. */
export const PERMIT_THRESHOLDS = {
  /** Days before expiration that each reminder may send. Most urgent wins. */
  reminderLeadDays: [30, 14, 7, 1] as readonly number[],
  /** Of those reminders, these also go to the company notification list. */
  escalationLeadDays: [7, 1] as readonly number[],
  /** Warn when a permit has had no inspection activity for this many days. */
  inactivityDays: 150,
  /** Board filter: expiration date falls inside this many days. */
  expiringSoonDays: 30,
} as const;

export type PermitThresholds = {
  reminderLeadDays: readonly number[];
  escalationLeadDays: readonly number[];
  inactivityDays: number;
  expiringSoonDays: number;
};

export type PermitAttachment = {
  name: string;
  path: string;
  url: string;
};

export type PermitInspection = {
  id: string;
  permitId: string;
  inspectedOn: string;
  type: string;
  result: PermitInspectionResult;
  notes: string;
  createdByName: string;
  createdAt: string;
};

export type PermitEvent = {
  id: string;
  permitId: string;
  jobId: string | null;
  kind: string;
  fromStatus: string;
  toStatus: string;
  body: string;
  actorName: string;
  createdAt: string;
};

export const PERMIT_LAYERS = ["tear_off", "add_layer"] as const;
export type PermitLayer = (typeof PERMIT_LAYERS)[number];

export const PERMIT_LAYER_LABELS: Record<PermitLayer, string> = {
  tear_off: "Tear-off to deck",
  add_layer: "Adding a layer",
};

/** Answers collected on the request form, stored on the permit as request_details. */
export type PermitRequestDetails = {
  roofInstallOn: string;
  totalSqFt: string;
  valueOfWork: string;
  shingles: string;
  layers: PermitLayer;
  hasGas: boolean;
  hasTankless: boolean;
  buildingCount: string;
  storyCount: string;
  homestead: boolean;
};

export function emptyPermitRequestDetails(): PermitRequestDetails {
  return {
    roofInstallOn: "",
    totalSqFt: "",
    valueOfWork: "",
    shingles: "",
    layers: "tear_off",
    hasGas: false,
    hasTankless: false,
    buildingCount: "1",
    storyCount: "1",
    homestead: true,
  };
}

function detailText(value: unknown, max: number) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function detailCount(value: unknown, fallback: string) {
  const text = detailText(value, 4).replace(/[^\d]/g, "");
  if (!text) return fallback;
  const count = Number(text);
  if (!Number.isFinite(count) || count < 1) return fallback;
  return String(Math.min(count, 99));
}

export function normalizePermitRequestDetails(value: unknown): PermitRequestDetails {
  const base = emptyPermitRequestDetails();
  if (!value || typeof value !== "object") return base;
  const row = value as Record<string, unknown>;
  const day = detailText(row.roofInstallOn, 10);
  const sqft = detailText(row.totalSqFt, 12).replace(/[^\d.]/g, "");
  const money = detailText(row.valueOfWork, 14).replace(/[^\d.]/g, "");
  return {
    roofInstallOn: /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : "",
    totalSqFt: sqft,
    valueOfWork: money,
    shingles: detailText(row.shingles, 240),
    layers: row.layers === "add_layer" ? "add_layer" : "tear_off",
    hasGas: row.hasGas === true,
    hasTankless: row.hasTankless === true,
    buildingCount: detailCount(row.buildingCount, base.buildingCount),
    storyCount: detailCount(row.storyCount, base.storyCount),
    homestead: row.homestead !== false,
  };
}

export type PermitCityRequirements = {
  heading: string;
  notice: string | null;
};

/** City questions follow the jurisdiction. Dallas is the city with a dump-receipt rule. */
export function permitCityRequirements(jurisdiction: string): PermitCityRequirements | null {
  const name = jurisdiction.trim();
  if (!name) return null;
  const city = name.replace(/,\s*[A-Za-z]{2}$/, "").trim();
  const dallas = /\bdallas\b/i.test(city);
  return {
    heading: `${city} requirements`,
    notice: dallas
      ? "Dump receipt required. Dallas won't pass inspection until a dump receipt is submitted. We'll remind the crew lead after tear-off."
      : null,
  };
}

export function filterPermitAssignees<T extends { name: string }>(people: readonly T[], query: string) {
  const needle = query.trim().toLowerCase();
  if (!needle) return [...people];
  return people.filter((person) => person.name.toLowerCase().includes(needle));
}

export type Permit = {
  id: string;
  companyId: string;
  jobId: string;
  number: string;
  type: PermitType;
  status: PermitStatus;
  jurisdiction: string;
  neededBy: string | null;
  notes: string;
  requestDetails: PermitRequestDetails;
  assigneeStaffId: string | null;
  requestedByName: string;
  permitNumber: string;
  issuedOn: string | null;
  expiresOn: string | null;
  feeAmount: number | null;
  permitPdfName: string;
  permitPdfPath: string;
  permitPdfUrl: string;
  finalDocumentName: string;
  finalDocumentPath: string;
  finalDocumentUrl: string;
  attachments: PermitAttachment[];
  denyReason: string;
  createdAt: string;
  updatedAt: string;
};

export type PermitStaff = {
  id: string;
  name: string;
  role: string;
  title: string;
  email: string;
  profileId: string | null;
  locked: boolean;
};

export type PermitNotificationSettings = {
  requestRoles: PermitNotifyRole[];
  requestStaffIds: string[];
  feeRoles: PermitNotifyRole[];
  feeStaffIds: string[];
};

export type PermitDelivery = {
  staffId: string;
  channel: PermitChannel;
  kind: string;
  dedupeKey: string;
  subject: string;
  body: string;
  href: string;
};

export type SweepPermit = {
  id: string;
  companyId: string;
  jobId: string;
  jobCode: string;
  jobName: string;
  number: string;
  status: PermitStatus;
  jurisdiction: string;
  assigneeStaffId: string | null;
  expiresOn: string | null;
  issuedOn: string | null;
  requestedAt: string;
  lastInspectionOn: string | null;
  sentKinds: string[];
};

export type SweepCompany = {
  companyId: string;
  companyName: string;
  companyEmail: string;
  settings: PermitNotificationSettings;
  staff: PermitStaff[];
  permits: SweepPermit[];
};

export type SweepAction = {
  type: "expire" | "remind" | "inactivity";
  permitId: string;
  kind: string;
  deliveries: PermitDelivery[];
};

export type JobCloseoutPermit = {
  id: string;
  number: string;
  status: string;
  href: string;
};

export type JobCloseoutBlock = {
  message: string;
  permits: JobCloseoutPermit[];
};

const TERMINAL_STATUSES = new Set<PermitStatus>(["closed", "denied", "cancelled", "expired"]);
const ISSUED_GATE_STATUSES = new Set<PermitStatus>([
  "issued",
  "inspection_scheduled",
  "inspection_passed",
  "inspection_failed",
  "closed",
]);

export function defaultPermitNotificationSettings(): PermitNotificationSettings {
  return {
    requestRoles: ["company_admin", "accountant"],
    requestStaffIds: [],
    feeRoles: ["accountant"],
    feeStaffIds: [],
  };
}

export function parsePermitType(value: string | null | undefined): PermitType {
  return PERMIT_TYPES.includes(value as PermitType) ? (value as PermitType) : "other";
}

export function parsePermitStatus(value: string | null | undefined): PermitStatus | null {
  return PERMIT_STATUSES.includes(value as PermitStatus) ? (value as PermitStatus) : null;
}

export function parseInspectionResult(value: string | null | undefined): PermitInspectionResult | null {
  return PERMIT_INSPECTION_RESULTS.includes(value as PermitInspectionResult)
    ? (value as PermitInspectionResult)
    : null;
}

export function permitStatusLabel(status: string) {
  return parsePermitStatus(status) ? PERMIT_STATUS_LABELS[status as PermitStatus] : status;
}

export function permitBoardHref(permitId?: string) {
  if (!permitId) return "/permits";
  return `/permits?permit=${encodeURIComponent(permitId)}`;
}

export function utcDay(date = new Date()) {
  return date.toISOString().slice(0, 10);
}

export function calendarDaysBetween(fromDay: string, toDay: string) {
  const start = Date.parse(`${fromDay}T00:00:00Z`);
  const end = Date.parse(`${toDay}T00:00:00Z`);
  if (!Number.isFinite(start) || !Number.isFinite(end)) return null;
  return Math.round((end - start) / 86_400_000);
}

export function nextPermitNumber(existing: string[]) {
  const max = existing.reduce((current, value) => {
    const match = value.trim().match(/^PRM-(\d+)$/i);
    return match ? Math.max(current, Number(match[1])) : current;
  }, 0);
  return `PRM-${String(max + 1).padStart(4, "0")}`;
}

export function jurisdictionFromAddress(input: { city?: string | null; state?: string | null; location?: string | null }) {
  const city = input.city?.trim() ?? "";
  const state = input.state?.trim() ?? "";
  if (city && state) return `${city}, ${state}`;
  if (city) return city;
  const location = input.location?.trim() ?? "";
  if (!location) return "";
  const parts = location
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
  if (parts.length >= 3) {
    const cityPart = parts[parts.length - 2] ?? "";
    const statePart = (parts[parts.length - 1] ?? "").split(/\s+/)[0] ?? "";
    if (cityPart && statePart) return `${cityPart}, ${statePart}`;
  }
  if (parts.length === 2) {
    const statePart = (parts[1] ?? "").split(/\s+/)[0] ?? "";
    if (parts[0] && statePart) return `${parts[0]}, ${statePart}`;
  }
  return location;
}

export function isPermitOfficeStaff(member: { role: string; title?: string | null }) {
  if ((PERMIT_OFFICE_ROLES as readonly string[]).includes(member.role)) return true;
  return /\boffice\b|\bpermit\b/i.test(member.title ?? "");
}

export function defaultPermitAssigneeId(staff: PermitStaff[]) {
  const rank: Record<string, number> = { accountant: 0, director: 1, team_admin: 2, company_admin: 3 };
  const office = staff.filter((member) => !member.locked && isPermitOfficeStaff(member));
  office.sort((left, right) => {
    const delta = (rank[left.role] ?? 9) - (rank[right.role] ?? 9);
    if (delta !== 0) return delta;
    return left.name.localeCompare(right.name);
  });
  return office[0]?.id ?? null;
}

/** City jurisdictions read "City of Plano, TX" when the job site has a city and state. */
export function permitJurisdictionSuggestion(input: {
  city?: string | null;
  state?: string | null;
  location?: string | null;
}) {
  const city = input.city?.trim() ?? "";
  const state = input.state?.trim() ?? "";
  if (city && state) return `City of ${city}, ${state}`;
  return jurisdictionFromAddress(input);
}

export type PermitNeededByPreset = "asap" | "this_week" | "before_build";

function permitDay(value: string) {
  const day = value.trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const date = new Date(`${day}T12:00:00`);
  return Number.isNaN(date.getTime()) ? null : date;
}

function permitYmd(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/** Friday of this work week. Saturday and Sunday move to the coming Friday. */
export function permitThisWeekDay(today: string) {
  const date = permitDay(today);
  if (!date) return today.trim().slice(0, 10);
  const weekday = date.getDay();
  const offset = weekday === 6 ? 6 : weekday === 0 ? 5 : 5 - weekday;
  date.setDate(date.getDate() + offset);
  return permitYmd(date);
}

export function defaultPermitNeededBy(startDate: string | null | undefined) {
  const date = permitDay(startDate ?? "");
  return date ? permitYmd(date) : "";
}

export function permitNeededByForPreset(
  preset: PermitNeededByPreset,
  today: string,
  startDate: string | null | undefined,
) {
  if (preset === "asap") {
    const date = permitDay(today);
    return date ? permitYmd(date) : "";
  }
  if (preset === "this_week") return permitThisWeekDay(today);
  return defaultPermitNeededBy(startDate);
}

/** Before build wins when that date is also today or Friday, then ASAP, then this week. */
export function activePermitNeededByPreset(
  neededBy: string,
  today: string,
  startDate: string | null | undefined,
): PermitNeededByPreset | null {
  const day = permitDay(neededBy);
  if (!day) return null;
  const value = permitYmd(day);
  const build = defaultPermitNeededBy(startDate);
  if (build && value === build) return "before_build";
  const todayDay = permitDay(today);
  if (todayDay && value === permitYmd(todayDay)) return "asap";
  if (value === permitThisWeekDay(today)) return "this_week";
  return null;
}

export function formatPermitNeededBy(iso: string) {
  const date = permitDay(iso);
  if (!date) return "";
  const weekday = date.toLocaleDateString("en-US", { weekday: "short" });
  const month = date.toLocaleDateString("en-US", { month: "short" });
  return `${weekday}, ${month} ${date.getDate()}`;
}

export function permitRequestSummary(assigneeName: string, fileCount: number) {
  const who = assigneeName.trim() ? `assigned to ${assigneeName.trim()}` : "unassigned";
  const files =
    fileCount === 1 ? "1 file attached." : fileCount > 1 ? `${fileCount} files attached.` : "No files attached.";
  return `Goes to the permits queue as Requested, ${who}. ${files}`;
}

export function permitAssigneeCaption(input: {
  office: boolean;
  title?: string | null;
  roleLabel?: string | null;
  openCount: number;
}) {
  if (input.office) return `Office · ${input.openCount} open`;
  const title = input.title?.trim() ?? "";
  if (title) return title;
  return input.roleLabel?.trim() || "Field";
}

export function openPermitCount(
  permits: ReadonlyArray<{ assigneeStaffId: string | null; status: string }>,
  staffId: string,
) {
  return permits.filter((permit) => permit.assigneeStaffId === staffId && permitBlocksJobCloseout(permit.status)).length;
}

export type PermitPacketFile = {
  id: string;
  name: string;
  mimeType?: string;
  path: string;
  url: string;
};

export type PermitPacketPick = {
  id: string;
  label: string;
  name: string;
  path: string;
  url: string;
  kind: "contract" | "measurement" | "approval";
  /** Contract and measurement reports start checked. Product approvals start off. */
  checked: boolean;
};

const PERMIT_PACKET_LABELS = {
  contract: "Signed contract",
  measurement: "Roof measurement report",
  approval: "Windstorm / product approval sheet",
} as const;

/** Job files a permit tech usually wants, in packet order. Photos stay out unless they are the signed contract. */
export function permitPacketFiles(input: {
  files: readonly PermitPacketFile[];
  signedContractFileIds?: readonly string[];
  measurementFileIds?: readonly string[];
}): PermitPacketPick[] {
  const contracts = new Set(input.signedContractFileIds ?? []);
  const measurements = new Set(input.measurementFileIds ?? []);
  const picks: PermitPacketPick[] = [];
  for (const file of input.files) {
    const name = file.name.trim();
    const path = file.path.trim();
    if (!file.id || !name || !path || path.includes("..")) continue;
    const mime = (file.mimeType ?? "").toLowerCase();
    let kind: PermitPacketPick["kind"] | null = null;
    if (contracts.has(file.id) || /\b(signed[-\s]?contract|contract|agreement)\b/i.test(name)) kind = "contract";
    else if (
      measurements.has(file.id) ||
      /\b(eagle\s*view|eagleview|measurements?|roof[-\s]?measure)\b/i.test(name)
    ) {
      kind = "measurement";
    } else if (/\b(windstorm|product approval|approval sheet|noa)\b/i.test(name)) kind = "approval";
    if (!kind) continue;
    if ((mime.startsWith("image/") || mime.startsWith("video/")) && kind !== "contract") continue;
    picks.push({
      id: file.id,
      label: PERMIT_PACKET_LABELS[kind],
      name,
      path: path.slice(0, 500),
      url: file.url,
      kind,
      checked: kind !== "approval",
    });
  }
  const rank = { contract: 0, measurement: 1, approval: 2 } as const;
  picks.sort((left, right) => rank[left.kind] - rank[right.kind] || left.name.localeCompare(right.name));
  const counts = new Map<PermitPacketPick["kind"], number>();
  for (const pick of picks) counts.set(pick.kind, (counts.get(pick.kind) ?? 0) + 1);
  return picks.map((pick) =>
    (counts.get(pick.kind) ?? 0) > 1 ? { ...pick, label: `${pick.label} · ${pick.name}` } : pick,
  );
}

export function permitBlocksJobCloseout(status: string) {
  return !(PERMIT_JOB_CLEAR_STATUSES as readonly string[]).includes(status);
}

export function jobCloseoutBlock(
  permits: Array<{ id: string; number: string; status: string }>,
): JobCloseoutBlock | null {
  const open = permits.filter((permit) => permitBlocksJobCloseout(permit.status));
  if (!open.length) return null;
  const listed = open.map((permit) => {
    const href = permitBoardHref(permit.id);
    return {
      id: permit.id,
      number: permit.number || "Permit",
      status: permit.status,
      href,
    };
  });
  const summary = listed
    .map((permit) => `${permit.number} (${permitStatusLabel(permit.status)})`)
    .join(", ");
  return {
    message: `This job still has open permits. Close, cancel, or deny them before completing the job: ${summary}.`,
    permits: listed,
  };
}

export function reportPermitCloseoutBlock(block: JobCloseoutBlock) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(PERMIT_CLOSEOUT_EVENT, { detail: block }));
}

export function isPermitPdfPath(path: string) {
  return /\.pdf$/i.test(path.trim());
}

export function isFinalInspectionType(type: string) {
  return /\bfinal\b/i.test(type.trim());
}

export function statusForInspectionResult(result: PermitInspectionResult): PermitStatus {
  if (result === "passed") return "inspection_passed";
  if (result === "failed") return "inspection_failed";
  return "inspection_scheduled";
}

function latestFinal(inspections: Array<{ inspectedOn: string; type: string; result: string; createdAt?: string }>) {
  const finals = inspections.filter((inspection) => isFinalInspectionType(inspection.type));
  finals.sort((left, right) => {
    const day = right.inspectedOn.localeCompare(left.inspectedOn);
    if (day !== 0) return day;
    return (right.createdAt ?? "").localeCompare(left.createdAt ?? "");
  });
  return finals[0] ?? null;
}

export function permitStatusChangeError(input: {
  from: PermitStatus | null;
  to: PermitStatus;
  permitNumber: string;
  issuedOn: string | null;
  expiresOn: string | null;
  feeAmount: number | null;
  permitPdfPath: string;
  finalDocumentPath: string;
  inspections: Array<{ inspectedOn: string; type: string; result: string; createdAt?: string }>;
  today: string;
}) {
  if (input.from === null && input.to !== "requested") {
    return "A new permit starts as Requested.";
  }
  if (input.from && input.from === input.to) return null;
  if (input.from && TERMINAL_STATUSES.has(input.from)) {
    return `This permit is ${PERMIT_STATUS_LABELS[input.from]} and its status cannot change.`;
  }
  if (ISSUED_GATE_STATUSES.has(input.to)) {
    const missing: string[] = [];
    if (!input.permitNumber.trim()) missing.push("permit number");
    if (!input.issuedOn) missing.push("issue date");
    if (!input.expiresOn) missing.push("expiration date");
    if (input.feeAmount == null || !Number.isFinite(input.feeAmount) || input.feeAmount < 0) missing.push("fee amount");
    if (!isPermitPdfPath(input.permitPdfPath)) missing.push("the permit PDF");
    if (missing.length) {
      return `Moving to ${PERMIT_STATUS_LABELS[input.to]} requires ${missing.join(", ")}.`;
    }
  }
  if (input.to === "closed") {
    const finalInspection = latestFinal(input.inspections);
    if (!finalInspection || finalInspection.result !== "passed") {
      return "A permit can be closed only after a passed final inspection and a final document attached.";
    }
    if (!input.finalDocumentPath.trim()) {
      return "A permit can be closed only after a passed final inspection and a final document attached.";
    }
  }
  if (input.to === "expired") {
    if (!input.expiresOn) return "A permit is marked Expired only after its expiration date.";
    const days = calendarDaysBetween(input.today, input.expiresOn);
    if (days == null || days >= 0) return "A permit is marked Expired only after its expiration date.";
  }
  return null;
}

function uniqueRoles(values: unknown): PermitNotifyRole[] {
  if (!Array.isArray(values)) return [];
  const next: PermitNotifyRole[] = [];
  for (const value of values) {
    if (typeof value !== "string") continue;
    if (!PERMIT_NOTIFY_ROLES.includes(value as PermitNotifyRole)) continue;
    if (!next.includes(value as PermitNotifyRole)) next.push(value as PermitNotifyRole);
  }
  return next;
}

function uniqueIds(values: unknown) {
  if (!Array.isArray(values)) return [];
  const next: string[] = [];
  for (const value of values) {
    if (typeof value !== "string") continue;
    const id = value.trim();
    if (!id || next.includes(id)) continue;
    next.push(id);
  }
  return next;
}

export function normalizePermitNotificationSettings(value: unknown): PermitNotificationSettings {
  const defaults = defaultPermitNotificationSettings();
  if (!value || typeof value !== "object") return defaults;
  const row = value as Record<string, unknown>;
  const hasRequestRoles = "requestRoles" in row || "request_roles" in row;
  const hasFeeRoles = "feeRoles" in row || "fee_roles" in row;
  return {
    requestRoles: hasRequestRoles ? uniqueRoles(row.requestRoles ?? row.request_roles) : defaults.requestRoles,
    requestStaffIds: uniqueIds(row.requestStaffIds ?? row.request_staff_ids),
    feeRoles: hasFeeRoles ? uniqueRoles(row.feeRoles ?? row.fee_roles) : defaults.feeRoles,
    feeStaffIds: uniqueIds(row.feeStaffIds ?? row.fee_staff_ids),
  };
}

/** A staff mailbox. Blank, phone-shaped, and non-email values are not deliverable. */
export function isInternalPermitMailbox(email: string) {
  const value = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) return false;
  if (/^\+?\d[\d\s().-]{6,}$/.test(value)) return false;
  return true;
}

export function resolvePermitRecipients(
  staff: PermitStaff[],
  settings: PermitNotificationSettings,
  audience: "request" | "fee",
) {
  const roles = new Set(audience === "fee" ? settings.feeRoles : settings.requestRoles);
  const ids = new Set(audience === "fee" ? settings.feeStaffIds : settings.requestStaffIds);
  const chosen = staff.filter((member) => {
    if (member.locked) return false;
    if (ids.has(member.id)) return true;
    return roles.has(member.role as PermitNotifyRole);
  });
  const seen = new Set<string>();
  return chosen
    .filter((member) => {
      if (seen.has(member.id)) return false;
      seen.add(member.id);
      return true;
    })
    .sort((left, right) => left.name.localeCompare(right.name) || left.id.localeCompare(right.id));
}

export function planDeliveriesForRecipients(input: {
  recipients: PermitStaff[];
  permitId: string;
  kind: string;
  subject: string;
  body: string;
  href: string;
}) {
  const deliveries: PermitDelivery[] = [];
  for (const member of input.recipients) {
    if (member.locked) continue;
    if (member.profileId) {
      deliveries.push({
        staffId: member.id,
        channel: "in_app",
        kind: input.kind,
        dedupeKey: `${input.permitId}:${input.kind}:${member.id}:in_app`,
        subject: input.subject,
        body: input.body,
        href: input.href,
      });
    }
    if (isInternalPermitMailbox(member.email)) {
      deliveries.push({
        staffId: member.id,
        channel: "email",
        kind: input.kind,
        dedupeKey: `${input.permitId}:${input.kind}:${member.id}:email`,
        subject: input.subject,
        body: input.body,
        href: input.href,
      });
    }
  }
  return deliveries;
}

export function filterInternalDeliveries(deliveries: PermitDelivery[], staff: PermitStaff[]) {
  const allowed = new Set(staff.filter((member) => !member.locked).map((member) => member.id));
  return deliveries.filter(
    (delivery) =>
      (delivery.channel === "email" || delivery.channel === "in_app") && allowed.has(delivery.staffId),
  );
}

export function internalMailboxFor(staff: PermitStaff[], staffId: string) {
  const member = staff.find((item) => item.id === staffId && !item.locked);
  if (!member || !isInternalPermitMailbox(member.email)) return null;
  return member.email.trim().toLowerCase();
}

function noticeCopy(input: { number: string; summary: string; href: string }) {
  return {
    subject: input.summary,
    body: input.summary,
    href: input.href,
  };
}

export function planStatusDeliveries(input: {
  permitId: string;
  number: string;
  assigneeStaffId: string | null;
  from: PermitStatus | null;
  to: PermitStatus;
  feeAmount: number | null;
  staff: PermitStaff[];
  settings: PermitNotificationSettings;
  actorName: string;
}) {
  const href = permitBoardHref(input.permitId);
  const label = PERMIT_STATUS_LABELS[input.to];
  const summary =
    input.from === null
      ? `${input.actorName} requested permit ${input.number}.`
      : `${input.actorName} moved permit ${input.number} to ${label}.`;
  const recipients = resolvePermitRecipients(input.staff, input.settings, "request");
  const assignee = input.staff.find((member) => member.id === input.assigneeStaffId && !member.locked);
  const audience = assignee ? dedupeStaff([assignee, ...recipients]) : recipients;
  const kind = input.from === null ? "request" : `status:${input.to}`;
  const copy = noticeCopy({ number: input.number, summary, href });
  const deliveries = planDeliveriesForRecipients({
    recipients: audience,
    permitId: input.permitId,
    kind,
    ...copy,
  });
  if (input.to === "issued" && input.feeAmount != null && input.feeAmount > 0) {
    const feeAudience = resolvePermitRecipients(input.staff, input.settings, "fee");
    const amount = input.feeAmount.toFixed(2);
    deliveries.push(
      ...planDeliveriesForRecipients({
        recipients: feeAudience,
        permitId: input.permitId,
        kind: "fee_due",
        subject: `Permit fee due on ${input.number}`,
        body: `Permit ${input.number} was issued with a fee of $${amount}.`,
        href,
      }),
    );
  }
  return filterInternalDeliveries(deliveries, input.staff);
}

/** New permit requests email the job's assignees and the Permits group. */
export function planPermitSubmissionDeliveries(input: {
  permitId: string;
  number: string;
  jobLabel: string;
  actorName: string;
  staff: PermitStaff[];
  recipients: PermitStaff[];
}) {
  const place = input.jobLabel.trim() || "a job";
  const summary = `${input.actorName} requested permit ${input.number} on ${place}.`;
  const href = permitBoardHref(input.permitId);
  return filterInternalDeliveries(
    planDeliveriesForRecipients({
      recipients: input.recipients,
      permitId: input.permitId,
      kind: "request",
      subject: summary,
      body: summary,
      href,
    }),
    input.staff,
  );
}

function dedupeStaff(staff: PermitStaff[]) {
  const seen = new Set<string>();
  return staff.filter((member) => {
    if (seen.has(member.id)) return false;
    seen.add(member.id);
    return true;
  });
}

export function nextExpirationReminder(
  daysRemaining: number,
  sentKinds: readonly string[],
  thresholds: PermitThresholds = PERMIT_THRESHOLDS,
) {
  if (daysRemaining < 0) return null;
  const sent = new Set(sentKinds);
  const leads = [...thresholds.reminderLeadDays].sort((left, right) => left - right);
  for (const days of leads) {
    if (!Number.isFinite(days) || days < 0) continue;
    if (daysRemaining > days) continue;
    const kind = `expire_${days}`;
    if (sent.has(kind)) return null;
    return {
      kind,
      leadDays: days,
      escalate: thresholds.escalationLeadDays.includes(days),
    };
  }
  return null;
}

export function lastPermitActivityDay(permit: {
  lastInspectionOn: string | null;
  issuedOn: string | null;
  requestedAt: string;
}) {
  const requested = permit.requestedAt.slice(0, 10);
  const days = [permit.lastInspectionOn, permit.issuedOn, requested].filter(
    (day): day is string => Boolean(day && /^\d{4}-\d{2}-\d{2}/.test(day)),
  );
  if (!days.length) return null;
  return days.sort()[days.length - 1] ?? null;
}

export function nextInactivityReminder(
  permit: { status: string; lastInspectionOn: string | null; issuedOn: string | null; requestedAt: string },
  today: string,
  sentKinds: readonly string[],
  thresholds: PermitThresholds = PERMIT_THRESHOLDS,
) {
  if (!isSweepCandidate(permit.status)) return null;
  const anchor = lastPermitActivityDay(permit);
  if (!anchor) return null;
  const elapsed = calendarDaysBetween(anchor, today);
  if (elapsed == null || elapsed < thresholds.inactivityDays) return null;
  const kind = `inactivity_${anchor}`;
  if (sentKinds.includes(kind)) return null;
  return { kind, anchor, elapsed };
}

export function isSweepCandidate(status: string) {
  return permitBlocksJobCloseout(status) && status !== "expired";
}

export function isExpiringSoon(input: { expiresOn: string | null; status: string; today: string }, thresholds: PermitThresholds = PERMIT_THRESHOLDS) {
  if (!input.expiresOn || !isSweepCandidate(input.status)) return false;
  const days = calendarDaysBetween(input.today, input.expiresOn);
  if (days == null) return false;
  return days >= 0 && days <= thresholds.expiringSoonDays;
}

function reminderAudience(input: {
  permit: SweepPermit;
  staff: PermitStaff[];
  settings: PermitNotificationSettings;
  escalate: boolean;
}) {
  const assignee = input.staff.find((member) => member.id === input.permit.assigneeStaffId && !member.locked);
  const configured = resolvePermitRecipients(input.staff, input.settings, "request");
  if (!assignee) return configured;
  if (input.escalate) return dedupeStaff([assignee, ...configured]);
  return [assignee];
}

export function planPermitSweep(input: { today: string; companies: SweepCompany[]; thresholds?: PermitThresholds }) {
  const thresholds = input.thresholds ?? PERMIT_THRESHOLDS;
  const actions: SweepAction[] = [];
  for (const company of input.companies) {
    for (const permit of company.permits) {
      if (!isSweepCandidate(permit.status)) continue;
      const href = permitBoardHref(permit.id);
      const place = permit.jurisdiction.trim() || permit.jobCode || permit.jobName || "the job";
      if (permit.expiresOn) {
        const days = calendarDaysBetween(input.today, permit.expiresOn);
        if (days != null && days < 0) {
          const recipients = reminderAudience({
            permit,
            staff: company.staff,
            settings: company.settings,
            escalate: true,
          });
          actions.push({
            type: "expire",
            permitId: permit.id,
            kind: "status:expired",
            deliveries: filterInternalDeliveries(
              planDeliveriesForRecipients({
                recipients,
                permitId: permit.id,
                kind: "status:expired",
                subject: `Permit ${permit.number} expired`,
                body: `Permit ${permit.number} for ${place} expired on ${permit.expiresOn}. It is now Expired.`,
                href,
              }),
              company.staff,
            ),
          });
          continue;
        }
        if (days != null) {
          const reminder = nextExpirationReminder(days, permit.sentKinds, thresholds);
          if (reminder) {
            const recipients = reminderAudience({
              permit,
              staff: company.staff,
              settings: company.settings,
              escalate: reminder.escalate,
            });
            const when = days === 0 ? "today" : days === 1 ? "tomorrow" : `in ${days} days`;
            actions.push({
              type: "remind",
              permitId: permit.id,
              kind: reminder.kind,
              deliveries: filterInternalDeliveries(
                planDeliveriesForRecipients({
                  recipients,
                  permitId: permit.id,
                  kind: reminder.kind,
                  subject: `Permit ${permit.number} expires ${when}`,
                  body: `Permit ${permit.number} for ${place} expires on ${permit.expiresOn} (${when}).`,
                  href,
                }),
                company.staff,
              ),
            });
          }
        }
      }
      const quiet = nextInactivityReminder(permit, input.today, permit.sentKinds, thresholds);
      if (quiet) {
        const recipients = reminderAudience({
          permit,
          staff: company.staff,
          settings: company.settings,
          escalate: true,
        });
        actions.push({
          type: "inactivity",
          permitId: permit.id,
          kind: quiet.kind,
          deliveries: filterInternalDeliveries(
            planDeliveriesForRecipients({
              recipients,
              permitId: permit.id,
              kind: quiet.kind,
              subject: `Permit ${permit.number} has no inspection activity`,
              body: `Permit ${permit.number} for ${place} has had no inspection activity since ${quiet.anchor} (${quiet.elapsed} days). Many jurisdictions void a permit at 180 days.`,
              href,
            }),
            company.staff,
          ),
        });
      }
    }
  }
  return actions;
}

export function parseSweepContext(value: unknown, fallbackToday: string): { today: string; companies: SweepCompany[] } {
  if (!value || typeof value !== "object") return { today: fallbackToday, companies: [] };
  const row = value as Record<string, unknown>;
  const today = typeof row.today === "string" && /^\d{4}-\d{2}-\d{2}$/.test(row.today) ? row.today : fallbackToday;
  const companies = Array.isArray(row.companies) ? row.companies.map(parseSweepCompany).filter((company): company is SweepCompany => Boolean(company)) : [];
  return { today, companies };
}

function parseSweepCompany(value: unknown): SweepCompany | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Record<string, unknown>;
  const companyId = typeof row.companyId === "string" ? row.companyId : "";
  if (!companyId) return null;
  const staff = Array.isArray(row.staff) ? row.staff.map(parsePermitStaff).filter((member): member is PermitStaff => Boolean(member)) : [];
  const permits = Array.isArray(row.permits)
    ? row.permits.map(parseSweepPermit).filter((permit): permit is SweepPermit => Boolean(permit))
    : [];
  return {
    companyId,
    companyName: typeof row.companyName === "string" ? row.companyName : "",
    companyEmail: typeof row.companyEmail === "string" ? row.companyEmail : "",
    settings: normalizePermitNotificationSettings(row.settings),
    staff,
    permits,
  };
}

function parsePermitStaff(value: unknown): PermitStaff | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Record<string, unknown>;
  const id = typeof row.id === "string" ? row.id : "";
  if (!id) return null;
  return {
    id,
    name: typeof row.name === "string" ? row.name : "",
    role: typeof row.role === "string" ? row.role : "",
    title: typeof row.title === "string" ? row.title : "",
    email: typeof row.email === "string" ? row.email : "",
    profileId: typeof row.profileId === "string" ? row.profileId : null,
    locked: row.locked === true,
  };
}

function parseSweepPermit(value: unknown): SweepPermit | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Record<string, unknown>;
  const id = typeof row.id === "string" ? row.id : "";
  const status = parsePermitStatus(typeof row.status === "string" ? row.status : "");
  if (!id || !status) return null;
  const sent = Array.isArray(row.sentKinds) ? row.sentKinds.filter((item): item is string => typeof item === "string") : [];
  return {
    id,
    companyId: typeof row.companyId === "string" ? row.companyId : "",
    jobId: typeof row.jobId === "string" ? row.jobId : "",
    jobCode: typeof row.jobCode === "string" ? row.jobCode : "",
    jobName: typeof row.jobName === "string" ? row.jobName : "",
    number: typeof row.number === "string" ? row.number : "",
    status,
    jurisdiction: typeof row.jurisdiction === "string" ? row.jurisdiction : "",
    assigneeStaffId: typeof row.assigneeStaffId === "string" ? row.assigneeStaffId : null,
    expiresOn: typeof row.expiresOn === "string" ? row.expiresOn.slice(0, 10) : null,
    issuedOn: typeof row.issuedOn === "string" ? row.issuedOn.slice(0, 10) : null,
    requestedAt: typeof row.requestedAt === "string" ? row.requestedAt : "",
    lastInspectionOn: typeof row.lastInspectionOn === "string" ? row.lastInspectionOn.slice(0, 10) : null,
    sentKinds: sent,
  };
}

function asAttachments(value: unknown): PermitAttachment[] {
  if (!Array.isArray(value)) return [];
  const next: PermitAttachment[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const row = item as Record<string, unknown>;
    const name = typeof row.name === "string" ? row.name : "";
    const path = typeof row.path === "string" ? row.path : "";
    if (!name && !path) continue;
    next.push({ name, path, url: typeof row.url === "string" ? row.url : "" });
  }
  return next;
}

export function mapPermit(row: Record<string, unknown>): Permit | null {
  const id = typeof row.id === "string" ? row.id : "";
  const status = parsePermitStatus(typeof row.status === "string" ? row.status : "");
  if (!id || !status) return null;
  const fee = row.fee_amount;
  return {
    id,
    companyId: typeof row.company_id === "string" ? row.company_id : "",
    jobId: typeof row.job_id === "string" ? row.job_id : "",
    number: typeof row.number === "string" ? row.number : "",
    type: parsePermitType(typeof row.permit_type === "string" ? row.permit_type : ""),
    status,
    jurisdiction: typeof row.jurisdiction === "string" ? row.jurisdiction : "",
    neededBy: typeof row.needed_by === "string" ? row.needed_by.slice(0, 10) : null,
    notes: typeof row.notes === "string" ? row.notes : "",
    requestDetails: normalizePermitRequestDetails(row.request_details),
    assigneeStaffId: typeof row.assignee_staff_id === "string" ? row.assignee_staff_id : null,
    requestedByName: typeof row.requested_by_name === "string" ? row.requested_by_name : "",
    permitNumber: typeof row.permit_number === "string" ? row.permit_number : "",
    issuedOn: typeof row.issued_on === "string" ? row.issued_on.slice(0, 10) : null,
    expiresOn: typeof row.expires_on === "string" ? row.expires_on.slice(0, 10) : null,
    feeAmount: typeof fee === "number" ? fee : typeof fee === "string" && fee.trim() ? Number(fee) : null,
    permitPdfName: typeof row.permit_pdf_name === "string" ? row.permit_pdf_name : "",
    permitPdfPath: typeof row.permit_pdf_path === "string" ? row.permit_pdf_path : "",
    permitPdfUrl: typeof row.permit_pdf_url === "string" ? row.permit_pdf_url : "",
    finalDocumentName: typeof row.final_document_name === "string" ? row.final_document_name : "",
    finalDocumentPath: typeof row.final_document_path === "string" ? row.final_document_path : "",
    finalDocumentUrl: typeof row.final_document_url === "string" ? row.final_document_url : "",
    attachments: asAttachments(row.attachments),
    denyReason: typeof row.deny_reason === "string" ? row.deny_reason : "",
    createdAt: typeof row.created_at === "string" ? row.created_at : "",
    updatedAt: typeof row.updated_at === "string" ? row.updated_at : "",
  };
}

export function mapPermitInspection(row: Record<string, unknown>): PermitInspection | null {
  const id = typeof row.id === "string" ? row.id : "";
  const result = parseInspectionResult(typeof row.result === "string" ? row.result : "");
  if (!id || !result) return null;
  return {
    id,
    permitId: typeof row.permit_id === "string" ? row.permit_id : "",
    inspectedOn: typeof row.inspected_on === "string" ? row.inspected_on.slice(0, 10) : "",
    type: typeof row.inspection_type === "string" ? row.inspection_type : "",
    result,
    notes: typeof row.notes === "string" ? row.notes : "",
    createdByName: typeof row.created_by_name === "string" ? row.created_by_name : "",
    createdAt: typeof row.created_at === "string" ? row.created_at : "",
  };
}

export function mapPermitEvent(row: Record<string, unknown>): PermitEvent | null {
  const id = typeof row.id === "string" ? row.id : "";
  if (!id) return null;
  return {
    id,
    permitId: typeof row.permit_id === "string" ? row.permit_id : "",
    jobId: typeof row.job_id === "string" ? row.job_id : null,
    kind: typeof row.kind === "string" ? row.kind : "",
    fromStatus: typeof row.from_status === "string" ? row.from_status : "",
    toStatus: typeof row.to_status === "string" ? row.to_status : "",
    body: typeof row.body === "string" ? row.body : "",
    actorName: typeof row.actor_name === "string" ? row.actor_name : "",
    createdAt: typeof row.created_at === "string" ? row.created_at : "",
  };
}
