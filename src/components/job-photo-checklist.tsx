"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { PhotoChecklistView, pendingTemplateCounts, type ChecklistPhotoChoice } from "@/components/photo-checklist-view";
import { useCrm } from "@/lib/crm-store";
import {
  applyChecklistTemplate,
  cachedJobChecklist,
  clearChecklistItemNa,
  dismissChecklistTemplate,
  ensureJobChecklist,
  linkChecklistPhoto,
  markChecklistItemNa,
  subscribeJobChecklist,
  unlinkChecklistPhoto,
} from "@/lib/photo-checklist-client";
import {
  PHOTO_CHECKLIST_MIGRATION,
  checklistProgress,
  groupJobChecklist,
  type JobChecklistItem,
} from "@/lib/photo-checklist";
import { confirmDialog } from "@/components/ui/confirm-dialog";

export function useJobPhotoChecklist(jobId: string, trades: readonly string[], photos: readonly { id: string }[]) {
  const crm = useCrm();
  const companyId = crm.user.companyId;
  const tradeKey = [...trades].map((trade) => trade.trim().toLowerCase()).sort().join("\0");
  const snap = useSyncExternalStore(
    (listener) => subscribeJobChecklist(jobId, listener),
    () => cachedJobChecklist(jobId),
    () => null,
  );
  const [status, setStatus] = useState<{ jobId: string; missing: boolean; error: string | null } | null>(null);

  useEffect(() => {
    if (!companyId || !jobId) return;
    let cancelled = false;
    void ensureJobChecklist({ companyId, jobId, trades })
      .then((result) => {
        if (cancelled) return;
        setStatus({ jobId, missing: result === "missing", error: null });
      })
      .catch((caught: unknown) => {
        if (cancelled) return;
        setStatus({
          jobId,
          missing: false,
          error: caught instanceof Error ? caught.message : "Could not load the photo checklist.",
        });
      });
    return () => {
      cancelled = true;
    };
    // trades is read from this render; tradeKey changes when the set of trades changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [companyId, jobId, tradeKey]);

  const ready = status?.jobId === jobId ? status : null;
  const items = snap?.items ?? [];
  const links = snap?.links ?? [];
  const templates = snap?.templates ?? [];
  const progress = checklistProgress(items, links, new Set(photos.map((photo) => photo.id)));
  const loading = !companyId || (!snap && !ready);

  return {
    companyId,
    loading,
    schemaMissing: ready?.missing === true,
    error: ready?.error ?? null,
    templates,
    items,
    links,
    progress,
  };
}

export function JobPhotoChecklist({
  jobId,
  trades,
  photos,
  disabled,
  uploadPhoto,
}: {
  jobId: string;
  trades: readonly string[];
  photos: ChecklistPhotoChoice[];
  disabled?: boolean;
  uploadPhoto: (item: JobChecklistItem, file: File) => Promise<string | null>;
}) {
  const checklist = useJobPhotoChecklist(jobId, trades, photos);
  const [busyId, setBusyId] = useState<string | null>(null);
  const groups = groupJobChecklist(checklist.items, checklist.templates);
  const pendingByTemplate = pendingTemplateCounts(checklist.templates, checklist.items);

  async function run(id: string, action: () => Promise<void>, success?: string) {
    if (!checklist.companyId) return false;
    setBusyId(id);
    try {
      await action();
      if (success) toast.success(success);
      return true;
    } catch (caught) {
      toast.error(caught instanceof Error ? caught.message : "Could not update the photo checklist.");
      return false;
    } finally {
      setBusyId(null);
    }
  }

  if (checklist.loading && !checklist.progress.hasItems) {
    return (
      <section className="rounded-[12px] border bg-card p-4">
        <p className="text-sm text-muted-foreground">Loading the photo checklist…</p>
      </section>
    );
  }
  if (checklist.schemaMissing) {
    return (
      <section className="rounded-[12px] border bg-card p-4">
        <h2 className="text-base font-medium">Required photos</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Photo checklists need {PHOTO_CHECKLIST_MIGRATION} on this database. Until then, photos still save on the job.
        </p>
      </section>
    );
  }

  return (
    <PhotoChecklistView
      progress={checklist.progress}
      groups={groups}
      photos={photos}
      links={checklist.links}
      templates={checklist.templates}
      pendingByTemplate={pendingByTemplate}
      disabled={disabled}
      busyId={busyId}
      notice={checklist.error}
      onApply={(templateId) =>
        run(templateId, () => applyChecklistTemplate({ companyId: checklist.companyId, jobId, templateId }), "Checklist applied.")
      }
      onSync={(templateId) =>
        run(templateId, () => applyChecklistTemplate({ companyId: checklist.companyId, jobId, templateId }), "New photos added.")
      }
      onRemove={async (templateId, label) => {
        if (!(await confirmDialog(`Remove the ${label} checklist from this job? You can apply it again later.`))) return;
        return run(templateId, () => dismissChecklistTemplate(jobId, templateId), "Checklist removed.");
      }}
      onUpload={async (item, file) => {
        setBusyId(item.id);
        try {
          const photoId = await uploadPhoto(item, file);
          if (!photoId || !checklist.companyId) return;
          await linkChecklistPhoto({ companyId: checklist.companyId, jobId, itemId: item.id, photoId });
          toast.success("Photo added to the checklist.");
        } catch (caught) {
          toast.error(caught instanceof Error ? caught.message : "Could not upload that photo.");
        } finally {
          setBusyId(null);
        }
      }}
      onLink={(itemId, photoId) =>
        run(itemId, () => linkChecklistPhoto({ companyId: checklist.companyId, jobId, itemId, photoId }), "Photo tagged.")
      }
      onUnlink={(linkId) => run(linkId, () => unlinkChecklistPhoto(jobId, linkId))}
      onMarkNa={(itemId, reason) => run(itemId, () => markChecklistItemNa(jobId, itemId, reason), "Marked N/A.")}
      onClearNa={(itemId) => run(itemId, () => clearChecklistItemNa(jobId, itemId), "N/A cleared.")}
    />
  );
}
