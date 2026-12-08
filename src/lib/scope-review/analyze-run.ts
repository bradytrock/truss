import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { companyIdFromObjectKey } from "../storage/keys.ts";
import { getStoredObject } from "../storage/object-store.ts";
import { accessoryPrompt, completeJson, justificationPrompt, photoAnalysisPrompt, photoMatchPrompt } from "./ai.ts";
import { parseAccessoryEstimate } from "./accessories.ts";
import { isMissingScopeTable, missingScopeSchemaMessage, rowsOf, scopeDb } from "./db.ts";
import { mediaTypeForBytes, readErrorMessage, storageKeyForPhoto, unsupportedPhotoMessage } from "./photo-bytes.ts";
import { mergePhotoMatches, parsePhotoAnalysis, parsePhotoMatchResponse, suggestPhotoMatches, type MatchablePhoto } from "./photos.ts";
import { applyJustifications, applyMatchSuggestions, loadPhotoRecords } from "./store.ts";
import { assertScopeReviewDownloadOnly } from "./no-send.ts";

const MAX_PHOTO_BYTES = 8 * 1024 * 1024;

function text(value: unknown) {
  return typeof value === "string" ? value : "";
}

function safeImageUrl(raw: string, origin: string) {
  if (!raw) return null;
  if (raw.startsWith("/")) return `${origin}${raw}`;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  const host = url.hostname.toLowerCase();
  if (host === "169.254.169.254" || host === "metadata.google.internal" || host.endsWith(".internal")) return null;
  return url.toString();
}

function imageFromBytes(bytes: Uint8Array, contentType: string) {
  if (bytes.byteLength <= 0) throw new Error("Photo file was empty.");
  if (bytes.byteLength > MAX_PHOTO_BYTES) throw new Error("Photo is larger than 8 MB.");
  const mediaType = mediaTypeForBytes(bytes, contentType);
  if (!mediaType) throw new Error(unsupportedPhotoMessage(bytes));
  return { mediaType, data: Buffer.from(bytes).toString("base64") };
}

/**
 * Job photos are private and served at /api/storage/object. Reading them by
 * calling that URL from the server fails (the process cannot fetch itself).
 * Load the blob directly. Public http(s) URLs still use fetch.
 */
async function loadImage(input: { imageUrl: string; storagePath: string; companyId: string; origin: string; cookie: string }) {
  const key = storageKeyForPhoto(input.imageUrl, input.storagePath);
  if (key) {
    const owner = companyIdFromObjectKey(key);
    if (!owner || owner !== input.companyId) throw new Error("That photo is not in this company.");
    const object = await getStoredObject(key);
    if (!object.body) throw new Error("Photo file was not found in storage.");
    return imageFromBytes(await object.body.transformToByteArray(), object.contentType);
  }
  const url = safeImageUrl(input.imageUrl, input.origin);
  if (!url) throw new Error("Could not read that photo for analysis.");
  let response: Response;
  try {
    const sameOrigin = input.origin && url.startsWith(input.origin);
    response = await fetch(url, { headers: sameOrigin && input.cookie ? { cookie: input.cookie } : {} });
  } catch (error) {
    throw new Error(readErrorMessage(error, "Could not read that photo for analysis."));
  }
  if (!response.ok) throw new Error(`Could not read that photo (${response.status}).`);
  return imageFromBytes(new Uint8Array(await response.arrayBuffer()), response.headers.get("content-type") || "");
}

export async function queuePhotoAnalysis(
  supabase: SupabaseClient<Database>,
  input: { companyId: string; jobId: string; photoIds: string[] },
) {
  assertScopeReviewDownloadOnly();
  const db = scopeDb(supabase);
  const { data: settings, error: settingsError } = await db.from("company_scope_rules").select("photo_analysis_enabled").eq("company_id", input.companyId).maybeSingle();
  if (settingsError) {
    if (isMissingScopeTable(settingsError)) throw new Error(missingScopeSchemaMessage());
    throw new Error(settingsError.message);
  }
  if (settings?.photo_analysis_enabled !== true) {
    return { skipped: true as const, reason: "Photo analysis is off for this company. A company admin can turn it on in Settings → Scope rules." };
  }
  const ids = [...new Set(input.photoIds.map((id) => id.trim()).filter(Boolean))].slice(0, 80);
  if (!ids.length) return { skipped: true as const, reason: "Choose at least one photo." };
  const { data: run, error } = await db
    .from("photo_analysis_runs")
    .insert({ company_id: input.companyId, job_id: input.jobId, status: "queued", total: ids.length, done: 0, failed: 0 })
    .select("*")
    .single();
  if (error || !run) throw new Error(error?.message || "Could not queue photo analysis.");
  for (const photoId of ids) {
    const { error: upsertError } = await db.from("job_photo_analyses").upsert(
      {
        company_id: input.companyId,
        job_id: input.jobId,
        photo_id: photoId,
        run_id: text(run.id),
        status: "queued",
        draft_notes: "",
        error: "",
        updated_at: new Date().toISOString(),
      },
      { onConflict: "photo_id" },
    );
    if (upsertError) throw new Error(upsertError.message);
  }
  return { skipped: false as const, runId: text(run.id), total: ids.length };
}

