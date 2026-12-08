import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { parseEagleviewMeasurements } from "@/lib/eagleview";
import { measurementsFromRoofDrawing } from "@/lib/roof-measure-apply";
import { parseRoofDrawing } from "@/lib/roof-measure";
import { approvalHints, latestFacts, summarizeScopeAnalytics, type AnalyticsFact } from "./analytics.ts";
import { applyAcceptedAccessories, parseAccessoryEstimate, type AccessoryCount } from "./accessories.ts";
import { compareScope, gapSummary, reconcileRevision, sanitizeJustification } from "./diff.ts";
import { isMissingScopeTable, missingScopeSchemaMessage, rowsOf, scopeDb, type QueryError } from "./db.ts";
import { buildShouldBeScope, defaultScopeRules, emptyMeasurements, parseScopeRules } from "./rules.ts";
import { measurementsFromReportNumbers } from "./accessories.ts";
import type { CarrierScopeLine, ScopeGap, ScopeMeasurementInput, ScopeRule } from "./types.ts";
import { assertScopeReviewDownloadOnly } from "./no-send.ts";

export type StoredVersion = {
  id: string;
  versionNumber: number;
  fileName: string;
  source: string;
  parsedWith: string;
  createdAt: string;
  lines: CarrierScopeLine[];
  totals: Record<string, unknown>;
};

export type StoredReview = {
  id: string;
  versionId: string;
  priorVersionId: string | null;
  reportLabel: string;
  measurements: ScopeMeasurementInput;
  summary: ReturnType<typeof gapSummary>;
  createdAt: string;
};

export type JobScopeState = {
  photoAnalysisEnabled: boolean;
  rules: ScopeRule[];
  versions: StoredVersion[];
  review: StoredReview | null;
  items: ScopeGap[];
  accessories: {
    id: string;
    status: "draft" | "accepted";
    source: "ai" | "user";
    counts: AccessoryCount[];
    photoIds: string[];
    note: string;
  } | null;
  hints: ReturnType<typeof approvalHints>;
};

function text(value: unknown) {
  return typeof value === "string" ? value : "";
}

function num(value: unknown, fallback = 0) {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() && Number.isFinite(Number(value))) return Number(value);
  return fallback;
}

function numOrNull(value: unknown) {
  if (value == null || value === "") return null;
  const amount = num(value, Number.NaN);
  return Number.isFinite(amount) ? amount : null;
}

function fail(error: QueryError): never {
  if (isMissingScopeTable(error)) throw new Error(missingScopeSchemaMessage());
  throw new Error(error?.message || "Could not save the scope review.");
}

function ruleLabels() {
  return new Map(defaultScopeRules().map((rule) => [rule.key, rule.label]));
}

export async function loadRules(supabase: SupabaseClient<Database>, companyId: string) {
  assertScopeReviewDownloadOnly();
  const db = scopeDb(supabase);
  const { data, error } = await db.from("company_scope_rules").select("*").eq("company_id", companyId).maybeSingle();
  if (error) fail(error);
  return {
    rules: parseScopeRules(data?.rules),
    photoAnalysisEnabled: data?.photo_analysis_enabled === true,
  };
}

export async function saveRules(
  supabase: SupabaseClient<Database>,
  companyId: string,
  rules: unknown,
  photoAnalysisEnabled: boolean,
) {
  const db = scopeDb(supabase);
  const parsed = parseScopeRules(rules);
  const { error } = await db
    .from("company_scope_rules")
    .upsert(
      {
        company_id: companyId,
        rules: parsed,
        photo_analysis_enabled: photoAnalysisEnabled,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "company_id" },
    );
  if (error) fail(error);
  return { rules: parsed, photoAnalysisEnabled };
}

function mapVersion(row: Record<string, unknown>): StoredVersion {
  return {
    id: text(row.id),
    versionNumber: num(row.version_number),
    fileName: text(row.file_name),
    source: text(row.source),
    parsedWith: text(row.parsed_with),
    createdAt: text(row.created_at),
    lines: Array.isArray(row.lines) ? (row.lines as CarrierScopeLine[]) : [],
    totals: row.totals && typeof row.totals === "object" ? (row.totals as Record<string, unknown>) : {},
  };
}

