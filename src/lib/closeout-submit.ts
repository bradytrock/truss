import { amountForEstimate, isSignedEstimate, linesForEstimate } from "@/lib/estimate-totals";
import { isGbbEstimate, listEstimateOptions, optionLabel, parseEstimatePackage } from "@/lib/estimate-packages";
import { formatMoney } from "@/lib/format";
import { claimTotals, type JobInsurance } from "@/lib/insurance";
import { parseMoneyDraft, ventSubmitBlock, type VentCloseoutInput } from "@/lib/commission-closeout";
import { namesMatch } from "@/lib/seats";
import { JOB_STATUS_LABELS, type Estimate, type EstimateLine, type JobMarket, type JobStatus } from "@/lib/types";

export const CLOSEOUT_JOB_TYPES = ["straight_bid", "insurance"] as const;
export type CloseoutJobType = (typeof CLOSEOUT_JOB_TYPES)[number];

export const CLOSEOUT_ADJUSTMENT_KINDS = ["addition", "deduction"] as const;
export type CloseoutAdjustmentKind = (typeof CLOSEOUT_ADJUSTMENT_KINDS)[number];

export type CloseoutVentMode = "reason" | "photos";

export type CloseoutAdjustment = {
  id: string;
  kind: CloseoutAdjustmentKind;
  description: string;
  /** What the project manager typed. The sign comes from `kind`. */
  amount: string;
};

export type CloseoutSubmitDraft = {
  jobType: CloseoutJobType;
  secondContactId: string;
  adjustments: CloseoutAdjustment[];
  ventMode: CloseoutVentMode;
  ventPhotoIds: string[];
  ventNote: string;
  notes: string;
  acknowledged: boolean;
};

export const CLOSEOUT_ACKNOWLEDGMENT =
  "I understand that any additions or deductions from the ZSOW must be listed above with their price adjustment, and that deductions are recorded as work subcontracted to the homeowner. The closeout will not be processed without the joist invoice attached to this job.";

export type CloseoutContractBasis = {
  zsow: number;
  caption: string;
};

export type PricedCloseoutAdjustment = {
  id: string;
  kind: CloseoutAdjustmentKind;
  description: string;
  amount: number;
};

type ClaimSource = Pick<
  JobInsurance,
  "rcv" | "acv" | "deductible" | "depreciation" | "recoverable" | "supplements" | "checks" | "lineItems" | "carrier"
>;

function roundMoney(value: number) {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 100) / 100;
}

function text(value: unknown) {
  return typeof value === "string" ? value : "";
}

function moneyDraft(raw: string) {
  return parseMoneyDraft(raw.replace(/[$,\s]/g, ""));
}

export function defaultCloseoutJobType(hasClaim: boolean): CloseoutJobType {
  return hasClaim ? "insurance" : "straight_bid";
}

export function blankCloseoutAdjustment(id: string): CloseoutAdjustment {
  return { id, kind: "addition", description: "", amount: "" };
}

export function blankCloseoutDraft(jobType: CloseoutJobType): CloseoutSubmitDraft {
  return {
    jobType,
    secondContactId: "",
    adjustments: [],
    ventMode: "reason",
    ventPhotoIds: [],
    ventNote: "",
    notes: "",
    acknowledged: false,
  };
}

export function closeoutDraftKey(jobId: string) {
  return `truss.closeout-draft.${jobId}`;
}

export function joistInvoiceFilename(jobCode: string) {
  const base = jobCode.trim().replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim() || "Job";
  return `Joist invoice — ${base} adjustments.pdf`;
}

export function closeoutFormStatus(status: JobStatus): { label: string; ready: boolean } {
  if (status === "complete") return { label: "Build complete", ready: true };
  return { label: JOB_STATUS_LABELS[status], ready: false };
}

export function closeoutJobTypeLabel(jobType: CloseoutJobType) {
  return jobType === "insurance" ? "Insurance claim" : "Straight bid";
}

function relatedEstimates<T extends Pick<Estimate, "jobId" | "opportunityId" | "archivedAt">>(
  job: { id: string; opportunityId?: string | null },
  estimates: T[],
) {
  return estimates.filter(
    (estimate) =>
      !estimate.archivedAt &&
      (estimate.jobId === job.id || Boolean(job.opportunityId && estimate.opportunityId === job.opportunityId)),
  );
}

function pickSignedEstimate(job: { id: string; opportunityId?: string | null }, estimates: Estimate[]) {
  const signed = relatedEstimates(job, estimates).filter((estimate) => isSignedEstimate(estimate));
  return (
    [...signed].sort((left, right) =>
      (right.acceptedAt ?? right.createdAt).localeCompare(left.acceptedAt ?? left.createdAt),
    )[0] ?? null
  );
}