export async function processQueuedPhotos(
  supabase: SupabaseClient<Database>,
  input: { companyId: string; jobId: string; origin: string; cookie: string; limit?: number },
) {
  assertScopeReviewDownloadOnly();
  const db = scopeDb(supabase);
  const limit = input.limit ?? 4;
  const stale = new Date(Date.now() - 2 * 60 * 1000).toISOString();
  await db
    .from("job_photo_analyses")
    .update({ status: "queued", updated_at: new Date().toISOString() })
    .eq("company_id", input.companyId)
    .eq("job_id", input.jobId)
    .eq("status", "running")
    .lt("updated_at", stale);
  const queued = await rowsOf(
    db.from("job_photo_analyses").select("*").eq("company_id", input.companyId).eq("job_id", input.jobId).eq("status", "queued").limit(limit),
  );
  if (queued.error) throw new Error(queued.error.message);
  let done = 0;
  let failed = 0;
  for (const row of queued.data) {
    const now = new Date().toISOString();
    await db.from("job_photo_analyses").update({ status: "running", updated_at: now }).eq("id", text(row.id)).eq("company_id", input.companyId);
    try {
      const { data: photo, error } = await db
        .from("job_photos")
        .select("id,image_url,storage_path")
        .eq("id", text(row.photo_id))
        .eq("company_id", input.companyId)
        .maybeSingle();
      if (error || !photo) throw new Error(error?.message || "Photo was not found.");
      const image = await loadImage({
        imageUrl: text(photo.image_url),
        storagePath: text(photo.storage_path),
        companyId: input.companyId,
        origin: input.origin,
        cookie: input.cookie,
      });
      const ai = await completeJson({ prompt: photoAnalysisPrompt(), images: [image] });
      if (!ai.ok) throw new Error(ai.error);
      const draft = parsePhotoAnalysis(ai.data);
      if (!draft) throw new Error("The model did not return a usable note.");
      const { error: updateError } = await db
        .from("job_photo_analyses")
        .update({
          status: "draft",
          draft_notes: draft.notes,
          component: draft.component,
          damage_types: draft.damageTypes,
          condition: draft.condition,
          tags: draft.tags,
          model: ai.model,
          error: "",
          updated_at: new Date().toISOString(),
        })
        .eq("id", text(row.id))
        .eq("company_id", input.companyId);
      if (updateError) throw new Error(updateError.message);
      done += 1;
    } catch (error) {
      failed += 1;
      await db
        .from("job_photo_analyses")
        .update({
          status: "failed",
          error: readErrorMessage(error, "Could not analyze that photo."),
          updated_at: new Date().toISOString(),
        })
        .eq("id", text(row.id))
        .eq("company_id", input.companyId);
    }
  }
  await refreshRun(supabase, input.companyId, input.jobId);
  return { done, failed, processed: queued.data.length };
}

async function refreshRun(supabase: SupabaseClient<Database>, companyId: string, jobId: string) {
  const db = scopeDb(supabase);
  const runs = await rowsOf(
    db.from("photo_analysis_runs").select("*").eq("company_id", companyId).eq("job_id", jobId).order("created_at", { ascending: false }).limit(1),
  );
  const run = runs.data[0];
  if (!run) return;
  const analyses = await rowsOf(db.from("job_photo_analyses").select("status").eq("company_id", companyId).eq("run_id", text(run.id)));
  const statuses = analyses.data.map((row) => text(row.status));
  const done = statuses.filter((status) => status === "draft" || status === "accepted").length;
  const failed = statuses.filter((status) => status === "failed").length;
  const waiting = statuses.filter((status) => status === "queued" || status === "running").length;
  const status = waiting > 0 ? "running" : failed > 0 && done === 0 ? "failed" : "done";
  await db
    .from("photo_analysis_runs")
    .update({ status, total: statuses.length, done, failed, updated_at: new Date().toISOString() })
    .eq("id", text(run.id))
    .eq("company_id", companyId);
}

