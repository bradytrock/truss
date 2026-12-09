"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Trash2, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { CurrencyInput } from "@/components/currency-input";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { EmptyState } from "@/components/page-chrome";
import { useCrm } from "@/lib/crm-store";
import { moneyAmount } from "@/lib/money-input";
import { formatCurrencyFull, formatDate, formatMoney } from "@/lib/format";
import { formatJobSite } from "@/lib/leads";
import {
  HOMESTEAD_LABELS,
  HOMESTEAD_STATUSES,
  LIEN_ROLE_LABELS,
  LIEN_TILE_DISCLAIMER,
  LIEN_TILE_STAGE_LABELS,
  US_STATES,
  WAIVER_CONDITIONS,
  WAIVER_CONDITION_LABELS,
  WAIVER_DIRECTIONS,
  WAIVER_DIRECTION_LABELS,
  WAIVER_SCOPES,
  WAIVER_SCOPE_LABELS,
  addCalendarDays,
  daysBetween,
  emptyJobLien,
  emptyLienWaiver,
  filingDeadlineIsLocked,
  filingDeadlinePhrase,
  foreclosureDeadline,
  isoDateOnly,
  knownStateCode,
  lienReminderDates,
  lienRuleForState,
  lienStateMismatch,
  lienStateName,
  projectedFilingDeadline,
  waiverTitle,
  withLienDeadlines,
  type HomesteadStatus,
  type JobLien,
  type LienReminder,
  type LienStatus,
  type LienWaiver,
  type WaiverCondition,
  type WaiverDirection,
  type WaiverScope,
} from "@/lib/liens";
import { publicObjectUrl } from "@/lib/storage/urls";
import { JOB_MARKET_LABELS } from "@/lib/types";
import { cn } from "@/lib/utils";
import type { Job } from "@/lib/types";

const NOTICE_MARKER = "Notice of intent draft";
const AFFIDAVIT_MARKER = "Lien affidavit worksheet";
const RELEASE_MARKER = "Release of lien worksheet";

const TRACKED_FIELDS = [
  "state",
  "status",
  "firstFurnishedDate",
  "lastFurnishedDate",
  "preLienNoticeSentDate",
  "lienFiledDate",
  "lienReleaseDate",
  "amountOwed",
  "notes",
  "countyRecorder",
  "homestead",
] as const satisfies readonly (keyof JobLien)[];

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block space-y-1.5">
      <span className="text-xs text-muted-foreground">{label}</span>
      {children}
      {hint ? <span className="block text-xs text-muted-foreground">{hint}</span> : null}
    </label>
  );
}

