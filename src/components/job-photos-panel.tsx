"use client";

import { useMemo, useState } from "react";
import { Plus, RotateCcw, Star, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { PhotoViewer } from "@/components/photo-viewer";
import { PhotoCategoryBadge } from "@/components/status-badge";
import { useCrm } from "@/lib/crm-store";
import { formatDateTimeUtc } from "@/lib/format";
import { livePhotos, primaryJobPhoto, trashedPhotos } from "@/lib/photo-trash";
import { groupJobPhotos, PHOTO_SORT_LABELS, PHOTO_TAG_FILTERS, sortPhotos, type PhotoSort } from "@/lib/photos-feed";
import type { JobPhoto, PhotoAuditEvent, PhotoCategory } from "@/lib/types";
import { canManageJobPhotos } from "@/lib/visibility";
import { PhotoAnalysisButton } from "@/components/photo-analysis-controls";
import { JobPhotoChecklist } from "@/components/job-photo-checklist";
import { categoryForChecklistItem } from "@/lib/photo-checklist";
import { confirmDialog } from "@/components/ui/confirm-dialog";

export function JobPhotosPanel({
  jobId,
  disabled,
  onAddPhoto,
}: {
  jobId: string;
  disabled?: boolean;
  onAddPhoto: () => void;
}) {
  const crm = useCrm();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [trashOpen, setTrashOpen] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [tag, setTag] = useState<"all" | PhotoCategory>("all");
  const [sort, setSort] = useState<PhotoSort>("newest");
  const [showAll, setShowAll] = useState(false);
  const canManage = canManageJobPhotos(crm.effectiveStaff?.role ?? crm.viewer?.role);
  const manageDisabled = Boolean(disabled || !canManage);

  const job = crm.getJob(jobId);
  const photos = useMemo(() => livePhotos(crm.photos, jobId), [crm.photos, jobId]);
  const filtered = useMemo(
    () => photos.filter((photo) => tag === "all" || photo.category === tag),
    [photos, tag],
  );
  const groups = useMemo(() => groupJobPhotos(filtered, sort), [filtered, sort]);
  const ordered = useMemo(() => sortPhotos(filtered, sort), [filtered, sort]);
  const visibleGroups = useMemo(() => {
    if (showAll || filtered.length <= 3) return groups;
    let remaining = 3;
    return groups
      .map((group) => {
        if (remaining <= 0) return { ...group, items: [] as JobPhoto[] };
        const items = group.items.slice(0, remaining);
        remaining -= items.length;
        return { ...group, items };
      })
      .filter((group) => group.items.length > 0);
  }, [filtered.length, groups, showAll]);
  const openPhoto = photos.find((photo) => photo.id === openId) ?? null;
  const trashed = useMemo(() => trashedPhotos(crm.photos, jobId), [crm.photos, jobId]);
  const primary = job ? primaryJobPhoto(crm.photos, job) : null;
  const audit = useMemo(
    () =>
      [...(crm.photoAuditEvents ?? [])]
        .filter((event) => event.jobId === jobId)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [crm.photoAuditEvents, jobId],
  );

  async function trash(photo: JobPhoto) {
    if (manageDisabled) return;
    if (
      !(await confirmDialog(
        `Move “${photo.caption.trim() || "Untitled"}” to the Project Trashcan?\n\nIt will leave the gallery, but the file stays in storage and can be restored.`,
      ))
    ) {
      return;
    }
    setBusyId(photo.id);
    try {
      const ok = await crm.deleteJobPhoto(photo.id);
      if (ok) {
        toast.success("Moved to Project Trashcan.");
        setTrashOpen(true);
      }
    } finally {
      setBusyId(null);
    }
  }

  async function restore(photo: JobPhoto) {
    if (manageDisabled) return;
    setBusyId(photo.id);
    try {
      const ok = await crm.restoreJobPhoto(photo.id);
      if (ok) toast.success("Photo restored to the gallery.");
    } finally {
      setBusyId(null);
    }
  }

  async function setPrimary(photo: JobPhoto) {
    if (manageDisabled || !job) return;
    if (job.primaryPhotoId === photo.id) return;
    setBusyId(photo.id);
    try {
      const ok = await crm.updateJob(job.id, { primaryPhotoId: photo.id });
      if (ok) toast.success("Primary project photo updated.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-8">
      <JobPhotoChecklist
        jobId={jobId}
        trades={job?.trades ?? []}
        photos={photos.map((photo) => ({
          id: photo.id,
          caption: photo.caption,
          imageUrl: photo.imageUrl,
          companycamPhotoId: photo.companycamPhotoId,
        }))}
        disabled={manageDisabled}
        uploadPhoto={async (item, file) => {
          const saved = await crm.addJobPhoto({
            jobId,
            caption: item.name,
            category: categoryForChecklistItem(item.name),
            takenAt: new Date().toISOString(),
            file,
          });
          return saved?.id ?? null;
        }}
      />
      <section>
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-base font-medium">
              {photos.length === 0 ? "No photos yet" : `${photos.length} photo${photos.length === 1 ? "" : "s"}`}
            </p>
            <p className="mt-0.5 text-sm text-muted-foreground">The primary photo shows in the job header.</p>
          </div>
          {canManage ? (
            <div className="flex flex-wrap items-center gap-2">
              {photos.length > 0 ? (
                <>
                  <Select
                    value={tag}
                    onValueChange={(value) => {
                      setTag((value as "all" | PhotoCategory) ?? "all");
                      setShowAll(false);
                    }}
                    items={PHOTO_TAG_FILTERS.map((item) => ({ value: item.value, label: item.label }))}
                  >
                    <SelectTrigger className="h-8 w-auto rounded-lg bg-card" aria-label="Filter by tag">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {PHOTO_TAG_FILTERS.map((item) => (
                        <SelectItem key={item.value} value={item.value}>
                          {item.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Select
                    value={sort}
                    onValueChange={(value) => setSort((value as PhotoSort) ?? "newest")}
                    items={Object.entries(PHOTO_SORT_LABELS).map(([value, label]) => ({ value, label }))}
                  >
                    <SelectTrigger className="h-8 w-auto rounded-lg bg-card" aria-label="Sort photos">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {Object.entries(PHOTO_SORT_LABELS).map(([value, label]) => (
                        <SelectItem key={value} value={value}>
                          {label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </>
              ) : null}
              <PhotoAnalysisButton jobId={jobId} photoIds={photos.map((photo) => photo.id)} disabled={manageDisabled} />
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="bg-card"
                disabled={disabled}
                onClick={() => setTrashOpen((open) => !open)}
              >
                <Trash2 data-icon="inline-start" />
                Trash
              </Button>
              <Button type="button" size="sm" disabled={disabled} onClick={onAddPhoto}>
                <Plus data-icon="inline-start" />
                Add photos
              </Button>
            </div>
          ) : null}
        </div>
        {photos.length > 0 && filtered.length === 0 ? (
          <p className="text-sm text-muted-foreground">No photos match this tag. Choose All tags or another tag.</p>
        ) : null}
        {filtered.length > 0 ? (
          <div className="space-y-6">
            {visibleGroups.map((group) => (
              <section key={group.key}>
                {sort === "tag" || groups.length > 1 ? (
                  <h3 className="mb-3 text-sm font-medium">{group.label}</h3>
                ) : null}
                <div className="grid gap-3 sm:grid-cols-3">
                  {group.items.map((photo) => {
                    const isPrimary = primary?.id === photo.id;
                    return (
                      <figure key={photo.id} className="group relative overflow-hidden rounded-[12px] border">
                        <button
                          type="button"
                          onClick={() => setOpenId(photo.id)}
                          className="block w-full"
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={photo.imageUrl}
                            alt={photo.caption || "Job photo"}
                            className="aspect-[4/3] w-full object-cover"
                          />
                        </button>
                        <PhotoCategoryBadge
                          category={photo.category}
                          className="absolute top-2 right-2 border-white/20 bg-black/55 text-white"
                        />
                        {isPrimary ? (
                          <span className="absolute top-2 left-2 rounded-md bg-black/70 px-2 py-0.5 text-[11px] font-semibold tracking-wide text-white uppercase">
                            Primary
                          </span>
                        ) : null}
                        {canManage ? (
                          <div className="absolute right-2 bottom-2 flex gap-1 opacity-0 transition-opacity group-hover:opacity-100">
                            <Button
                              type="button"
                              size="icon-sm"
                              variant="secondary"
                              disabled={disabled || busyId === photo.id || isPrimary}
                              aria-label={
                                isPrimary
                                  ? `${photo.caption || "Photo"} is the primary project photo`
                                  : `Set ${photo.caption || "photo"} as primary`
                              }
                              title={isPrimary ? "Primary project photo" : "Set as primary"}
                              onClick={() => void setPrimary(photo)}
                            >
                              <Star className={`size-3.5 ${isPrimary ? "fill-current" : ""}`} />
                            </Button>
                            <Button
                              type="button"
                              size="icon-sm"
                              variant="secondary"
                              disabled={disabled || busyId === photo.id}
                              aria-label={`Move ${photo.caption || "photo"} to trash`}
                              title="Move to Project Trashcan"
                              onClick={() => void trash(photo)}
                            >
                              <Trash2 className="size-3.5" />
                            </Button>
                          </div>
                        ) : null}
                      </figure>
                    );
                  })}
                </div>
              </section>
            ))}
            {!showAll && filtered.length > 3 ? (
              <div className="flex justify-center">
                <Button type="button" variant="outline" className="bg-card" onClick={() => setShowAll(true)}>
                  Show {filtered.length - 3} more
                </Button>
              </div>
            ) : null}
          </div>
        ) : null}
      </section>

      {canManage && trashOpen ? (
        <section className="space-y-4 border-t pt-6">
          <div>
            <p className="text-[11px] font-semibold tracking-[0.16em] uppercase">Project Trashcan</p>
            <p className="mt-0.5 text-sm text-muted-foreground">
              Soft-deleted photos only. Storage copies stay on Backblaze — nothing is purged from here.
            </p>
          </div>

          {trashed.length === 0 ? (
            <p className="text-sm text-muted-foreground">Trashcan is empty for this job.</p>
          ) : (
            <ul className="space-y-2">
              {trashed.map((photo) => (
                <li key={photo.id} className="flex items-center gap-3 rounded-md border px-3 py-2">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={photo.imageUrl}
                    alt=""
                    className="size-14 shrink-0 rounded-sm object-cover"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{photo.caption || "Untitled"}</p>
                    <p className="text-xs text-muted-foreground">
                      {[
                        photo.deletedBy?.trim() ? `Removed by ${photo.deletedBy.trim()}` : null,
                        photo.deletedAt ? formatDateTimeUtc(photo.deletedAt) : null,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={disabled || busyId === photo.id}
                    onClick={() => void restore(photo)}
                  >
                    <RotateCcw data-icon="inline-start" />
                    Restore
                  </Button>
                </li>
              ))}
            </ul>
          )}

          <div>
            <p className="mb-2 text-[11px] font-semibold tracking-[0.16em] uppercase">Audit log</p>
            {audit.length === 0 ? (
              <p className="text-sm text-muted-foreground">No trash or restore events yet.</p>
            ) : (
              <ul className="space-y-1.5">
                {audit.map((event) => (
                  <AuditRow key={event.id} event={event} />
                ))}
              </ul>
            )}
          </div>
        </section>
      ) : null}

      <PhotoViewer
        photo={openPhoto}
        photos={openPhoto && ordered.some((item) => item.id === openPhoto.id) ? ordered : photos}
        open={Boolean(openPhoto)}
        onOpenChange={(open) => {
          if (!open) setOpenId(null);
        }}
        onSelect={setOpenId}
        canManage={!manageDisabled}
        photographer={openPhoto?.createdBy}
      />
    </div>
  );
}

function AuditRow({ event }: { event: PhotoAuditEvent }) {
  const actionLabel = event.action === "restored" ? "Restored" : "Trashed";
  return (
    <li className="rounded-md border px-3 py-2 text-sm">
      <p className="font-medium">
        {actionLabel} “{event.caption.trim() || "Untitled"}”
      </p>
      <p className="mt-0.5 text-xs text-muted-foreground">
        {[event.actor.trim() || null, formatDateTimeUtc(event.createdAt), event.detail.trim() || null]
          .filter(Boolean)
          .join(" · ")}
      </p>
    </li>
  );
}
