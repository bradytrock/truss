import { NextResponse } from "next/server";
import { applySquaresToEstimateLines } from "@/lib/eagleview";
import { loadProfileCompany } from "@/lib/eagleview-server";
import { measurementsForApply, roofFromRow } from "@/lib/solar-measure-server";
import { orderFromWaste } from "@/lib/solar-roof";
import { estimateLinePatch, mapEstimateLine } from "@/lib/supabase/mappers";
import { createClient } from "@/lib/supabase/server";
import { canCreateEstimates } from "@/lib/visibility";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Apply the measurement on screen. Nothing is applied until this is called. */
export async function POST(request: Request) {
  const supabase = await createClient();
  const { profile, error: authError } = await loadProfileCompany(supabase);
  if (!profile) return NextResponse.json({ error: authError || "Unauthorized." }, { status: 401 });
  if (!canCreateEstimates(profile.role)) {
    return NextResponse.json({ error: "You don't have access to edit estimates." }, { status: 403 });
  }

  const body = (await request.json().catch(() => null)) as {
    jobId?: string;
    estimateId?: string;
    measurementId?: string;
    wastePercent?: number;
  } | null;
  const jobId = body?.jobId?.trim() ?? "";
  const estimateId = body?.estimateId?.trim() ?? "";
  const measurementId = body?.measurementId?.trim() ?? "";
  if (!jobId || !estimateId || !measurementId) {
    return NextResponse.json({ error: "Pick a measurement and an estimate." }, { status: 400 });
  }

  const { data: row, error: rowError } = await supabase
    .from("job_measurements")
    .select("*")
    .eq("id", measurementId)
    .eq("company_id", profile.company_id)
    .eq("job_id", jobId)
    .maybeSingle();
  if (rowError || !row) return NextResponse.json({ error: rowError?.message || "That measurement was not found." }, { status: 404 });
  const roof = roofFromRow(row);
  if (!roof || row.status !== "ready") {
    return NextResponse.json({ error: "This measurement is not ready to apply." }, { status: 400 });
  }

  const { data: estimate, error: estimateError } = await supabase
    .from("estimates")
    .select("id, job_id")
    .eq("id", estimateId)
    .eq("company_id", profile.company_id)
    .maybeSingle();
  if (estimateError || !estimate) return NextResponse.json({ error: "That estimate was not found." }, { status: 404 });
  if (estimate.job_id && estimate.job_id !== jobId) {
    return NextResponse.json({ error: "That estimate belongs to a different job." }, { status: 400 });
  }

  const { data: lineRows, error: linesError } = await supabase
    .from("estimate_lines")
    .select("*")
    .eq("estimate_id", estimateId)
    .eq("company_id", profile.company_id)
    .order("sort_order");
  if (linesError) return NextResponse.json({ error: linesError.message }, { status: 400 });

  const waste = body?.wastePercent != null && Number.isFinite(Number(body.wastePercent)) ? Number(body.wastePercent) : roof.wastePercent;
  const ordered = orderFromWaste(roof.totalSquares, waste);
  const measurements = measurementsForApply({ ...roof, wastePercent: waste, suggestedSquares: ordered.orderSquares });
  const applied = applySquaresToEstimateLines(
    (lineRows ?? []).map(mapEstimateLine),
    roof.totalSquares,
    waste,
    measurements,
  );
  if (applied.updated.length === 0) {
    return NextResponse.json(
      {
        error:
          "No estimate line matched the roof measurements. Map lines to a measurement, or name lines for field coverage, ridge, hip, valley, rake, eave, drip, or flashing.",
      },
      { status: 400 },
    );
  }
  for (const item of applied.updated) {
    const { error } = await supabase
      .from("estimate_lines")
      .update(estimateLinePatch({ quantity: item.quantity }))
      .eq("id", item.id)
      .eq("company_id", profile.company_id);
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  }

  const sourceLabel =
    row.source === "eagleview" ? "EagleView" : row.source === "in_house" ? "in-house" : row.source === "manual" ? "manual" : "satellite";
  await supabase.from("activities").insert({
    company_id: profile.company_id,
    entity_type: "job",
    entity_id: jobId,
    type: "note",
    body: `Applied ${sourceLabel} measurements (${applied.quantity} sq, ${waste}% waste) to the estimate.`,
    author: profile.full_name || "",
  });
  if (row.source === "eagleview" && row.external_id) {
    await supabase
      .from("eagleview_orders")
      .update({ applied_estimate_id: estimateId, applied_at: new Date().toISOString() })
      .eq("id", row.external_id)
      .eq("company_id", profile.company_id);
  }

  return NextResponse.json({ ok: true, quantity: applied.quantity, updatedLineIds: applied.updated.map((item) => item.id) });
}
