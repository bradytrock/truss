"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useCrm } from "@/lib/crm-store";
import { formatDate, formatMoney } from "@/lib/format";
import {
  PERMIT_INSPECTION_RESULTS,
  PERMIT_INSPECTION_RESULT_LABELS,
  PERMIT_STATUSES,
  PERMIT_STATUS_LABELS,
  PERMIT_TYPE_LABELS,
  PERMIT_TYPES,
  defaultPermitAssigneeId,
  isPermitOfficeStaff,
  isPermitPdfPath,
  jurisdictionFromAddress,
  permitBoardHref,
  permitStatusLabel,
  type Permit,
  type PermitStaff,
  type PermitStatus,
  type PermitType,
} from "@/lib/permits";
import { permitStoragePath, postPermit, uploadPermitFile, usePermitHistory, usePermits } from "@/lib/permits-client";
import type { StaffMember } from "@/lib/types";

const selectClass = "h-8 w-full rounded-md border border-input bg-card px-2.5 text-sm";

export const PERMIT_REQUEST_EVENT = "permits:request";

function asPermitStaff(staff: StaffMember[]): PermitStaff[] {
  return staff
    .filter((member) => !member.locked)
    .map((member) => ({
      id: member.id,
      name: member.name,
      role: member.role,
      title: member.title,
      email: member.email,
      profileId: null,
      locked: false,
    }));
}

function staffName(staff: StaffMember[], id: string | null) {
  if (!id) return "Unassigned";
  return staff.find((member) => member.id === id)?.name || "Assignee";
}

export function PermitStatusPill({ status }: { status: string }) {
  return (
    <span className="inline-flex rounded-full bg-[#f3efe9] px-2 py-0.5 text-xs font-medium text-[#3f3d3a]">
      {permitStatusLabel(status)}
    </span>
  );
}

export function requestPermit(jobId: string) {
  window.dispatchEvent(new CustomEvent(PERMIT_REQUEST_EVENT, { detail: jobId }));
}

