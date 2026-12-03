"use client";

import { useRef, useState } from "react";
import { Upload } from "lucide-react";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useCrm } from "@/lib/crm-store";
import { joinCustomerNames } from "@/lib/estimate-signers";
import { estimateTotals, linesForEstimate } from "@/lib/estimate-totals";
import { estimatesForPaperContract, isContractScan } from "@/lib/signed-contract";
import { cn } from "@/lib/utils";

export function RecordSignedContractDialog({
  open,
  onOpenChange,
  jobId,
  initialEstimateId,
  initialFileId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  jobId: string;
  initialEstimateId?: string;
  initialFileId?: string;
}) {
  const crm = useCrm();
  const inputRef = useRef<HTMLInputElement>(null);
  const [seed] = useState(() => {
    const choices = estimatesForPaperContract(crm.estimates, jobId);
    const files = (crm.jobFiles ?? []).filter((file) => file.jobId === jobId && isContractScan(file));
    const nextEstimateId =
      initialEstimateId && choices.some((estimate) => estimate.id === initialEstimateId)
        ? initialEstimateId
        : choices[0]?.id ?? "";
    const nextFileId = initialFileId && files.some((file) => file.id === initialFileId) ? initialFileId : "";
    const chosen = choices.find((estimate) => estimate.id === nextEstimateId);
    const primary = chosen ? crm.getContact(chosen.contactId)?.name?.trim() || "" : "";
    const second = chosen?.secondContactId ? crm.getContact(chosen.secondContactId)?.name?.trim() || "" : "";
    return {
      estimateId: nextEstimateId,
      fileId: nextFileId,
      signerName: second ? joinCustomerNames(primary || "Homeowner", second) : primary,
      coversBoth: Boolean(second),
    };
  });
  const [estimateId, setEstimateId] = useState(seed.estimateId);
  const [fileId, setFileId] = useState(seed.fileId);
  const [signerName, setSignerName] = useState(seed.signerName);
  const [coversBoth, setCoversBoth] = useState(seed.coversBoth);
  const [uploading, setUploading] = useState(false);
  const [pending, setPending] = useState(false);

  const eligible = estimatesForPaperContract(crm.estimates, jobId);
  const scans = (crm.jobFiles ?? [])
    .filter((file) => file.jobId === jobId && isContractScan(file))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const selected = eligible.find((estimate) => estimate.id === estimateId) ?? null;
  const selectedFile = scans.find((file) => file.id === fileId) ?? null;
  const includedCount = selected
    ? estimateTotals(selected, linesForEstimate(crm.estimateLines, selected.id)).includedCount
    : 0;
  const needsLines = Boolean(selected && selected.status !== "accepted" && includedCount === 0);
  const secondName = selected?.secondContactId ? crm.getContact(selected.secondContactId)?.name?.trim() || "" : "";

  function chooseEstimate(id: string | null) {
    if (!id) return;
    setEstimateId(id);
    const chosen = eligible.find((estimate) => estimate.id === id);
    if (!chosen) return;
    const primary = crm.getContact(chosen.contactId)?.name?.trim() || "";
    const second = chosen.secondContactId ? crm.getContact(chosen.secondContactId)?.name?.trim() || "" : "";
    setSignerName(second ? joinCustomerNames(primary || "Homeowner", second) : primary);
    setCoversBoth(Boolean(chosen.secondContactId));
  }

  async function upload(list: FileList | null) {
    const incoming = list ? Array.from(list) : [];
    const scansOnly = incoming.filter((file) => isContractScan({ name: file.name, mimeType: file.type }));
    if (!scansOnly.length) {
      toast.error("Choose a PDF or a photo of the signed contract.");
      return;
    }
    setUploading(true);
    try {
      const saved = await crm.addJobFiles(jobId, scansOnly);
      const scan = saved.find((file) => isContractScan(file));
      if (scan) setFileId(scan.id);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not upload that contract.");
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  async function submit() {
    if (!selected || !selectedFile || signerName.trim().length < 2 || needsLines) return;
    setPending(true);
    try {
      const alreadyAccepted = selected.status === "accepted";
      const status = await crm.recordSignedContract({
        estimateId: selected.id,
        jobFileId: selectedFile.id,
        signerName,
        coversBoth: Boolean(secondName) && coversBoth,
      });
      if (!status) return;
      onOpenChange(false);
      if (alreadyAccepted) {
        toast.success(`${selectedFile.name} is the signed contract on ${selected.number}.`);
      } else if (status === "accepted") {
        toast.success(`${selected.number} is accepted. ${selectedFile.name} stays on the job.`);
      } else {
        toast.success(`Signature saved on ${selected.number}. Accepted once the other homeowner signs.`);
      }
    } finally {
      setPending(false);
    }
  }

  const confirm =
    !selected
      ? "This job has no open proposal to accept."
      : selected.status === "accepted"
        ? `${selected.number} is already accepted. This file becomes the signed contract and cannot be removed.`
        : secondName && !coversBoth
          ? `Record this signature on ${selected.number}. The proposal is accepted once the other homeowner signs. This file cannot be removed.`
          : `Accept ${selected.number}. The job value updates from this proposal, and this file cannot be removed.`;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Record signed contract</DialogTitle>
          <DialogDescription>
            Accept the proposal from a paper contract already signed by the homeowner. The file stays on the job.
          </DialogDescription>
        </DialogHeader>
        {eligible.length === 0 ? (
          <p className="text-sm text-muted-foreground">This job has no open proposal to accept from a paper contract.</p>
        ) : (
          <div className="grid gap-4">
            {eligible.length > 1 ? (
              <div className="grid gap-1.5">
                <Label htmlFor="signed-contract-estimate">Proposal</Label>
                <Select
                  value={estimateId}
                  onValueChange={chooseEstimate}
                  items={eligible.map((estimate) => ({
                    value: estimate.id,
                    label: `${estimate.number} · ${estimate.name}`,
                  }))}
                >
                  <SelectTrigger id="signed-contract-estimate" className="w-full">
                    <SelectValue placeholder="Choose a proposal" />
                  </SelectTrigger>
                  <SelectContent>
                    {eligible.map((estimate) => (
                      <SelectItem key={estimate.id} value={estimate.id}>
                        {estimate.number} · {estimate.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            ) : selected ? (
              <p className="text-sm">
                <span className="font-medium">{selected.number}</span>
                <span className="text-muted-foreground"> · {selected.name}</span>
              </p>
            ) : null}
            <div className="grid gap-1.5">
              <Label htmlFor="signed-contract-name">Name on the contract</Label>
              <Input
                id="signed-contract-name"
                value={signerName}
                onChange={(event) => setSignerName(event.target.value)}
                autoComplete="name"
              />
            </div>
            {secondName ? (
              <label className="flex items-start gap-2 text-sm">
                <Checkbox checked={coversBoth} onCheckedChange={(value) => setCoversBoth(value === true)} />
                <span>Both homeowners signed this copy.</span>
              </label>
            ) : null}
            <div className="grid gap-1.5">
              <div className="flex items-center justify-between gap-2">
                <Label>Signed contract</Label>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={uploading || pending || !jobId}
                  onClick={() => inputRef.current?.click()}
                >
                  <Upload data-icon="inline-start" />
                  {uploading ? "Uploading…" : "Upload"}
                </Button>
                <input
                  ref={inputRef}
                  type="file"
                  accept="application/pdf,image/*"
                  className="sr-only"
                  tabIndex={-1}
                  onChange={(event) => void upload(event.target.files)}
                />
              </div>
              {scans.length ? (
                <div className="max-h-48 overflow-y-auto rounded-md border">
                  {scans.map((file) => {
                    const active = file.id === fileId;
                    return (
                      <button
                        key={file.id}
                        type="button"
                        onClick={() => setFileId(file.id)}
                        className={cn(
                          "flex w-full items-center px-3 py-2 text-left text-sm hover:bg-muted/60",
                          active && "bg-muted font-medium",
                        )}
                        aria-pressed={active}
                      >
                        <span className="truncate">{file.name}</span>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <p className="rounded-md border border-dashed px-3 py-4 text-sm text-muted-foreground">
                  No PDFs or photos on this job yet. Upload the signed contract.
                </p>
              )}
            </div>
            {needsLines ? (
              <p className="text-sm text-destructive">Add at least one included line before accepting.</p>
            ) : (
              <p className="text-sm text-muted-foreground">{confirm}</p>
            )}
          </div>
        )}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            type="button"
            disabled={
              pending ||
              uploading ||
              !selected ||
              !selectedFile ||
              signerName.trim().length < 2 ||
              needsLines
            }
            onClick={() => void submit()}
          >
            {selected?.status === "accepted" ? "Attach signed contract" : "Accept proposal"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
