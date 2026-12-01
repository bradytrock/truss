import type { SupabaseClient } from "@supabase/supabase-js";
import {
  COMPANYCAM_API,
  asCompanyCamList,
  companyCamErrorMessage,
  companyCamListedPhotoId,
  companyCamNextPhotoCursor,
  companyCamPhotoIdsToDrop,
  companyCamPhotoPageState,
  companyCamPhotoQuery,
  companyCamProjectBody,
  companyCamTokenHint,
  companyCamImageFile,
  companyCamPhotoNeedsLocalCopy,
  companyCamStorageName,
  companyCamWebhookUrl,
  isCompanyCamImageUrl,
  isUuid,
  jobHasCompanyCamAddress,
  parseCompanyCamCompany,
  parseCompanyCamPhoto,
  parseCompanyCamProject,
  type CompanyCamPhoto,
  type CompanyCamProject,
} from "@/lib/companycam";
import { uploadObject } from "@/lib/storage/object-store";
import type { Database } from "@/lib/supabase/database.types";

type Client = SupabaseClient<Database>;
type ConnectionRow = Database["public"]["Tables"]["companycam_connections"]["Row"];
type JobLinkRow = Database["public"]["Tables"]["companycam_job_links"]["Row"];

export type CompanyCamJobRecord = {
  id: string;
  name: string;
  street: string;
  city: string;
  state: string;
  postal_code: string;
  lat: number | null;
  lng: number | null;
  deleted_at: string | null;
};

