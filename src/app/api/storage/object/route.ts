import { NextResponse } from "next/server";
import { loadProfileCompany } from "@/lib/eagleview-server";
import { normalizeShareToken } from "@/lib/share";
import {
  companyIdFromObjectKey,
  b2FailureMessage,
  getObjectFromB2WithFallback,
  isAllowedObjectKey,
  isB2Configured,
  storageKindFromObjectKey,
} from "@/lib/storage/b2";
import { createAnonClient } from "@/lib/supabase/anon";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Azure sometimes stores a PNG with a generic type. nosniff then hides the photo. */
function imageContentType(bytes: Uint8Array, fallback: string | undefined) {
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    return "image/png";
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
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
  if (fallback?.startsWith("image/")) return fallback;
  return fallback || "application/octet-stream";
}

/**
 * Streams a stored object (Azure Blob, with a Backblaze read fallback).
 *
 * Access rules:
 * - `company-assets` (logos) — readable without a session (needed on share pages / cards)
 * - everything else — signed-in user whose company owns the object key, OR a valid
 *   `share` query token (file share, or estimate/invoice/page share for that job)
 */
export async function GET(request: Request) {
  try {
    if (!isB2Configured()) {
      return NextResponse.json({ error: "File storage is not configured." }, { status: 503 });
    }

    const url = new URL(request.url);
    const path = (url.searchParams.get("path") || "").replace(/^\/+/, "");
    if (!path || path.includes("..")) {
      return NextResponse.json({ error: "Missing file path." }, { status: 400 });
    }

    if (!isAllowedObjectKey(path)) {
      return NextResponse.json({ error: "Unknown storage path." }, { status: 404 });
    }

    const kind = storageKindFromObjectKey(path);
    const companyId = companyIdFromObjectKey(path);
    const shareToken = normalizeShareToken(url.searchParams.get("share"));

    let allowed = kind === "company-assets";

    if (!allowed && companyId) {
      const supabase = await createClient();
      const { profile } = await loadProfileCompany(supabase);
      if (profile?.company_id === companyId) {
        allowed = true;
      }
    }

    if (!allowed && shareToken) {
      try {
        const anon = createAnonClient();
        const { data, error } = await anon.rpc("storage_share_access", {
          p_token: shareToken,
          p_path: path,
        });
        if (!error && data === true) allowed = true;
      } catch (error) {
        console.error("[storage/object] share access", error);
      }
    }

    if (!allowed) {
      return NextResponse.json(
        { error: "Sign in to view this file, or use a share link." },
        { status: 401 },
      );
    }

    const object = await getObjectFromB2WithFallback(path);
    if (!object.body) {
      return NextResponse.json({ error: "File not found." }, { status: 404 });
    }

    const bytes = await object.body.transformToByteArray();
    const privateAsset = kind !== "company-assets";
    return new NextResponse(Buffer.from(bytes), {
      status: 200,
      headers: {
        "Content-Type": imageContentType(bytes, object.contentType),
        ...(object.contentLength != null
          ? { "Content-Length": String(object.contentLength) }
          : {}),
        "Cache-Control": privateAsset
          ? "private, max-age=3600"
          : object.cacheControl || "public, max-age=86400",
        ...(privateAsset ? { "X-Content-Type-Options": "nosniff" } : {}),
      },
    });
  } catch (error) {
    const message = b2FailureMessage(error, "Could not read that file.");
    const missing = /NoSuchKey|NotFound|404|Key not found|NoSuchBucket|BlobNotFound|specified blob does not exist/i.test(message);
    console.error("[storage/object]", error);
    return NextResponse.json(
      { error: missing ? "File not found." : message },
      { status: missing ? 404 : 500 },
    );
  }
}