export async function photoAnalysisStatus(supabase: SupabaseClient<Database>, companyId: string, jobId: string, photoId?: string) {
  const db = scopeDb(supabase);
  const { data: settings } = await db.from("company_scope_rules").select("photo_analysis_enabled").eq("company_id", companyId).maybeSingle();
  if (photoId) {
    const { data, error } = await db.from("job_photo_analyses").select("*").eq("company_id", companyId).eq("photo_id", photoId).maybeSingle();
    if (error && isMissingScopeTable(error)) throw new Error(missingScopeSchemaMessage());
    return { enabled: settings?.photo_analysis_enabled === true, photo: data, run: null };
  }
  const runs = await rowsOf(
    db.from("photo_analysis_runs").select("*").eq("company_id", companyId).eq("job_id", jobId).order("created_at", { ascending: false }).limit(1),
  );
  const analyses = await rowsOf(db.from("job_photo_analyses").select("id,photo_id,status,component,tags,draft_notes,accepted_notes,error").eq("company_id", companyId).eq("job_id", jobId));
  return {
    enabled: settings?.photo_analysis_enabled === true,
    run: runs.data[0] ?? null,
    photos: analyses.data,
  };
}

export async function acceptPhotoAnalysis(
  supabase: SupabaseClient<Database>,
  input: { companyId: string; photoId: string; notes: string; tags?: string[] },
) {
  assertScopeReviewDownloadOnly();
  const db = scopeDb(supabase);
  const notes = input.notes.trim();
  if (!notes) throw new Error("Write a note before accepting it.");
  const { data, error } = await db.from("job_photo_analyses").select("*").eq("company_id", input.companyId).eq("photo_id", input.photoId).maybeSingle();
  if (error) throw new Error(isMissingScopeTable(error) ? missingScopeSchemaMessage() : error.message);
  if (!data) throw new Error("That photo has no AI draft.");
  const tags = input.tags ?? (Array.isArray(data.tags) ? data.tags.filter((tag): tag is string => typeof tag === "string") : []);
  const { error: updateError } = await db
    .from("job_photo_analyses")
    .update({ status: "accepted", accepted_notes: notes, draft_notes: notes, tags, updated_at: new Date().toISOString() })
    .eq("id", text(data.id))
    .eq("company_id", input.companyId);
  if (updateError) throw new Error(updateError.message);
  const { data: photo } = await db.from("job_photos").select("notes").eq("id", input.photoId).eq("company_id", input.companyId).maybeSingle();
  const existing = text(photo?.notes).trim();
  const nextNotes = !existing ? notes : existing.includes(notes) ? existing : `${existing}\n\n${notes}`;
  await db.from("job_photos").update({ notes: nextNotes }).eq("id", input.photoId).eq("company_id", input.companyId);
  return { notes: nextNotes, tags, status: "accepted" as const };
}

function analysisNotes(row: Record<string, unknown> | undefined) {
  if (!row) return { notes: "", component: "", tags: [] as string[] };
  const status = text(row.status);
  const notes = status === "accepted" ? text(row.accepted_notes) : status === "draft" ? text(row.draft_notes) : "";
  return {
    notes,
    component: text(row.component),
    tags: Array.isArray(row.tags) ? row.tags.filter((tag): tag is string => typeof tag === "string") : [],
  };
}

export async function matchReviewPhotos(supabase: SupabaseClient<Database>, companyId: string, jobId: string, reviewId: string) {
  assertScopeReviewDownloadOnly();
  const db = scopeDb(supabase);
  const items = await rowsOf(db.from("insurance_supplement_items").select("*").eq("company_id", companyId).eq("review_id", reviewId));
  if (items.error) throw new Error(items.error.message);
  const records = await loadPhotoRecords(supabase, companyId, jobId);
  const byPhoto = new Map(records.analyses.map((row) => [text(row.photo_id), row]));
  const photos: MatchablePhoto[] = records.photos.map((row) => {
    const analysis = analysisNotes(byPhoto.get(text(row.id)));
    return {
      id: text(row.id),
      caption: text(row.caption),
      notes: [text(row.notes), analysis.notes].filter(Boolean).join("\n"),
      tags: analysis.tags,
      component: analysis.component,
    };
  });
  const targets = items.data
    .filter((row) => row.included !== false && text(row.status) !== "excluded" && text(row.flag) !== "ok")
    .map((row) => ({ id: text(row.id), ruleKey: text(row.rule_key), description: text(row.description) }));
  const deterministic = suggestPhotoMatches({ items: targets, photos });
  let merged = deterministic;
  const ai = await completeJson({
    prompt: photoMatchPrompt({
      items: targets,
      photos: photos.map((photo) => ({ id: photo.id, caption: photo.caption, notes: photo.notes, component: photo.component, tags: photo.tags })),
    }),
  });
  if (ai.ok) {
    const parsed = parsePhotoMatchResponse(ai.data, new Set(targets.map((item) => item.id)), new Set(photos.map((photo) => photo.id)));
    merged = mergePhotoMatches(deterministic, parsed);
  }
  await applyMatchSuggestions(supabase, companyId, merged.map((item) => ({ itemId: item.itemId, photoIds: item.photoIds })));
  return { matched: merged.filter((item) => item.photoIds.length > 0).length, usedAi: ai.ok, warning: ai.ok ? null : ai.error };
}

