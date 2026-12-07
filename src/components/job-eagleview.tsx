"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { FileText, PenLine, Ruler, Upload } from "lucide-react";
import { OrderEagleviewDialog } from "@/components/order-eagleview-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useCrm } from "@/lib/crm-store";
import { amountForEstimate, isSignedEstimate } from "@/lib/estimate-totals";
import { formatCurrencyFull, formatDate, formatDateShort } from "@/lib/format";
import { workMarket } from "@/lib/market";
import {
  EAGLEVIEW_STATUS_LABELS,
  eagleviewProductLabel,
  type EagleviewOrder,
  type EagleviewProductId,
} from "@/lib/eagleview";
import {
  loadRemoteRoofReport,
  preferRoofReport,
  readLocalRoofReport,
  type StoredRoofReport,
} from "@/lib/roof-measure-store";
import type { Estimate } from "@/lib/types";
import { cn } from "@/lib/utils";

type ImportResult =
  | { ok: true; squares: number | null }
  | { ok: false; needsManualSquares: boolean };

async function importEagleviewReport(input: {
  jobId: string;
  file: File;
  product: EagleviewProductId;
  claimNumber?: string;
  estimateId?: string;
  totalSquares?: string;
  wastePercent?: string;
}): Promise<ImportResult> {
  try {
    const body = new FormData();
    body.set("jobId", input.jobId);
    body.set("file", input.file);
    body.set("product", input.product);
    if (input.claimNumber?.trim()) body.set("claimNumber", input.claimNumber.trim());
    if (input.estimateId) body.set("estimateId", input.estimateId);
    if (input.totalSquares?.trim()) body.set("totalSquares", input.totalSquares.trim());
    if (input.wastePercent?.trim()) body.set("wastePercent", input.wastePercent.trim());
    const response = await fetch("/api/eagleview/import", { method: "POST", body });
    const data = (await response.json()) as {
      error?: string;
      needsManualSquares?: boolean;
      measurements?: { totalSquares?: number };
    };
    if (!response.ok) {
      toast.error(
        data.error || (data.needsManualSquares ? "Enter total squares and try again." : "Could not import that report."),
      );
      return { ok: false, needsManualSquares: Boolean(data.needsManualSquares) };
    }
    const squares = data.measurements?.totalSquares ?? null;
    toast.success(squares != null ? `Imported EagleView report — ${squares} squares.` : "Imported EagleView report.");
    return { ok: true, squares };
  } catch {
    toast.error("Could not upload that EagleView PDF.");
    return { ok: false, needsManualSquares: false };
  }
}

async function syncEagleviewOrder(orderId: string) {
  try {
    const response = await fetch("/api/eagleview/sync", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ orderId }),
    });
    const data = (await response.json()) as { error?: string };
    if (!response.ok) {
      toast.error(data.error || "Could not pull the report.");
      return false;
    }
    toast.success("Report measurements updated.");
    return true;
  } catch {
    toast.error("Could not pull the report.");
    return false;
  }
}

