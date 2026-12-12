import { NextResponse } from "next/server";
import { loadProfileCompany } from "@/lib/eagleview-server";
import {
  CRM_FILE_COPY_LIMIT,
  DROPBOX_UPLOAD_LIMIT,
  dropboxApiArg,
  dropboxAppKey,
  dropboxAppSecret,
  dropboxFileId,
  dropboxFileName,
  dropboxFolderId,
  dropboxRedirectUri,
  dropboxUploadPath,
  isDirectChildPath,
  isDropboxOAuthConfigured,
} from "@/lib/dropbox";
import { uploadToB2 } from "@/lib/storage/b2";
import { getStoredObject } from "@/lib/storage/object-store";
import type { Database } from "@/lib/supabase/database.types";
import { createClient } from "@/lib/supabase/server";
import type { SupabaseClient } from "@supabase/supabase-js";

type Client = SupabaseClient<Database>;

export type DropboxEntry = {
  id: string;
  name: string;
  tag: "file" | "folder";
  size: number;
  clientModified: string;
};

export type DropboxPage = {
  entries: DropboxEntry[];
  cursor: string;
  hasMore: boolean;
};

type TokenResponse = {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  error?: string;
  error_description?: string;
};

type AccountResponse = {
  account_id?: string;
  email?: string;
  name?: { display_name?: string };
};

type MetaResponse = {
  ".tag"?: string;
  id?: string;
  name?: string;
  path_lower?: string;
  path_display?: string;
  size?: number;
  client_modified?: string;
};

export class DropboxRequestError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export async function dropboxSession() {
  const supabase = await createClient();
  const { profile, error } = await loadProfileCompany(supabase);
  if (!profile) {
    throw new DropboxRequestError(401, error || "Sign in to continue.");
  }
  if (!profile.staff_id) {
    throw new DropboxRequestError(400, "Your profile is not linked to a seat, so Dropbox cannot record who you are.");
  }
  return { supabase, profile, staffId: profile.staff_id };
}

export async function exchangeDropboxCode(code: string, origin: string) {
  return tokenRequest({
    code,
    grant_type: "authorization_code",
    redirect_uri: dropboxRedirectUri(origin),
  });
}

async function refreshDropboxToken(refreshToken: string) {
  return tokenRequest({
    grant_type: "refresh_token",
    refresh_token: refreshToken,
  });
}

async function tokenRequest(fields: Record<string, string>) {
  if (!isDropboxOAuthConfigured()) {
    throw new DropboxRequestError(400, "Dropbox is not configured. Add DROPBOX_APP_KEY and DROPBOX_APP_SECRET.");
  }
  const response = await fetch("https://api.dropboxapi.com/oauth2/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: dropboxAppKey(),
      client_secret: dropboxAppSecret(),
      ...fields,
    }),
  });
  const json = (await response.json().catch(() => ({}))) as TokenResponse;
  if (!response.ok || !json.access_token) {
    throw new DropboxRequestError(
      response.status || 400,
      json.error_description || json.error || "Dropbox did not return tokens.",
    );
  }
  return json;
}

export async function dropboxCurrentAccount(accessToken: string) {
  const json = await dropboxRpc<AccountResponse>(accessToken, "users/get_current_account", null);
  return {
    accountId: json.account_id ?? "",
    email: json.email ?? "",
    displayName: json.name?.display_name ?? "",
  };
}

export async function revokeDropboxToken(accessToken: string) {
  if (!accessToken) return;
  await fetch("https://api.dropboxapi.com/2/auth/token/revoke", {
    method: "POST",
    headers: { Authorization: `Bearer ${accessToken}` },
  }).catch(() => undefined);
}

type Credentials = {
  accessToken: string;
  email: string;
  accountId: string;
  displayName: string;
};

