import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import {
  COMPANYCAM_API,
  asCompanyCamList,
  companyCamErrorMessage,
  companyCamAddressesMatch,
  companyCamCandidateProjectId,
  companyCamJobForProject,
  companyCamListedPhotoId,
  companyCamNextPhotoCursor,
  companyCamPhotoIdsToDrop,
  companyCamPhotoPageState,
  companyCamPhotoQuery,
  companyCamPostalCode,
  companyCamProjectBody,
  companyCamProjectForJob,
  companyCamTokenHint,
  companyCamImageFile,
  companyCamPhotoNeedsLocalCopy,
  companyCamStorageName,
  uniqueCompanyCamAddressMatch,
  companyCamWebhookUrl,
  isCompanyCamImageUrl,
  isPausedCompanyCamProjectId,
  isUuid,
  pausedCompanyCamAddress,
  pausedCompanyCamProjectId,
  jobHasCompanyCamAddress,
  parseCompanyCamCompany,
  parseCompanyCamPhoto,
  parseCompanyCamProject,
  type CompanyCamAddress,
  type CompanyCamAddressJob,
  type CompanyCamPhoto,
  type CompanyCamProject,
} from "@/lib/companycam";
import { railwayClientOptions, railwayDatabaseEnabled } from "@/lib/railway-rest";
import { uploadObject } from "@/lib/storage/object-store";
import type { Database } from "@/lib/supabase/database.types";
import { getSupabaseUrl } from "@/lib/supabase/env";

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
  if (!row || isPausedCompanyCamProjectId(row.companycam_project_id)) return null;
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

const PROJECT_PAGE_SIZE = 100;
const PROJECT_MAX_PAGES = 3;
const ADDRESS_CANDIDATE_LIMIT = 201;

async function listCompanyCamProjectsByQuery(token: string, query: string) {
  const projects: CompanyCamProject[] = [];
  const seen = new Set<string>();
  const q = query.trim().slice(0, 120);
  if (!q) return { ok: true as const, error: "", projects, complete: true };
  for (let page = 1; page <= PROJECT_MAX_PAGES; page += 1) {
    const params = new URLSearchParams({
      per_page: String(PROJECT_PAGE_SIZE),
      page: String(page),
      query: q,
    });
    const result = await companyCamRequest(token, `/projects?${params.toString()}`);
    if (!result.ok) {
      return { ok: false as const, error: result.error, projects, complete: false };
    }
    const raw = asCompanyCamList(result.json);
    for (const item of raw) {
      const project = parseCompanyCamProject(item);
      if (!project || seen.has(project.id)) continue;
      seen.add(project.id);
      projects.push(project);
    }
    if (raw.length < PROJECT_PAGE_SIZE) return { ok: true as const, error: "", projects, complete: true };
  }
  return { ok: true as const, error: "", projects, complete: false };
}

/** The one CompanyCam project at this address. An incomplete search never links. */
export async function findCompanyCamProjectForAddress(token: string, address: CompanyCamAddress) {
  const queries = [
    [address.street, address.city, address.postalCode].map((part) => part.trim()).filter(Boolean).join(" "),
    [address.street, address.postalCode].map((part) => part.trim()).filter(Boolean).join(" "),
  ];
  const tried = new Set<string>();
  for (const query of queries) {
    const key = query.toLowerCase();
    if (!query || tried.has(key)) continue;
    tried.add(key);
    const listed = await listCompanyCamProjectsByQuery(token, query);
    if (!listed.ok) return { ok: false as const, error: listed.error, project: null };
    if (!listed.complete) return { ok: true as const, error: "", project: null };
    const project = companyCamProjectForJob(listed.projects, address, true);
    if (project) return { ok: true as const, error: "", project };
  }
  return { ok: true as const, error: "", project: null };
}

