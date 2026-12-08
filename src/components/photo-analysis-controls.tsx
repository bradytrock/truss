"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { assertScopeReviewDownloadOnly } from "@/lib/scope-review/no-send";

/**
 * SCOPE_REVIEW_DOWNLOAD_ONLY — photo notes stay in the CRM until someone accepts them.
 * Accepting a note never sends it to an adjuster or carrier.
 */
type Draft = {
  status?: string;
  draft_notes?: string;
  accepted_notes?: string;
  component?: string;
  tags?: string[];
  error?: string;
};

type Run = { status?: string; total?: number; done?: number; failed?: number } | null;
type StatusBody = { enabled?: boolean; run?: Run; photos?: Array<{ status?: string; error?: string }> };

function failureNote(body: StatusBody) {
  return body.photos?.find((photo) => photo.status === "failed" && photo.error?.trim())?.error?.trim() || "";
}

export function queuePhotoAnalysis(jobId: string, photoIds: string[]) {
  assertScopeReviewDownloadOnly();
  if (!jobId || photoIds.length === 0) return;
  void fetch("/api/photos/analyze", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jobId, photoIds }),
  }).catch(() => undefined);
}

export function PhotoAnalysisButton({ jobId, photoIds, disabled }: { jobId: string; photoIds: string[]; disabled?: boolean }) {
  const [run, setRun] = useState<Run>(null);
  const [note, setNote] = useState("");
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);

  function applyStatus(body: StatusBody) {
    setEnabled(body.enabled === true);
    setRun(body.run ?? null);
    setNote(failureNote(body));
  }

  async function refresh() {
    const response = await fetch(`/api/photos/analyze?jobId=${encodeURIComponent(jobId)}`);
    const body = (await response.json().catch(() => ({}))) as StatusBody;
    if (!response.ok) return;
    applyStatus(body);
  }

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const response = await fetch(`/api/photos/analyze?jobId=${encodeURIComponent(jobId)}`);
      const body = (await response.json().catch(() => ({}))) as StatusBody;
      if (cancelled || !response.ok) return;
      applyStatus(body);
    })();
    return () => {
      cancelled = true;
    };
  }, [jobId]);

  useEffect(() => {
    if (!run || (run.status !== "queued" && run.status !== "running")) return;
    const timer = window.setInterval(() => {
      void (async () => {
        await fetch("/api/photos/analyze", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "step", jobId }),
        });
        const response = await fetch(`/api/photos/analyze?jobId=${encodeURIComponent(jobId)}`);
        const body = (await response.json().catch(() => ({}))) as StatusBody;
        if (!response.ok) return;
        applyStatus(body);
      })();
    }, 4000);
    return () => window.clearInterval(timer);
  }, [jobId, run]);

  async function start() {
    if (disabled || busy) return;
    setBusy(true);
    try {
      const response = await fetch("/api/photos/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jobId, photoIds }),
      });
      const body = (await response.json().catch(() => ({}))) as { skipped?: boolean; reason?: string; error?: string; total?: number };
      if (!response.ok) {
        toast.error(body.error || "Could not start photo analysis.");
        return;
      }
      if (body.skipped) {
        toast.message(body.reason || "Photo analysis is off.");
        setEnabled(false);
        return;
      }
      toast.success(`Queued ${body.total ?? photoIds.length} photo${(body.total ?? photoIds.length) === 1 ? "" : "s"}. Notes stay drafts until you accept them.`);
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  const running = run?.status === "queued" || run?.status === "running";
  const progress = running
    ? `Analyzing photos: ${run?.done ?? 0} of ${run?.total ?? 0}${run?.failed ? `, ${run.failed} failed` : ""}.`
    : null;
  const finished = !running && (run?.failed ?? 0) > 0
    ? `${run?.failed} of ${run?.total ?? run?.failed} photos could not be analyzed.${note ? ` ${note}` : ""}`
    : "";

  return (
    <div className="flex flex-col items-end gap-1">
      <Button type="button" size="sm" variant="outline" disabled={disabled || busy || photoIds.length === 0} onClick={() => void start()}>
        {busy ? "Queuing…" : "Analyze photos"}
      </Button>
      {enabled === false ? <p className="max-w-xs text-right text-xs text-muted-foreground">Photo analysis is off. Turn it on in Settings → Scope rules.</p> : null}
      {progress ? <p className="text-xs text-muted-foreground">{progress}</p> : null}
      {running && note ? <p className="max-w-xs text-right text-xs text-muted-foreground">{note}</p> : null}
      {finished ? <p className="max-w-xs text-right text-xs text-muted-foreground">{finished}</p> : null}
    </div>
  );
}

export function PhotoAnalysisNote({
  photoId,
  canManage,
  onApplyNotes,
}: {
  photoId: string;
  canManage: boolean;
  onApplyNotes: (notes: string) => void;
}) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const response = await fetch(`/api/photos/analyze?photoId=${encodeURIComponent(photoId)}&jobId=_`);
      const body = (await response.json().catch(() => ({}))) as { photo?: Draft | null };
      if (cancelled || !body.photo) return;
      setDraft(body.photo);
      setNotes(body.photo.status === "accepted" ? body.photo.accepted_notes || "" : body.photo.draft_notes || "");
    })();
    return () => {
      cancelled = true;
    };
  }, [photoId]);

  if (!draft || draft.status === "queued" || draft.status === "running") {
    return draft ? <p className="text-xs text-muted-foreground">AI note is queued.</p> : null;
  }
  if (draft.status === "failed") {
    return <p className="text-xs text-muted-foreground">{draft.error || "AI could not read this photo."}</p>;
  }

  const label = draft.status === "accepted" ? "Accepted note" : "AI draft — not accepted";
  const tags = Array.isArray(draft.tags) ? draft.tags.filter((tag) => typeof tag === "string") : [];

  async function accept() {
    if (!canManage || busy) return;
    setBusy(true);
    try {
      const response = await fetch("/api/photos/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "accept", photoId, notes, tags }),
      });
      const body = (await response.json().catch(() => ({}))) as { notes?: string; error?: string };
      if (!response.ok) {
        toast.error(body.error || "Could not accept the note.");
        return;
      }
      setDraft((current) => (current ? { ...current, status: "accepted", accepted_notes: notes } : current));
      if (body.notes) onApplyNotes(body.notes);
      toast.success("AI note accepted.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2 rounded-lg border bg-muted/40 p-3">
      <p className="text-xs font-medium">{label}</p>
      {draft.component ? <p className="text-xs text-muted-foreground">Component: {draft.component.replaceAll("_", " ")}</p> : null}
      {tags.length ? <p className="text-xs text-muted-foreground">{tags.join(" · ")}</p> : null}
      <Textarea value={notes} disabled={!canManage} rows={4} aria-label="AI photo note" onChange={(event) => setNotes(event.target.value)} />
      {draft.status !== "accepted" && canManage ? (
        <Button type="button" size="sm" disabled={busy || !notes.trim()} onClick={() => void accept()}>
          Accept note
        </Button>
      ) : null}
    </div>
  );
}
