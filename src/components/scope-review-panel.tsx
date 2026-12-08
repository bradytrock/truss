"use client";

import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useCrm } from "@/lib/crm-store";
import { formatMoney } from "@/lib/format";
import type { JobInsurance } from "@/lib/insurance";
import type { ClaimLineItem } from "@/lib/insurance";
import { carrierLinesToClaimItems } from "@/lib/scope-review/parse";
import { gapSummary } from "@/lib/scope-review/diff";
import {
  SCOPE_PACKET_DOWNLOAD_NOTE,
  SCOPE_PACKET_FRAMING,
  assertScopeReviewDownloadOnly,
} from "@/lib/scope-review/no-send";
import type { AccessoryCount } from "@/lib/scope-review/accessories";
import type { ApprovalHint } from "@/lib/scope-review/analytics";
import type { CarrierScopeLine, ScopeGap } from "@/lib/scope-review/types";
import type { Job } from "@/lib/types";
import { downloadScopePacketPdf } from "@/lib/scope-review-pdf";
import { queuePhotoAnalysis } from "@/components/photo-analysis-controls";

/**
 * SCOPE_REVIEW_DOWNLOAD_ONLY
 * The packet is a PDF download. This screen never emails or texts an adjuster.
 */

type Version = {
  id: string;
  versionNumber: number;
  fileName: string;
  parsedWith: string;
  lines: CarrierScopeLine[];
};

type ReviewState = {
  id: string;
  priorVersionId: string | null;
  reportLabel: string;
  measurements: { stories?: number; tearOffLayers?: number };
};

type ScopeState = {
  versions: Version[];
  review: ReviewState | null;
  items: ScopeGap[];
  accessories: { id: string; status: "draft" | "accepted"; counts: AccessoryCount[]; note: string } | null;
  hints: ApprovalHint[];
};

const FLAG_LABEL: Record<ScopeGap["flag"], string> = {
  missing: "Missing",
  short: "Short quantity",
  wrong_material: "Different material",
  ok: "On the carrier scope",
};

const STATUS_LABEL: Record<ScopeGap["status"], string> = {
  outstanding: "Still outstanding",
  partial: "Partially approved",
  approved: "Approved",
  excluded: "Excluded",
};

