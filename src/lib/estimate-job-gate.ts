import { existingRecordCodes, nextJobCode } from "@/lib/job-code";
import { jobAddress } from "@/lib/job-record";
import { isPickableLeadSource } from "@/lib/lead-sources";
import { DEFAULT_LEAD_STATE, formatJobSite, resolveLeadReferrer } from "@/lib/leads";
import { boardCardDetails, isShelvedWorkColumn, WORK_COLUMN_LABELS, workColumnFor } from "@/lib/work-board";
import type { DeliveryMethod, JobStatus, Opportunity } from "@/lib/types";

/** Recent jobs shown before someone searches. */
export const RECENT_ESTIMATE_JOBS = 6;

export const ESTIMATE_JOB_TYPES = ["retail", "insurance", "repair"] as const;

export type EstimateJobType = (typeof ESTIMATE_JOB_TYPES)[number];

export const ESTIMATE_JOB_TYPE_LABELS: Record<EstimateJobType, string> = {
  retail: "Retail",
  insurance: "Insurance",
  repair: "Repair",
};

export type EstimateSeedInput = {
  homeownerName: string;
  phone: string;
  email: string;
  street: string;
  city: string;
  state: string;
  postalCode: string;
  jobType: EstimateJobType;
  leadSource: string;
  assigneeId: string;
  doorKnock: boolean;
  orderEagleview: boolean;
  referralContactId: string | null;
  referralContactName: string;
  referralText: string;
};

export function emptyEstimateSeed(assigneeId = ""): EstimateSeedInput {
  return {
    homeownerName: "",
    phone: "",
    email: "",
    street: "",
    city: "",
    state: DEFAULT_LEAD_STATE,
    postalCode: "",
    jobType: "retail",
    leadSource: "",
    assigneeId,
    doorKnock: false,
    orderEagleview: false,
    referralContactId: null,
    referralContactName: "",
    referralText: "",
  };
}

/** An estimate from this flow has to land on a job. A blank id is not a job. */
export function estimateNeedsJob(jobId: string | null | undefined) {
  return !jobId?.trim();
}

export function splitHomeownerName(value: string) {
  const parts = value.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return { first: "", last: "" };
  if (parts.length === 1) return { first: parts[0] ?? "", last: "" };
  return { first: parts.slice(0, -1).join(" "), last: parts[parts.length - 1] ?? "" };
}

export function deliveryForEstimateJobType(jobType: EstimateJobType): DeliveryMethod {
  return jobType === "insurance" ? "insurance_claim" : "fixed_price";
}

export function estimateSeedNotes(input: Pick<EstimateSeedInput, "jobType" | "doorKnock">) {
  const notes = [`Job type: ${ESTIMATE_JOB_TYPE_LABELS[input.jobType]}.`];
  if (input.doorKnock) notes.push("Door knock.");
  return notes.join(" ");
}

export function validateEstimateSeed(input: EstimateSeedInput): string | null {
  if (!input.homeownerName.trim()) return "Enter the homeowner's name.";
  if (!input.street.trim()) return "Enter the property address.";
  if (!input.phone.trim() && !input.email.trim()) {
    return "Add a mobile phone or email so someone can reach this homeowner.";
  }
  if (input.email.trim() && !input.email.includes("@")) return "Enter a valid email.";
  if (!isPickableLeadSource(input.leadSource)) return "Pick a lead source.";
  const referral = resolveLeadReferrer({
    source: input.leadSource,
    contactId: input.referralContactId,
    contactName: input.referralContactName,
    text: input.referralText,
  });
  if ("error" in referral) return referral.error;
  if (!input.assigneeId.trim()) return "Choose who this seed is assigned to.";
  if (
    input.orderEagleview &&
    (!input.city.trim() || !input.state.trim() || !input.postalCode.trim())
  ) {
    return "EagleView needs a street, city, state, and ZIP.";
  }
  return null;
}

export function previewEstimateJobCode(input: {
  assigneeName: string;
  existingCodes: Iterable<string>;
  when?: Date;
}) {
  return nextJobCode(input.assigneeName.trim() || "XX", input.when ?? new Date(), input.existingCodes);
}

export function previewEstimateJobCodeFromRecords(
  assigneeName: string,
  records: Array<{ code?: string }>,
  when?: Date,
) {
  return previewEstimateJobCode({
    assigneeName,
    existingCodes: existingRecordCodes(records),
    when,
  });
}

export type EstimateJobBadge = {
  label: string;
  tone: "ready" | "ordered" | "sent" | "failed" | "muted";
};

export type EstimateJobRecord = {
  id: string;
  code?: string;
  name: string;
  street?: string;
  city?: string;
  state?: string;
  postalCode?: string;
  location?: string;
  status?: string;
  opportunityId?: string | null;
  startDate?: string;
  deletedAt?: string | null;
  clientId?: string | null;
  primaryContactId?: string | null;
};

export type EstimateJobChoice = {
  id: string;
  code: string;
  title: string;
  address: string;
  statusLabel: string;
  badges: EstimateJobBadge[];
  searchText: string;
  sortKey: string;
  opportunityId: string | null;
  contactId: string | null;
  clientId: string | null;
};