function mapItem(row: Record<string, unknown>): ScopeGap {
  const citation = row.citation && typeof row.citation === "object" ? (row.citation as ScopeGap["citation"]) : { kind: "company" as const, source: "", text: "" };
  const flag = text(row.flag);
  const status = text(row.status);
  const origin = text(row.justification_origin);
  const match = text(row.photo_match);
  const source = text(row.price_source);
  return {
    id: text(row.id),
    ruleKey: text(row.rule_key) as ScopeGap["ruleKey"],
    lineType: text(row.line_type) || text(row.rule_key),
    code: text(row.code),
    description: text(row.description),
    unit: text(row.unit),
    shouldQty: num(row.should_qty),
    carrierQty: num(row.carrier_qty),
    requestedQty: num(row.requested_qty),
    approvedQty: num(row.approved_qty),
    unitPrice: numOrNull(row.unit_price),
    priceSource: source === "carrier" || source === "company" ? source : "blank",
    carrierMaterial: text(row.carrier_material),
    expectedMaterial: text(row.expected_material),
    flag: flag === "short" || flag === "wrong_material" || flag === "ok" ? flag : "missing",
    included: row.included !== false && status !== "excluded",
    status: status === "partial" || status === "approved" || status === "excluded" ? status : "outstanding",
    justification: text(row.justification),
    justificationOrigin: origin === "ai" || origin === "edited" ? origin : "template",
    citation,
    measurementLabel: text(row.measurement_label),
    measurementDetail: text(row.measurement_detail),
    photoIds: Array.isArray(row.photo_ids) ? row.photo_ids.filter((id): id is string => typeof id === "string") : [],
    photoMatch: match === "suggested" || match === "confirmed" ? match : "none",
    requestedAmount: numOrNull(row.requested_amount),
    approvedAmount: numOrNull(row.approved_amount),
    recoveredAmount: num(row.recovered_amount),
  };
}

function itemRow(companyId: string, jobId: string, reviewId: string, item: ScopeGap, who: { carrier: string; adjuster: string; rep: string; repId: string }) {
  return {
    id: item.id,
    company_id: companyId,
    job_id: jobId,
    review_id: reviewId,
    rule_key: item.ruleKey,
    line_type: item.lineType,
    code: item.code,
    description: item.description,
    unit: item.unit,
    should_qty: item.shouldQty,
    carrier_qty: item.carrierQty,
    requested_qty: item.requestedQty,
    approved_qty: item.approvedQty,
    unit_price: item.unitPrice,
    price_source: item.priceSource,
    carrier_material: item.carrierMaterial,
    expected_material: item.expectedMaterial,
    flag: item.flag,
    included: item.included && item.status !== "excluded",
    status: item.status,
    justification: item.justification,
    justification_origin: item.justificationOrigin,
    citation: item.citation,
    measurement_label: item.measurementLabel,
    measurement_detail: item.measurementDetail,
    photo_ids: item.photoIds,
    photo_match: item.photoMatch,
    requested_amount: item.requestedAmount,
    approved_amount: item.approvedAmount,
    recovered_amount: item.recoveredAmount,
    carrier: who.carrier,
    adjuster_name: who.adjuster,
    rep_name: who.rep,
    rep_id: who.repId,
    updated_at: new Date().toISOString(),
  };
}

async function insertItems(
  supabase: SupabaseClient<Database>,
  companyId: string,
  jobId: string,
  reviewId: string,
  items: ScopeGap[],
  who: { carrier: string; adjuster: string; rep: string; repId: string },
) {
  if (!items.length) return;
  const db = scopeDb(supabase);
  const { error } = await db.from("insurance_supplement_items").insert(items.map((item) => itemRow(companyId, jobId, reviewId, item, who)));
  if (error) fail(error);
}

