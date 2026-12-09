"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { EmptyState, ErrorBanner, LoadingScreen, PageHeader } from "@/components/page-chrome";
import { useCrm } from "@/lib/crm-store";
import { formatCurrencyFull, formatDate } from "@/lib/format";
import { jobRecordHref } from "@/lib/job-record";
import {
  LIEN_DATE_DISCLAIMER,
  LIEN_STATUSES,
  LIEN_STATUS_LABELS,
  buildLienTrackerRows,
  isoDateFromLocalDate,
  lienUrgencyLabel,
  type LienListFilter,
} from "@/lib/liens";
import { canViewLiens } from "@/lib/visibility";
import { cn } from "@/lib/utils";

const FILTERS: { value: LienListFilter; label: string }[] = [
  { value: "open", label: "Open" },
  { value: "attention", label: "Needs attention" },
  { value: "all", label: "All" },
  ...LIEN_STATUSES.map((status) => ({ value: status, label: LIEN_STATUS_LABELS[status] })),
];

export default function LiensPage() {
  const crm = useCrm();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<LienListFilter>("open");
  const today = isoDateFromLocalDate(new Date());

  const rows = useMemo(
    () =>
      buildLienTrackerRows({
        liens: crm.jobLiens ?? [],
        jobs: crm.jobs.map((job) => ({
          id: job.id,
          name: job.name,
          code: job.code,
          location: job.location,
        })),
        filter,
        today,
        query,
      }),
    [crm.jobLiens, crm.jobs, filter, query, today],
  );

  const overdue = rows.filter((row) => row.urgency === "overdue").length;
  const dueSoon = rows.filter((row) => row.urgency === "due_soon").length;
  const owed = rows.reduce((sum, row) => sum + (row.lien.amountOwed || 0), 0);

  if (!crm.hydrated) return <LoadingScreen />;
  if (!canViewLiens(crm.effectiveStaff?.role)) {
    return (
      <EmptyState
        title="Liens stay with the office"
        description="Business development tracks the lead and the sold job. Lien deadlines stay with ops."
        action={
          <Link href="/jobs" className="text-sm font-medium text-primary hover:underline">
            Back to jobs
          </Link>
        }
      />
    );
  }

  return (
    <div className="space-y-5">
      {crm.hydrateError ? <ErrorBanner message={crm.hydrateError} onRetry={() => void crm.reload()} /> : null}
      <PageHeader
        eyebrow="Money"
        title="Lien tracker"
        description="Open mechanic's and materialman's lien files, nearest deadline first. Nothing is emailed or texted from this desk."
        actions={
          <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
            <Input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search jobs"
              className="sm:w-56"
            />
            <Select
              value={filter}
              onValueChange={(value) => {
                if (value) setFilter(value as LienListFilter);
              }}
              items={FILTERS}
            >
              <SelectTrigger className="sm:w-52">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {FILTERS.map((item) => (
                  <SelectItem key={item.value} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        }
      />

      <p className="text-sm text-muted-foreground">
        {rows.length} file{rows.length === 1 ? "" : "s"}
        {overdue ? ` · ${overdue} overdue` : ""}
        {dueSoon ? ` · ${dueSoon} due within 14 days` : ""}
        {` · ${formatCurrencyFull(owed)} owed`}
      </p>
      <p className="text-xs text-muted-foreground">{LIEN_DATE_DISCLAIMER}</p>

      {rows.length === 0 ? (
        <EmptyState
          title={filter === "open" ? "No open lien files" : "No lien files match"}
          description="Open a job, choose Liens, and start tracking the furnished dates and deadline."
        />
      ) : (
        <div className="overflow-x-auto rounded-md border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Job</TableHead>
                <TableHead>Owner</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Deadline</TableHead>
                <TableHead className="text-right">Owed</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => {
                const label = lienUrgencyLabel(row.lien, today);
                return (
                  <TableRow
                    key={row.lien.id}
                    className={cn(
                      row.urgency === "overdue" && "bg-destructive/10",
                      row.urgency === "due_soon" && "bg-amber-500/10",
                    )}
                  >
                    <TableCell>
                      <Link
                        href={jobRecordHref(row.lien.jobId, { tab: "liens" })}
                        className="font-medium hover:underline"
                      >
                        {row.job?.name ?? "Job"}
                      </Link>
                      <p className="text-xs text-muted-foreground">
                        {[row.job?.code, row.lien.propertyAddress || row.job?.location].filter(Boolean).join(" · ")}
                      </p>
                    </TableCell>
                    <TableCell>{row.lien.ownerName || "—"}</TableCell>
                    <TableCell>{LIEN_STATUS_LABELS[row.lien.status]}</TableCell>
                    <TableCell>
                      <p>{(row.deadline ?? row.lien.lienFilingDeadline) ? formatDate(row.deadline ?? row.lien.lienFilingDeadline) : "—"}</p>
                      {label ? (
                        <p
                          className={cn(
                            "text-xs",
                            row.urgency === "overdue" ? "text-destructive" : "text-amber-800 dark:text-amber-200",
                          )}
                        >
                          {label}
                        </p>
                      ) : (
                        <p className="text-xs text-muted-foreground">{row.lien.state}</p>
                      )}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatCurrencyFull(row.lien.amountOwed)}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}
