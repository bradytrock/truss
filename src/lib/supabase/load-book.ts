import { preferLocalChartAccounts, preferLocalExpenseCategories } from "@/lib/expense-categories";
import { isNotificationGroupKey, type NotificationGroupKey } from "@/lib/notification-groups";
import { attachTeamMemberships } from "@/lib/teams";
import { mapPhotoAuditEvent } from "@/lib/photo-trash";
import { mapCompanyAuditEvent } from "@/lib/company-audit";
import type { PostgrestError, SupabaseClient } from "@supabase/supabase-js";
import {
  mapActivity,
  mapCalendarAccount,
  mapCalendarShare,
  mapCatalogItem,
  mapClient,
  mapContact,
  mapEstimate,
  mapEstimateLine,
  mapEstimateSignatureEvent,
  mapEstimateTemplate,
  mapEstimateTemplateLine,
  mapInvoice,
  mapInvoiceLine,
  mapJob,
  mapJobPhoto,
  mapJobFile,
  mapEstimateFile,
  mapInvoiceFile,
  mapCompanyFile,
  mapPhotoReport,
  mapOpportunity,
  mapPayment,
  mapExpense,
  mapExpenseCategory,
  mapCompanyChartAccount,
  mapForecastedExpense,
  mapCommissionCloseout,
  mapRefundRequest,
  mapChangeOrder,
  mapChangeOrderLine,
  mapJobInsurance,
  mapJobPayAtClose,
  mapJobLien,
  mapLienWaiver,
  mapQbVendor,
  mapVendorFeedback,
  mapVendorPrice,
  mapVendorProfile,
  mapQbReviewComment,
  mapScheduleEvent,
  mapStaff,
  mapTask,
  mapGoogleLocation,
  mapTeam,
  mapTrainingBulletin,
  mapTrainingProgress,
  mapMessage,
  mapCompanyProfile,
  mapMessageThreadMember,
  mapMessageThreadOpen,
  mapGmailAccount,
  mapGmailMessage,
  mapReturningClientLead,
  mapMaterialOrder,
  mapMaterialOrderLine,
  mapMaterialOrderTemplate,
  mapMaterialOrderTemplateLine,
  mapPriceList,
  mapEagleviewOrder,
  mapAutomation,
  mapAutomationRun,
  mapAutomationTemplate,
} from "@/lib/supabase/mappers";
import type { Database } from "@/lib/supabase/database.types";
import { attachAccountInvites, type AccountInviteSnapshot } from "@/lib/accounts";
import { initialsFromName, type CrmState, type SeatRole } from "@/lib/types";
import { jobFilesFromJobs, mergeJobFiles } from "@/lib/job-files";
import { jobsFilledFromLeads } from "@/lib/job-record";
import { overlayById, replaceIfEmpty } from "@/lib/supabase/book-merge";

type Client = SupabaseClient<Database>;

function inferRole(title: string): SeatRole {
  const lower = title.toLowerCase();
  if (lower.includes("admin") && lower.includes("team")) return "team_admin";
  if (lower.includes("lead")) return "team_lead";
  if (lower.includes("business")) return "business_development";
  if (lower.includes("director")) return "director";
  if (lower.includes("super")) return "superintendent";
  if (lower.includes("estimat")) return "estimator";
  if (lower.includes("account") || lower.includes("controller") || lower.includes("bookkeep") || lower.includes("cpa")) {
    return "accountant";
  }
  if (lower.includes("admin")) return "company_admin";
  return "project_manager";
}

function requireTable(
  table: string,
  result: { error?: { message?: string } | null },
) {
  if (result.error) throw new Error(`${table}: ${result.error.message || "query failed"}`);
}

function mapRows<T, R>(rows: T[] | null | undefined, map: (row: T) => R): R[] {
  return (rows ?? []).flatMap((row) => {
    try {
      return [map(row)];
    } catch {
      return [];
    }
  });
}

export type CompanyBook = {
  state: CrmState;
  team: string[];
  /** Set when the messages read failed. An empty list is not the same as no texts. */
  messagesError: string | null;
};

export const TEXTS_UNAVAILABLE = "Texts could not load. Check the connection and try again.";

/** PostgREST and the browser both surface a dropped pool connection this way. */
export function isTransientRequestError(
  error: { message?: string; code?: string } | null | undefined,
) {
  if (!error) return false;
  if (error.code === "PGRST003" || error.code === "57014") return true;
  const message = (error.message ?? "").toLowerCase();
  return (
    message.includes("failed to fetch") ||
    message.includes("fetcherror") ||
    message.includes("network") ||
    message.includes("connection pool") ||
    message.includes("timed out") ||
    message.includes("timeout")
  );
}

