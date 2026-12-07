"use client";

import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { SuiteCard, SuitePage, SuiteTitle } from "@/components/marketing/suite-ui";
import { Button } from "@/components/ui/button";
import { useCrm } from "@/lib/crm-store";
import { applyMarketingMerge, buildMarketingMerge } from "@/lib/marketing/merge";
import type { DripSequenceRecord } from "@/lib/marketing/drip-server";
import { useMarketing } from "@/lib/marketing/store";

export default function MarketingDripsPage() {
  const crm = useCrm();
  const marketing = useMarketing();
  const [sequences, setSequences] = useState<DripSequenceRecord[]>([]);
  const [schemaReady, setSchemaReady] = useState(true);
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState("");
  const [enrolling, setEnrolling] = useState(false);

  const merge = buildMarketingMerge({
    company: crm.company,
    staff: crm.effectiveStaff,
    origin: typeof window !== "undefined" ? window.location.origin : "",
  });

  async function reload() {
    setLoading(true);
    try {
      const response = await fetch("/api/marketing/drips");
      const payload = (await response.json()) as {
        sequences?: DripSequenceRecord[];
        schemaReady?: boolean;
        error?: string;
      };
      if (!response.ok) throw new Error(payload.error || "Could not load drips.");
      setSequences(payload.sequences ?? []);
      setSchemaReady(payload.schemaReady !== false);
      setSelectedId((current) => current || payload.sequences?.[0]?.id || "");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not load drips.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let cancelled = false;
    void fetch("/api/marketing/drips")
      .then((response) => response.json())
      .then((payload: { sequences?: DripSequenceRecord[]; schemaReady?: boolean }) => {
        if (cancelled) return;
        setSequences(payload.sequences ?? []);
        setSchemaReady(payload.schemaReady !== false);
        setSelectedId((current) => current || payload.sequences?.[0]?.id || "");
        setLoading(false);
      })
      .catch(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const selected = sequences.find((item) => item.id === selectedId) ?? sequences[0] ?? null;

  const enrollCandidates = useMemo(() => {
    if (!selected) return [];
    if (selected.audience === "realtor") {
      return crm.contacts.filter((contact) => contact.isReferralPartner && (contact.email || contact.phone));
    }
    return crm.contacts.filter((contact) => !contact.isReferralPartner && (contact.email || contact.phone));
  }, [crm.contacts, selected]);

  async function toggleActive(sequence: DripSequenceRecord) {
    const response = await fetch("/api/marketing/drips", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "toggle", sequenceId: sequence.id, active: !sequence.active }),
    });
    const payload = (await response.json()) as { error?: string };
    if (!response.ok) {
      toast.error(payload.error || "Could not update the drip.");
      return;
    }
    toast.success(sequence.active ? "Paused" : "Activated");
    await reload();
  }

  async function enrollFirstFive() {
    if (!selected) return;
    const contactIds = enrollCandidates.slice(0, 5).map((contact) => contact.id);
    if (!contactIds.length) {
      toast.error("No contacts match this audience yet.");
      return;
    }
    setEnrolling(true);
    try {
      const response = await fetch("/api/marketing/drips", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "enroll", sequenceId: selected.id, contactIds }),
      });
      const payload = (await response.json()) as { error?: string; enrolled?: number };
      if (!response.ok) throw new Error(payload.error || "Could not enroll.");
      toast.success(`Enrolled ${payload.enrolled ?? contactIds.length}. Cron sends the next due step.`);
      await reload();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not enroll.");
    } finally {
      setEnrolling(false);
    }
  }

  return (
    <SuitePage>
      <SuiteTitle
        title="Email & SMS drips"
        description="Reusable sequences for BD follow-ups, storm check-ins, reviews, and referrals. Unsubscribed emails are skipped automatically."
      />
      {!schemaReady ? (
        <SuiteCard className="p-4 text-sm text-amber-800">
          Apply migration <code>20261207010000_marketing_social_drips.sql</code> to enroll contacts and send steps on a schedule.
        </SuiteCard>
      ) : null}
      <div className="grid gap-4 lg:grid-cols-[280px_minmax(0,1fr)]">
        <div className="space-y-2">
          {(sequences.length ? sequences : marketing.drips.map((drip) => ({
            id: drip.id,
            name: drip.name,
            audience: drip.audience,
            active: false,
            steps: [{ id: drip.id, stepOrder: 0, delayDays: 0, channel: drip.channel, subject: drip.subject, body: drip.body }],
            enrollmentCount: 0,
            createdAt: drip.createdAt,
          }))).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setSelectedId(item.id)}
              className={`w-full rounded-xl border px-3 py-3 text-left ${item.id === selected?.id ? "border-[#1c1b1a] bg-white" : "border-[#e7e4df] bg-white/70"}`}
            >
              <span className="flex items-center justify-between gap-2">
                <span className="font-medium">{item.name}</span>
                <span className={`text-[10px] tracking-wide uppercase ${item.active ? "text-emerald-700" : "text-[#8a8680]"}`}>
                  {item.active ? "On" : "Off"}
                </span>
              </span>
              <span className="mt-1 block text-xs text-[#6f6a64]">
                {item.audience} · {item.enrollmentCount} active
              </span>
            </button>
          ))}
          {loading ? <p className="px-1 text-xs text-[#8a8680]">Loading sequences…</p> : null}
        </div>
        {selected ? (
          <SuiteCard className="space-y-4 p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="font-heading text-2xl font-medium">{selected.name}</h2>
                <p className="mt-1 text-sm text-[#6f6a64]">
                  {selected.audience} · {selected.steps.length} step{selected.steps.length === 1 ? "" : "s"} · {enrollCandidates.length} contacts match
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button type="button" size="sm" variant="outline" onClick={() => void toggleActive(selected)}>
                  {selected.active ? "Pause" : "Activate"}
                </Button>
                <Button type="button" size="sm" disabled={enrolling || !schemaReady} onClick={() => void enrollFirstFive()}>
                  Enroll 5
                </Button>
              </div>
            </div>
            <div className="space-y-3">
              {selected.steps.map((step) => {
                const body = applyMarketingMerge(step.body, merge);
                const subject = applyMarketingMerge(step.subject, merge);
                return (
                  <div key={step.id || `${selected.id}-${step.stepOrder}`} className="rounded-lg border border-[#eceae6] p-3">
                    <p className="text-[10px] tracking-[0.14em] text-[#8a8680] uppercase">
                      Step {step.stepOrder + 1} · {step.channel} · wait {step.delayDays}d
                    </p>
                    {subject ? <p className="mt-2 text-sm font-medium">{subject}</p> : null}
                    <p className="mt-1 text-sm whitespace-pre-wrap text-[#6f6a64]">{body}</p>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="mt-3"
                      onClick={() => {
                        void navigator.clipboard.writeText(subject ? `${subject}\n\n${body}` : body);
                        toast.success("Copied");
                      }}
                    >
                      Copy
                    </Button>
                  </div>
                );
              })}
            </div>
            <p className="text-xs text-[#8a8680]">
              Email steps skip anyone on the unsubscribe list. SMS uses the office Photon line. Due steps run on <code>/api/cron/marketing</code>.
            </p>
          </SuiteCard>
        ) : null}
      </div>
    </SuitePage>
  );
}
