export const CLAIM_STATUSES = [
  "intake",
  "inspected",
  "estimate_sent",
  "supplementing",
  "approved",
  "depreciation",
  "closed",
  "denied",
] as const;

export type ClaimStatus = (typeof CLAIM_STATUSES)[number];

export const CLAIM_STATUS_LABELS: Record<ClaimStatus, string> = {
  intake: "Intake",
  inspected: "Inspected",
  estimate_sent: "Estimate sent",
  supplementing: "Supplementing",
  approved: "Approved",
  depreciation: "Recovering depreciation",
  closed: "Closed",
  denied: "Denied",
};

export const CLAIM_PERILS = ["hail", "wind", "water", "fire", "other"] as const;
export type ClaimPeril = (typeof CLAIM_PERILS)[number];

export const CLAIM_PERIL_LABELS: Record<ClaimPeril, string> = {
  hail: "Hail",
  wind: "Wind",
  water: "Water",
  fire: "Fire",
  other: "Other",
};

export const SUPPLEMENT_STATUSES = ["draft", "submitted", "approved", "partial", "denied"] as const;
export type SupplementStatus = (typeof SUPPLEMENT_STATUSES)[number];

export const SUPPLEMENT_STATUS_LABELS: Record<SupplementStatus, string> = {
  draft: "Draft",
  submitted: "Submitted",
  approved: "Approved",
  partial: "Partial",
  denied: "Denied",
};

export const CHECK_KINDS = ["acv", "depreciation", "supplement", "other"] as const;
export type CheckKind = (typeof CHECK_KINDS)[number];

export const CHECK_KIND_LABELS: Record<CheckKind, string> = {
  acv: "ACV",
  depreciation: "Depreciation",
  supplement: "Supplement",
  other: "Other",
};

export const CHECK_PAYEES = ["homeowner", "mortgage", "contractor", "split"] as const;
export type CheckPayee = (typeof CHECK_PAYEES)[number];

export const CHECK_PAYEE_LABELS: Record<CheckPayee, string> = {
  homeowner: "Homeowner",
  mortgage: "Mortgage company",
  contractor: "Contractor",
  split: "Split",
};

export const CLAIM_DOCUMENT_ROLES = ["scope", "supplement", "check", "letter", "photo", "other"] as const;
export type ClaimDocumentRole = (typeof CLAIM_DOCUMENT_ROLES)[number];

export const CLAIM_DOCUMENT_ROLE_LABELS: Record<ClaimDocumentRole, string> = {
  scope: "Scope / estimate",
  supplement: "Supplement packet",
  check: "Check image",
  letter: "Carrier letter",
  photo: "Claim photo",
  other: "Other",
};

export const CLAIM_LINE_SOURCES = ["manual", "csv", "pdf", "esx"] as const;
export type ClaimLineSource = (typeof CLAIM_LINE_SOURCES)[number];

export interface ClaimLineItem {
  id: string;
  cat: string;
  sel: string;
  description: string;
  quantity: number;
  unit: string;
  unitPrice: number;
  rcv: number;
  acv: number;
  depreciation: number;
  section: string;
  activity: string;
  notes: string;
  source: ClaimLineSource;
  /** Null = base carrier scope. Set when the line belongs to a supplement delta. */
  supplementId: string | null;
}

export interface ClaimDocument {
  id: string;
  jobFileId: string;
  role: ClaimDocumentRole;
  label: string;
  supplementId: string | null;
  attachedAt: string;
}

export interface ClaimSupplement {
  id: string;
  title: string;
  status: SupplementStatus;
  requested: number;
  approved: number;
  submittedAt: string | null;
  decidedAt: string | null;
  notes: string;
  /** Optional links to claim line items that make up this supplement. */
  lineIds: string[];
}

export interface ClaimCheck {
  id: string;
  kind: CheckKind;
  payee: CheckPayee;
  amount: number;
  receivedAt: string;
  reference: string;
  supplementId: string | null;
  notes: string;
}

export interface JobInsurance {
  id: string;
  jobId: string;
  carrier: string;
  claimNumber: string;
  policyNumber: string;
  dateOfLoss: string | null;
  peril: ClaimPeril | "";
  status: ClaimStatus;
  deductible: number;
  rcv: number;
  acv: number;
  depreciation: number;
  recoverable: boolean;
  overheadProfit: number;
  mortgageCompany: string;
  loanNumber: string;
  adjusterName: string;
  adjusterEmail: string;
  adjusterPhone: string;
  notes: string;
  lineItems: ClaimLineItem[];
  documents: ClaimDocument[];
  supplements: ClaimSupplement[];
  checks: ClaimCheck[];
  updatedAt: string;
}

