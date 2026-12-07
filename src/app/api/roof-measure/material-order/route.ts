import { NextResponse } from "next/server";
import { parseEagleviewMeasurements, type EagleviewMeasurements } from "@/lib/eagleview";
import { loadProfileCompany } from "@/lib/eagleview-server";
import { jobAddress } from "@/lib/job-record";
import { nextMaterialOrderNumber } from "@/lib/material-order-number";
import {
  materialLinesFromRoofDrawing,
  materialOrderLineDrafts,
  measurementsFromRoofDrawing,
  roofReportApplyBlockers,
  supplierMaterialsFromMeasurements,
} from "@/lib/roof-measure-apply";
import { parseRoofDrawing } from "@/lib/roof-measure";
import { isMissingRoofReports, missingRoofReportsMessage } from "@/lib/roof-measure-store";
import type { MaterialLine } from "@/lib/roof-report";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Seed a material order from a ready in-house roof report or a ready EagleView order.
 * Creates the order (if needed) and inserts custom lines with takeoff quantities.
 */
export async function POST(request: Request) {
  const supabase = await createClient();
  const { profile, error: authError } = await loadProfileCompany(supabase);
  if (!profile) {
    return NextResponse.json({ error: authError || "Unauthorized." }, { status: 401 });
  }

  const body = (await request.json().catch(() => null)) as
    | {
        jobId?: string;
        materialOrderId?: string;
        source?: "roof_report" | "eagleview";
        eagleviewOrderId?: string;
        vendor?: string;
      }
    | null;

  const jobId = typeof body?.jobId === "string" ? body.jobId.trim() : "";
  if (!jobId) {
    return NextResponse.json({ error: "Pick a job." }, { status: 400 });
  }

  const { data: job, error: jobError } = await supabase
    .from("jobs")
    .select("id, street, city, state, postal_code, name, code")
    .eq("id", jobId)
    .eq("company_id", profile.company_id)
    .maybeSingle();
  if (jobError || !job) {
    return NextResponse.json({ error: "That job was not found." }, { status: 404 });
  }

  const source = body?.source === "eagleview" ? "eagleview" : "roof_report";
  let materials: MaterialLine[] = [];

  if (source === "eagleview") {
    const orderId =
      typeof body?.eagleviewOrderId === "string" ? body.eagleviewOrderId.trim() : "";
    const { data: orderRow, error: orderError } = orderId
      ? await supabase
          .from("eagleview_orders")
          .select("*")
          .eq("company_id", profile.company_id)
          .eq("id", orderId)
          .maybeSingle()
      : await supabase
          .from("eagleview_orders")
          .select("*")
          .eq("company_id", profile.company_id)
          .eq("job_id", jobId)
          .eq("status", "ready")
          .not("total_squares", "is", null)
          .order("updated_at", { ascending: false })
          .limit(1)
          .maybeSingle();
    if (orderError) {
      return NextResponse.json({ error: orderError.message }, { status: 400 });
    }
    if (!orderRow || orderRow.status !== "ready" || orderRow.total_squares == null) {
      return NextResponse.json(
        { error: "No ready EagleView report with squares is on this job." },
        { status: 400 },
      );
    }
    const measurements: EagleviewMeasurements = parseEagleviewMeasurements(orderRow.measurements);
    if (measurements.totalSquares == null) {
      measurements.totalSquares = Number(orderRow.total_squares);
    }
    if (measurements.wastePercent == null && orderRow.waste_percent != null) {
      measurements.wastePercent = Number(orderRow.waste_percent);
    }
    materials = supplierMaterialsFromMeasurements(measurements);
  } else {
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
    materials = materialLinesFromRoofDrawing(drawing);
    if (materials.length === 0) {
      materials = supplierMaterialsFromMeasurements(measurementsFromRoofDrawing(drawing));
    }
  }

  if (materials.length === 0) {
    return NextResponse.json(
      { error: "Those measurements do not produce any material quantities yet." },
      { status: 400 },
    );
  }

  let materialOrderId =
    typeof body?.materialOrderId === "string" ? body.materialOrderId.trim() : "";
  let created = false;

  if (materialOrderId) {
    const { data: existing, error } = await supabase
      .from("material_orders")
      .select("id")
      .eq("id", materialOrderId)
      .eq("company_id", profile.company_id)
      .eq("job_id", jobId)
      .maybeSingle();
    if (error || !existing) {
      return NextResponse.json({ error: "That material order was not found." }, { status: 404 });
    }
  } else {
    const { data: existingNumbers } = await supabase
      .from("material_orders")
      .select("number")
      .eq("company_id", profile.company_id);
    const number = nextMaterialOrderNumber({
      address: jobAddress({
        street: job.street ?? "",
        city: job.city ?? "",
        state: job.state ?? "",
        postalCode: job.postal_code ?? "",
        location: "",
      }),
      existing: (existingNumbers ?? []).map((row) => row.number),
    });
    materialOrderId = crypto.randomUUID();
    const vendor =
      typeof body?.vendor === "string" && body.vendor.trim() ? body.vendor.trim() : "";
    const { error: insertError } = await supabase.from("material_orders").insert({
      id: materialOrderId,
      company_id: profile.company_id,
      job_id: jobId,
      number,
      vendor,
      notes:
        source === "eagleview"
          ? "Seeded from EagleView measurements."
          : "Seeded from roof measurement.",
      created_by: profile.full_name || "",
      status: "draft",
      fulfillment: "delivery",
      delivery_window: "morning",
      on_calendar: true,
      quick_notes: "",
      branch: "",
      account_number: "",
    });
    if (insertError) {
      return NextResponse.json(
        { error: insertError.message || "Could not create the material order." },
        { status: 400 },
      );
    }
    created = true;
  }

  const { data: existingLines } = await supabase
    .from("material_order_lines")
    .select("sort_order")
    .eq("material_order_id", materialOrderId)
    .eq("company_id", profile.company_id);
  const startSort =
    Math.max(0, ...(existingLines ?? []).map((line) => line.sort_order ?? 0)) + 1;
  const drafts = materialOrderLineDrafts(materials, materialOrderId, startSort);
  const { error: linesError } = await supabase.from("material_order_lines").insert(
    drafts.map((line) => ({
      id: line.id,
      company_id: profile.company_id,
      material_order_id: materialOrderId,
      catalog_item_id: null,
      name: line.name,
      quantity: line.quantity,
      unit: line.unit,
      unit_cost: line.unitCost,
      sort_order: line.sortOrder,
    })),
  );
  if (linesError) {
    return NextResponse.json(
      { error: linesError.message || "Could not add material lines." },
      { status: 400 },
    );
  }

  await supabase.from("activities").insert({
    company_id: profile.company_id,
    entity_type: "job",
    entity_id: jobId,
    type: "note",
    body: `Seeded material order with ${drafts.length} line${drafts.length === 1 ? "" : "s"} from ${source === "eagleview" ? "EagleView" : "roof"} measurements.`,
    author: profile.full_name || "",
  });

  return NextResponse.json({
    ok: true,
    materialOrderId,
    created,
    lineCount: drafts.length,
    source,
  });
}
