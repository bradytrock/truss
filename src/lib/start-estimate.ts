"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { siteFieldsFromRecord } from "@/lib/contacts";
import { useCrm } from "@/lib/crm-store";
import type { EagleviewOrder } from "@/lib/eagleview";
import { formatJobSite } from "@/lib/leads";
import { workMarket } from "@/lib/market";
import { appliedMeasurementEstimateId } from "@/lib/estimate-measurement-prompt";
import { estimateNeedsJob } from "@/lib/estimate-job-gate";
import {
  loadRemoteRoofReport,
  preferRoofReport,
  readLocalRoofReport,
  type StoredRoofReport,
} from "@/lib/roof-measure-store";
import { roofReportIsReadyToApply } from "@/lib/roof-measure-apply";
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
  /**
   * Estimate that should receive measurements when `useMeasurements` is set.
   * Null, blank, or the new-estimate sentinel applies them to the estimate just created.
   */
  measurementEstimateId?: string | null;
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

async function applyEagleviewToEstimate(orderId: string, estimateId: string) {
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

async function applyRoofReportToEstimate(jobId: string, estimateId: string) {
  const response = await fetch("/api/roof-measure/apply", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jobId, estimateId, includeWaste: true }),
  });
  const data = (await response.json().catch(() => null)) as {
    error?: string;
    quantity?: number;
    updatedLineIds?: string[];
  } | null;
  if (!response.ok) {
    throw new Error(data?.error || "Could not apply roof measurements.");
  }
  return data;
}

function readyRoofReport(report: StoredRoofReport | null) {
  if (!report || report.status !== "ready") return null;
  return roofReportIsReadyToApply({
    status: report.status,
    drawing: report.drawing,
    imagePath: report.imagePath,
  })
    ? report
    : null;
}

export function useStartEstimate() {
  const crm = useCrm();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<StartEstimateInput>({});
  const [pending, setPending] = useState(false);
  const [roofReport, setRoofReport] = useState<StoredRoofReport | null>(null);
  const inflight = useRef(false);
  const allowed = canCreateEstimates(crm.effectiveStaff?.role ?? crm.viewer?.role);

  const jobId = asUuid(draft.jobId);
  const measurementOrder = useMemo(
    () => readyMeasurementOrder(crm.eagleviewOrders, jobId),
    [crm.eagleviewOrders, jobId],
  );
  const readyTrace = useMemo(() => readyRoofReport(roofReport), [roofReport]);
  const hasMeasurements = Boolean(measurementOrder || readyTrace);

  useEffect(() => {
    let cancelled = false;
    if (!jobId || !open) return;
    void (async () => {
      const local = readLocalRoofReport(jobId);
      if (cancelled) return;
      setRoofReport(local);
      try {
        const remote = await loadRemoteRoofReport(jobId);
        if (cancelled || !remote.ok) return;
        setRoofReport(preferRoofReport(local, remote.report));
      } catch {
        // Browser copy is enough when remote is unavailable.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [jobId, open]);

  useEffect(() => {
    if (open && jobId) return;
    if (roofReport == null) return;
    queueMicrotask(() => setRoofReport(null));
  }, [open, jobId, roofReport]);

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
      const nextJobId = asUuid(choices.jobId) ?? asUuid(draft.jobId);
      if (estimateNeedsJob(nextJobId)) {
        toast.error("Pick a job or create a seed before writing an estimate.");
        return;
      }
      inflight.current = true;
      setPending(true);
      try {
        const job = crm.jobs.find((item) => item.id === nextJobId);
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
          jobId: nextJobId,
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

        let destination = estimate.id;
        if (choices.useMeasurements) {
          const order = readyMeasurementOrder(crm.eagleviewOrders, nextJobId ?? estimate.jobId);
          const trace = readyRoofReport(roofReport);
          const targetId = appliedMeasurementEstimateId({
            createdEstimateId: estimate.id,
            selectedId: choices.measurementEstimateId,
          });
          try {
            const applied = order
              ? await applyEagleviewToEstimate(order.id, targetId)
              : trace && nextJobId
                ? await applyRoofReportToEstimate(nextJobId, targetId)
                : null;
            if (applied) {
              destination = targetId;
              const lineCount = applied.updatedLineIds?.length ?? 0;
              const elsewhere = targetId !== estimate.id;
              const targetNumber =
                crm.estimates.find((item) => item.id === targetId)?.number || "the selected estimate";
              toast.success(
                elsewhere
                  ? lineCount > 1
                    ? `Created ${estimate.number}. Applied measurements to ${lineCount} lines on ${targetNumber}.`
                    : `Created ${estimate.number}. Applied ${applied.quantity ?? "—"} squares to ${targetNumber}.`
                  : lineCount > 1
                    ? `Created ${estimate.number} and applied measurements to ${lineCount} lines.`
                    : `Created ${estimate.number} and applied ${applied.quantity ?? "—"} squares.`,
              );
            } else {
              toast.message(`${estimate.number} created. Measurements were not applied.`);
            }
          } catch (error) {
            toast.message(
              error instanceof Error
                ? `${estimate.number} created. ${error.message}`
                : `${estimate.number} created. Measurements were not applied.`,
            );
          }
        }

        setOpen(false);
        openEstimatePage(destination);
      } catch {
        // Store already toasted.
        inflight.current = false;
        setPending(false);
      }
      // Keep pending true on success — full navigation unloads this page.
    },
    [allowed, crm, draft, roofReport],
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
    readyRoofReport: readyTrace,
    hasMeasurements,
  };
}