export async function loadJobScope(supabase: SupabaseClient<Database>, companyId: string, jobId: string, carrier = ""): Promise<JobScopeState> {
  const db = scopeDb(supabase);
  const rules = await loadRules(supabase, companyId);
  const versionsResult = await rowsOf(
    db.from("insurance_scope_versions").select("*").eq("company_id", companyId).eq("job_id", jobId).order("version_number", { ascending: false }),
  );
  if (versionsResult.error) fail(versionsResult.error);
  const versions = versionsResult.data.map(mapVersion);
  const reviewResult = await rowsOf(
    db.from("insurance_scope_reviews").select("*").eq("company_id", companyId).eq("job_id", jobId).order("created_at", { ascending: false }).limit(1),
  );
  if (reviewResult.error) fail(reviewResult.error);
  const reviewRow = reviewResult.data[0];
  let review: StoredReview | null = null;
  let items: ScopeGap[] = [];
  if (reviewRow) {
    const measurements = emptyMeasurements(
      reviewRow.measurements && typeof reviewRow.measurements === "object" ? (reviewRow.measurements as Partial<ScopeMeasurementInput>) : {},
    );
    review = {
      id: text(reviewRow.id),
      versionId: text(reviewRow.version_id),
      priorVersionId: text(reviewRow.prior_version_id) || null,
      reportLabel: text(reviewRow.report_label),
      measurements,
      summary: gapSummary([]),
      createdAt: text(reviewRow.created_at),
    };
    const itemResult = await rowsOf(db.from("insurance_supplement_items").select("*").eq("review_id", review.id).order("created_at", { ascending: true }));
    if (itemResult.error) fail(itemResult.error);
    items = itemResult.data.map(mapItem);
    review.summary = gapSummary(items);
  }
  const accessoryResult = await rowsOf(
    db.from("roof_accessory_counts").select("*").eq("company_id", companyId).eq("job_id", jobId).order("created_at", { ascending: false }).limit(1),
  );
  if (accessoryResult.error) fail(accessoryResult.error);
  const accessoryRow = accessoryResult.data[0];
  const accessories = accessoryRow
    ? {
        id: text(accessoryRow.id),
        status: accessoryRow.status === "accepted" ? "accepted" as const : "draft" as const,
        source: accessoryRow.source === "user" ? "user" as const : "ai" as const,
        counts: parseAccessoryEstimate(accessoryRow.counts),
        photoIds: Array.isArray(accessoryRow.photo_ids) ? accessoryRow.photo_ids.filter((id): id is string => typeof id === "string") : [],
        note: text(accessoryRow.note),
      }
    : null;
  const hints = carrier.trim() ? (await analyticsFacts(supabase, companyId)).filter((fact) => fact.jobId !== jobId) : [];
  return {
    photoAnalysisEnabled: rules.photoAnalysisEnabled,
    rules: rules.rules,
    versions,
    review,
    items,
    accessories,
    hints: approvalHints(latestFacts(hints), carrier),
  };
}

export async function insertScopeVersion(
  supabase: SupabaseClient<Database>,
  input: {
    companyId: string;
    jobId: string;
    fileName: string;
    source: "pdf" | "csv" | "manual" | "ai";
    lines: CarrierScopeLine[];
    totals: Record<string, unknown>;
    parsedWith: string;
  },
) {
  const db = scopeDb(supabase);
  const existing = await rowsOf(
    db.from("insurance_scope_versions").select("id,version_number,lines").eq("company_id", input.companyId).eq("job_id", input.jobId).order("version_number", { ascending: false }).limit(1),
  );
  if (existing.error) fail(existing.error);
  const previous = existing.data[0];
  const versionNumber = num(previous?.version_number) + 1;
  const { data, error } = await db
    .from("insurance_scope_versions")
    .insert({
      company_id: input.companyId,
      job_id: input.jobId,
      version_number: versionNumber,
      file_name: input.fileName,
      source: input.source,
      lines: input.lines,
      totals: input.totals,
      parsed_with: input.parsedWith,
    })
    .select("*")
    .single();
  if (error || !data) fail(error);
  const version = mapVersion(data);
  const reconciled = previous ? await reconcileOntoVersion(supabase, input.companyId, input.jobId, version, mapVersion({ ...previous, lines: previous.lines })) : null;
  return { version, reconciled };
}