export async function dropboxCredentials(supabase: Client): Promise<Credentials> {
  const { data, error } = await supabase.rpc("dropbox_credentials");
  if (error) throw new DropboxRequestError(400, error.message);
  const row = Array.isArray(data) ? data[0] : null;
  if (!row?.access_token && !row?.refresh_token) {
    throw new DropboxRequestError(401, "Connect your own Dropbox account first.");
  }

  const expiresAt = row.token_expires_at ? Date.parse(row.token_expires_at) : 0;
  const fresh = Boolean(row.access_token) && expiresAt > Date.now() + 60_000;
  if (fresh) {
    return {
      accessToken: row.access_token ?? "",
      email: row.dropbox_email,
      accountId: row.dropbox_account_id,
      displayName: row.display_name,
    };
  }
  if (!row.refresh_token) {
    throw new DropboxRequestError(401, "Your Dropbox connection expired. Connect again.");
  }

  const tokens = await refreshDropboxToken(row.refresh_token);
  let account = {
    accountId: row.dropbox_account_id,
    email: row.dropbox_email,
    displayName: row.display_name,
  };
  try {
    account = await dropboxCurrentAccount(tokens.access_token ?? "");
  } catch {
    // Keep the stored Dropbox identity when the account call fails after a refresh.
  }
  const expires = new Date(Date.now() + (tokens.expires_in ?? 14400) * 1000).toISOString();
  const { error: saveError } = await supabase.rpc("save_dropbox_tokens", {
    p_dropbox_account_id: account.accountId || row.dropbox_account_id,
    p_dropbox_email: account.email || row.dropbox_email,
    p_display_name: account.displayName || row.display_name,
    p_refresh_token: tokens.refresh_token ?? "",
    p_access_token: tokens.access_token ?? "",
    p_token_expires_at: expires,
  });
  if (saveError) throw new DropboxRequestError(400, saveError.message);
  return {
    accessToken: tokens.access_token ?? "",
    email: account.email || row.dropbox_email,
    accountId: account.accountId || row.dropbox_account_id,
    displayName: account.displayName || row.display_name,
  };
}

export async function listDropboxFolder(accessToken: string, folderId: string | null, cursor?: string): Promise<DropboxPage> {
  if (cursor) {
    if (cursor.length > 10_000 || /[\r\n]/.test(cursor)) {
      throw new DropboxRequestError(400, "That Dropbox page cursor is not valid.");
    }
    const json = await dropboxRpc<{ entries?: MetaResponse[]; cursor?: string; has_more?: boolean }>(
      accessToken,
      "files/list_folder/continue",
      { cursor },
    );
    return pageFrom(json);
  }
  const path = folderId ? dropboxFolderId(folderId) : "";
  if (folderId && !path) throw new DropboxRequestError(400, "Choose a Dropbox folder.");
  const json = await dropboxRpc<{ entries?: MetaResponse[]; cursor?: string; has_more?: boolean }>(
    accessToken,
    "files/list_folder",
    {
      path: path ?? "",
      recursive: false,
      include_mounted_folders: true,
      include_non_downloadable_files: false,
      limit: 100,
    },
  );
  return pageFrom(json);
}

