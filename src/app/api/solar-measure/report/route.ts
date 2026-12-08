import { NextResponse } from "next/server";
import { loadProfileCompany } from "@/lib/eagleview-server";
import { buildMeasurementReportPdf } from "@/lib/solar-measure-pdf";
import { roofFromRow } from "@/lib/solar-measure-server";
import { bundlesForSquares, formatMeasureDate, orderFromWaste, sourceBadge } from "@/lib/solar-roof";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const supabase = await createClient();
  const { profile, error: authError } = await loadProfileCompany(supabase);
  if (!profile) return NextResponse.json({ error: authError || "Unauthorized." }, { status: 401 });
  const url = new URL(request.url);
  const id = url.searchParams.get("id")?.trim() ?? "";
  if (!id) return NextResponse.json({ error: "Pick a measurement." }, { status: 400 });

  const { data: row, error } = await supabase
    .from("job_measurements")
    .select("*")
    .eq("id", id)
    .eq("company_id", profile.company_id)
    .maybeSingle();
  if (error || !row) return NextResponse.json({ error: error?.message || "That measurement was not found." }, { status: 404 });
  const roof = roofFromRow(row);
  if (!roof || row.status !== "ready") {
    return NextResponse.json({ error: "This measurement is not ready to download." }, { status: 400 });
  }

  const [{ data: company }, { data: job }] = await Promise.all([
    supabase.from("companies").select("name").eq("id", profile.company_id).maybeSingle(),
    supabase.from("jobs").select("name, street, city, state, postal_code").eq("id", row.job_id).maybeSingle(),
  ]);
  const address = [job?.street, job?.city, job?.state, job?.postal_code].filter(Boolean).join(", ");
  const order = orderFromWaste(roof.totalSquares, roof.wastePercent);
  const source = row.source === "eagleview" || row.source === "in_house" || row.source === "manual" || row.source === "satellite_ai"
    ? row.source
    : "manual";
  const lines = [
    "Roof measurement report",
    company?.name || "",
    job?.name || "",
    address ? `Property: ${address}` : "",
    sourceBadge(source, row.created_at),
    roof.imageryDate ? `Imagery: ${formatMeasureDate(roof.imageryDate)}` : "",
    "",
    `Roof area: ${roof.totalSquares} sq (${roof.totalAreaSqFt.toLocaleString("en-US")} sq ft)`,
    `Facets: ${roof.facets}`,
    `Primary pitch: ${roof.predominantPitch}`,
    `Pitch range: ${roof.pitchRange}`,
    `Roof type: ${roof.roofType}`,
    `Stories: ${roof.stories}  Layers: ${roof.layers}`,
    `Waste: ${roof.wastePercent}%`,
    `Order qty: ${order.orderSquares} sq (${bundlesForSquares(order.orderSquares)} bundles)`,
    "",
    `Ridge: ${roof.ridgesLf} ft`,
    `Hip: ${roof.hipsLf} ft`,
    `Valley: ${roof.valleysLf} ft`,
    `Eave: ${roof.eavesLf} ft`,
    `Rake: ${roof.rakesLf} ft`,
    `Step flashing: ${roof.stepFlashingLf} ft`,
    `Drip edge: ${roof.dripEdgeLf} ft`,
    "",
    `Confidence: ${roof.confidenceScore}% ${roof.confidence}`,
    ...roof.confidenceNotes.map((note) => note.text),
    "",
    roof.disclaimer,
  ].filter((line) => line !== undefined);

  const pdf = buildMeasurementReportPdf(lines);
  return new NextResponse(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="roof-measurement-v${row.version}.pdf"`,
    },
  });
}