const BOOK_QUERY_WIDTH = 4;
let bookQueriesActive = 0;

/**
 * "core" queries unblock the first paint; "deferred" ones (photos, mail, files, audit history)
 * only take a slot when no core query is waiting. With one shared queue, the core tables sat
 * behind every deferred table that was queued ahead of them, so the desk waited on nearly the
 * whole book before it could paint.
 */
export type BookQueryLane = "core" | "deferred";
const bookQueryWaiters: Record<BookQueryLane, Array<() => void>> = { core: [], deferred: [] };

function nextBookQuery() {
  return bookQueryWaiters.core.shift() ?? bookQueryWaiters.deferred.shift();
}

/** Keep the company book from opening every table at once. That exhausts the pool. */
export function limitBookQuery<T>(run: () => PromiseLike<T>, lane: BookQueryLane = "core"): Promise<T> {
  return new Promise((resolve, reject) => {
    const start = () => {
      bookQueriesActive += 1;
      Promise.resolve()
        .then(run)
        .then(resolve, reject)
        .finally(() => {
          bookQueriesActive -= 1;
          nextBookQuery()?.();
        });
    };
    if (bookQueriesActive < BOOK_QUERY_WIDTH) start();
    else bookQueryWaiters[lane].push(start);
  });
}

/** PostgREST's default `max-rows`. Larger results come back silently truncated to this. */
export const BOOK_PAGE_SIZE = 1000;

export type PageResult<Row> = { data: Row[] | null; error: PostgrestError | null };

type PageQuery<Row> = {
  order: (column: "id") => { range: (from: number, to: number) => PromiseLike<PageResult<Row>> };
};

/**
 * Read a whole table one page at a time. `build` returns the filtered, ordered query; the
 * pager adds an `id` tiebreak so ties in the caller's sort cannot leak or duplicate rows
 * across page boundaries, then walks `range` until a short page comes back or `max` rows
 * are in hand. Use `max` instead of `.limit()` for anything over one page.
 */
export async function selectAllRows<Row>(
  build: () => PageQuery<Row>,
  options: { max?: number; lane?: BookQueryLane } = {},
): Promise<PageResult<Row>> {
  const max = options.max ?? Number.POSITIVE_INFINITY;
  const rows: Row[] = [];
  for (let from = 0; from < max; from += BOOK_PAGE_SIZE) {
    const to = Math.min(from + BOOK_PAGE_SIZE, max) - 1;
    const page = await limitBookQuery(() => build().order("id").range(from, to), options.lane);
    if (page.error) return { data: null, error: page.error };
    const batch = page.data ?? [];
    rows.push(...batch);
    if (batch.length < to - from + 1) break;
  }
  return { data: rows, error: null };
}

const DEFERRED_ID_KEYS = [
  "googleLocations",
  "estimateSignatureEvents",
  "estimateTemplates",
  "estimateTemplateLines",
  "photos",
  "photoAuditEvents",
  "companyAuditEvents",
  "forecastedExpenses",
  "jobInsurance",
  "qbVendors",
  "vendorProfiles",
  "vendorFeedback",
  "vendorPrices",
  "qbReviewComments",
  "jobFiles",
  "estimateFiles",
  "invoiceFiles",
  "companyFiles",
  "photoReports",
  "trainingBulletins",
  "messages",
  "companyProfiles",
  "messageThreadMembers",
  "messageThreadOpens",
  "gmailAccounts",
  "gmailMessages",
  "materialOrders",
  "materialOrderLines",
  "materialOrderTemplates",
  "materialOrderTemplateLines",
  "eagleviewOrders",
  "automations",
  "automationRuns",
  "automationTemplates",
  "commissionCloseouts",
  "refundRequests",
  "jobPayAtClose",
  "jobLiens",
  "lienWaivers",
  "changeOrders",
  "changeOrderLines",
] as const satisfies readonly (keyof CrmState)[];

