"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { Check } from "lucide-react";
import { toast } from "sonner";
import { EstimateMeasurementPrompt } from "@/components/estimate-measurement-prompt";
import { EstimateJobStep, createEstimateSeed } from "@/components/estimate-job-step";
import { quickDialogClass } from "@/components/quick-action-form";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useCrm } from "@/lib/crm-store";
import type { EagleviewOrder } from "@/lib/eagleview";
import {
  NEW_ESTIMATE_MEASUREMENT_TARGET,
  eagleviewReportSummary,
  estimateMeasurementLabel,
  jobEstimatesForMeasurements,
} from "@/lib/estimate-measurement-prompt";
import {
  estimateJobChoices,
  resolveEstimateJobId,
  validateEstimateSeed,
  type EstimateJobChoice,
  type EstimateSeedInput,
} from "@/lib/estimate-job-gate";
import { amountForTemplate, linesForTemplate } from "@/lib/estimate-templates";
import { formatMoney } from "@/lib/format";
import { jobAddress } from "@/lib/job-record";
import type { StartEstimateChoices } from "@/lib/start-estimate";
import { contractTypesFromCompany, defaultContractType } from "@/lib/contract-types";
import { ESTIMATE_STATUS_LABELS, JOB_MARKET_LABELS, type Job } from "@/lib/types";
import { cn } from "@/lib/utils";

const NONE = "__none__";

function attachmentFrom(choice: EstimateJobChoice) {
  return {
    jobId: choice.id,
    opportunityId: choice.opportunityId,
    contactId: choice.contactId,
    clientId: choice.clientId,
  };
}

function choiceFromJob(job: Job, title: string): EstimateJobChoice {
  return {
    id: job.id,
    code: job.code,
    title: title || job.name || job.code || "Job",
    address: jobAddress(job),
    statusLabel: "Job",
    badges: [],
    searchText: "",
    sortKey: "",
    opportunityId: job.opportunityId,
    contactId: job.primaryContactId,
    clientId: job.clientId,
  };
}

async function placeEagleviewOrder(jobId: string) {
  const response = await fetch("/api/eagleview/order", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jobId, product: "premium_residential" }),
  });
  const data = (await response.json().catch(() => null)) as { error?: string; mocked?: boolean } | null;
  if (!response.ok) {
    toast.error(data?.error || "Seed saved. EagleView could not be ordered.");
    return "failed" as const;
  }
  return data?.mocked ? ("ready" as const) : ("ordered" as const);
}

