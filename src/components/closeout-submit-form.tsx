"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Check, FileText } from "lucide-react";
import { toast } from "sonner";
import { PhotoCategoryBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import { useCrm } from "@/lib/crm-store";
import { buildJoistInvoicePdf } from "@/lib/closeout-joist-invoice-pdf";
import {
  CLOSEOUT_ACKNOWLEDGMENT,
  adjustmentBlock,
  blankCloseoutAdjustment,
  closeoutAccountingNotes,
  closeoutChecklist,
  closeoutContractBasis,
  closeoutFinalAmount,
  closeoutFormStatus,
  closeoutManager,
  closeoutRemainingLabel,
  closeoutSecondContacts,
  closeoutVentInput,
  clearCloseoutDraft,
  defaultCloseoutJobType,
  draftFromPreviousCloseout,
  joistInvoiceFilename,
  pricedAdjustments,
  readCloseoutDraft,
  writeCloseoutDraft,
  type CloseoutAdjustment,
  type CloseoutSubmitDraft,
} from "@/lib/closeout-submit";
import { formatMoney } from "@/lib/format";
import { jobAddress } from "@/lib/job-record";
import { parseMoneyDraft } from "@/lib/commission-closeout";
import { livePhotos } from "@/lib/photo-trash";
import type { Job } from "@/lib/types";
import { cn } from "@/lib/utils";

export function CloseoutSubmitForm({
  job,
  onCancel,
  onClose,
  onSubmitted,
}: {
  job: Job;
  onCancel: () => void;
  onClose?: () => void;
  onSubmitted: () => void;
}) {
  const crm = useCrm();
  const loadedFor = useRef<string | null>(null);
  const [draft, setDraft] = useState<CloseoutSubmitDraft | null>(null);
  const [busy, setBusy] = useState(false);
  const [previewing, setPreviewing] = useState(false);

  const closeout = (crm.commissionCloseouts ?? []).find((item) => item.jobId === job.id) ?? null;
  const claim = (crm.jobInsurance ?? []).find((item) => item.jobId === job.id) ?? null;

  useEffect(() => {
    if (loadedFor.current === job.id) return;
    loadedFor.current = job.id;
    const saved = readCloseoutDraft(job.id);
    setDraft(saved ?? draftFromPreviousCloseout(defaultCloseoutJobType(Boolean(claim)), closeout));
  }, [claim, closeout, job.id]);

  const photos = useMemo(() => livePhotos(crm.photos, job.id), [crm.photos, job.id]);
  const contacts = useMemo(
    () => closeoutSecondContacts(job, crm.contacts),
    [crm.contacts, job],
  );
  const estimates = useMemo(
    () => crm.estimates.filter((estimate) => estimate.jobId === job.id || (job.opportunityId && estimate.opportunityId === job.opportunityId)),
    [crm.estimates, job.id, job.opportunityId],
  );
  const estimateIds = useMemo(() => new Set(estimates.map((estimate) => estimate.id)), [estimates]);
  const lines = useMemo(
    () => crm.estimateLines.filter((line) => estimateIds.has(line.estimateId)),
    [crm.estimateLines, estimateIds],
  );

  if (!draft) {
    return <div className="min-h-0 flex-1 bg-[#f3f4f6]" />;
  }

  const clientName = crm.customerName(job);
  const address = jobAddress(job);
  const manager = closeoutManager(job.projectManager, crm.staff);
  const managerLine = manager.name ? (manager.email ? `${manager.name} · ${manager.email}` : manager.name) : "Not assigned";
  const second = draft.secondContactId
    ? crm.contacts.find((contact) => contact.id === draft.secondContactId) ?? null
    : null;
  const secondChoices = second && !contacts.some((contact) => contact.id === second.id) ? [second, ...contacts] : contacts;
  const basis = closeoutContractBasis({
    jobType: draft.jobType,
    job,
    estimates,
    lines,
    claim,
  });
  const priced = pricedAdjustments(draft.adjustments);
  const finalAmount = closeoutFinalAmount(basis.zsow, draft.adjustments);
  const checklist = closeoutChecklist(draft);
  const status = closeoutFormStatus(job.status);
  const invoiceName = joistInvoiceFilename(job.code);
  const amountsIssue = adjustmentBlock(draft.adjustments);
  const jobLabel = [job.code, clientName].filter(Boolean).join(" · ") || job.name;

  function patch(next: Partial<CloseoutSubmitDraft>) {
    setDraft((current) => (current ? { ...current, ...next } : current));
  }

  function updateLine(id: string, next: Partial<CloseoutAdjustment>) {
    setDraft((current) =>
      current
        ? {
            ...current,
            adjustments: current.adjustments.map((line) => (line.id === id ? { ...line, ...next } : line)),
          }
        : current,
    );
  }

  async function invoiceFile() {
    const built = await buildJoistInvoicePdf({
      companyName: crm.company.name,
      jobCode: job.code,
      clientName,
      address,
      projectManager: managerLine === "Not assigned" ? "" : managerLine,
      jobType: draft!.jobType,
      zsow: basis.zsow,
      lines: priced,
      finalAmount,
    });
    return { file: new File([built.blob], built.name, { type: "application/pdf" }), blob: built.blob, name: built.name };
  }

  async function previewInvoice() {
    if (previewing) return;
    setPreviewing(true);
    try {
      const { blob, name } = await invoiceFile();
      const url = URL.createObjectURL(blob);
      const opened = window.open(url, "_blank", "noopener");
      if (!opened) {
        const link = document.createElement("a");
        link.href = url;
        link.download = name;
        link.click();
      }
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not build the joist invoice.");
    } finally {
      setPreviewing(false);
    }
  }

  function saveDraft() {
    if (!draft) return;
    if (!writeCloseoutDraft(job.id, draft)) {
      toast.error("Could not save this draft in the browser.");
      return;
    }
    toast.success("Draft saved.");
  }

  async function send() {
    if (!draft || !checklist.ready || busy) return;
    setBusy(true);
    try {
      const { file } = await invoiceFile();
      const saved = await crm.addJobFiles(job.id, [file]);
      if (saved.length === 0) return;
      const secondLine = second
        ? [second.name.trim(), second.email.trim()].filter(Boolean).join(" · ")
        : "";
      const submitted = await crm.submitCommissionCloseout(
        job.id,
        closeoutAccountingNotes({
          notes: draft.notes,
          jobType: draft.jobType,
          zsow: basis.zsow,
          finalAmount,
          adjustments: priced,
          secondContact: secondLine,
          invoiceName: file.name,
        }),
        closeoutVentInput(draft),
      );
      if (!submitted) return;
      clearCloseoutDraft(job.id);
      onSubmitted();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not send this closeout.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      className="flex h-full min-h-0 flex-col bg-[#f3f4f6]"
      onSubmit={(event) => {
        event.preventDefault();
        void send();
      }}
    >
      <header className="shrink-0 px-4 pt-4 pb-3 sm:px-6">
        <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
          <button type="button" className="hover:text-foreground" onClick={onClose ?? onCancel}>
            Jobs
          </button>
          <span aria-hidden="true">/</span>
          <button type="button" className="hover:text-foreground" onClick={onCancel}>
            {jobLabel}
          </button>
          <span aria-hidden="true">/</span>
          <span className="text-foreground">Closeout</span>
        </nav>
        <div className="mt-3 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="font-heading text-[1.65rem] leading-tight font-medium">Send for closeout</h1>
            <p className="mt-1 max-w-xl text-sm text-muted-foreground">
              Everything accounting needs to close this job, pulled from the job where we already have it.
            </p>
          </div>
          <p className={cn("text-sm font-medium", status.ready ? "text-[#d97706]" : "text-muted-foreground")}>
            Status: {status.label}
          </p>
        </div>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-5 sm:px-6">
        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_17.5rem]">
          <div className="space-y-4">
            <Section
              index="1"
              title="Job & contacts"
              aside={<span className="text-xs text-muted-foreground">Auto-filled from the job</span>}
            >
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Client" value={clientName || "No client"} />
                <Field label="Job code" value={job.code || "No job code"} />
                <Field label="Project address" value={address || "No job-site address"} />
                <Field label="Project manager" value={managerLine} />
                <label className="block">
                  <span className="text-xs text-muted-foreground">Second contact (optional)</span>
                  <select
                    className="mt-1 h-10 w-full rounded-lg border bg-background px-3 text-sm"
                    value={draft.secondContactId}
                    onChange={(event) => patch({ secondContactId: event.target.value })}
                  >
                    <option value="">None</option>
                    {secondChoices.map((contact) => (
                      <option key={contact.id} value={contact.id}>
                        {contact.name.trim() || "Unnamed contact"}
                      </option>
                    ))}
                  </select>
                </label>
                <Field
                  label="Second contact email"
                  value={second?.email.trim() || "Fills in when you pick a contact"}
                  muted={!second?.email.trim()}
                />
              </div>
            </Section>

            <Section index="2" title="Job type & amounts">
              <div className="grid gap-3 sm:grid-cols-2">
                <JobTypeCard
                  selected={draft.jobType === "straight_bid"}
                  title="Straight bid"
                  detail="Homeowner pays from the signed estimate"
                  onSelect={() => patch({ jobType: "straight_bid" })}
                />
                <JobTypeCard
                  selected={draft.jobType === "insurance"}
                  title="Insurance claim"
                  detail="Carrier scope, deductible and depreciation"
                  onSelect={() => patch({ jobType: "insurance" })}
                />
              </div>
              <div className="mt-5 flex flex-wrap items-end justify-between gap-3">
                <div>
                  <p className="text-xs text-muted-foreground">ZSOW (contract amount)</p>
                  <p className="mt-1 text-[1.7rem] leading-none font-semibold tracking-tight tabular-nums">
                    {formatMoney(basis.zsow)}
                  </p>
                </div>
                <p className="rounded-full bg-[#f3f4f6] px-2.5 py-1 text-xs text-muted-foreground">{basis.caption}</p>
              </div>
              <div className="mt-5">
                <p className="text-sm font-medium">Additions & deductions</p>
                <div className="mt-2 overflow-x-auto">
                  <div className="grid min-w-[36rem] grid-cols-[9.5rem_minmax(0,1fr)_8.5rem_2rem] gap-2 border-b px-1 py-2 text-xs text-muted-foreground">
                    <span>Type</span>
                    <span>Description</span>
                    <span className="text-right">Amount</span>
                    <span className="sr-only">Remove</span>
                  </div>
                  {draft.adjustments.map((line) => (
                    <div
                      key={line.id}
                      className="grid min-w-[36rem] grid-cols-[9.5rem_minmax(0,1fr)_8.5rem_2rem] items-center gap-2 border-b px-1 py-2"
                    >
                      <select
                        aria-label="Adjustment type"
                        className={cn(
                          "h-8 rounded-md border bg-transparent px-2 text-sm font-medium",
                          line.kind === "deduction" ? "text-primary" : "text-emerald-700",
                        )}
                        value={line.kind}
                        onChange={(event) =>
                          updateLine(line.id, { kind: event.target.value === "deduction" ? "deduction" : "addition" })
                        }
                      >
                        <option value="addition">Addition</option>
                        <option value="deduction">Deduction</option>
                      </select>
                      <input
                        aria-label="Description"
                        value={line.description}
                        onChange={(event) => updateLine(line.id, { description: event.target.value })}
                        className="h-8 min-w-0 rounded-md border bg-transparent px-2 text-sm outline-none focus-visible:border-ring"
                      />
                      <AmountField
                        value={line.amount}
                        deduction={line.kind === "deduction"}
                        onChange={(amount) => updateLine(line.id, { amount })}
                      />
                      <button
                        type="button"
                        className="text-sm text-muted-foreground hover:text-foreground"
                        aria-label="Remove adjustment"
                        onClick={() =>
                          patch({ adjustments: draft.adjustments.filter((item) => item.id !== line.id) })
                        }
                      >
                        ×
                      </button>
                    </div>
                  ))}
                </div>
                {amountsIssue ? <p className="mt-2 text-xs text-primary">{amountsIssue}</p> : null}
                <button
                  type="button"
                  className="mt-3 text-sm font-medium text-primary"
                  onClick={() =>
                    patch({ adjustments: [...draft.adjustments, blankCloseoutAdjustment(crypto.randomUUID())] })
                  }
                >
                  + Add line
                </button>
              </div>
              <div className="mt-4 flex items-center justify-between gap-3 border-t pt-3 text-sm font-medium">
                <span>Final amount to collect</span>
                <span className="tabular-nums">{formatMoney(finalAmount)}</span>
              </div>
              <div className="mt-4 flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-3">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-white">
                  <FileText className="size-4" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{invoiceName}</span>
                  <span className="block text-xs text-muted-foreground">
                    Built from the lines above and saved to the job&apos;s Files tab when you send. No Dropbox upload needed.
                  </span>
                </span>
                <button
                  type="button"
                  className="shrink-0 text-sm font-medium text-primary disabled:opacity-50"
                  disabled={previewing}
                  onClick={() => void previewInvoice()}
                >
                  {previewing ? "Building…" : "Preview"}
                </button>
              </div>
            </Section>

            <Section
              index="3"
              title="Vent pipe photos"
              aside={
                checklist.ventsReady ? null : <span className="text-sm font-medium text-primary">Needs a reason</span>
              }
            >
              <p className="text-sm text-muted-foreground">
                Pick them from the job&apos;s photos, or explain why there are none
              </p>
              {draft.ventMode === "photos" ? (
                <div className="mt-3 space-y-3">
                  {photos.length === 0 ? (
                    <p className="rounded-xl border border-primary/40 bg-[#fff7f7] px-3 py-4 text-sm">
                      This job has no photos yet.
                    </p>
                  ) : (
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                      {photos.map((photo) => {
                        const chosen = draft.ventPhotoIds.includes(photo.id);
                        const label = photo.caption.trim() || "Job photo";
                        return (
                          <button
                            key={photo.id}
                            type="button"
                            aria-pressed={chosen}
                            aria-label={chosen ? `Remove ${label}` : `Choose ${label} as a vent pipe photo`}
                            onClick={() => {
                              const ventPhotoIds = chosen
                                ? draft.ventPhotoIds.filter((id) => id !== photo.id)
                                : [...draft.ventPhotoIds, photo.id];
                              patch({ ventMode: "photos", ventPhotoIds, ventNote: "" });
                            }}
                            className={cn(
                              "relative overflow-hidden rounded-xl border text-left",
                              chosen && "ring-2 ring-primary",
                            )}
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={photo.imageUrl} alt="" className="aspect-[4/3] w-full object-cover" />
                            <PhotoCategoryBadge
                              category={photo.category}
                              className="absolute top-2 right-2 border-white/20 bg-black/55 text-white"
                            />
                            {chosen ? (
                              <span className="absolute top-2 left-2 flex size-6 items-center justify-center rounded-full bg-primary text-primary-foreground">
                                <Check className="size-3.5" />
                              </span>
                            ) : null}
                          </button>
                        );
                      })}
                    </div>
                  )}
                  <button
                    type="button"
                    className="text-sm font-medium text-primary"
                    onClick={() => patch({ ventMode: "reason", ventPhotoIds: [] })}
                  >
                    Explain why there are none instead
                  </button>
                </div>
              ) : (
                <div className="mt-3 rounded-xl border border-primary/50 bg-[#fff7f7] p-3">
                  <p className="text-sm font-medium">Vent pipes</p>
                  <p className="mt-1 text-sm text-muted-foreground">
                    No vent pipe photos on this job. Tell accounting why.
                  </p>
                  <Textarea
                    value={draft.ventNote}
                    onChange={(event) => patch({ ventNote: event.target.value, ventPhotoIds: [] })}
                    placeholder="e.g. Roof has no plumbing vents; exhaust runs through the side wall"
                    aria-label="Why this job has no vent pipe photos"
                    className="mt-3 min-h-20 bg-white"
                  />
                  <button
                    type="button"
                    className="mt-3 text-sm font-medium text-primary"
                    onClick={() => patch({ ventMode: "photos", ventNote: "" })}
                  >
                    Choose photos instead
                  </button>
                </div>
              )}
            </Section>

            <Section index="4" title="Notes & sign-off">
              <label className="block">
                <span className="text-xs text-muted-foreground">Notes to the accounting team</span>
                <Textarea
                  value={draft.notes}
                  onChange={(event) => patch({ notes: event.target.value })}
                  placeholder="Anything accounting should know before invoicing"
                  aria-label="Notes to the accounting team"
                  className="mt-1 min-h-24"
                />
              </label>
              <label className="mt-4 flex items-start gap-3 rounded-xl border p-3 text-sm leading-5">
                <Checkbox
                  checked={draft.acknowledged}
                  onCheckedChange={(checked) => patch({ acknowledged: checked === true })}
                  aria-label="Acknowledge the closeout terms"
                  className="mt-0.5"
                />
                <span>{CLOSEOUT_ACKNOWLEDGMENT}</span>
              </label>
            </Section>
          </div>

          <aside className="space-y-4 lg:sticky lg:top-0">
            <section className="rounded-xl border border-[#e6e6e6] bg-white p-4 shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
              <div className="flex items-start justify-between gap-3">
                <h2 className="text-[15px] font-semibold">Ready to send?</h2>
                <p className={cn("text-right text-xs font-medium", status.ready ? "text-[#d97706]" : "text-muted-foreground")}>
                  Status: {status.label}
                </p>
              </div>
              <p className="mt-1 text-sm text-muted-foreground">{closeoutRemainingLabel(checklist.remaining)}</p>
              <div className="mt-4 space-y-3">
                <ReadyRow ready title="Job & contacts" detail="Filled from the job" />
                <ReadyRow ready={checklist.amountsReady} title="ZSOW & adjustments" detail={checklist.amountsDetail} />
                <ReadyRow ready={checklist.ventsReady} title="Vent pipe photos" detail={checklist.ventsDetail} />
                <ReadyRow
                  ready={checklist.acknowledgmentReady}
                  title="Acknowledgment"
                  detail={checklist.acknowledgmentDetail}
                />
              </div>
            </section>
            <section className="rounded-xl border border-[#e6e6e6] bg-white p-4 shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
              <h2 className="text-[15px] font-semibold">After you send</h2>
              <ol className="mt-3 space-y-2 text-sm text-muted-foreground">
                <li>1. The closeout lands in Accounting&apos;s queue.</li>
                <li>2. The joist invoice is saved on the job&apos;s Files tab with the summary.</li>
                <li>3. If accounting sends it back, you&apos;ll see their note on the job.</li>
              </ol>
            </section>
          </aside>
        </div>
      </div>

      <footer className="flex shrink-0 items-center justify-end gap-2 border-t bg-white px-4 py-3 sm:px-6">
        <Button type="button" variant="outline" className="h-9 rounded-lg bg-white px-4" disabled={busy} onClick={onCancel}>
          Cancel
        </Button>
        <Button type="button" variant="outline" className="h-9 rounded-lg bg-white px-4" disabled={busy} onClick={saveDraft}>
          Save draft
        </Button>
        <Button
          type="submit"
          disabled={!checklist.ready || busy}
          className="h-9 rounded-lg px-4 disabled:bg-primary/40 disabled:text-white disabled:opacity-100"
        >
          {busy ? "Sending…" : "Send for closeout"}
        </Button>
      </footer>
    </form>
  );
}

function Section({
  index,
  title,
  aside,
  children,
}: {
  index: string;
  title: string;
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="rounded-xl border border-[#e6e6e6] bg-white p-4 shadow-[0_1px_2px_rgba(16,24,40,0.04)] sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <h2 className="text-[15px] font-semibold">
          {index} · {title}
        </h2>
        {aside}
      </div>
      <div className="mt-4">{children}</div>
    </section>
  );
}

function Field({ label, value, muted = false }: { label: string; value: string; muted?: boolean }) {
  return (
    <div>
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={cn("mt-1 text-sm", muted ? "text-muted-foreground" : "font-medium")}>{value}</p>
    </div>
  );
}

function JobTypeCard({
  selected,
  title,
  detail,
  onSelect,
}: {
  selected: boolean;
  title: string;
  detail: string;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onSelect}
      className={cn(
        "rounded-xl border px-4 py-3 text-left",
        selected ? "border-primary bg-[#fff7f7] ring-1 ring-primary" : "border-[#e6e6e6] bg-white",
      )}
    >
      <span className="block text-sm font-semibold">{title}</span>
      <span className="mt-0.5 block text-xs text-muted-foreground">{detail}</span>
    </button>
  );
}

