"use client";

import { useRef, useState } from "react";
import { Plus, Trash2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  CHECKLIST_STATUS_LABELS,
  checklistItemStatus,
  checklistPhotoLabel,
  draftsForTemplate,
  naReasonError,
  photoChecklistBadge,
  photoChecklistDetail,
  type ChecklistItemStatus,
  type ChecklistPhotoLink,
  type ChecklistProgress,
  type JobChecklistItem,
  type PhotoChecklistTemplate,
} from "@/lib/photo-checklist";
import { cn } from "@/lib/utils";

export type ChecklistPhotoChoice = {
  id: string;
  caption: string;
  imageUrl: string;
  companycamPhotoId?: string | null;
};

type ChecklistAction = Promise<boolean | void> | boolean | void;

const STATUS_CLASS: Record<ChecklistItemStatus, string> = {
  missing: "border-amber-200 bg-amber-50 text-amber-950",
  captured: "border-emerald-200 bg-emerald-50 text-emerald-950",
  na: "border-border bg-muted text-muted-foreground",
};

export function PhotoChecklistBadge({
  progress,
  onOpen,
}: {
  progress: ChecklistProgress;
  onOpen: () => void;
}) {
  const badge = photoChecklistBadge(progress);
  if (badge.tone === "idle") return null;
  return (
    <button
      type="button"
      onClick={onOpen}
      className={cn(
        "inline-flex h-7 items-center rounded-full border px-2.5 text-xs font-medium",
        badge.tone === "complete"
          ? "border-emerald-200 bg-emerald-50 text-emerald-950"
          : "border-amber-200 bg-amber-50 text-amber-950",
      )}
    >
      {badge.label}
    </button>
  );
}

