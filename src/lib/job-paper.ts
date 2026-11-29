import { amountForEstimate, estimateTotals, featuredEstimateForJob, isSignedEstimate, linesForEstimate, roundMoney } from "@/lib/estimate-totals";
import { billingEstimate } from "@/lib/market";
import { invoiceTotal } from "@/lib/money";
import { paymentsForJob } from "@/lib/job-financials";
import { isPostedPayment } from "@/lib/payment-posting";
import { materialOrderLinesFor, materialOrderTotal } from "@/lib/material-orders";
import type {
  CompanyAuditEvent,
  Estimate,
  EstimateLine,
  EstimateSignatureEvent,
  Invoice,
  InvoiceLine,
  Job,
  JobMarket,
  MaterialOrder,
  MaterialOrderLine,
  Payment,
} from "@/lib/types";

/** Where the contract figure on the Paper tab comes from. */
export type ContractSource = "signed_estimate" | "job" | "none";

export type JobMoney = {
  contract: number;
  contractSource: ContractSource;
  /** The signed proposal that set the contract, when there is one. */
  contractEstimate: Estimate | null;
  /** Sent, partial, paid and overdue invoices. Drafts and voids are not billing yet. */
  invoiced: number;
  /** Draft invoices waiting to go out. Counted against "left to bill" so a drafted deposit is not billed twice. */
  drafted: number;
  collected: number;
  /** Invoiced but not yet paid. */
  outstanding: number;
  /** Contract minus everything invoiced or drafted. */
  leftToBill: number;
  /** Invoiced as a share of the contract. Runs past 1 when a job is billed over its contract. */
  invoicedShare: number;
  /** Sent, confirmed and delivered material orders. */
  materialsOrdered: number;
  materialOrderCount: number;
  materialDraftCount: number;
};

function liveInvoicesForJob(jobId: string, invoices: Invoice[]) {
  return invoices.filter((invoice) => invoice.jobId === jobId && !invoice.archivedAt && invoice.status !== "void");
}

export function jobMoney(input: {
  job: Pick<Job, "id" | "opportunityId" | "contractValue">;
  market: JobMarket;
  estimates: Estimate[];
  estimateLines: EstimateLine[];
  invoices: Invoice[];
  invoiceLines: InvoiceLine[];
  payments: Payment[];
  materialOrders: MaterialOrder[];
  materialOrderLines: MaterialOrderLine[];
}): JobMoney {
  const jobEstimates = input.estimates.filter(
    (estimate) =>
      !estimate.archivedAt &&
      (estimate.jobId === input.job.id ||
        Boolean(input.job.opportunityId && estimate.opportunityId === input.job.opportunityId)),
  );
  const featured = featuredEstimateForJob(jobEstimates);
  const contractEstimate = featured && isSignedEstimate(featured) ? featured : null;
  const signedAmount = contractEstimate
    ? amountForEstimate(contractEstimate, input.estimateLines, input.market)
    : 0;
  const savedContract = Number(input.job.contractValue) || 0;
  const contract = signedAmount > 0 ? signedAmount : savedContract > 0 ? savedContract : 0;
  const contractSource: ContractSource =
    signedAmount > 0 ? "signed_estimate" : savedContract > 0 ? "job" : "none";

  const live = liveInvoicesForJob(input.job.id, input.invoices);
  const invoiced = roundMoney(
    live
      .filter((invoice) => invoice.status !== "draft")
      .reduce((sum, invoice) => sum + invoiceTotal(invoice.id, input.invoiceLines), 0),
  );
  const drafted = roundMoney(
    live
      .filter((invoice) => invoice.status === "draft")
      .reduce((sum, invoice) => sum + invoiceTotal(invoice.id, input.invoiceLines), 0),
  );
  const collected = roundMoney(
    paymentsForJob(input.job.id, input.payments, input.invoices)
      .filter(isPostedPayment)
      .reduce((sum, payment) => sum + payment.amount, 0),
  );
  const outstanding = Math.max(0, roundMoney(invoiced - collected));
  const leftToBill = Math.max(0, roundMoney(contract - invoiced - drafted));
  const invoicedShare = contract > 0 ? invoiced / contract : 0;

  const orders = input.materialOrders.filter((order) => order.jobId === input.job.id && !order.archivedAt);
  const placed = orders.filter((order) => order.status !== "draft");
  const materialsOrdered = roundMoney(
    placed.reduce(
      (sum, order) => sum + materialOrderTotal(materialOrderLinesFor(order.id, input.materialOrderLines)),
      0,
    ),
  );

  return {
    contract,
    contractSource,
    contractEstimate,
    invoiced,
    drafted,
    collected,
    outstanding,
    leftToBill,
    invoicedShare,
    materialsOrdered,
    materialOrderCount: placed.length,
    materialDraftCount: orders.length - placed.length,
  };
}