/** Merge photos, mail, files, and the rest onto a book that already painted. */
export function applyDeferredBook(current: CrmState, incoming: CrmState): CrmState {
  const next: CrmState = { ...current };
  const target = next as Record<(typeof DEFERRED_ID_KEYS)[number], { id: string }[]>;
  const local = current as Record<(typeof DEFERRED_ID_KEYS)[number], { id: string }[]>;
  const remote = incoming as Record<(typeof DEFERRED_ID_KEYS)[number], { id: string }[]>;
  for (const key of DEFERRED_ID_KEYS) {
    target[key] = overlayById(local[key], remote[key]);
  }
  next.expenseCategories = preferLocalExpenseCategories(current.expenseCategories, incoming.expenseCategories);
  next.chartAccounts = preferLocalChartAccounts(current.chartAccounts, incoming.chartAccounts);
  next.calendarAccounts = replaceIfEmpty(current.calendarAccounts, incoming.calendarAccounts);
  next.calendarShares = replaceIfEmpty(current.calendarShares, incoming.calendarShares);
  next.trainingProgress = replaceIfEmpty(current.trainingProgress, incoming.trainingProgress);
  return next;
}

/** Photos, mail, files, and history: read whenever no first-paint query is waiting. */
function deferredRows<Row>(build: () => PageQuery<Row>, options: { max?: number } = {}) {
  return selectAllRows(build, { ...options, lane: "deferred" });
}

function messageQuery(supabase: Client, companyId: string) {
  return supabase
    .from("messages")
    .select("*")
    .eq("company_id", companyId)
    .order("created_at", { ascending: false });
}

async function loadMessages(supabase: Client, companyId: string) {
  let last = await deferredRows(() => messageQuery(supabase, companyId));
  for (let attempt = 1; attempt < 3 && last.error && isTransientRequestError(last.error); attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 400 * attempt));
    last = await deferredRows(() => messageQuery(supabase, companyId));
  }
  return last;
}

function queryCore(supabase: Client, companyId: string) {
  return Promise.all([
    selectAllRows(() => supabase.from("clients").select("*").eq("company_id", companyId).order("name")),
    selectAllRows(() => supabase.from("contacts").select("*").eq("company_id", companyId).order("name")),
    selectAllRows(() =>
      supabase
        .from("opportunities")
        .select("*")
        .eq("company_id", companyId)
        .order("created_at", { ascending: false }),
    ),
    selectAllRows(() =>
      supabase.from("jobs").select("*").eq("company_id", companyId).order("start_date", { ascending: false }),
    ),
    selectAllRows(() =>
      supabase
        .from("activities")
        .select("*")
        .eq("company_id", companyId)
        .order("created_at", { ascending: false }),
    ),
    selectAllRows(() => supabase.from("tasks").select("*").eq("company_id", companyId).order("due_at")),
    selectAllRows(() => supabase.from("team_members").select("*").eq("company_id", companyId).order("name")),
    selectAllRows(() => supabase.from("teams").select("*").eq("company_id", companyId).order("name")),
    selectAllRows(() => supabase.from("catalog_items").select("*").eq("company_id", companyId).order("cost_code")),
    selectAllRows(() =>
      supabase.from("estimates").select("*").eq("company_id", companyId).order("created_at", { ascending: false }),
    ),
    selectAllRows(() => supabase.from("estimate_lines").select("*").eq("company_id", companyId).order("sort_order")),
    selectAllRows(() =>
      supabase.from("invoices").select("*").eq("company_id", companyId).order("issued_at", { ascending: false }),
    ),
    selectAllRows(() => supabase.from("invoice_lines").select("*").eq("company_id", companyId).order("sort_order")),
    selectAllRows(() =>
      supabase.from("payments").select("*").eq("company_id", companyId).order("paid_at", { ascending: false }),
    ),
    selectAllRows(() => supabase.from("schedule_events").select("*").eq("company_id", companyId).order("starts_at")),
    selectAllRows(() =>
      supabase.from("expenses").select("*").eq("company_id", companyId).order("incurred_at", { ascending: false }),
    ),
    selectAllRows(() =>
      supabase
        .from("returning_client_leads")
        .select("*")
        .eq("company_id", companyId)
        .order("created_at", { ascending: false }),
    ),
    selectAllRows(() =>
      supabase.from("price_lists").select("*").eq("company_id", companyId).order("effective_on", { ascending: false }),
    ),
    loadAccountInvites(supabase, companyId),
  ]);
}

async function loadAccountInvites(supabase: Client, companyId: string) {
  const full = await limitBookQuery(() =>
    supabase
      .from("account_invites")
      .select("staff_id, token, expires_at, used_at, accepted_at, declined_at")
      .eq("company_id", companyId),
  );
  if (!full.error) return full;
  const message = full.error.message ?? "";
  if (!/used_at|accepted_at|declined_at/i.test(message)) return full;
  const basic = await limitBookQuery(() =>
    supabase.from("account_invites").select("staff_id, token, expires_at").eq("company_id", companyId),
  );
  return {
    data: (basic.data ?? []).map((row) => ({
      ...row,
      used_at: null,
      accepted_at: null,
      declined_at: null,
    })),
    error: basic.error,
  };
}

