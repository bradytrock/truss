"use client";

import { useState } from "react";
import { FileText } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useCrm } from "@/lib/crm-store";
import {
  EAGLEVIEW_PRODUCTS,
  eagleviewProductLabel,
  type EagleviewOrder,
  type EagleviewProductId,
} from "@/lib/eagleview";
import { formatCurrencyFull } from "@/lib/format";
import { jobAddress } from "@/lib/job-record";
import type { Job } from "@/lib/types";
import { cn } from "@/lib/utils";

/** Typical list price per report, editable before ordering. EagleView bills by roof size, so this is a starting point. */
const DEFAULT_REPORT_COST: Record<EagleviewProductId, number> = {
  premium_residential: 65,
  standard_residential: 40,
  commercial: 125,
};

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

/** One-page receipt so the EagleView charge keeps an image like every other expense. */
async function buildOrderReceipt(input: {
  company: string;
  product: string;
  address: string;
  amount: number;
  reference: string;
  orderedBy: string;
}) {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "pt", format: "letter" });
  const lines = [
    "EagleView order receipt",
    "",
    `Billed to: ${input.company}`,
    `Product: ${input.product}`,
    `Property: ${input.address}`,
    `Order reference: ${input.reference}`,
    `Ordered by: ${input.orderedBy || "—"}`,
    `Date: ${new Date().toLocaleDateString("en-US", { dateStyle: "medium" })}`,
    "",
    `Amount: ${formatCurrencyFull(input.amount)}`,
    "",
    "Logged from Truss when the report was ordered.",
  ];
  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  doc.text(lines[0], 54, 72);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(11);
  lines.slice(1).forEach((line, index) => {
    doc.text(line, 54, 100 + index * 16);
  });
  const blob = doc.output("blob");
  return new File([blob], `EagleView receipt ${input.reference}.pdf`, { type: "application/pdf" });
}

