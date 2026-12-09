"use client";

import { Calendar, Check } from "lucide-react";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { initials } from "@/lib/format";
import {
  PERMIT_TYPE_LABELS,
  PERMIT_TYPES,
  formatPermitNeededBy,
  type PermitNeededByPreset,
  type PermitType,
} from "@/lib/permits";
import { cn } from "@/lib/utils";

const ASSIGNEE_COLORS = ["bg-[#6d28d9]", "bg-[#0f6f8a]", "bg-[#4d7c0f]", "bg-[#1d4ed8]", "bg-[#b45309]", "bg-[#9d174d]"];


export type PermitRequestFormProps = {
  jobCode: string;
  jobLine: string;
  type: PermitType;
  onType: (type: PermitType) => void;
  jurisdiction: string;
  onJurisdiction: (value: string) => void;
  showJobAddressHint: boolean;
  neededBy: string;
  onNeededBy: (day: string) => void;
  presets: Array<{ id: PermitNeededByPreset; label: string; selected: boolean; disabled: boolean }>;
  onPreset: (id: PermitNeededByPreset) => void;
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
  neededBy,
  onNeededBy,
  presets,
  onPreset,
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
            ) : null}
          </div>
          <div className="grid content-start gap-2">
            <p className="text-sm font-semibold">Needed by</p>
            <div className="relative">
              <div className="pointer-events-none flex h-10 items-center rounded-lg border border-input bg-card px-3 text-sm">
                <span className={neededBy ? "text-foreground" : "text-muted-foreground"}>
                  {neededBy ? formatPermitNeededBy(neededBy) : "Pick a date"}
                </span>
                <Calendar className="ml-auto size-4 text-muted-foreground" />
              </div>
              <input
                type="date"
                aria-label="Needed by"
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

        <div className="grid gap-2">
          <div className="flex items-baseline justify-between gap-3">
            <p className="text-sm font-semibold">Assign to</p>
            <p className="text-xs text-muted-foreground">Office staff first</p>
          </div>
          {assignees.length === 0 ? (
            <p className="text-sm text-muted-foreground">Add someone on the team before requesting a permit.</p>
          ) : (
            <div className="grid grid-cols-[repeat(auto-fit,minmax(9.75rem,1fr))] gap-2">
              {assignees.map((member, index) => (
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
                      ASSIGNEE_COLORS[index % ASSIGNEE_COLORS.length],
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
        </div>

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