/** Widths for the collected / invoiced-unpaid / not-yet-billed bar, as shares of the contract (0–1 each). */
export function jobMoneyBar(money: Pick<JobMoney, "contract" | "collected" | "outstanding" | "leftToBill" | "drafted">) {
  const base = Math.max(money.contract, money.collected + money.outstanding + money.leftToBill + money.drafted);
  if (base <= 0) return { collected: 0, outstanding: 0, unbilled: 1 };
  const collected = Math.min(1, money.collected / base);
  const outstanding = Math.min(1 - collected, money.outstanding / base);
  return { collected, outstanding, unbilled: Math.max(0, 1 - collected - outstanding) };
}

export function estimateDeposit(estimate: Estimate, lines: EstimateLine[], market: JobMarket) {
  const totals = estimateTotals(billingEstimate(estimate, market), linesForEstimate(lines, estimate.id));
  return { total: totals.total, deposit: totals.deposit };
}

export function depositLabel(estimate: Pick<Estimate, "depositKind" | "depositValue">) {
  const value = Number(estimate.depositValue) || 0;
  if (value <= 0) return "";
  return estimate.depositKind === "percent" ? `${value}%` : `$${value.toLocaleString("en-US")}`;
}

/** Dollars for a progress bill at `percentComplete`, net of what has already been billed or drafted. */
export function progressBillAmount(contract: number, percentComplete: number, alreadyBilled: number) {
  const pct = Math.min(100, Math.max(0, Number(percentComplete) || 0));
  const earned = roundMoney(contract * (pct / 100));
  return Math.max(0, roundMoney(earned - alreadyBilled));
}

export type PaperNextStepKind =
  | "create_estimate"
  | "send_estimate"
  | "collect_signature"
  | "bill_deposit"
  | "bill_first"
  | "collect_invoice"
  | "bill_remaining"
  | "complete";

export type PaperNextStep = {
  kind: PaperNextStepKind;
  title: string;
  detail: string;
  estimateId?: string;
  invoiceId?: string;
  /** Suggest the materials button beside the main action. */
  suggestMaterials: boolean;
};

