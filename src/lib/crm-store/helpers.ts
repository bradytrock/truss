import { toast } from "sonner";
import {
  isTransientRequestError
} from "@/lib/supabase/load-book";
import type { Database } from "@/lib/supabase/database.types";
import { isMissingEstimateWriter, missingEstimateWriterMessage, isMissingEstimatePackages, missingEstimatePackagesMessage, isMissingEstimateLumpSum, missingEstimateLumpSumMessage, isMissingEstimateMargin, missingEstimateMarginMessage, isMissingDiscountDescription, missingDiscountDescriptionMessage, isMissingShareToken, isMissingInvoiceTermsColumn, missingDocumentTermsMessage, isMissingSecondSigner, missingSecondSignerMessage, isUuidSyntaxError, looksLikeUuid, actorUuid, isMissingSignerLinks, isMissingCatalogMargin, missingCatalogMarginMessage, isMissingCatalogDescription, missingCatalogDescriptionMessage, isMissingPriceLists, missingPriceListsMessage, isMissingEstimateContractType, isMissingInvoiceContractType, isMissingInvoiceContractTypes, missingContractTypesMessage, missingInvoiceContractTypesMessage } from "@/lib/supabase/schema-errors";
import { insertJobWithFallbacks } from "@/lib/supabase/job-insert";
import { fillJobRecord, jobsFromOpenLeads, parseLocation, duplicateLeadJobs, jobInsertPayload, leadOverviewBackfill } from "@/lib/job-record";
import {
  DEFAULT_INVOICE_TERMS, lockedTermsChanged, mergePaymentTerms, resolveInvoiceTerms
} from "@/lib/document-terms";
import {
  invoiceContractTypesFromCompany,
  suggestInvoiceContract
} from "@/lib/contract-types";
import {
  normalizeSeatEmail
} from "@/lib/accounts";
import { createClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { findStaffForProfile } from "@/lib/seats";
import {
  jobPatch, mapCatalogItem, mapStaff
} from "@/lib/supabase/mappers";
import {
  NORTHLINE_COMPANY, initialsFromName, type CatalogItem, type CompanySettings, type CrmState,
  type CurrentUser, type Job, type Opportunity, type ScheduleEvent,
  type SeatRole,
  type StaffMember
} from "@/lib/types";
import {
  existingRecordCodes, nextJobCode
} from "@/lib/job-code";
import { parsePageTemplate } from "@/lib/photo-report";
import {
  memberTeamIds,
  normalizeTeamIds
} from "@/lib/teams";

export function loadErrorMessage(error: unknown) {
  const raw =
    error instanceof Error
      ? error.message
      : error && typeof error === "object" && "message" in error && typeof (error as { message?: unknown }).message === "string"
        ? (error as { message: string }).message
        : "";
  if (raw.trim() && !isTransientRequestError({ message: raw })) return raw;
  return "Could not load the book of work. Check the connection and try again.";
}

export function uiBook(state: CrmState): CrmState {
  return {
    ...state,
    photoReports: state.photoReports.map((report) => ({
      ...report,
      template: parsePageTemplate(report.template),
      shareToken: report.shareToken ?? "",
    })),
  };
}

export const emptyState: CrmState = {
  staff: [],
  teams: [],
  googleLocations: [],
  clients: [],
  contacts: [],
  opportunities: [],
  jobs: [],
  activities: [],
  tasks: [],
  priceLists: [],
  catalog: [],
  estimates: [],
  estimateLines: [],
  estimateSignatureEvents: [],
  estimateTemplates: [],
  estimateTemplateLines: [],
  invoices: [],
  invoiceLines: [],
  payments: [],
  events: [],
  photos: [],
  photoAuditEvents: [],
  companyAuditEvents: [],
  jobFiles: [],
  estimateFiles: [],
  invoiceFiles: [],
  companyFiles: [],
  photoReports: [],
  expenses: [],
  forecastedExpenses: [],
  expenseCategories: [],
  chartAccounts: [],
  jobInsurance: [],
  jobPayAtClose: [],
  jobLiens: [],
  lienWaivers: [],
  commissionCloseouts: [],
  refundRequests: [],
  changeOrders: [],
  changeOrderLines: [],
  materialOrders: [],
  materialOrderLines: [],
  materialOrderTemplates: [],
  materialOrderTemplateLines: [],
  qbVendors: [],
  vendorProfiles: [],
  vendorFeedback: [],
  vendorPrices: [],
  qbReviewComments: [],
  calendarAccounts: [],
  calendarShares: [],
  gmailAccounts: [],
  gmailMessages: [],
  trainingProgress: [],
  trainingBulletins: [],
  messages: [],
  companyProfiles: [],
  messageThreadMembers: [],
  messageThreadOpens: [],
  returningClientLeads: [],
  eagleviewOrders: [],
  automations: [],
  automationRuns: [],
  automationTemplates: [],
};

export function userFromStaff(
  staff: StaffMember,
  extras: { id: string; companyId: string; company: string }
): CurrentUser {
  return {
    id: extras.id,
    companyId: extras.companyId,
    staffId: staff.id,
    name: staff.name,
    title: staff.title,
    company: extras.company,
    initials: staff.initials || initialsFromName(staff.name),
    role: staff.role,
    teamId: staff.teamId,
    teamIds: memberTeamIds(staff),
  };
}

export const guestUser: CurrentUser = {
  id: "",
  companyId: "",
  staffId: "",
  name: "Guest",
  title: "",
  company: "Truss",
  initials: "TR",
  role: "project_manager",
  teamId: null,
};

export const DEMO_STAFF_KEY = "truss.demoStaffId";

export const COMPANY_SETTINGS_KEY = "truss.companySettings";

export function allocateCode(
  creatorName: string,
  jobs: Job[],
  opportunities: Opportunity[],
  inherit?: string,
) {
  if (inherit) return inherit;
  return nextJobCode(creatorName, new Date(), existingRecordCodes([...jobs, ...opportunities]));
}

export function readLocalCompany(): CompanySettings {
  try {
    const raw = window.localStorage.getItem(COMPANY_SETTINGS_KEY);
    if (!raw) return structuredClone(NORTHLINE_COMPANY);
    const parsed = JSON.parse(raw) as Partial<CompanySettings>;
    return {
      ...NORTHLINE_COMPANY,
      ...parsed,
      name: parsed.name?.trim() || NORTHLINE_COMPANY.name,
    };
  } catch {
    return structuredClone(NORTHLINE_COMPANY);
  }
}

export function writeLocalCompany(settings: CompanySettings) {
  try {
    window.localStorage.setItem(COMPANY_SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // ignore quota / private mode
  }
}

export function requireClient() {
  if (!isSupabaseConfigured()) {
    toast.message("Connect a Supabase project first, then sign in.");
    return null;
  }
  return createClient();
}

export function scheduleEventWrite(event: Omit<ScheduleEvent, "id">) {
  return {
    title: event.title,
    kind: event.kind,
    starts_at: event.startsAt,
    ends_at: event.endsAt,
    location: event.location,
    assignee: event.assignee,
    assignee_staff_id: event.assigneeStaffId ?? null,
    team_id: event.teamId ?? null,
    opportunity_id: event.opportunityId,
    job_id: event.jobId,
    client_id: event.clientId,
    notes: event.notes,
    guest_emails: event.guestEmails ?? [],
    google_event_id: event.googleEventId ?? "",
    google_organizer_staff_id: event.googleOrganizerStaffId ?? null,
    reminder_hours_before: event.reminderHoursBefore ?? 24,
    customer_reminded_at: event.customerRemindedAt ?? null,
    sync_to_google: event.syncToGoogle ?? false,
  };
}

export function withGuestFields(mapped: ScheduleEvent, source: Omit<ScheduleEvent, "id">): ScheduleEvent {
  return {
    ...mapped,
    guestEmails: mapped.guestEmails?.length ? mapped.guestEmails : (source.guestEmails ?? []),
    googleEventId: mapped.googleEventId || source.googleEventId || "",
    googleOrganizerStaffId: mapped.googleOrganizerStaffId ?? source.googleOrganizerStaffId ?? null,
  };
}

export function scheduleEventWriteWithoutGuests(event: Omit<ScheduleEvent, "id">) {
  const row = scheduleEventWrite(event);
  return {
    title: row.title,
    kind: row.kind,
    starts_at: row.starts_at,
    ends_at: row.ends_at,
    location: row.location,
    assignee: row.assignee,
    opportunity_id: row.opportunity_id,
    job_id: row.job_id,
    client_id: row.client_id,
    notes: row.notes,
  };
}

export function scheduleEventWriteCore(event: Omit<ScheduleEvent, "id">) {
  const row = scheduleEventWrite(event);
  return {
    title: row.title,
    kind: row.kind,
    starts_at: row.starts_at,
    ends_at: row.ends_at,
    location: row.location,
    assignee: row.assignee,
    opportunity_id: row.opportunity_id,
    job_id: row.job_id,
    client_id: row.client_id,
    notes: row.notes,
    guest_emails: row.guest_emails,
    google_event_id: row.google_event_id,
    google_organizer_staff_id: row.google_organizer_staff_id,
  };
}

export function withoutAssigneeSignatureColumns(row: Database["public"]["Tables"]["estimates"]["Update"]) {
  const rest = { ...row };
  delete rest.owner_signed_image;
  delete rest.owner_signed_staff_id;
  delete rest.owner_signed_title;
  return rest;
}

export function maybeClient() {
  if (!isSupabaseConfigured()) return null;
  return createClient();
}

export type EstimateInsert = Database["public"]["Tables"]["estimates"]["Insert"];

/** Insert an estimate, dropping columns a database that is behind the app does not have yet. */
export async function insertEstimateRow(supabase: ReturnType<typeof createClient>, payload: EstimateInsert) {
  let { data, error } = await supabase.from("estimates").insert(payload).select("*").single();
  if (error && (isMissingSecondSigner(error) || isMissingSignerLinks(error))) {
    const {
      second_contact_id: _secondContact,
      second_share_token: _secondShare,
      ...withoutSecond
    } = payload;
    const retry = await supabase.from("estimates").insert(withoutSecond).select("*").single();
    data = retry.data;
    error = retry.error;
    if (!error && data) toast.message(missingSecondSignerMessage());
  }
  if (error && isMissingEstimatePackages(error)) {
    const { package_mode: _mode, selected_package: _pkg, ...withoutPackages } = payload;
    const retry = await supabase.from("estimates").insert(withoutPackages).select("*").single();
    data = retry.data;
    error = retry.error;
    if (!error && data) toast.message(missingEstimatePackagesMessage());
  }
  if (error && isMissingEstimateMargin(error)) {
    const { margin_percent: _margin, ...withoutMargin } = payload;
    const retry = await supabase.from("estimates").insert(withoutMargin).select("*").single();
    data = retry.data;
    error = retry.error;
    if (!error && data) toast.message(missingEstimateMarginMessage());
  }
  if (error && isMissingDiscountDescription(error)) {
    const { discount_description: _desc, ...withoutDesc } = payload;
    const retry = await supabase.from("estimates").insert(withoutDesc).select("*").single();
    data = retry.data;
    error = retry.error;
    if (!error && data) toast.message(missingDiscountDescriptionMessage());
  }
  if (error && isMissingEstimateLumpSum(error)) {
    const { subtotal_override: _override, hide_line_prices: _hide, ...withoutLump } = payload;
    const retry = await supabase.from("estimates").insert(withoutLump).select("*").single();
    data = retry.data;
    error = retry.error;
    if (!error && data) toast.message(missingEstimateLumpSumMessage());
  }
  if (error && isMissingEstimateContractType(error)) {
    const { contract_type_id: _contractType, ...withoutContract } = payload;
    const retry = await supabase.from("estimates").insert(withoutContract).select("*").single();
    data = retry.data;
    error = retry.error;
    if (!error && data) toast.message(missingContractTypesMessage());
  }
  if (error && isMissingEstimateWriter(error)) {
    const retry = await supabase
      .from("estimates")
      .insert({
        company_id: payload.company_id,
        number: payload.number,
        name: payload.name,
        client_id: payload.client_id,
        opportunity_id: payload.opportunity_id,
        job_id: payload.job_id,
        notes: payload.notes,
        valid_until: payload.valid_until,
      })
      .select("*")
      .single();
    data = retry.data;
    error = retry.error;
    if (!error && data) toast.message(missingEstimateWriterMessage());
  }
  return { data, error };
}

export type CatalogInsertRow = Database["public"]["Tables"]["catalog_items"]["Insert"];

export async function insertCatalogRows(
  supabase: ReturnType<typeof createClient>,
  rows: CatalogInsertRow[],
) {
  if (rows.length === 0) return [] as CatalogItem[];
  const attempts: Array<{
    rows: CatalogInsertRow[];
    missingMargin?: boolean;
    missingLists?: boolean;
    missingDescription?: boolean;
  }> = [
    { rows },
    {
      rows: rows.map(({ description: _description, ...row }) => row),
      missingDescription: true,
    },
    {
      rows: rows.map(({ margin_percent: _margin, ...row }) => row),
      missingMargin: true,
    },
    {
      rows: rows.map(({ description: _description, margin_percent: _margin, ...row }) => row),
      missingDescription: true,
      missingMargin: true,
    },
    {
      rows: rows.map(({ price_list_id: _list, ...row }) => row),
      missingLists: true,
    },
    {
      rows: rows.map(({ description: _description, price_list_id: _list, ...row }) => row),
      missingDescription: true,
      missingLists: true,
    },
    {
      rows: rows.map(({ margin_percent: _margin, price_list_id: _list, ...row }) => row),
      missingMargin: true,
      missingLists: true,
    },
    {
      rows: rows.map(({ description: _description, margin_percent: _margin, price_list_id: _list, ...row }) => row),
      missingDescription: true,
      missingMargin: true,
      missingLists: true,
    },
  ];
  let lastError: { message?: string; code?: string } | null = null;
  for (const attempt of attempts) {
    const { data, error } = await supabase.from("catalog_items").insert(attempt.rows).select("*");
    if (!error) {
      if (attempt.missingDescription) toast.message(missingCatalogDescriptionMessage());
      if (attempt.missingMargin) toast.message(missingCatalogMarginMessage());
      if (attempt.missingLists) toast.message(missingPriceListsMessage());
      return (data ?? []).map(mapCatalogItem);
    }
    lastError = error;
    if (!isMissingCatalogDescription(error) && !isMissingCatalogMargin(error) && !isMissingPriceLists(error)) break;
  }
  throw lastError ?? new Error("Could not save catalog items.");
}

export function applyPaymentOnlyTerms<T extends object>(
  patch: T,
  existingTerms: string | undefined,
): T | null {
  if (!("terms" in patch) || (patch as { terms?: unknown }).terms === undefined) return patch;
  const proposed = String((patch as { terms?: unknown }).terms ?? "");
  const existing = existingTerms ?? "";
  const merged = mergePaymentTerms(existing, proposed);
  if (merged === existing) {
    if (proposed !== existing && lockedTermsChanged(existing, proposed)) {
      toast.error("Company terms stay locked. Only the payment sections on this document can change.");
    }
    const next = { ...patch };
    delete (next as { terms?: unknown }).terms;
    return Object.keys(next).length > 0 ? next : null;
  }
  if (proposed !== merged && lockedTermsChanged(existing, proposed)) {
    toast.error("Company terms stay locked. Only the payment sections on this document can change.");
  }
  return { ...patch, terms: merged };
}

export type InvoiceInsert = Database["public"]["Tables"]["invoices"]["Insert"];

export async function insertInvoiceRow(
  supabase: NonNullable<ReturnType<typeof maybeClient>>,
  payload: InvoiceInsert,
) {
  let { data, error } = await supabase.from("invoices").insert(payload).select("*").single();
  if (error && isMissingInvoiceContractType(error)) {
    const { contract_type_id: _contractTypeId, ...rest } = payload;
    const retry = await supabase.from("invoices").insert(rest).select("*").single();
    data = retry.data;
    error = retry.error;
    if (!error) toast.message(missingInvoiceContractTypesMessage());
  }
  if (error && isMissingInvoiceTermsColumn(error)) {
    const { terms: _terms, ...rest } = payload;
    const retry = await supabase.from("invoices").insert(rest).select("*").single();
    data = retry.data;
    error = retry.error;
    if (!error) toast.message(missingDocumentTermsMessage());
  }
  if (error && isMissingShareToken(error)) {
    const retry = await supabase
      .from("invoices")
      .insert({
        company_id: payload.company_id,
        number: payload.number,
        name: payload.name,
        client_id: payload.client_id,
        job_id: payload.job_id,
        estimate_id: payload.estimate_id,
        status: payload.status,
        issued_at: payload.issued_at,
        due_at: payload.due_at,
        notes: payload.notes,
      })
      .select("*")
      .single();
    data = retry.data;
    error = retry.error;
  }
  return { data, error };
}

export function invoiceContractStamp(company: CompanySettings, drawKind?: string | null) {
  const types = invoiceContractTypesFromCompany(company, DEFAULT_INVOICE_TERMS);
  const chosen = suggestInvoiceContract(types, drawKind);
  return {
    contractTypeId: chosen.id,
    terms: resolveInvoiceTerms({ companyDefault: chosen.body || company.defaultInvoiceTerms }),
  };
}

export async function persistInvoiceContract(
  supabase: NonNullable<ReturnType<typeof maybeClient>>,
  id: string,
  stamp: { contractTypeId: string; terms: string },
) {
  const { error } = await supabase
    .from("invoices")
    .update({ contract_type_id: stamp.contractTypeId, terms: stamp.terms })
    .eq("id", id);
  if (!error) return;
  if (!isMissingInvoiceContractType(error) && !isMissingInvoiceContractTypes(error)) return;
  const retry = await supabase.from("invoices").update({ terms: stamp.terms }).eq("id", id);
  if (!retry.error) toast.message(missingInvoiceContractTypesMessage());
}

export function withCreatedByRetry<T extends { created_by?: string | null }>(
  payload: T,
  user: Pick<CurrentUser, "id" | "staffId">,
  error: { message?: string; code?: string } | null | undefined,
): T | null {
  if (!error || !isUuidSyntaxError(error)) return null;
  const uuid = actorUuid(user);
  if (uuid) return { ...payload, created_by: uuid };
  const { created_by: _createdBy, ...rest } = payload;
  return rest as T;
}

export function siteFromLinked(
  jobId: string | null | undefined,
  opportunityId: string | null | undefined,
  jobs: Job[],
  opportunities: Opportunity[],
) {
  const job = jobId ? jobs.find((item) => item.id === jobId) : undefined;
  if (job && (job.street.trim() || job.city.trim() || job.location.trim())) {
    if (job.street.trim() || job.city.trim()) {
      return {
        street: job.street,
        city: job.city,
        state: job.state,
        postalCode: job.postalCode,
      };
    }
    return parseLocation(job.location);
  }
  const opportunity = opportunityId
    ? opportunities.find((item) => item.id === opportunityId)
    : undefined;
  if (opportunity) {
    if (opportunity.street?.trim() || opportunity.city?.trim()) {
      return {
        street: opportunity.street ?? "",
        city: opportunity.city ?? "",
        state: opportunity.state ?? "",
        postalCode: opportunity.postalCode ?? "",
      };
    }
    return parseLocation(opportunity.location);
  }
  return { street: "", city: "", state: "", postalCode: "" };
}

export async function claimOpenEstimates(
  supabase: ReturnType<typeof createClient>,
  job: { id: string; opportunityId?: string | null },
) {
  if (!job.id || !job.opportunityId) return;
  await supabase
    .from("estimates")
    .update({ job_id: job.id })
    .eq("opportunity_id", job.opportunityId)
    .is("job_id", null);
}

export async function persistOpenLeadJobs(
  supabase: ReturnType<typeof createClient>,
  companyId: string,
  opportunities: Opportunity[],
  jobs: Job[],
) {
  const { data: existingRows } = await supabase
    .from("jobs")
    .select("opportunity_id")
    .eq("company_id", companyId);
  const known = [
    ...jobs,
    ...(existingRows ?? [])
      .filter((row) => row.opportunity_id)
      .map((row) => ({ opportunityId: row.opportunity_id as string })),
  ];
  const missing = jobsFromOpenLeads(opportunities, known);
  for (const job of missing) {
    const payload = jobInsertPayload(job, companyId);
    // Unique on opportunity_id (23505) means this lead already has a costing job.
    const inserted = await insertJobWithFallbacks(payload, async (row) => {
      const result = await supabase.from("jobs").insert(row as never).select("id, opportunity_id").single();
      return { data: result.data, error: result.error };
    });
    if (!inserted.error && inserted.data?.id) {
      await claimOpenEstimates(supabase, {
        id: inserted.data.id,
        opportunityId: inserted.data.opportunity_id ?? job.opportunityId,
      });
      continue;
    }
    if (inserted.error?.code === "23505" && job.opportunityId) {
      const existing = await supabase
        .from("jobs")
        .select("id")
        .eq("company_id", companyId)
        .eq("opportunity_id", job.opportunityId)
        .limit(1);
      const existingId = existing.data?.[0]?.id;
      if (existingId) {
        await claimOpenEstimates(supabase, { id: existingId, opportunityId: job.opportunityId });
      }
    }
  }
  return missing.length;
}

export async function persistLeadFieldsOnJobs(
  supabase: ReturnType<typeof createClient>,
  jobs: Job[],
  opportunities: Opportunity[],
) {
  const byId = new Map(opportunities.map((item) => [item.id, item]));
  let updated = 0;
  const nextJobs = [...jobs];
  for (let index = 0; index < nextJobs.length; index += 1) {
    const job = nextJobs[index];
    const opportunity = job.opportunityId ? byId.get(job.opportunityId) : undefined;
    if (!opportunity) continue;
    const patch = leadOverviewBackfill(job, opportunity);
    if (!patch) continue;
    const { error } = await supabase.from("jobs").update(jobPatch(patch)).eq("id", job.id);
    if (error) continue;
    nextJobs[index] = fillJobRecord({ ...job, ...patch }, opportunity);
    updated += 1;
  }
  return { jobs: nextJobs, updated };
}

export async function pruneDuplicateLeadJobs(supabase: ReturnType<typeof createClient>, jobs: Job[]) {
  const groups = duplicateLeadJobs(jobs);
  if (groups.length === 0) return { jobs, dropped: new Map<string, string>() };
  const dropped = new Map<string, string>();
  for (const { keep, drop } of groups) {
    for (const extra of drop) {
      dropped.set(extra.id, keep.id);
      const tables = [
        "estimates",
        "invoices",
        "payments",
        "expenses",
        "forecasted_expenses",
        "job_insurance",
        "job_pay_at_close",
        "job_liens",
        "lien_waivers",
        "commission_closeouts",
        "schedule_events",
        "job_photos",
        "job_files",
        "photo_reports",
        "material_orders",
      ] as const;
      for (const table of tables) {
        const { error } = await supabase.from(table).update({ job_id: keep.id }).eq("job_id", extra.id);
        if (error && error.code !== "PGRST205" && !error.message.includes("Could not find the")) {
          // Keep going so the extra row can still be removed.
        }
      }
      await supabase
        .from("tasks")
        .update({ related_id: keep.id })
        .eq("related_type", "job")
        .eq("related_id", extra.id);
      await supabase.from("jobs").delete().eq("id", extra.id);
    }
  }
  return { jobs: jobs.filter((job) => !dropped.has(job.id)), dropped };
}

export function isMissingJobOverview(error: { message?: string; code?: string }) {
  const message = error.message ?? "";
  return (
    error.code === "PGRST204" ||
    error.code === "PGRST205" ||
    message.includes("schema cache") ||
    message.includes("custom_fields") ||
    message.includes("related_contact_ids") ||
    message.includes("postal_code") ||
    message.includes("Could not find the")
  );
}

export function isMissingLeadIntake(error: { message?: string; code?: string }) {
  const message = error.message ?? "";
  return (
    error.code === "PGRST204" ||
    error.code === "PGRST205" ||
    message.includes("schema cache") ||
    message.includes("lead_source") ||
    message.includes("referral_contact_id") ||
    message.includes("Could not find the")
  );
}

export function isMissingReferralName(error: { message?: string; code?: string } | null | undefined) {
  return /referral_name/i.test(error?.message ?? "");
}

export function isMissingStaffLink(error: { message?: string; code?: string } | null) {
  if (!error) return false;
  const message = error.message ?? "";
  return (
    error.code === "PGRST204" ||
    error.code === "PGRST205" ||
    message.includes("staff_id") ||
    message.includes("schema cache") ||
    message.includes("Could not find the")
  );
}

export async function linkProfileStaff(
  supabase: ReturnType<typeof createClient>,
  profileId: string,
  staffId: string,
) {
  const { error } = await supabase.from("profiles").update({ staff_id: staffId }).eq("id", profileId);
  if (error && !isMissingStaffLink(error) && !isTransientRequestError(error)) {
    toast.error(error.message);
  }
}

export async function ensureSignedInStaff(
  supabase: ReturnType<typeof createClient>,
  companyId: string,
  profile: {
    id: string;
    full_name: string;
    title: string;
    initials: string;
    role: SeatRole;
    staff_id?: string | null;
  },
  roster: StaffMember[],
  authEmail?: string,
) {
  const matched = findStaffForProfile(roster, profile);
  const loginEmail = normalizeSeatEmail(authEmail || "");
  if (matched) {
    if (profile.staff_id !== matched.id) {
      await linkProfileStaff(supabase, profile.id, matched.id);
    }
    // Seats created at signup often have no email; backfill from the login address.
    if (loginEmail && !normalizeSeatEmail(matched.email)) {
      const { error } = await supabase
        .from("team_members")
        .update({ email: loginEmail })
        .eq("id", matched.id)
        .eq("company_id", companyId);
      if (!error) {
        const updated = { ...matched, email: loginEmail };
        return {
          roster: roster.map((member) => (member.id === matched.id ? updated : member)),
          matched: updated,
        };
      }
    }
    return { roster, matched };
  }

  const { data, error } = await supabase
    .from("team_members")
    .insert({
      company_id: companyId,
      name: profile.full_name,
      title: profile.title || "Company admin",
      role: profile.role || "company_admin",
      team_id: null,
      initials: profile.initials || initialsFromName(profile.full_name),
      ...(loginEmail ? { email: loginEmail } : {}),
    })
    .select("*")
    .single();
  if (error || !data) {
    if (error && !isMissingStaffLink(error) && !isTransientRequestError(error)) {
      toast.error(error.message);
    }
    return { roster, matched: undefined };
  }

  const inserted = mapStaff(data);
  await linkProfileStaff(supabase, profile.id, inserted.id);
  return { roster: [...roster, inserted], matched: inserted };
}

export function removeMirroredCompanyCamPhoto(photoId: string) {
  void fetch("/api/companycam/photo", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ photoId, action: "remove" }),
  }).catch(() => undefined);
}

