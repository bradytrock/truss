import { after, NextResponse } from "next/server";
import { loadProfileCompany } from "@/lib/eagleview-server";
import {
  adjustMeasurement,
  completeSatelliteMeasurement,
  isMissingMeasurementTable,
  listJobMeasurements,
  missingMeasurementMessage,
  pricePerSquareFor,
  solarConfigured,
  startSatelliteMeasurement,
  viewFromRow,
  type MeasurementView,
} from "@/lib/solar-measure-server";
import { satelliteResultIsStale, type MeasurementAdjustments } from "@/lib/solar-roof";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: Request) {
  const supabase = await createClient();
  const { profile, error: authError } = await loadProfileCompany(supabase);
  if (!profile) return NextResponse.json({ error: authError || "Unauthorized." }, { status: 401 });
  const jobId = new URL(request.url).searchParams.get("jobId")?.trim() ?? "";
  if (!jobId) return NextResponse.json({ error: "Pick a job." }, { status: 400 });

  const listed = await listJobMeasurements(supabase, profile.company_id, jobId);
  if (listed.error) {
    if (isMissingMeasurementTable(listed.error)) {
      return NextResponse.json({
        measurements: [] as MeasurementView[],
        solarConfigured: solarConfigured(),
        missing: true,
        message: missingMeasurementMessage(),
        pricePerSquare: null,
        canSetPrice: profile.role === "company_admin",
      });
    }
    return NextResponse.json({ error: listed.error.message }, { status: 400 });
  }

  const pending = listed.measurements.filter((item) => item.status === "pending");
  for (const item of pending) {
    if (Date.now() - Date.parse(item.updatedAt) > 90_000) {
      after(() => completeSatelliteMeasurement({ supabase, companyId: profile.company_id, measurementId: item.id }));
    }
  }

  if (solarConfigured() && satelliteResultIsStale(listed.measurements)) {
    const previousReady = [...listed.measurements].reverse().find((item) => item.source === "satellite_ai" && item.status === "ready");
    const structures = (previousReady?.structures ?? [])
      .filter((item) => Number.isFinite(item.lat) && Number.isFinite(item.lng))
      .map((item) => ({
        id: item.id,
        name: item.name,
        lat: item.lat,
        lng: item.lng,
        isMain: item.isMain,
        included: item.included,
      }));
    const started = await startSatelliteMeasurement(supabase, {
      companyId: profile.company_id,
      jobId,
      refresh: true,
      reason: "recalc",
      structures: structures.length ? structures : undefined,
    });
    if (started.ok && started.started && started.row) {
      const measurementId = started.row.id;
      const companyId = profile.company_id;
      after(() => completeSatelliteMeasurement({ supabase, companyId, measurementId }));
      const previous = [...listed.measurements].reverse().find((item) => item.source === "satellite_ai");
      listed.measurements.push(viewFromRow(started.row, previous?.createdAt ?? null));
    }
  }

  const price = await pricePerSquareFor(supabase, profile.company_id);
  return NextResponse.json({
    measurements: listed.measurements,
    solarConfigured: solarConfigured(),
    missing: Boolean(price.error && isMissingMeasurementTable(price.error)),
    message: price.error && isMissingMeasurementTable(price.error) ? missingMeasurementMessage() : "",
    pricePerSquare: price.price,
    canSetPrice: profile.role === "company_admin",
  });
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const { profile, error: authError } = await loadProfileCompany(supabase);
  if (!profile) return NextResponse.json({ error: authError || "Unauthorized." }, { status: 401 });
  const body = (await request.json().catch(() => null)) as {
    jobId?: string;
    refresh?: boolean;
    reason?: string;
    structures?: Array<{
      id?: string;
      name?: string;
      lat?: number;
      lng?: number;
      isMain?: boolean;
      included?: boolean;
    }>;
  } | null;
  const jobId = typeof body?.jobId === "string" ? body.jobId.trim() : "";
  if (!jobId) return NextResponse.json({ error: "Pick a job." }, { status: 400 });

  const started = await startSatelliteMeasurement(supabase, {
    companyId: profile.company_id,
    jobId,
    refresh: body?.refresh === true,
    reason: body?.reason,
    structures: Array.isArray(body?.structures) ? body.structures as never : undefined,
  });
  if (!started.ok) {
    const missing = "missing" in started && Boolean(started.missing);
    return NextResponse.json({ error: started.error, missing }, { status: started.status });
  }
  if (started.started && started.row) {
    const measurementId = started.row.id;
    const companyId = profile.company_id;
    after(() => completeSatelliteMeasurement({ supabase, companyId, measurementId }));
  }
  const views = started.row ? [viewFromRow(started.row, null)] : [];
  return NextResponse.json({ ok: true, measurement: views[0] ?? null, skipped: "skipped" in started ? started.skipped : false });
}

export async function PATCH(request: Request) {
  const supabase = await createClient();
  const { profile, error: authError } = await loadProfileCompany(supabase);
  if (!profile) return NextResponse.json({ error: authError || "Unauthorized." }, { status: 401 });
  const body = (await request.json().catch(() => null)) as {
    measurementId?: string;
    wastePercent?: number;
    pricePerSquare?: number | null;
    adjustments?: MeasurementAdjustments;
  } | null;

  if (body && "pricePerSquare" in body) {
    if (profile.role !== "company_admin") {
      return NextResponse.json({ error: "Only a company admin can set the price per square." }, { status: 403 });
    }
    const price = body.pricePerSquare == null ? null : Number(body.pricePerSquare);
    if (price != null && (!Number.isFinite(price) || price < 0)) {
      return NextResponse.json({ error: "Enter a price per square." }, { status: 400 });
    }
    const { error } = await supabase.from("company_measure_settings").upsert({
      company_id: profile.company_id,
      price_per_square: price,
      updated_at: new Date().toISOString(),
    });
    if (error) {
      if (isMissingMeasurementTable(error)) {
        return NextResponse.json({ error: missingMeasurementMessage() }, { status: 400 });
      }
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
  }

  const measurementId = typeof body?.measurementId === "string" ? body.measurementId.trim() : "";
  if (!measurementId) {
    return NextResponse.json({ ok: true, pricePerSquare: body?.pricePerSquare ?? null });
  }
  const patch: MeasurementAdjustments = { ...(body?.adjustments ?? {}) };
  if (body?.wastePercent != null && Number.isFinite(Number(body.wastePercent))) {
    patch.wastePercent = Number(body.wastePercent);
  }
  const adjusted = await adjustMeasurement(supabase, { companyId: profile.company_id, measurementId, patch });
  if (!adjusted.ok) return NextResponse.json({ error: adjusted.error }, { status: 400 });
  return NextResponse.json({ ok: true, roof: adjusted.roof });
}