export function paperNextStep(input: {
  job: Pick<Job, "startDate">;
  estimates: Estimate[];
  invoices: Array<Invoice & { balance: number }>;
  money: JobMoney;
  depositAmount: number;
  formatDate: (iso: string) => string;
  formatMoney: (value: number) => string;
}): PaperNextStep {
  const live = input.estimates.filter((estimate) => !estimate.archivedAt);
  const featured = featuredEstimateForJob(live);
  const suggestMaterials = input.money.materialOrderCount === 0 && input.money.materialDraftCount === 0;
  if (!featured) {
    return {
      kind: "create_estimate",
      title: "Next up: write the estimate",
      detail: "Nothing on this job has a price yet. Start from a measurement report or by hand.",
      suggestMaterials: false,
    };
  }
  if (!isSignedEstimate(featured)) {
    if (featured.status === "draft") {
      return {
        kind: "send_estimate",
        title: `Next up: send ${featured.number} for signature`,
        detail: `${featured.number} is still a draft. Finish the scope and send it to the homeowner.`,
        estimateId: featured.id,
        suggestMaterials: false,
      };
    }
    if (featured.status === "declined") {
      return {
        kind: "send_estimate",
        title: `Next up: revise ${featured.number}`,
        detail: `${featured.number} was declined. Duplicate it, adjust the scope or price, and send it again.`,
        estimateId: featured.id,
        suggestMaterials: false,
      };
    }
    return {
      kind: "collect_signature",
      title: `Next up: collect the signature on ${featured.number}`,
      detail: `${featured.number} went out${featured.sentAt ? ` ${input.formatDate(featured.sentAt)}` : ""}${
        featured.status === "viewed" ? " and has been opened" : ""
      }, but nobody has signed yet.`,
      estimateId: featured.id,
      suggestMaterials: false,
    };
  }

  const started = input.job.startDate ? `the job started ${input.formatDate(input.job.startDate)}` : "";
  const billed = input.money.invoiced + input.money.drafted;
  if (billed <= 0) {
    const signedClause = `${featured.number} is signed${started ? ` and ${started}` : ""}`;
    if (input.depositAmount > 0) {
      return {
        kind: "bill_deposit",
        title: "Next up: bill the deposit",
        detail: `${signedClause}, but nothing has been invoiced yet.`,
        estimateId: featured.id,
        suggestMaterials,
      };
    }
    return {
      kind: "bill_first",
      title: "Next up: send the first invoice",
      detail: `${signedClause}, but nothing has been invoiced yet.`,
      estimateId: featured.id,
      suggestMaterials,
    };
  }

  const owed = input.invoices
    .filter((invoice) => !invoice.archivedAt && invoice.status !== "void" && invoice.status !== "draft" && invoice.balance > 0)
    .sort((left, right) => (left.dueAt || "z").localeCompare(right.dueAt || "z"));
  const oldest = owed[0];
  if (oldest) {
    return {
      kind: "collect_invoice",
      title: `Next up: collect ${input.formatMoney(oldest.balance)} on ${oldest.number}`,
      detail:
        owed.length > 1
          ? `${owed.length} invoices are open for ${input.formatMoney(input.money.outstanding)} in total.`
          : oldest.dueAt
            ? `${oldest.number} is due ${input.formatDate(oldest.dueAt)}.`
            : `${oldest.number} has no due date yet.`,
      invoiceId: oldest.id,
      suggestMaterials,
    };
  }
  if (input.money.leftToBill > 0) {
    return {
      kind: "bill_remaining",
      title: `Next up: bill the remaining ${input.formatMoney(input.money.leftToBill)}`,
      detail: `${input.formatMoney(input.money.invoiced)} of the ${input.formatMoney(input.money.contract)} contract has been invoiced and collected.`,
      estimateId: featured.id,
      suggestMaterials,
    };
  }
  if (input.money.drafted > 0) {
    return {
      kind: "bill_first",
      title: "Next up: send the drafted invoice",
      detail: `${input.formatMoney(input.money.drafted)} is drafted but has not gone to the homeowner yet.`,
      estimateId: featured.id,
      suggestMaterials,
    };
  }
  return {
    kind: "complete",
    title: "Fully billed and collected",
    detail: `${input.formatMoney(input.money.collected)} collected against a ${input.formatMoney(input.money.contract)} contract.`,
    suggestMaterials: false,
  };
}

/** "Jenn & Tom" from two homeowner names that share a last name; otherwise both full names. */
export function joinSignerNames(names: string[]) {
  const clean = names.map((name) => name.trim()).filter(Boolean);
  const unique = clean.filter((name, index) => clean.indexOf(name) === index);
  if (unique.length === 0) return "";
  if (unique.length === 1) return unique[0];
  const lastNames = unique.map((name) => name.split(/\s+/).slice(-1)[0]?.toLowerCase() ?? "");
  const shared = lastNames.every((last) => last && last === lastNames[0]);
  const shown = shared ? unique.map((name) => name.split(/\s+/)[0]) : unique;
  if (shown.length === 2) return `${shown[0]} & ${shown[1]}`;
  return `${shown.slice(0, -1).join(", ")} & ${shown[shown.length - 1]}`;
}

export function estimateSignerNames(
  estimate: Pick<Estimate, "signatureName" | "secondSignatureName" | "acceptedAt" | "secondAcceptedAt">,
) {
  return [estimate.signatureName, estimate.secondSignatureName].map((name) => name?.trim() ?? "").filter(Boolean);
}

export type PaperActivityItem = {
  id: string;
  at: string;
  /** Person who did it. Blank when the record does not say. */
  actor: string;
  /** Sentence after the actor, e.g. "signed". */
  verb: string;
  /** Document number the sentence is about, e.g. "EST-1057". Rendered as a link. */
  document: string;
  documentKind: "estimate" | "invoice" | "payment" | "material_order";
  documentId: string;
  /** Trailing clause, e.g. "to Jenn & Tom". */
  tail: string;
  /** Lead with the document when nobody is named, e.g. "EST-1057 went out to Jenn". */
  documentFirst?: boolean;
};

const PAPER_AUDIT_TYPES = new Set<CompanyAuditEvent["entityType"]>(["estimate", "invoice", "payment"]);

