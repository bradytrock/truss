"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { siteFieldsFromRecord } from "@/lib/contacts";
import { useCrm } from "@/lib/crm-store";
import type { EagleviewOrder } from "@/lib/eagleview";
import { formatJobSite } from "@/lib/leads";
import { workMarket } from "@/lib/market";
import { estimateNeedsJob } from "@/lib/estimate-job-gate";
import { canCreateEstimates } from "@/lib/visibility";

export type StartEstimateInput = {
  jobId?: string | null;
  opportunityId?: string | null;
  contactId?: string | null;
  clientId?: string | null;
  templateId?: string | null;
};

export type StartEstimateChoices = {
  templateId: string | null;
  contractTypeId: string | null;
  useMeasurements: boolean;
  /** The job this estimate belongs to. Required. */
  jobId: string | null;
  opportunityId?: string | null;
  contactId?: string | null;
  clientId?: string | null;
};

function asUuid(value: string | null | undefined) {
  const id = value?.trim() ?? "";
  return id && id !== "none" ? id : null;
}

/** Full document navigation — soft router.push often fails in Cursor's preview iframe. */
export function openEstimatePage(estimateId: string) {
  const path = `/estimates/${estimateId}`;
  if (typeof window !== "undefined") {
    window.location.assign(path);
  }
}

function readyMeasurementOrder(
  orders: EagleviewOrder[] | undefined,
  jobId: string | null,
): EagleviewOrder | null {
  if (!jobId) return null;
  return (
    [...(orders ?? [])]
      .filter(
        (order) =>
          order.jobId === jobId &&
          order.status === "ready" &&
          order.totalSquares != null &&
          Number.isFinite(order.totalSquares),
      )
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0] ?? null
  );
}

async function applyMeasurementsToEstimate(orderId: string, estimateId: string) {
  const response = await fetch("/api/eagleview/apply", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ orderId, estimateId, includeWaste: true }),
  });
  const data = (await response.json().catch(() => null)) as {
    error?: string;
    quantity?: number;
    updatedLineIds?: string[];
  } | null;
  if (!response.ok) {
    throw new Error(data?.error || "Could not apply EagleView measurements.");
  }
  return data;
}

export function useStartEstimate() {
  const crm = useCrm();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<StartEstimateInput>({});
  const [pending, setPending] = useState(false);
  const inflight = useRef(false);
  const allowed = canCreateEstimates(crm.effectiveStaff?.role ?? crm.viewer?.role);

  const measurementOrder = useMemo(
    () => readyMeasurementOrder(crm.eagleviewOrders, asUuid(draft.jobId)),
    [crm.eagleviewOrders, draft.jobId],
  );

  const prompt = useCallback((input: StartEstimateInput = {}) => {
    if (!allowed || inflight.current) return;
    setDraft(input);
    setOpen(true);
  }, [allowed]);

  const attachJob = useCallback((input: StartEstimateInput) => {
    setDraft((current) => ({
      ...current,
      jobId: input.jobId ?? null,
      opportunityId: input.opportunityId ?? null,
      contactId: input.contactId ?? null,
      clientId: input.clientId ?? null,
    }));
  }, []);

  const confirm = useCallback(
    async (choices: StartEstimateChoices) => {
      if (!allowed || inflight.current) return;
      const jobId = asUuid(choices.jobId) ?? asUuid(draft.jobId);
      if (estimateNeedsJob(jobId)) {
        toast.error("Pick a job or create a seed before writing an estimate.");
        return;
      }
      inflight.current = true;
      setPending(true);
      try {
        const job = crm.jobs.find((item) => item.id === jobId);
        const opportunityId =
          asUuid(choices.opportunityId) ?? asUuid(draft.opportunityId) ?? asUuid(job?.opportunityId);
        const opportunity = opportunityId
          ? crm.opportunities.find((item) => item.id === opportunityId)
          : undefined;
        const templateId = asUuid(choices.templateId);
        const template = templateId
          ? crm.estimateTemplates.find((item) => item.id === templateId)
          : undefined;
        const site = siteFieldsFromRecord(job ?? opportunity);
        const name =
          formatJobSite(site) || job?.name || opportunity?.name || template?.name || "Untitled proposal";
        const estimate = await crm.addEstimate({
          name,
          clientId:
            asUuid(choices.clientId) ??
            asUuid(draft.clientId) ??
            asUuid(job?.clientId) ??
            asUuid(opportunity?.clientId),
          opportunityId,
          jobId,
          contactId:
            asUuid(choices.contactId) ??
            asUuid(draft.contactId) ??
            asUuid(job?.primaryContactId) ??
            asUuid(opportunity?.primaryContactId),
          street: site.street,
          city: site.city,
          state: site.state,
          postalCode: site.postalCode,
          market: template?.market ?? workMarket(job, opportunity),
          templateId,
          contractTypeId: asUuid(choices.contractTypeId),
          notes: template?.notes ?? "",
        });

        const order = choices.useMeasurements
          ? readyMeasurementOrder(crm.eagleviewOrders, jobId ?? estimate.jobId)
          : null;
        if (order) {
          try {
            const applied = await applyMeasurementsToEstimate(order.id, estimate.id);
            const lineCount = applied?.updatedLineIds?.length ?? 0;
            toast.success(
              lineCount > 1
                ? `Created ${estimate.number} and applied measurements to ${lineCount} lines.`
                : `Created ${estimate.number} and applied ${applied?.quantity ?? order.totalSquares} squares.`,
            );
          } catch (error) {
            toast.message(
              error instanceof Error
                ? `${estimate.number} created. ${error.message}`
                : `${estimate.number} created. Measurements were not applied.`,
            );
          }
        }

        setOpen(false);
        openEstimatePage(estimate.id);
      } catch {
        // Store already toasted.
        inflight.current = false;
        setPending(false);
      }
      // Keep pending true on success — full navigation unloads this page.
    },
    [allowed, crm, draft],
  );

  return {
    /** Opens the job gate, then the template / measurements step. */
    prompt,
    /** Alias for older call sites. */
    start: prompt,
    /** Remember the job chosen in the dialog so measurements can load. */
    attachJob,
    confirm,
    pending,
    open,
    setOpen,
    draft,
    measurementOrder,
  };
}