function queryDeferred(
  supabase: Client,
  companyId: string,
  messagesPromise: ReturnType<typeof loadMessages>,
) {
  return Promise.all([
    deferredRows(() => supabase.from("google_locations").select("*").eq("company_id", companyId).order("name")),
    deferredRows(() =>
      supabase
        .from("estimate_signature_events")
        .select("*")
        .eq("company_id", companyId)
        .order("created_at", { ascending: false }),
    ),
    deferredRows(() => supabase.from("estimate_templates").select("*").eq("company_id", companyId).order("name")),
    deferredRows(() =>
      supabase.from("estimate_template_lines").select("*").eq("company_id", companyId).order("sort_order"),
    ),
    deferredRows(() =>
      supabase.from("job_photos").select("*").eq("company_id", companyId).order("taken_at", { ascending: false }),
    ),
    deferredRows(
      () =>
        supabase
          .from("photo_audit_events")
          .select("*")
          .eq("company_id", companyId)
          .order("created_at", { ascending: false }),
      { max: 2000 },
    ),
    deferredRows(
      () =>
        supabase
          .from("company_audit_events")
          .select("*")
          .eq("company_id", companyId)
          .order("created_at", { ascending: false }),
      { max: 2000 },
    ),
    deferredRows(() =>
      supabase
        .from("forecasted_expenses")
        .select("*")
        .eq("company_id", companyId)
        .order("expected_at", { ascending: false }),
    ),
    deferredRows(() =>
      supabase.from("job_insurance").select("*").eq("company_id", companyId).order("updated_at", { ascending: false }),
    ),
    deferredRows(() => supabase.from("qb_vendors").select("*").eq("company_id", companyId).order("name")),
    deferredRows(() => supabase.from("vendor_profiles").select("*").eq("company_id", companyId).order("name")),
    deferredRows(() =>
      supabase
        .from("vendor_feedback")
        .select("*")
        .eq("company_id", companyId)
        .order("created_at", { ascending: false }),
    ),
    deferredRows(() => supabase.from("vendor_prices").select("*").eq("company_id", companyId).order("sort_order")),
    deferredRows(() =>
      supabase.from("qb_review_comments").select("*").eq("company_id", companyId).order("created_at"),
    ),
    deferredRows(() => supabase.from("calendar_accounts").select("*").eq("company_id", companyId)),
    deferredRows(() => supabase.from("calendar_shares").select("*").eq("company_id", companyId)),
    // training_progress has no id column to page on; it is bounded by seats × bulletins.
    limitBookQuery(() => supabase.from("training_progress").select("*").eq("company_id", companyId)),
    deferredRows(() =>
      supabase.from("training_bulletins").select("*").eq("company_id", companyId).order("created_at", {
        ascending: false,
      }),
    ),
    deferredRows(() =>
      supabase.from("photo_reports").select("*").eq("company_id", companyId).order("updated_at", {
        ascending: false,
      }),
    ),
    messagesPromise,
    deferredRows(() => supabase.from("profiles").select("*").eq("company_id", companyId).order("full_name")),
    deferredRows(() => supabase.from("message_thread_members").select("*").eq("company_id", companyId)),
    deferredRows(() => supabase.from("message_thread_opens").select("*").eq("company_id", companyId)),
    deferredRows(() => supabase.from("gmail_accounts").select("*").eq("company_id", companyId)),
    deferredRows(() =>
      supabase
        .from("gmail_messages")
        .select("*")
        .eq("company_id", companyId)
        .order("received_at", { ascending: false }),
    ),
    deferredRows(() =>
      supabase.from("job_files").select("*").eq("company_id", companyId).order("created_at", { ascending: false }),
    ),
    deferredRows(() =>
      supabase.from("estimate_files").select("*").eq("company_id", companyId).order("created_at", { ascending: false }),
    ),
    deferredRows(() =>
      supabase.from("invoice_files").select("*").eq("company_id", companyId).order("created_at", { ascending: false }),
    ),
    deferredRows(() =>
      supabase.from("company_files").select("*").eq("company_id", companyId).order("created_at", { ascending: false }),
    ),
    deferredRows(() =>
      supabase.from("material_orders").select("*").eq("company_id", companyId).order("created_at", { ascending: false }),
    ),
    deferredRows(() =>
      supabase.from("material_order_lines").select("*").eq("company_id", companyId).order("sort_order"),
    ),
    deferredRows(() =>
      supabase.from("material_order_templates").select("*").eq("company_id", companyId).order("name"),
    ),
    deferredRows(() =>
      supabase.from("material_order_template_lines").select("*").eq("company_id", companyId).order("sort_order"),
    ),
    deferredRows(() =>
      supabase
        .from("eagleview_orders")
        .select("*")
        .eq("company_id", companyId)
        .order("created_at", { ascending: false }),
    ),
    deferredRows(() =>
      supabase.from("automations").select("*").eq("company_id", companyId).order("updated_at", { ascending: false }),
    ),
    deferredRows(
      () =>
        supabase
          .from("automation_runs")
          .select("*")
          .eq("company_id", companyId)
          .order("created_at", { ascending: false }),
      { max: 500 },
    ),
    deferredRows(() => supabase.from("automation_templates").select("*").order("sort_order")),
    deferredRows(() =>
      supabase
        .from("commission_closeouts")
        .select("*")
        .eq("company_id", companyId)
        .order("updated_at", { ascending: false }),
    ),
    deferredRows(() =>
      supabase
        .from("refund_requests")
        .select("*")
        .eq("company_id", companyId)
        .order("updated_at", { ascending: false }),
    ),
    deferredRows(() =>
      supabase
        .from("job_pay_at_close")
        .select("*")
        .eq("company_id", companyId)
        .order("updated_at", { ascending: false }),
    ),
    deferredRows(() =>
      supabase.from("expense_categories").select("*").eq("company_id", companyId).order("sort_order"),
    ),
    deferredRows(() =>
      supabase.from("qb_chart_accounts").select("*").eq("company_id", companyId).order("account_number"),
    ),
    deferredRows(() =>
      supabase.from("job_liens").select("*").eq("company_id", companyId).order("updated_at", { ascending: false }),
    ),
    deferredRows(() =>
      supabase
        .from("lien_waivers")
        .select("*")
        .eq("company_id", companyId)
        .order("created_at", { ascending: false }),
    ),
    deferredRows(() =>
      supabase
        .from("change_orders")
        .select("*")
        .eq("company_id", companyId)
        .order("created_at", { ascending: false }),
    ),
    deferredRows(() =>
      supabase.from("change_order_lines").select("*").eq("company_id", companyId).order("sort_order"),
    ),
  ]);
}