function recordNumber(state: Record<string, unknown>) {
  const number = state.number;
  return typeof number === "string" ? number : "";
}

function auditVerb(event: CompanyAuditEvent, fallback: string) {
  switch (event.action) {
    case "created":
      return event.summary.startsWith("Converted") ? "converted the estimate into" : "created";
    case "deleted":
      return "deleted";
    case "restored":
      return "restored";
    case "status_changed": {
      const to = event.summary.split("→").pop()?.trim();
      return to ? `marked ${fallback}` : "changed the status of";
    }
    case "shared":
      return "shared";
    case "downloaded":
      return "downloaded";
    case "uploaded":
      return "attached a file to";
    case "viewed":
    case "opened":
      return "opened";
    case "updated":
      return "edited";
    default:
      return "";
  }
}

export function paperActivity(input: {
  jobId: string;
  estimates: Estimate[];
  invoices: Invoice[];
  payments: Payment[];
  auditEvents: CompanyAuditEvent[];
  signatureEvents: EstimateSignatureEvent[];
  contactName: (contactId: string | null) => string;
}): PaperActivityItem[] {
  const estimateById = new Map(input.estimates.map((estimate) => [estimate.id, estimate]));
  const invoiceById = new Map(input.invoices.map((invoice) => [invoice.id, invoice]));
  const paymentById = new Map(input.payments.map((payment) => [payment.id, payment]));
  const items: PaperActivityItem[] = [];
  // Moments already told by an audit or signature row, so the record itself does not repeat them.
  const covered = new Set<string>();

  for (const event of input.signatureEvents) {
    const estimate = estimateById.get(event.estimateId);
    if (!estimate) continue;
    covered.add(`${estimate.id}:${event.kind}`);
    const who = event.signerName.trim() || input.contactName(event.contactId) || "";
    if (event.kind === "sent") {
      // The sender is not on the signature record, so the sentence leads with the document.
      items.push({
        id: `sig-${event.id}`,
        at: event.createdAt,
        actor: "",
        verb: "went out",
        document: estimate.number,
        documentKind: "estimate",
        documentId: estimate.id,
        tail: who ? `to ${who}` : event.deliveryTo ? `to ${event.deliveryTo}` : "",
        documentFirst: true,
      });
      continue;
    }
    if (event.kind === "opened") {
      items.push({
        id: `sig-${event.id}`,
        at: event.createdAt,
        actor: who || "Homeowner",
        verb: "opened",
        document: estimate.number,
        documentKind: "estimate",
        documentId: estimate.id,
        tail: "",
      });
      continue;
    }
    if (event.kind === "signed") {
      items.push({
        id: `sig-${event.id}`,
        at: event.createdAt,
        actor: who || "Homeowner",
        verb: "signed",
        document: estimate.number,
        documentKind: "estimate",
        documentId: estimate.id,
        tail: event.signerRole === "contractor" ? "for the company" : "",
      });
      continue;
    }
    items.push({
      id: `sig-${event.id}`,
      at: event.createdAt,
      actor: who || "Homeowner",
      verb: "declined",
      document: estimate.number,
      documentKind: "estimate",
      documentId: estimate.id,
      tail: "",
    });
  }

  for (const event of input.auditEvents) {
    if (!PAPER_AUDIT_TYPES.has(event.entityType)) continue;
    if (event.action === "viewed" || event.action === "opened") continue;
    const inJob =
      event.relatedJobId === input.jobId ||
      (event.entityType === "estimate" && estimateById.has(event.entityId)) ||
      (event.entityType === "invoice" && invoiceById.has(event.entityId)) ||
      (event.entityType === "payment" && paymentById.has(event.entityId));
    if (!inJob) continue;
    // Signature events already cover a homeowner signing; skip the mirrored status flip.
    if (event.entityType === "estimate" && event.action === "status_changed" && /accepted$/.test(event.summary)) {
      continue;
    }
    const number =
      recordNumber(event.afterState) ||
      recordNumber(event.beforeState) ||
      (event.entityType === "estimate"
        ? estimateById.get(event.entityId)?.number
        : event.entityType === "invoice"
          ? invoiceById.get(event.entityId)?.number
          : "") ||
      "";
    const kind = event.entityType as PaperActivityItem["documentKind"];
    if (event.action === "created") covered.add(`${event.entityId}:created`);
    if (kind === "payment") {
      const payment = paymentById.get(event.entityId);
      const amount = payment ? Number(payment.amount) : Number((event.afterState as { amount?: unknown }).amount);
      if (event.action !== "created") continue;
      const invoice = payment?.invoiceId ? invoiceById.get(payment.invoiceId) : undefined;
      items.push({
        id: `audit-${event.id}`,
        at: event.createdAt,
        actor: event.actor,
        verb: `recorded ${Number.isFinite(amount) ? `a $${Math.round(amount).toLocaleString("en-US")} payment` : "a payment"}${invoice ? " on" : ""}`,
        document: invoice?.number ?? "",
        documentKind: invoice ? "invoice" : "payment",
        documentId: invoice?.id ?? event.entityId,
        tail: "",
      });
      continue;
    }
    const statusTo = event.action === "status_changed" ? event.summary.split("→").pop()?.trim() ?? "" : "";
    const verb = auditVerb(event, statusTo);
    if (!verb) continue;
    items.push({
      id: `audit-${event.id}`,
      at: event.createdAt,
      actor: event.actor,
      verb,
      document: number,
      documentKind: kind,
      documentId: event.entityId,
      tail: "",
    });
  }

  // The records themselves carry the big moments, so a job with no audit rows still has a story.
  for (const estimate of input.estimates) {
    if (estimate.sentAt && !covered.has(`${estimate.id}:sent`)) {
      const to = input.contactName(estimate.contactId);
      items.push({
        id: `est-sent-${estimate.id}`,
        at: estimate.sentAt,
        actor: "",
        verb: "went out",
        document: estimate.number,
        documentKind: "estimate",
        documentId: estimate.id,
        tail: to ? `to ${to}` : "",
        documentFirst: true,
      });
    }
    if (!covered.has(`${estimate.id}:signed`)) {
      const signings: Array<{ at: string | null; name: string; contactId: string | null; key: string }> = [
        { at: estimate.acceptedAt, name: estimate.signatureName, contactId: estimate.contactId, key: "primary" },
        {
          at: estimate.secondAcceptedAt,
          name: estimate.secondSignatureName,
          contactId: estimate.secondContactId,
          key: "second",
        },
      ];
      for (const signing of signings) {
        if (!signing.at) continue;
        items.push({
          id: `est-signed-${estimate.id}-${signing.key}`,
          at: signing.at,
          actor: signing.name.trim() || input.contactName(signing.contactId) || "Homeowner",
          verb: "signed",
          document: estimate.number,
          documentKind: "estimate",
          documentId: estimate.id,
          tail: "",
        });
      }
    }
  }

  for (const invoice of input.invoices) {
    if (invoice.jobId !== input.jobId || covered.has(`${invoice.id}:created`)) continue;
    if (!invoice.issuedAt) continue;
    items.push({
      id: `inv-created-${invoice.id}`,
      at: invoice.issuedAt,
      actor: "",
      verb: invoice.status === "draft" ? "drafted" : "issued",
      document: invoice.number,
      documentKind: "invoice",
      documentId: invoice.id,
      tail: invoice.estimateId && estimateById.get(invoice.estimateId) ? `against ${estimateById.get(invoice.estimateId)?.number}` : "",
      documentFirst: true,
    });
  }
  for (const payment of input.payments) {
    const invoice = payment.invoiceId ? invoiceById.get(payment.invoiceId) : undefined;
    const onJob = payment.jobId === input.jobId || Boolean(invoice && invoice.jobId === input.jobId);
    if (!onJob || covered.has(`${payment.id}:created`) || !payment.paidAt) continue;
    if (payment.postingStatus === "rejected") continue;
    items.push({
      id: `pay-${payment.id}`,
      at: payment.paidAt,
      actor: payment.createdBy.trim(),
      verb: `${payment.createdBy.trim() ? "recorded" : "Recorded"} a $${Math.round(payment.amount).toLocaleString("en-US")} payment${invoice ? " on" : ""}`,
      document: invoice?.number ?? "",
      documentKind: invoice ? "invoice" : "payment",
      documentId: invoice?.id ?? payment.id,
      tail: payment.postingStatus === "pending" ? "(pending)" : "",
    });
  }

  return items
    .filter((item, index, all) => all.findIndex((other) => other.id === item.id) === index)
    .sort((left, right) => right.at.localeCompare(left.at));
}
