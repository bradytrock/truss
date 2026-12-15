"use client";

import { Calendar, Check, Search } from "lucide-react";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { initials } from "@/lib/format";
import {
  PERMIT_LAYER_LABELS,
  PERMIT_LAYERS,
  PERMIT_TYPE_LABELS,
  PERMIT_TYPES,
  filterPermitAssignees,
  formatPermitNeededBy,
  permitCityRequirements,
  type PermitNeededByPreset,
  type PermitRequestDetails,
  type PermitType,
} from "@/lib/permits";
import { cn } from "@/lib/utils";

const ASSIGNEE_COLORS = ["bg-[#6d28d9]", "bg-[#0f6f8a]", "bg-[#4d7c0f]", "bg-[#1d4ed8]", "bg-[#b45309]", "bg-[#9d174d]"];

export type PermitJobSource = {
  requestor: string;
  requestorEmailOnFile: boolean;
  clientName: string;
  phoneOnFile: boolean;
  emailOnFile: boolean;
  address: string;
};

export type PermitContactDraft = {
  name: string;
  phone: string;
  email: string;
};

export type PermitRequestFormProps = {
  jobCode: string;
  jobLine: string;
  type: PermitType;
  onType: (type: PermitType) => void;
  jurisdiction: string;
  onJurisdiction: (value: string) => void;
  showJobAddressHint: boolean;
  changedFromJobAddress: string;
  neededBy: string;
  onNeededBy: (day: string) => void;
  presets: Array<{ id: PermitNeededByPreset; label: string; selected: boolean; disabled: boolean }>;
  onPreset: (id: PermitNeededByPreset) => void;
  jobSource: PermitJobSource;
  editingContact: boolean;
  canEditContact: boolean;
  onEditContact: () => void;
  contactDraft: PermitContactDraft;
  onContactDraft: (patch: Partial<PermitContactDraft>) => void;
  onSaveContact: () => void;
  contactBusy: boolean;
  scope: PermitRequestDetails;
  onScope: (patch: Partial<PermitRequestDetails>) => void;
  requestKey: number;
  assignees: Array<{ id: string; name: string; caption: string; selected: boolean }>;
  onAssignee: (id: string) => void;
  notes: string;
  onNotes: (value: string) => void;
  files: Array<{ id: string; label: string; checked: boolean }>;
  onToggleFile: (id: string) => void;
  uploads: Array<{ key: string; name: string }>;
  onRemoveUpload: (index: number) => void;
  onAddUploads: (files: FileList | File[] | null) => void;
  summary: string;
  busy: boolean;
  canSubmit: boolean;
  onCancel: () => void;
  onSubmit: (event: React.FormEvent) => void;
};

