import { after, NextResponse } from "next/server";
import { acceptPhotoAnalysis, photoAnalysisStatus, processQueuedPhotos, queuePhotoAnalysis } from "@/lib/scope-review/analyze-run";
import { requireInsuranceAccess } from "@/lib/scope-review/auth";
import { assertScopeReviewDownloadOnly } from "@/lib/scope-review/no-send";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

function jsonError(error: unknown, status = 500) {
  const message = error instanceof Error ? error.message : "Could not analyze photos.";
  const missing = message.includes("not in the database yet");
  return NextResponse.json({ error: message }, { status: missing ? 503 : status });
}

export async function GET(request: Request) {
  assertScopeReviewDownloadOnly();
  try {
    const supabase = await createClient();
    const access = await requireInsuranceAccess(supabase);
    if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
    const url = new URL(request.url);
    const jobId = url.searchParams.get("jobId")?.trim() || "";
    const photoId = url.searchParams.get("photoId")?.trim() || "";
    if (!jobId && !photoId) return NextResponse.json({ error: "Missing job." }, { status: 400 });
    const status = await photoAnalysisStatus(supabase, access.profile.company_id, jobId, photoId || undefined);
    return NextResponse.json(status);
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  assertScopeReviewDownloadOnly();
  try {
    const supabase = await createClient();
    const access = await requireInsuranceAccess(supabase);
    if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
    const body = (await request.json()) as { jobId?: string; photoIds?: string[]; action?: string; photoId?: string; notes?: string; tags?: string[] };
    const jobId = body.jobId?.trim() || "";
    const origin = new URL(request.url).origin;
    const cookie = request.headers.get("cookie") || "";

    if (body.action === "accept") {
      const photoId = body.photoId?.trim() || "";
      const result = await acceptPhotoAnalysis(supabase, {
        companyId: access.profile.company_id,
        photoId,
        notes: body.notes || "",
        tags: body.tags,
      });
      return NextResponse.json(result);
    }

    if (body.action === "step") {
      if (!jobId) return NextResponse.json({ error: "Missing job." }, { status: 400 });
      const result = await processQueuedPhotos(supabase, { companyId: access.profile.company_id, jobId, origin, cookie, limit: 3 });
      const status = await photoAnalysisStatus(supabase, access.profile.company_id, jobId);
      return NextResponse.json({ ...result, status });
    }

    if (!jobId) return NextResponse.json({ error: "Missing job." }, { status: 400 });
    const { data: job, error } = await supabase.from("jobs").select("id").eq("id", jobId).eq("company_id", access.profile.company_id).maybeSingle();
    if (error || !job) return NextResponse.json({ error: "That job was not found." }, { status: 404 });
    const queued = await queuePhotoAnalysis(supabase, {
      companyId: access.profile.company_id,
      jobId,
      photoIds: Array.isArray(body.photoIds) ? body.photoIds : [],
    });
    if (!queued.skipped) {
      after(async () => {
        await processQueuedPhotos(supabase, { companyId: access.profile.company_id, jobId, origin, cookie, limit: 4 });
      });
    }
    return NextResponse.json(queued);
  } catch (error) {
    return jsonError(error);
  }
}
