import { isAllowedObjectKey, objectKeyFromStoredUrl } from "../storage/urls.ts";

const IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/gif", "image/webp"]);

/** Object key for a job photo stored behind the private app proxy, or "". */
export function storageKeyForPhoto(imageUrl: string, storagePath = "") {
  const fromUrl = objectKeyFromStoredUrl(imageUrl);
  if (fromUrl && isAllowedObjectKey(fromUrl)) return fromUrl;
  const path = storagePath.trim();
  if (path && isAllowedObjectKey(path.replace(/^\/+/, ""))) return path.replace(/^\/+/, "");
  const fromPath = objectKeyFromStoredUrl(path);
  if (fromPath && isAllowedObjectKey(fromPath)) return fromPath;
  return "";
}

export function readErrorMessage(error: unknown, fallback: string) {
  if (!(error instanceof Error)) return fallback;
  const cause = error.cause instanceof Error ? error.cause.message.trim() : "";
  const message = error.message.trim() || fallback;
  if (!cause || message.includes(cause)) return message;
  return `${message}: ${cause}`;
}

function declaredType(header: string) {
  const value = header.split(";")[0]?.trim().toLowerCase() || "";
  if (value === "image/jpg") return "image/jpeg";
  return IMAGE_TYPES.has(value) ? value : "";
}

function isHeic(bytes: Uint8Array) {
  if (bytes.length < 12) return false;
  const brand = String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]).toLowerCase();
  return String.fromCharCode(bytes[4], bytes[5], bytes[6], bytes[7]) === "ftyp" && /heic|heif|mif1|msf1/.test(brand);
}

/** JPEG, PNG, GIF, or WebP from the header, or from the file bytes when the header is generic. */
export function mediaTypeForBytes(bytes: Uint8Array, header = "") {
  const declared = declaredType(header);
  if (declared) return declared;
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return "image/png";
  if (bytes.length >= 6 && bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46) return "image/gif";
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return "image/webp";
  }
  return "";
}

export function unsupportedPhotoMessage(bytes: Uint8Array) {
  if (isHeic(bytes)) return "This photo is HEIC. Analysis needs a JPEG, PNG, GIF, or WebP.";
  return "That file is not a JPEG, PNG, GIF, or WebP photo.";
}