type CoreRows = Awaited<ReturnType<typeof queryCore>>;
type DeferredRows = Awaited<ReturnType<typeof queryDeferred>>;

// Typed against the Promise.all tuple: adding a deferred query without bumping
// this fails to compile, instead of leaving the tail of assembleBook's
// destructure undefined on the first paint.
const DEFERRED_QUERY_COUNT: DeferredRows["length"] = 46;

function emptyDeferred(): DeferredRows {
  const blank = { data: [] as never[], error: null };
  return Array.from({ length: DEFERRED_QUERY_COUNT }, () => blank) as unknown as DeferredRows;
}

function assembleBook(
  core: CoreRows,
  deferred: DeferredRows,
  memberships: readonly { staff_id: string; team_id: string | null }[] = [],
): CompanyBook {
  const [
    clientsRes,
    contactsRes,
    oppsRes,
    jobsRes,
    activitiesRes,
    tasksRes,
    teamRes,
    teamsRes,
    catalogRes,
    estimatesRes,
    estimateLinesRes,
    invoicesRes,
    invoiceLinesRes,
    paymentsRes,
    eventsRes,
    expensesRes,
    returningClientLeadsRes,
    priceListsRes,
    invitesRes,
  ] = core;
  const [
    googleLocationsRes,
    estimateSignatureEventsRes,
    estimateTemplatesRes,
    estimateTemplateLinesRes,
    photosRes,
    photoAuditRes,
    companyAuditRes,
    forecastedExpensesRes,
    jobInsuranceRes,
    qbVendorsRes,
    vendorProfilesRes,
    vendorFeedbackRes,
    vendorPricesRes,
    qbReviewCommentsRes,
    calendarAccountsRes,
    calendarSharesRes,
    trainingProgressRes,
    trainingBulletinsRes,
    photoReportsRes,
    messagesRes,
    profilesRes,
    threadMembersRes,
    threadOpensRes,
    gmailAccountsRes,
    gmailMessagesRes,
    jobFilesRes,
    estimateFilesRes,
    invoiceFilesRes,
    companyFilesRes,
    materialOrdersRes,
    materialOrderLinesRes,
    materialOrderTemplatesRes,
    materialOrderTemplateLinesRes,
    eagleviewOrdersRes,
    automationsRes,
    automationRunsRes,
    automationTemplatesRes,
    commissionCloseoutsRes,
    refundRequestsRes,
    jobPayAtCloseRes,
    expenseCategoriesRes,
    chartAccountsRes,
    jobLiensRes,
    lienWaiversRes,
    changeOrdersRes,
    changeOrderLinesRes,
  ] = deferred;
  const missingTeams = Boolean(teamsRes.error);
  requireTable("clients", clientsRes);
  requireTable("contacts", contactsRes);
  requireTable("opportunities", oppsRes);
  requireTable("jobs", jobsRes);
  requireTable("team_members", teamRes);

  const staff = (teamRes.data ?? []).map((row) => {
    try {
      return mapStaff(row);
    } catch {
      return {
        id: row.id,
        name: row.name,
        title: row.title,
        role: inferRole(row.title),
        teamId: row.team_id ?? null,
        teamIds: row.team_id ? [row.team_id] : [],
        initials: initialsFromName(row.name),
        email: "",
        phone: "",
        cardSlug: "card_slug" in row ? String(row.card_slug ?? "") : "",
        emailSignature: "",
        locked: false,
        restricted: false,
        inviteExpiresAt: null,
        inviteToken: null,
      };
    }
  });

  const invites: AccountInviteSnapshot[] = invitesRes.error ? [] : (invitesRes.data ?? []);
  const signedInStaffIds = (profilesRes.error ? [] : (profilesRes.data ?? []))
    .map((row) => row.staff_id)
    .filter((id): id is string => Boolean(id));
  const staffWithInvites = attachAccountInvites(
    attachTeamMemberships(staff, memberships),
    invites,
    signedInStaffIds,
  );

  const teams = missingTeams ? [] : (teamsRes.data ?? []).map(mapTeam);
  const googleLocations = googleLocationsRes.error
    ? []
    : (googleLocationsRes.data ?? []).map(mapGoogleLocation);
  const opportunities = mapRows(oppsRes.data, mapOpportunity);
  const jobs = jobsFilledFromLeads(mapRows(jobsRes.data, mapJob), opportunities);
  const jobStateById = new Map(jobs.map((job) => [job.id, job.state]));

  const state: CrmState = {
    staff: staffWithInvites,
    teams: teams.length > 0 ? teams : [],
    googleLocations,
    clients: mapRows(clientsRes.data, mapClient),
    contacts: mapRows(contactsRes.data, mapContact),
    opportunities,
    jobs,
    activities: activitiesRes.error ? [] : mapRows(activitiesRes.data, mapActivity),
    tasks: tasksRes.error ? [] : mapRows(tasksRes.data, mapTask),
    catalog: catalogRes.error ? [] : mapRows(catalogRes.data, mapCatalogItem),
    priceLists: priceListsRes.error ? [] : (priceListsRes.data ?? []).map(mapPriceList),
    estimates: estimatesRes.error ? [] : mapRows(estimatesRes.data, mapEstimate),
    estimateLines: estimateLinesRes.error ? [] : mapRows(estimateLinesRes.data, mapEstimateLine),
    estimateSignatureEvents: estimateSignatureEventsRes.error
      ? []
      : (estimateSignatureEventsRes.data ?? []).map(mapEstimateSignatureEvent),
    estimateTemplates: estimateTemplatesRes.error ? [] : (estimateTemplatesRes.data ?? []).map(mapEstimateTemplate),
    estimateTemplateLines: estimateTemplateLinesRes.error
      ? []
      : (estimateTemplateLinesRes.data ?? []).map(mapEstimateTemplateLine),
    invoices: invoicesRes.error ? [] : mapRows(invoicesRes.data, mapInvoice),
    invoiceLines: invoiceLinesRes.error ? [] : mapRows(invoiceLinesRes.data, mapInvoiceLine),
    payments: paymentsRes.error ? [] : mapRows(paymentsRes.data, mapPayment),
    expenses: expensesRes.error ? [] : (expensesRes.data ?? []).map(mapExpense),
    expenseCategories: expenseCategoriesRes.error ? [] : (expenseCategoriesRes.data ?? []).map(mapExpenseCategory),
    chartAccounts: chartAccountsRes.error ? [] : (chartAccountsRes.data ?? []).map(mapCompanyChartAccount),
    forecastedExpenses: forecastedExpensesRes.error
      ? []
      : (forecastedExpensesRes.data ?? []).map(mapForecastedExpense),
    jobInsurance: jobInsuranceRes.error ? [] : (jobInsuranceRes.data ?? []).map(mapJobInsurance),
    commissionCloseouts: commissionCloseoutsRes.error
      ? []
      : (commissionCloseoutsRes.data ?? []).map(mapCommissionCloseout),
    refundRequests: refundRequestsRes.error ? [] : (refundRequestsRes.data ?? []).map(mapRefundRequest),
    changeOrders: changeOrdersRes.error ? [] : (changeOrdersRes.data ?? []).map(mapChangeOrder),
    changeOrderLines: changeOrderLinesRes.error
      ? []
      : (changeOrderLinesRes.data ?? []).map(mapChangeOrderLine),
    jobPayAtClose: jobPayAtCloseRes.error
      ? []
      : (jobPayAtCloseRes.data ?? []).map((row) => mapJobPayAtClose(row, jobStateById.get(row.job_id) ?? "")),
    jobLiens: jobLiensRes.error ? [] : (jobLiensRes.data ?? []).map(mapJobLien),
    lienWaivers: lienWaiversRes.error ? [] : (lienWaiversRes.data ?? []).map(mapLienWaiver),
    qbVendors: qbVendorsRes.error ? [] : (qbVendorsRes.data ?? []).map(mapQbVendor),
    vendorProfiles: vendorProfilesRes.error ? [] : (vendorProfilesRes.data ?? []).map(mapVendorProfile),
    vendorFeedback: vendorFeedbackRes.error ? [] : (vendorFeedbackRes.data ?? []).map(mapVendorFeedback),
    vendorPrices: vendorPricesRes.error ? [] : (vendorPricesRes.data ?? []).map(mapVendorPrice),
    qbReviewComments: qbReviewCommentsRes.error
      ? []
      : (qbReviewCommentsRes.data ?? []).map(mapQbReviewComment),
    events: eventsRes.error ? [] : mapRows(eventsRes.data, mapScheduleEvent),
    photos: photosRes.error ? [] : mapRows(photosRes.data, mapJobPhoto),
    photoAuditEvents: photoAuditRes.error
      ? []
      : (photoAuditRes.data ?? []).map(mapPhotoAuditEvent),
    companyAuditEvents: companyAuditRes.error
      ? []
      : (companyAuditRes.data ?? []).map(mapCompanyAuditEvent),
    jobFiles: mergeJobFiles(
      jobFilesRes.error ? [] : (jobFilesRes.data ?? []).map(mapJobFile),
      jobFilesFromJobs(jobs),
    ),
    estimateFiles: estimateFilesRes.error
      ? []
      : (estimateFilesRes.data ?? []).map(mapEstimateFile),
    invoiceFiles: invoiceFilesRes.error
      ? []
      : (invoiceFilesRes.data ?? []).map(mapInvoiceFile),
    companyFiles: companyFilesRes.error ? [] : mapRows(companyFilesRes.data, mapCompanyFile),
    photoReports: photoReportsRes.error ? [] : (photoReportsRes.data ?? []).map(mapPhotoReport),
    calendarAccounts: calendarAccountsRes.error
      ? []
      : (calendarAccountsRes.data ?? []).map(mapCalendarAccount),
    calendarShares: calendarSharesRes.error
      ? []
      : mapRows(calendarSharesRes.data, mapCalendarShare),
    trainingProgress: trainingProgressRes.error
      ? []
      : (trainingProgressRes.data ?? []).map(mapTrainingProgress),
    trainingBulletins: trainingBulletinsRes.error
      ? []
      : (trainingBulletinsRes.data ?? []).map(mapTrainingBulletin),
    messages: messagesRes.error ? [] : mapRows(messagesRes.data, mapMessage),
    companyProfiles: profilesRes.error ? [] : (profilesRes.data ?? []).map(mapCompanyProfile),
    messageThreadMembers: threadMembersRes.error
      ? []
      : (threadMembersRes.data ?? []).map(mapMessageThreadMember),
    messageThreadOpens: threadOpensRes.error
      ? []
      : (threadOpensRes.data ?? []).map(mapMessageThreadOpen),
    gmailAccounts: gmailAccountsRes.error ? [] : (gmailAccountsRes.data ?? []).map(mapGmailAccount),
    gmailMessages: gmailMessagesRes.error ? [] : (gmailMessagesRes.data ?? []).map(mapGmailMessage),
    returningClientLeads: returningClientLeadsRes.error
      ? []
      : (returningClientLeadsRes.data ?? []).flatMap((row) => {
          try {
            return [mapReturningClientLead(row)];
          } catch {
            return [];
          }
        }),
    materialOrders: materialOrdersRes.error ? [] : (materialOrdersRes.data ?? []).map(mapMaterialOrder),
    materialOrderLines: materialOrderLinesRes.error
      ? []
      : (materialOrderLinesRes.data ?? []).map(mapMaterialOrderLine),
    materialOrderTemplates: materialOrderTemplatesRes.error
      ? []
      : (materialOrderTemplatesRes.data ?? []).map(mapMaterialOrderTemplate),
    materialOrderTemplateLines: materialOrderTemplateLinesRes.error
      ? []
      : (materialOrderTemplateLinesRes.data ?? []).map(mapMaterialOrderTemplateLine),
    eagleviewOrders: eagleviewOrdersRes.error
      ? []
      : mapRows(eagleviewOrdersRes.data, mapEagleviewOrder),
    automations: automationsRes.error ? [] : mapRows(automationsRes.data, mapAutomation),
    automationRuns: automationRunsRes.error ? [] : mapRows(automationRunsRes.data, mapAutomationRun),
    automationTemplates: automationTemplatesRes.error
      ? []
      : mapRows(automationTemplatesRes.data, mapAutomationTemplate),
  };

  return {
    state,
    team: state.staff.map((member) => member.name),
    messagesError: messagesRes.error ? TEXTS_UNAVAILABLE : null,
  };
}

