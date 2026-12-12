/** Per-person Dropbox OAuth. Tokens never leave the server. */

export const DROPBOX_SCOPES = [
  "account_info.read",
  "files.metadata.read",
  "files.content.read",
  "files.content.write",
].join(" ");

export const DROPBOX_OAUTH_STATE = "truss_dropbox_oauth";

/** Simple /files/upload limit. Larger files need an upload session, which this transition path does not use. */
export const DROPBOX_UPLOAD_LIMIT = 150 * 1024 * 1024;

/** Same cap as the CRM Files tab. A Dropbox file over this stays in Dropbox. */
export const CRM_FILE_COPY_LIMIT = 25 * 1024 * 1024;

const FOLDER_ID = /^id:[A-Za-z0-9._-]{1,200}$/;
const FILE_ID = /^id:[A-Za-z0-9._-]{1,200}$/;
const JOB_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function dropboxAppKey() {
  return process.env.DROPBOX_APP_KEY?.trim() || "";
}

export function dropboxAppSecret() {
  return process.env.DROPBOX_APP_SECRET?.trim() || "";
}

export function isDropboxOAuthConfigured() {
  return Boolean(dropboxAppKey() && dropboxAppSecret());
}

export function dropboxRedirectUri(origin: string) {
  return process.env.DROPBOX_REDIRECT_URI?.trim() || `${origin}/api/dropbox/callback`;
}

export function dropboxAuthUrl(params: { origin: string; state: string }) {
  const url = new URL("https://www.dropbox.com/oauth2/authorize");
  url.searchParams.set("client_id", dropboxAppKey());
  url.searchParams.set("redirect_uri", dropboxRedirectUri(params.origin));
  url.searchParams.set("response_type", "code");
  url.searchParams.set("token_access_type", "offline");
  url.searchParams.set("scope", DROPBOX_SCOPES);
  url.searchParams.set("state", params.state);
  return url.toString();
}

/**
 * Where a Dropbox OAuth round-trip may land.
 * Only the personal settings page, or the Dropbox tab of one job.
 */
export function dropboxReturnPath(value: string | null | undefined) {
  if (!value) return null;
  if (value.startsWith("//") || value.includes("\\") || value.includes("@")) return null;
  let url: URL;
  try {
    url = new URL(value, "http://local.test");
  } catch {
    return null;
  }
  if (url.origin !== "http://local.test") return null;
  if (url.pathname === "/settings/dropbox" && url.search === "") return "/settings/dropbox";
  if (url.pathname !== "/jobs") return null;
  const job = url.searchParams.get("job") ?? "";
  const tab = url.searchParams.get("tab") ?? "";
  if (!JOB_ID.test(job) || tab !== "dropbox") return null;
  if ([...url.searchParams.keys()].some((key) => key !== "job" && key !== "tab")) return null;
  return `/jobs?job=${job}&tab=dropbox`;
}

export function dropboxFinishUrl(origin: string, next: string | null | undefined) {
  return new URL(dropboxReturnPath(next) ?? "/settings/dropbox", origin);
}

export function dropboxConnectHref(next: string) {
  const path = dropboxReturnPath(next) ?? "/settings/dropbox";
  return `/api/dropbox/connect?next=${encodeURIComponent(path)}`;
}

export function dropboxFolderId(value: string | null | undefined) {
  const id = (value ?? "").trim();
  return FOLDER_ID.test(id) ? id : null;
}

export function dropboxFileId(value: string | null | undefined) {
  const id = (value ?? "").trim();
  return FILE_ID.test(id) ? id : null;
}

/** A Dropbox file name with path separators and reserved characters removed. */
export function dropboxFileName(name: string) {
  const base = name.replace(/^.*[/\\]/, "").replace(/[\u0000-\u001f]/g, "");
  const cleaned = base
    .replace(/[\\/<>:"|?*]/g, "-")
    .replace(/[. ]+$/g, "")
    .trim()
    .slice(0, 180);
  return cleaned || "file";
}

/** Upload target inside a linked folder. Dropbox accepts `id:…/name`. */
export function dropboxUploadPath(folderId: string, fileName: string) {
  const folder = dropboxFolderId(folderId);
  if (!folder) throw new Error("Choose a Dropbox folder first.");
  return `${folder}/${dropboxFileName(fileName)}`;
}

/**
 * Dropbox-API-Arg and Dropbox-API-Path-Root must stay legal HTTP headers,
 * so non-ASCII characters are escaped.
 */
export function dropboxApiArg(value: unknown) {
  return JSON.stringify(value).replace(/[\u007f-\uffff]/g, (char) => {
    return `\\u${char.charCodeAt(0).toString(16).padStart(4, "0")}`;
  });
}

/**
 * Team-space root from users/get_current_account. A personal Dropbox has no team root.
 */
export function teamRootNamespaceId(rootInfo: { ".tag"?: string; root_namespace_id?: string } | null | undefined) {
  if (rootInfo?.[".tag"] !== "team") return "";
  const id = (rootInfo.root_namespace_id ?? "").trim();
  return /^[0-9]{1,32}$/.test(id) ? id : "";
}

/** Header value that lists the team space instead of the member's home folder. */
export function dropboxPathRootHeader(rootNamespaceId: string | null | undefined) {
  const id = (rootNamespaceId ?? "").trim();
  if (!/^[0-9]{1,32}$/.test(id)) return "";
  return dropboxApiArg({ ".tag": "root", root: id });
}

export type DropboxFolderAccess = "hidden" | "traverse" | "full";

/** Dropbox only returns folders this account can see. no_access stays hidden. */
export function dropboxFolderAccess(sharing: { no_access?: boolean; traverse_only?: boolean } | null | undefined): DropboxFolderAccess {
  if (sharing?.no_access) return "hidden";
  if (sharing?.traverse_only) return "traverse";
  return "full";
}

export function mimeFromFileName(name: string) {
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  if (ext === "pdf") return "application/pdf";
  if (ext === "png") return "image/png";
  if (ext === "jpg" || ext === "jpeg") return "image/jpeg";
  if (ext === "webp") return "image/webp";
  if (ext === "gif") return "image/gif";
  if (ext === "heic" || ext === "heif") return "image/heic";
  if (ext === "csv") return "text/csv";
  if (ext === "txt") return "text/plain";
  if (ext === "doc") return "application/msword";
  if (ext === "docx") return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  if (ext === "xls") return "application/vnd.ms-excel";
  if (ext === "xlsx") return "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
  if (ext === "zip") return "application/zip";
  return "application/octet-stream";
}

/** True when `filePath` is a direct child of `folderPath` in the same person's Dropbox. */
export function isDirectChildPath(folderPath: string, filePath: string) {
  const folder = folderPath.trim().toLowerCase().replace(/\/+$/, "");
  const file = filePath.trim().toLowerCase();
  if (!folder || !file || folder === "/") return false;
  const prefix = `${folder}/`;
  if (!file.startsWith(prefix)) return false;
  const rest = file.slice(prefix.length);
  return Boolean(rest) && !rest.includes("/");
}