export function randomCompanyCamWebhookToken() {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function publicCompanyCamStatus(row: ConnectionRow | null, origin: string) {
  const linked = Boolean(row?.linked && row.access_token.trim());
  return {
    linked,
    companyName: row?.companycam_company_name ?? "",
    companycamCompanyId: row?.companycam_company_id ?? "",
    tokenHint: row?.token_hint ?? "",
    linkedAt: row?.linked_at ?? null,
    linkedBy: row?.linked_by ?? "",
    webhookRegistered: Boolean(row?.webhook_id.trim()),
    webhookUrl: row?.webhook_token ? companyCamWebhookUrl(origin, row.webhook_token) : "",
  };
}

export function publicCompanyCamLink(row: JobLinkRow | null) {
  if (!row) return null;
  return {
    id: row.id,
    jobId: row.job_id,
    projectId: row.companycam_project_id,
    name: row.project_name,
    url: row.project_url,
    address: row.address_line,
    lastSyncedAt: row.last_synced_at,
  };
}

export async function loadCompanyCamConnection(supabase: Client, companyId: string) {
  const { data, error } = await supabase
    .from("companycam_connections")
    .select("*")
    .eq("company_id", companyId)
    .maybeSingle();
  if (error) return { error, row: null as ConnectionRow | null };
  return { error: null, row: data };
}

export async function loadCompanyCamJob(supabase: Client, jobId: string) {
  if (!isUuid(jobId)) return { error: "That job was not found.", job: null as CompanyCamJobRecord | null };
  const { data, error } = await supabase
    .from("jobs")
    .select("id, name, street, city, state, postal_code, lat, lng, deleted_at")
    .eq("id", jobId)
    .maybeSingle();
  if (error) return { error: error.message, job: null };
  if (!data) return { error: "That job was not found.", job: null };
  return { error: null, job: data };
}

export async function loadCompanyCamLink(supabase: Client, companyId: string, jobId: string) {
  const { data, error } = await supabase
    .from("companycam_job_links")
    .select("*")
    .eq("company_id", companyId)
    .eq("job_id", jobId)
    .maybeSingle();
  if (error) return { error, row: null as JobLinkRow | null };
  return { error: null, row: data };
}

export async function companyCamRequest(token: string, path: string, init?: RequestInit) {
  const headers = new Headers(init?.headers);
  headers.set("Authorization", `Bearer ${token}`);
  headers.set("Accept", "application/json");
  if (init?.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  let response: Response;
  try {
    response = await fetch(`${COMPANYCAM_API}${path}`, {
      ...init,
      cache: "no-store",
      headers,
      signal: init?.signal ?? AbortSignal.timeout(20_000),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "CompanyCam did not respond.";
    return { ok: false as const, status: 0, json: null, error: message, headers: new Headers() };
  }
  const text = await response.text();
  let json: unknown = null;
  if (text) {
    try {
      json = JSON.parse(text) as unknown;
    } catch {
      json = null;
    }
  }
  if (!response.ok) {
    const fallback =
      response.status === 401 || response.status === 403
        ? "CompanyCam rejected that token. Create a new Application Key and paste it again."
        : `CompanyCam returned ${response.status}.`;
    return {
      ok: false as const,
      status: response.status,
      json,
      error: companyCamErrorMessage(json, fallback),
      headers: response.headers,
    };
  }
  return { ok: true as const, status: response.status, json, error: "", headers: response.headers };
}

export async function verifyCompanyCamToken(token: string) {
  const result = await companyCamRequest(token, "/company");
  if (!result.ok) return { ok: false as const, error: result.error, company: null };
  const company = parseCompanyCamCompany(result.json);
  if (!company) {
    return { ok: false as const, error: "CompanyCam did not return a company for that token.", company: null };
  }
  return { ok: true as const, error: "", company };
}

export async function searchCompanyCamProjects(token: string, query: string) {
  const params = new URLSearchParams({ per_page: "25", page: "1" });
  const q = query.trim().slice(0, 120);
  if (q) params.set("query", q);
  const result = await companyCamRequest(token, `/projects?${params.toString()}`);
  if (!result.ok) return { ok: false as const, error: result.error, projects: [] as CompanyCamProject[] };
  const projects = asCompanyCamList(result.json)
    .map(parseCompanyCamProject)
    .filter((item): item is CompanyCamProject => Boolean(item));
  return { ok: true as const, error: "", projects };
}

export async function fetchCompanyCamProject(token: string, projectId: string) {
  const result = await companyCamRequest(token, `/projects/${encodeURIComponent(projectId)}`);
  if (!result.ok) return { ok: false as const, error: result.error, project: null };
  const project = parseCompanyCamProject(result.json);
  if (!project) return { ok: false as const, error: "CompanyCam project was not found.", project: null };
  return { ok: true as const, error: "", project };
}

export async function createCompanyCamProject(token: string, job: CompanyCamJobRecord) {
  const address = {
    street: job.street,
    city: job.city,
    state: job.state,
    postalCode: job.postal_code,
  };
  if (!jobHasCompanyCamAddress(address)) {
    return {
      ok: false as const,
      error: "Add the street, city, state, and ZIP on the job before creating a CompanyCam project.",
      project: null,
    };
  }
  const result = await companyCamRequest(token, "/projects", {
    method: "POST",
    body: JSON.stringify(
      companyCamProjectBody({
        name: job.name,
        ...address,
        lat: job.lat,
        lng: job.lng,
      }),
    ),
  });
  if (!result.ok) return { ok: false as const, error: result.error, project: null };
  const project = parseCompanyCamProject(result.json);
  if (!project) return { ok: false as const, error: "CompanyCam did not return the new project.", project: null };
  return { ok: true as const, error: "", project };
}

const COMPANYCAM_PHOTO_PAGE_SIZE = 100;
/** Enough for a full project at CompanyCam's smaller page sizes. Hitting the cap is an incomplete list. */
const COMPANYCAM_PHOTO_MAX_PAGES = 100;

export async function listCompanyCamPhotos(
  token: string,
  projectId: string,
  options?: {
    onPage?: (photos: CompanyCamPhoto[]) => Promise<{ error: string | null }>;
  },
) {
  const photos: CompanyCamPhoto[] = [];
  const remoteIds: string[] = [];
  const seen = new Set<string>();
  let after: string | undefined;
  let offsetPage = 1;
  let step = 0;
  let complete = false;

  do {
    step += 1;
    if (step > COMPANYCAM_PHOTO_MAX_PAGES) {
      complete = false;
      break;
    }
    const result = await companyCamRequest(
      token,
      `/projects/${encodeURIComponent(projectId)}/photos?${companyCamPhotoQuery({
        after,
        page: offsetPage,
        perPage: COMPANYCAM_PHOTO_PAGE_SIZE,
      })}`,
    );
    if (!result.ok) {
      if (seen.size === 0) {
        return { ok: false as const, error: result.error, photos, remoteIds, complete: false };
      }
      return { ok: true as const, error: "", photos, remoteIds, complete: false };
    }
    const raw = asCompanyCamList(result.json);
    if (raw.length === 0) {
      complete = true;
      break;
    }
    const before = seen.size;
    const pagePhotos: CompanyCamPhoto[] = [];
    for (const item of raw) {
      const id = companyCamListedPhotoId(item);
      if (!id || seen.has(id)) continue;
      seen.add(id);
      remoteIds.push(id);
      const photo = parseCompanyCamPhoto(item);
      if (!photo) continue;
      const withProject = photo.projectId ? photo : { ...photo, projectId };
      photos.push(withProject);
      pagePhotos.push(withProject);
    }
    if (pagePhotos.length > 0 && options?.onPage) {
      const saved = await options.onPage(pagePhotos);
      if (saved.error) {
        return { ok: false as const, error: saved.error, photos, remoteIds, complete: false };
      }
    }
    const state = companyCamPhotoPageState({
      rawCount: raw.length,
      nextCursor: companyCamNextPhotoCursor(result.headers),
      hasNext: result.headers.get("x-has-next") ?? "",
      page: offsetPage,
      previousCursor: after ?? "",
    });
    if (state.mode === "stop" || (state.mode === "page" && seen.size === before)) {
      complete = state.mode === "stop" && state.complete;
      break;
    }
    if (state.mode === "cursor") {
      after = state.cursor;
      offsetPage = 1;
    } else {
      after = undefined;
      offsetPage = state.page;
    }
  } while (after || offsetPage > 1);

  return { ok: true as const, error: "", photos, remoteIds, complete };
}

export async function saveCompanyCamLink(
  supabase: Client,
  input: { companyId: string; jobId: string; project: CompanyCamProject },
) {
  const { data: existing, error: existingError } = await supabase
    .from("companycam_job_links")
    .select("id, job_id")
    .eq("company_id", input.companyId)
    .eq("companycam_project_id", input.project.id)
    .maybeSingle();
  if (existingError) return { error: existingError, row: null as JobLinkRow | null };
  if (existing && existing.job_id !== input.jobId) {
    return { error: { message: "That CompanyCam project is already linked to another job." }, row: null };
  }

  const now = new Date().toISOString();
  const payload = {
    company_id: input.companyId,
    job_id: input.jobId,
    companycam_project_id: input.project.id,
    project_name: input.project.name,
    project_url: input.project.url,
    address_line: input.project.address,
    updated_at: now,
  };
  const { data: current } = await supabase
    .from("companycam_job_links")
    .select("id")
    .eq("company_id", input.companyId)
    .eq("job_id", input.jobId)
    .maybeSingle();

  if (current?.id) {
    const { data, error } = await supabase
      .from("companycam_job_links")
      .update(payload)
      .eq("id", current.id)
      .select("*")
      .single();
    return { error, row: data };
  }

  const { data, error } = await supabase
    .from("companycam_job_links")
    .insert(payload)
    .select("*")
    .single();
  return { error, row: data };
}

const COMPANYCAM_ID_CHUNK = 100;
/** Photos copied into Azure on one sync. The next visit continues the rest. */
const COMPANYCAM_PULL_LIMIT = 40;
const COMPANYCAM_FETCH_MS = 20_000;

type PullBudget = { remaining: number };

type StoredCompanyCamPhoto = {
  id: string;
  storagePath: string;
  imageUrl: string;
  deleted: boolean;
};

async function readCompanyCamImage(urls: string[]) {
  for (const url of urls) {
    if (!isCompanyCamImageUrl(url)) continue;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), COMPANYCAM_FETCH_MS);
    try {
      const response = await fetch(url, { signal: controller.signal, redirect: "follow" });
      if (!response.ok) continue;
      const declared = Number(response.headers.get("content-length") || 0);
      if (Number.isFinite(declared) && declared > 25 * 1024 * 1024) continue;
      const buffer = Buffer.from(await response.arrayBuffer());
      const file = companyCamImageFile(buffer);
      if (!file) continue;
      return { body: buffer, contentType: file.contentType, extension: file.extension };
    } catch {
      continue;
    } finally {
      clearTimeout(timer);
    }
  }
  return null;
}

/** Download a CompanyCam rendition and keep the bytes in Azure. */
export async function storePulledCompanyCamPhoto(input: {
  companyId: string;
  jobId: string;
  photoId: string;
  urls: string[];
}) {
  const image = await readCompanyCamImage(input.urls);
  const name = image ? companyCamStorageName(input.photoId, image.extension) : "";
  if (!image || !name) return null;
  const uploaded = await uploadObject({
    companyId: input.companyId,
    kind: "job-photos",
    path: `${input.jobId}/${name}`,
    body: image.body,
    contentType: image.contentType,
  });
  return { storagePath: uploaded.storagePath, imageUrl: uploaded.url };
}

function idChunks(ids: string[]) {
  const chunks: string[][] = [];
  for (let index = 0; index < ids.length; index += COMPANYCAM_ID_CHUNK) {
    chunks.push(ids.slice(index, index + COMPANYCAM_ID_CHUNK));
  }
  return chunks;
}

export async function importCompanyCamPhotos(
  supabase: Client,
  input: { companyId: string; jobId: string; photos: CompanyCamPhoto[]; budget?: PullBudget },
) {
  const budget = input.budget ?? { remaining: COMPANYCAM_PULL_LIMIT };
  const ids = [...new Set(input.photos.map((photo) => photo.id))];
  const existing = new Map<string, StoredCompanyCamPhoto>();
  for (const chunk of idChunks(ids)) {
    const { data, error } = await supabase
      .from("job_photos")
      .select("id, companycam_photo_id, storage_path, image_url, deleted_at")
      .eq("company_id", input.companyId)
      .in("companycam_photo_id", chunk)
      .limit(chunk.length);
    if (error) return { error, imported: 0, hosted: 0, skipped: 0 };
    for (const row of data ?? []) {
      const photoId = row.companycam_photo_id ?? "";
      if (!photoId) continue;
      existing.set(photoId, {
        id: row.id,
        storagePath: row.storage_path ?? "",
        imageUrl: row.image_url ?? "",
        deleted: Boolean(row.deleted_at),
      });
    }
  }

  let imported = 0;
  let hosted = 0;
  const seen = new Set<string>();
  for (const photo of input.photos) {
    if (!photo.id || seen.has(photo.id)) continue;
    seen.add(photo.id);
    const prior = existing.get(photo.id);
    if (prior?.deleted) continue;
    const urls = photo.urls.length > 0 ? photo.urls : [photo.url];
    if (prior && !companyCamPhotoNeedsLocalCopy(prior)) continue;
    if (!urls.some((url) => isCompanyCamImageUrl(url))) continue;
    if (budget.remaining <= 0) continue;
    budget.remaining -= 1;
    let stored: { storagePath: string; imageUrl: string } | null = null;
    try {
      stored = await storePulledCompanyCamPhoto({
        companyId: input.companyId,
        jobId: input.jobId,
        photoId: photo.id,
        urls,
      });
    } catch {
      stored = null;
    }
    if (!stored) continue;
    if (prior) {
      const { error } = await supabase
        .from("job_photos")
        .update({ image_url: stored.imageUrl, storage_path: stored.storagePath })
        .eq("id", prior.id)
        .eq("company_id", input.companyId);
      if (error) return { error, imported, hosted, skipped: input.photos.length - imported - hosted };
      hosted += 1;
      continue;
    }
    const { error } = await supabase.from("job_photos").insert({
      company_id: input.companyId,
      job_id: input.jobId,
      caption: photo.caption || "CompanyCam",
      category: "progress" as const,
      taken_at: photo.takenOn,
      image_url: stored.imageUrl,
      storage_path: stored.storagePath,
      created_by: "CompanyCam",
      companycam_photo_id: photo.id,
    });
    if (error) {
      if (error.code === "23505") continue;
      return { error, imported, hosted, skipped: input.photos.length - imported - hosted };
    }
    imported += 1;
  }

  await supabase
    .from("companycam_job_links")
    .update({ last_synced_at: new Date().toISOString(), updated_at: new Date().toISOString() })
    .eq("company_id", input.companyId)
    .eq("job_id", input.jobId);

  return { error: null, imported, hosted, skipped: input.photos.length - imported - hosted };
}

const DROP_GRACE_MS = 15 * 60 * 1000;

export async function syncCompanyCamJob(
  supabase: Client,
  input: { token: string; companyId: string; jobId: string; projectId: string },
) {
  let importedCount = 0;
  let hostedCount = 0;
  const budget: PullBudget = { remaining: COMPANYCAM_PULL_LIMIT };
  const listed = await listCompanyCamPhotos(input.token, input.projectId, {
    onPage: async (pagePhotos) => {
      const imported = await importCompanyCamPhotos(supabase, {
        companyId: input.companyId,
        jobId: input.jobId,
        budget,
        photos: pagePhotos.map((photo) => ({
          ...photo,
          projectId: photo.projectId || input.projectId,
        })),
      });
      importedCount += imported.imported;
      hostedCount += imported.hosted;
      return { error: imported.error ? imported.error.message : null };
    },
  });
  if (!listed.ok) {
    return {
      ok: false as const,
      error: listed.error,
      imported: importedCount,
      hosted: hostedCount,
      removed: 0,
      pushed: 0,
      total: listed.photos.length,
    };
  }
  if (importedCount === 0 && hostedCount === 0) {
    const stamped = await importCompanyCamPhotos(supabase, {
      companyId: input.companyId,
      jobId: input.jobId,
      photos: [],
    });
    if (stamped.error) {
      return {
        ok: false as const,
        error: stamped.error.message,
        imported: 0,
        hosted: 0,
        removed: 0,
        pushed: 0,
        total: listed.photos.length,
      };
    }
  }

  let removed = 0;
  if (listed.complete) {
    const cutoff = new Date(Date.now() - DROP_GRACE_MS).toISOString();
    const local: { id: string; companycam_photo_id: string }[] = [];
    let localError = false;
    for (let from = 0; from < 10_000; from += 1000) {
      const { data, error } = await supabase
        .from("job_photos")
        .select("id, companycam_photo_id, created_at")
        .eq("company_id", input.companyId)
        .eq("job_id", input.jobId)
        .is("deleted_at", null)
        .neq("companycam_photo_id", "")
        .lt("created_at", cutoff)
        .range(from, from + 999);
      if (error || !data) {
        localError = true;
        break;
      }
      local.push(
        ...data.map((row) => ({
          id: row.id,
          companycam_photo_id: row.companycam_photo_id ?? "",
        })),
      );
      if (data.length < 1000) break;
    }
    if (!localError) {
      const dropPhotoIds = companyCamPhotoIdsToDrop(
        local.map((row) => row.companycam_photo_id ?? ""),
        listed.remoteIds,
        true,
      );
      const dropRows = local.filter((row) => dropPhotoIds.includes(row.companycam_photo_id ?? ""));
      if (dropRows.length > 0) {
        const now = new Date().toISOString();
        for (const ids of idChunks(dropRows.map((row) => row.id))) {
          const { error } = await supabase
            .from("job_photos")
            .update({ deleted_at: now, deleted_by: "CompanyCam" })
            .in("id", ids);
          if (error) break;
          removed += ids.length;
          await supabase.from("jobs").update({ primary_photo_id: null }).eq("id", input.jobId).in("primary_photo_id", ids);
        }
      }
    }
  }

  return {
    ok: true as const,
    error: "",
    imported: importedCount,
    hosted: hostedCount,
    removed,
    pushed: 0,
    total: listed.photos.length,
  };
}

function rpcRecord(value: unknown) {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : null;
}

/**
 * Copy one webhook photo into Azure, then record the stored file.
 * A rendition that is not a picture yet asks CompanyCam to retry.
 */
export async function storeCompanyCamWebhookPhoto(
  supabase: Client,
  input: { token: string; photo: CompanyCamPhoto },
) {
  const targetResult = await supabase.rpc("companycam_photo_target", {
    p_token: input.token,
    p_project_id: input.photo.projectId,
  });
  if (targetResult.error) return { error: targetResult.error, data: null };
  const target = rpcRecord(targetResult.data);
  if (!target || target.ok === false || target.skipped === true) return { error: null, data: targetResult.data };
  const companyId = typeof target.companyId === "string" ? target.companyId : "";
  const jobId = typeof target.jobId === "string" ? target.jobId : "";
  if (!companyId || !jobId) {
    return { error: { message: "CompanyCam did not return a job for that photo." }, data: null };
  }
  const urls = input.photo.urls.length > 0 ? input.photo.urls : [input.photo.url];
  let stored: { storagePath: string; imageUrl: string } | null = null;
  try {
    stored = await storePulledCompanyCamPhoto({
      companyId,
      jobId,
      photoId: input.photo.id,
      urls,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not store the CompanyCam photo.";
    return { error: { message }, data: null };
  }
  if (!stored) return { error: null, data: { ok: false, error: "image_not_ready" } };
  const saved = await supabase.rpc("companycam_store_photo", {
    p_token: input.token,
    p_project_id: input.photo.projectId,
    p_photo_id: input.photo.id,
    p_image_url: stored.imageUrl,
    p_storage_path: stored.storagePath,
    p_caption: input.photo.caption,
    p_taken_on: input.photo.takenOn || undefined,
  });
  return { error: saved.error, data: saved.data };
}

export async function removeJobPhotoFromCompanyCam(token: string, companyCamPhotoId: string) {
  const id = companyCamPhotoId.trim();
  if (!id) return { ok: true as const, skipped: true, error: "" };
  const result = await companyCamRequest(token, `/photos/${encodeURIComponent(id)}`, { method: "DELETE" });
  if (result.ok || result.status === 404) return { ok: true as const, skipped: result.status === 404, error: "" };
  return { ok: false as const, skipped: false, error: result.error };
}

export async function registerCompanyCamWebhook(input: {
  token: string;
  webhookToken: string;
  webhookUrl: string;
  previousWebhookId?: string;
}) {
  if (input.previousWebhookId?.trim()) {
    await companyCamRequest(input.token, `/webhooks/${encodeURIComponent(input.previousWebhookId.trim())}`, {
      method: "DELETE",
    });
  }
  const created = await companyCamRequest(input.token, "/webhooks", {
    method: "POST",
    body: JSON.stringify({
      url: input.webhookUrl,
      scopes: ["photo.created", "photo.updated", "photo.description_updated"],
      enabled: true,
      token: input.webhookToken,
    }),
  });
  if (created.ok && created.json && typeof created.json === "object" && "id" in created.json) {
    const id = String((created.json as { id?: unknown }).id ?? "").trim();
    if (id) return { id, error: "" };
  }
  const listed = await companyCamRequest(input.token, "/webhooks?per_page=100");
  if (listed.ok) {
    const match = asCompanyCamList(listed.json).find((item) => {
      if (!item || typeof item !== "object") return false;
      const url = "url" in item && typeof item.url === "string" ? item.url : "";
      return url === input.webhookUrl;
    }) as { id?: unknown } | undefined;
    const id = String(match?.id ?? "").trim();
    if (id) return { id, error: "" };
  }
  return {
    id: "",
    error: created.ok ? "CompanyCam did not return a webhook id." : created.error,
  };
}

export async function deleteCompanyCamWebhook(token: string, webhookId: string) {
  if (!token.trim() || !webhookId.trim()) return;
  await companyCamRequest(token, `/webhooks/${encodeURIComponent(webhookId.trim())}`, { method: "DELETE" });
}

export function connectionTokenHint(token: string) {
  return companyCamTokenHint(token);
}
