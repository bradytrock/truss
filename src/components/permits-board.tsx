"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { PermitDetailDialog, PermitStatusPill } from "@/components/job-permits";
import { EmptyState, PageHeader } from "@/components/page-chrome";
import { Input } from "@/components/ui/input";
import { useCrm } from "@/lib/crm-store";
import { formatDate } from "@/lib/format";
import { jobRecordHref } from "@/lib/job-record";
import {
  PERMIT_STATUS_LABELS,
  PERMIT_STATUSES,
  PERMIT_TYPE_LABELS,
  isExpiringSoon,
  permitBlocksJobCloseout,
  utcDay,
  type PermitStatus,
} from "@/lib/permits";
import { usePermits } from "@/lib/permits-client";

const selectClass = "h-8 rounded-md border border-input bg-card px-2.5 text-sm";

export function PermitsBoard() {
  const crm = useCrm();
  const params = useSearchParams();
  const focus = params.get("permit");
  const { permits, loading, error, reload } = usePermits();
  const [filter, setFilter] = useState<PermitStatus | "open" | "expiring">("open");
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(focus);
  const today = utcDay();

  const rows = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return permits.filter((permit) => {
      if (filter === "expiring") {
        if (!isExpiringSoon({ expiresOn: permit.expiresOn, status: permit.status, today })) return false;
      } else if (filter === "open") {
        if (!permitBlocksJobCloseout(permit.status)) return false;
      } else if (permit.status !== filter) {
        return false;
      }
      if (!needle) return true;
      const job = crm.jobs.find((item) => item.id === permit.jobId);
      const assignee = crm.staff.find((member) => member.id === permit.assigneeStaffId)?.name ?? "";
      const haystack = [permit.number, permit.permitNumber, permit.jurisdiction, job?.code, job?.name, assignee]
        .join(" ")
        .toLowerCase();
      return haystack.includes(needle);
    });
  }, [crm.jobs, crm.staff, filter, permits, query, today]);

  const selected = permits.find((permit) => permit.id === (selectedId || focus)) ?? null;
  const selectedJob = selected ? crm.jobs.find((job) => job.id === selected.jobId) : undefined;

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Work"
        title="Permits"
        description="Office queue for building permits. Expiring soon is the next 30 days. A job cannot be completed while a permit is still open."
      />
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <select className={selectClass} value={filter} onChange={(event) => setFilter(event.target.value as PermitStatus | "open" | "expiring")}>
          <option value="open">Open</option>
          <option value="expiring">Expiring soon</option>
          {PERMIT_STATUSES.map((status) => (
            <option key={status} value={status}>
              {PERMIT_STATUS_LABELS[status]}
            </option>
          ))}
        </select>
        <Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search number, job, jurisdiction" className="sm:max-w-xs" />
      </div>
      {loading ? (
        <p className="text-sm text-muted-foreground">Loading permits…</p>
      ) : rows.length === 0 ? (
        <EmptyState title="No permits in this view" description="Request a permit from a job. It lands here as Requested, assigned to office staff." />
      ) : (
        <ul className="divide-y rounded-xl border bg-card">
          {rows.map((permit) => {
            const job = crm.jobs.find((item) => item.id === permit.jobId);
            const assignee = crm.staff.find((member) => member.id === permit.assigneeStaffId);
            return (
              <li key={permit.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 text-sm">
                <button type="button" className="font-medium hover:underline" onClick={() => setSelectedId(permit.id)}>
                  {permit.number}
                </button>
                <PermitStatusPill status={permit.status} />
                <span className="text-muted-foreground">{PERMIT_TYPE_LABELS[permit.type]}</span>
                <span>{permit.jurisdiction || "Jurisdiction not set"}</span>
                {job ? (
                  <Link className="underline" href={jobRecordHref(job.id)}>
                    {job.code || job.name}
                  </Link>
                ) : null}
                <span className="text-muted-foreground">{assignee?.name || "Unassigned"}</span>
                {permit.expiresOn ? <span className="text-muted-foreground">Expires {formatDate(permit.expiresOn)}</span> : null}
                {permit.neededBy ? <span className="text-muted-foreground">Needed {formatDate(permit.neededBy)}</span> : null}
              </li>
            );
          })}
        </ul>
      )}
      <PermitDetailDialog
        permit={selected}
        jobLabel={selectedJob ? `${selectedJob.code} ${selectedJob.name}`.trim() : "Job"}
        open={Boolean(selected)}
        onOpenChange={(next) => {
          if (!next) setSelectedId(null);
        }}
        onSaved={() => void reload()}
      />
    </div>
  );
}