export interface ClaimTotals {
  approvedSupplements: number;
  openRequested: number;
  openCount: number;
  rcvWithSupplements: number;
  netClaim: number;
  collected: number;
  outstanding: number;
  lineRcv: number;
  lineAcv: number;
  lineDepreciation: number;
  depreciationCollected: number;
  depreciationRemaining: number;
}

/** Forward-only claim status ladder (denied is sideways / terminal). */
export const CLAIM_STATUS_ORDER: ClaimStatus[] = [
  "intake",
  "inspected",
  "estimate_sent",
  "supplementing",
  "approved",
  "depreciation",
  "closed",
];

function money(value: unknown) {
  const amount = typeof value === "number" ? value : Number(value);
  return Number.isFinite(amount) ? amount : 0;
}

function text(value: unknown) {
  return typeof value === "string" ? value : "";
}

export function isClaimStatus(value: string): value is ClaimStatus {
  return (CLAIM_STATUSES as readonly string[]).includes(value);
}

export function isClaimPeril(value: string): value is ClaimPeril {
  return (CLAIM_PERILS as readonly string[]).includes(value);
}

export function isSupplementStatus(value: string): value is SupplementStatus {
  return (SUPPLEMENT_STATUSES as readonly string[]).includes(value);
}

function isCheckKind(value: string): value is CheckKind {
  return (CHECK_KINDS as readonly string[]).includes(value);
}

function isCheckPayee(value: string): value is CheckPayee {
  return (CHECK_PAYEES as readonly string[]).includes(value);
}

function isClaimDocumentRole(value: string): value is ClaimDocumentRole {
  return (CLAIM_DOCUMENT_ROLES as readonly string[]).includes(value);
}

function isClaimLineSource(value: string): value is ClaimLineSource {
  return (CLAIM_LINE_SOURCES as readonly string[]).includes(value);
}

function parseLineIds(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.map((item) => text(item).trim()).filter(Boolean);
}

export function emptyClaimLineItem(id?: string): ClaimLineItem {
  return {
    id: id ?? "",
    cat: "",
    sel: "",
    description: "",
    quantity: 0,
    unit: "EA",
    unitPrice: 0,
    rcv: 0,
    acv: 0,
    depreciation: 0,
    section: "General",
    activity: "+",
    notes: "",
    source: "manual",
    supplementId: null,
  };
}

export function parseLineItems(value: unknown): ClaimLineItem[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const row = item as Record<string, unknown>;
    const id = text(row.id).trim();
    if (!id) return [];
    const source = text(row.source);
    return [
      {
        id,
        cat: text(row.cat),
        sel: text(row.sel),
        description: text(row.description),
        quantity: money(row.quantity),
        unit: text(row.unit) || "EA",
        unitPrice: money(row.unitPrice),
        rcv: money(row.rcv),
        acv: money(row.acv),
        depreciation: money(row.depreciation),
        section: text(row.section) || "General",
        activity: text(row.activity) || "+",
        notes: text(row.notes),
        source: isClaimLineSource(source) ? source : "manual",
        supplementId: text(row.supplementId) || null,
      },
    ];
  });
}

export function parseDocuments(value: unknown): ClaimDocument[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const row = item as Record<string, unknown>;
    const id = text(row.id).trim();
    const jobFileId = text(row.jobFileId).trim();
    if (!id || !jobFileId) return [];
    const role = text(row.role);
    return [
      {
        id,
        jobFileId,
        role: isClaimDocumentRole(role) ? role : "other",
        label: text(row.label),
        supplementId: text(row.supplementId) || null,
        attachedAt: text(row.attachedAt) || new Date().toISOString(),
      },
    ];
  });
}

export function parseSupplements(value: unknown): ClaimSupplement[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const row = item as Record<string, unknown>;
    const id = text(row.id).trim();
    if (!id) return [];
    const status = text(row.status);
    return [
      {
        id,
        title: text(row.title),
        status: isSupplementStatus(status) ? status : "draft",
        requested: money(row.requested),
        approved: money(row.approved),
        submittedAt: text(row.submittedAt) || null,
        decidedAt: text(row.decidedAt) || null,
        notes: text(row.notes),
        lineIds: parseLineIds(row.lineIds),
      },
    ];
  });
}

export function parseChecks(value: unknown): ClaimCheck[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const row = item as Record<string, unknown>;
    const id = text(row.id).trim();
    if (!id) return [];
    const kind = text(row.kind);
    const payee = text(row.payee);
    return [
      {
        id,
        kind: isCheckKind(kind) ? kind : "other",
        payee: isCheckPayee(payee) ? payee : "homeowner",
        amount: money(row.amount),
        receivedAt: text(row.receivedAt),
        reference: text(row.reference),
        supplementId: text(row.supplementId) || null,
        notes: text(row.notes),
      },
    ];
  });
}