function pageFrom(json: { entries?: MetaResponse[]; cursor?: string; has_more?: boolean }): DropboxPage {
  const entries = (json.entries ?? [])
    .map((entry) => {
      const tag = entry[".tag"] === "folder" ? "folder" : entry[".tag"] === "file" ? "file" : null;
      if (!tag || !entry.id || !entry.name) return null;
      return {
        id: entry.id,
        name: entry.name,
        tag,
        size: Number(entry.size) || 0,
        clientModified: entry.client_modified ?? "",
      } satisfies DropboxEntry;
    })
    .filter((entry): entry is DropboxEntry => Boolean(entry))
    .sort((a, b) => {
      if (a.tag !== b.tag) return a.tag === "folder" ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
  return { entries, cursor: json.cursor ?? "", hasMore: Boolean(json.has_more) };
}

export async function dropboxMetadata(accessToken: string, id: string) {
  const json = await dropboxRpc<MetaResponse>(accessToken, "files/get_metadata", { path: id });
  const tag = json[".tag"] === "folder" ? "folder" : json[".tag"] === "file" ? "file" : "";
  if (!tag || !json.id) throw new DropboxRequestError(404, "Dropbox could not find that item.");
  return {
    id: json.id,
    name: json.name ?? "",
    tag,
    pathLower: json.path_lower ?? "",
    pathDisplay: json.path_display ?? "",
    size: Number(json.size) || 0,
  };
}

export async function assertDropboxFileInFolder(accessToken: string, folderId: string, fileId: string) {
  const folder = dropboxFolderId(folderId);
  const file = dropboxFileId(fileId);
  if (!folder || !file) throw new DropboxRequestError(400, "Choose a file in this job's Dropbox folder.");
  const [folderMeta, fileMeta] = await Promise.all([
    dropboxMetadata(accessToken, folder),
    dropboxMetadata(accessToken, file),
  ]);
  if (folderMeta.tag !== "folder") throw new DropboxRequestError(400, "This job is not linked to a Dropbox folder.");
  if (fileMeta.tag !== "file") throw new DropboxRequestError(400, "Choose a file, not a folder.");
  if (folderMeta.pathLower && fileMeta.pathLower) {
    if (!isDirectChildPath(folderMeta.pathLower, fileMeta.pathLower)) {
      throw new DropboxRequestError(400, "That file is not directly in this job's Dropbox folder.");
    }
    return fileMeta;
  }
  let cursor = "";
  for (let page = 0; page < 10; page += 1) {
    const listed = await listDropboxFolder(accessToken, folder, cursor || undefined);
    const hit = listed.entries.find((entry) => entry.id === file && entry.tag === "file");
    if (hit) return { ...fileMeta, name: hit.name || fileMeta.name, size: hit.size || fileMeta.size };
    if (!listed.hasMore || !listed.cursor) break;
    cursor = listed.cursor;
  }
  throw new DropboxRequestError(400, "That file is not directly in this job's Dropbox folder.");
}

export async function uploadDropboxBytes(accessToken: string, folderId: string, fileName: string, bytes: Uint8Array) {
  if (bytes.byteLength <= 0) throw new DropboxRequestError(400, "Choose a file to upload.");
  if (bytes.byteLength > DROPBOX_UPLOAD_LIMIT) {
    throw new DropboxRequestError(400, "Dropbox uploads from the CRM are limited to 150 MB.");
  }
  const path = dropboxUploadPath(folderId, fileName);
  const response = await fetch("https://content.dropboxapi.com/2/files/upload", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/octet-stream",
      "Dropbox-API-Arg": dropboxApiArg({
        path,
        mode: "add",
        autorename: true,
        mute: false,
      }),
    },
    body: bytes as unknown as BodyInit,
  });
  const json = (await response.json().catch(() => ({}))) as MetaResponse & { error_summary?: string };
  if (!response.ok || !json.id) {
    throw new DropboxRequestError(response.status || 400, friendlyDropboxError(json, "Dropbox could not store that file."));
  }
  return { id: json.id, name: json.name || dropboxFileName(fileName), pathDisplay: json.path_display ?? "" };
}

export async function downloadDropboxFile(accessToken: string, fileId: string) {
  const id = dropboxFileId(fileId);
  if (!id) throw new DropboxRequestError(400, "Choose a Dropbox file.");
  const response = await fetch("https://content.dropboxapi.com/2/files/download", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Dropbox-API-Arg": dropboxApiArg({ path: id }),
    },
  });
  if (!response.ok) {
    const json = (await response.json().catch(() => ({}))) as { error_summary?: string };
    throw new DropboxRequestError(response.status || 400, friendlyDropboxError(json, "Dropbox could not download that file."));
  }
  const bytes = new Uint8Array(await response.arrayBuffer());
  let name = "";
  const result = response.headers.get("dropbox-api-result");
  if (result) {
    try {
      const meta = JSON.parse(result) as MetaResponse;
      name = meta.name ?? "";
    } catch {
      name = "";
    }
  }
  return { bytes, name };
}

export async function jobDropboxFolder(supabase: Client, jobId: string) {
  const { data, error } = await supabase
    .from("job_dropbox_folders")
    .select("id, job_id, folder_id, folder_path, folder_name, linked_by, linked_by_email, linked_at")
    .eq("job_id", jobId)
    .maybeSingle();
  if (error) throw new DropboxRequestError(400, error.message);
  return data;
}

