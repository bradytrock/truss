"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { QbStatusBadge } from "@/components/status-badge";
import { useCrm } from "@/lib/crm-store";
import { crmExpenseActors, expenseLoggedByLabel } from "@/lib/accounting-books";
import { formatDate, formatMoney } from "@/lib/format";
import {
  expensesForJob,
  forecastedExpensesForJob,
  paymentsForJob,
  type JobBooksBasis,
} from "@/lib/job-financials";
import { jobMaterialCostSnapshot } from "@/lib/material-order-cost";
import {
  averageActualMarginPercent,
  buildProfitAndLoss,
  compareJobProfitAndLoss,
  jobPeriodBounds,
  projectJobComparison,
} from "@/lib/profit-and-loss";
import { JobPnlComparisonTable, ProfitAndLossReport } from "@/components/profit-and-loss";
import { expenseCategoriesOrDefaults, expenseCategoryLabel } from "@/lib/expense-categories";
import type { Job } from "@/lib/types";
import { LogExpenseDialog, LogForecastedExpenseDialog, LogPaymentDialog } from "@/components/log-financial-dialogs";
import { JobRefundDesk } from "@/components/job-refunds";
import { jobDocumentHref, latestReturnNote } from "@/lib/qb-review";

export function JobFinancials({ job }: { job: Job }) {
  const crm = useCrm();
  const basis: JobBooksBasis = "cash";
  const [expenseOpen, setExpenseOpen] = useState(false);
  const [forecastOpen, setForecastOpen] = useState(false);
  const [paymentOpen, setPaymentOpen] = useState(false);
  const period = useMemo(() => jobPeriodBounds(job), [job]);
  const actors = useMemo(() => crmExpenseActors(crm), [crm]);

  const statement = useMemo(
    () =>
      buildProfitAndLoss({
        companyName: crm.company.name,
        jobs: crm.jobs,
        opportunities: crm.opportunities,
        invoices: crm.invoices,
        invoiceLines: crm.invoiceLines,
        payments: crm.payments,
        expenses: crm.expenses,
        estimates: crm.estimates,
        estimateLines: crm.estimateLines,
        basis,
        job,
        from: null,
        to: null,
        periodLabel: period.periodLabel,
        categories: expenseCategoriesOrDefaults(crm.expenseCategories),
      }),
    [
      basis,
      crm.company.name,
      crm.expenseCategories,
      crm.expenses,
      crm.estimateLines,
      crm.estimates,
      crm.invoiceLines,
      crm.invoices,
      crm.jobs,
      crm.opportunities,
      crm.payments,
      job,
      period.periodLabel,
    ],
  );
  const forecasts = useMemo(
    () =>
      forecastedExpensesForJob(job.id, crm.forecastedExpenses ?? []).sort((a, b) =>
        b.expectedAt.localeCompare(a.expectedAt),
      ),
    [crm.forecastedExpenses, job.id],
  );
  const comparison = useMemo(
    () =>
      projectJobComparison(
        compareJobProfitAndLoss({
          job,
          statement,
          estimates: crm.estimates,
          estimateLines: crm.estimateLines,
          catalog: crm.catalog,
          opportunities: crm.opportunities,
          changeOrders: crm.changeOrders ?? [],
          changeOrderLines: crm.changeOrderLines ?? [],
        }),
        {
          forecasts,
          averageMarginPercent: job.projectedMarginPercent ?? null,
          categories: expenseCategoriesOrDefaults(crm.expenseCategories),
        },
      ),
    [crm.catalog, crm.changeOrderLines, crm.changeOrders, crm.estimateLines, crm.estimates, crm.expenseCategories, crm.opportunities, forecasts, job, statement],
  );
  const companyAverage = useMemo(
    () =>
      averageActualMarginPercent({
        jobs: crm.jobs,
        invoices: crm.invoices,
        invoiceLines: crm.invoiceLines,
        payments: crm.payments,
        expenses: crm.expenses,
        basis,
      }),
    [basis, crm.expenses, crm.invoiceLines, crm.invoices, crm.jobs, crm.payments],
  );
  const forecastTotal = forecasts.reduce((sum, item) => sum + item.amount, 0);
  const expenses = expensesForJob(job.id, crm.expenses).sort((a, b) =>
    b.incurredAt.localeCompare(a.incurredAt),
  );
  const payments = paymentsForJob(job.id, crm.payments, crm.invoices).sort((a, b) =>
    b.paidAt.localeCompare(a.paidAt),
  );
  const materials = useMemo(
    () =>
      jobMaterialCostSnapshot({
        jobId: job.id,
        orders: crm.materialOrders ?? [],
        lines: crm.materialOrderLines ?? [],
        expenses: crm.expenses,
      }),
    [crm.expenses, crm.materialOrderLines, crm.materialOrders, job.id],
  );

  return (
    <div className="space-y-5">
      <JobRefundDesk
        job={job}
        onLogPayment={() => setPaymentOpen(true)}
        onLogExpense={() => setExpenseOpen(true)}
        onLogForecast={() => setForecastOpen(true)}
      />

      {comparison ? (
        <JobPnlComparisonTable
          statement={statement}
          comparison={comparison}
          marginEditor={{
            percent: job.projectedMarginPercent ?? null,
            companyAverage,
            onChange: (percent) => crm.updateJob(job.id, { projectedMarginPercent: percent }),
          }}
        />
      ) : null}

      <div className="border bg-card px-5 py-5 sm:px-8">
        <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h3 className="font-heading text-sm font-medium tracking-[0.14em] uppercase">
              Materials ordered vs billed
            </h3>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Placed material orders feed job cost until the supplier bill posts to materials.
            </p>
          </div>
          <Link href={materials.href} className="text-sm text-primary hover:underline">
            Open Paper
          </Link>
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <div className="border px-3 py-2.5">
            <p className="text-[11px] font-semibold tracking-[0.14em] text-muted-foreground uppercase">
              Ordered
            </p>
            <p className="mt-1 text-lg tabular-nums">{formatMoney(materials.ordered)}</p>
            <p className="text-xs text-muted-foreground">
              {materials.orderedCount === 0
                ? materials.draftCount > 0
                  ? `${materials.draftCount} draft`
                  : "No placed orders"
                : `${materials.orderedCount} placed${
                    materials.draftCount > 0 ? ` · ${materials.draftCount} draft` : ""
                  }${materials.returnedCount > 0 ? ` · ${materials.returnedCount} returned` : ""}`}
            </p>
          </div>
          <div className="border px-3 py-2.5">
            <p className="text-[11px] font-semibold tracking-[0.14em] text-muted-foreground uppercase">
              Materials bills
            </p>
            <p className="mt-1 text-lg tabular-nums">{formatMoney(materials.billed)}</p>
            <p className="text-xs text-muted-foreground">Posted materials expenses</p>
          </div>
          <div className="border px-3 py-2.5">
            <p className="text-[11px] font-semibold tracking-[0.14em] text-muted-foreground uppercase">
              Still open
            </p>
            <p className="mt-1 text-lg tabular-nums">{formatMoney(materials.open)}</p>
            <p className="text-xs text-muted-foreground">Ordered cost not yet on a bill</p>
          </div>
        </div>
      </div>

      <ProfitAndLossReport statement={statement} />

      <div>
        <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
          <p className="text-[11px] font-semibold tracking-[0.16em] uppercase">Forecasted expenses</p>
          {forecasts.length > 0 ? (
            <p className="text-xs tabular-nums text-muted-foreground">{formatMoney(forecastTotal)}</p>
          ) : null}
        </div>
        {forecasts.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            {comparison?.marginBasis === "average"
              ? "No forecasted expenses. Projected profit is using the average margin."
              : "No forecasted expenses on this job yet. Log an expected cost, or click the projected margin and set a percent."}
          </p>
        ) : (
          <ul className="space-y-3">
            {forecasts.map((forecast) => (
              <li key={forecast.id} className="space-y-1 border p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-medium">{forecast.vendor}</p>
                  <span className="tabular-nums text-sm">{formatMoney(forecast.amount)}</span>
                </div>
                <p className="text-xs text-muted-foreground">
                  Forecasted estimate {forecast.number} · {expenseCategoryLabel(forecast.account, expenseCategoriesOrDefaults(crm.expenseCategories))} ·{" "}
                  {formatDate(forecast.expectedAt)}
                  {` · logged by ${expenseLoggedByLabel(forecast.createdBy, actors)}`}
                </p>
                {forecast.memo ? <p className="text-sm leading-snug">{forecast.memo}</p> : null}
                <button
                  type="button"
                  className="text-xs text-muted-foreground hover:underline"
                  aria-label={`Remove forecasted estimate ${forecast.number}`}
                  onClick={() => void crm.removeForecastedExpense(forecast.id)}
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
        )}
        {forecasts.length > 0 ? (
          <p className="mt-2 text-xs text-muted-foreground">
            {comparison?.marginBasis === "average"
              ? "Projected profit is using the average margin, so these costs are not in the projected column. Nothing here posts to QuickBooks."
              : "Cost-of-sales categories move projected cost of sales. Operating and other categories move projected expenses. Nothing here posts to QuickBooks."}
          </p>
        ) : null}
      </div>

      <div>
        <p className="mb-2 text-[11px] font-semibold tracking-[0.16em] uppercase">Vendor bills</p>
        {expenses.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No vendor bills on this job yet. Photograph the receipt, then save.
          </p>
        ) : (
          <ul className="space-y-3">
            {expenses.map((expense) => {
              const returned = latestReturnNote(crm.qbReviewComments ?? [], "expense", expense.id);
              return (
              <li key={expense.id} className="grid gap-3 border sm:grid-cols-[7rem_1fr]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <a href={expense.receiptUrl} target="_blank" rel="noreferrer">
                  <img
                    src={expense.receiptUrl}
                    alt={`Receipt for ${expense.vendor}`}
                    className="h-28 w-full object-cover sm:h-full"
                  />
                </a>
                <div className="space-y-1 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-medium">{expense.vendor}</p>
                    <span className="tabular-nums text-sm">{formatMoney(expense.amount)}</span>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {expense.number}
                    {expense.invoiceNumber.trim() ? ` · invoice ${expense.invoiceNumber.trim()}` : ""} ·{" "}
                    {expenseCategoryLabel(expense.account, expenseCategoriesOrDefaults(crm.expenseCategories))} · {formatDate(expense.incurredAt)}
                    {` · logged by ${expenseLoggedByLabel(expense.createdBy, actors)}`}
                  </p>
                  {expense.memo ? <p className="text-sm leading-snug">{expense.memo}</p> : null}
                  <div className="flex flex-wrap items-center gap-2">
                    <QbStatusBadge status={expense.qbStatus} />
                    <Link
                      href={jobDocumentHref(job.id, "expense", expense.id)}
                      className={
                        expense.qbStatus === "returned"
                          ? "text-xs font-medium text-primary hover:underline"
                          : "text-xs text-muted-foreground hover:underline"
                      }
                    >
                      {expense.qbStatus === "returned" && returned
                        ? `Accounting asked: ${returned.body}`
                        : "Open file"}
                    </Link>
                  </div>
                </div>
              </li>
              );
            })}
          </ul>
        )}
      </div>

      <div>
        <p className="mb-2 text-[11px] font-semibold tracking-[0.16em] uppercase">Payments</p>
        {payments.length === 0 ? (
          <p className="text-sm text-muted-foreground">No receipts recorded against this job.</p>
        ) : (
          <ul className="space-y-3">
            {payments.map((payment) => {
              const invoice = payment.invoiceId
                ? crm.invoices.find((item) => item.id === payment.invoiceId)
                : undefined;
              return (
                <li key={payment.id} className="grid gap-3 border sm:grid-cols-[7rem_1fr]">
                  {payment.receiptUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <a href={payment.receiptUrl} target="_blank" rel="noreferrer">
                      <img
                        src={payment.receiptUrl}
                        alt="Payment receipt"
                        className="h-28 w-full object-cover sm:h-full"
                      />
                    </a>
                  ) : (
                    <div className="bg-muted" />
                  )}
                  <div className="space-y-1 p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm font-medium">{payment.method}</p>
                      <span className="tabular-nums text-sm">{formatMoney(payment.amount)}</span>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {formatDate(payment.paidAt)}
                      {invoice ? (
                        <>
                          {" · "}
                          <Link href={`/invoices/${invoice.id}`} className="hover:underline">
                            {invoice.number}
                          </Link>
                        </>
                      ) : (
                        " · unapplied"
                      )}
                      {payment.reference ? ` · ${payment.reference}` : ""}
                    </p>
                    <div className="flex flex-wrap items-center gap-2">
                    <QbStatusBadge status={payment.qbStatus} />
                    {payment.qbStatus === "returned" ? (
                      <Link
                        href={jobDocumentHref(job.id, "payment", payment.id)}
                        className="text-xs font-medium text-primary hover:underline"
                      >
                        Accounting asked for a change
                      </Link>
                    ) : (
                      <Link
                        href={jobDocumentHref(job.id, "payment", payment.id)}
                        className="text-xs text-muted-foreground hover:underline"
                      >
                        Open file
                      </Link>
                    )}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <LogForecastedExpenseDialog
        key={forecastOpen ? "forecast-open" : "forecast-closed"}
        open={forecastOpen}
        onOpenChange={setForecastOpen}
        defaultJobId={job.id}
      />
      <LogExpenseDialog unsavedGuard={false} open={expenseOpen} onOpenChange={setExpenseOpen} defaultJobId={job.id} />
      <LogPaymentDialog unsavedGuard={false} open={paymentOpen} onOpenChange={setPaymentOpen} defaultJobId={job.id} />
    </div>
  );
}
