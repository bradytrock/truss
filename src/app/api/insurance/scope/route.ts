import { NextResponse } from "next/server";
import { requireInsuranceAccess, requireScopeSettings } from "@/lib/scope-review/auth";
import { parseCarrierScopeLines } from "@/lib/scope-review/parse";
import { assertScopeReviewDownloadOnly } from "@/lib/scope-review/no-send";
import {
  buildAndSaveReview,
  loadJobScope,
  loadRules,
  replaceVersionLines,
  saveRules,
  updateScopeItems,
} from "@/lib/scope-review/store";
import { draftReviewJustifications, matchReviewPhotos } from "@/lib/scope-review/analyze-run";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

function jsonError(error: unknown, status = 500) {
  const message = error instanceof Error ? error.message : "Could not update the scope review.";
  const missing = message.includes("not in the database yet");
  return NextResponse.json({ error: message }, { status: missing ? 503 : status });
}

export async function GET(request: Request) {
  assertScopeReviewDownloadOnly();
  try {
    const supabase = await createClient();
    const url = new URL(request.url);
    if (url.searchParams.get("rules") === "1") {
      const access = await requireScopeSettings(supabase);
      if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
      const rules = await loadRules(supabase, access.profile.company_id);
      return NextResponse.json(rules);
    }
    const access = await requireInsuranceAccess(supabase);
    if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
    const jobId = url.searchParams.get("jobId")?.trim() || "";
    if (!jobId) return NextResponse.json({ error: "Missing job." }, { status: 400 });
    const state = await loadJobScope(supabase, access.profile.company_id, jobId, url.searchParams.get("carrier") || "");
    return NextResponse.json(state);
  } catch (error) {
    return jsonError(error);
  }
}

export async function PUT(request: Request) {
  assertScopeReviewDownloadOnly();
  try {
    const supabase = await createClient();
    const access = await requireScopeSettings(supabase);
    if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
    const body = (await request.json()) as { rules?: unknown; photoAnalysisEnabled?: boolean };
    const saved = await saveRules(supabase, access.profile.company_id, body.rules, body.photoAnalysisEnabled === true);
    return NextResponse.json(saved);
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
    const body = (await request.json()) as Record<string, unknown>;
    const jobId = typeof body.jobId === "string" ? body.jobId.trim() : "";
    if (!jobId) return NextResponse.json({ error: "Missing job." }, { status: 400 });
    const { data: job, error } = await supabase.from("jobs").select("id").eq("id", jobId).eq("company_id", access.profile.company_id).maybeSingle();
    if (error || !job) return NextResponse.json({ error: "That job was not found." }, { status: 404 });
    const action = typeof body.action === "string" ? body.action : "";

    if (action === "lines") {
      const versionId = typeof body.versionId === "string" ? body.versionId : "";
      await replaceVersionLines(supabase, access.profile.company_id, versionId, parseCarrierScopeLines(body.lines));
      return NextResponse.json({ ok: true });
    }

    if (action === "build") {
      const versionId = typeof body.versionId === "string" ? body.versionId : "";
      const stories = typeof body.stories === "number" ? body.stories : Number(body.stories);
      const layers = typeof body.tearOffLayers === "number" ? body.tearOffLayers : Number(body.tearOffLayers);
      await buildAndSaveReview(supabase, {
        companyId: access.profile.company_id,
        jobId,
        versionId,
        stories: Number.isFinite(stories) && stories > 0 ? stories : 1,
        tearOffLayers: Number.isFinite(layers) && layers >= 0 ? layers : 1,
        carrier: typeof body.carrier === "string" ? body.carrier : "",
        adjuster: typeof body.adjuster === "string" ? body.adjuster : "",
        rep: typeof body.rep === "string" ? body.rep : "",
        repId: typeof body.repId === "string" ? body.repId : "",
      });
      const state = await loadJobScope(supabase, access.profile.company_id, jobId, typeof body.carrier === "string" ? body.carrier : "");
      return NextResponse.json(state);
    }

    if (action === "items") {
      const updates = Array.isArray(body.items) ? body.items : [];
      await updateScopeItems(
        supabase,
        access.profile.company_id,
        updates.flatMap((item) => {
          if (!item || typeof item !== "object") return [];
          const row = item as Record<string, unknown>;
          if (typeof row.id !== "string") return [];
          return [
            {
              id: row.id,
              included: typeof row.included === "boolean" ? row.included : undefined,
              requestedQty: typeof row.requestedQty === "number" ? row.requestedQty : undefined,
              justification: typeof row.justification === "string" ? row.justification : undefined,
              photoIds: Array.isArray(row.photoIds) ? row.photoIds.filter((id): id is string => typeof id === "string") : undefined,
              photoMatch: row.photoMatch === "confirmed" || row.photoMatch === "suggested" || row.photoMatch === "none" ? row.photoMatch : undefined,
            },
          ];
        }),
      );
      const state = await loadJobScope(supabase, access.profile.company_id, jobId);
      return NextResponse.json(state);
    }

    if (action === "match") {
      const reviewId = typeof body.reviewId === "string" ? body.reviewId : "";
      const result = await matchReviewPhotos(supabase, access.profile.company_id, jobId, reviewId);
      const state = await loadJobScope(supabase, access.profile.company_id, jobId);
      return NextResponse.json({ ...result, state });
    }

    if (action === "justify") {
      const reviewId = typeof body.reviewId === "string" ? body.reviewId : "";
      const result = await draftReviewJustifications(supabase, access.profile.company_id, jobId, reviewId);
      const state = await loadJobScope(supabase, access.profile.company_id, jobId);
      return NextResponse.json({ ...result, state });
    }

    return NextResponse.json({ error: "Unknown scope action." }, { status: 400 });
  } catch (error) {
    return jsonError(error);
  }
}