function tierCaption(estimate: Estimate, lines: EstimateLine[]) {
  if (!isGbbEstimate(estimate)) return "";
  const key = parseEstimatePackage(estimate.selectedPackage);
  if (!key) return "";
  const options = listEstimateOptions(linesForEstimate(lines, estimate.id));
  const name = options.find((item) => item.key === key)?.name;
  const label = optionLabel(key, name).trim();
  return label ? `${label} tier` : "";
}

function signedContractBasis(
  job: { id: string; opportunityId?: string | null; contractValue?: number | null; market?: JobMarket | "" | null },
  estimates: Estimate[],
  lines: EstimateLine[],
): CloseoutContractBasis {
  const estimate = pickSignedEstimate(job, estimates);
  if (estimate) {
    const amount = roundMoney(amountForEstimate(estimate, lines, job.market));
    if (amount > 0) {
      const number = estimate.number.trim() || "estimate";
      const tier = tierCaption(estimate, lines);
      return {
        zsow: amount,
        caption: tier ? `From signed estimate ${number} · ${tier}` : `From signed estimate ${number}`,
      };
    }
  }
  const contract = roundMoney(Math.max(0, Number(job.contractValue) || 0));
  if (contract > 0) return { zsow: contract, caption: "From the job contract" };
  return { zsow: 0, caption: "No signed estimate on this job" };
}

/** Contract amount shown on the closeout form, from the signed estimate or the claim. */
export function closeoutContractBasis(input: {
  jobType: CloseoutJobType;
  job: { id: string; opportunityId?: string | null; contractValue?: number | null; market?: JobMarket | "" | null };
  estimates: Estimate[];
  lines: EstimateLine[];
  claim: ClaimSource | null;
}): CloseoutContractBasis {
  if (input.jobType === "insurance") {
    if (!input.claim) return { zsow: 0, caption: "No insurance claim on this job" };
    const carrier = input.claim.carrier.trim();
    return {
      zsow: roundMoney(Math.max(0, claimTotals(input.claim).netClaim)),
      caption: carrier ? `From the ${carrier} claim` : "From the insurance claim",
    };
  }
  return signedContractBasis(input.job, input.estimates, input.lines);
}

/** A line still being typed is skipped. A half-filled line is an error, not a zero. */
export function adjustmentBlock(adjustments: CloseoutAdjustment[]) {
  for (const line of adjustments) {
    const description = line.description.trim();
    const raw = line.amount.trim();
    if (!description && !raw) continue;
    if (!description) return "Describe each addition or deduction.";
    if (!raw || moneyDraft(raw) == null) return "Enter a dollar amount on each adjustment.";
  }
  return null;
}

export function pricedAdjustments(adjustments: CloseoutAdjustment[]): PricedCloseoutAdjustment[] {
  const priced: PricedCloseoutAdjustment[] = [];
  for (const line of adjustments) {
    const description = line.description.trim();
    const raw = line.amount.trim();
    if (!description || !raw) continue;
    const amount = moneyDraft(raw);
    if (amount == null) continue;
    priced.push({ id: line.id, kind: line.kind, description, amount });
  }
  return priced;
}

export function closeoutFinalAmount(zsow: number, adjustments: CloseoutAdjustment[]) {
  const delta = pricedAdjustments(adjustments).reduce((sum, line) => {
    return sum + (line.kind === "deduction" ? -line.amount : line.amount);
  }, 0);
  return roundMoney(zsow + delta);
}

export function closeoutVentInput(draft: Pick<CloseoutSubmitDraft, "ventPhotoIds" | "ventNote">): VentCloseoutInput {
  return { photoIds: draft.ventPhotoIds, note: draft.ventNote };
}

export type CloseoutChecklist = {
  contactsReady: true;
  amountsReady: boolean;
  ventsReady: boolean;
  acknowledgmentReady: boolean;
  amountsDetail: string;
  ventsDetail: string;
  acknowledgmentDetail: string;
  remaining: number;
  ready: boolean;
};

export function closeoutChecklist(draft: CloseoutSubmitDraft): CloseoutChecklist {
  const amountsIssue = adjustmentBlock(draft.adjustments);
  const amountsReady = !amountsIssue;
  const ventsReady = ventSubmitBlock(closeoutVentInput(draft)) == null;
  const acknowledgmentReady = draft.acknowledged;
  const remaining = [amountsReady, ventsReady, acknowledgmentReady].filter((item) => !item).length;
  const photoCount = draft.ventPhotoIds.filter((id) => id.trim()).length;
  return {
    contactsReady: true,
    amountsReady,
    ventsReady,
    acknowledgmentReady,
    amountsDetail: amountsIssue ?? "Joist invoice built automatically",
    ventsDetail: ventsReady
      ? photoCount > 0
        ? photoCount === 1
          ? "1 photo selected"
          : `${photoCount} photos selected`
        : "Reason added"
      : "Add photos or a reason",
    acknowledgmentDetail: acknowledgmentReady ? "Acknowledged" : "Check the box in section 4",
    remaining,
    ready: remaining === 0,
  };
}