export function emptyJobInsurance(jobId: string, id?: string): JobInsurance {
  return {
    id: id ?? "",
    jobId,
    carrier: "",
    claimNumber: "",
    policyNumber: "",
    dateOfLoss: null,
    peril: "",
    status: "intake",
    deductible: 0,
    rcv: 0,
    acv: 0,
    depreciation: 0,
    recoverable: true,
    overheadProfit: 0,
    mortgageCompany: "",
    loanNumber: "",
    adjusterName: "",
    adjusterEmail: "",
    adjusterPhone: "",
    notes: "",
    lineItems: [],
    documents: [],
    supplements: [],
    checks: [],
    updatedAt: new Date().toISOString(),
  };
}

export function claimTotals(
  claim: Pick<
    JobInsurance,
    "rcv" | "acv" | "deductible" | "depreciation" | "recoverable" | "supplements" | "checks" | "lineItems"
  >,
): ClaimTotals {
  const approvedSupplements = claim.supplements
    .filter((item) => item.status === "approved" || item.status === "partial")
    .reduce((sum, item) => sum + item.approved, 0);
  const open = claim.supplements.filter((item) => item.status === "draft" || item.status === "submitted");
  const rcvWithSupplements = claim.rcv + approvedSupplements;
  const netClaim = rcvWithSupplements - claim.deductible;
  const collected = claim.checks.reduce((sum, item) => sum + item.amount, 0);
  const baseLines = (claim.lineItems ?? []).filter((line) => !line.supplementId);
  const lineRcv = baseLines.reduce((sum, line) => sum + line.rcv, 0);
  const lineAcv = baseLines.reduce((sum, line) => sum + line.acv, 0);
  const lineDepreciation = baseLines.reduce((sum, line) => sum + line.depreciation, 0);
  const heldDepreciation = claim.depreciation || lineDepreciation;
  const depreciationCollected = claim.checks
    .filter((item) => item.kind === "depreciation")
    .reduce((sum, item) => sum + item.amount, 0);
  const depreciationRemaining = claim.recoverable ? Math.max(0, heldDepreciation - depreciationCollected) : 0;
  return {
    approvedSupplements,
    openRequested: open.reduce((sum, item) => sum + item.requested, 0),
    openCount: open.length,
    rcvWithSupplements,
    netClaim,
    collected,
    outstanding: netClaim - collected,
    lineRcv,
    lineAcv,
    lineDepreciation,
    depreciationCollected,
    depreciationRemaining,
  };
}

/** Sum requested amounts from lines tied to a supplement (or all supplement-scoped lines). */
export function supplementLineDelta(
  claim: Pick<JobInsurance, "lineItems" | "supplements">,
  supplementId: string,
) {
  const lines = (claim.lineItems ?? []).filter((line) => line.supplementId === supplementId);
  const requested = lines.reduce((sum, line) => sum + line.rcv, 0);
  const supplement = claim.supplements.find((item) => item.id === supplementId);
  return {
    lineCount: lines.length,
    requested,
    approved: supplement?.approved ?? 0,
    lines,
  };
}

export function applyLineTotalsToClaim(claim: JobInsurance): JobInsurance {
  const totals = claimTotals(claim);
  if (!totals.lineRcv && !totals.lineAcv) return claim;
  return {
    ...claim,
    rcv: totals.lineRcv || claim.rcv,
    acv: totals.lineAcv || claim.acv,
    depreciation: totals.lineDepreciation || claim.depreciation,
  };
}

function statusRank(status: ClaimStatus) {
  if (status === "denied") return -1;
  const index = CLAIM_STATUS_ORDER.indexOf(status);
  return index >= 0 ? index : 0;
}

/**
 * Suggest the next claim status from supplements, scope, and checks.
 * Never moves backward (except staying on denied). Returns null when no change.
 */
export function suggestClaimStatus(claim: JobInsurance): ClaimStatus | null {
  if (claim.status === "denied" || claim.status === "closed") return null;
  const totals = claimTotals(claim);
  const hasSubmitted = claim.supplements.some((item) => item.status === "submitted");
  const hasOpenDraft = claim.supplements.some((item) => item.status === "draft");
  const hasApprovedSupp = claim.supplements.some(
    (item) => item.status === "approved" || item.status === "partial",
  );
  const hasScope = claim.rcv > 0 || (claim.lineItems ?? []).some((line) => !line.supplementId && line.rcv > 0);

  let suggested: ClaimStatus = claim.status;
  if (hasSubmitted || (hasOpenDraft && claim.status !== "intake")) {
    suggested = "supplementing";
  } else if (hasApprovedSupp && !hasSubmitted && !hasOpenDraft) {
    suggested = claim.recoverable && totals.depreciationRemaining > 0 ? "depreciation" : "approved";
  } else if (hasScope && claim.status === "intake") {
    suggested = "estimate_sent";
  } else if (
    claim.status !== "intake" &&
    !hasSubmitted &&
    !hasOpenDraft &&
    totals.outstanding <= 0 &&
    totals.collected > 0 &&
    (!claim.recoverable || totals.depreciationRemaining <= 0)
  ) {
    suggested = "closed";
  } else if (
    claim.recoverable &&
    totals.depreciationRemaining > 0 &&
    totals.collected > 0 &&
    !hasSubmitted &&
    !hasOpenDraft
  ) {
    suggested = "depreciation";
  }

  if (suggested === claim.status) return null;
  if (statusRank(suggested) < statusRank(claim.status) && claim.status !== "supplementing") {
    // Allow dropping back to supplementing when a new supplement opens.
    if (!(suggested === "supplementing" && hasSubmitted)) return null;
  }
  return suggested;
}