export function OrderEagleviewDialog({
  open,
  onOpenChange,
  job,
  estimateId,
  includeWaste,
  onIncludeWasteChange,
  onOrdered,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  job: Job;
  /** Estimate the squares will be applied to once the report is in. */
  estimateId: string | null;
  includeWaste: boolean;
  onIncludeWasteChange: (value: boolean) => void;
  onOrdered?: (order: EagleviewOrder | null) => void;
}) {
  const crm = useCrm();
  const [product, setProduct] = useState<EagleviewProductId>("premium_residential");
  const [applyCost, setApplyCost] = useState(true);
  // Blank until edited so switching products keeps showing that product's typical price.
  const [costInput, setCostInput] = useState<string | null>(null);
  const [claimNumber, setClaimNumber] = useState("");
  const [pending, setPending] = useState(false);

  const cost = costInput ?? String(DEFAULT_REPORT_COST[product]);
  const address = jobAddress(job);
  const costValue = Number(cost.replace(/[^0-9.]/g, "")) || 0;
  const jobLabel = job.name.trim() || crm.customerName(job) || "this job";
  const companyName = crm.company.name.trim() || "your company";
  const costMissing = applyCost && costValue <= 0;

  async function submit() {
    if (pending) return;
    if (!job.street.trim() || !job.city.trim() || !job.state.trim() || !job.postalCode.trim()) {
      toast.error("Add the full property address on the job first.");
      return;
    }
    if (costMissing) {
      toast.error("Enter what EagleView is charging for this report, or choose No.");
      return;
    }
    setPending(true);
    try {
      const response = await fetch("/api/eagleview/order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jobId: job.id,
          product,
          claimNumber: claimNumber.trim() || undefined,
          estimateId,
        }),
      });
      const raw = await response.text();
      let data: { error?: string; mocked?: boolean; order?: EagleviewOrder } = {};
      try {
        data = raw ? (JSON.parse(raw) as typeof data) : {};
      } catch {
        toast.error(raw.trim() ? `Could not order EagleView (${response.status}).` : "Could not order EagleView.");
        return;
      }
      if (!response.ok) {
        const credentials = (data as { credentials?: Array<{ key: string }> }).credentials;
        if (response.status === 503 && credentials?.length) {
          toast.error(
            data.error ||
              "EagleView is not configured. Add Client ID and secret under Settings → EagleView.",
          );
        } else {
          toast.error(data.error || `Could not order EagleView (${response.status}).`);
        }
        return;
      }

      let expenseLogged = false;
      if (applyCost && costValue > 0) {
        try {
          const reference = data.order?.referenceId || data.order?.eagleviewOrderId || job.code || job.id.slice(0, 8);
          const receipt = await buildOrderReceipt({
            company: companyName,
            product: eagleviewProductLabel(product),
            address,
            amount: costValue,
            reference,
            orderedBy: crm.user.name,
          });
          const expense = await crm.addExpense({
            jobId: job.id,
            vendor: "EagleView",
            invoiceNumber: reference,
            account: "other",
            amount: costValue,
            incurredAt: todayIso(),
            method: "credit_card",
            memo: `${eagleviewProductLabel(product)} roof report — ${address}`,
            file: receipt,
          });
          expenseLogged = Boolean(expense);
        } catch {
          // The store already reported the failure; the order itself went through.
        }
      }

      toast.success(
        [
          data.mocked ? "Mock EagleView report ready — PDF attached under Files." : "EagleView order submitted.",
          expenseLogged ? `${formatCurrencyFull(costValue)} logged to ${jobLabel} job costs.` : null,
        ]
          .filter(Boolean)
          .join(" "),
      );
      try {
        await crm.reload();
      } catch {
        // Order already saved; refresh can fail without undoing it.
      }
      onOrdered?.(data.order ?? null);
      onOpenChange(false);
      setClaimNumber("");
    } catch {
      toast.error("Could not reach Truss to order EagleView.");
    } finally {
      setPending(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => (pending ? null : onOpenChange(next))}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <div className="flex items-start gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-sky-50 text-sky-700">
              <FileText className="size-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <DialogTitle>Order EagleView report</DialogTitle>
              <DialogDescription className="mt-0.5 truncate">{address || "Add the property address first"}</DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="min-w-0 space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="ev-order-product">Product</Label>
            <select
              id="ev-order-product"
              className="flex h-9 w-full rounded-lg border border-input bg-card px-2.5 text-sm"
              value={product}
              disabled={pending}
              onChange={(event) => setProduct(event.target.value as EagleviewProductId)}
            >
              {EAGLEVIEW_PRODUCTS.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                </option>
              ))}
            </select>
          </div>

          <label className="flex items-center gap-2 text-sm">
            <Checkbox
              checked={includeWaste}
              disabled={pending}
              onCheckedChange={(value) => onIncludeWasteChange(value === true)}
            />
            Include suggested waste when applying squares
          </label>

          <div className="space-y-1.5">
            <p className="text-sm font-medium">Apply cost to job?</p>
            <div className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1" role="radiogroup" aria-label="Apply cost to job">
              {[
                { value: true, label: "Yes" },
                { value: false, label: "No" },
              ].map((option) => (
                <button
                  key={option.label}
                  type="button"
                  role="radio"
                  aria-checked={applyCost === option.value}
                  disabled={pending}
                  onClick={() => setApplyCost(option.value)}
                  className={cn(
                    "h-8 rounded-md text-sm font-medium transition-colors",
                    applyCost === option.value ? "bg-card shadow-sm" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {option.label}
                </button>
              ))}
            </div>
            {applyCost ? (
              <div className="flex min-w-0 items-center gap-3 rounded-lg border bg-muted/30 px-3 py-2.5">
                <div className="min-w-0 flex-1 overflow-hidden">
                  <p className="text-sm font-medium">Logged as a job expense</p>
                  <p className="truncate text-xs text-muted-foreground">
                    EagleView · {eagleviewProductLabel(product)} · {jobLabel} job costs
                  </p>
                </div>
                <div className="relative w-28 shrink-0">
                  <span className="pointer-events-none absolute inset-y-0 left-2.5 flex items-center text-sm text-muted-foreground">
                    $
                  </span>
                  <Input
                    id="ev-order-cost"
                    inputMode="decimal"
                    aria-label="Report cost"
                    value={cost}
                    disabled={pending}
                    aria-invalid={costMissing || undefined}
                    onChange={(event) => setCostInput(event.target.value)}
                    placeholder="Report cost"
                    className="h-9 bg-card pl-6 text-right font-medium tabular-nums"
                  />
                </div>
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">The report is ordered without logging a cost on this job.</p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="ev-order-claim">
              Claim # <span className="font-normal text-muted-foreground">(optional)</span>
            </Label>
            <Input
              id="ev-order-claim"
              value={claimNumber}
              disabled={pending}
              onChange={(event) => setClaimNumber(event.target.value)}
              placeholder="Insurance claim number"
              className="h-9"
            />
          </div>
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" disabled={pending} onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="button" disabled={pending} onClick={() => void submit()}>
            {pending ? "Ordering…" : "Order report"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