export async function listCompanyCamAddressJobs(supabase: Client, companyId: string, postalCode: string) {
  const postal = companyCamPostalCode(postalCode);
  if (!postal) return { complete: true, jobs: [] as CompanyCamAddressJob[], error: "" };
  const { data, error } = await supabase
    .from("jobs")
    .select("id, street, city, state, postal_code")
    .eq("company_id", companyId)
    .is("deleted_at", null)
    .ilike("postal_code", `${postal}%`)
    .limit(ADDRESS_CANDIDATE_LIMIT);
  if (error) return { complete: false, jobs: [] as CompanyCamAddressJob[], error: error.message };
  const rows = data ?? [];
  const complete = rows.length < ADDRESS_CANDIDATE_LIMIT;
  const ids = rows.map((row) => row.id);
  const links = new Map<string, { projectId: string; addressLine: string }>();
  if (ids.length > 0) {
    const linked = await supabase
      .from("companycam_job_links")
      .select("job_id, companycam_project_id, address_line")
      .eq("company_id", companyId)
      .in("job_id", ids);
    if (linked.error) return { complete: false, jobs: [] as CompanyCamAddressJob[], error: linked.error.message };
    for (const row of linked.data ?? []) {
      if (row.companycam_project_id) {
        links.set(row.job_id, { projectId: row.companycam_project_id, addressLine: row.address_line });
      }
    }
  }
  return {
    complete,
    error: "",
    jobs: rows.map((row) => {
      const address = {
        street: row.street,
        city: row.city,
        state: row.state,
        postalCode: row.postal_code,
      };
      const link = links.get(row.id);
      return {
        id: row.id,
        ...address,
        projectId: companyCamCandidateProjectId(
          { ...address, projectId: link?.projectId ?? "" },
          link?.addressLine ?? "",
        ),
      };
    }),
  };
}