function ReadyRow({ ready, title, detail }: { ready: boolean; title: string; detail: string }) {
  return (
    <div className="flex gap-3">
      <span
        className={cn(
          "mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full",
          ready ? "bg-emerald-600 text-white" : "border border-primary",
        )}
        aria-hidden="true"
      >
        {ready ? <Check className="size-3" /> : null}
      </span>
      <div>
        <p className="text-sm font-medium">{title}</p>
        <p className={cn("text-xs", ready ? "text-muted-foreground" : "text-primary")}>{detail}</p>
      </div>
    </div>
  );
}

function AmountField({
  value,
  deduction,
  onChange,
}: {
  value: string;
  deduction: boolean;
  onChange: (value: string) => void;
}) {
  const [focused, setFocused] = useState(false);
  const parsed = parseMoneyDraft(value.replace(/[$,\s]/g, ""));
  const shown = !focused && value.trim() && parsed != null ? `${deduction ? "−" : "+"}${formatMoney(parsed)}` : value;
  return (
    <input
      aria-label="Amount"
      inputMode="decimal"
      value={shown}
      placeholder="0.00"
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      onChange={(event) => onChange(event.target.value)}
      className="h-8 rounded-md border bg-transparent px-2 text-right text-sm tabular-nums outline-none focus-visible:border-ring"
    />
  );
}