export function ScopeReviewPanel({
  job,
  claim,
  readOnly,
  onApplyLines,
}: {
  job: Job;
  claim: JobInsurance;
  readOnly: boolean;
  onApplyLines: (lines: ClaimLineItem[]) => void;
}) {
  assertScopeReviewDownloadOnly();
  const crm = useCrm();
  const [state, setState] = useState<ScopeState | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [stories, setStories] = useState(1);
  const [layers, setLayers] = useState(1);
  const [lines, setLines] = useState<CarrierScopeLine[]>([]);
  const [selectedPhotos, setSelectedPhotos] = useState<string[]>([]);
  const photos = useMemo(() => (crm.photos ?? []).filter((photo) => photo.jobId === job.id && !photo.deletedAt), [crm.photos, job.id]);

  async function load() {
    const response = await fetch(`/api/insurance/scope?jobId=${encodeURIComponent(job.id)}&carrier=${encodeURIComponent(claim.carrier)}`);
    const body = (await response.json().catch(() => ({}))) as ScopeState & { error?: string };
    if (!response.ok) {
      setError(body.error || "Could not load the scope review.");
      setLoading(false);
      return;
    }
    setState(body);
    setLines(body.versions[0]?.lines ?? []);
    if (body.review?.measurements?.stories) setStories(body.review.measurements.stories);
    if (body.review?.measurements?.tearOffLayers != null) setLayers(body.review.measurements.tearOffLayers);
    setError(null);
    setLoading(false);
  }

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const response = await fetch(`/api/insurance/scope?jobId=${encodeURIComponent(job.id)}&carrier=${encodeURIComponent(claim.carrier)}`);
      const body = (await response.json().catch(() => ({}))) as ScopeState & { error?: string };
      if (cancelled) return;
      if (!response.ok) {
        setError(body.error || "Could not load the scope review.");
        setLoading(false);
        return;
      }
      setState(body);
      setLines(body.versions[0]?.lines ?? []);
      if (body.review?.measurements?.stories) setStories(body.review.measurements.stories);
      if (body.review?.measurements?.tearOffLayers != null) setLayers(body.review.measurements.tearOffLayers);
      setError(null);
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [job.id, claim.carrier]);

  const version = state?.versions[0];
  const summary = gapSummary(state?.items ?? []);
  const gaps = (state?.items ?? []).filter((item) => item.flag !== "ok");

  async function upload(file: File | null) {
    if (!file || readOnly) return;
    setBusy("upload");
    try {
      const form = new FormData();
      form.set("jobId", job.id);
      form.set("file", file);
      const response = await fetch("/api/insurance/scope/parse", { method: "POST", body: form });
      const body = (await response.json().catch(() => ({}))) as { error?: string; reconciled?: boolean; claimLines?: ClaimLineItem[] };
      if (!response.ok) {
        toast.error(body.error || "Could not read that scope.");
        return;
      }
      if (body.claimLines?.length) onApplyLines(body.claimLines);
      toast.success(body.reconciled ? "Revised scope compared with the previous request." : "Carrier scope saved as a new version.");
      await load();
    } finally {
      setBusy(null);
    }
  }

  async function saveLines() {
    if (!version || readOnly) return;
    setBusy("lines");
    try {
      const response = await fetch("/api/insurance/scope", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "lines", jobId: job.id, versionId: version.id, lines }),
      });
      const body = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        toast.error(body.error || "Could not save the lines.");
        return;
      }
      onApplyLines(carrierLinesToClaimItems(lines));
      toast.success("Corrected lines saved. Rebuild the comparison if quantities changed.");
    } finally {
      setBusy(null);
    }
  }

  async function build() {
    if (!version || readOnly) return;
    setBusy("build");
    try {
      const response = await fetch("/api/insurance/scope", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "build",
          jobId: job.id,
          versionId: version.id,
          stories,
          tearOffLayers: layers,
          carrier: claim.carrier,
          adjuster: claim.adjusterName,
          rep: job.salesRep || job.projectManager,
          repId: job.ownerStaffId,
        }),
      });
      const body = (await response.json().catch(() => ({}))) as ScopeState & { error?: string };
      if (!response.ok) {
        toast.error(body.error || "Could not build the comparison.");
        return;
      }
      setState(body);
      toast.success("Comparison built from the measurement report.");
    } finally {
      setBusy(null);
    }
  }

  async function saveItem(item: ScopeGap, patch: Partial<ScopeGap>) {
    if (readOnly) return;
    const response = await fetch("/api/insurance/scope", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "items",
        jobId: job.id,
        items: [
          {
            id: item.id,
            included: patch.included ?? item.included,
            requestedQty: patch.requestedQty ?? item.requestedQty,
            justification: patch.justification ?? item.justification,
            photoIds: patch.photoIds ?? item.photoIds,
            photoMatch: patch.photoMatch ?? item.photoMatch,
          },
        ],
      }),
    });
    const body = (await response.json().catch(() => ({}))) as ScopeState & { error?: string };
    if (!response.ok) {
      toast.error(body.error || "Could not save that line.");
      return;
    }
    setState(body);
  }

  async function runAction(action: "match" | "justify") {
    if (!state?.review || readOnly) return;
    setBusy(action);
    try {
      const response = await fetch("/api/insurance/scope", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, jobId: job.id, reviewId: state.review.id }),
      });
      const body = (await response.json().catch(() => ({}))) as { error?: string; warning?: string | null; state?: ScopeState };
      if (!response.ok || !body.state) {
        toast.error(body.error || "Could not finish that step.");
        return;
      }
      setState(body.state);
      if (body.warning) toast.message(body.warning);
      else toast.success(action === "match" ? "Photo suggestions are ready to confirm." : "Justifications drafted. Edit any line before you download.");
    } finally {
      setBusy(null);
    }
  }

  async function download() {
    if (!state) return;
    setBusy("pdf");
    try {
      await downloadScopePacketPdf({
        company: crm.company,
        job,
        claim,
        items: state.items,
        photos,
        reportLabel: state.review?.reportLabel || "",
      });
    } catch (downloadError) {
      toast.error(downloadError instanceof Error ? downloadError.message : "Could not build the PDF.");
    } finally {
      setBusy(null);
    }
  }

  async function uploadOverhead(file: File | null) {
    if (!file || readOnly) return;
    setBusy("upload-overhead");
    try {
      const photo = await crm.addJobPhoto({
        jobId: job.id,
        caption: file.name.replace(/\.[^.]+$/, "") || "Overhead",
        category: "progress",
        takenAt: new Date().toISOString(),
        file,
      });
      if (!photo) return;
      queuePhotoAnalysis(photo.jobId, [photo.id]);
      setSelectedPhotos((current) => (current.includes(photo.id) ? current : [...current, photo.id]));
      toast.success("Overhead photo added. Estimate the counts when the set is ready.");
    } finally {
      setBusy(null);
    }
  }

  async function countAccessories() {
    if (readOnly || selectedPhotos.length === 0) return;
    setBusy("count");
    try {
      const response = await fetch("/api/insurance/accessories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jobId: job.id, photoIds: selectedPhotos }),
      });
      const body = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        toast.error(body.error || "Could not count accessories.");
        return;
      }
      toast.success("Rough counts are ready. Verify them, then accept.");
      await load();
    } finally {
      setBusy(null);
    }
  }

  async function saveAccessories(status: "draft" | "accepted") {
    if (!state?.accessories || readOnly) return;
    setBusy("accessories");
    try {
      const response = await fetch("/api/insurance/accessories", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: state.accessories.id, counts: state.accessories.counts, status, note: state.accessories.note }),
      });
      const body = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        toast.error(body.error || "Could not save the counts.");
        return;
      }
      toast.success(status === "accepted" ? "Counts accepted. The next comparison will use them." : "Counts saved.");
      await load();
    } finally {
      setBusy(null);
    }
  }

  function patchCount(key: AccessoryCount["key"], count: number) {
    setState((current) => {
      if (!current?.accessories) return current;
      return {
        ...current,
        accessories: {
          ...current.accessories,
          counts: current.accessories.counts.map((item) => (item.key === key ? { ...item, count } : item)),
        },
      };
    });
  }

  return (
    <section className="space-y-4 rounded-[12px] border bg-card p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-medium">Scope of work</h3>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{SCOPE_PACKET_FRAMING}</p>
          <p className="mt-1 text-sm text-muted-foreground">{SCOPE_PACKET_DOWNLOAD_NOTE}</p>
        </div>
        <Button type="button" disabled={!state?.items.length || busy === "pdf"} onClick={() => void download()}>
          Download PDF
        </Button>
      </div>

      {loading ? <p className="text-sm text-muted-foreground">Loading scope review…</p> : null}
      {error ? <p className="text-sm text-destructive">{error}</p> : null}

      {state?.hints.length ? (
        <ul className="space-y-1 rounded-lg bg-muted/50 px-3 py-2 text-sm">
          {state.hints.map((hint) => (
            <li key={`${hint.lineType}-${hint.carrier}`}>{hint.text}</li>
          ))}
        </ul>
      ) : null}

      {state?.review?.priorVersionId ? (
        <p className="text-sm">This comparison is against a revised carrier scope. Lines show approved, partially approved, or still outstanding.</p>
      ) : null}

      <div className="flex flex-wrap items-end gap-3">
        <label className="text-sm">
          <span className="mb-1 block text-xs text-muted-foreground">Carrier scope PDF or CSV</span>
          <Input
            type="file"
            accept=".pdf,.csv,.tsv,.txt,application/pdf,text/csv"
            disabled={readOnly || busy === "upload"}
            onChange={(event) => {
              const file = event.target.files?.[0] ?? null;
              void upload(file);
              event.target.value = "";
            }}
          />
        </label>
        <label className="text-sm">
          <span className="mb-1 block text-xs text-muted-foreground">Stories</span>
          <Input className="w-24" type="number" min={1} value={stories} disabled={readOnly} onChange={(event) => setStories(Number(event.target.value) || 1)} />
        </label>
        <label className="text-sm">
          <span className="mb-1 block text-xs text-muted-foreground">Tear-off layers</span>
          <Input className="w-24" type="number" min={0} value={layers} disabled={readOnly} onChange={(event) => setLayers(Number(event.target.value) || 0)} />
        </label>
        <Button type="button" variant="outline" disabled={readOnly || !version || busy === "build"} onClick={() => void build()}>
          Build from measurements
        </Button>
      </div>
      {version ? (
        <p className="text-xs text-muted-foreground">
          Version {version.versionNumber}
          {version.fileName ? ` · ${version.fileName}` : ""}
          {version.parsedWith ? ` · ${version.parsedWith}` : ""}
        </p>
      ) : (
        <p className="text-sm text-muted-foreground">Upload the carrier estimate to start a versioned scope.</p>
      )}

      {lines.length ? (
        <div className="space-y-2">
          <p className="text-xs font-medium text-muted-foreground">Parsed lines — correct anything the reader missed</p>
          <div className="max-h-72 space-y-2 overflow-auto">
            {lines.map((line, index) => (
              <div key={line.id} className="grid gap-2 md:grid-cols-6">
                <Input value={line.code} aria-label="Code" disabled={readOnly} onChange={(event) => setLines((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, code: event.target.value } : item))} />
                <Input className="md:col-span-2" value={line.description} aria-label="Description" disabled={readOnly} onChange={(event) => setLines((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, description: event.target.value } : item))} />
                <Input type="number" value={line.quantity} aria-label="Quantity" disabled={readOnly} onChange={(event) => setLines((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, quantity: Number(event.target.value) || 0 } : item))} />
                <Input value={line.unit} aria-label="Unit" disabled={readOnly} onChange={(event) => setLines((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, unit: event.target.value } : item))} />
                <Input type="number" value={line.unitPrice ?? ""} aria-label="Unit price" placeholder="Price" disabled={readOnly} onChange={(event) => setLines((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, unitPrice: event.target.value === "" ? null : Number(event.target.value) } : item))} />
              </div>
            ))}
          </div>
          <Button type="button" size="sm" variant="outline" disabled={readOnly || busy === "lines"} onClick={() => void saveLines()}>
            Save corrected lines
          </Button>
        </div>
      ) : null}

      {state?.items.length ? (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm">
              Requested {formatMoney(summary.requested)}
              {summary.unpriced ? ` · ${summary.unpriced} line${summary.unpriced === 1 ? "" : "s"} without a price` : ""}
              {" · "}
              Approved {formatMoney(summary.approved)}
              {" · "}
              Recovered {formatMoney(summary.recovered)}
            </p>
            <div className="flex gap-2">
              <Button type="button" size="sm" variant="outline" disabled={readOnly || busy === "match"} onClick={() => void runAction("match")}>
                Match photos
              </Button>
              <Button type="button" size="sm" variant="outline" disabled={readOnly || busy === "justify"} onClick={() => void runAction("justify")}>
                Draft justifications
              </Button>
            </div>
          </div>
          <p className="text-xs text-muted-foreground">Prices use the carrier&apos;s own unit price when that line is on their scope. Otherwise the company price is used, or the amount stays blank.</p>
          {gaps.map((item) => (
            <article key={item.id} className="space-y-2 rounded-lg border p-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="text-sm font-medium">{item.description}</p>
                  <p className="text-xs text-muted-foreground">
                    {FLAG_LABEL[item.flag]} · {STATUS_LABEL[item.status]} · should {item.shouldQty} {item.unit}, carrier {item.carrierQty} {item.unit}
                    {item.requestedAmount == null ? " · price blank" : ` · ${formatMoney(item.requestedAmount)}`}
                    {item.priceSource === "carrier" ? " at the carrier unit price" : item.priceSource === "company" ? " at the company price" : ""}
                  </p>
                </div>
                <label className="flex items-center gap-2 text-sm">
                  <Checkbox
                    checked={item.included}
                    disabled={readOnly}
                    onCheckedChange={(value) => void saveItem(item, { included: value === true })}
                  />
                  Include
                </label>
              </div>
              <p className="text-xs text-muted-foreground">{item.measurementLabel}: {item.measurementDetail}</p>
              <p className="text-xs text-muted-foreground">{item.citation.source}: {item.citation.text}</p>
              <div className="flex flex-wrap gap-2">
                <Input
                  className="w-28"
                  type="number"
                  aria-label={`Requested quantity for ${item.description}`}
                  value={item.requestedQty}
                  disabled={readOnly}
                  onChange={(event) => {
                    const requestedQty = Number(event.target.value) || 0;
                    setState((current) => current && ({
                      ...current,
                      items: current.items.map((row) => (row.id === item.id ? { ...row, requestedQty } : row)),
                    }));
                  }}
                  onBlur={(event) => void saveItem(item, { requestedQty: Number(event.target.value) || 0 })}
                />
                <span className="self-center text-xs text-muted-foreground">{item.unit}</span>
              </div>
              <Textarea
                value={item.justification}
                aria-label={`Justification for ${item.description}`}
                disabled={readOnly}
                rows={3}
                onChange={(event) => {
                  const justification = event.target.value;
                  setState((current) => current && ({
                    ...current,
                    items: current.items.map((row) => (row.id === item.id ? { ...row, justification } : row)),
                  }));
                }}
                onBlur={(event) => void saveItem(item, { justification: event.target.value })}
              />
              <p className="text-xs text-muted-foreground">
                {item.justificationOrigin === "ai" ? "AI draft" : item.justificationOrigin === "edited" ? "Edited" : "Template"}
                {item.photoMatch === "suggested" ? " · photo match suggested" : item.photoMatch === "confirmed" ? " · photos confirmed" : ""}
              </p>
              {photos.length ? (
                <div className="flex flex-wrap gap-2">
                  {photos.slice(0, 24).map((photo) => {
                    const checked = item.photoIds.includes(photo.id);
                    return (
                      <label key={photo.id} className="flex items-center gap-1 text-xs">
                        <Checkbox
                          checked={checked}
                          disabled={readOnly}
                          onCheckedChange={(value) => {
                            const photoIds = value === true ? [...item.photoIds, photo.id] : item.photoIds.filter((id) => id !== photo.id);
                            void saveItem(item, { photoIds, photoMatch: "confirmed" });
                          }}
                        />
                        {photo.caption.trim() || "Photo"}
                      </label>
                    );
                  })}
                </div>
              ) : null}
            </article>
          ))}
        </div>
      ) : null}

      <div className="space-y-2 border-t pt-4">
        <h4 className="text-sm font-medium">Overhead accessory count</h4>
        <p className="text-sm text-muted-foreground">Upload drone or overhead photos, or pick them from the job. The count is a rough AI estimate to verify. Accepted counts feed the next comparison and override the measurement report for those penetrations. The source is stored with the count.</p>
        <label className="inline-flex cursor-pointer items-center">
          <input
            type="file"
            accept="image/*"
            className="sr-only"
            disabled={readOnly || busy === "upload-overhead"}
            onChange={(event) => {
              const file = event.target.files?.[0] ?? null;
              event.target.value = "";
              void uploadOverhead(file);
            }}
          />
          <span className="inline-flex h-8 items-center rounded-md border px-3 text-sm">{busy === "upload-overhead" ? "Uploading…" : "Upload overhead photo"}</span>
        </label>
        <div className="flex flex-wrap gap-2">
          {photos.slice(0, 24).map((photo) => (
            <label key={photo.id} className="flex items-center gap-1 text-xs">
              <Checkbox
                checked={selectedPhotos.includes(photo.id)}
                disabled={readOnly}
                onCheckedChange={(value) => {
                  setSelectedPhotos((current) => value === true ? [...current, photo.id] : current.filter((id) => id !== photo.id));
                }}
              />
              {photo.caption.trim() || "Photo"}
            </label>
          ))}
        </div>
        <Button type="button" size="sm" variant="outline" disabled={readOnly || busy === "count" || selectedPhotos.length === 0} onClick={() => void countAccessories()}>
          Estimate counts
        </Button>
        {state?.accessories ? (
          <div className="space-y-2">
            <p className="text-xs text-muted-foreground">{state.accessories.status === "accepted" ? "Accepted" : "Draft estimate"} · {state.accessories.note}</p>
            <div className="grid gap-2 sm:grid-cols-2">
              {state.accessories.counts.map((item) => {
                const found = item.photoIds
                  .map((id) => photos.find((photo) => photo.id === id)?.caption.trim() || "Photo")
                  .join(", ");
                return (
                  <label key={item.key} className="space-y-1 text-sm">
                    <span className="flex items-center justify-between gap-2">
                      <span>
                        {item.label}
                        {item.length ? " (ft)" : ""}
                        {item.confidence ? <span className="text-xs text-muted-foreground"> · {Math.round(item.confidence * 100)}% confidence</span> : null}
                      </span>
                      <Input
                        className="w-24"
                        type="number"
                        min={0}
                        value={item.count}
                        disabled={readOnly}
                        aria-label={item.label}
                        onChange={(event) => patchCount(item.key, Number(event.target.value) || 0)}
                      />
                    </span>
                    <span className="block text-xs text-muted-foreground">{found ? `Seen in ${found}` : "Not tied to a specific photo"}</span>
                  </label>
                );
              })}
            </div>
            <div className="flex gap-2">
              <Button type="button" size="sm" variant="outline" disabled={readOnly || busy === "accessories"} onClick={() => void saveAccessories("draft")}>
                Save draft
              </Button>
              <Button type="button" size="sm" disabled={readOnly || busy === "accessories"} onClick={() => void saveAccessories("accepted")}>
                Accept counts
              </Button>
            </div>
          </div>
        ) : null}
      </div>
    </section>
  );
}