export async function draftReviewJustifications(supabase: SupabaseClient<Database>, companyId: string, jobId: string, reviewId: string) {
  assertScopeReviewDownloadOnly();
  const db = scopeDb(supabase);
  const items = await rowsOf(db.from("insurance_supplement_items").select("*").eq("company_id", companyId).eq("review_id", reviewId));
  if (items.error) throw new Error(items.error.message);
  const records = await loadPhotoRecords(supabase, companyId, jobId);
  const byPhoto = new Map(records.analyses.map((row) => [text(row.photo_id), row]));
  const included = items.data.filter((row) => row.included !== false && text(row.flag) !== "ok");
  const payload = included.map((row) => {
    const photoIds = Array.isArray(row.photo_ids) ? row.photo_ids.filter((id): id is string => typeof id === "string") : [];
    const photos = photoIds
      .map((id) => {
        const photo = records.photos.find((item) => text(item.id) === id);
        const analysis = analysisNotes(byPhoto.get(id));
        return [text(photo?.caption), text(photo?.notes), analysis.notes].filter(Boolean).join(" — ");
      })
      .filter(Boolean)
      .join("\n");
    const citation = row.citation && typeof row.citation === "object" ? text((row.citation as { text?: string }).text) : "";
    return {
      id: text(row.id),
      description: text(row.description),
      facts: `${text(row.measurement_label)}: ${text(row.measurement_detail)}. Should be ${row.should_qty} ${text(row.unit)}. Carrier has ${row.carrier_qty}. ${citation}`,
      photos: photos || "No photo notes.",
    };
  });
  const ai = await completeJson({ prompt: justificationPrompt(payload) });
  if (!ai.ok) {
    return { drafted: 0, usedAi: false, warning: ai.error };
  }
  const drafts = Array.isArray(ai.data.items) ? ai.data.items : [];
  const updates = drafts.flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const row = item as Record<string, unknown>;
    const id = text(row.id);
    const body = text(row.text);
    if (!id || !body) return [];
    return [{ id, text: body }];
  });
  await applyJustifications(supabase, companyId, updates, "ai");
  return { drafted: updates.length, usedAi: true, warning: null };
}

export async function estimateAccessories(
  supabase: SupabaseClient<Database>,
  input: { companyId: string; jobId: string; photoIds: string[]; origin: string; cookie: string },
) {
  assertScopeReviewDownloadOnly();
  const db = scopeDb(supabase);
  const ids = [...new Set(input.photoIds)].slice(0, 8);
  if (!ids.length) throw new Error("Pick overhead or drone photos to count.");
  const photos = await rowsOf(db.from("job_photos").select("id,image_url,storage_path").eq("company_id", input.companyId).eq("job_id", input.jobId).in("id", ids));
  if (photos.error) throw new Error(photos.error.message);
  const images: Array<{ mediaType: string; data: string }> = [];
  let readError = "Could not read those photos.";
  for (const row of photos.data) {
    try {
      images.push(await loadImage({
        imageUrl: text(row.image_url),
        storagePath: text(row.storage_path),
        companyId: input.companyId,
        origin: input.origin,
        cookie: input.cookie,
      }));
    } catch (error) {
      readError = readErrorMessage(error, readError);
    }
  }
  if (!images.length) throw new Error(readError);
  const ai = await completeJson({ prompt: accessoryPrompt(ids), images });
  if (!ai.ok) throw new Error(ai.error);
  const counts = parseAccessoryEstimate(ai.data, new Set(ids));
  const note = "Rough AI estimate from overhead photos. Verify every count before it is used in the scope.";
  const { data, error } = await db
    .from("roof_accessory_counts")
    .insert({
      company_id: input.companyId,
      job_id: input.jobId,
      status: "draft",
      source: "ai",
      counts,
      photo_ids: ids,
      note,
    })
    .select("*")
    .single();
  if (error || !data) throw new Error(error?.message || "Could not save the accessory count.");
  return { id: text(data.id), counts, note, model: ai.model };
}

export async function saveAccessoryEdit(
  supabase: SupabaseClient<Database>,
  input: { companyId: string; id: string; counts: unknown; status: "draft" | "accepted"; note?: string },
) {
  const db = scopeDb(supabase);
  const counts = parseAccessoryEstimate(input.counts);
  const { error } = await db
    .from("roof_accessory_counts")
    .update({
      counts,
      status: input.status,
      source: "user",
      note: input.note?.trim() || "Rough AI estimate from overhead photos. Verify every count before it is used in the scope.",
      updated_at: new Date().toISOString(),
    })
    .eq("id", input.id)
    .eq("company_id", input.companyId);
  if (error) throw new Error(isMissingScopeTable(error) ? missingScopeSchemaMessage() : error.message);
  return { counts, status: input.status };
}
