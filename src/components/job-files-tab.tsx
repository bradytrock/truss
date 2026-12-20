"use client";

import { useMemo, useState, type ReactNode } from "react";
import { Check, ChevronDown, ChevronRight, Plus, Search, Upload } from "lucide-react";
import { toast } from "sonner";
import { RoofMeasurementsCard } from "@/components/job-eagleview";
import { JobMeasurementsSection } from "@/components/job-measurements";
import { JobFilesPanel } from "@/components/job-files";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { expenseQbPayWith } from "@/lib/accounting-books";
import { useCrm } from "@/lib/crm-store";
import { formatCurrencyFull, formatDate } from "@/lib/format";
import {
  groupExpensesByVendor,
  JOB_FILES_FILTERS,
  matchesSearch,
  qbSummary,
  type JobFilesFilter,
  type VendorGroup,
} from "@/lib/job-files-tab";
import { PAGE_TEMPLATE_OPTIONS } from "@/lib/photo-report";
import {
  QB_SYNC_STATUS_LABELS,
  type Expense,
  type Job,
  type PageTemplateId,
  type PhotoPageLayout,
  type PhotoReport,
} from "@/lib/types";
import { cn } from "@/lib/utils";
import { confirmDialog } from "@/components/ui/confirm-dialog";

const PAGE_TILES: Array<{ id: PageTemplateId; title: string; detail: (photoCount: number) => string }> = [
  { id: "work_order", title: "Work order", detail: () => "Crew instructions" },
  {
    id: "photos",
    title: "Photo documentation",
    detail: (count) => (count > 0 ? `Pick from ${count} photo${count === 1 ? "" : "s"}` : "Add photos first"),
  },
  { id: "inspection", title: "Inspection", detail: () => "Findings + photos" },
  { id: "completion", title: "Closeout", detail: () => "Final walkthrough" },
  { id: "claim", title: "Claim packet", detail: () => "For the adjuster" },
  { id: "blank", title: "Blank", detail: () => "Start from scratch" },
];

const BILLS_PREVIEW = 3;