async function reconcileOntoVersion(
  supabase: SupabaseClient<Database>,
  companyId: string,
  jobId: string,
  version: StoredVersion,
  previous: StoredVersion,
) {
  const db = scopeDb(supabase);
  const reviews = await rowsOf(
    db.from("insurance_scope_reviews").select("*").eq("company_id", companyId).eq("job_id", jobId).order("created_at", { ascending: false }).limit(1),
  );
  if (reviews.error) fail(reviews.error);
  const prior = reviews.data[0];
  if (!prior) return null;
  const priorItems = await rowsOf(db.from("insurance_supplement_items").select("*").eq("review_id", text(prior.id)));
  if (priorItems.error) fail(priorItems.error);
  const rules = (await loadRules(supabase, companyId)).rules;
  const items = reconcileRevision({
    items: priorItems.data.map(mapItem),
    previousLines: Array.isArray(previous.lines) ? previous.lines : [],
    nextLines: version.lines,
    rules,
  }).map((item) => ({ ...item, id: crypto.randomUUID() }));
  const who = {
    carrier: text(priorItems.data[0]?.carrier),
    adjuster: text(priorItems.data[0]?.adjuster_name),
    rep: text(priorItems.data[0]?.rep_name),
    repId: text(priorItems.data[0]?.rep_id),
  };
  return saveReview(supabase, {
    companyId,
    jobId,
    versionId: version.id,
    priorVersionId: text(prior.version_id) || previous.id,
    measurements: emptyMeasurements(prior.measurements && typeof prior.measurements === "object" ? (prior.measurements as Partial<ScopeMeasurementInput>) : {}),
    reportLabel: text(prior.report_label),
    items,
    who,
  });
}

async function saveReview(
  supabase: SupabaseClient<Database>,
  input: {
    companyId: string;
    jobId: string;
    versionId: string;
    priorVersionId: string | null;
    measurements: ScopeMeasurementInput;
    reportLabel: string;
    items: ScopeGap[];
    who: { carrier: string; adjuster: string; rep: string; repId: string };
  },
) {
  const db = scopeDb(supabase);
  const summary = gapSummary(input.items);
  const { data, error } = await db
    .from("insurance_scope_reviews")
    .insert({
      company_id: input.companyId,
      job_id: input.jobId,
      version_id: input.versionId,
      prior_version_id: input.priorVersionId,
      measurements: input.measurements,
      report_label: input.reportLabel,
      summary,
    })
    .select("*")
    .single();
  if (error || !data) fail(error);
  await insertItems(supabase, input.companyId, input.jobId, text(data.id), input.items, input.who);
  return { reviewId: text(data.id), summary };
}

export async function replaceVersionLines(
  supabase: SupabaseClient<Database>,
  companyId: string,
  versionId: string,
  lines: CarrierScopeLine[],
) {
  const db = scopeDb(supabase);
  const { error } = await db
    .from("insurance_scope_versions")
    .update({ lines, source: "manual" })
    .eq("id", versionId)
    .eq("company_id", companyId);
  if (error) fail(error);
}

export async function measurementInputForJob(
  supabase: SupabaseClient<Database>,
  companyId: string,
  jobId: string,
  extras: { stories: number; tearOffLayers: number },
) {
  const db = scopeDb(supabase);
  const orders = await rowsOf(
    db
      .from("eagleview_orders")
      .select("id,status,total_squares,waste_percent,pitch_summary,measurements,updated_at")
      .eq("company_id", companyId)
      .eq("job_id", jobId)
      .order("updated_at", { ascending: false })
      .limit(5),
  );
  if (orders.error) fail(orders.error);
  const order = orders.data.find((row) => row.status === "ready" || num(row.total_squares) > 0);
  let measured = emptyMeasurements();
  if (order) {
    const parsed = parseEagleviewMeasurements(order.measurements);
    measured = measurementsFromReportNumbers({
      totalSquares: parsed.totalSquares ?? numOrNull(order.total_squares),
      suggestedSquares: parsed.suggestedSquares,
      totalAreaSqFt: parsed.totalAreaSqFt,
      wastePercent: parsed.wastePercent ?? numOrNull(order.waste_percent),
      pitchSummary: parsed.pitchSummary || text(order.pitch_summary),
      ridgesLf: parsed.ridgesLf,
      hipsLf: parsed.hipsLf,
      valleysLf: parsed.valleysLf,
      eavesLf: parsed.eavesLf,
      rakesLf: parsed.rakesLf,
      dripEdgeLf: parsed.dripEdgeLf,
      flashingLf: parsed.flashingLf,
      stepFlashingLf: parsed.stepFlashingLf,
      reportLabel: `EagleView report ${text(order.id)}`,
    });
  } else {
    const { data, error } = await db.from("roof_reports").select("*").eq("company_id", companyId).eq("job_id", jobId).maybeSingle();
    if (error) fail(error);
    if (data && num(data.feet_per_pixel) > 0) {
      const drawing = parseRoofDrawing({
        points: data.points,
        edges: data.edges,
        facets: data.facets,
        feetPerPixel: num(data.feet_per_pixel),
        wastePercent: num(data.waste_percent, 15),
      });
      const fromDrawing = measurementsFromRoofDrawing(drawing);
      if ((fromDrawing.totalSquares ?? 0) > 0) {
        measured = measurementsFromReportNumbers({
          ...fromDrawing,
          reportLabel: "In-house roof measurement",
        });
      }
    }
  }
  measured = { ...measured, stories: extras.stories, tearOffLayers: extras.tearOffLayers };
  const state = await loadJobScope(supabase, companyId, jobId);
  if (state.accessories?.status === "accepted") {
    measured = applyAcceptedAccessories(measured, state.accessories.counts, state.accessories.source === "user" ? "user" : "ai_accepted");
  }
  return measured;
}