/** Apply status stamps on supplements when status flips (submitted / decided dates). */
export function stampSupplementDates(supplement: ClaimSupplement, today = new Date().toISOString().slice(0, 10)): ClaimSupplement {
  const next = { ...supplement };
  if ((next.status === "submitted" || next.status === "approved" || next.status === "partial" || next.status === "denied") && !next.submittedAt) {
    next.submittedAt = today;
  }
  if ((next.status === "approved" || next.status === "partial" || next.status === "denied") && !next.decidedAt) {
    next.decidedAt = today;
  }
  if (next.status === "draft") {
    // leave dates as the user set them
  }
  return next;
}

export function jobInsurancePayload(claim: JobInsurance, companyId: string) {
  return {
    id: claim.id,
    company_id: companyId,
    job_id: claim.jobId,
    carrier: claim.carrier.trim(),
    claim_number: claim.claimNumber.trim(),
    policy_number: claim.policyNumber.trim(),
    date_of_loss: claim.dateOfLoss || null,
    peril: claim.peril,
    status: claim.status,
    deductible: claim.deductible,
    rcv: claim.rcv,
    acv: claim.acv,
    depreciation: claim.depreciation,
    recoverable: claim.recoverable,
    overhead_profit: claim.overheadProfit,
    mortgage_company: claim.mortgageCompany.trim(),
    loan_number: claim.loanNumber.trim(),
    adjuster_name: claim.adjusterName.trim(),
    adjuster_email: claim.adjusterEmail.trim(),
    adjuster_phone: claim.adjusterPhone.trim(),
    notes: claim.notes,
    line_items: claim.lineItems,
    documents: claim.documents,
    supplements: claim.supplements,
    checks: claim.checks,
    updated_at: claim.updatedAt,
  };
}

export function supplementIsOpen(status: SupplementStatus) {
  return status === "draft" || status === "submitted";
}

function dollars(amount: number) {
  return amount.toLocaleString("en-US", { style: "currency", currency: "USD" });
}

/** One activity line when the claim, a supplement, or a check actually moves. */
export function insuranceActivityNote(before: JobInsurance | undefined, after: JobInsurance) {
  if (!before) {
    const who = after.carrier.trim() || "Insurance";
    const number = after.claimNumber.trim();
    return `Opened the ${who} claim${number ? ` ${number}` : ""}.`;
  }
  const lines: string[] = [];
  if (before.status !== after.status) {
    lines.push(`Claim is ${CLAIM_STATUS_LABELS[after.status].toLowerCase()}.`);
  }
  const previous = new Map(before.supplements.map((item) => [item.id, item]));
  for (const supplement of after.supplements) {
    const prior = previous.get(supplement.id);
    const title = supplement.title.trim() || "Untitled supplement";
    if (!prior) {
      lines.push(`Supplement “${title}” added, ${dollars(supplement.requested)} requested.`);
      continue;
    }
    if (prior.status !== supplement.status) {
      const approved =
        supplement.status === "approved" || supplement.status === "partial"
          ? ` ${dollars(supplement.approved)} approved.`
          : "";
      lines.push(`Supplement “${title}” is ${SUPPLEMENT_STATUS_LABELS[supplement.status].toLowerCase()}.${approved}`);
    }
  }
  const previousChecks = new Set(before.checks.map((item) => item.id));
  for (const check of after.checks) {
    if (previousChecks.has(check.id)) continue;
    const reference = check.reference.trim();
    lines.push(
      `${CHECK_KIND_LABELS[check.kind]} check ${dollars(check.amount)} recorded${reference ? ` (${reference})` : ""}.`,
    );
  }
  const beforeLines = before.lineItems?.length ?? 0;
  const afterLines = after.lineItems?.length ?? 0;
  if (afterLines > beforeLines) {
    lines.push(`Imported or added ${afterLines - beforeLines} scope line${afterLines - beforeLines === 1 ? "" : "s"}.`);
  }
  return lines.length ? lines.join(" ") : null;
}