/** Link the job when exactly one CompanyCam project and one open job share its address. */
export async function autoLinkCompanyCamJob(
  supabase: Client,
  input: { token: string; companyId: string; job: CompanyCamJobRecord },
) {
  if (input.job.deleted_at) return { row: null as JobLinkRow | null };
  const existing = await loadCompanyCamLink(supabase, input.companyId, input.job.id);
  if (existing.error) return { row: null };
  const address: CompanyCamAddress = {
    street: input.job.street,
    city: input.job.city,
    state: input.job.state,
    postalCode: input.job.postal_code,
  };
  const paused = Boolean(existing.row && isPausedCompanyCamProjectId(existing.row.companycam_project_id));
  const pausedAddress = paused && existing.row ? pausedCompanyCamAddress(existing.row.address_line) : null;
  const addressChanged =
    paused && pausedAddress !== null && !companyCamAddressesMatch(pausedAddress, address);
  if (existing.row && !addressChanged) {
    return { row: paused ? null : existing.row };
  }
  if (!jobHasCompanyCamAddress(address)) return { row: null };

  const peers = await listCompanyCamAddressJobs(supabase, input.companyId, address.postalCode);
  if (peers.error || !peers.complete) return { row: null };
  const jobs = peers.jobs.some((job) => job.id === input.job.id)
    ? peers.jobs
    : [...peers.jobs, { id: input.job.id, ...address, projectId: "" }];
  const match = uniqueCompanyCamAddressMatch(jobs, (job) => job, address);
  if (!match || match.id !== input.job.id || match.projectId) return { row: null };

  const found = await findCompanyCamProjectForAddress(input.token, address);
  if (!found.ok || !found.project) return { row: null };
  if (jobs.some((job) => job.projectId === found.project.id)) return { row: null };

  const saved = await saveCompanyCamLink(supabase, {
    companyId: input.companyId,
    jobId: input.job.id,
    project: found.project,
  });
  if (saved.row?.companycam_project_id === found.project.id) return { row: saved.row };
  if (saved.error && "code" in saved.error && saved.error.code === "23505") {
    const again = await loadCompanyCamLink(supabase, input.companyId, input.job.id);
    if (again.row?.companycam_project_id === found.project.id) return { row: again.row };
  }
  return { row: null };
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

/** Remember that someone unlinked this job so the same address does not attach again. */
export async function pauseCompanyCamLink(
  supabase: Client,
  input: { companyId: string; jobId: string; address: CompanyCamAddress },
) {
  const now = new Date().toISOString();
  const payload = {
    company_id: input.companyId,
    job_id: input.jobId,
    companycam_project_id: pausedCompanyCamProjectId(input.jobId),
    project_name: "",
    project_url: "",
    address_line: JSON.stringify({
      street: input.address.street.trim(),
      city: input.address.city.trim(),
      state: input.address.state.trim(),
      postalCode: input.address.postalCode.trim(),
    }),
    updated_at: now,
  };
  const { data: current } = await supabase
    .from("companycam_job_links")
    .select("id")
    .eq("company_id", input.companyId)
    .eq("job_id", input.jobId)
    .maybeSingle();
  if (current?.id) {
    const { error } = await supabase.from("companycam_job_links").update(payload).eq("id", current.id);
    return { error };
  }
  const { error } = await supabase.from("companycam_job_links").insert(payload);
  return { error };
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

function companyCamServiceClient() {
  if (railwayDatabaseEnabled()) return null;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ?? "";
  if (!serviceKey) return null;
  return createClient<Database>(getSupabaseUrl(), serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    ...railwayClientOptions(),
  });
}

function jsonRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function textField(value: unknown) {
  return typeof value === "string" ? value : "";
}

function parseAddressJobs(value: unknown) {
  if (!Array.isArray(value)) return [] as CompanyCamAddressJob[];
  const jobs: CompanyCamAddressJob[] = [];
  for (const item of value) {
    const row = jsonRecord(item);
    const id = textField(row?.id);
    if (!row || !isUuid(id)) continue;
    const address = {
      street: textField(row.street),
      city: textField(row.city),
      state: textField(row.state),
      postalCode: textField(row.postalCode),
    };
    jobs.push({
      id,
      ...address,
      projectId: companyCamCandidateProjectId(
        { ...address, projectId: textField(row.projectId) },
        textField(row.addressLine),
      ),
    });
  }
  return jobs;
}

/**
 * When a photo arrives for a CompanyCam project that is not linked yet,
 * attach it to the one open job at that project's address.
 * The webhook token is the credential. The CompanyCam access token stays on the server.
 */
export async function attachCompanyCamWebhookProject(
  supabase: Client,
  input: { webhookToken: string; projectId: string },
) {
  const projectId = input.projectId.trim();
  const webhookToken = input.webhookToken.trim();
  if (!projectId || !webhookToken) return { linked: false };

  const admin = companyCamServiceClient();
  if (admin) {
    const linked = await attachCompanyCamProjectWithClient(admin, { webhookToken, projectId });
    if (linked !== "unavailable") return { linked: linked === "linked" };
  }

  const access = await supabase.rpc("companycam_webhook_access", { p_token: webhookToken });
  if (access.error) return { linked: false };
  const accessRow = jsonRecord(access.data);
  const token = textField(accessRow?.accessToken).trim();
  if (accessRow?.ok !== true || !token) return { linked: false };

  const projectResult = await fetchCompanyCamProject(token, projectId);
  if (!projectResult.ok || !projectResult.project) return { linked: false };
  const project = projectResult.project;

  const candidates = await supabase.rpc("companycam_address_candidates", {
    p_token: webhookToken,
    p_postal: project.postalCode,
  });
  if (candidates.error) return { linked: false };
  const candidateRow = jsonRecord(candidates.data);
  if (candidateRow?.ok !== true) return { linked: false };
  const jobs = parseAddressJobs(candidateRow.jobs);
  const match = companyCamJobForProject(jobs, project, candidateRow.complete !== false);
  if (!match) return { linked: false };

  const saved = await supabase.rpc("companycam_save_auto_link", {
    p_token: webhookToken,
    p_job_id: match.id,
    p_project_id: project.id,
    p_project_name: project.name,
    p_project_url: project.url,
    p_address_line: project.address,
  });
  if (saved.error) return { linked: false };
  const savedRow = jsonRecord(saved.data);
  return { linked: savedRow?.ok === true && savedRow.linked === true };
}

async function attachCompanyCamProjectWithClient(
  supabase: Client,
  input: { webhookToken: string; projectId: string },
): Promise<"linked" | "unmatched" | "unavailable"> {
  const { data, error } = await supabase
    .from("companycam_connections")
    .select("*")
    .eq("webhook_token", input.webhookToken)
    .eq("linked", true)
    .maybeSingle();
  if (error || !data?.access_token.trim()) return "unavailable";
  const projectResult = await fetchCompanyCamProject(data.access_token.trim(), input.projectId);
  if (!projectResult.ok || !projectResult.project) return "unmatched";
  const project = projectResult.project;
  const peers = await listCompanyCamAddressJobs(supabase, data.company_id, project.postalCode);
  if (peers.error) return "unavailable";
  const match = companyCamJobForProject(peers.jobs, project, peers.complete);
  if (!match) return "unmatched";
  const saved = await saveCompanyCamLink(supabase, {
    companyId: data.company_id,
    jobId: match.id,
    project,
  });
  if (saved.row?.companycam_project_id === project.id) return "linked";
  if (saved.error && "code" in saved.error && saved.error.code === "23505") {
    const again = await loadCompanyCamLink(supabase, data.company_id, match.id);
    if (again.row?.companycam_project_id === project.id) return "linked";
  }
  return "unmatched";
}