export async function buildAndSaveReview(
  supabase: SupabaseClient<Database>,
  input: {
    companyId: string;
    jobId: string;
    versionId: string;
    stories: number;
    tearOffLayers: number;
    carrier: string;
    adjuster: string;
    rep: string;
    repId: string;
  },
) {
  const db = scopeDb(supabase);
  const { data: version, error } = await db
    .from("insurance_scope_versions")
    .select("*")
    .eq("id", input.versionId)
    .eq("company_id", input.companyId)
    .eq("job_id", input.jobId)
    .maybeSingle();
  if (error) fail(error);
  if (!version) throw new Error("Upload a carrier scope before building the comparison.");
  const rules = (await loadRules(supabase, input.companyId)).rules;
  const measurements = await measurementInputForJob(supabase, input.companyId, input.jobId, {
    stories: input.stories,
    tearOffLayers: input.tearOffLayers,
  });
  if (measurements.squares <= 0 && measurements.eaveLf <= 0) {
    throw new Error("This job has no roof measurements yet. Add an EagleView report or an in-house measurement, then build the comparison.");
  }
  const shouldBe = buildShouldBeScope(measurements, rules);
  const lines = Array.isArray(version.lines) ? (version.lines as CarrierScopeLine[]) : [];
  const items = compareScope({ shouldBe, carrierLines: lines }).map((item) => ({ ...item, id: crypto.randomUUID() }));
  return saveReview(supabase, {
    companyId: input.companyId,
    jobId: input.jobId,
    versionId: input.versionId,
    priorVersionId: null,
    measurements,
    reportLabel: measurements.reportLabel,
    items,
    who: { carrier: input.carrier, adjuster: input.adjuster, rep: input.rep, repId: input.repId },
  });
}

export async function updateScopeItems(
  supabase: SupabaseClient<Database>,
  companyId: string,
  updates: Array<{
    id: string;
    included?: boolean;
    requestedQty?: number;
    justification?: string;
    photoIds?: string[];
    photoMatch?: ScopeGap["photoMatch"];
  }>,
) {
  const db = scopeDb(supabase);
  for (const update of updates) {
    const { data, error } = await db.from("insurance_supplement_items").select("*").eq("id", update.id).eq("company_id", companyId).maybeSingle();
    if (error) fail(error);
    if (!data) continue;
    const current = mapItem(data);
    const requestedQty = update.requestedQty != null && Number.isFinite(update.requestedQty) ? Math.max(0, update.requestedQty) : current.requestedQty;
    const included = update.included ?? current.included;
    let status = current.status;
    if (!included) status = "excluded";
    else if (status === "excluded") status = "outstanding";
    const justification = update.justification != null ? update.justification : current.justification;
    const origin = update.justification != null && update.justification.trim() !== current.justification.trim() ? "edited" : current.justificationOrigin;
    const amount = current.unit === "%" || current.unitPrice == null ? current.requestedAmount : Math.round(requestedQty * current.unitPrice * 100) / 100;
    const { error: updateError } = await db
      .from("insurance_supplement_items")
      .update({
        included,
        status,
        requested_qty: requestedQty,
        requested_amount: included ? amount : 0,
        justification,
        justification_origin: origin,
        photo_ids: update.photoIds ?? current.photoIds,
        photo_match: update.photoMatch ?? current.photoMatch,
        updated_at: new Date().toISOString(),
      })
      .eq("id", update.id)
      .eq("company_id", companyId);
    if (updateError) fail(updateError);
  }
}