export function PhotoChecklistView({
  progress,
  groups,
  photos,
  links,
  templates,
  pendingByTemplate,
  disabled,
  busyId,
  notice,
  onApply,
  onSync,
  onRemove,
  onUpload,
  onLink,
  onUnlink,
  onMarkNa,
  onClearNa,
}: {
  progress: ChecklistProgress;
  groups: { templateId: string | null; label: string; items: JobChecklistItem[] }[];
  photos: ChecklistPhotoChoice[];
  links: ChecklistPhotoLink[];
  templates: PhotoChecklistTemplate[];
  pendingByTemplate: Record<string, number>;
  disabled?: boolean;
  busyId?: string | null;
  notice?: string | null;
  onApply: (templateId: string) => ChecklistAction;
  onSync: (templateId: string) => ChecklistAction;
  onRemove: (templateId: string, label: string) => ChecklistAction;
  onUpload: (item: JobChecklistItem, file: File) => Promise<void> | void;
  onLink: (itemId: string, photoId: string) => ChecklistAction;
  onUnlink: (linkId: string) => ChecklistAction;
  onMarkNa: (itemId: string, reason: string) => ChecklistAction;
  onClearNa: (itemId: string) => ChecklistAction;
}) {
  const [templateId, setTemplateId] = useState(templates[0]?.id ?? "");
  const selectedTemplateId = templates.some((template) => template.id === templateId)
    ? templateId
    : (templates[0]?.id ?? "");
  const badge = photoChecklistBadge(progress);
  const fraction = progress.required > 0 ? progress.satisfied / progress.required : 0;
  const liveIds = new Set(photos.map((photo) => photo.id));

  return (
    <section className="rounded-[12px] border bg-card p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-medium">Required photos</h2>
          <p className="mt-0.5 text-sm text-muted-foreground">{photoChecklistDetail(progress)}</p>
        </div>
        {progress.required > 0 ? (
          <p
            className={cn(
              "inline-flex h-7 items-center rounded-full border px-2.5 text-xs font-medium",
              badge.tone === "complete"
                ? "border-emerald-200 bg-emerald-50 text-emerald-950"
                : "border-amber-200 bg-amber-50 text-amber-950",
            )}
          >
            {progress.satisfied}/{progress.required} required
          </p>
        ) : null}
      </div>
      {progress.required > 0 ? (
        <div
          className="mt-3 h-1.5 overflow-hidden rounded-full bg-muted"
          role="progressbar"
          aria-valuenow={progress.satisfied}
          aria-valuemin={0}
          aria-valuemax={progress.required}
          aria-label="Required photos captured"
        >
          <div className="h-full bg-primary" style={{ width: `${Math.round(fraction * 100)}%` }} />
        </div>
      ) : null}
      {notice ? <p className="mt-3 text-sm text-muted-foreground">{notice}</p> : null}
      {templates.length > 0 && !disabled ? (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <Select
            value={selectedTemplateId}
            onValueChange={(value) => {
              if (value) setTemplateId(value);
            }}
            items={templates.map((template) => ({ value: template.id, label: template.name }))}
          >
            <SelectTrigger className="h-8 w-auto min-w-48 bg-background" aria-label="Checklist template">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {templates.map((template) => (
                <SelectItem key={template.id} value={template.id}>
                  {template.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="bg-background"
            disabled={!selectedTemplateId || busyId === selectedTemplateId}
            onClick={() => {
              if (selectedTemplateId) void onApply(selectedTemplateId);
            }}
          >
            <Plus data-icon="inline-start" />
            Apply checklist
          </Button>
        </div>
      ) : null}
      <div className="mt-4 space-y-6">
        {groups.map((group) => {
          const pending = group.templateId ? (pendingByTemplate[group.templateId] ?? 0) : 0;
          return (
            <div key={group.templateId ?? "loose"} className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-medium">{group.label}</h3>
                {group.templateId && !disabled ? (
                  <div className="flex flex-wrap gap-2">
                    {pending > 0 ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="bg-background"
                        disabled={busyId === group.templateId}
                        onClick={() => void onSync(group.templateId as string)}
                      >
                        Add {pending} new
                      </Button>
                    ) : null}
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={busyId === group.templateId}
                      onClick={() => void onRemove(group.templateId as string, group.label)}
                    >
                      <Trash2 data-icon="inline-start" />
                      Remove
                    </Button>
                  </div>
                ) : null}
              </div>
              <ul className="space-y-3">
                {group.items.map((item) => (
                  <ChecklistRow
                    key={item.id}
                    item={item}
                    status={checklistItemStatus(item, links, liveIds)}
                    photos={photos}
                    links={links.filter((link) => link.itemId === item.id)}
                    disabled={disabled}
                    busy={busyId === item.id}
                    onUpload={onUpload}
                    onLink={onLink}
                    onUnlink={onUnlink}
                    onMarkNa={onMarkNa}
                    onClearNa={onClearNa}
                  />
                ))}
              </ul>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function ChecklistRow({
  item,
  status,
  photos,
  links,
  disabled,
  busy,
  onUpload,
  onLink,
  onUnlink,
  onMarkNa,
  onClearNa,
}: {
  item: JobChecklistItem;
  status: ChecklistItemStatus;
  photos: ChecklistPhotoChoice[];
  links: ChecklistPhotoLink[];
  disabled?: boolean;
  busy?: boolean;
  onUpload: (item: JobChecklistItem, file: File) => Promise<void> | void;
  onLink: (itemId: string, photoId: string) => ChecklistAction;
  onUnlink: (linkId: string) => ChecklistAction;
  onMarkNa: (itemId: string, reason: string) => ChecklistAction;
  onClearNa: (itemId: string) => ChecklistAction;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [naOpen, setNaOpen] = useState(false);
  const [reason, setReason] = useState(item.naReason);
  const [reasonError, setReasonError] = useState<string | null>(null);
  const linkedIds = new Set(links.map((link) => link.photoId));
  const choices = photos.filter((photo) => !linkedIds.has(photo.id));
  const linked = links.map((link) => ({
    link,
    photo: photos.find((photo) => photo.id === link.photoId) ?? null,
  }));

  return (
    <li className="rounded-xl border bg-background p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-sm font-medium">{item.name}</p>
            <span className={cn("inline-flex h-5 items-center rounded-full border px-2 text-[11px] font-medium", STATUS_CLASS[status])}>
              {CHECKLIST_STATUS_LABELS[status]}
            </span>
            {item.required ? null : (
              <span className="text-[11px] text-muted-foreground">Optional</span>
            )}
          </div>
          {item.description ? <p className="mt-1 text-sm text-muted-foreground">{item.description}</p> : null}
          {status === "na" ? <p className="mt-1 text-sm text-muted-foreground">N/A: {item.naReason}</p> : null}
        </div>
      </div>
      {linked.length > 0 ? (
        <ul className="mt-3 flex flex-wrap gap-2">
          {linked.map(({ link, photo }) => (
            <li key={link.id} className="flex items-center gap-2 rounded-lg border pr-2">
              {photo ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={photo.imageUrl} alt={checklistPhotoLabel(photo)} className="size-12 rounded-l-lg object-cover" />
              ) : (
                <span className="px-2 text-xs text-muted-foreground">Photo unavailable</span>
              )}
              <span className="max-w-40 truncate text-xs">{photo ? checklistPhotoLabel(photo) : "Removed"}</span>
              {disabled ? null : (
                <button
                  type="button"
                  className="text-xs text-muted-foreground hover:text-foreground"
                  disabled={busy}
                  onClick={() => void onUnlink(link.id)}
                >
                  Remove
                </button>
              )}
            </li>
          ))}
        </ul>
      ) : null}
      {disabled ? null : (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {choices.length > 0 ? (
            <Select
              onValueChange={(value) => {
                if (typeof value === "string" && value) void onLink(item.id, value);
              }}
              items={choices.map((photo) => ({ value: photo.id, label: checklistPhotoLabel(photo) }))}
            >
              <SelectTrigger className="h-8 w-auto min-w-44 bg-card" aria-label={`Tag a photo for ${item.name}`}>
                <SelectValue placeholder="Tag a photo" />
              </SelectTrigger>
              <SelectContent>
                {choices.map((photo) => (
                  <SelectItem key={photo.id} value={photo.id}>
                    {checklistPhotoLabel(photo)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : null}
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="bg-card"
            disabled={busy}
            onClick={() => inputRef.current?.click()}
          >
            <Upload data-icon="inline-start" />
            Upload
          </Button>
          <input
            ref={inputRef}
            type="file"
            accept="image/*"
            className="sr-only"
            aria-label={`Upload a photo for ${item.name}`}
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) void onUpload(item, file);
            }}
          />
          {status === "na" ? (
            <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => void onClearNa(item.id)}>
              Clear N/A
            </Button>
          ) : status === "missing" ? (
            <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => setNaOpen((open) => !open)}>
              Mark N/A
            </Button>
          ) : null}
        </div>
      )}
      {naOpen && !disabled && status === "missing" ? (
        <form
          className="mt-3 flex flex-wrap items-start gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            const problem = naReasonError(reason);
            setReasonError(problem);
            if (problem) return;
            void Promise.resolve(onMarkNa(item.id, reason.trim())).then((saved) => {
              if (saved !== false) setNaOpen(false);
            });
          }}
        >
          <div className="min-w-56 flex-1">
            <Input
              value={reason}
              placeholder="Why this photo does not apply"
              aria-label={`N/A reason for ${item.name}`}
              onChange={(event) => setReason(event.target.value)}
            />
            {reasonError ? <p className="mt-1 text-xs text-destructive">{reasonError}</p> : null}
          </div>
          <Button type="submit" size="sm" disabled={busy}>
            Save N/A
          </Button>
        </form>
      ) : null}
    </li>
  );
}

export function pendingTemplateCounts(
  templates: readonly PhotoChecklistTemplate[],
  items: readonly JobChecklistItem[],
) {
  const counts: Record<string, number> = {};
  for (const template of templates) {
    const count = draftsForTemplate(template, items).length;
    if (count > 0) counts[template.id] = count;
  }
  return counts;
}