export function RequestPermitDialog({
  job,
  open,
  onOpenChange,
  onCreated,
}: {
  job: { id: string; city: string; state: string; location: string };
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated?: () => void;
}) {
  const crm = useCrm();
  const people = useMemo(() => asPermitStaff(crm.staff), [crm.staff]);
  const office = people.filter((member) => isPermitOfficeStaff(member));
  const others = people.filter((member) => !isPermitOfficeStaff(member));
  const [type, setType] = useState<PermitType>("reroof");
  const [jurisdiction, setJurisdiction] = useState("");
  const [neededBy, setNeededBy] = useState("");
  const [notes, setNotes] = useState("");
  const [assigneeStaffId, setAssigneeStaffId] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [wasOpen, setWasOpen] = useState(false);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setJurisdiction(jurisdictionFromAddress(job));
      setAssigneeStaffId((current) => current || defaultPermitAssigneeId(people) || "");
    }
  }
  if (open && !assigneeStaffId) {
    const nextAssignee = defaultPermitAssigneeId(people);
    if (nextAssignee) setAssigneeStaffId(nextAssignee);
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!assigneeStaffId) {
      toast.error("Choose who will handle this permit.");
      return;
    }
    setBusy(true);
    try {
      const folder = crypto.randomUUID();
      const attachments = [];
      for (const file of files) {
        attachments.push(await uploadPermitFile(file, permitStoragePath(`requests/${folder}`, file)));
      }
      await postPermit({
        action: "create",
        jobId: job.id,
        type,
        jurisdiction,
        neededBy: neededBy || null,
        notes,
        assigneeStaffId,
        attachments,
      });
      toast.success("Permit requested.");
      onOpenChange(false);
      setNotes("");
      setFiles([]);
      onCreated?.();
      window.dispatchEvent(new Event("permits:reload"));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not request the permit.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange} unsavedGuard={false}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Request permit</DialogTitle>
          <DialogDescription>
            This opens in the permits queue as Requested. Office staff are listed first.
          </DialogDescription>
        </DialogHeader>
        <form className="grid gap-3" onSubmit={(event) => void submit(event)}>
          <label className="grid gap-1 text-sm">
            <span>Permit type</span>
            <select className={selectClass} value={type} onChange={(event) => setType(event.target.value as PermitType)}>
              {PERMIT_TYPES.map((item) => (
                <option key={item} value={item}>
                  {PERMIT_TYPE_LABELS[item]}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1 text-sm">
            <span>Jurisdiction</span>
            <Input value={jurisdiction} onChange={(event) => setJurisdiction(event.target.value)} placeholder="City, ST" />
          </label>
          <label className="grid gap-1 text-sm">
            <span>Needed by</span>
            <Input type="date" value={neededBy} onChange={(event) => setNeededBy(event.target.value)} />
          </label>
          <label className="grid gap-1 text-sm">
            <span>Assignee</span>
            <select className={selectClass} value={assigneeStaffId} onChange={(event) => setAssigneeStaffId(event.target.value)} required>
              <option value="">Choose a person</option>
              {office.length ? (
                <optgroup label="Office">
                  {office.map((member) => (
                    <option key={member.id} value={member.id}>
                      {member.name}
                    </option>
                  ))}
                </optgroup>
              ) : null}
              {others.length ? (
                <optgroup label="Everyone else">
                  {others.map((member) => (
                    <option key={member.id} value={member.id}>
                      {member.name}
                    </option>
                  ))}
                </optgroup>
              ) : null}
            </select>
          </label>
          <label className="grid gap-1 text-sm">
            <span>Notes</span>
            <Textarea value={notes} onChange={(event) => setNotes(event.target.value)} rows={3} />
          </label>
          <label className="grid gap-1 text-sm">
            <span>Attachments</span>
            <Input type="file" multiple onChange={(event) => setFiles(Array.from(event.target.files ?? []))} />
          </label>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? "Requesting…" : "Request permit"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function PermitDetailDialog({
  permit,
  jobLabel,
  open,
  onOpenChange,
  onSaved,
}: {
  permit: Permit | null;
  jobLabel: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved: () => void;
}) {
  const history = usePermitHistory(open ? permit?.id ?? null : null);
  const [status, setStatus] = useState<PermitStatus>("requested");
  const [permitNumber, setPermitNumber] = useState("");
  const [issuedOn, setIssuedOn] = useState("");
  const [expiresOn, setExpiresOn] = useState("");
  const [feeAmount, setFeeAmount] = useState("");
  const [denyReason, setDenyReason] = useState("");
  const [pdf, setPdf] = useState<File | null>(null);
  const [finalFile, setFinalFile] = useState<File | null>(null);
  const [inspectionOn, setInspectionOn] = useState("");
  const [inspectionType, setInspectionType] = useState("Final");
  const [inspectionResult, setInspectionResult] = useState<"scheduled" | "passed" | "failed">("scheduled");
  const [inspectionNotes, setInspectionNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const snapshot = permit
    ? [
        permit.id,
        permit.status,
        permit.permitNumber,
        permit.issuedOn ?? "",
        permit.expiresOn ?? "",
        permit.feeAmount ?? "",
        permit.denyReason,
        permit.permitPdfName,
        permit.finalDocumentName,
      ].join("|")
    : "";
  const [loaded, setLoaded] = useState("");
  if (permit && snapshot !== loaded) {
    setLoaded(snapshot);
    setStatus(permit.status);
    setPermitNumber(permit.permitNumber);
    setIssuedOn(permit.issuedOn ?? "");
    setExpiresOn(permit.expiresOn ?? "");
    setFeeAmount(permit.feeAmount == null ? "" : String(permit.feeAmount));
    setDenyReason(permit.denyReason);
    setPdf(null);
    setFinalFile(null);
  }

  if (!permit) return null;
  const needsIssued =
    status === "issued" ||
    status === "inspection_scheduled" ||
    status === "inspection_passed" ||
    status === "inspection_failed" ||
    status === "closed";

  async function saveStatus(event: React.FormEvent) {
    event.preventDefault();
    if (!permit) return;
    if (pdf && !isPermitPdfPath(pdf.name)) {
      toast.error("The issued permit file has to be a PDF.");
      return;
    }
    setBusy(true);
    try {
      const permitPdf = pdf ? await uploadPermitFile(pdf, permitStoragePath(permit.id, pdf)) : undefined;
      const finalDocument = finalFile
        ? await uploadPermitFile(finalFile, permitStoragePath(`${permit.id}/final`, finalFile))
        : undefined;
      await postPermit({
        action: "status",
        permitId: permit.id,
        status,
        permitNumber,
        issuedOn: issuedOn || null,
        expiresOn: expiresOn || null,
        feeAmount: feeAmount.trim() === "" ? null : Number(feeAmount),
        permitPdf,
        finalDocument,
        denyReason,
      });
      toast.success(`Permit ${permit.number} updated.`);
      onSaved();
      await history.reload();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not update the permit.");
    } finally {
      setBusy(false);
    }
  }

  async function saveInspection(event: React.FormEvent) {
    event.preventDefault();
    if (!permit) return;
    setBusy(true);
    try {
      await postPermit({
        action: "inspection",
        permitId: permit.id,
        inspectedOn: inspectionOn,
        inspectionType,
        result: inspectionResult,
        notes: inspectionNotes,
      });
      toast.success("Inspection recorded.");
      setInspectionNotes("");
      onSaved();
      await history.reload();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not record the inspection.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange} unsavedGuard={false}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>
            {permit.number} · {PERMIT_TYPE_LABELS[permit.type]}
          </DialogTitle>
          <DialogDescription>
            {jobLabel}
            {permit.jurisdiction ? ` · ${permit.jurisdiction}` : ""}
            {permit.neededBy ? ` · needed ${formatDate(permit.neededBy)}` : ""}
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4">
          <p className="text-sm text-muted-foreground">
            <PermitStatusPill status={permit.status} />
            {permit.expiresOn ? ` · expires ${formatDate(permit.expiresOn)}` : ""}
            {permit.feeAmount != null ? ` · fee ${formatMoney(permit.feeAmount)}` : ""}
          </p>
          {permit.permitPdfUrl ? (
            <a className="text-sm underline" href={permit.permitPdfUrl} target="_blank" rel="noreferrer">
              {permit.permitPdfName || "Permit PDF"}
            </a>
          ) : null}
          <form className="grid gap-3" onSubmit={(event) => void saveStatus(event)}>
            <label className="grid gap-1 text-sm">
              <span>Status</span>
              <select className={selectClass} value={status} onChange={(event) => setStatus(event.target.value as PermitStatus)}>
                {PERMIT_STATUSES.map((item) => (
                  <option key={item} value={item}>
                    {PERMIT_STATUS_LABELS[item]}
                  </option>
                ))}
              </select>
            </label>
            {needsIssued ? (
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="grid gap-1 text-sm">
                  <span>Permit number</span>
                  <Input value={permitNumber} onChange={(event) => setPermitNumber(event.target.value)} />
                </label>
                <label className="grid gap-1 text-sm">
                  <span>Fee amount</span>
                  <Input value={feeAmount} onChange={(event) => setFeeAmount(event.target.value)} inputMode="decimal" />
                </label>
                <label className="grid gap-1 text-sm">
                  <span>Issue date</span>
                  <Input type="date" value={issuedOn} onChange={(event) => setIssuedOn(event.target.value)} />
                </label>
                <label className="grid gap-1 text-sm">
                  <span>Expiration date</span>
                  <Input type="date" value={expiresOn} onChange={(event) => setExpiresOn(event.target.value)} />
                </label>
                <label className="grid gap-1 text-sm sm:col-span-2">
                  <span>Permit PDF</span>
                  <Input type="file" accept="application/pdf,.pdf" onChange={(event) => setPdf(event.target.files?.[0] ?? null)} />
                  {permit.permitPdfName ? <span className="text-xs text-muted-foreground">On file: {permit.permitPdfName}</span> : null}
                </label>
              </div>
            ) : null}
            {status === "closed" ? (
              <label className="grid gap-1 text-sm">
                <span>Final document</span>
                <Input type="file" onChange={(event) => setFinalFile(event.target.files?.[0] ?? null)} />
                {permit.finalDocumentName ? (
                  <span className="text-xs text-muted-foreground">On file: {permit.finalDocumentName}</span>
                ) : (
                  <span className="text-xs text-muted-foreground">Closing needs a passed final inspection and this file.</span>
                )}
              </label>
            ) : null}
            {status === "denied" ? (
              <label className="grid gap-1 text-sm">
                <span>Why it was denied</span>
                <Textarea value={denyReason} onChange={(event) => setDenyReason(event.target.value)} rows={2} />
              </label>
            ) : null}
            <Button type="submit" disabled={busy}>
              {busy ? "Saving…" : "Save status"}
            </Button>
          </form>
          <form className="grid gap-3 border-t pt-3" onSubmit={(event) => void saveInspection(event)}>
            <p className="text-sm font-medium">Inspection</p>
            <div className="grid gap-3 sm:grid-cols-3">
              <label className="grid gap-1 text-sm">
                <span>Date</span>
                <Input type="date" value={inspectionOn} onChange={(event) => setInspectionOn(event.target.value)} required />
              </label>
              <label className="grid gap-1 text-sm">
                <span>Type</span>
                <Input value={inspectionType} onChange={(event) => setInspectionType(event.target.value)} placeholder="Final" required />
              </label>
              <label className="grid gap-1 text-sm">
                <span>Result</span>
                <select
                  className={selectClass}
                  value={inspectionResult}
                  onChange={(event) => setInspectionResult(event.target.value as "scheduled" | "passed" | "failed")}
                >
                  {PERMIT_INSPECTION_RESULTS.map((item) => (
                    <option key={item} value={item}>
                      {PERMIT_INSPECTION_RESULT_LABELS[item]}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <Textarea value={inspectionNotes} onChange={(event) => setInspectionNotes(event.target.value)} rows={2} placeholder="Notes" />
            <Button type="submit" variant="outline" disabled={busy}>
              Record inspection
            </Button>
            {history.inspections.length ? (
              <ul className="space-y-1 text-sm">
                {history.inspections.map((inspection) => (
                  <li key={inspection.id}>
                    {formatDate(inspection.inspectedOn)} · {inspection.type} · {PERMIT_INSPECTION_RESULT_LABELS[inspection.result]}
                    {inspection.notes ? ` · ${inspection.notes}` : ""}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">No inspections yet.</p>
            )}
          </form>
          <div className="border-t pt-3">
            <p className="text-sm font-medium">Activity</p>
            {history.events.length ? (
              <ul className="mt-2 space-y-1 text-sm text-muted-foreground">
                {history.events.map((item) => (
                  <li key={item.id}>
                    {formatDate(item.createdAt)} · {item.actorName || "Permits"} · {item.body}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-sm text-muted-foreground">Status changes show up here.</p>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function JobPermits({
  job,
  onRequest,
}: {
  job: { id: string; code: string; name: string; city: string; state: string; location: string };
  onRequest?: () => void;
}) {
  const crm = useCrm();
  const { permits, error, reload } = usePermits(job.id);
  const [requestOpen, setRequestOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = permits.find((item) => item.id === selectedId) ?? null;

  useEffect(() => {
    const open = (event: Event) => {
      if ((event as CustomEvent<string>).detail !== job.id) return;
      if (onRequest) onRequest();
      else setRequestOpen(true);
    };
    window.addEventListener(PERMIT_REQUEST_EVENT, open);
    return () => window.removeEventListener(PERMIT_REQUEST_EVENT, open);
  }, [job.id, onRequest]);

  return (
    <section id="job-permits" className="rounded-xl border bg-card p-4">
      <div className="mb-3 flex items-center justify-between gap-3">
        <div>
          <h2 className="font-heading text-lg font-medium">Permits</h2>
          <p className="text-sm text-muted-foreground">Requested permits stay open until they are closed, cancelled, or denied.</p>
        </div>
        <Button type="button" size="sm" variant="outline" onClick={() => (onRequest ? onRequest() : setRequestOpen(true))}>
          Request permit
        </Button>
      </div>
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      {permits.length === 0 ? (
        <p className="text-sm text-muted-foreground">No permits on this job yet.</p>
      ) : (
        <ul className="divide-y">
          {permits.map((permit) => (
            <li key={permit.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-sm">
              <button type="button" className="font-medium hover:underline" onClick={() => setSelectedId(permit.id)}>
                {permit.number}
              </button>
              <PermitStatusPill status={permit.status} />
              <span className="text-muted-foreground">{PERMIT_TYPE_LABELS[permit.type]}</span>
              <span className="text-muted-foreground">{permit.jurisdiction || "Jurisdiction not set"}</span>
              <span className="text-muted-foreground">{staffName(crm.staff, permit.assigneeStaffId)}</span>
              {permit.expiresOn ? <span className="text-muted-foreground">Expires {formatDate(permit.expiresOn)}</span> : null}
              <Link className="ml-auto text-xs underline" href={permitBoardHref(permit.id)}>
                Queue
              </Link>
            </li>
          ))}
        </ul>
      )}
      {onRequest ? null : (
        <RequestPermitDialog job={job} open={requestOpen} onOpenChange={setRequestOpen} onCreated={() => void reload()} />
      )}
      <PermitDetailDialog
        permit={selected}
        jobLabel={`${job.code} ${job.name}`.trim()}
        open={Boolean(selected)}
        onOpenChange={(next) => {
          if (!next) setSelectedId(null);
        }}
        onSaved={() => void reload()}
      />
    </section>
  );
}