export async function applyMatchSuggestions(
  supabase: SupabaseClient<Database>,
  companyId: string,
  suggestions: Array<{ itemId: string; photoIds: string[] }>,
) {
  const db = scopeDb(supabase);
  for (const suggestion of suggestions) {
    const { data } = await db.from("insurance_supplement_items").select("photo_match").eq("id", suggestion.itemId).eq("company_id", companyId).maybeSingle();
    if (data?.photo_match === "confirmed") continue;
    const { error } = await db
      .from("insurance_supplement_items")
      .update({
        photo_ids: suggestion.photoIds,
        photo_match: suggestion.photoIds.length ? "suggested" : "none",
        updated_at: new Date().toISOString(),
      })
      .eq("id", suggestion.itemId)
      .eq("company_id", companyId);
    if (error) fail(error);
  }
}

export async function applyJustifications(
  supabase: SupabaseClient<Database>,
  companyId: string,
  drafts: Array<{ id: string; text: string }>,
  origin: "ai" | "template",
) {
  const db = scopeDb(supabase);
  for (const draft of drafts) {
    const textBody = sanitizeJustification(draft.text);
    if (!textBody) continue;
    const { data } = await db.from("insurance_supplement_items").select("justification_origin").eq("id", draft.id).eq("company_id", companyId).maybeSingle();
    if (data?.justification_origin === "edited") continue;
    const { error } = await db
      .from("insurance_supplement_items")
      .update({ justification: textBody, justification_origin: origin, updated_at: new Date().toISOString() })
      .eq("id", draft.id)
      .eq("company_id", companyId);
    if (error) fail(error);
  }
}

async function analyticsFacts(supabase: SupabaseClient<Database>, companyId: string): Promise<AnalyticsFact[]> {
  const db = scopeDb(supabase);
  const reviews = await rowsOf(
    db.from("insurance_scope_reviews").select("id,job_id,prior_version_id,created_at").eq("company_id", companyId).order("created_at", { ascending: false }).limit(2000),
  );
  if (reviews.error) fail(reviews.error);
  const prior = new Map(reviews.data.map((row) => [text(row.id), Boolean(text(row.prior_version_id))]));
  const items = await rowsOf(
    db.from("insurance_supplement_items").select("*").eq("company_id", companyId).order("created_at", { ascending: false }).limit(5000),
  );
  if (items.error) fail(items.error);
  const labels = ruleLabels();
  return items.data.map((row) => {
    const item = mapItem(row);
    return {
      jobId: text(row.job_id),
      carrier: text(row.carrier),
      adjuster: text(row.adjuster_name),
      rep: text(row.rep_name),
      lineType: item.lineType,
      lineLabel: labels.get(item.ruleKey) || item.description || item.lineType,
      included: item.included,
      status: item.status,
      decided: prior.get(text(row.review_id)) === true,
      requestedAmount: item.requestedAmount,
      approvedAmount: item.approvedAmount,
      recoveredAmount: item.recoveredAmount,
    };
  });
}

export async function loadAnalytics(supabase: SupabaseClient<Database>, companyId: string) {
  const facts = latestFacts(await analyticsFacts(supabase, companyId));
  return summarizeScopeAnalytics(facts);
}

export async function loadPhotoRecords(supabase: SupabaseClient<Database>, companyId: string, jobId: string) {
  const db = scopeDb(supabase);
  const photos = await rowsOf(
    db.from("job_photos").select("id,caption,notes,image_url,deleted_at").eq("company_id", companyId).eq("job_id", jobId).limit(400),
  );
  if (photos.error) fail(photos.error);
  const analyses = await rowsOf(db.from("job_photo_analyses").select("*").eq("company_id", companyId).eq("job_id", jobId));
  if (analyses.error && !isMissingScopeTable(analyses.error)) fail(analyses.error);
  return {
    photos: photos.data.filter((row) => !text(row.deleted_at)),
    analyses: analyses.error ? [] : analyses.data,
  };
}