export function missingTeamMemberships(error: { message?: string; code?: string } | null) {
  if (!error) return false;
  const message = (error.message ?? "").toLowerCase();
  const code = (error.code ?? "").toUpperCase();
  return (
    code === "42P01" ||
    code === "PGRST205" ||
    code === "PGRST204" ||
    (message.includes("team_memberships") &&
      (message.includes("schema cache") ||
        message.includes("does not exist") ||
        message.includes("could not find")))
  );
}

export async function persistTeamMemberships(
  supabase: ReturnType<typeof createClient>,
  companyId: string,
  member: StaffMember,
) {
  const ids = memberTeamIds(member).filter((id) => looksLikeUuid(id));
  const replaceAll = Array.isArray(member.teamIds);
  const existing = await supabase.from("team_memberships").select("team_id").eq("staff_id", member.id);
  if (existing.error) {
    if (missingTeamMemberships(existing.error)) return true;
    toast.error("Could not save teams", { description: existing.error.message });
    return false;
  }
  const have = new Set((existing.data ?? []).map((row) => row.team_id));
  const want = new Set(ids);
  const missing = ids.filter((id) => !have.has(id));
  const extra = replaceAll ? [...have].filter((id) => !want.has(id)) : [];
  if (missing.length > 0) {
    const inserted = await supabase.from("team_memberships").insert(
      missing.map((teamId) => ({
        company_id: companyId,
        staff_id: member.id,
        team_id: teamId,
      })),
    );
    if (inserted.error) {
      if (missingTeamMemberships(inserted.error)) return true;
      toast.error("Could not save teams", { description: inserted.error.message });
      return false;
    }
  }
  if (extra.length > 0) {
    const removed = await supabase
      .from("team_memberships")
      .delete()
      .eq("staff_id", member.id)
      .in("team_id", extra);
    if (removed.error) {
      if (missingTeamMemberships(removed.error)) return true;
      toast.error("Could not save teams", { description: removed.error.message });
      return false;
    }
  }
  return true;
}

export function inviteTeamIds(
  input: { teamId?: string | null; teamIds?: readonly (string | null)[] | null },
  teams: { id: string }[],
) {
  const requested = normalizeTeamIds(input.teamIds != null ? input.teamIds : [input.teamId]);
  if (requested.some((id) => !teams.some((team) => team.id === id))) return null;
  return requested;
}
