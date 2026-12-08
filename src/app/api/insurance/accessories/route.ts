import { NextResponse } from "next/server";
import { estimateAccessories, saveAccessoryEdit } from "@/lib/scope-review/analyze-run";
import { requireInsuranceAccess } from "@/lib/scope-review/auth";
import { assertScopeReviewDownloadOnly } from "@/lib/scope-review/no-send";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

function jsonError(error: unknown) {
  const message = error instanceof Error ? error.message : "Could not save the accessory count.";
  const missing = message.includes("not in the database yet");
  return NextResponse.json({ error: message }, { status: missing ? 503 : 500 });
}

export async function POST(request: Request) {
  assertScopeReviewDownloadOnly();
  try {
    const supabase = await createClient();
    const access = await requireInsuranceAccess(supabase);
    if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
    const body = (await request.json()) as { jobId?: string; photoIds?: string[] };
    const jobId = body.jobId?.trim() || "";
    if (!jobId) return NextResponse.json({ error: "Missing job." }, { status: 400 });
    const { data: job, error } = await supabase.from("jobs").select("id").eq("id", jobId).eq("company_id", access.profile.company_id).maybeSingle();
    if (error || !job) return NextResponse.json({ error: "That job was not found." }, { status: 404 });
    const result = await estimateAccessories(supabase, {
      companyId: access.profile.company_id,
      jobId,
      photoIds: Array.isArray(body.photoIds) ? body.photoIds : [],
      origin: new URL(request.url).origin,
      cookie: request.headers.get("cookie") || "",
    });
    return NextResponse.json(result);
  } catch (error) {
    return jsonError(error);
  }
}

export async function PATCH(request: Request) {
  assertScopeReviewDownloadOnly();
  try {
    const supabase = await createClient();
    const access = await requireInsuranceAccess(supabase);
    if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
    const body = (await request.json()) as { id?: string; counts?: unknown; status?: string; note?: string };
    if (!body.id) return NextResponse.json({ error: "Missing accessory count." }, { status: 400 });
    const status = body.status === "accepted" ? "accepted" : "draft";
    const saved = await saveAccessoryEdit(supabase, {
      companyId: access.profile.company_id,
      id: body.id,
      counts: body.counts,
      status,
      note: body.note,
    });
    return NextResponse.json(saved);
  } catch (error) {
    return jsonError(error);
  }
}
