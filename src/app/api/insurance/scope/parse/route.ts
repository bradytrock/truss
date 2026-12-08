import { NextResponse } from "next/server";
import { extractPdfText } from "@/lib/eagleview-parse";
import { requireInsuranceAccess } from "@/lib/scope-review/auth";
import { completeJson, scopeParsePrompt } from "@/lib/scope-review/ai";
import { assertScopeReviewDownloadOnly } from "@/lib/scope-review/no-send";
import { carrierLinesToClaimItems, claimItemsToCarrierLines, parseCarrierScopeLines } from "@/lib/scope-review/parse";
import { insertScopeVersion } from "@/lib/scope-review/store";
import { isCsvFileName, isPdfFileName, parseInsuranceEstimateCsv, parseInsuranceEstimatePdfText } from "@/lib/insurance-import";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(request: Request) {
  assertScopeReviewDownloadOnly();
  try {
    const supabase = await createClient();
    const access = await requireInsuranceAccess(supabase);
    if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
    const form = await request.formData();
    const jobId = String(form.get("jobId") ?? "").trim();
    const file = form.get("file");
    if (!jobId) return NextResponse.json({ error: "Pick a job before uploading a scope." }, { status: 400 });
    if (!(file instanceof File) || file.size <= 0) return NextResponse.json({ error: "Choose a carrier scope PDF or CSV." }, { status: 400 });
    if (file.size > 15 * 1024 * 1024) return NextResponse.json({ error: "That file is over 15 MB." }, { status: 400 });
    const { data: job, error } = await supabase.from("jobs").select("id").eq("id", jobId).eq("company_id", access.profile.company_id).maybeSingle();
    if (error || !job) return NextResponse.json({ error: "That job was not found." }, { status: 404 });

    const name = file.name || "scope";
    const buffer = Buffer.from(await file.arrayBuffer());
    let lines = parseCarrierScopeLines([]);
    let parsedWith = "text";
    let source: "pdf" | "csv" = "pdf";
    const totals: Record<string, unknown> = {};

    if (isPdfFileName(name) || (file.type || "").toLowerCase() === "application/pdf") {
      const extracted = await extractPdfText(buffer);
      const deterministic = claimItemsToCarrierLines(parseInsuranceEstimatePdfText(extracted.text).lines);
      const ai = extracted.text.trim()
        ? await completeJson({ prompt: scopeParsePrompt(extracted.text) })
        : { ok: false as const, error: "That PDF had no readable text.", missingKey: false };
      const aiLines = ai.ok ? parseCarrierScopeLines(ai.data.lines) : [];
      lines = aiLines.length >= deterministic.length && aiLines.length > 0 ? aiLines : deterministic;
      parsedWith = ai.ok && lines === aiLines ? `ai:${ai.model}` : ai.ok ? "text" : "text";
      if (!ai.ok && aiLines.length === 0 && deterministic.length === 0) {
        return NextResponse.json({ error: ai.error || "No line items were found. You can still correct a version after a text parse.", lines: [] }, { status: 422 });
      }
      totals.parser = parsedWith;
    } else if (isCsvFileName(name) || (file.type || "").includes("csv") || (file.type || "").includes("text")) {
      source = "csv";
      const preview = parseInsuranceEstimateCsv(buffer.toString("utf8"));
      lines = claimItemsToCarrierLines(preview.lines);
      parsedWith = "csv";
      totals.rcv = preview.totals.rcv;
      if (!lines.length) return NextResponse.json({ error: preview.issues[0]?.message || "No line items in that CSV." }, { status: 422 });
    } else {
      return NextResponse.json({ error: "Upload a CSV export or a PDF printout of the carrier scope." }, { status: 400 });
    }

    const saved = await insertScopeVersion(supabase, {
      companyId: access.profile.company_id,
      jobId,
      fileName: name,
      source,
      lines,
      totals,
      parsedWith,
    });
    return NextResponse.json({
      ok: true,
      version: saved.version,
      reconciled: Boolean(saved.reconciled),
      claimLines: carrierLinesToClaimItems(saved.version.lines),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not read that scope.";
    const missing = message.includes("not in the database yet");
    return NextResponse.json({ error: message }, { status: missing ? 503 : 500 });
  }
}
