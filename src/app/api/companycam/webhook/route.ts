import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { attachCompanyCamWebhookProject, storeCompanyCamWebhookPhoto } from "@/lib/companycam-server";
import { companyCamSignatureMatches, parseCompanyCamWebhook } from "@/lib/companycam";
import { railwayClientOptions } from "@/lib/railway-rest";
import { getSupabaseKey, getSupabaseUrl } from "@/lib/supabase/env";
import type { Database } from "@/lib/supabase/database.types";
import { isMissingCompanyCam } from "@/lib/supabase/schema-errors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(request: Request) {
  const url = new URL(request.url);
  const token = url.searchParams.get("token")?.trim() || "";
  const raw = await request.text();
  const signature = request.headers.get("x-companycam-signature");
  if (!companyCamSignatureMatches(token, raw, signature)) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  let json: unknown = null;
  try {
    json = raw ? (JSON.parse(raw) as unknown) : null;
  } catch {
    return NextResponse.json({ ok: true, skipped: true, reason: "invalid_json" });
  }

  const event = parseCompanyCamWebhook(json);
  if (!event.photo?.id) {
    return NextResponse.json({ ok: true, skipped: true, reason: event.eventType || "ignored" });
  }

  const supabase = createClient<Database>(getSupabaseUrl(), getSupabaseKey(), railwayClientOptions());
  if (event.eventType === "photo.deleted") {
    const removed = await supabase.rpc("companycam_remove_photo", {
      p_token: token,
      p_project_id: event.photo.projectId,
      p_photo_id: event.photo.id,
    });
    if (removed.error) {
      if (isMissingCompanyCam(removed.error) || removed.error.message.toLowerCase().includes("companycam_remove_photo")) {
        return NextResponse.json({ ok: true, skipped: true, reason: "remove_unavailable" });
      }
      return NextResponse.json({ error: removed.error.message }, { status: 500 });
    }
    const removedRow = removed.data && typeof removed.data === "object" ? (removed.data as Record<string, unknown>) : null;
    if (removedRow?.ok === false && (removedRow.error === "invalid_token" || removedRow.error === "missing_token")) {
      return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
    }
    return NextResponse.json(removed.data ?? { ok: true });
  }

  if (!event.photo.projectId) {
    return NextResponse.json({ ok: true, skipped: true, reason: event.eventType || "ignored" });
  }

  let stored = await storeCompanyCamWebhookPhoto(supabase, { token, photo: event.photo });
  if (stored.error) {
    if (isMissingCompanyCam(stored.error)) {
      return NextResponse.json({ ok: true, skipped: true, reason: "run_companycam_sql" });
    }
    return NextResponse.json({ error: stored.error.message }, { status: 503 });
  }

  let row = stored.data && typeof stored.data === "object" ? (stored.data as Record<string, unknown>) : null;
  if (row?.skipped === true && row.reason === "project_not_linked") {
    try {
      const attached = await attachCompanyCamWebhookProject(supabase, {
        webhookToken: token,
        projectId: event.photo.projectId,
      });
      if (attached.linked) {
        stored = await storeCompanyCamWebhookPhoto(supabase, { token, photo: event.photo });
        if (stored.error) {
          if (isMissingCompanyCam(stored.error)) {
            return NextResponse.json({ ok: true, skipped: true, reason: "run_companycam_sql" });
          }
          return NextResponse.json({ error: stored.error.message }, { status: 503 });
        }
        row = stored.data && typeof stored.data === "object" ? (stored.data as Record<string, unknown>) : null;
      }
    } catch {
      // The photo stays unlinked until the job is opened or CompanyCam sends it again.
    }
  }
  if (row?.ok === false && (row.error === "invalid_token" || row.error === "missing_token")) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }
  if (row?.ok === false && row.error === "image_not_ready") {
    return NextResponse.json({ ok: false, error: "image_not_ready" }, { status: 503 });
  }
  return NextResponse.json(stored.data ?? { ok: true });
}