export function closeoutRemainingLabel(remaining: number) {
  if (remaining <= 0) return "Ready to send.";
  if (remaining === 1) return "1 item left before you can send.";
  return `${remaining} items left before you can send.`;
}

export function closeoutSecondContacts<T extends { id: string; name: string; clientId: string | null }>(
  job: { clientId: string | null; primaryContactId: string | null; relatedContactIds?: string[] },
  contacts: T[],
) {
  const related = new Set(job.relatedContactIds ?? []);
  return contacts
    .filter((contact) => {
      if (!contact.id || contact.id === job.primaryContactId) return false;
      if (related.has(contact.id)) return true;
      return Boolean(job.clientId && contact.clientId === job.clientId);
    })
    .sort((left, right) => left.name.localeCompare(right.name, undefined, { sensitivity: "base" }));
}

export function closeoutManager(name: string, staff: Array<{ name: string; email?: string }>) {
  const manager = name.trim();
  const match = staff.find((member) => namesMatch(member.name, manager));
  return { name: manager, email: match?.email?.trim() ?? "" };
}

export function closeoutAccountingNotes(input: {
  notes: string;
  jobType: CloseoutJobType;
  zsow: number;
  finalAmount: number;
  adjustments: PricedCloseoutAdjustment[];
  secondContact: string;
  invoiceName: string;
}) {
  const lines = [
    closeoutJobTypeLabel(input.jobType),
    `ZSOW ${formatMoney(input.zsow)}`,
    ...input.adjustments.map((line) => {
      const sign = line.kind === "deduction" ? "−" : "+";
      const label = line.kind === "deduction" ? "Deduction" : "Addition";
      return `${label} — ${line.description} ${sign}${formatMoney(line.amount)}`;
    }),
    `Final amount to collect ${formatMoney(input.finalAmount)}`,
    `Joist invoice: ${input.invoiceName}`,
  ];
  const second = input.secondContact.trim();
  if (second) lines.push(`Second contact: ${second}`);
  const note = input.notes.trim();
  if (note) lines.push("", note);
  return lines.join("\n");
}

function parseAdjustment(value: unknown): CloseoutAdjustment | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Record<string, unknown>;
  const id = text(row.id).trim();
  const kind = row.kind === "deduction" ? "deduction" : row.kind === "addition" ? "addition" : null;
  if (!id || !kind) return null;
  return {
    id,
    kind,
    description: text(row.description),
    amount: text(row.amount),
  };
}

export function parseCloseoutDraft(value: unknown): CloseoutSubmitDraft | null {
  if (!value || typeof value !== "object") return null;
  const wrapped = value as Record<string, unknown>;
  const body =
    wrapped.draft && typeof wrapped.draft === "object" ? (wrapped.draft as Record<string, unknown>) : wrapped;
  const jobType = body.jobType === "insurance" ? "insurance" : body.jobType === "straight_bid" ? "straight_bid" : null;
  if (!jobType) return null;
  const adjustments = Array.isArray(body.adjustments)
    ? body.adjustments.flatMap((item) => {
        const parsed = parseAdjustment(item);
        return parsed ? [parsed] : [];
      })
    : [];
  const ventPhotoIds = Array.isArray(body.ventPhotoIds)
    ? body.ventPhotoIds.map((item) => text(item).trim()).filter(Boolean)
    : [];
  return {
    jobType,
    secondContactId: text(body.secondContactId).trim(),
    adjustments,
    ventMode: body.ventMode === "photos" || ventPhotoIds.length > 0 ? "photos" : "reason",
    ventPhotoIds,
    ventNote: text(body.ventNote),
    notes: text(body.notes),
    acknowledged: body.acknowledged === true,
  };
}

export function readCloseoutDraft(jobId: string): CloseoutSubmitDraft | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(closeoutDraftKey(jobId));
    if (!raw) return null;
    return parseCloseoutDraft(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function writeCloseoutDraft(jobId: string, draft: CloseoutSubmitDraft) {
  if (typeof window === "undefined") return false;
  try {
    window.localStorage.setItem(closeoutDraftKey(jobId), JSON.stringify({ version: 1, draft }));
    return true;
  } catch {
    return false;
  }
}

export function clearCloseoutDraft(jobId: string) {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(closeoutDraftKey(jobId));
}

export function draftFromPreviousCloseout(
  jobType: CloseoutJobType,
  previous: { notes?: string; ventPhotoIds?: string[]; ventNote?: string } | null | undefined,
): CloseoutSubmitDraft {
  const ventPhotoIds = (previous?.ventPhotoIds ?? []).map((id) => id.trim()).filter(Boolean);
  return {
    ...blankCloseoutDraft(jobType),
    ventMode: ventPhotoIds.length > 0 ? "photos" : "reason",
    ventPhotoIds,
    ventNote: previous?.ventNote ?? "",
  };
}