const JOB_STATUSES = new Set<JobStatus>(["precon", "in_progress", "punch", "complete", "on_hold"]);

function asJobStatus(value: string | undefined): JobStatus {
  return value && JOB_STATUSES.has(value as JobStatus) ? (value as JobStatus) : "precon";
}

function eagleviewBadge(
  orders: Array<{ jobId?: string | null; status?: string }>,
  jobId: string,
): EstimateJobBadge {
  const mine = orders.filter((order) => order.jobId === jobId);
  if (mine.some((order) => order.status === "ready")) return { label: "EagleView ready", tone: "ready" };
  if (mine.some((order) => order.status === "queued" || order.status === "in_progress")) {
    return { label: "EagleView ordered", tone: "ordered" };
  }
  if (mine.some((order) => order.status === "failed")) return { label: "EagleView failed", tone: "failed" };
  return { label: "No report", tone: "muted" };
}

function sentBadge(estimates: Array<{ jobId?: string | null; status?: string }>, jobId: string) {
  const sent = estimates.some(
    (estimate) =>
      estimate.jobId === jobId &&
      (estimate.status === "sent" || estimate.status === "viewed" || estimate.status === "accepted"),
  );
  return sent ? ({ label: "Estimate sent", tone: "sent" } as const) : null;
}

export function estimateJobChoices(input: {
  jobs: EstimateJobRecord[];
  opportunities: Array<Pick<Opportunity, "id" | "stage" | "createdAt"> | { id: string; stage?: string; createdAt?: string }>;
  estimates: Array<{ jobId?: string | null; status?: string }>;
  eagleviewOrders: Array<{ jobId?: string | null; status?: string }>;
  customerName: (job: EstimateJobRecord) => string;
}): EstimateJobChoice[] {
  const choices: EstimateJobChoice[] = [];
  for (const job of input.jobs) {
    if (!job.id || job.deletedAt) continue;
    const opportunity = job.opportunityId
      ? input.opportunities.find((item) => item.id === job.opportunityId)
      : undefined;
    const column = workColumnFor(
      {
        status: asJobStatus(job.status),
        opportunityId: job.opportunityId ?? null,
        deletedAt: job.deletedAt ?? null,
      },
      opportunity ? { stage: opportunity.stage as Opportunity["stage"] } : null,
    );
    if (isShelvedWorkColumn(column)) continue;
    const address = jobAddress({
      street: job.street ?? "",
      city: job.city ?? "",
      state: job.state ?? "",
      postalCode: job.postalCode ?? "",
      location: job.location ?? "",
    });
    const customer = input.customerName(job).trim();
    const cleaned = boardCardDetails({
      title: job.name,
      customerName: customer === "Homeowner" ? "" : customer,
      location: job.location || address,
      street: job.street,
      city: job.city,
      state: job.state,
      postalCode: job.postalCode,
    }).title;
    const title = customer && customer !== "Homeowner" ? customer : cleaned || job.code || "Job";
    const statusLabel = WORK_COLUMN_LABELS[column];
    const badges = [sentBadge(input.estimates, job.id), eagleviewBadge(input.eagleviewOrders, job.id)].filter(
      (badge): badge is EstimateJobBadge => Boolean(badge),
    );
    const code = job.code?.trim() || "";
    choices.push({
      id: job.id,
      code,
      title,
      address,
      statusLabel,
      badges,
      searchText: [title, customer, code, address, job.name, statusLabel].join(" ").toLowerCase(),
      sortKey: (opportunity && "createdAt" in opportunity ? opportunity.createdAt : "") || job.startDate || "",
      opportunityId: job.opportunityId ?? null,
      contactId: job.primaryContactId ?? null,
      clientId: job.clientId ?? null,
    });
  }
  return choices.sort(
    (a, b) => b.sortKey.localeCompare(a.sortKey) || a.title.localeCompare(b.title),
  );
}

export function visibleEstimateJobs(choices: EstimateJobChoice[], query: string) {
  const needle = query.trim().toLowerCase();
  if (!needle) return choices.slice(0, RECENT_ESTIMATE_JOBS);
  return choices.filter((choice) => choice.searchText.includes(needle)).slice(0, 30);
}

export function resolveEstimateJobId(input: {
  jobId?: string | null;
  opportunityId?: string | null;
  jobs: Array<Pick<EstimateJobRecord, "id" | "opportunityId" | "deletedAt">>;
}) {
  const jobId = input.jobId?.trim() ?? "";
  if (jobId && input.jobs.some((job) => job.id === jobId && !job.deletedAt)) return jobId;
  const opportunityId = input.opportunityId?.trim() ?? "";
  if (!opportunityId) return null;
  return (
    input.jobs.find((job) => job.opportunityId === opportunityId && !job.deletedAt)?.id ?? null
  );
}

export function seedSite(input: Pick<EstimateSeedInput, "street" | "city" | "state" | "postalCode">) {
  return formatJobSite(input);
}
