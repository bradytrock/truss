"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { useCrm } from "@/lib/crm-store";
import {
  cachedJobChecklist,
  ensureJobChecklist,
  subscribeJobChecklist,
} from "@/lib/photo-checklist-client";
import { checklistProgress } from "@/lib/photo-checklist";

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
