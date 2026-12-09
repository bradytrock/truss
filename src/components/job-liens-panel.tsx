"use client";

import { useState, type ReactNode } from "react";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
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
import { formatCurrencyFull, formatDate } from "@/lib/format";
import { formatJobSite } from "@/lib/leads";
import {
  LIEN_DATE_DISCLAIMER,
  LIEN_STATUSES,
  LIEN_STATUS_LABELS,
  US_STATES,
  WAIVER_CONDITIONS,
  WAIVER_CONDITION_LABELS,
  WAIVER_DIRECTIONS,
  WAIVER_DIRECTION_LABELS,
  WAIVER_SCOPES,
  WAIVER_SCOPE_LABELS,
  emptyJobLien,
  emptyLienWaiver,
  lienRuleForState,
  lienUrgency,
  lienUrgencyLabel,
  waiverTitle,
  withLienDeadlines,
  type JobLien,
  type LienStatus,
  type LienWaiver,
  type WaiverCondition,
  type WaiverDirection,
  type WaiverScope,
} from "@/lib/liens";
import { publicObjectUrl } from "@/lib/storage/urls";
import { cn } from "@/lib/utils";
import type { Job } from "@/lib/types";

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

export function JobLiensPanel({ job, readOnly = false }: { job: Job; readOnly?: boolean }) {
  const crm = useCrm();
  const saved = (crm.jobLiens ?? []).find((item) => item.jobId === job.id);
  const waivers = (crm.lienWaivers ?? []).filter((item) => item.jobId === job.id);
  const propertyAddress = formatJobSite(job) || job.location;
  const ownerOnFile = crm.contacts.find((item) => item.id === job.primaryContactId)?.name ?? "";

  return (
    <div className="space-y-8">
      <LienEditor
        key={`${saved?.id ?? "new"}:${saved?.updatedAt ?? ""}`}
        jobId={job.id}
        saved={saved}
        readOnly={readOnly}
        propertyAddress={propertyAddress}
        ownerOnFile={ownerOnFile}
        onSave={crm.saveJobLien}
      />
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

function LienEditor({
  jobId,
  saved,
  readOnly,
  propertyAddress,
  ownerOnFile,
  onSave,
}: {
  jobId: string;
  saved: JobLien | undefined;
  readOnly: boolean;
  propertyAddress: string;
  ownerOnFile: string;
  onSave: (record: JobLien) => Promise<JobLien | null>;
}) {
  const [draft, setDraft] = useState<JobLien | null>(() =>
    saved ? { ...saved, propertyAddress: propertyAddress || saved.propertyAddress } : null,
  );
  const [saving, setSaving] = useState(false);

  if (!draft) {
    return (
      <EmptyState
        title="No lien file yet"
        description="Track the owner, furnished dates, and the filing deadline so the office does not miss the window to get paid."
        action={
          readOnly ? undefined : (
            <Button
              type="button"
              onClick={() =>
                setDraft(
                  emptyJobLien(jobId, {
                    id: crypto.randomUUID(),
                    ownerName: ownerOnFile,
                    propertyAddress,
                    updatedAt: new Date().toISOString(),
                  }),
                )
              }
            >
              Start tracking
            </Button>
          )
        }
      />
    );
  }

  const preview = withLienDeadlines({ ...draft, propertyAddress: propertyAddress || draft.propertyAddress });
  const rule = lienRuleForState(preview.state);
  const noticeCalculated = rule?.preLienDaysAfterFirstFurnished != null;
  const urgency = lienUrgencyLabel(preview, todayIso());
  const tone = lienUrgency(preview, todayIso());

  function patch(partial: Partial<JobLien>) {
    setDraft((current) => (current ? { ...current, ...partial } : current));
  }

  async function persist() {
    if (readOnly || !draft) return;
    setSaving(true);
    const savedRecord = await onSave({ ...draft, propertyAddress: propertyAddress || draft.propertyAddress });
    if (savedRecord) setDraft(savedRecord);
    setSaving(false);
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-sm font-medium">{LIEN_STATUS_LABELS[preview.status]}</p>
          <p className="mt-1 text-sm text-muted-foreground">
            {preview.amountOwed ? `${formatCurrencyFull(preview.amountOwed)} owed` : "No amount entered"}
            {preview.lienFilingDeadline ? ` · filing estimate ${formatDate(preview.lienFilingDeadline)}` : ""}
          </p>
        </div>
        {urgency ? (
          <p
            className={cn(
              "rounded-md border px-2.5 py-1 text-xs font-medium",
              tone === "overdue"
                ? "border-destructive/30 bg-destructive/10 text-destructive"
                : "border-amber-500/40 bg-amber-500/10",
            )}
          >
            {urgency}
          </p>
        ) : null}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Property address" hint="From the job. Edit the address on the job, then save this file.">
          <Input value={propertyAddress || "No job address yet"} readOnly />
        </Field>
        <Field label="Owner">
          <Input
            value={draft.ownerName}
            disabled={readOnly}
            onChange={(event) => patch({ ownerName: event.target.value })}
          />
        </Field>
        <Field label="Lien law state" hint="Defaults to Oklahoma. The rule table uses this state.">
          <Select
            value={draft.state}
            disabled={readOnly}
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
        <Field label="Status">
          <Select
            value={draft.status}
            disabled={readOnly}
            onValueChange={(value) => {
              if (value) patch({ status: value as LienStatus });
            }}
            items={LIEN_STATUSES.map((status) => ({ value: status, label: LIEN_STATUS_LABELS[status] }))}
          >
            <SelectTrigger className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {LIEN_STATUSES.map((status) => (
                <SelectItem key={status} value={status}>
                  {LIEN_STATUS_LABELS[status]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field label="First furnished">
          <Input
            type="date"
            value={draft.firstFurnishedDate ?? ""}
            disabled={readOnly}
            onChange={(event) => patch({ firstFurnishedDate: event.target.value || null })}
          />
        </Field>
        <Field label="Last furnished">
          <Input
            type="date"
            value={draft.lastFurnishedDate ?? ""}
            disabled={readOnly}
            onChange={(event) => patch({ lastFurnishedDate: event.target.value || null })}
          />
        </Field>
        <Field
          label="Pre-lien notice due (estimate)"
          hint={noticeCalculated ? "Calculated from the rule table." : "This state's rule does not calculate a pre-lien date. Type one if you have it."}
        >
          <Input
            type="date"
            value={preview.preLienNoticeDueDate ?? ""}
            disabled={readOnly || noticeCalculated}
            onChange={(event) => patch({ preLienNoticeDueDate: event.target.value || null })}
          />
        </Field>
        <Field label="Pre-lien notice sent">
          <Input
            type="date"
            value={draft.preLienNoticeSentDate ?? ""}
            disabled={readOnly}
            onChange={(event) => patch({ preLienNoticeSentDate: event.target.value || null })}
          />
        </Field>
        <Field label="Lien filing deadline (estimate)" hint="Calculated from last furnished and the state rule. Not editable.">
          <Input type="date" value={preview.lienFilingDeadline ?? ""} readOnly />
        </Field>
        <Field label="Lien filed">
          <Input
            type="date"
            value={draft.lienFiledDate ?? ""}
            disabled={readOnly}
            onChange={(event) => patch({ lienFiledDate: event.target.value || null })}
          />
        </Field>
        <Field label="Lien released">
          <Input
            type="date"
            value={draft.lienReleaseDate ?? ""}
            disabled={readOnly}
            onChange={(event) => patch({ lienReleaseDate: event.target.value || null })}
          />
        </Field>
        <Field label="Amount owed">
          <CurrencyInput
            value={draft.amountOwed}
            disabled={readOnly}
            onValueChange={(value) => patch({ amountOwed: moneyAmount(value) ?? 0 })}
            onCommit={(value) => patch({ amountOwed: Number(value) || 0 })}
          />
        </Field>
      </div>

      <p className="rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm">
        {rule ? rule.summary : `No filing rule is seeded for ${preview.state}. The deadline stays blank until a rule is added.`}{" "}
        {LIEN_DATE_DISCLAIMER}
      </p>
      {preview.status !== draft.status ? (
        <p className="text-sm text-muted-foreground">
          Saving will set the status to {LIEN_STATUS_LABELS[preview.status]} from the dates on this file. Not needed and
          Paid stay where you set them.
        </p>
      ) : null}

      <Field label="Notes">
        <Textarea
          value={draft.notes}
          disabled={readOnly}
          rows={3}
          onChange={(event) => patch({ notes: event.target.value })}
        />
      </Field>

      {readOnly ? null : (
        <Button type="button" disabled={saving} onClick={() => void persist()}>
          {saving ? "Saving…" : "Save lien file"}
        </Button>
      )}
    </div>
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
    const saved = await onSave(
      { ...draft, id: draft.id || crypto.randomUUID(), lienId, jobId },
      file,
    );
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
                  <a
                    href={publicObjectUrl(waiver.storagePath)}
                    className="text-primary hover:underline"
                    target="_blank"
                    rel="noreferrer"
                  >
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
              onValueChange={(value) =>
                setDraft((current) => ({ ...current, amount: moneyAmount(value) ?? 0 }))
              }
              onCommit={(value) => setDraft((current) => ({ ...current, amount: Number(value) || 0 }))}
            />
          </Field>
          <Field label="Party">
            <Input
              value={draft.party}
              onChange={(event) => setDraft((current) => ({ ...current, party: event.target.value }))}
            />
          </Field>
          <Field label="File" hint="Optional. Same private upload used for job files.">
            <Input
              key={fileKey}
              type="file"
              onChange={(event) => setFile(event.target.files?.[0] ?? null)}
            />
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