async function applyEagleviewOrder(input: { orderId: string; estimateId: string; includeWaste: boolean }) {
  try {
    const response = await fetch("/api/eagleview/apply", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
    const data = (await response.json()) as { error?: string; quantity?: number; updatedLineIds?: string[] };
    if (!response.ok) {
      toast.error(data.error || "Could not apply squares.");
      return false;
    }
    const lineCount = data.updatedLineIds?.length ?? 0;
    toast.success(
      lineCount > 1
        ? `Applied EagleView measurements to ${lineCount} estimate lines.`
        : `Applied ${data.quantity} squares to the estimate.`,
    );
    return true;
  } catch {
    toast.error("Could not apply squares.");
    return false;
  }
}

function orderNeedsPull(order: EagleviewOrder) {
  const imported = order.statusDetail.toLowerCase().includes("imported");
  return !imported && (order.status !== "ready" || order.totalSquares == null);
}

function orderIsMeasured(order: EagleviewOrder) {
  return order.status === "ready" && order.totalSquares != null;
}

/** Traced drawing for this job, whichever of the browser copy or the saved row is newer. */
function useRoofReport(jobId: string) {
  const [state, setState] = useState<{ jobId: string; report: StoredRoofReport | null } | null>(null);
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      // Read after mount so the server and first client render agree on the badge.
      await Promise.resolve();
      const local = readLocalRoofReport(jobId);
      if (cancelled) return;
      setState({ jobId, report: local });
      try {
        const remote = await loadRemoteRoofReport(jobId);
        if (cancelled || !remote.ok) return;
        setState({ jobId, report: preferRoofReport(local, remote.report) });
      } catch {
        // Not signed in or the table is missing; the browser copy is all we have.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [jobId]);
  return state?.jobId === jobId ? state.report : null;
}

function measurementBadge(orders: EagleviewOrder[], report: StoredRoofReport | null) {
  const measured = orders.find(orderIsMeasured);
  if (measured) {
    return {
      label: `Measured · ${measured.totalSquares} sq`,
      className: "border-emerald-200 bg-emerald-50 text-emerald-800",
    };
  }
  if (report?.status === "ready") {
    return { label: "Traced", className: "border-emerald-200 bg-emerald-50 text-emerald-800" };
  }
  if (orders.some((order) => order.status === "queued" || order.status === "in_progress")) {
    return { label: "Report in progress", className: "border-sky-200 bg-sky-50 text-sky-800" };
  }
  if (report && report.drawing.edges.length > 0) {
    return { label: "Trace in progress", className: "border-sky-200 bg-sky-50 text-sky-800" };
  }
  return { label: "Not measured yet", className: "border-amber-200 bg-amber-50 text-amber-900" };
}

function StartTile({
  icon,
  title,
  detail,
  href,
  onClick,
  disabled,
}: {
  icon: ReactNode;
  title: string;
  detail: string;
  href?: string;
  onClick?: () => void;
  disabled?: boolean;
}) {
  const body = (
    <>
      <span className="mb-2.5 flex size-5 items-center justify-center text-primary">{icon}</span>
      <span className="block text-sm font-medium">{title}</span>
      <span className="mt-0.5 block text-xs text-muted-foreground">{detail}</span>
    </>
  );
  const className =
    "block min-w-0 rounded-[10px] border bg-background px-3 py-3 text-left transition-colors hover:bg-muted/60 disabled:cursor-default disabled:opacity-60 disabled:hover:bg-background";
  if (href && !disabled) {
    return (
      <Link href={href} className={className}>
        {body}
      </Link>
    );
  }
  return (
    <button type="button" className={className} disabled={disabled} onClick={onClick}>
      {body}
    </button>
  );
}

/**
 * Files tab card: the three ways to get a roof measured, with existing EagleView orders underneath.
 */
export function RoofMeasurementsCard({
  jobId,
  disabled,
  className,
}: {
  jobId: string;
  disabled?: boolean;
  className?: string;
}) {
  const crm = useCrm();
  const router = useRouter();
  const uploadRef = useRef<HTMLInputElement>(null);
  const job = crm.jobs.find((item) => item.id === jobId);
  const orders = useMemo(
    () =>
      (crm.eagleviewOrders ?? [])
        .filter((order) => order.jobId === jobId)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [crm.eagleviewOrders, jobId],
  );
  const estimates = useMemo(
    () =>
      crm.estimates.filter(
        (estimate) =>
          !estimate.archivedAt &&
          (estimate.jobId === jobId || (job?.opportunityId && estimate.opportunityId === job.opportunityId)),
      ),
    [crm.estimates, job, jobId],
  );
  const report = useRoofReport(jobId);

  const [orderOpen, setOrderOpen] = useState(false);
  const [includeWaste, setIncludeWaste] = useState(true);
  const [applyEstimateId, setApplyEstimateId] = useState("");
  const [pending, setPending] = useState(false);
  const [showManual, setShowManual] = useState(false);
  const [manualSquares, setManualSquares] = useState("");
  const [manualWaste, setManualWaste] = useState("");
  const [pendingFile, setPendingFile] = useState<File | null>(null);

  const targetEstimate =
    estimates.find((estimate) => estimate.id === applyEstimateId) ??
    estimates.find(isSignedEstimate) ??
    estimates[0] ??
    null;
  const badge = measurementBadge(orders, report);
  const opportunity = job?.opportunityId ? crm.opportunities.find((item) => item.id === job.opportunityId) : undefined;

  function estimateOptionLabel(estimate: Estimate) {
    const name = estimate.number || estimate.name || "Estimate";
    if (!job) return name;
    return `${name} · ${formatCurrencyFull(amountForEstimate(estimate, crm.estimateLines, workMarket(job, opportunity)))}`;
  }

  async function runImport(file: File | null) {
    if (!file || disabled) return;
    setPending(true);
    try {
      const result = await importEagleviewReport({
        jobId,
        file,
        product: "premium_residential",
        estimateId: targetEstimate?.id,
        totalSquares: manualSquares,
        wastePercent: manualWaste,
      });
      if (!result.ok) {
        if (result.needsManualSquares) {
          setPendingFile(file);
          setShowManual(true);
        }
        return;
      }
      setShowManual(false);
      setPendingFile(null);
      setManualSquares("");
      setManualWaste("");
      try {
        await crm.reload();
      } catch {
        /* order saved */
      }
    } finally {
      setPending(false);
      if (uploadRef.current) uploadRef.current.value = "";
    }
  }

  async function pull(orderId: string) {
    setPending(true);
    try {
      if (await syncEagleviewOrder(orderId)) await crm.reload();
    } finally {
      setPending(false);
    }
  }

  async function apply(order: EagleviewOrder) {
    if (!targetEstimate) {
      toast.error("Create an estimate on this job first.");
      return;
    }
    setPending(true);
    try {
      if (await applyEagleviewOrder({ orderId: order.id, estimateId: targetEstimate.id, includeWaste })) {
        await crm.reload();
      }
    } finally {
      setPending(false);
    }
  }

  async function applyRoofReport() {
    if (!targetEstimate) {
      toast.error("Create an estimate on this job first.");
      return;
    }
    setPending(true);
    try {
      const response = await fetch("/api/roof-measure/apply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jobId,
          estimateId: targetEstimate.id,
          includeWaste,
        }),
      });
      const data = (await response.json().catch(() => null)) as {
        error?: string;
        quantity?: number;
        updatedLineIds?: string[];
      } | null;
      if (!response.ok) {
        toast.error(data?.error || "Could not apply the roof trace.");
        return;
      }
      const lineCount = data?.updatedLineIds?.length ?? 0;
      toast.success(
        lineCount > 1
          ? `Applied roof measurements to ${lineCount} estimate lines.`
          : `Applied ${data?.quantity ?? "—"} squares to the estimate.`,
      );
      await crm.reload();
    } catch {
      toast.error("Could not apply the roof trace.");
    } finally {
      setPending(false);
    }
  }

  async function seedMaterialOrder(source: "roof_report" | "eagleview") {
    setPending(true);
    try {
      const measured = orders.find(orderIsMeasured);
      const response = await fetch("/api/roof-measure/material-order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jobId,
          source,
          eagleviewOrderId: source === "eagleview" ? measured?.id : undefined,
        }),
      });
      const data = (await response.json().catch(() => null)) as {
        error?: string;
        materialOrderId?: string;
        lineCount?: number;
      } | null;
      if (!response.ok || !data?.materialOrderId) {
        toast.error(data?.error || "Could not create a material order from measurements.");
        return;
      }
      toast.success(
        `Material order ready with ${data.lineCount ?? 0} line${(data.lineCount ?? 0) === 1 ? "" : "s"}.`,
      );
      router.push(`/material-orders/${data.materialOrderId}`);
    } catch {
      toast.error("Could not create a material order from measurements.");
    } finally {
      setPending(false);
    }
  }

  if (!job) return null;

  return (
    <section className={cn("flex min-w-0 flex-col rounded-[12px] border bg-card p-4", className)}>
      <div className="mb-3 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold">Roof measurements</h3>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {targetEstimate
              ? `Lengths save on the job and feed ${targetEstimate.number}.`
              : "Lengths save on the job and feed the estimate."}
          </p>
        </div>
        <Badge variant="outline" className={cn("shrink-0", badge.className)}>
          {badge.label}
        </Badge>
      </div>

      <input
        ref={uploadRef}
        type="file"
        accept="application/pdf,.pdf"
        className="sr-only"
        tabIndex={-1}
        onChange={(event) => void runImport(event.target.files?.[0] ?? null)}
      />
      <div className="grid gap-2 @sm:grid-cols-3">
        <StartTile
          icon={<PenLine className="size-4" aria-hidden="true" />}
          title="Trace it yourself"
          detail="Satellite photo, free"
          href={`/jobs/${jobId}/measure`}
          disabled={disabled}
        />
        <StartTile
          icon={<FileText className="size-4" aria-hidden="true" />}
          title="Order EagleView"
          detail={orders.length === 0 ? "No orders yet" : `${orders.length} order${orders.length === 1 ? "" : "s"}`}
          onClick={() => setOrderOpen(true)}
          disabled={disabled || pending}
        />
        <StartTile
          icon={<Upload className="size-4" aria-hidden="true" />}
          title="Upload a report"
          detail={pending ? "Uploading…" : "Existing PDF"}
          onClick={() => uploadRef.current?.click()}
          disabled={disabled || pending}
        />
      </div>

      {report?.status === "ready" || orders.some(orderIsMeasured) ? (
        <div className="mt-3 flex flex-wrap gap-2">
          {report?.status === "ready" && targetEstimate ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={disabled || pending}
              onClick={() => void applyRoofReport()}
            >
              Apply trace to estimate
            </Button>
          ) : null}
          {report?.status === "ready" ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={disabled || pending}
              onClick={() => void seedMaterialOrder("roof_report")}
            >
              Material order from trace
            </Button>
          ) : null}
          {orders.some(orderIsMeasured) ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={disabled || pending}
              onClick={() => void seedMaterialOrder("eagleview")}
            >
              Material order from EagleView
            </Button>
          ) : null}
        </div>
      ) : null}

      {showManual ? (
        <div className="mt-3 rounded-[10px] border border-dashed p-3">
          <p className="text-sm font-medium">That PDF could not be read. Enter the squares by hand.</p>
          <div className="mt-2 grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor={`ev-manual-sq-${jobId}`}>Total squares</Label>
              <Input
                id={`ev-manual-sq-${jobId}`}
                inputMode="decimal"
                value={manualSquares}
                disabled={disabled || pending}
                onChange={(event) => setManualSquares(event.target.value)}
                placeholder="e.g. 24.5"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={`ev-manual-waste-${jobId}`}>Waste % (optional)</Label>
              <Input
                id={`ev-manual-waste-${jobId}`}
                inputMode="decimal"
                value={manualWaste}
                disabled={disabled || pending}
                onChange={(event) => setManualWaste(event.target.value)}
                placeholder="e.g. 15"
              />
            </div>
          </div>
          <div className="mt-3 flex gap-2">
            <Button
              type="button"
              size="sm"
              disabled={disabled || pending || !manualSquares.trim()}
              onClick={() => (pendingFile ? void runImport(pendingFile) : uploadRef.current?.click())}
            >
              {pendingFile ? "Save with these squares" : "Pick the PDF again"}
            </Button>
            <Button type="button" size="sm" variant="ghost" disabled={pending} onClick={() => setShowManual(false)}>
              Cancel
            </Button>
          </div>
        </div>
      ) : null}

      {orders.length > 0 ? (
        <div className="mt-3 space-y-2">
          {estimates.length > 1 ? (
            <label className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
              Apply squares to
              <select
                className="h-7 max-w-[60%] rounded-md border border-input bg-card px-2 text-xs text-foreground"
                value={targetEstimate?.id ?? ""}
                disabled={disabled || pending}
                onChange={(event) => setApplyEstimateId(event.target.value)}
              >
                {estimates.map((estimate) => (
                  <option key={estimate.id} value={estimate.id}>
                    {estimateOptionLabel(estimate)}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          <ul className="divide-y rounded-[10px] border">
            {orders.map((order) => {
              const file = order.reportFileId ? crm.jobFiles.find((item) => item.id === order.reportFileId) : null;
              const pdfUrl = file?.url || order.reportUrl;
              return (
                <li key={order.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                  <div className="min-w-0">
                    <p className="text-sm font-medium">
                      {eagleviewProductLabel(order.product)}
                      {order.totalSquares != null ? ` · ${order.totalSquares} sq` : ""}
                      {order.mocked ? " · Mock" : ""}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {EAGLEVIEW_STATUS_LABELS[order.status]}
                      {order.appliedAt ? ` · applied ${formatDateShort(order.appliedAt)}` : ""}
                      {" · "}
                      {formatDateShort(order.createdAt)}
                    </p>
                  </div>
                  <div className="flex gap-1.5">
                    {pdfUrl ? (
                      <Button
                        nativeButton={false}
                        size="sm"
                        variant="outline"
                        render={<a href={pdfUrl} target="_blank" rel="noreferrer" />}
                      >
                        PDF
                      </Button>
                    ) : null}
                    {orderNeedsPull(order) ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={disabled || pending}
                        onClick={() => void pull(order.id)}
                      >
                        Pull report
                      </Button>
                    ) : null}
                    {orderIsMeasured(order) ? (
                      <Button
                        type="button"
                        size="sm"
                        disabled={disabled || pending || !targetEstimate}
                        onClick={() => void apply(order)}
                      >
                        {order.appliedAt ? "Apply again" : "Apply"}
                      </Button>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}

      <OrderEagleviewDialog
        open={orderOpen}
        onOpenChange={setOrderOpen}
        job={job}
        estimateId={targetEstimate?.id ?? null}
        includeWaste={includeWaste}
        onIncludeWasteChange={setIncludeWaste}
      />
    </section>
  );
}

/** Full EagleView panel used inside the roof measure editor's side sheet. */
export function JobEagleviewPanel({ jobId, disabled }: { jobId: string; disabled?: boolean }) {
  const crm = useCrm();
  const uploadRef = useRef<HTMLInputElement>(null);
  const job = crm.jobs.find((item) => item.id === jobId);
  const orders = useMemo(
    () => (crm.eagleviewOrders ?? []).filter((order) => order.jobId === jobId),
    [crm.eagleviewOrders, jobId],
  );
  const estimates = useMemo(
    () =>
      crm.estimates.filter(
        (estimate) =>
          estimate.jobId === jobId ||
          (job?.opportunityId && estimate.opportunityId === job.opportunityId),
      ),
    [crm.estimates, job, jobId],
  );

  const [orderOpen, setOrderOpen] = useState(false);
  const [claimNumber, setClaimNumber] = useState("");
  const [pending, setPending] = useState(false);
  const [applyEstimateId, setApplyEstimateId] = useState("");
  const [includeWaste, setIncludeWaste] = useState(true);
  const [manualSquares, setManualSquares] = useState("");
  const [manualWaste, setManualWaste] = useState("");
  const [showManual, setShowManual] = useState(false);
  const estimateId = applyEstimateId || estimates[0]?.id || "";

  async function importReport(file: File | null) {
    if (!file || disabled) return;
    setPending(true);
    try {
      const result = await importEagleviewReport({
        jobId,
        file,
        product: "premium_residential",
        claimNumber,
        estimateId: estimateId || undefined,
        totalSquares: manualSquares,
        wastePercent: manualWaste,
      });
      if (!result.ok) {
        if (result.needsManualSquares) setShowManual(true);
        return;
      }
      setShowManual(false);
      setManualSquares("");
      setManualWaste("");
      try {
        await crm.reload();
      } catch {
        /* order saved */
      }
    } finally {
      setPending(false);
      if (uploadRef.current) uploadRef.current.value = "";
    }
  }

  async function syncOrder(orderId: string) {
    setPending(true);
    try {
      if (await syncEagleviewOrder(orderId)) await crm.reload();
    } finally {
      setPending(false);
    }
  }

  async function applyOrder(order: EagleviewOrder) {
    if (!estimateId) {
      toast.error("Create an estimate on this job first.");
      return;
    }
    setPending(true);
    try {
      if (await applyEagleviewOrder({ orderId: order.id, estimateId, includeWaste })) await crm.reload();
    } finally {
      setPending(false);
    }
  }

  return (
    <section>
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold tracking-[0.16em] uppercase">EagleView</p>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Order a roof report or upload one you already have. Report Summary lengths
            (ridges, hips, valleys, rakes, eaves, drip edge, flashing) save on the job
            for the estimate.
          </p>
        </div>
        <Button nativeButton={false} size="sm" variant="ghost" render={<Link href="/settings/integrations/eagleview" />}>
          Settings
        </Button>
      </div>

      <div className="space-y-3 rounded-md border p-3">
        {estimates.length > 0 ? (
          <div className="space-y-1.5">
            <Label htmlFor={`ev-estimate-${jobId}`}>Estimate for apply</Label>
            <select
              id={`ev-estimate-${jobId}`}
              className="flex h-8 w-full rounded-md border border-input bg-transparent px-2.5 text-sm"
              value={estimateId}
              disabled={disabled || pending}
              onChange={(event) => setApplyEstimateId(event.target.value)}
            >
              {estimates.map((estimate) => (
                <option key={estimate.id} value={estimate.id}>
                  {estimate.number || estimate.name || "Estimate"}
                </option>
              ))}
            </select>
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">
            Add an estimate on this job to apply report squares later.
          </p>
        )}

        <div className="space-y-1.5">
          <Label htmlFor={`ev-claim-${jobId}`}>Claim # on an uploaded report (optional)</Label>
          <Input
            id={`ev-claim-${jobId}`}
            value={claimNumber}
            disabled={disabled || pending}
            onChange={(event) => setClaimNumber(event.target.value)}
            placeholder="Insurance claim"
          />
        </div>

        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            className="size-4 rounded border"
            checked={includeWaste}
            disabled={disabled || pending}
            onChange={(event) => setIncludeWaste(event.target.checked)}
          />
          Include suggested waste when applying squares
        </label>

        {showManual ? (
          <div className="grid gap-3 rounded-md border border-dashed p-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor={`ev-manual-sq-${jobId}`}>Total squares</Label>
              <Input
                id={`ev-manual-sq-${jobId}`}
                inputMode="decimal"
                value={manualSquares}
                disabled={disabled || pending}
                onChange={(event) => setManualSquares(event.target.value)}
                placeholder="e.g. 24.5"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={`ev-manual-waste-${jobId}`}>Waste % (optional)</Label>
              <Input
                id={`ev-manual-waste-${jobId}`}
                inputMode="decimal"
                value={manualWaste}
                disabled={disabled || pending}
                onChange={(event) => setManualWaste(event.target.value)}
                placeholder="e.g. 15"
              />
            </div>
            <p className="sm:col-span-2 text-xs text-muted-foreground">
              Entered when the PDF could not be read automatically (common for scanned reports).
            </p>
          </div>
        ) : (
          <button
            type="button"
            className="text-xs text-muted-foreground underline-offset-2 hover:underline"
            onClick={() => setShowManual(true)}
          >
            Enter squares manually for a scanned PDF
          </button>
        )}

        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" disabled={disabled || pending || !job} onClick={() => setOrderOpen(true)}>
            <Ruler data-icon="inline-start" />
            Order report
          </Button>
          <input
            ref={uploadRef}
            type="file"
            accept="application/pdf,.pdf"
            className="sr-only"
            tabIndex={-1}
            onChange={(event) => void importReport(event.target.files?.[0] ?? null)}
          />
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={disabled || pending}
            onClick={() => uploadRef.current?.click()}
          >
            <Upload data-icon="inline-start" />
            Upload existing PDF
          </Button>
        </div>
      </div>

      {orders.length === 0 ? (
        <p className="mt-3 text-sm text-muted-foreground">No EagleView orders on this job yet.</p>
      ) : (
        <ul className="mt-3 space-y-2">
          {orders.map((order) => {
            const file = order.reportFileId
              ? crm.jobFiles.find((item) => item.id === order.reportFileId)
              : null;
            const imported = order.statusDetail.toLowerCase().includes("imported");
            return (
              <li key={order.id} className="rounded-md border px-3 py-2.5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-medium">
                      {eagleviewProductLabel(order.product)}
                      {order.mocked ? " · Mock" : ""}
                      {imported ? " · Imported" : ""}
                    </p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {EAGLEVIEW_STATUS_LABELS[order.status]}
                      {order.totalSquares != null ? ` · ${order.totalSquares} sq` : ""}
                      {order.wastePercent != null ? ` · ${order.wastePercent}% waste` : ""}
                      {order.pitchSummary ? ` · ${order.pitchSummary}` : ""}
                      {" · "}
                      {formatDate(order.createdAt)}
                    </p>
                    {order.statusDetail ? (
                      <p className="mt-1 text-xs text-muted-foreground">{order.statusDetail}</p>
                    ) : null}
                    {order.status === "ready" ? <MeasurementSummary order={order} /> : null}
                    {order.appliedAt ? (
                      <p className="mt-1 text-xs text-muted-foreground">
                        Applied to estimate {formatDate(order.appliedAt)}
                      </p>
                    ) : null}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {file?.url || order.reportUrl ? (
                      <Button
                        nativeButton={false}
                        size="sm"
                        variant="outline"
                        render={
                          <a href={file?.url || order.reportUrl} target="_blank" rel="noreferrer" />
                        }
                      >
                        <FileText data-icon="inline-start" />
                        PDF
                      </Button>
                    ) : null}
                    {orderNeedsPull(order) ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={disabled || pending}
                        onClick={() => void syncOrder(order.id)}
                      >
                        Pull report
                      </Button>
                    ) : null}
                    {orderIsMeasured(order) ? (
                      <Button
                        type="button"
                        size="sm"
                        disabled={disabled || pending || estimates.length === 0}
                        onClick={() => void applyOrder(order)}
                      >
                        Apply to estimate
                      </Button>
                    ) : null}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {job ? (
        <OrderEagleviewDialog
          open={orderOpen}
          onOpenChange={setOrderOpen}
          job={job}
          estimateId={estimateId || null}
          includeWaste={includeWaste}
          onIncludeWasteChange={setIncludeWaste}
        />
      ) : null}
    </section>
  );
}

function MeasurementSummary({ order }: { order: EagleviewOrder }) {
  const m = order.measurements ?? {};
  const candidates: Array<[string, string]> = [
    ["Squares", m.totalSquares != null ? String(m.totalSquares) : order.totalSquares != null ? String(order.totalSquares) : ""],
    ["Suggested sq", m.suggestedSquares != null ? String(m.suggestedSquares) : ""],
    ["Waste", m.wastePercent != null ? `${m.wastePercent}%` : order.wastePercent != null ? `${order.wastePercent}%` : ""],
    ["Pitch", m.pitchSummary || order.pitchSummary || ""],
    ["Ridges", m.ridgesLf != null ? `${m.ridgesLf} LF` : ""],
    ["Hips", m.hipsLf != null ? `${m.hipsLf} LF` : ""],
    ["Valleys", m.valleysLf != null ? `${m.valleysLf} LF` : ""],
    ["Rakes", m.rakesLf != null ? `${m.rakesLf} LF` : ""],
    ["Eaves / starter", m.eavesLf != null ? `${m.eavesLf} LF` : ""],
    ["Drip edge", m.dripEdgeLf != null ? `${m.dripEdgeLf} LF` : ""],
    ["Parapets", m.parapetWallsLf != null ? `${m.parapetWallsLf} LF` : ""],
    ["Flashing", m.flashingLf != null ? `${m.flashingLf} LF` : ""],
    ["Step flashing", m.stepFlashingLf != null ? `${m.stepFlashingLf} LF` : ""],
    ["Facets", m.facets != null ? String(m.facets) : ""],
  ];
  const rows = candidates.filter((row) => Boolean(row[1]));

  if (rows.length === 0) return null;

  return (
    <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 sm:grid-cols-3">
      {rows.map(([label, value]) => (
        <div key={label} className="min-w-0">
          <dt className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
            {label}
          </dt>
          <dd className="truncate text-xs font-medium">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
