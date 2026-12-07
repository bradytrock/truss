"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { StatCard, SuiteCard, SuitePage, SuiteTitle } from "@/components/marketing/suite-ui";
import { Button } from "@/components/ui/button";
import { useCrm } from "@/lib/crm-store";
import { applyMarketingMerge, buildMarketingMerge } from "@/lib/marketing/merge";
import type { ReviewRequestRecord } from "@/lib/marketing/review-server";
import { REVIEW_ASK_TEMPLATE } from "@/lib/marketing/templates";

export default function MarketingReviewsPage() {
  const crm = useCrm();
  const reviewUrl =
    crm.googleLocations.find((location) => location.id === crm.effectiveStaff?.googleLocationId)?.reviewUrl ||
    crm.googleLocations.find((location) => location.isDefault)?.reviewUrl ||
    crm.googleLocations[0]?.reviewUrl ||
    "";
  const finished = crm.jobs.filter((job) => !job.deletedAt && job.status === "complete");
  const merge = buildMarketingMerge({
    company: crm.company,
    staff: crm.effectiveStaff,
    reviewUrl,
    origin: typeof window !== "undefined" ? window.location.origin : "",
  });
  const ask = applyMarketingMerge(REVIEW_ASK_TEMPLATE, merge);
  const [requests, setRequests] = useState<ReviewRequestRecord[]>([]);
  const [schemaReady, setSchemaReady] = useState(true);
  const [busyKey, setBusyKey] = useState("");

  async function reload() {
    try {
      const response = await fetch("/api/marketing/reviews");
      const payload = (await response.json()) as {
        requests?: ReviewRequestRecord[];
        schemaReady?: boolean;
      };
      setRequests(payload.requests ?? []);
      setSchemaReady(payload.schemaReady !== false);
    } catch {
      // local copy still works
    }
  }

  useEffect(() => {
    let cancelled = false;
    void fetch("/api/marketing/reviews")
      .then((response) => response.json())
      .then((payload: { requests?: ReviewRequestRecord[]; schemaReady?: boolean }) => {
        if (cancelled) return;
        setRequests(payload.requests ?? []);
        setSchemaReady(payload.schemaReady !== false);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  const askedJobIds = new Set(requests.filter((item) => item.status !== "failed").map((item) => item.jobId).filter(Boolean));
  const ready = finished.filter((job) => !askedJobIds.has(job.id));

  function copyAsk(jobId?: string) {
    const job = crm.jobs.find((item) => item.id === jobId);
    const contact = crm.contacts.find((item) => item.id === job?.primaryContactId);
    const text = applyMarketingMerge(
      REVIEW_ASK_TEMPLATE,
      buildMarketingMerge({
        company: crm.company,
        staff: crm.effectiveStaff,
        job,
        contact,
        reviewUrl,
        origin: window.location.origin,
      }),
    );
    void navigator.clipboard.writeText(text);
    toast.success("Ask copied");
    if (jobId) {
      void fetch("/api/marketing/reviews", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          jobId,
          contactId: contact?.id || null,
          channel: "copy",
          reviewUrl,
          message: text,
        }),
      }).then(() => reload()).catch(() => undefined);
    }
  }

  async function sendAsk(jobId: string, channel: "sms" | "email") {
    const job = crm.jobs.find((item) => item.id === jobId);
    const contact = crm.contacts.find((item) => item.id === job?.primaryContactId);
    if (!reviewUrl) {
      toast.error("Add a Google review URL under Settings → Locations.");
      return;
    }
    setBusyKey(`${jobId}:${channel}`);
    try {
      const response = await fetch("/api/marketing/reviews", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          jobId,
          contactId: contact?.id || null,
          channel,
          reviewUrl,
        }),
      });
      const payload = (await response.json()) as { error?: string; mocked?: boolean };
      if (!response.ok) throw new Error(payload.error || "Could not send.");
      toast.success(payload.mocked ? "Ask recorded (provider mocked)" : channel === "sms" ? "Text sent" : "Email sent");
      await reload();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not send.");
    } finally {
      setBusyKey("");
    }
  }

  return (
    <SuitePage>
      <SuiteTitle title="Reviews" description="Ask every finished job for a review while the crew is fresh in their mind." />
      {!schemaReady ? (
        <SuiteCard className="p-4 text-sm text-amber-800">
          Apply migration <code>20261207216000_marketing_social_drips.sql</code> to keep a durable log of review asks.
        </SuiteCard>
      ) : null}
      <div className="grid gap-3 lg:grid-cols-[220px_repeat(3,minmax(0,1fr))]">
        <SuiteCard className="p-4">
          <p className="font-heading text-5xl font-medium">{requests.filter((item) => item.status !== "failed").length || "—"}</p>
          <p className="mt-2 text-xs text-[#6f6a64]">Review asks sent from Marketing. Google star rating still comes from the listing itself.</p>
        </SuiteCard>
        <StatCard label="Finished jobs" value={String(finished.length)} hint="Ready to ask" />
        <StatCard label="Review link" value={reviewUrl ? "On" : "Missing"} hint={reviewUrl ? "Google review URL is set" : "Add one in Settings → Locations"} />
        <StatCard label="Still to ask" value={String(ready.length)} hint="Completed jobs without a logged ask" />
      </div>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
        <SuiteCard className="p-4">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-medium">Ready to ask</h2>
            <Button type="button" size="sm" disabled={ready.length === 0} onClick={() => copyAsk(ready[0]?.id)}>
              Copy first
            </Button>
          </div>
          {ready.length === 0 ? (
            <p className="text-sm text-[#6f6a64]">
              {finished.length === 0
                ? "No completed jobs yet. The ask is ready for the first one that closes."
                : "Every completed job already has a logged ask."}
            </p>
          ) : (
            <ul className="divide-y divide-[#f0eeeb]">
              {ready.slice(0, 12).map((job) => {
                const contact = crm.contacts.find((item) => item.id === job.primaryContactId);
                return (
                  <li key={job.id} className="flex flex-wrap items-center gap-3 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="font-medium">{contact?.name || job.name}</p>
                      <p className="text-xs text-[#8a8680]">{job.street || job.location} · {job.code}</p>
                    </div>
                    <Button type="button" size="sm" variant="outline" disabled={busyKey === `${job.id}:sms`} onClick={() => void sendAsk(job.id, "sms")}>
                      Text
                    </Button>
                    <Button type="button" size="sm" variant="outline" disabled={busyKey === `${job.id}:email`} onClick={() => void sendAsk(job.id, "email")}>
                      Email
                    </Button>
                    <Button type="button" size="sm" variant="outline" onClick={() => copyAsk(job.id)}>
                      Copy
                    </Button>
                  </li>
                );
              })}
            </ul>
          )}
        </SuiteCard>
        <SuiteCard className="p-4">
          <h2 className="font-medium">The ask</h2>
          <div className="mt-3 rounded-xl bg-[#f6f4f1] p-3 text-sm leading-relaxed">{ask}</div>
          <p className="mt-3 text-sm text-[#6f6a64]">
            For an automatic ask two days after complete, use a CRM automation with the review URL merge field — or enroll the Review ask drip.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button nativeButton={false} variant="outline" render={<Link href="/marketing/automations" />}>
              Open automations
            </Button>
            <Button nativeButton={false} variant="outline" render={<Link href="/marketing/drips" />}>
              Review drip
            </Button>
          </div>
          {!reviewUrl ? <p className="mt-2 text-xs text-[#8a8680]">Add a Google review URL so the link in the ask is real.</p> : null}
        </SuiteCard>
      </div>
      {requests.length > 0 ? (
        <SuiteCard className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-[10px] tracking-[0.12em] text-[#8a8680] uppercase">
              <tr>
                <th className="px-4 py-3">When</th>
                <th className="px-4 py-3">Channel</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">By</th>
              </tr>
            </thead>
            <tbody>
              {requests.slice(0, 20).map((item) => (
                <tr key={item.id} className="border-t border-[#f0eeeb]">
                  <td className="px-4 py-3">{item.createdAt ? new Date(item.createdAt).toLocaleString() : "—"}</td>
                  <td className="px-4 py-3 capitalize">{item.channel}</td>
                  <td className="px-4 py-3">{item.status}{item.error ? ` · ${item.error}` : ""}</td>
                  <td className="px-4 py-3">{item.sentByName}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </SuiteCard>
      ) : null}
    </SuitePage>
  );
}