export function StartEstimateDialog({
  open,
  onOpenChange,
  initialTemplateId,
  initialJobId,
  initialOpportunityId,
  measurementOrder,
  hasMeasurements = Boolean(measurementOrder),
  measurementSource = measurementOrder ? "eagleview" : null,
  pending,
  onAttachJob,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialTemplateId?: string | null;
  initialJobId?: string | null;
  initialOpportunityId?: string | null;
  measurementOrder: EagleviewOrder | null;
  hasMeasurements?: boolean;
  measurementSource?: "eagleview" | "roof_report" | null;
  pending: boolean;
  onAttachJob: (input: {
    jobId?: string | null;
    opportunityId?: string | null;
    contactId?: string | null;
    clientId?: string | null;
  }) => void;
  onConfirm: (choices: StartEstimateChoices) => void | Promise<void>;
}) {
  const crm = useCrm();
  const [step, setStep] = useState<"job" | "template" | "measurements">("job");
  const [lockedJob, setLockedJob] = useState(false);
  const [selectedJobId, setSelectedJobId] = useState<string | null>(null);
  const [attached, setAttached] = useState<EstimateJobChoice | null>(null);
  const [session, setSession] = useState(0);
  const [templateId, setTemplateId] = useState<string>(NONE);
  const [contractTypeId, setContractTypeId] = useState("");
  const [measurementOverride, setMeasurementOverride] = useState<{
    reportId: string | null;
    checked: boolean;
  } | null>(null);
  const [populateAnswer, setPopulateAnswer] = useState<"yes" | "no" | null>(null);
  const [measurementEstimateId, setMeasurementEstimateId] = useState(NEW_ESTIMATE_MEASUREMENT_TARGET);
  const [seedSaving, setSeedSaving] = useState(false);
  const [wasOpen, setWasOpen] = useState(false);
  const seedLock = useRef(false);

  const contracts = useMemo(() => contractTypesFromCompany(crm.company), [crm.company]);
  const templates = useMemo(
    () => [...(crm.estimateTemplates ?? [])].sort((a, b) => a.name.localeCompare(b.name)),
    [crm.estimateTemplates],
  );
  const choices = useMemo(
    () =>
      estimateJobChoices({
        jobs: crm.jobs,
        opportunities: crm.opportunities,
        estimates: crm.estimates,
        eagleviewOrders: crm.eagleviewOrders ?? [],
        customerName: (job) => crm.customerName(job),
      }),
    [crm],
  );

  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      const resolved = resolveEstimateJobId({
        jobId: initialJobId,
        opportunityId: initialOpportunityId,
        jobs: crm.jobs,
      });
      const fromList = resolved ? choices.find((item) => item.id === resolved) ?? null : null;
      const job = resolved ? crm.jobs.find((item) => item.id === resolved) : undefined;
      const choice = fromList ?? (job ? choiceFromJob(job, crm.customerName(job)) : null);
      const locked = Boolean(choice && (initialJobId?.trim() || initialOpportunityId?.trim()));
      setSelectedJobId(choice?.id ?? null);
      setAttached(choice);
      setLockedJob(locked);
      setStep(locked ? "template" : "job");
      const preferred = initialTemplateId?.trim() ?? "";
      setTemplateId(preferred && templates.some((template) => template.id === preferred) ? preferred : NONE);
      setContractTypeId(defaultContractType(contracts).id);
      setMeasurementOverride(null);
      setPopulateAnswer(null);
      setMeasurementEstimateId(NEW_ESTIMATE_MEASUREMENT_TARGET);
      setSession((value) => value + 1);
    }
  }

  const readyReportId =
    attached && hasMeasurements
      ? measurementOrder && measurementOrder.jobId === attached.id
        ? measurementOrder.id
        : measurementSource === "roof_report"
          ? `roof:${attached.id}`
          : null
      : null;
  const useMeasurements =
    measurementOverride && measurementOverride.reportId === readyReportId
      ? measurementOverride.checked
      : Boolean(readyReportId);
  const eagleviewReady = Boolean(attached && measurementOrder && measurementOrder.jobId === attached.id);
  if (step === "measurements" && !eagleviewReady && open === wasOpen) {
    setStep("template");
  }
  const eagleviewSummary = eagleviewReady && measurementOrder ? eagleviewReportSummary(measurementOrder) : "";
  const measurementTargets = useMemo(() => {
    const template = templates.find((item) => item.id === templateId);
    const createdDetail =
      templateId === NONE
        ? "Blank proposal you're creating now"
        : `${template?.name ?? "Selected template"} — the proposal you're creating now`;
    const existing = attached
      ? jobEstimatesForMeasurements(crm.estimates ?? [], attached.id, attached.opportunityId)
      : [];
    return [
      {
        id: NEW_ESTIMATE_MEASUREMENT_TARGET,
        label: "This new estimate",
        detail: createdDetail,
      },
      ...existing.map((estimate) => ({
        id: estimate.id,
        label: estimateMeasurementLabel(estimate),
        detail: ESTIMATE_STATUS_LABELS[estimate.status],
      })),
    ];
  }, [attached, crm.estimates, templateId, templates]);
  const flowSteps = eagleviewReady
    ? [
        { id: "job" as const, label: "Job" },
        { id: "template" as const, label: "Template" },
        { id: "measurements" as const, label: "Measurements" },
      ]
    : [
        { id: "job" as const, label: "Job" },
        { id: "template" as const, label: "Template & measurements" },
      ];

  const pendingAttachId =
    open && lockedJob && attached && attached.id !== (initialJobId?.trim() || "") ? attached.id : null;
  useEffect(() => {
    if (!pendingAttachId || !attached || attached.id !== pendingAttachId) return;
    onAttachJob(attachmentFrom(attached));
  }, [pendingAttachId, attached, onAttachJob]);

  const busy = pending || seedSaving;
  const reportPending = useMemo(() => {
    if (!selectedJobId || hasMeasurements) return false;
    return (crm.eagleviewOrders ?? []).some(
      (order) =>
        order.jobId === selectedJobId && (order.status === "queued" || order.status === "in_progress"),
    );
  }, [crm.eagleviewOrders, hasMeasurements, selectedJobId]);

  function close() {
    if (busy) return;
    onOpenChange(false);
  }

  function continueWithJob() {
    const choice = choices.find((item) => item.id === selectedJobId) ?? attached;
    if (!choice) return;
    setAttached(choice);
    setSelectedJobId(choice.id);
    onAttachJob(attachmentFrom(choice));
    setPopulateAnswer(null);
    setMeasurementEstimateId(NEW_ESTIMATE_MEASUREMENT_TARGET);
    setStep("template");
  }

  async function createSeed(input: EstimateSeedInput) {
    if (seedLock.current) return;
    const error = validateEstimateSeed(input);
    if (error) {
      toast.error(error);
      return;
    }
    seedLock.current = true;
    setSeedSaving(true);
    try {
      const created = await createEstimateSeed(crm, input);
      const eagleview = input.orderEagleview ? await placeEagleviewOrder(created.jobId) : null;
      if (eagleview && eagleview !== "failed") {
        try {
          await crm.reload();
        } catch {
          // The order is already saved.
        }
      }
      const choice: EstimateJobChoice = {
        id: created.jobId,
        code: created.code,
        title: created.name,
        address: created.address,
        statusLabel: "Lead",
        badges:
          eagleview === "ready"
            ? [{ label: "EagleView ready", tone: "ready" }]
            : eagleview === "ordered"
              ? [{ label: "EagleView ordered", tone: "ordered" }]
              : [{ label: "No report", tone: "muted" }],
        searchText: "",
        sortKey: "",
        opportunityId: created.opportunityId,
        contactId: created.contactId,
        clientId: created.clientId,
      };
      setSelectedJobId(choice.id);
      setAttached(choice);
      onAttachJob(attachmentFrom(choice));
      setPopulateAnswer(null);
      setMeasurementEstimateId(NEW_ESTIMATE_MEASUREMENT_TARGET);
      setStep("template");
      toast.success(
        [
          `Seed opened: ${created.code}.${created.returningNote}`,
          eagleview === "ready" ? "EagleView report is ready." : null,
          eagleview === "ordered" ? "EagleView report ordered." : null,
        ]
          .filter(Boolean)
          .join(" "),
      );
    } catch (error) {
      if (error instanceof Error && /no job/i.test(error.message)) toast.error(error.message);
    } finally {
      seedLock.current = false;
      setSeedSaving(false);
    }
  }

  function submit(fillEagleview: boolean) {
    if (!attached) {
      toast.error("Pick a job or create a seed before writing an estimate.");
      setStep("job");
      return;
    }
    const fillRoof = !fillEagleview && !eagleviewReady && Boolean(useMeasurements && hasMeasurements);
    const selectedTarget = measurementTargets.some((item) => item.id === measurementEstimateId)
      ? measurementEstimateId
      : NEW_ESTIMATE_MEASUREMENT_TARGET;
    void onConfirm({
      templateId: templateId === NONE ? null : templateId,
      contractTypeId: contractTypeId || null,
      useMeasurements: fillEagleview || fillRoof,
      measurementEstimateId: fillEagleview ? selectedTarget : null,
      jobId: attached.id,
      opportunityId: attached.opportunityId,
      contactId: attached.contactId,
      clientId: attached.clientId,
    });
  }

  function submitTemplate() {
    if (!attached) {
      toast.error("Pick a job or create a seed before writing an estimate.");
      setStep("job");
      return;
    }
    if (eagleviewReady) {
      setStep("measurements");
      return;
    }
    submit(false);
  }

  function submitMeasurements() {
    if (populateAnswer == null) {
      toast.error("Choose whether to populate the EagleView measurements.");
      return;
    }
    submit(populateAnswer === "yes");
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (busy) return;
        onOpenChange(next);
      }}
    >
      <DialogContent className={cn(quickDialogClass("lg"), "sm:max-w-lg")}>
        <DialogHeader className="shrink-0 px-5 pt-5 pr-12">
          <DialogTitle>New estimate</DialogTitle>
          <DialogDescription>
            {step === "measurements"
              ? "This job has an EagleView report. Choose whether those measurements fill an estimate, and which estimate they go into."
              : "Every estimate belongs to a job. Pick an existing job or start a new seed, then choose a template."}
          </DialogDescription>
          <ol className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
            {flowSteps.map((item, index) => {
              const state = stepMarkState(flowSteps.map((entry) => entry.id), step, item.id);
              return (
                <li key={item.id} className="flex items-center gap-3">
                  {index > 0 ? <span className="h-px w-6 bg-border" aria-hidden /> : null}
                  <span className="flex items-center gap-2">
                    <StepMark state={state} index={index + 1} />
                    <span className={state === "current" ? "font-medium" : "text-muted-foreground"}>{item.label}</span>
                  </span>
                </li>
              );
            })}
          </ol>
        </DialogHeader>

        <div className={cn("flex min-h-0 flex-1 flex-col", step !== "job" && "hidden")}>
          <EstimateJobStep
            key={session}
            jobs={choices}
            selectedId={selectedJobId}
            saving={busy}
            onSelect={setSelectedJobId}
            onContinue={continueWithJob}
            onCreate={(input) => void createSeed(input)}
            onCancel={close}
          />
        </div>

        {step === "template" ? (
          <div className="flex min-h-0 flex-1 flex-col">
            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-5 py-4">
              {attached ? (
                <div className="flex items-start justify-between gap-3 rounded-lg border border-primary/15 bg-primary/5 px-3 py-3">
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold tracking-[0.14em] text-muted-foreground uppercase">
                      Estimate for job
                    </p>
                    <p className="mt-1 truncate font-medium">{attached.title}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      {[attached.code, attached.address].filter(Boolean).join(" · ")}
                    </p>
                  </div>
                  {lockedJob ? null : (
                    <button
                      type="button"
                      className="shrink-0 text-sm font-medium text-primary"
                      onClick={() => setStep("job")}
                    >
                      Change
                    </button>
                  )}
                </div>
              ) : null}

              <div className="space-y-2">
                <p className="text-sm font-medium">Template</p>
                <ul className="max-h-56 space-y-1 overflow-y-auto rounded-md border p-1">
                  <li>
                    <button
                      type="button"
                      onClick={() => setTemplateId(NONE)}
                      className={cn(
                        "flex w-full items-start justify-between gap-3 rounded-md border px-3 py-2 text-left",
                        templateId === NONE ? "border-primary/30 bg-primary/5" : "border-transparent hover:bg-muted/40",
                      )}
                    >
                      <span className="min-w-0">
                        <span className="block font-medium">No template</span>
                        <span className="block text-xs text-muted-foreground">
                          Blank proposal — add lines from the price book
                        </span>
                      </span>
                    </button>
                  </li>
                  {templates.length === 0 ? (
                    <li className="px-3 py-2 text-sm text-muted-foreground">
                      No company templates yet.{" "}
                      <Link
                        href="/estimates/templates"
                        className="text-primary hover:underline"
                        onClick={() => onOpenChange(false)}
                      >
                        Build one
                      </Link>
                      .
                    </li>
                  ) : (
                    templates.map((template) => {
                      const selected = templateId === template.id;
                      const lines = linesForTemplate(crm.estimateTemplateLines ?? [], template.id);
                      return (
                        <li key={template.id}>
                          <button
                            type="button"
                            onClick={() => setTemplateId(template.id)}
                            className={cn(
                              "flex w-full items-start justify-between gap-3 rounded-md border px-3 py-2 text-left",
                              selected ? "border-primary/30 bg-primary/5" : "border-transparent hover:bg-muted/40",
                            )}
                          >
                            <span className="min-w-0">
                              <span className="block font-medium">{template.name}</span>
                              <span className="block truncate text-xs text-muted-foreground">
                                {template.packageMode === "gbb" ? "Good / Better / Best · " : ""}
                                {template.description || JOB_MARKET_LABELS[template.market]}
                                {lines.length
                                  ? ` · ${lines.length} ${lines.length === 1 ? "line" : "lines"}`
                                  : ""}
                              </span>
                            </span>
                            <span className="shrink-0 text-sm tabular-nums text-muted-foreground">
                              {formatMoney(amountForTemplate(template, lines))}
                            </span>
                          </button>
                        </li>
                      );
                    })
                  )}
                </ul>
              </div>

              {contracts.length > 1 ? (
                <div className="space-y-2">
                  <p className="text-sm font-medium">Contract</p>
                  <ul className="space-y-1 rounded-md border p-1">
                    {contracts.map((contract) => {
                      const selected = contractTypeId === contract.id;
                      return (
                        <li key={contract.id}>
                          <button
                            type="button"
                            onClick={() => setContractTypeId(contract.id)}
                            className={cn(
                              "flex w-full items-start justify-between gap-3 rounded-md px-3 py-2 text-left",
                              selected ? "bg-muted/60" : "hover:bg-muted/40",
                            )}
                          >
                            <span className="min-w-0">
                              <span className="block font-medium">{contract.name}</span>
                              <span className="block text-xs text-muted-foreground">
                                {contract.isDefault
                                  ? "Company default — used unless you pick another"
                                  : "Locked language for this proposal"}
                              </span>
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ) : null}

              {eagleviewReady ? (
                <div className="rounded-md border px-3 py-3">
                  <p className="text-sm font-medium">EagleView report is ready</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {eagleviewSummary ? `${eagleviewSummary}. ` : null}
                    The next step asks whether those measurements fill an estimate.
                  </p>
                </div>
              ) : (
                <div className="rounded-md border px-3 py-3">
                  <label className="flex items-start gap-3">
                    <Checkbox
                      checked={useMeasurements}
                      disabled={!hasMeasurements || busy || !attached}
                      onCheckedChange={(value) =>
                        setMeasurementOverride({ reportId: readyReportId, checked: Boolean(value) })
                      }
                      className="mt-0.5"
                    />
                    <span className="min-w-0">
                      <span className="block text-sm font-medium">Use roof measurements</span>
                      <span className="mt-0.5 block text-xs text-muted-foreground">
                        {measurementSource === "roof_report" && attached
                          ? "The in-house roof trace is ready. Squares and lengths fill matching estimate lines."
                          : reportPending
                            ? "An EagleView report is ordered. Quantities fill once it is ready."
                            : "Available once this job has a ready EagleView report or marked-ready roof trace."}
                      </span>
                    </span>
                  </label>
                </div>
              )}
            </div>
            <div className="flex shrink-0 items-center justify-end gap-2 border-t bg-muted/40 px-5 py-3">
              {lockedJob ? (
                <Button type="button" variant="outline" className="h-9 rounded-lg bg-white px-4" disabled={busy} onClick={close}>
                  Cancel
                </Button>
              ) : (
                <Button
                  type="button"
                  variant="outline"
                  className="h-9 rounded-lg bg-white px-4"
                  disabled={busy}
                  onClick={() => setStep("job")}
                >
                  Back
                </Button>
              )}
              <Button type="button" className="h-9 rounded-lg px-4" disabled={busy || !attached} onClick={submitTemplate}>
                {pending ? "Creating…" : eagleviewReady ? "Continue" : "Create estimate"}
              </Button>
            </div>
          </div>
        ) : null}

        {step === "measurements" && attached ? (
          <div className="flex min-h-0 flex-1 flex-col">
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4">
              <EstimateMeasurementPrompt
                jobTitle={attached.title}
                summary={eagleviewSummary}
                answer={populateAnswer}
                onAnswer={setPopulateAnswer}
                targets={measurementTargets}
                selectedId={measurementEstimateId}
                onSelect={setMeasurementEstimateId}
                disabled={busy}
              />
            </div>
            <div className="flex shrink-0 items-center justify-end gap-2 border-t bg-muted/40 px-5 py-3">
              <Button
                type="button"
                variant="outline"
                className="h-9 rounded-lg bg-white px-4"
                disabled={busy}
                onClick={() => setStep("template")}
              >
                Back
              </Button>
              <Button
                type="button"
                className="h-9 rounded-lg px-4"
                disabled={busy || populateAnswer == null}
                onClick={submitMeasurements}
              >
                {pending ? "Creating…" : "Create estimate"}
              </Button>
            </div>
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function stepMarkState(
  order: Array<"job" | "template" | "measurements">,
  current: "job" | "template" | "measurements",
  id: "job" | "template" | "measurements",
) {
  const currentIndex = order.indexOf(current);
  const index = order.indexOf(id);
  if (currentIndex < 0 || index < 0) return "upcoming" as const;
  if (index < currentIndex) return "done" as const;
  if (index === currentIndex) return "current" as const;
  return "upcoming" as const;
}

function StepMark({ state, index }: { state: "current" | "done" | "upcoming"; index: number }) {
  return (
    <span
      className={cn(
        "grid size-6 place-items-center rounded-full text-xs font-semibold",
        state === "current" && "bg-primary text-primary-foreground",
        state === "done" && "bg-foreground text-background",
        state === "upcoming" && "border border-border text-muted-foreground",
      )}
    >
      {state === "done" ? <Check className="size-3.5" /> : index}
    </span>
  );
}