function Card({
  title,
  count,
  description,
  action,
  children,
  className,
}: {
  title: string;
  count?: number;
  description?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("flex min-w-0 flex-col rounded-[12px] border bg-card p-4", className)}>
      <div className="mb-3 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold">
            {title}
            {count != null ? <span className="ml-1.5 font-normal text-muted-foreground tabular-nums">{count}</span> : null}
          </h3>
          {description ? <p className="mt-0.5 text-xs text-muted-foreground">{description}</p> : null}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

function Tile({
  title,
  detail,
  onClick,
  disabled,
}: {
  title: string;
  detail: string;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="block min-w-0 rounded-[10px] border bg-background px-3 py-3 text-left transition-colors hover:bg-muted/60 disabled:cursor-default disabled:opacity-60 disabled:hover:bg-background"
    >
      <span className="block text-sm font-medium">{title}</span>
      <span className="mt-0.5 block text-xs text-muted-foreground">{detail}</span>
    </button>
  );
}

export function JobFilesTab({
  job,
  deleted,
  photoCount,
  reports,
  allowPages,
  pageCreating,
  onStartPage,
  onOpenPage,
  onSharePage,
  showBills,
  onOpenExpense,
}: {
  job: Job;
  deleted: boolean;
  photoCount: number;
  reports: PhotoReport[];
  allowPages: boolean;
  pageCreating: boolean;
  onStartPage: (template: PageTemplateId, layout: PhotoPageLayout) => void;
  onOpenPage: (id: string) => void;
  onSharePage: (id: string) => void;
  /** Vendor bills are a financials view; hide for roles that cannot see money. */
  showBills: boolean;
  onOpenExpense: (id: string) => void;
}) {
  const crm = useCrm();
  const [filter, setFilter] = useState<JobFilesFilter>("all");
  const [search, setSearch] = useState("");
  const [uploadTick, setUploadTick] = useState(0);

  const uploads = useMemo(() => (crm.jobFiles ?? []).filter((file) => file.jobId === job.id), [crm.jobFiles, job.id]);
  const orders = useMemo(
    () => (crm.eagleviewOrders ?? []).filter((order) => order.jobId === job.id),
    [crm.eagleviewOrders, job.id],
  );
  const expenses = useMemo(
    () => (showBills ? crm.expenses.filter((expense) => expense.jobId === job.id) : []),
    [crm.expenses, job.id, showBills],
  );

  const counts: Record<JobFilesFilter, number> = {
    measurements: orders.length,
    uploads: uploads.length,
    bills: expenses.length,
    pages: reports.length,
    all: orders.length + uploads.length + expenses.length + reports.length,
  };
  const filters = JOB_FILES_FILTERS.filter((item) => item.id !== "bills" || showBills);
  const show = (section: JobFilesFilter) => filter === "all" || filter === section;
  const visiblePages = reports.filter((page) => matchesSearch(search, page.title));

  return (
    <div className="@container space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Filter files">
          {filters.map((item) => {
            const active = filter === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setFilter(item.id)}
                className={cn(
                  "inline-flex h-7 items-center gap-1 rounded-full border px-2.5 text-xs font-medium transition-colors",
                  active
                    ? "border-foreground bg-foreground text-background"
                    : "border-border bg-card text-foreground hover:bg-muted/60",
                )}
              >
                {item.label}
                <span className={cn("tabular-nums", active ? "text-background/70" : "text-muted-foreground")}>
                  {counts[item.id]}
                </span>
              </button>
            );
          })}
        </div>
        <div className="ml-auto flex min-w-0 flex-1 items-center justify-end gap-2 @md:flex-none">
          <div className="relative w-full max-w-xs">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={showBills ? "Search files and vendors" : "Search files"}
              aria-label="Search files"
              className="h-8 bg-card pl-8 text-sm"
            />
          </div>
          <Button type="button" size="sm" className="h-8" disabled={deleted} onClick={() => {
            setFilter((current) => (current === "uploads" || current === "all" ? current : "all"));
            setUploadTick((value) => value + 1);
          }}>
            <Upload data-icon="inline-start" />
            Upload
          </Button>
        </div>
      </div>

      {show("measurements") ? (
        <div className="space-y-4">
          <JobMeasurementsSection jobId={job.id} disabled={deleted} />
          <details className="rounded-xl border bg-card px-4 py-3">
            <summary className="cursor-pointer text-sm font-medium">Order EagleView, trace, or upload a report</summary>
            <div className="pt-3">
              <RoofMeasurementsCard jobId={job.id} disabled={deleted} className="@container" />
            </div>
          </details>
        </div>
      ) : null}

      {show("pages") ? (
            <Card
              title="Pages you send out"
              count={filter === "pages" ? reports.length : undefined}
              description="Branded job documents — share a link or download a PDF."
              action={
                allowPages && !deleted ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="bg-card"
                    disabled={pageCreating}
                    onClick={() => onStartPage("blank", "four")}
                  >
                    <Plus data-icon="inline-start" />
                    Blank page
                  </Button>
                ) : null
              }
            >
              {allowPages && !deleted ? (
                <div className="grid gap-2 @sm:grid-cols-2 @xl:grid-cols-3">
                  {PAGE_TILES.map((tile) => (
                    <Tile
                      key={tile.id}
                      title={tile.title}
                      detail={tile.detail(photoCount)}
                      disabled={pageCreating}
                      onClick={() => onStartPage(tile.id, "four")}
                    />
                  ))}
                </div>
              ) : reports.length === 0 ? (
                <p className="text-sm text-muted-foreground">No pages on this job yet.</p>
              ) : null}
              {reports.length > 0 ? (
                visiblePages.length > 0 ? (
                  <ul className={cn("divide-y rounded-[10px] border", allowPages && !deleted && "mt-3")}>
                    {visiblePages.map((page) => {
                      const templateLabel =
                        PAGE_TEMPLATE_OPTIONS.find((option) => option.id === page.template)?.title ?? "Page";
                      return (
                        <li key={page.id} className="flex items-center gap-2 px-3 py-2">
                          <button type="button" onClick={() => onOpenPage(page.id)} className="min-w-0 flex-1 text-left">
                            <span className="block truncate text-sm font-medium hover:underline">
                              {page.title || "Untitled page"}
                            </span>
                            <span className="mt-0.5 block text-xs text-muted-foreground">
                              {templateLabel} · {page.pages.length} sheet{page.pages.length === 1 ? "" : "s"} ·{" "}
                              {formatDate(page.createdAt)}
                            </span>
                          </button>
                          <Button type="button" size="sm" variant="ghost" className="shrink-0" onClick={() => onSharePage(page.id)}>
                            Share
                          </Button>
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <p className="mt-3 text-sm text-muted-foreground">No pages match “{search.trim()}”.</p>
                )
              ) : null}
            </Card>
      ) : null}

      {show("uploads") ? <JobFilesPanel jobId={job.id} disabled={deleted} openPicker={uploadTick} search={search} /> : null}

      {show("bills") && showBills ? (
        <VendorBillsCard expenses={expenses} search={search} disabled={deleted} onOpenExpense={onOpenExpense} />
      ) : null}
    </div>
  );
}

function VendorBillsCard({
  expenses,
  search,
  disabled,
  onOpenExpense,
}: {
  expenses: Expense[];
  search: string;
  disabled: boolean;
  onOpenExpense: (id: string) => void;
}) {
  const crm = useCrm();
  const groups = useMemo(() => groupExpensesByVendor(expenses), [expenses]);
  const summary = qbSummary(expenses.map((expense) => expense.qbStatus));
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [merging, setMerging] = useState<string | null>(null);

  const visible = groups.filter(
    (group) =>
      matchesSearch(search, group.vendor) ||
      group.expenses.some((expense) => matchesSearch(search, expense.memo, expense.invoiceNumber, expense.number)),
  );
  // The first vendor opens by default so the card reads as a ledger, not a list of folders.
  const isOpen = (group: VendorGroup, index: number) => open[group.vendor] ?? (index === 0 && !search.trim());

  async function merge(group: VendorGroup) {
    if (disabled || !group.similarTo || merging) return;
    const target = group.similarTo;
    if (!(await confirmDialog(`Rename ${group.expenses.length} bill${group.expenses.length === 1 ? "" : "s"} from “${group.vendor}” to “${target}”?`))) {
      return;
    }
    setMerging(group.vendor);
    try {
      const results = await Promise.all(group.expenses.map((expense) => crm.updateExpense(expense.id, { vendor: target })));
      const moved = results.filter(Boolean).length;
      if (moved > 0) toast.success(`${moved} bill${moved === 1 ? "" : "s"} now filed under ${target}.`);
    } finally {
      setMerging(null);
    }
  }

  return (
    <Card
      title="Vendor bills & receipts"
      count={expenses.length}
      description="Synced with QuickBooks. Open a bill to see accounting comments — reply there, not on Approve."
      action={
        expenses.length > 0 ? (
          <Badge
            variant="outline"
            className={cn(
              "shrink-0 gap-1",
              summary.tone === "done" && "border-emerald-200 bg-emerald-50 text-emerald-800",
              summary.tone === "danger" && "border-destructive/30 bg-destructive/8 text-destructive",
              summary.tone === "quiet" && "text-muted-foreground",
            )}
          >
            {summary.tone === "done" ? <Check className="size-3" aria-hidden="true" /> : null}
            {summary.label}
          </Badge>
        ) : null
      }
    >
      {expenses.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nothing from accounting on this job yet.</p>
      ) : visible.length === 0 ? (
        <p className="text-sm text-muted-foreground">No vendors match “{search.trim()}”.</p>
      ) : (
        <div className="overflow-hidden rounded-[10px] border">
          <div className="grid grid-cols-[minmax(0,1fr)_4rem_6.5rem] gap-x-4 bg-muted/40 px-3 py-2 text-[11px] font-semibold tracking-[0.08em] text-muted-foreground uppercase @lg:grid-cols-[minmax(0,1fr)_4rem_7rem_9rem]">
            <span>Vendor</span>
            <span className="text-right @lg:text-left">Bills</span>
            <span className="text-right">Total</span>
            <span className="hidden @lg:block">QuickBooks</span>
          </div>
          <ul className="divide-y">
            {visible.map((group, index) => {
              const opened = isOpen(group, index);
              const showAll = expanded[group.vendor] ?? false;
              const rows = showAll ? group.expenses : group.expenses.slice(0, BILLS_PREVIEW);
              const hidden = group.expenses.length - rows.length;
              return (
                <li key={group.vendor}>
                  <div className="grid grid-cols-[minmax(0,1fr)_4rem_6.5rem] items-center gap-x-4 px-3 py-2 text-sm hover:bg-muted/30 @lg:grid-cols-[minmax(0,1fr)_4rem_7rem_9rem]">
                    <div className="flex min-w-0 items-center gap-1.5">
                      <button
                        type="button"
                        className="flex min-w-0 items-center gap-1.5 text-left font-medium"
                        aria-expanded={opened}
                        onClick={() => setOpen((current) => ({ ...current, [group.vendor]: !opened }))}
                      >
                        {opened ? (
                          <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                        ) : (
                          <ChevronRight className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                        )}
                        <span className="truncate">{group.vendor}</span>
                      </button>
                      {group.similarTo && !disabled ? (
                        <button
                          type="button"
                          disabled={merging === group.vendor}
                          onClick={() => void merge(group)}
                          title={`Looks like ${group.similarTo}. Click to file these bills under that name.`}
                          className="inline-flex shrink-0 items-center rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-900 hover:bg-amber-100 disabled:opacity-60"
                        >
                          Same vendor?&nbsp;<span className="underline underline-offset-2">Merge</span>
                        </button>
                      ) : null}
                    </div>
                    <span className="text-right tabular-nums @lg:text-left">{group.expenses.length}</span>
                    <span className="text-right font-medium tabular-nums">{formatCurrencyFull(group.total)}</span>
                    <span className="hidden items-center gap-1 text-xs text-muted-foreground @lg:flex">
                      {group.synced === group.expenses.length ? (
                        <Check className="size-3 text-emerald-700" aria-hidden="true" />
                      ) : null}
                      {group.synced} of {group.expenses.length} synced
                    </span>
                  </div>
                  {opened ? (
                    <ul className="border-t bg-muted/10">
                      {rows.map((expense) => (
                        <li key={expense.id}>
                          <button
                            type="button"
                            onClick={() => onOpenExpense(expense.id)}
                            className="grid w-full grid-cols-[minmax(0,1fr)_6.5rem_auto] items-center gap-x-4 py-2 pr-3 pl-9 text-left text-sm hover:bg-muted/40 @lg:grid-cols-[minmax(0,1fr)_7rem_9rem_auto]"
                          >
                            <span className="min-w-0">
                              <span className="block truncate text-foreground/90">
                                {expenseQbPayWith(expense.method, expense.account) === "credit_card" ? "Card charge" : "Vendor bill"}
                                {expense.invoiceNumber ? ` #${expense.invoiceNumber}` : ""}
                              </span>
                              <span className="block truncate text-xs text-muted-foreground">
                                {[formatDate(expense.incurredAt), expense.memo.trim() || null].filter(Boolean).join(" · ")}
                              </span>
                            </span>
                            <span className="text-right tabular-nums">{formatCurrencyFull(expense.amount)}</span>
                            <span className="hidden truncate text-xs text-muted-foreground @lg:block">
                              {expense.qbStatus === "entered" ? "In QuickBooks" : QB_SYNC_STATUS_LABELS[expense.qbStatus]}
                            </span>
                            <ChevronRight className="size-3.5 text-muted-foreground" aria-hidden="true" />
                          </button>
                        </li>
                      ))}
                      {group.expenses.length > BILLS_PREVIEW ? (
                        <li className="py-1.5 pl-9">
                          <button
                            type="button"
                            className="text-xs font-medium text-primary hover:underline"
                            onClick={() => setExpanded((current) => ({ ...current, [group.vendor]: !showAll }))}
                          >
                            {showAll ? "Show fewer" : `Show ${hidden} more`}
                          </button>
                        </li>
                      ) : null}
                    </ul>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </Card>
  );
}