type NotificationGroupRow = { staff_id: string; group_key: string };

async function loadNotificationGroups(supabase: Client, companyId: string): Promise<NotificationGroupRow[]> {
  try {
    const { data, error } = await limitBookQuery(() =>
      supabase
        .from("notification_group_members")
        .select("staff_id, group_key")
        .eq("company_id", companyId),
    );
    return error ? [] : (data ?? []);
  } catch {
    return [];
  }
}

function attachNotificationGroups(book: CompanyBook, rows: NotificationGroupRow[]): CompanyBook {
  if (!rows.length) return book;
  const byStaff = new Map<string, NotificationGroupKey[]>();
  for (const row of rows) {
    if (!isNotificationGroupKey(row.group_key)) continue;
    const current = byStaff.get(row.staff_id) ?? [];
    if (!current.includes(row.group_key)) current.push(row.group_key);
    byStaff.set(row.staff_id, current);
  }
  return {
    ...book,
    state: {
      ...book.state,
      staff: book.state.staff.map((member) => ({
        ...member,
        notificationGroups: byStaff.get(member.id) ?? [],
      })),
    },
  };
}

/**
 * Core tables unblock the desk. Photos, mail, files, and audit history stream in after.
 * Everything starts at once, but core queries (team memberships and notification groups
 * included) take the limiter's free slots first, so the deferred tables cannot delay the
 * first paint. Notification groups are read once and shared by both results.
 */
export function loadCompanyBook(supabase: Client, companyId: string) {
  const corePromise = queryCore(supabase, companyId);
  const membershipsPromise = selectAllRows(() =>
    supabase
      .from("team_memberships")
      .select("staff_id, team_id")
      .eq("company_id", companyId),
  );
  const groupsPromise = loadNotificationGroups(supabase, companyId);
  const messagesPromise = loadMessages(supabase, companyId);
  const deferredPromise = queryDeferred(supabase, companyId, messagesPromise);
  const withMemberships = Promise.all([corePromise, membershipsPromise, groupsPromise]).then(
    ([core, memberships, groups]) => ({
      core,
      memberships: memberships.error ? [] : (memberships.data ?? []),
      groups,
    }),
  );
  return {
    core: withMemberships.then(({ core, memberships, groups }) =>
      attachNotificationGroups(assembleBook(core, emptyDeferred(), memberships), groups),
    ),
    full: Promise.all([withMemberships, deferredPromise]).then(([{ core, memberships, groups }, deferred]) =>
      attachNotificationGroups(assembleBook(core, deferred, memberships), groups),
    ),
  };
}

export async function fetchCompanyBook(supabase: Client, companyId: string) {
  return loadCompanyBook(supabase, companyId).full;
}
