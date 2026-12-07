"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, type ReactNode } from "react";
import { ArrowRight, Plus } from "lucide-react";
import { toast } from "sonner";
import { PaperArchiveButton } from "@/components/paper-archive-button";
import { EstimateStatusBadge, InvoiceStatusBadge } from "@/components/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useCrm } from "@/lib/crm-store";
import { documentProjectManager, letterheadCompanyForRecord } from "@/lib/document-owner";
import { downloadEstimatePdf } from "@/lib/document-pdf";
import { withSignedContractName } from "@/lib/signed-contract";
import { hasEstimateSignature } from "@/lib/estimate-signature";
import { amountForEstimate, isSignedEstimate, linesForEstimate } from "@/lib/estimate-totals";
import { formatCurrencyFull, formatDateShort } from "@/lib/format";
import {
  depositLabel,
  estimateDeposit,
  estimateSignerNames,
  jobMoney,
  jobMoneyBar,
  joinSignerNames,
  paperActivity,
  paperNextStep,
  progressBillAmount,
  type PaperActivityItem,
  type PaperNextStep,
} from "@/lib/job-paper";
import { billingEstimate, workMarket } from "@/lib/market";
import { materialEstimateOrderSummary } from "@/lib/material-order-from-estimate";
import { materialOrderLinesFor, materialOrderTotal } from "@/lib/material-orders";
import { useStartMaterialOrder } from "@/lib/start-material-order";
import { derivedInvoiceStatus, invoiceBalance, invoiceTotal } from "@/lib/money";
import { customerContactDetails, resolveCustomerParties } from "@/lib/parties";
import { jobDocumentHref } from "@/lib/qb-review";
import {
  JOB_MARKET_LABELS,
  PROJECT_TYPE_LABELS,
  type Estimate,
  type Invoice,
  type Job,
  type MaterialOrder,
  type MaterialOrderStatus,
  type Opportunity,
} from "@/lib/types";
import { cn } from "@/lib/utils";

const MATERIAL_ORDER_STATUS_LABELS: Record<MaterialOrderStatus, string> = {
  draft: "Draft",
  sent: "Sent",
  confirmed: "Confirmed",
  delivered: "Delivered",
  returned: "Returned",
};

const RECENT_ACTIVITY = 5;

function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const first = parts[0]?.[0] ?? "";
  const last = parts.length > 1 ? parts[parts.length - 1]?.[0] ?? "" : "";
  return `${first}${last}`.toUpperCase() || "?";
}

function Panel({
  title,
  count,
  action,
  children,
  className,
}: {
  title: string;
  count?: number;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("flex min-w-0 flex-col rounded-[12px] border bg-card p-4", className)}>
      <div className="mb-3 flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">
          {title}
          {count != null ? <span className="ml-1.5 font-normal text-muted-foreground tabular-nums">{count}</span> : null}
        </h3>
        {action}
      </div>
      {children}
    </section>
  );
}

function StartRow({
  title,
  detail,
  action,
  onClick,
  href,
  disabled,
  badge,
}: {
  title: string;
  detail: string;
  action: string;
  onClick?: () => void;
  href?: string;
  disabled?: boolean;
  badge?: string;
}) {
  const body = (
    <>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium">{title}</span>
        <span className="mt-0.5 block text-xs text-muted-foreground">{detail}</span>
      </span>
      {badge ? (
        <Badge variant="outline" className="shrink-0 text-muted-foreground">
          {badge}
        </Badge>
      ) : (
        <span className="inline-flex shrink-0 items-center gap-1 text-sm font-medium text-primary">
          {action}
          <ArrowRight className="size-3.5" aria-hidden="true" />
        </span>
      )}
    </>
  );
  const rowClass =
    "flex w-full items-center gap-3 rounded-[10px] border bg-background px-3 py-2.5 text-left transition-colors";
  if (disabled) {
    return <div className={cn(rowClass, "cursor-default opacity-80")}>{body}</div>;
  }
  if (href) {
    return (
      <Link href={href} className={cn(rowClass, "hover:bg-muted/60")}>
        {body}
      </Link>
    );
  }
  return (
    <button type="button" onClick={onClick} className={cn(rowClass, "hover:bg-muted/60")}>
      {body}
    </button>
  );
}

function MoneyStat({ label, value, detail }: { label: string; value: string; detail: ReactNode }) {
  return (
    <div className="min-w-0">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 text-2xl leading-none font-semibold tracking-tight tabular-nums">{value}</p>
      <div className="mt-1.5 text-xs text-muted-foreground">{detail}</div>
    </div>
  );
}