function todayIso() {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

function changedFields(current: JobLien, baseline: JobLien) {
  return TRACKED_FIELDS.filter((key) => (current[key] ?? "") !== (baseline[key] ?? ""));
}

function stageIndex(status: LienStatus) {
  if (status === "notice_sent") return 1;
  if (status === "filed") return 2;
  if (status === "paid" || status === "released") return 3;
  if (status === "not_needed") return null;
  return 0;
}

function nextHomestead(status: HomesteadStatus): HomesteadStatus {
  const index = HOMESTEAD_STATUSES.indexOf(status);
  return HOMESTEAD_STATUSES[(index + 1) % HOMESTEAD_STATUSES.length] ?? "unknown";
}

function worksheet(kind: "notice" | "affidavit" | "release", lien: JobLien, address: string) {
  const heading =
    kind === "notice"
      ? `${NOTICE_MARKER} — not a legal form. Have your attorney review it before sending.`
      : kind === "affidavit"
        ? `${AFFIDAVIT_MARKER} — not a form to file. Have your attorney prepare the affidavit.`
        : `${RELEASE_MARKER} — not a form to file. Have your attorney prepare the release.`;
  return [
    heading,
    `Owner: ${lien.ownerName || "the owner"}`,
    `Property: ${address || "the job site"}`,
    `Amount still open: ${formatCurrencyFull(lien.amountOwed)}`,
  ].join("\n");
}

function reminderTitle(label: string) {
  return `Lien reminder · ${label}`;
}

function reminderAudience(item: LienReminder, projectManager: string) {
  if (item.audience === "pm") {
    return projectManager ? `Text + email to ${projectManager} (PM)` : "Text + email to the project manager";
  }
  return "Text + email to PM and office";
}

export function JobLiensPanel({
  job,
  readOnly = false,
  financials = null,
}: {
  job: Job;
  readOnly?: boolean;
  financials?: { invoiced: number; draftEstimate: number } | null;
}) {
  const crm = useCrm();
  const saved = (crm.jobLiens ?? []).find((item) => item.jobId === job.id);
  const waivers = (crm.lienWaivers ?? []).filter((item) => item.jobId === job.id);
  const propertyAddress = formatJobSite(job) || job.location;
  const ownerOnFile = crm.contacts.find((item) => item.id === job.primaryContactId)?.name ?? "";

  return (
    <div className="space-y-8">
      {readOnly && !saved ? (
        <EmptyState
          title="No lien file yet"
          description="Furnished dates, the filing deadline, and lien waivers show up here once the office starts a file."
        />
      ) : (
        <LienTile
          key={`${saved?.id ?? "new"}:${saved?.updatedAt ?? ""}`}
          job={job}
          saved={saved}
          readOnly={readOnly}
          propertyAddress={propertyAddress}
          ownerOnFile={ownerOnFile}
          financials={financials}
          onSave={crm.saveJobLien}
        />
      )}
      {saved ? (
        <WaiverList
          jobId={job.id}
          lienId={saved.id}
          waivers={waivers}
          readOnly={readOnly}
          onSave={crm.saveLienWaiver}
          onDelete={crm.deleteLienWaiver}
        />
      ) : null}
    </div>
  );
}

function LienTile({
  job,
  saved,
  readOnly,
  propertyAddress,
  ownerOnFile,
  financials,
  onSave,
}: {
  job: Job;
  saved: JobLien | undefined;
  readOnly: boolean;
  propertyAddress: string;
  ownerOnFile: string;
  financials: { invoiced: number; draftEstimate: number } | null;
  onSave: (record: JobLien) => Promise<JobLien | null>;
}) {
  const crm = useCrm();
  const jobStart = isoDateOnly(job.startDate);
  const [draft, setDraft] = useState<JobLien>(() => {
    const next = seedLien(job, saved, propertyAddress, ownerOnFile, jobStart);
    if (!saved && financials?.draftEstimate && next.amountOwed <= 0) {
      return { ...next, amountOwed: financials.draftEstimate };
    }
    return next;
  });
  const [baseline, setBaseline] = useState(draft);
  const amountTouched = useRef(false);
  const [saving, setSaving] = useState(false);
  const [contractAttached, setContractAttached] = useState(false);
  const contractInput = useRef<HTMLInputElement>(null);
  const today = todayIso();

  useEffect(() => {
    if (saved || !financials?.draftEstimate || amountTouched.current) return;
    const amount = financials.draftEstimate;
    setDraft((current) => (current.amountOwed > 0 ? current : { ...current, amountOwed: amount }));
    setBaseline((current) => (current.amountOwed > 0 ? current : { ...current, amountOwed: amount }));
  }, [financials?.draftEstimate, saved]);

  const preview = withLienDeadlines({ ...draft, propertyAddress: propertyAddress || draft.propertyAddress });
  const rule = lienRuleForState(preview.state);
  const propertyCode = knownStateCode(job.state);
  const mismatch = lienStateMismatch(preview.state, job.state);
  const projected = filingDeadlineIsLocked(preview) ? preview.lienFilingDeadline : projectedFilingDeadline(preview);
  const locked = filingDeadlineIsLocked(preview);
  const days = projected ? daysBetween(today, projected) : null;
  const stage = stageIndex(preview.status);
  const changes = changedFields(draft, baseline);
  const canSave = !readOnly && (changes.length > 0 || !saved);
  const suggestedAmount =
    financials == null ? 0 : financials.draftEstimate > 0 ? financials.draftEstimate : financials.invoiced;
  const amountAtRisk = draft.amountOwed > 0 ? draft.amountOwed : suggestedAmount;
  const texasFile = propertyCode === "TX" || preview.state === "TX";
  const paidOff = preview.status === "paid" || preview.status === "released";
  const market = JOB_MARKET_LABELS[job.market] ?? "Residential";
  const openedBy = crm.effectiveStaff?.name || job.projectManager || "the office";
  const contractOnFile =
    contractAttached ||
    (crm.jobFiles ?? []).some((file) => file.jobId === job.id && /contract|agreement/i.test(file.name));
  const reminders = lienReminderDates(projected);
  const jobTasks = crm.tasks.filter((task) => task.relatedType === "job" && task.relatedId === job.id);
  const lienNotes = crm.activities.filter(
    (item) => item.entityType === "job" && item.entityId === job.id && /lien/i.test(item.body),
  );

  function patch(partial: Partial<JobLien>) {
    if ("amountOwed" in partial) amountTouched.current = true;
    setDraft((current) => ({ ...current, ...partial }));
  }

  function discard() {
    setDraft(baseline);
  }

  async function persist() {
    if (!canSave) return;
    setSaving(true);
    const savedRecord = await onSave({
      ...draft,
      ownerName: draft.ownerName || ownerOnFile,
      propertyAddress: propertyAddress || draft.propertyAddress,
    });
    if (savedRecord) {
      setDraft(savedRecord);
      setBaseline(savedRecord);
    }
    setSaving(false);
  }

  function goToStage(index: number) {
    if (readOnly) return;
    if (index === 0) {
      patch({
        status: "monitoring",
        preLienNoticeSentDate: null,
        lienFiledDate: null,
        lienReleaseDate: null,
      });
      return;
    }
    if (index === 1) {
      patch({
        status: "notice_sent",
        preLienNoticeSentDate: draft.preLienNoticeSentDate || today,
        lienFiledDate: null,
        lienReleaseDate: null,
      });
      return;
    }
    if (index === 2) {
      patch({
        status: "filed",
        preLienNoticeSentDate: draft.preLienNoticeSentDate || today,
        lienFiledDate: draft.lienFiledDate || today,
        lienReleaseDate: null,
      });
      return;
    }
    if (draft.status === "paid" || draft.status === "released") return;
    patch({ status: "paid" });
  }

  function insertWorksheet(kind: "notice" | "affidavit" | "release") {
    const block = worksheet(kind, preview, propertyAddress || draft.propertyAddress);
    if (draft.notes.includes(block.slice(0, 24))) {
      toast.message("That draft is already in the notes.");
      return;
    }
    patch({ notes: draft.notes.trim() ? `${draft.notes.trim()}\n\n${block}` : block });
    toast.message("Draft added to the notes. Have your attorney review it before you send or file anything.");
  }

  async function attachContract(file: File | undefined) {
    if (!file || readOnly) return;
    try {
      const savedFiles = await crm.addJobFiles(job.id, [file]);
      if (savedFiles.length > 0) {
        setContractAttached(true);
        toast.success("Contract attached to the job files.");
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not attach the contract.");
    } finally {
      if (contractInput.current) contractInput.current.value = "";
    }
  }

  async function addReminder() {
    const next = reminders.find((item) => !jobTasks.some((task) => task.title === reminderTitle(item.label)));
    if (!next) {
      toast.message(projected ? "Those filing reminders are already on the task list." : "Set a completion date first.");
      return;
    }
    try {
      const task = await crm.addTask({
        title: reminderTitle(next.label),
        dueAt: next.date,
        relatedType: "job",
        relatedId: job.id,
        assignee: job.projectManager || openedBy,
        notes: reminderAudience(next, job.projectManager),
      });
      if (task) toast.success("Reminder added to the task list.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not add the reminder.");
    }
  }

  const anchor = isoDateOnly(preview.lastFurnishedDate) ?? isoDateOnly(preview.firstFurnishedDate);
  const span = projected && anchor ? daysBetween(anchor, projected) : null;
  const elapsed = anchor ? daysBetween(anchor, today) : null;
  const progress =
    span && span > 0 && elapsed != null ? Math.min(100, Math.max(8, Math.round((elapsed / span) * 100))) : 12;

  let deadlineHeadline = "No date";
  let deadlineDetail = "Set the first furnished date to estimate a deadline.";
  if (preview.lienFiledDate && (preview.status === "filed" || paidOff)) {
    deadlineHeadline = "Filed";
    deadlineDetail = `Lien affidavit filed ${formatDate(preview.lienFiledDate)}`;
  } else if (projected && days != null) {
    if (days < 0) {
      const late = Math.abs(days);
      deadlineHeadline = late === 1 ? "1 day" : `${late} days`;
      deadlineDetail = `Filing deadline passed ${formatDate(projected)}`;
    } else if (days === 0) {
      deadlineHeadline = "Today";
      deadlineDetail = `File lien affidavit by ${formatDate(projected)}`;
    } else {
      deadlineHeadline = days === 1 ? "1 day" : `${days} days`;
      deadlineDetail = `File lien affidavit by ${formatDate(projected)}`;
    }
  }

  const draftLabel =
    preview.status === "filed" ? "Draft release" : preview.status === "notice_sent" ? "Draft lien affidavit" : "Draft notice of intent";

  return (
    <section className="overflow-hidden rounded-2xl border bg-card shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
      <div className="space-y-5 p-4 sm:p-5">
        {mismatch ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3">
            <p className="flex min-w-0 items-start gap-2 text-sm text-red-950">
              <TriangleAlert className="mt-0.5 size-4 shrink-0 text-primary" />
              <span>
                Lien rules are set to {lienStateName(preview.state)}, but this property is in {lienStateName(mismatch)}.
                Lien law follows the property&apos;s state, so every date below would be wrong.
              </span>
            </p>
            {readOnly ? null : (
              <Button type="button" size="sm" className="rounded-lg" onClick={() => patch({ state: mismatch })}>
                Switch to {lienStateName(mismatch)}
              </Button>
            )}
          </div>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <ol className="flex flex-wrap items-center gap-2">
            {LIEN_TILE_STAGE_LABELS.map((label, index) => {
              const place = stage == null ? "upcoming" : index < stage ? "done" : index === stage ? "current" : index === stage + 1 ? "next" : "upcoming";
              return (
                <li key={label} className="flex items-center gap-2">
                  {index > 0 ? <span className="hidden h-px w-5 bg-border sm:block" aria-hidden /> : null}
                  <button
                    type="button"
                    disabled={readOnly}
                    aria-current={place === "current" ? "step" : undefined}
                    onClick={() => goToStage(index)}
                    className={cn(
                      "inline-flex items-center gap-2 rounded-full border px-2.5 py-1 text-sm disabled:opacity-60",
                      place === "current" && "border-neutral-950 bg-neutral-950 text-white",
                      place === "next" && "border-blue-500 bg-card text-foreground",
                      place === "done" && "border-neutral-300 bg-card text-foreground",
                      place === "upcoming" && "border-border bg-card text-muted-foreground",
                    )}
                  >
                    <span
                      className={cn(
                        "flex size-5 items-center justify-center rounded-full text-[11px] font-medium",
                        place === "current" && "bg-white/15 text-white",
                        place === "next" && "border border-blue-500 text-blue-600",
                        place === "done" && "bg-neutral-950 text-white",
                        place === "upcoming" && "bg-muted text-muted-foreground",
                      )}
                    >
                      {index + 1}
                    </span>
                    {label}
                  </button>
                </li>
              );
            })}
          </ol>
          {readOnly || preview.status === "not_needed" ? null : (
            <div className="flex flex-wrap items-center gap-2">
              {paidOff ? null : (
                <Button type="button" variant="outline" className="rounded-lg bg-card" onClick={() => goToStage(3)}>
                  Mark paid in full
                </Button>
              )}
              {paidOff ? null : (
                <Button
                  type="button"
                  className="rounded-lg bg-neutral-950 text-white hover:bg-neutral-800"
                  onClick={() =>
                    insertWorksheet(preview.status === "filed" ? "release" : preview.status === "notice_sent" ? "affidavit" : "notice")
                  }
                >
                  {draftLabel}
                </Button>
              )}
            </div>
          )}
        </div>

        {preview.status === "not_needed" ? (
          <p className="text-sm text-muted-foreground">This file is marked not needed. Resume tracking to put it back on the deadline list.</p>
        ) : null}

        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <article className="flex min-h-36 flex-col justify-between rounded-xl bg-neutral-950 p-4 text-white">
            <p className="text-[11px] font-semibold tracking-[0.14em] text-white/60 uppercase">Next deadline</p>
            <div>
              <p className="font-heading text-4xl font-medium tracking-tight tabular-nums">{deadlineHeadline}</p>
              <p className="mt-1 text-sm text-white/80">{deadlineDetail}</p>
              {projected ? (
                <div className="mt-3 h-1 w-16 overflow-hidden rounded-full bg-white/20">
                  <div className="h-full rounded-full bg-primary" style={{ width: `${progress}%` }} />
                </div>
              ) : null}
            </div>
          </article>

          <article className="flex min-h-36 flex-col rounded-xl border bg-card p-4">
            <p className="text-[11px] font-semibold tracking-[0.14em] text-muted-foreground uppercase">Amount at risk</p>
            <p className="mt-3 font-heading text-3xl font-medium tracking-tight tabular-nums">{formatMoney(amountAtRisk)}</p>
            <p className="mt-auto pt-3 text-xs text-muted-foreground">
              {financials ? (
                <>
                  From est. draft · {formatCurrencyFull(financials.invoiced)} invoiced
                  {readOnly ? null : (
                    <>
                      {" "}
                      ·{" "}
                      <button
                        type="button"
                        className="font-medium text-primary hover:underline"
                        onClick={() => patch({ amountOwed: suggestedAmount })}
                      >
                        Sync from Financials
                      </button>
                    </>
                  )}
                </>
              ) : (
                "Entered on this file"
              )}
            </p>
          </article>

          <article className="flex min-h-36 flex-col rounded-xl border bg-card p-4">
            <p className="text-[11px] font-semibold tracking-[0.14em] text-muted-foreground uppercase">Your role</p>
            <p className="mt-3 text-lg font-medium">{rule ? LIEN_ROLE_LABELS[rule.role] : "No rule seeded"}</p>
            <p className="mt-auto pt-3 text-xs text-muted-foreground">
              {market} · {rule?.citation ?? (rule ? `${rule.name} rule table` : lienStateName(preview.state))}
            </p>
          </article>

          <article
            className={cn(
              "flex min-h-36 flex-col rounded-xl border p-4",
              texasFile && preview.homestead === "unknown" ? "border-amber-200 bg-amber-50" : "bg-card",
            )}
          >
            <p
              className={cn(
                "text-[11px] font-semibold tracking-[0.14em] uppercase",
                texasFile && preview.homestead === "unknown" ? "text-amber-800/80" : "text-muted-foreground",
              )}
            >
              Homestead
            </p>
            {readOnly ? (
              <p className="mt-3 text-lg font-medium">{HOMESTEAD_LABELS[preview.homestead]}</p>
            ) : (
              <button
                type="button"
                className="mt-3 text-left text-lg font-medium hover:underline"
                onClick={() => patch({ homestead: nextHomestead(preview.homestead) })}
              >
                {HOMESTEAD_LABELS[preview.homestead]}
              </button>
            )}
            <p className="mt-auto pt-3 text-xs text-muted-foreground">
              {preview.homestead === "confirmed"
                ? "Marked as the owner's homestead."
                : preview.homestead === "not_homestead"
                  ? "Marked as not a homestead."
                  : texasFile
                    ? "Homestead liens need a signed contract before work."
                    : "This state's rule table does not add a homestead step."}{" "}
              {readOnly ? null : (
                <button type="button" className="font-medium text-primary hover:underline" onClick={() => contractInput.current?.click()}>
                  Attach contract
                </button>
              )}
            </p>
          </article>
        </div>

        <div>
          <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="text-sm font-medium">Lien timeline</h3>
            <p className="text-xs text-muted-foreground">
              {rule
                ? `Estimated from the ${rule.name} rule table · verify with your attorney`
                : `No filing rule is seeded for ${lienStateName(preview.state)}.`}
            </p>
          </div>
          <LienTimeline
            started={preview.firstFurnishedDate}
            completed={preview.lastFurnishedDate}
            filingDate={projected}
            filingPhrase={filingDeadlinePhrase(rule)}
            filed={Boolean(preview.lienFiledDate)}
            copyDays={rule?.ownerCopyDaysAfterFiling ?? null}
            copyDate={
              preview.lienFiledDate && rule?.ownerCopyDaysAfterFiling
                ? addCalendarDays(preview.lienFiledDate, rule.ownerCopyDaysAfterFiling)
                : null
            }
            suitDate={foreclosureDeadline(projected, rule)}
            suitYears={rule?.foreclosureYearsAfterFilingDeadline ?? null}
          />
          {locked ? null : (
            <p className="mt-2 text-xs text-muted-foreground">
              {projected ? "This filing date follows the start date until completion is set." : null}
            </p>
          )}
        </div>

        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_18.5rem]">
          <div className="space-y-4">
            <section className="rounded-xl border p-4">
              <h3 className="text-sm font-medium">Work dates</h3>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <Field label="First furnished" hint={draft.firstFurnishedDate && draft.firstFurnishedDate === jobStart ? "Synced from job start" : undefined}>
                  <Input
                    type="date"
                    value={draft.firstFurnishedDate ?? ""}
                    disabled={readOnly}
                    className="h-10 rounded-lg"
                    onChange={(event) => patch({ firstFurnishedDate: event.target.value || null })}
                  />
                </Field>
                <label className="block space-y-1.5">
                  <span className="text-xs text-muted-foreground">Last furnished / completed</span>
                  <Input
                    type="date"
                    value={draft.lastFurnishedDate ?? ""}
                    disabled={readOnly}
                    className={cn("h-10 rounded-lg", !draft.lastFurnishedDate && "border-amber-400")}
                    onChange={(event) => patch({ lastFurnishedDate: event.target.value || null })}
                  />
                  {draft.lastFurnishedDate ? null : (
                    <span className="block text-xs text-amber-700">Needed to lock in the deadlines</span>
                  )}
                </label>
              </div>
            </section>

            <section className="rounded-xl border p-4">
              <h3 className="text-sm font-medium">Filing record</h3>
              {!propertyCode && !readOnly ? (
                <div className="mt-3 max-w-xs">
                  <Field label="Lien law state" hint="The job site has no state yet, so the rule table is using this one.">
                    <Select
                      value={draft.state}
                      onValueChange={(value) => {
                        if (value) patch({ state: value });
                      }}
                      items={US_STATES.map((item) => ({ value: item.code, label: item.name }))}
                    >
                      <SelectTrigger className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {US_STATES.map((item) => (
                          <SelectItem key={item.code} value={item.code}>
                            {item.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </Field>
                </div>
              ) : null}
              <div className="mt-3 grid gap-3 sm:grid-cols-3">
                <DateStatus
                  label="Notice of intent sent"
                  empty="Not sent"
                  value={draft.preLienNoticeSentDate}
                  disabled={readOnly}
                  onChange={(value) => patch({ preLienNoticeSentDate: value })}
                />
                <DateStatus
                  label="Lien filed"
                  empty="Not filed"
                  value={draft.lienFiledDate}
                  disabled={readOnly}
                  onChange={(value) => patch({ lienFiledDate: value })}
                />
                <DateStatus
                  label="Lien released"
                  empty="Not released"
                  value={draft.lienReleaseDate}
                  disabled={readOnly}
                  onChange={(value) => patch({ lienReleaseDate: value })}
                />
              </div>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <Field label="Amount owed">
                  <CurrencyInput
                    value={draft.amountOwed}
                    disabled={readOnly}
                    className="h-10 rounded-lg"
                    onValueChange={(value) => patch({ amountOwed: moneyAmount(value) ?? 0 })}
                    onCommit={(value) => patch({ amountOwed: Number(value) || 0 })}
                  />
                </Field>
                <Field label="County recorder">
                  <Input
                    value={draft.countyRecorder}
                    disabled={readOnly}
                    placeholder="County clerk"
                    className="h-10 rounded-lg"
                    onChange={(event) => patch({ countyRecorder: event.target.value })}
                  />
                </Field>
              </div>
              <div className="mt-3">
                <Field label="Notes">
                  <Textarea
                    value={draft.notes}
                    disabled={readOnly}
                    rows={3}
                    placeholder="Calls with the homeowner, promises to pay, attorney notes..."
                    className="rounded-lg"
                    onChange={(event) => patch({ notes: event.target.value })}
                  />
                </Field>
              </div>
            </section>
          </div>

          <div className="space-y-4">
            <section className="rounded-xl border p-4">
              <h3 className="text-sm font-medium">Documents</h3>
              <input
                ref={contractInput}
                type="file"
                className="sr-only"
                aria-label="Attach signed contract"
                onChange={(event) => void attachContract(event.target.files?.[0])}
              />
              <ul className="mt-2 divide-y">
                <DocumentRow
                  label="Signed contract"
                  checked={contractOnFile}
                  action="Attach"
                  disabled={readOnly}
                  onAction={() => contractInput.current?.click()}
                />
                <DocumentRow
                  label="Notice of intent to lien"
                  checked={Boolean(preview.preLienNoticeSentDate) || draft.notes.includes(NOTICE_MARKER)}
                  action="Generate"
                  disabled={readOnly}
                  onAction={() => insertWorksheet("notice")}
                />
                <DocumentRow
                  label="Lien affidavit"
                  checked={Boolean(preview.lienFiledDate) || draft.notes.includes(AFFIDAVIT_MARKER)}
                  action="Generate"
                  disabled={readOnly}
                  onAction={() => insertWorksheet("affidavit")}
                />
                <DocumentRow
                  label="Release of lien"
                  checked={Boolean(preview.lienReleaseDate) || draft.notes.includes(RELEASE_MARKER)}
                  action={paidOff ? "Generate" : "After payment"}
                  disabled={readOnly || !paidOff}
                  onAction={() => insertWorksheet("release")}
                />
              </ul>
            </section>

            <section className="rounded-xl border p-4">
              <h3 className="text-sm font-medium">Reminders</h3>
              {reminders.length === 0 ? (
                <p className="mt-2 text-sm text-muted-foreground">Set a start date to schedule reminders.</p>
              ) : (
                <ul className="mt-3 space-y-3">
                  {reminders.map((item) => {
                    const filed = jobTasks.some((task) => task.title === reminderTitle(item.label));
                    return (
                      <li key={item.date}>
                        <p className="text-sm font-medium">{formatDate(item.date)}</p>
                        <p className="text-xs text-muted-foreground">{item.label}</p>
                        <p className="text-xs text-muted-foreground">
                          {reminderAudience(item, job.projectManager)}
                          {filed ? " · On the task list" : ""}
                        </p>
                      </li>
                    );
                  })}
                </ul>
              )}
              {readOnly ? null : (
                <button type="button" className="mt-3 text-sm font-medium text-primary hover:underline" onClick={() => void addReminder()}>
                  + Add reminder
                </button>
              )}
            </section>

            <section className="rounded-xl border p-4">
              <h3 className="text-sm font-medium">Activity</h3>
              {lienNotes.length === 0 ? (
                <p className="mt-2 text-sm">
                  Lien file opened · {formatDate(saved?.updatedAt || today)} by {openedBy}
                </p>
              ) : (
                <ul className="mt-2 space-y-2">
                  {lienNotes.slice(0, 4).map((item) => (
                    <li key={item.id} className="text-sm">
                      {item.body.replace(/\.$/, "")} · {formatDate(item.createdAt)}
                      {item.author ? ` by ${item.author}` : ""}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </div>

        <p className="text-xs text-muted-foreground">{LIEN_TILE_DISCLAIMER}</p>
      </div>

      {readOnly ? null : (
        <footer className="flex flex-wrap items-center justify-between gap-3 border-t bg-muted/40 px-4 py-3 sm:px-5">
          <p className="text-sm text-muted-foreground">
            {changes.length > 0
              ? changes.length === 1
                ? "1 unsaved change"
                : `${changes.length} unsaved changes`
              : saved
                ? ""
                : "Not saved yet"}
          </p>
          <div className="flex items-center gap-2">
            {preview.status === "not_needed" ? (
              <Button type="button" variant="ghost" size="sm" onClick={() => goToStage(0)}>
                Resume tracking
              </Button>
            ) : (
              <Button type="button" variant="ghost" size="sm" onClick={() => patch({ status: "not_needed" })}>
                Not needed
              </Button>
            )}
            <Button type="button" variant="outline" className="rounded-lg bg-card" disabled={changes.length === 0} onClick={discard}>
              Discard
            </Button>
            <Button type="button" className="rounded-lg" disabled={!canSave || saving} onClick={() => void persist()}>
              {saving ? "Saving…" : "Save lien file"}
            </Button>
          </div>
        </footer>
      )}
    </section>
  );
}

function seedLien(
  job: Job,
  saved: JobLien | undefined,
  propertyAddress: string,
  ownerOnFile: string,
  jobStart: string | null,
) {
  if (saved) return { ...saved, propertyAddress: propertyAddress || saved.propertyAddress };
  const seeded = emptyJobLien(job.id, {
    id: crypto.randomUUID(),
    ownerName: ownerOnFile,
    propertyAddress,
    updatedAt: new Date().toISOString(),
  });
  return jobStart ? { ...seeded, firstFurnishedDate: jobStart } : seeded;
}

function DateStatus({
  label,
  empty,
  value,
  disabled,
  onChange,
}: {
  label: string;
  empty: string;
  value: string | null;
  disabled?: boolean;
  onChange: (value: string | null) => void;
}) {
  return (
    <label className="block space-y-1.5">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className="relative block">
        <Input
          type="date"
          value={value ?? ""}
          disabled={disabled}
          aria-label={label}
          className={cn("h-10 rounded-lg", !value && "text-transparent")}
          onChange={(event) => onChange(event.target.value || null)}
        />
        {value ? null : (
          <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-sm text-muted-foreground">{empty}</span>
        )}
      </span>
    </label>
  );
}

function DocumentRow({
  label,
  checked,
  action,
  disabled,
  onAction,
}: {
  label: string;
  checked: boolean;
  action: string;
  disabled?: boolean;
  onAction: () => void;
}) {
  return (
    <li className={cn("flex items-center justify-between gap-3 py-2.5", disabled && action === "After payment" && "text-muted-foreground")}>
      <span className="flex items-center gap-2 text-sm">
        <Checkbox checked={checked} disabled />
        {label}
      </span>
      <button
        type="button"
        className={cn("text-sm font-medium", disabled ? "cursor-not-allowed text-muted-foreground" : "text-primary hover:underline")}
        disabled={disabled}
        onClick={onAction}
      >
        {action}
      </button>
    </li>
  );
}

function LienTimeline({
  started,
  completed,
  filingDate,
  filingPhrase,
  filed,
  copyDays,
  copyDate,
  suitDate,
  suitYears,
}: {
  started: string | null;
  completed: string | null;
  filingDate: string | null;
  filingPhrase: string | null;
  filed: boolean;
  copyDays: number | null;
  copyDate: string | null;
  suitDate: string | null;
  suitYears: number | null;
}) {
  const steps: { key: string; title: string; primary: string; secondary?: string; tone: "done" | "open" | "alert" | "later" }[] = [
    {
      key: "start",
      title: "Work started",
      primary: started ? formatDate(started) : "Not set",
      tone: started ? "done" : "open",
    },
    {
      key: "complete",
      title: "Work completed",
      primary: completed ? formatDate(completed) : "Not set — drives all deadlines",
      tone: completed ? "done" : "open",
    },
    {
      key: "file",
      title: "File lien affidavit",
      primary: filingDate ? formatDate(filingDate) : "Not estimated",
      secondary: filingPhrase ?? undefined,
      tone: filed ? "done" : filingDate ? "alert" : "open",
    },
  ];
  if (copyDays) {
    steps.push({
      key: "copy",
      title: "Send copy to owner",
      primary: copyDate ? formatDate(copyDate) : `Within ${copyDays} days of filing`,
      secondary: copyDate ? `Within ${copyDays} days of filing` : undefined,
      tone: "later",
    });
  }
  if (suitYears) {
    steps.push({
      key: "suit",
      title: "Suit to foreclose",
      primary: suitDate ? formatDate(suitDate) : "After the filing deadline",
      secondary: suitYears === 1 ? "1 yr after filing deadline" : `${suitYears} yrs after filing deadline`,
      tone: "later",
    });
  }

  return (
    <ol className="flex gap-3 overflow-x-auto pb-1">
      {steps.map((step, index) => (
        <li key={step.key} className="relative min-w-36 flex-1">
          {index < steps.length - 1 ? <span className="absolute top-[7px] left-4 right-0 h-px bg-border" aria-hidden /> : null}
          <span
            className={cn(
              "relative block size-3.5 rounded-full",
              step.tone === "done" && "bg-neutral-950",
              step.tone === "open" && "border border-dashed border-neutral-400 bg-card",
              step.tone === "alert" && "bg-primary",
              step.tone === "later" && "border border-neutral-300 bg-card",
            )}
          />
          <p className={cn("mt-2 text-sm font-medium", step.tone === "alert" && "text-primary")}>{step.title}</p>
          <p className={cn("text-xs", step.tone === "alert" ? "text-primary" : "text-muted-foreground")}>{step.primary}</p>
          {step.secondary ? <p className="text-[11px] text-muted-foreground">{step.secondary}</p> : null}
        </li>
      ))}
    </ol>
  );
}

function WaiverList({
  jobId,
  lienId,
  waivers,
  readOnly,
  onSave,
  onDelete,
}: {
  jobId: string;
  lienId: string;
  waivers: LienWaiver[];
  readOnly: boolean;
  onSave: (waiver: LienWaiver, file?: File | null) => Promise<LienWaiver | null>;
  onDelete: (id: string) => Promise<boolean>;
}) {
  const [draft, setDraft] = useState<LienWaiver>(() => emptyLienWaiver(jobId, { lienId }));
  const [file, setFile] = useState<File | null>(null);
  const [fileKey, setFileKey] = useState(0);
  const [saving, setSaving] = useState(false);

  async function addWaiver() {
    if (readOnly) return;
    if (!draft.party.trim()) {
      toast.error("Name the party on the waiver.");
      return;
    }
    setSaving(true);
    const saved = await onSave({ ...draft, id: draft.id || crypto.randomUUID(), lienId, jobId }, file);
    setSaving(false);
    if (!saved) return;
    setDraft(emptyLienWaiver(jobId, { lienId }));
    setFile(null);
    setFileKey((value) => value + 1);
  }

  return (
    <section className="space-y-4 border-t pt-6">
      <div>
        <h3 className="text-sm font-medium">Lien waivers</h3>
        <p className="mt-1 text-sm text-muted-foreground">
          Conditional or unconditional, partial or final, received or given. The file stays in this company&apos;s private storage.
        </p>
      </div>

      {waivers.length === 0 ? (
        <p className="text-sm text-muted-foreground">No waivers on this job yet.</p>
      ) : (
        <ul className="divide-y rounded-md border">
          {waivers.map((waiver) => (
            <li key={waiver.id} className="flex flex-wrap items-center justify-between gap-3 px-3 py-2.5 text-sm">
              <div className="min-w-0">
                <p className="font-medium">{waiverTitle(waiver)}</p>
                <p className="text-muted-foreground">
                  {[
                    waiver.party,
                    waiver.waiverDate ? formatDate(waiver.waiverDate) : null,
                    waiver.amount ? formatCurrencyFull(waiver.amount) : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
                {waiver.storagePath ? (
                  <a href={publicObjectUrl(waiver.storagePath)} className="text-primary hover:underline" target="_blank" rel="noreferrer">
                    {waiver.fileName || "Open file"}
                  </a>
                ) : null}
              </div>
              {readOnly ? null : (
                <Button type="button" variant="ghost" size="icon" onClick={() => void onDelete(waiver.id)}>
                  <Trash2 />
                  <span className="sr-only">Remove waiver</span>
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}

      {readOnly ? null : (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Received or given">
            <Select
              value={draft.direction}
              onValueChange={(value) => {
                if (value) setDraft((current) => ({ ...current, direction: value as WaiverDirection }));
              }}
              items={WAIVER_DIRECTIONS.map((item) => ({ value: item, label: WAIVER_DIRECTION_LABELS[item] }))}
            >
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {WAIVER_DIRECTIONS.map((item) => (
                  <SelectItem key={item} value={item}>
                    {WAIVER_DIRECTION_LABELS[item]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Conditional or unconditional">
            <Select
              value={draft.condition}
              onValueChange={(value) => {
                if (value) setDraft((current) => ({ ...current, condition: value as WaiverCondition }));
              }}
              items={WAIVER_CONDITIONS.map((item) => ({ value: item, label: WAIVER_CONDITION_LABELS[item] }))}
            >
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {WAIVER_CONDITIONS.map((item) => (
                  <SelectItem key={item} value={item}>
                    {WAIVER_CONDITION_LABELS[item]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Partial or final">
            <Select
              value={draft.scope}
              onValueChange={(value) => {
                if (value) setDraft((current) => ({ ...current, scope: value as WaiverScope }));
              }}
              items={WAIVER_SCOPES.map((item) => ({ value: item, label: WAIVER_SCOPE_LABELS[item] }))}
            >
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {WAIVER_SCOPES.map((item) => (
                  <SelectItem key={item} value={item}>
                    {WAIVER_SCOPE_LABELS[item]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Date">
            <Input
              type="date"
              value={draft.waiverDate ?? ""}
              onChange={(event) => setDraft((current) => ({ ...current, waiverDate: event.target.value || null }))}
            />
          </Field>
          <Field label="Amount">
            <CurrencyInput
              value={draft.amount}
              onValueChange={(value) => setDraft((current) => ({ ...current, amount: moneyAmount(value) ?? 0 }))}
              onCommit={(value) => setDraft((current) => ({ ...current, amount: Number(value) || 0 }))}
            />
          </Field>
          <Field label="Party">
            <Input value={draft.party} onChange={(event) => setDraft((current) => ({ ...current, party: event.target.value }))} />
          </Field>
          <Field label="File" hint="Optional. Same private upload used for job files.">
            <Input key={fileKey} type="file" onChange={(event) => setFile(event.target.files?.[0] ?? null)} />
          </Field>
          <div className="flex items-end">
            <Button type="button" disabled={saving} onClick={() => void addWaiver()}>
              {saving ? "Saving…" : "Add waiver"}
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}