export async function copyDropboxFileToJob(input: {
  supabase: Client;
  companyId: string;
  uploadedBy: string;
  createdBy: string;
  jobId: string;
  fileName: string;
  bytes: Uint8Array;
  contentType: string;
}) {
  if (input.bytes.byteLength > CRM_FILE_COPY_LIMIT) {
    throw new DropboxRequestError(
      400,
      "That Dropbox file is over 25 MB, so it stays in Dropbox. The Files tab accepts files up to 25 MB.",
    );
  }
  const fileId = crypto.randomUUID();
  const rawExt = input.fileName.split(".").pop()?.toLowerCase() ?? "";
  const ext = rawExt && rawExt.length <= 8 && /^[a-z0-9]+$/.test(rawExt) ? rawExt : "bin";
  const relativePath = `${input.jobId}/${fileId}.${ext}`;
  const uploaded = await uploadToB2({
    companyId: input.companyId,
    kind: "job-files",
    path: relativePath,
    body: input.bytes,
    contentType: input.contentType || "application/octet-stream",
  });
  const name = dropboxFileName(input.fileName);
  const payload = {
    id: fileId,
    company_id: input.companyId,
    job_id: input.jobId,
    name,
    content_type: input.contentType || "application/octet-stream",
    category: "other",
    size_bytes: input.bytes.byteLength,
    storage_path: uploaded.storagePath,
    url: uploaded.url,
    uploaded_by: input.uploadedBy,
  };
  let { data, error } = await input.supabase.from("job_files").insert(payload).select("id, name, created_at").single();
  if (error) {
    const message = (error.message ?? "").toLowerCase();
    if (
      message.includes("content_type") ||
      message.includes("uploaded_by") ||
      message.includes("category") ||
      message.includes("schema cache") ||
      message.includes("could not find the")
    ) {
      ({ data, error } = await input.supabase
        .from("job_files")
        .insert({
          id: fileId,
          company_id: input.companyId,
          job_id: input.jobId,
          name,
          mime_type: input.contentType || "application/octet-stream",
          size_bytes: input.bytes.byteLength,
          storage_path: uploaded.storagePath,
          url: uploaded.url,
          created_by: input.createdBy,
        })
        .select("id, name, created_at")
        .single());
    }
  }
  if (error || !data) {
    throw new DropboxRequestError(400, error?.message || "Could not save that file on the job.");
  }
  return { id: data.id, name: data.name, createdAt: data.created_at };
}

export async function readJobFileBytes(supabase: Client, jobId: string, jobFileId: string) {
  const { data, error } = await supabase
    .from("job_files")
    .select("id, job_id, name, mime_type, content_type, size_bytes, storage_path")
    .eq("id", jobFileId)
    .maybeSingle();
  if (error) throw new DropboxRequestError(400, error.message);
  if (!data || data.job_id !== jobId) {
    throw new DropboxRequestError(404, "That file is not on this job's Files tab.");
  }
  if (!data.storage_path) throw new DropboxRequestError(400, "That job file has no stored copy to send.");
  if ((Number(data.size_bytes) || 0) > DROPBOX_UPLOAD_LIMIT) {
    throw new DropboxRequestError(400, "That file is over 150 MB.");
  }
  const object = await getStoredObject(data.storage_path);
  if (!object.body) throw new DropboxRequestError(404, "That job file could not be read.");
  const bytes = await object.body.transformToByteArray();
  const mime =
    ("content_type" in data && data.content_type) ||
    ("mime_type" in data && data.mime_type) ||
    object.contentType ||
    "application/octet-stream";
  return { name: data.name, bytes, contentType: String(mime) };
}

async function dropboxRpc<T>(accessToken: string, method: string, body: unknown): Promise<T> {
  const response = await fetch(`https://api.dropboxapi.com/2/${method}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: body === null ? "null" : JSON.stringify(body),
  });
  const json = (await response.json().catch(() => ({}))) as T & { error_summary?: string };
  if (!response.ok) {
    throw new DropboxRequestError(response.status || 400, friendlyDropboxError(json, "Dropbox refused that request."));
  }
  return json;
}

export function dropboxErrorResponse(error: unknown) {
  if (error instanceof DropboxRequestError) {
    return NextResponse.json({ error: error.message }, { status: error.status });
  }
  const message = error instanceof Error ? error.message : "Dropbox request failed.";
  return NextResponse.json({ error: message }, { status: 500 });
}

function friendlyDropboxError(json: { error_summary?: string }, fallback: string) {
  const summary = (json.error_summary ?? "").replace(/\/.*$/, "").replace(/[._]/g, " ").trim();
  if (/not_found|not found/i.test(summary)) return "Dropbox could not find that folder for your account.";
  if (/insufficient_permissions|no_permission|access_denied/i.test(json.error_summary ?? "")) {
    return "Your Dropbox account cannot open that folder.";
  }
  return summary || fallback;
}