export function JobPaperTab({
  job,
  opportunity,
  estimates,
  invoices,
  materialOrders,
  archivedEstimates,
  archivedInvoices,
  archivedMaterialOrders,
  deleted,
  allowEstimates,
  showFinancials,
  estimatePending,
  materialPending,
  onNewEstimate,
  onBlankInvoice,
  onNewMaterialOrder,
  onMaterialTemplate,
}: {
  job: Job;
  opportunity?: Opportunity;
  estimates: Estimate[];
  invoices: Invoice[];
  materialOrders: MaterialOrder[];
  archivedEstimates: Estimate[];
  archivedInvoices: Invoice[];
  archivedMaterialOrders: MaterialOrder[];
  deleted: boolean;
  allowEstimates: boolean;
  showFinancials: boolean;
  estimatePending: boolean;
  materialPending: boolean;
  onNewEstimate: () => void;
  onBlankInvoice: () => void;
  onNewMaterialOrder: () => void;
  onMaterialTemplate: () => void;
}) {
  const crm = useCrm();
  const router = useRouter();
  const { start: startFromEstimate, pending: estimateMaterialPending } = useStartMaterialOrder();
  const market = workMarket(job, opportunity);
  const [progressOpen, setProgressOpen] = useState(false);
  const [creating, setCreating] = useState<string | null>(null);
  const [showAllActivity, setShowAllActivity] = useState(false);

  const money = useMemo(
    () =>
      jobMoney({
        job,
        market,
        estimates: crm.estimates,
        estimateLines: crm.estimateLines,
        invoices: crm.invoices,
        invoiceLines: crm.invoiceLines,
        payments: crm.payments,
        materialOrders: crm.materialOrders ?? [],
        materialOrderLines: crm.materialOrderLines ?? [],
      }),
    [crm.estimateLines, crm.estimates, crm.invoiceLines, crm.invoices, crm.materialOrderLines, crm.materialOrders, crm.payments, job, market],
  );
  const signedEstimate = money.contractEstimate;
  const deposit = signedEstimate ? estimateDeposit(signedEstimate, crm.estimateLines, market) : null;
  const invoicesWithBalance = useMemo(
    () => invoices.map((invoice) => ({ ...invoice, balance: invoiceBalance(invoice.id, crm.invoiceLines, crm.payments) })),
    [crm.invoiceLines, crm.payments, invoices],
  );
  const nextStep = paperNextStep({
    job,
    estimates,
    invoices: invoicesWithBalance,
    money,
    depositAmount: deposit?.deposit ?? 0,
    formatDate: formatDateShort,
    formatMoney: formatCurrencyFull,
  });
  const activity = useMemo(
    () =>
      paperActivity({
        jobId: job.id,
        estimates: [...estimates, ...archivedEstimates],
        invoices: [...invoices, ...archivedInvoices],
        payments: crm.payments,
        auditEvents: crm.companyAuditEvents ?? [],
        signatureEvents: crm.estimateSignatureEvents ?? [],
        contactName: (contactId) => (contactId ? crm.getContact(contactId)?.name ?? "" : ""),
      }),
    [archivedEstimates, archivedInvoices, crm, estimates, invoices, job.id],
  );
  const bar = jobMoneyBar(money);
  const signedOn = signedEstimate?.acceptedAt ?? signedEstimate?.secondAcceptedAt ?? null;
  const archivedCount = archivedEstimates.length + archivedInvoices.length + archivedMaterialOrders.length;

  function openInvoice(invoiceId: string) {
    router.replace(jobDocumentHref(job.id, "invoice", invoiceId), { scroll: false });
  }

  async function createEstimateInvoice(
    kind: "deposit" | "progress" | "final",
    input: { amount: number; title: string; description: string; label: string },
  ) {
    if (!signedEstimate || deleted || creating) return;
    if (input.amount <= 0) {
      toast.error("There is nothing left to bill on this estimate.");
      return;
    }
    setCreating(kind);
    try {
      const due = new Date();
      due.setDate(due.getDate() + (kind === "deposit" ? 7 : 30));
      const invoice = await crm.addInvoice({
        name: `${job.name} — ${input.label}`,
        clientId: job.clientId,
        jobId: job.id,
        dueAt: due.toISOString().slice(0, 10),
        notes: "",
      });
      await crm.updateInvoice(invoice.id, { estimateId: signedEstimate.id });
      await crm.addCustomInvoiceLine(invoice.id, {
        title: input.title,
        description: input.description,
        quantity: 1,
        unit: "LS",
        unitCost: input.amount,
      });
      toast.success(`${invoice.number} drafted for ${formatCurrencyFull(input.amount)}.`);
      openInvoice(invoice.id);
    } catch {
      // The store already reported the failure.
    } finally {
      setCreating(null);
    }
  }

  function createDepositInvoice() {
    if (!signedEstimate || !deposit) return;
    const label = depositLabel(signedEstimate);
    void createEstimateInvoice("deposit", {
      amount: deposit.deposit,
      title: "Deposit",
      description: `${label ? `${label} deposit` : "Deposit"} on ${signedEstimate.number}, due at signing.`,
      label: "Deposit",
    });
  }

  function createFinalInvoice() {
    if (!signedEstimate) return;
    void createEstimateInvoice("final", {
      amount: money.leftToBill,
      title: "Final balance",
      description: `Remaining balance on ${signedEstimate.number} after ${formatCurrencyFull(money.invoiced + money.drafted)} billed to date.`,
      label: "Final balance",
    });
  }

  async function convertEstimateLines() {
    if (!signedEstimate || deleted || creating) return;
    setCreating("progress");
    try {
      const invoice = await crm.convertEstimateToInvoice(signedEstimate.id);
      toast.success(`${invoice.number} drafted with every line from ${signedEstimate.number}. Remove what is not being billed yet.`);
      setProgressOpen(false);
      openInvoice(invoice.id);
    } catch {
      // The store already reported the failure.
    } finally {
      setCreating(null);
    }
  }

  async function duplicateEstimate(estimate: Estimate) {
    if (deleted || creating) return;
    setCreating(`dup-${estimate.id}`);
    try {
      const copy = await crm.duplicateEstimate(estimate.id);
      toast.success(`${copy.number} drafted as a copy.`);
      router.push(`/estimates/${copy.id}`);
    } catch {
      // The store already reported the failure.
    } finally {
      setCreating(null);
    }
  }

  /** A change order is a fresh draft against the same job: the contract's terms and site, no lines. */
  async function startChangeOrder(estimate: Estimate) {
    if (deleted || creating) return;
    setCreating(`co-${estimate.id}`);
    try {
      const base = estimate.name.replace(/\s*\((copy)\)$/i, "").replace(/\s*—\s*change order.*$/i, "").trim() || job.name;
      const order = await crm.addEstimate({
        name: `${base} — Change order`,
        clientId: estimate.clientId ?? job.clientId,
        opportunityId: estimate.opportunityId ?? job.opportunityId,
        jobId: job.id,
        contactId: estimate.contactId ?? job.primaryContactId,
        notes: `Change order to ${estimate.number}.`,
        street: estimate.street,
        city: estimate.city,
        state: estimate.state,
        postalCode: estimate.postalCode,
        intro: "",
        terms: estimate.terms,
        contractTypeId: estimate.contractTypeId,
      });
      await crm.updateEstimate(order.id, {
        taxRate: estimate.taxRate,
        depositKind: estimate.depositKind,
        depositValue: 0,
        hideLinePrices: estimate.hideLinePrices,
      });
      toast.success(`${order.number} drafted as a change order to ${estimate.number}. Add the changed scope.`);
      router.push(`/estimates/${order.id}`);
    } catch {
      // The store already reported the failure.
    } finally {
      setCreating(null);
    }
  }

  function viewPdf(estimate: Estimate) {
    const lines = linesForEstimate(crm.estimateLines, estimate.id);
    if (lines.length === 0) {
      toast.error(`${estimate.number} has no lines yet.`);
      return;
    }
    const letterhead = letterheadCompanyForRecord({
      company: crm.company,
      job,
      opportunity,
      staff: crm.staff,
      fallbackStaffId: crm.user.staffId,
      inBook: true,
    });
    const details = customerContactDetails(estimate, crm);
    const parties = resolveCustomerParties(estimate, crm);
    void downloadEstimatePdf({
      estimate: withSignedContractName(billingEstimate(estimate, market), crm.jobFiles ?? []),
      lines,
      company: letterhead,
      customer: crm.customerName(estimate),
      customerPhone: details.phone,
      customerEmail: details.email,
      secondCustomerPhone: details.secondPhone,
      secondCustomerEmail: details.secondEmail,
      projectManager: documentProjectManager({
        job,
        opportunity,
        staff: crm.staff,
        fallbackStaffId: crm.user.staffId,
        companyPhone: letterhead.phone,
      }),
      primaryCustomer: parties.contact?.name,
      secondCustomer: parties.second?.name ?? null,
      photos: crm.photos,
      jobCode: job.code,
      files: (crm.estimateFiles ?? []).filter((file) => file.estimateId === estimate.id),
    }).catch(() => toast.error("Could not build the PDF."));
  }

  function runNextStep(step: PaperNextStep) {
    switch (step.kind) {
      case "create_estimate":
        onNewEstimate();
        return;
      case "send_estimate":
      case "collect_signature":
        if (step.estimateId) router.push(`/estimates/${step.estimateId}`);
        return;
      case "bill_deposit":
        createDepositInvoice();
        return;
      case "bill_first":
        if (money.drafted > 0) {
          const draft = invoices.find((invoice) => invoice.status === "draft");
          if (draft) {
            openInvoice(draft.id);
            return;
          }
        }
        setProgressOpen(true);
        return;
      case "collect_invoice":
        if (step.invoiceId) openInvoice(step.invoiceId);
        return;
      case "bill_remaining":
        createFinalInvoice();
        return;
      default:
        return;
    }
  }

  const nextStepLabel: Record<PaperNextStep["kind"], string> = {
    create_estimate: "Create estimate",
    send_estimate: "Open estimate",
    collect_signature: "Open estimate",
    bill_deposit: creating === "deposit" ? "Drafting…" : "Create deposit invoice",
    bill_first: money.drafted > 0 ? "Open draft" : "Create invoice",
    collect_invoice: "Open invoice",
    bill_remaining: creating === "final" ? "Drafting…" : "Create final invoice",
    complete: "",
  };
  const nextStepAllowed =
    !deleted &&
    (nextStep.kind === "create_estimate"
      ? allowEstimates
      : nextStep.kind === "send_estimate" || nextStep.kind === "collect_signature"
        ? true
        : showFinancials);

  const projectLabel = [
    job.projectType ? PROJECT_TYPE_LABELS[job.projectType] : null,
    JOB_MARKET_LABELS[market],
  ]
    .filter(Boolean)
    .join(" · ");

  const visibleActivity = showAllActivity ? activity : activity.slice(0, RECENT_ACTIVITY);

  return (
    <div className="@container space-y-4">
      <section className="rounded-[12px] border bg-card p-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <p className="text-[11px] font-semibold tracking-[0.16em] text-muted-foreground uppercase">Job money</p>
          <p className="text-xs text-muted-foreground">
            {money.contractSource === "signed_estimate" && signedEstimate ? (
              <>
                Contract set by{" "}
                <Link href={`/estimates/${signedEstimate.id}`} className="text-primary hover:underline">
                  {signedEstimate.number}
                </Link>
                {signedOn ? ` · signed ${formatDateShort(signedOn)}` : ""}
              </>
            ) : money.contractSource === "job" ? (
              "Contract from the job record · no signed estimate yet"
            ) : (
              "No contract yet · sign an estimate to set it"
            )}
          </p>
        </div>
        <div className="mt-4 grid gap-5 @sm:grid-cols-2 @2xl:grid-cols-4">
          <MoneyStat
            label="Contract"
            value={money.contract > 0 ? formatCurrencyFull(money.contract) : "—"}
            detail={
              money.contractSource === "signed_estimate"
                ? "Signed proposal"
                : money.contractSource === "job"
                  ? "Saved on the job"
                  : "Nothing signed or saved"
            }
          />
          <MoneyStat
            label="Invoiced"
            value={formatCurrencyFull(money.invoiced)}
            detail={
              money.contract > 0
                ? `${
                    money.invoicedShare > 1
                      ? `${formatCurrencyFull(money.invoiced - money.contract)} over contract`
                      : `${Math.round(money.invoicedShare * 100)}% of contract`
                  }${money.drafted > 0 ? ` · ${formatCurrencyFull(money.drafted)} in drafts` : ""}`
                : money.drafted > 0
                  ? `${formatCurrencyFull(money.drafted)} in drafts`
                  : "No invoices sent"
            }
          />
          <MoneyStat
            label="Collected"
            value={formatCurrencyFull(money.collected)}
            detail={
              money.outstanding > 0 ? (
                <span className="text-primary">{formatCurrencyFull(money.outstanding)} invoiced, unpaid</span>
              ) : money.leftToBill > 0 ? (
                <span className="text-primary">{formatCurrencyFull(money.leftToBill)} left to bill</span>
              ) : money.contract > 0 ? (
                "Paid in full"
              ) : (
                "Nothing collected"
              )
            }
          />
          <MoneyStat
            label="Materials ordered"
            value={formatCurrencyFull(money.materialsOrdered)}
            detail={
              money.materialOrderCount > 0
                ? `${money.materialOrderCount} order${money.materialOrderCount === 1 ? "" : "s"} placed${
                    money.materialDraftCount > 0 ? ` · ${money.materialDraftCount} draft` : ""
                  }`
                : money.materialDraftCount > 0
                  ? `${money.materialDraftCount} draft${money.materialDraftCount === 1 ? "" : "s"} not sent`
                  : "No orders placed"
            }
          />
        </div>
        <div className="mt-4">
          <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-muted" aria-hidden="true">
            <div className="h-full bg-foreground" style={{ width: `${bar.collected * 100}%` }} />
            <div className="h-full bg-foreground/35" style={{ width: `${bar.outstanding * 100}%` }} />
            <div className="h-full bg-transparent" style={{ width: `${bar.unbilled * 100}%` }} />
          </div>
          <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
            <span className="inline-flex items-center gap-1">
              <span className="size-2 rounded-[2px] bg-foreground" />
              Collected
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="size-2 rounded-[2px] bg-foreground/35" />
              Invoiced, unpaid
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="size-2 rounded-[2px] border bg-muted" />
              Not yet billed
            </span>
          </div>
        </div>
      </section>

      {!deleted ? (
        <section
          className={cn(
            "flex flex-wrap items-center gap-3 rounded-[12px] border px-4 py-3",
            nextStep.kind === "complete" ? "border-emerald-200 bg-emerald-50/60" : "border-primary/20 bg-primary/5",
          )}
        >
          <ArrowRight
            className={cn("size-4 shrink-0", nextStep.kind === "complete" ? "text-emerald-700" : "text-primary")}
            aria-hidden="true"
          />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold">{nextStep.title}</p>
            <p className="mt-0.5 text-xs text-muted-foreground">{nextStep.detail}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {nextStep.suggestMaterials ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="rounded-lg bg-card"
                disabled={materialPending}
                onClick={onNewMaterialOrder}
              >
                Order materials
              </Button>
            ) : null}
            {nextStepAllowed && nextStepLabel[nextStep.kind] ? (
              <Button
                type="button"
                size="sm"
                className="rounded-lg"
                disabled={creating != null || (nextStep.kind === "create_estimate" && estimatePending)}
                onClick={() => runNextStep(nextStep)}
              >
                {nextStepLabel[nextStep.kind]}
              </Button>
            ) : null}
          </div>
        </section>
      ) : null}

      <div className="grid items-start gap-4 @2xl:grid-cols-2 @4xl:grid-cols-3">
        <Panel
          title="Estimates"
          count={estimates.length}
          action={
            allowEstimates && !deleted ? (
              <Button
                type="button"
                size="icon-xs"
                variant="outline"
                className="bg-card"
                aria-label="New estimate"
                disabled={estimatePending}
                onClick={onNewEstimate}
              >
                <Plus />
              </Button>
            ) : null
          }
        >
          {estimates.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {deleted
                ? "No estimates tied to this job."
                : allowEstimates
                  ? "No estimates yet. Price the job to set the contract."
                  : "No estimates yet."}
            </p>
          ) : (
            <ul className="space-y-3">
              {estimates.map((estimate) => {
                const signed = isSignedEstimate(estimate);
                const signers = estimateSignerNames(estimate);
                const signedAt = estimate.secondAcceptedAt ?? estimate.acceptedAt;
                const amount = amountForEstimate(estimate, crm.estimateLines, market);
                return (
                  <li key={estimate.id}>
                    <div className="rounded-[10px] border bg-background p-3">
                      <div className="flex items-start justify-between gap-2">
                        <Link href={`/estimates/${estimate.id}`} className="text-sm font-medium hover:underline">
                          {estimate.number}
                        </Link>
                        {signed ? (
                          <Badge variant="outline" className="border-emerald-200 bg-emerald-50 text-emerald-800">
                            Signed
                          </Badge>
                        ) : (
                          <EstimateStatusBadge status={estimate.status} />
                        )}
                      </div>
                      <p className="mt-1.5 text-xl leading-none font-semibold tracking-tight tabular-nums">
                        {formatCurrencyFull(amount)}
                      </p>
                      <p className="mt-1.5 truncate text-xs text-muted-foreground">
                        {projectLabel || estimate.name}
                      </p>
                      <div className="mt-2.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                        {signed && signers.length > 0 ? (
                          <>
                            <span className="flex -space-x-1">
                              {signers.map((name) => (
                                <span
                                  key={name}
                                  className="flex size-5 items-center justify-center rounded-full border border-card bg-amber-100 text-[9px] font-semibold text-amber-900"
                                >
                                  {initials(name)}
                                </span>
                              ))}
                            </span>
                            <span className="truncate">
                              Signed by {joinSignerNames(signers)}
                              {signedAt ? ` · ${formatDateShort(signedAt)}` : ""}
                            </span>
                          </>
                        ) : signed ? (
                          <span>Accepted{signedAt ? ` ${formatDateShort(signedAt)}` : ""}</span>
                        ) : hasEstimateSignature(estimate) ? (
                          <span>Signed by {estimate.signatureName} · waiting on the second signer</span>
                        ) : estimate.status === "declined" ? (
                          <span>Declined</span>
                        ) : estimate.status === "draft" ? (
                          <span>Draft · not sent yet</span>
                        ) : (
                          <span>
                            {estimate.status === "viewed" ? "Opened" : "Sent"}
                            {estimate.sentAt ? ` ${formatDateShort(estimate.sentAt)}` : ""} · waiting on signature
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 px-1 text-xs">
                      <button type="button" className="text-primary hover:underline" onClick={() => viewPdf(estimate)}>
                        View PDF
                      </button>
                      {allowEstimates && !deleted ? (
                        <>
                          <button
                            type="button"
                            className="text-primary hover:underline disabled:opacity-60"
                            disabled={creating != null}
                            onClick={() => void duplicateEstimate(estimate)}
                          >
                            Duplicate
                          </button>
                          {signed ? (
                            <button
                              type="button"
                              className="text-primary hover:underline disabled:opacity-60"
                              disabled={creating != null}
                              onClick={() => void startChangeOrder(estimate)}
                            >
                              Change order
                            </button>
                          ) : null}
                        </>
                      ) : null}
                      {!deleted ? (
                        <PaperArchiveButton
                          compact
                          archivedAt={estimate.archivedAt}
                          label={estimate.number}
                          onChange={(archivedAt) => crm.updateEstimate(estimate.id, { archivedAt })}
                        />
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>

        {showFinancials ? (
          <Panel
            title="Invoices"
            count={invoices.length}
            action={
              !deleted ? (
                <Button
                  type="button"
                  size="icon-xs"
                  variant="outline"
                  className="bg-card"
                  aria-label="New invoice"
                  onClick={onBlankInvoice}
                >
                  <Plus />
                </Button>
              ) : null
            }
          >
            {invoices.length > 0 ? (
              <ul className="mb-3 space-y-2">
                {invoicesWithBalance.map((invoice) => {
                  const status = derivedInvoiceStatus(invoice, crm.invoiceLines, crm.payments);
                  const total = invoiceTotal(invoice.id, crm.invoiceLines);
                  return (
                    <li key={invoice.id} className="rounded-[10px] border bg-background px-3 py-2.5">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <button
                          type="button"
                          onClick={() => openInvoice(invoice.id)}
                          className="text-sm font-medium whitespace-nowrap hover:underline"
                        >
                          {invoice.number}
                        </button>
                        <InvoiceStatusBadge status={status} />
                        <span className="ml-auto text-sm font-medium tabular-nums">{formatCurrencyFull(total)}</span>
                      </div>
                      <div className="mt-1 flex items-center justify-between gap-2 text-xs text-muted-foreground">
                        <span className="min-w-0 truncate">
                          {invoice.name.replace(`${job.name} — `, "") || "Invoice"}
                          {invoice.qbStatus === "returned" ? " · Accounting asked for a change" : ""}
                        </span>
                        <span className="flex shrink-0 items-center gap-1.5">
                          {status !== "paid" && status !== "void" && status !== "draft" && invoice.balance > 0 ? (
                            <span className="tabular-nums">{formatCurrencyFull(invoice.balance)} due</span>
                          ) : status === "paid" ? (
                            <span>Paid in full</span>
                          ) : null}
                          {!deleted ? (
                            <PaperArchiveButton
                              compact
                              archivedAt={invoice.archivedAt}
                              label={invoice.number}
                              onChange={(archivedAt) => crm.updateInvoice(invoice.id, { archivedAt })}
                            />
                          ) : null}
                        </span>
                      </div>
                    </li>
                  );
                })}
              </ul>
            ) : null}
            {signedEstimate && !deleted ? (
              <>
                <p className="mb-2 text-xs text-muted-foreground">
                  {invoices.length > 0
                    ? `Add another bill against ${signedEstimate.number} — amounts fill in automatically.`
                    : "Start from the signed estimate — amounts fill in automatically."}
                </p>
                <div className="space-y-2">
                  {money.invoiced + money.drafted <= 0 ? (
                    deposit && deposit.deposit > 0 ? (
                      <StartRow
                        title="Deposit"
                        detail={`${depositLabel(signedEstimate)} of ${signedEstimate.number} · ${formatCurrencyFull(deposit.deposit)}`}
                        action={creating === "deposit" ? "Drafting…" : "Create"}
                        disabled={creating != null}
                        onClick={createDepositInvoice}
                      />
                    ) : (
                      <StartRow
                        title="Deposit"
                        detail={`${signedEstimate.number} has no deposit set`}
                        action="Set one"
                        href={`/estimates/${signedEstimate.id}`}
                      />
                    )
                  ) : null}
                  {money.leftToBill > 0 ? (
                    <StartRow
                      title="Progress bill"
                      detail="Pick line items or a % complete"
                      action="Create"
                      disabled={creating != null}
                      onClick={() => setProgressOpen(true)}
                    />
                  ) : null}
                  {money.leftToBill > 0 ? (
                    <StartRow
                      title="Final balance"
                      detail={`Remaining ${formatCurrencyFull(money.leftToBill)}`}
                      action={creating === "final" ? "Drafting…" : "Create"}
                      disabled={creating != null}
                      onClick={createFinalInvoice}
                    />
                  ) : (
                    <p className="px-1 text-xs text-muted-foreground">
                      The whole {formatCurrencyFull(money.contract)} contract has been billed.
                    </p>
                  )}
                </div>
              </>
            ) : !deleted && invoices.length === 0 ? (
              <p className="mb-2 text-sm text-muted-foreground">
                {estimates.length > 0
                  ? "Once an estimate is signed, deposit, progress and final invoices fill in from it."
                  : "No invoices on this job."}
              </p>
            ) : null}
            {!deleted ? (
              <button
                type="button"
                className="mt-3 text-left text-xs font-medium text-primary hover:underline"
                onClick={onBlankInvoice}
              >
                Blank invoice
              </button>
            ) : null}
          </Panel>
        ) : null}

        <Panel
          title="Material orders"
          count={materialOrders.length}
          action={
            !deleted ? (
              <Button
                type="button"
                size="icon-xs"
                variant="outline"
                className="bg-card"
                aria-label="New material order"
                disabled={materialPending}
                onClick={onNewMaterialOrder}
              >
                <Plus />
              </Button>
            ) : null
          }
        >
          {materialOrders.length > 0 ? (
            <ul className="mb-3 space-y-2">
              {materialOrders.map((order) => {
                const lines = materialOrderLinesFor(order.id, crm.materialOrderLines ?? []);
                return (
                  <li key={order.id} className="rounded-[10px] border bg-background px-3 py-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <Link href={`/material-orders/${order.id}`} className="text-sm font-medium hover:underline">
                        {order.number}
                      </Link>
                      <div className="flex items-center gap-2">
                        <Badge variant="outline" className={order.status === "draft" ? "text-muted-foreground" : ""}>
                          {MATERIAL_ORDER_STATUS_LABELS[order.status]}
                        </Badge>
                        {!deleted ? (
                          <PaperArchiveButton
                            compact
                            archivedAt={order.archivedAt}
                            label={order.number}
                            onChange={(archivedAt) => crm.updateMaterialOrder(order.id, { archivedAt })}
                          />
                        ) : null}
                      </div>
                    </div>
                    <div className="mt-1 flex items-center justify-between gap-2 text-xs text-muted-foreground">
                      <span className="truncate">{order.vendor.trim() || "No supplier yet"}</span>
                      {showFinancials ? (
                        <span className="shrink-0 tabular-nums">{formatCurrencyFull(materialOrderTotal(lines))} est.</span>
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : null}
          {!deleted ? (
            <>
              <p className="mb-2 text-xs text-muted-foreground">
                Orders are built separately from the estimate. Pick a starting point:
              </p>
              <div className="space-y-2">
                <StartRow
                  title="From a template"
                  detail="Saved roof systems and kits"
                  action="Choose"
                  disabled={materialPending}
                  onClick={onMaterialTemplate}
                />
                <StartRow
                  title="From the price book"
                  detail="Build item by item"
                  action={materialPending ? "Opening…" : "Build"}
                  disabled={materialPending}
                  onClick={onNewMaterialOrder}
                />
                {signedEstimate ? (
                  <StartRow
                    title={`Copy ${signedEstimate.number} materials`}
                    detail="Pre-fill quantities from the signed proposal, then edit"
                    action={materialPending || estimateMaterialPending ? "Opening…" : "Copy"}
                    disabled={materialPending || estimateMaterialPending}
                    onClick={() => {
                      const summary = materialEstimateOrderSummary(
                        signedEstimate,
                        crm.estimateLines,
                        crm.catalog,
                      );
                      if (summary.count === 0) {
                        toast.message(summary.label);
                        return;
                      }
                      void startFromEstimate(job.id, null, signedEstimate.id);
                    }}
                  />
                ) : null}
              </div>
              <Link
                href="/material-orders/templates"
                className="mt-3 inline-block text-xs font-medium text-primary hover:underline"
              >
                Manage templates
              </Link>
            </>
          ) : materialOrders.length === 0 ? (
            <p className="text-sm text-muted-foreground">No material orders on this job.</p>
          ) : null}
        </Panel>
      </div>

      <section className="rounded-[12px] border bg-card p-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold">Paper activity</h3>
          {activity.length > RECENT_ACTIVITY ? (
            <button
              type="button"
              className="text-xs font-medium text-primary hover:underline"
              onClick={() => setShowAllActivity((value) => !value)}
            >
              {showAllActivity ? "Show recent" : "Show all"}
            </button>
          ) : null}
        </div>
        {activity.length === 0 ? (
          <p className="mt-3 text-sm text-muted-foreground">
            Nothing yet. Sends, signatures, invoices and payments on this job show up here.
          </p>
        ) : (
          <ul className="mt-3 divide-y">
            {visibleActivity.map((item) => (
              <li key={item.id} className="grid grid-cols-[4.5rem_minmax(0,1fr)] gap-3 py-2 text-sm">
                <span className="text-xs leading-5 text-muted-foreground tabular-nums">{formatDateShort(item.at)}</span>
                <ActivitySentence item={item} jobId={job.id} />
              </li>
            ))}
          </ul>
        )}
      </section>

      {archivedCount > 0 ? (
        <section className="rounded-[12px] border bg-card p-4">
          <h3 className="text-sm font-semibold">
            Archived <span className="ml-1 font-normal text-muted-foreground tabular-nums">{archivedCount}</span>
          </h3>
          <ul className="mt-2 space-y-1.5">
            {archivedEstimates.map((estimate) => (
              <li key={estimate.id} className="flex items-center justify-between gap-2">
                <Link href={`/estimates/${estimate.id}`} className="text-sm text-muted-foreground hover:underline">
                  {estimate.number}
                </Link>
                {!deleted ? (
                  <PaperArchiveButton
                    compact
                    archivedAt={estimate.archivedAt}
                    label={estimate.number}
                    onChange={(archivedAt) => crm.updateEstimate(estimate.id, { archivedAt })}
                  />
                ) : null}
              </li>
            ))}
            {archivedInvoices.map((invoice) => (
              <li key={invoice.id} className="flex items-center justify-between gap-2">
                <Link href={`/invoices/${invoice.id}`} className="text-sm text-muted-foreground hover:underline">
                  {invoice.number}
                </Link>
                {!deleted ? (
                  <PaperArchiveButton
                    compact
                    archivedAt={invoice.archivedAt}
                    label={invoice.number}
                    onChange={(archivedAt) => crm.updateInvoice(invoice.id, { archivedAt })}
                  />
                ) : null}
              </li>
            ))}
            {archivedMaterialOrders.map((order) => (
              <li key={order.id} className="flex items-center justify-between gap-2">
                <Link href={`/material-orders/${order.id}`} className="text-sm text-muted-foreground hover:underline">
                  {order.number}
                </Link>
                {!deleted ? (
                  <PaperArchiveButton
                    compact
                    archivedAt={order.archivedAt}
                    label={order.number}
                    onChange={(archivedAt) => crm.updateMaterialOrder(order.id, { archivedAt })}
                  />
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {signedEstimate ? (
        <ProgressBillDialog
          open={progressOpen}
          onOpenChange={setProgressOpen}
          estimateNumber={signedEstimate.number}
          contract={money.contract}
          alreadyBilled={money.invoiced + money.drafted}
          pending={creating === "progress"}
          onPercent={(percent, amount) =>
            void createEstimateInvoice("progress", {
              amount,
              title: `Progress billing · ${percent}% complete`,
              description: `${percent}% of the ${formatCurrencyFull(money.contract)} contract on ${signedEstimate.number}, less ${formatCurrencyFull(
                money.invoiced + money.drafted,
              )} billed to date.`,
              label: `Progress ${percent}%`,
            }).then(() => setProgressOpen(false))
          }
          onLines={() => void convertEstimateLines()}
        />
      ) : null}
    </div>
  );
}

function ActivitySentence({ item, jobId }: { item: PaperActivityItem; jobId: string }) {
  const href =
    item.documentKind === "estimate"
      ? `/estimates/${item.documentId}`
      : item.documentKind === "invoice"
        ? jobDocumentHref(jobId, "invoice", item.documentId)
        : item.documentKind === "payment"
          ? jobDocumentHref(jobId, "payment", item.documentId)
          : `/material-orders/${item.documentId}`;
  const doc = item.document ? (
    <Link href={href} className="text-primary hover:underline">
      {item.document}
    </Link>
  ) : null;
  return (
    <p className="min-w-0 leading-5">
      {item.actor ? (
        <>
          <span className="font-medium">{item.actor}</span> {item.verb} {doc}
        </>
      ) : item.documentFirst ? (
        <>
          {doc} {item.verb}
        </>
      ) : (
        <>
          {item.verb} {doc}
        </>
      )}
      {item.tail ? ` ${item.tail}` : ""}
    </p>
  );
}

function ProgressBillDialog({
  open,
  onOpenChange,
  estimateNumber,
  contract,
  alreadyBilled,
  pending,
  onPercent,
  onLines,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  estimateNumber: string;
  contract: number;
  alreadyBilled: number;
  pending: boolean;
  onPercent: (percent: number, amount: number) => void;
  onLines: () => void;
}) {
  const billedShare = contract > 0 ? Math.round((alreadyBilled / contract) * 100) : 0;
  const [mode, setMode] = useState<"percent" | "lines">("percent");
  // Start at the next round milestone past what is already billed so the default draft is never $0.
  const [percent, setPercent] = useState(() =>
    String(Math.min(100, Math.max(50, Math.ceil((billedShare + 1) / 10) * 10))),
  );
  const pct = Math.min(100, Math.max(0, Number(percent) || 0));
  const amount = progressBillAmount(contract, pct, alreadyBilled);

  return (
    <Dialog unsavedGuard={false} open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Progress bill on {estimateNumber}</DialogTitle>
          <DialogDescription>
            {formatCurrencyFull(alreadyBilled)} of the {formatCurrencyFull(contract)} contract has been billed so far
            {billedShare > 0 ? ` (${billedShare}%)` : ""}.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="How to bill">
            <button
              type="button"
              role="radio"
              aria-checked={mode === "percent"}
              onClick={() => setMode("percent")}
              className={cn(
                "rounded-[10px] border px-3 py-2 text-left text-sm transition-colors",
                mode === "percent" ? "border-primary bg-primary/5" : "hover:bg-muted/60",
              )}
            >
              <span className="block font-medium">% complete</span>
              <span className="mt-0.5 block text-xs text-muted-foreground">One line for the work done to date</span>
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={mode === "lines"}
              onClick={() => setMode("lines")}
              className={cn(
                "rounded-[10px] border px-3 py-2 text-left text-sm transition-colors",
                mode === "lines" ? "border-primary bg-primary/5" : "hover:bg-muted/60",
              )}
            >
              <span className="block font-medium">Line items</span>
              <span className="mt-0.5 block text-xs text-muted-foreground">Copy every line, then remove what is not billed yet</span>
            </button>
          </div>
          {mode === "percent" ? (
            <div className="grid gap-1.5">
              <Label htmlFor="progress-percent">Percent complete</Label>
              <div className="flex items-center gap-3">
                <Input
                  id="progress-percent"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={100}
                  step={5}
                  value={percent}
                  onChange={(event) => setPercent(event.target.value)}
                  className="w-24"
                />
                <p className="text-sm">
                  <span className="font-semibold tabular-nums">{formatCurrencyFull(amount)}</span>
                  <span className="text-muted-foreground"> to bill now</span>
                </p>
              </div>
              {amount <= 0 && pct > 0 ? (
                <p className="text-xs text-muted-foreground">
                  {pct}% has already been billed. Raise the percent to bill more.
                </p>
              ) : null}
            </div>
          ) : null}
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          {mode === "percent" ? (
            <Button type="button" disabled={pending || amount <= 0} onClick={() => onPercent(pct, amount)}>
              {pending ? "Drafting…" : `Draft ${formatCurrencyFull(amount)} invoice`}
            </Button>
          ) : (
            <Button type="button" disabled={pending} onClick={onLines}>
              {pending ? "Drafting…" : "Copy lines to a draft"}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
