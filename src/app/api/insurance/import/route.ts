import { NextResponse } from "next/server";
import { extractPdfText } from "@/lib/eagleview-parse";
import {
  isCsvFileName,
  isEsxFileName,
  isPdfFileName,
  parseInsuranceEstimateCsv,
  parseInsuranceEstimatePdfText,
  xactimateEsxConfigured,
  xactimateEsxEmptyState,
} from "@/lib/insurance-import";
import { loadProfileCompany } from "@/lib/eagleview-server";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(request: Request) {
  try {
    return await importEstimate(request);
  } catch (error) {
    console.error("[insurance/import]", error);
    return NextResponse.json(
      {
        error: error instanceof Error ? error.message : "Could not import that estimate.",
      },
      { status: 500 },
    );
  }
}

async function importEstimate(request: Request) {
  const supabase = await createClient();
  const { profile, error: authError } = await loadProfileCompany(supabase);
  if (!profile) {
    return NextResponse.json({ error: authError || "Unauthorized." }, { status: 401 });
  }

  const form = await request.formData();
  const jobId = String(form.get("jobId") ?? "").trim();
  const file = form.get("file");
  const mode = String(form.get("mode") ?? "replace").trim(); // replace | append

  if (!jobId) {
    return NextResponse.json({ error: "Pick a job before importing an estimate." }, { status: 400 });
  }
  if (!(file instanceof File) || file.size <= 0) {
    return NextResponse.json({ error: "Choose a CSV or PDF estimate to upload." }, { status: 400 });
  }
  if (file.size > 15 * 1024 * 1024) {
    return NextResponse.json({ error: "That file is over 15 MB." }, { status: 400 });
  }

  const { data: job, error: jobError } = await supabase
    .from("jobs")
    .select("id")
    .eq("id", jobId)
    .eq("company_id", profile.company_id)
    .maybeSingle();
  if (jobError || !job) {
    return NextResponse.json({ error: "That job was not found." }, { status: 404 });
  }

  const name = file.name || "estimate";
  if (isEsxFileName(name)) {
    const empty = xactimateEsxEmptyState();
    return NextResponse.json(
      {
        error: empty.description,
        needsCredentials: !xactimateEsxConfigured(),
        credentials: empty.credentials,
        title: empty.title,
      },
      { status: 501 },
    );
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  let preview;
  if (isPdfFileName(name) || (file.type || "").toLowerCase() === "application/pdf") {
    const extracted = await extractPdfText(buffer);
    preview = parseInsuranceEstimatePdfText(extracted.text);
  } else if (isCsvFileName(name) || (file.type || "").includes("csv") || (file.type || "").includes("text")) {
    preview = parseInsuranceEstimateCsv(buffer.toString("utf8"));
  } else {
    return NextResponse.json(
      {
        error: "Upload a CSV export, a Xactimate PDF printout, or (once credentials are set) an .esx file.",
      },
      { status: 400 },
    );
  }

  return NextResponse.json({
    ok: true,
    mode: mode === "append" ? "append" : "replace",
    lines: preview.lines,
    issues: preview.issues,
    source: preview.source,
    totals: preview.totals,
    fileName: name,
  });
}