export function PermitRequestForm({
  jobCode,
  jobLine,
  type,
  onType,
  jurisdiction,
  onJurisdiction,
  showJobAddressHint,
  changedFromJobAddress,
  neededBy,
  onNeededBy,
  presets,
  onPreset,
  jobSource,
  editingContact,
  canEditContact,
  onEditContact,
  contactDraft,
  onContactDraft,
  onSaveContact,
  contactBusy,
  scope,
  onScope,
  requestKey,
  assignees,
  onAssignee,
  notes,
  onNotes,
  files,
  onToggleFile,
  uploads,
  onRemoveUpload,
  onAddUploads,
  summary,
  busy,
  canSubmit,
  onCancel,
  onSubmit,
}: PermitRequestFormProps) {
  const jurisdictionRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [dragOver, setDragOver] = useState(false);
  const [assigneeQuery, setAssigneeQuery] = useState("");
  const [seenRequest, setSeenRequest] = useState(requestKey);
  if (requestKey !== seenRequest) {
    setSeenRequest(requestKey);
    setAssigneeQuery("");
  }
  const visibleAssignees = filterPermitAssignees(assignees, assigneeQuery);
  const cityRules = permitCityRequirements(jurisdiction);

  return (
    <form className="flex min-h-0 flex-1 flex-col" onSubmit={onSubmit}>
      <div className="shrink-0 px-5 pt-5 pb-4">
        <h2 id="permit-request-title" className="pr-10 font-heading text-[1.65rem] leading-none font-semibold tracking-tight">
          Request permit
        </h2>
        <p id="permit-request-description" className="mt-3 flex min-w-0 items-center gap-2 text-sm text-[#5f5c58]">
          {jobCode ? (
            <span className="shrink-0 rounded-md bg-[#f3f1ee] px-1.5 py-0.5 text-xs font-medium text-[#3c3a37]">{jobCode}</span>
          ) : null}
          <span className="truncate">{jobLine || "This job"}</span>
        </p>
      </div>

      <div className="grid min-h-0 flex-1 gap-5 overflow-y-auto border-t px-5 py-4">
        <div className="grid gap-2">
          <SectionLabel index="1" title="Permit" />
          <p className="text-sm font-semibold">Permit type</p>
          <div className="flex flex-wrap gap-2">
            {PERMIT_TYPES.map((item) => {
              const selected = type === item;
              return (
                <button
                  key={item}
                  type="button"
                  aria-pressed={selected}
                  className={cn(
                    "rounded-full border-2 px-3.5 py-1.5 text-sm transition-colors",
                    selected ? "border-primary bg-card" : "border-[#e6e6e6] bg-card hover:bg-muted/50",
                  )}
                  onClick={() => onType(item)}
                >
                  {PERMIT_TYPE_LABELS[item]}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="grid content-start gap-2">
            <label className="text-sm font-semibold" htmlFor="permit-jurisdiction">
              Jurisdiction
            </label>
            <Input
              ref={jurisdictionRef}
              id="permit-jurisdiction"
              value={jurisdiction}
              onChange={(event) => onJurisdiction(event.target.value)}
              placeholder="City of Trinidad, TX"
              className="h-10 rounded-lg"
            />
            {showJobAddressHint ? (
              <p className="text-xs text-muted-foreground">
                From the job address
                {" · "}
                <button
                  type="button"
                  className="font-medium text-primary underline underline-offset-2"
                  onClick={() => {
                    jurisdictionRef.current?.focus();
                    jurisdictionRef.current?.select();
                  }}
                >
                  Change
                </button>
              </p>
            ) : changedFromJobAddress ? (
              <p className="text-xs text-muted-foreground">Changed from {changedFromJobAddress} (job address)</p>
            ) : null}
          </div>
          <div className="grid content-start gap-2">
            <p className="text-sm font-semibold">Permit needed by</p>
            <div className="relative">
              <div className="pointer-events-none flex h-10 items-center rounded-lg border border-input bg-card px-3 text-sm">
                <span className={neededBy ? "text-foreground" : "text-muted-foreground"}>
                  {neededBy ? formatPermitNeededBy(neededBy) : "Pick a date"}
                </span>
                <Calendar className="ml-auto size-4 text-muted-foreground" />
              </div>
              <input
                type="date"
                aria-label="Permit needed by"
                value={neededBy}
                onChange={(event) => onNeededBy(event.target.value)}
                className="absolute inset-0 cursor-pointer opacity-0"
              />
            </div>
            <div className="flex flex-wrap justify-end gap-1.5">
              {presets.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={item.selected}
                  disabled={item.disabled}
                  title={item.disabled ? "Add a start date on the job first." : undefined}
                  className={cn(
                    "rounded-full border px-3 py-1 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40",
                    item.selected
                      ? "border-foreground bg-foreground text-background"
                      : "border-[#e4e4e4] bg-card text-foreground hover:bg-muted/60",
                  )}
                  onClick={() => onPreset(item.id)}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <section className="grid gap-3 border-t pt-4">
          <div className="flex items-baseline justify-between gap-3">
            <SectionLabel index="2" title="From the job" />
            <button
              type="button"
              className="text-sm font-medium text-primary disabled:cursor-not-allowed disabled:opacity-40"
              disabled={!canEditContact || contactBusy}
              onClick={onEditContact}
            >
              Edit contact
            </button>
          </div>
          {editingContact ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="grid gap-1.5 text-sm">
                <span className="font-medium">Client</span>
                <Input
                  value={contactDraft.name}
                  onChange={(event) => onContactDraft({ name: event.target.value })}
                  className="h-10 rounded-lg"
                />
              </label>
              <label className="grid gap-1.5 text-sm">
                <span className="font-medium">Client phone</span>
                <Input
                  value={contactDraft.phone}
                  onChange={(event) => onContactDraft({ phone: event.target.value })}
                  className="h-10 rounded-lg"
                />
              </label>
              <label className="grid gap-1.5 text-sm sm:col-span-2">
                <span className="font-medium">Client email</span>
                <Input
                  type="email"
                  value={contactDraft.email}
                  onChange={(event) => onContactDraft({ email: event.target.value })}
                  className="h-10 rounded-lg"
                />
              </label>
              <div className="sm:col-span-2">
                <Button type="button" className="h-9 rounded-lg" disabled={contactBusy} onClick={onSaveContact}>
                  {contactBusy ? "Saving…" : "Save contact"}
                </Button>
              </div>
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              <SourceField label="Requested by" value={jobSource.requestor || "Not on the job"} />
              <SourceField label="PM email" onFile={jobSource.requestorEmailOnFile} />
              <SourceField label="Client" value={jobSource.clientName || "Not on the job"} />
              <SourceField label="Client phone" onFile={jobSource.phoneOnFile} />
              <SourceField label="Client email" onFile={jobSource.emailOnFile} />
              <SourceField label="Address" value={jobSource.address || "Not on the job"} />
            </div>
          )}
          <p className="text-xs leading-relaxed text-muted-foreground">
            Requestor, client name, phone, email and address are pulled from the job, so the PM never retypes them.
          </p>
        </section>

        <section className="grid gap-3 border-t pt-4">
          <SectionLabel index="3" title="Scope of work" />
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="grid gap-1.5">
              <p className="text-sm font-semibold">Roof install date</p>
              <div className="relative">
                <div className="pointer-events-none flex h-10 items-center rounded-lg border border-input bg-card px-3 text-sm">
                  <span className={scope.roofInstallOn ? "text-foreground" : "text-muted-foreground"}>
                    {scope.roofInstallOn ? formatPermitNeededBy(scope.roofInstallOn) : "Pick a date"}
                  </span>
                  <Calendar className="ml-auto size-4 text-muted-foreground" />
                </div>
                <input
                  type="date"
                  aria-label="Roof install date"
                  value={scope.roofInstallOn}
                  onChange={(event) => onScope({ roofInstallOn: event.target.value })}
                  className="absolute inset-0 cursor-pointer opacity-0"
                />
              </div>
            </div>
            <label className="grid gap-1.5">
              <span className="text-sm font-semibold">Total sq ft</span>
              <span className="flex h-10 items-center rounded-lg border border-input bg-card px-3">
                <input
                  aria-label="Total sq ft"
                  inputMode="decimal"
                  value={scope.totalSqFt}
                  onChange={(event) => onScope({ totalSqFt: event.target.value })}
                  className="w-full bg-transparent text-sm outline-none"
                />
                <span className="shrink-0 text-sm text-muted-foreground">sq ft</span>
              </span>
            </label>
            <label className="grid gap-1.5">
              <span className="text-sm font-semibold">Value of work</span>
              <span className="flex h-10 items-center gap-1 rounded-lg border border-input bg-card px-3">
                <span className="text-sm text-muted-foreground">$</span>
                <input
                  aria-label="Value of work"
                  inputMode="decimal"
                  value={scope.valueOfWork}
                  onChange={(event) => onScope({ valueOfWork: event.target.value })}
                  placeholder="0.00"
                  className="w-full bg-transparent text-sm outline-none"
                />
              </span>
            </label>
          </div>
          <p className="text-xs text-muted-foreground">Value of work must match the IAF or SOW.</p>
          <label className="grid gap-1.5">
            <span className="text-sm font-semibold">Shingles being installed</span>
            <Input
              value={scope.shingles}
              onChange={(event) => onScope({ shingles: event.target.value })}
              placeholder="Manufacturer, product line and color"
              className="h-10 rounded-lg"
            />
          </label>
          <div className="grid gap-2">
            <p className="text-sm font-semibold">Layers</p>
            <div className="flex flex-wrap gap-2">
              {PERMIT_LAYERS.map((layer) => {
                const selected = scope.layers === layer;
                return (
                  <button
                    key={layer}
                    type="button"
                    aria-pressed={selected}
                    className={cn(
                      "rounded-full border-2 px-3.5 py-1.5 text-sm transition-colors",
                      selected ? "border-primary bg-card" : "border-[#e6e6e6] bg-card hover:bg-muted/50",
                    )}
                    onClick={() => onScope({ layers: layer })}
                  >
                    {PERMIT_LAYER_LABELS[layer]}
                  </button>
                );
              })}
            </div>
          </div>
          <SwitchRow label="Residence has gas" pressed={scope.hasGas} onClick={() => onScope({ hasGas: !scope.hasGas })} />
          <SwitchRow
            label="Residence has a tankless water heater"
            pressed={scope.hasTankless}
            onClick={() => onScope({ hasTankless: !scope.hasTankless })}
          />
        </section>

        {cityRules ? (
          <section className="grid gap-3 border-t pt-4">
            <div className="flex items-baseline justify-between gap-3">
              <SectionLabel index="4" title={cityRules.heading} />
              <p className="text-xs text-muted-foreground">Changes with the jurisdiction</p>
            </div>
            {cityRules.notice ? (
              <p className="rounded-lg bg-[#fff6e8] px-3 py-2.5 text-sm leading-relaxed text-[#8a5a12]">{cityRules.notice}</p>
            ) : null}
            <div className="grid gap-3 sm:grid-cols-3">
              <label className="grid gap-1.5">
                <span className="text-sm font-semibold">Number of buildings</span>
                <Input
                  aria-label="Number of buildings"
                  inputMode="numeric"
                  value={scope.buildingCount}
                  onChange={(event) => onScope({ buildingCount: event.target.value })}
                  className="h-10 rounded-lg"
                />
              </label>
              <label className="grid gap-1.5">
                <span className="text-sm font-semibold">Number of stories</span>
                <Input
                  aria-label="Number of stories"
                  inputMode="numeric"
                  value={scope.storyCount}
                  onChange={(event) => onScope({ storyCount: event.target.value })}
                  className="h-10 rounded-lg"
                />
              </label>
              <div className="grid gap-1.5">
                <p className="text-sm font-semibold">Homestead exemption</p>
                <div className="flex h-10 items-center gap-2">
                  {[true, false].map((value) => {
                    const selected = scope.homestead === value;
                    return (
                      <button
                        key={value ? "yes" : "no"}
                        type="button"
                        aria-pressed={selected}
                        className={cn(
                          "rounded-full border-2 px-3.5 py-1 text-sm",
                          selected ? "border-primary bg-card" : "border-[#e6e6e6] bg-card",
                        )}
                        onClick={() => onScope({ homestead: value })}
                      >
                        {value ? "Yes" : "No"}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </section>
        ) : null}

        <div className="grid gap-2 border-t pt-4">
          <div className="flex items-baseline justify-between gap-3">
            <SectionLabel index="5" title="Assign to" />
            <p className="text-xs text-muted-foreground">Permits group</p>
          </div>
          {assignees.length === 0 ? (
            <p className="text-sm text-muted-foreground">Add someone to the Permits group before requesting a permit.</p>
          ) : (
            <>
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={assigneeQuery}
                  onChange={(event) => setAssigneeQuery(event.target.value)}
                  placeholder="Search the Permits group"
                  aria-label="Search the Permits group"
                  className="h-10 rounded-lg pl-9"
                />
              </div>
              {visibleAssignees.length === 0 ? (
                <p className="text-sm text-muted-foreground">No one in the Permits group matches that search.</p>
              ) : (
            <div className="grid grid-cols-[repeat(auto-fit,minmax(9.75rem,1fr))] gap-2">
              {visibleAssignees.map((member) => (
                <button
                  key={member.id}
                  type="button"
                  aria-pressed={member.selected}
                  className={cn(
                    "flex min-w-0 items-center gap-2.5 rounded-xl border-2 px-2.5 py-2 text-left transition-colors",
                    member.selected ? "border-primary bg-[#fdf4f4]" : "border-[#e6e6e6] bg-card hover:bg-muted/40",
                  )}
                  onClick={() => onAssignee(member.id)}
                >
                  <span
                    className={cn(
                      "flex size-8 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold text-white",
                      ASSIGNEE_COLORS[Math.max(assignees.findIndex((item) => item.id === member.id), 0) % ASSIGNEE_COLORS.length],
                    )}
                  >
                    {initials(member.name) || "•"}
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium">{member.name}</span>
                    <span className="block truncate text-xs text-muted-foreground">{member.caption}</span>
                  </span>
                </button>
              ))}
            </div>
              )}
            </>
          )}
        </div>

        <div className="grid gap-3 border-t pt-4">
          <SectionLabel index="6" title="Notes and files" />
        <label className="grid gap-2" htmlFor="permit-notes">
          <span className="text-sm font-semibold">Notes for the permit tech</span>
          <Textarea
            id="permit-notes"
            value={notes}
            onChange={(event) => onNotes(event.target.value)}
            rows={3}
            placeholder="HOA approval, gate code, anything the city will ask for"
            className="min-h-24 rounded-lg px-3 py-2.5 placeholder:text-[#b0b0b0]"
          />
        </label>

        <div className="grid gap-2">
          <p className="text-sm font-semibold">Attachments</p>
          {files.map((file) => (
            <button
              key={file.id}
              type="button"
              role="checkbox"
              aria-checked={file.checked}
              className={cn(
                "flex w-full items-center gap-3 rounded-lg border px-3 py-2.5 text-left text-sm",
                file.checked ? "border-[#f0d4d4] bg-[#fdf4f4]" : "border-[#e6e6e6] bg-card",
              )}
              onClick={() => onToggleFile(file.id)}
            >
              <span
                className={cn(
                  "flex size-4 shrink-0 items-center justify-center rounded-[4px] border",
                  file.checked ? "border-primary bg-primary text-white" : "border-[#cfcfcf] bg-white",
                )}
              >
                {file.checked ? <Check className="size-3" strokeWidth={3} /> : null}
              </span>
              <span className="min-w-0 flex-1 truncate font-medium">{file.label}</span>
              <span className="shrink-0 text-xs text-muted-foreground">Job files</span>
            </button>
          ))}
          {uploads.map((file, index) => (
            <div
              key={file.key}
              className="flex items-center gap-3 rounded-lg border border-[#f0d4d4] bg-[#fdf4f4] px-3 py-2.5 text-sm"
            >
              <span className="flex size-4 shrink-0 items-center justify-center rounded-[4px] border border-primary bg-primary text-white">
                <Check className="size-3" strokeWidth={3} />
              </span>
              <span className="min-w-0 flex-1 truncate font-medium">{file.name}</span>
              <button
                type="button"
                className="shrink-0 text-xs text-muted-foreground hover:text-foreground"
                onClick={() => onRemoveUpload(index)}
              >
                Remove
              </button>
            </div>
          ))}
          <div
            className={cn(
              "flex h-12 items-center justify-center rounded-lg border border-dashed border-[#d5d5d5] bg-[#fafafa] text-sm text-muted-foreground",
              dragOver && "border-primary bg-primary/5 text-foreground",
            )}
            onDragOver={(event) => {
              event.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(event) => {
              event.preventDefault();
              setDragOver(false);
              onAddUploads(event.dataTransfer.files);
            }}
          >
            <input
              ref={fileRef}
              type="file"
              multiple
              className="sr-only"
              onChange={(event) => {
                onAddUploads(event.target.files);
                event.target.value = "";
              }}
            />
            <span>
              Drop files here or{" "}
              <button
                type="button"
                className="font-medium text-primary underline underline-offset-2"
                onClick={() => fileRef.current?.click()}
              >
                browse
              </button>
            </span>
          </div>
          <p className="text-xs text-muted-foreground">IAF or SOW, and the dump receipt before inspection.</p>
        </div>
        </div>
      </div>

      <div className="flex shrink-0 flex-col gap-3 border-t bg-[#fafafa] px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
        <p className="max-w-xs text-xs leading-relaxed text-muted-foreground">{summary}</p>
        <div className="flex shrink-0 justify-end gap-2">
          <Button type="button" variant="outline" className="h-9 rounded-lg px-4" onClick={onCancel}>
            Cancel
          </Button>
          <Button type="submit" className="h-9 rounded-lg px-4" disabled={busy || !canSubmit}>
            {busy ? "Requesting…" : "Request permit"}
          </Button>
        </div>
      </div>
    </form>
  );
}

function SectionLabel({ index, title }: { index: string; title: string }) {
  return (
    <p className="text-[11px] font-semibold tracking-[0.14em] text-muted-foreground uppercase">
      {index} · {title}
    </p>
  );
}

function SourceField({ label, value, onFile }: { label: string; value?: string; onFile?: boolean }) {
  return (
    <div className="min-w-0">
      <p className="text-xs text-muted-foreground">{label}</p>
      {onFile === undefined ? (
        <p className="truncate text-sm font-medium">{value}</p>
      ) : (
        <p className={cn("inline-flex items-center gap-1.5 text-sm", onFile ? "text-emerald-700" : "text-muted-foreground")}>
          <span className={cn("size-2 rounded-full", onFile ? "bg-emerald-500" : "bg-[#d4d4d4]")} />
          {onFile ? "On file" : "Missing"}
        </p>
      )}
    </div>
  );
}

function SwitchRow({ label, pressed, onClick }: { label: string; pressed: boolean; onClick: () => void }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-sm">{label}</span>
      <button
        type="button"
        role="switch"
        aria-checked={pressed}
        aria-label={label}
        className={cn("relative h-6 w-11 shrink-0 rounded-full transition-colors", pressed ? "bg-primary" : "bg-[#e4e4e7]")}
        onClick={onClick}
      >
        <span className={cn("absolute top-0.5 size-5 rounded-full bg-white shadow transition-all", pressed ? "left-5" : "left-0.5")} />
      </button>
    </div>
  );
}
