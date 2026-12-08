"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { EmptyState, ErrorBanner, LoadingScreen, PageHeader } from "@/components/page-chrome";
import { useCrm } from "@/lib/crm-store";
import { formatMoney } from "@/lib/format";
import type { AnalyticsBucket, ScopeAnalytics } from "@/lib/scope-review/analytics";
import { canViewInsurance } from "@/lib/visibility";

function rate(value: number | null) {
  return value == null ? "—" : `${Math.round(value * 100)}%`;
}

function Table({ title, rows, name }: { title: string; rows: AnalyticsBucket[]; name: string }) {
  return (
    <section className="space-y-2">
      <h2 className="text-sm font-medium">{title}</h2>
      {rows.length === 0 ? <p className="text-sm text-muted-foreground">Nothing decided yet.</p> : (
        <div className="overflow-x-auto rounded-xl border">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
              <tr>
                <th className="px-3 py-2 font-medium">{name}</th>
                <th className="px-3 py-2 font-medium">Requested</th>
                <th className="px-3 py-2 font-medium">Approved $</th>
                <th className="px-3 py-2 font-medium">Recovered</th>
                <th className="px-3 py-2 font-medium">Approved</th>
                <th className="px-3 py-2 font-medium">Partial</th>
                <th className="px-3 py-2 font-medium">Outstanding</th>
                <th className="px-3 py-2 font-medium">Rate</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.key} className="border-t">
                  <td className="px-3 py-2">{row.key}</td>
                  <td className="px-3 py-2">{formatMoney(row.requested)}</td>
                  <td className="px-3 py-2">{formatMoney(row.approved)}</td>
                  <td className="px-3 py-2">{formatMoney(row.recovered)}</td>
                  <td className="px-3 py-2">{row.approvedCount}</td>
                  <td className="px-3 py-2">{row.partialCount}</td>
                  <td className="px-3 py-2">{row.outstandingCount}</td>
                  <td className="px-3 py-2">{rate(row.approvalRate)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export default function InsuranceAnalyticsPage() {
  const crm = useCrm();
  const [data, setData] = useState<ScopeAnalytics | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      const response = await fetch("/api/insurance/analytics");
      const body = (await response.json().catch(() => ({}))) as ScopeAnalytics & { error?: string };
      if (!response.ok) {
        setError(body.error || "Could not load analytics.");
        return;
      }
      setData(body);
    })();
  }, []);

  if (!crm.hydrated) return <LoadingScreen />;
  if (!canViewInsurance(crm.effectiveStaff?.role)) {
    return <EmptyState title="Insurance stays with the office" description="Scope analytics follow the same seats as claims." />;
  }

  const jobs = new Map((crm.jobs ?? []).map((job) => [job.id, job.name || job.code]));
  const claims = data?.byClaim.map((row) => ({ ...row, key: jobs.get(row.key) || row.key })) ?? [];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Claims"
        title="Scope analytics"
        description="Approval rate by carrier, adjuster, and line, plus dollars requested, approved, and recovered. A line counts as decided after a revised carrier scope is compared."
        actions={
          <Link href="/insurance" className="text-sm font-medium text-primary hover:underline">
            All claims
          </Link>
        }
      />
      {error ? <ErrorBanner message={error} /> : null}
      {!data && !error ? <p className="text-sm text-muted-foreground">Loading…</p> : null}
      {data ? (
        <>
          <p className="text-sm">
            Requested {formatMoney(data.totals.requested)} · Approved {formatMoney(data.totals.approved)} · Recovered {formatMoney(data.totals.recovered)} · Approval rate {rate(data.totals.approvalRate)}
          </p>
          <Table title="By carrier" name="Carrier" rows={data.byCarrier} />
          <Table title="By adjuster" name="Adjuster" rows={data.byAdjuster} />
          <Table title="By rep" name="Rep" rows={data.byRep} />
          <Table title="By line" name="Line" rows={data.byLineType} />
          <Table
            title="By carrier and line"
            name="Carrier and line"
            rows={data.byCarrierLine.map((row) => ({ ...row, key: `${row.carrier} · ${row.lineLabel}` }))}
          />
          <Table title="By claim" name="Job" rows={claims} />
        </>
      ) : null}
    </div>
  );
}
