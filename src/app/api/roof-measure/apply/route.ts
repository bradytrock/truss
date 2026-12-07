import { NextResponse } from "next/server";
import { applySquaresToEstimateLines } from "@/lib/eagleview";
import { loadProfileCompany } from "@/lib/eagleview-server";
import {
  measurementsFromRoofDrawing,
  roofReportApplyBlockers,
} from "@/lib/roof-measure-apply";
import { parseRoofDrawing } from "@/lib/roof-measure";
import { isMissingRoofReports, missingRoofReportsMessage } from "@/lib/roof-measure-store";
import { estimateLinePatch, mapEstimateLine } from "@/lib/supabase/mappers";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Apply a ready in-house roof report to estimate line quantities. */
export async function POST(request: Request) {
  const supabase = await createClient();
  const { profile, error: authError } = await loadProfileCompany(supabase);
  if (!profile) {
    return NextResponse.json({ error: authError || "Unauthorized." }, { status: 401 });
  }

  const body = (await request.json().catch(() => null)) as
    | {
        jobId?: string;
        estimateId?: string;
        includeWaste?: boolean;
      }
    | null;

  const jobId = typeof body?.jobId === "string" ? body.jobId.trim() : "";
  const estimateId = typeof body?.estimateId === "string" ? body.estimateId.trim() : "";
  if (!jobId) {
    return NextResponse.json({ error: "Pick a job with a roof measurement." }, { status: 400 });
  }
  if (!estimateId) {
    return NextResponse.json({ error: "Pick an estimate to apply squares to." }, { status: 400 });
  }

  const { data: reportRow, error: reportError } = await supabase
    .from("roof_reports")
    .select("*")
    .eq("job_id", jobId)
    .eq("company_id", profile.company_id)
    .maybeSingle();

  if (reportError) {
    if (isMissingRoofReports(reportError)) {
      return NextResponse.json({ error: missingRoofReportsMessage() }, { status: 400 });
    }
    return NextResponse.json({ error: reportError.message }, { status: 400 });
  }
  if (!reportRow) {
    return NextResponse.json(
      { error: "No in-house roof report is saved on this job yet." },
      { status: 404 },
    );
  }

  const drawing = parseRoofDrawing({
    points: reportRow.points,
    edges: reportRow.edges,
    facets: reportRow.facets,
    feetPerPixel: reportRow.feet_per_pixel,
    wastePercent: reportRow.waste_percent,
  });
  const blockers = roofReportApplyBlockers({
    status: reportRow.status,
    drawing,
    imagePath: reportRow.image_path,
  });
  if (blockers.length) {
    return NextResponse.json({ error: blockers[0], blockers }, { status: 400 });
  }

  const { data: estimate, error: estimateError } = await supabase
    .from("estimates")
    .select("id, job_id")
    .eq("id", estimateId)
    .eq("company_id", profile.company_id)
    .maybeSingle();

  if (estimateError || !estimate) {
    return NextResponse.json({ error: "That estimate was not found." }, { status: 404 });
  }
  if (estimate.job_id && estimate.job_id !== jobId) {
    return NextResponse.json(
      { error: "That estimate belongs to a different job." },
      { status: 400 },
    );
  }

  const { data: lineRows, error: linesError } = await supabase
    .from("estimate_lines")
    .select("*")
    .eq("estimate_id", estimateId)
    .eq("company_id", profile.company_id)
    .order("sort_order");

  if (linesError) {
    return NextResponse.json({ error: linesError.message }, { status: 400 });
  }

  const measurements = measurementsFromRoofDrawing(drawing);
  const lines = (lineRows ?? []).map(mapEstimateLine);
  const includeWaste = body?.includeWaste !== false;
  const waste = includeWaste ? measurements.wastePercent ?? null : null;
  const applied = applySquaresToEstimateLines(
    lines,
    measurements.totalSquares ?? 0,
    waste,
    measurements,
  );

  if (applied.updated.length === 0) {
    return NextResponse.json(
      {
        error:
          "No estimate line matched the roof measurements. On the template, map lines to a measurement and set coverage, or name lines for field coverage / ridge / hip / valley / rake / eave / drip / flashing.",
      },
      { status: 400 },
    );
  }

  for (const item of applied.updated) {
    const patch = estimateLinePatch({ quantity: item.quantity });
    const { error } = await supabase
      .from("estimate_lines")
      .update(patch)
      .eq("id", item.id)
      .eq("company_id", profile.company_id);
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
  }

  await supabase.from("activities").insert({
    company_id: profile.company_id,
    entity_type: "job",
    entity_id: jobId,
    type: "note",
    body: `Applied in-house roof measurements (${applied.quantity}${includeWaste && measurements.wastePercent != null ? ` incl. ${measurements.wastePercent}% waste` : ""}) to the estimate.`,
    author: profile.full_name || "",
  });

  return NextResponse.json({
    ok: true,
    quantity: applied.quantity,
    updatedLineIds: applied.updated.map((item) => item.id),
    measurements,
    source: "roof_report",
  });
}
