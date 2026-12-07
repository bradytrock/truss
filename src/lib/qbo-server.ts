import {
  exchangeQboCode,
  isQboOAuthConfigured,
  intuitEnvironment,
  qboQuery,
  qboRequest,
  refreshQboAccessToken,
  revokeQboToken,
  type QboConnectionPublic,
  type QboTokenBundle,
} from "@/lib/qbo";
import {
  buildQboBillPayload,
  buildQboCustomerPayload,
  buildQboInvoicePayload,
  buildQboPaymentPayload,
  classifyQboApiError,
  qboDisplayName,
  type QboConflict,
} from "@/lib/qbo-sync";
import { resolveCustomerName } from "@/lib/parties";
import { expenseCategoriesOrDefaults } from "@/lib/expense-categories";
import type { Database } from "@/lib/supabase/database.types";
import type {
  Client,
  Contact,
  Expense,
  ExpenseCategory,
  Invoice,
  InvoiceLine,
  Job,
  Opportunity,
  Payment,
} from "@/lib/types";
import type { SupabaseClient } from "@supabase/supabase-js";

type ClientDb = SupabaseClient<Database>;

export type QboEntityMapRow = {
  kind: string;
  local_id: string;
  qbo_id: string;
  qbo_sync_token: string;
  display_name: string;
};

export function mapQboConnection(
  row: Database["public"]["Tables"]["qbo_connections"]["Row"] | null | undefined,
): QboConnectionPublic | null {
  if (!row) return null;
  return {
    linked: Boolean(row.linked),
    linkedAt: row.linked_at,
    realmId: row.realm_id ?? "",
    companyName: row.company_name ?? "",
    sandbox: Boolean(row.sandbox),
    preferred: Boolean(row.preferred),
    defaultItemName: row.default_item_name || "Services",
    defaultIncomeAccount: row.default_income_account || "Services",
    defaultExpenseAccount: row.default_expense_account || "Cost of Goods Sold",
    lastSyncAt: row.last_sync_at,
    lastError: row.last_error ?? "",
  };
}

export async function loadQboConnection(supabase: ClientDb, companyId: string) {
  const { data, error } = await supabase
    .from("qbo_connections")
    .select("*")
    .eq("company_id", companyId)
    .maybeSingle();
  if (error) return { error, connection: null, row: null };
  return { error: null, connection: mapQboConnection(data), row: data };
}

export async function loadQboCredentials(supabase: ClientDb): Promise<QboTokenBundle | null> {
  const { data, error } = await supabase.rpc("qbo_credentials");
  if (error || !data) return null;
  const row = Array.isArray(data) ? data[0] : data;
  if (!row || !row.linked) return null;
  return {
    realmId: row.realm_id ?? "",
    companyName: row.company_name ?? "",
    sandbox: Boolean(row.sandbox),
    linked: Boolean(row.linked),
    refreshToken: row.refresh_token ?? "",
    accessToken: row.access_token ?? "",
    expiresAt: row.token_expires_at ? Date.parse(row.token_expires_at) : 0,
    refreshExpiresAt: row.refresh_token_expires_at ? Date.parse(row.refresh_token_expires_at) : null,
  };
}

export async function ensureQboAccessToken(supabase: ClientDb): Promise<
  | { ok: true; tokens: QboTokenBundle }
  | { ok: false; error: string }
> {
  if (!isQboOAuthConfigured()) {
    return { ok: false, error: "QuickBooks Online OAuth is not configured on this host." };
  }
  const tokens = await loadQboCredentials(supabase);
  if (!tokens?.linked || !tokens.realmId) {
    return { ok: false, error: "Connect QuickBooks Online under Settings → Integrations → QuickBooks." };
  }
  if (tokens.accessToken && tokens.expiresAt > Date.now() + 60_000) {
    return { ok: true, tokens };
  }
  if (!tokens.refreshToken) {
    return { ok: false, error: "QuickBooks Online refresh token is missing. Reconnect the company." };
  }
  try {
    const refreshed = await refreshQboAccessToken(tokens.refreshToken);
    const expiresAt = Date.now() + (refreshed.expires_in ?? 3600) * 1000;
    const refreshExpiresAt = refreshed.x_refresh_token_expires_in
      ? Date.now() + refreshed.x_refresh_token_expires_in * 1000
      : tokens.refreshExpiresAt;
    await supabase.rpc("save_qbo_tokens", {
      p_realm_id: tokens.realmId,
      p_company_name: tokens.companyName,
      p_sandbox: tokens.sandbox,
      p_refresh_token: refreshed.refresh_token ?? tokens.refreshToken,
      p_access_token: refreshed.access_token ?? "",
      p_token_expires_at: new Date(expiresAt).toISOString(),
      p_refresh_token_expires_at: refreshExpiresAt ? new Date(refreshExpiresAt).toISOString() : null,
    });
    return {
      ok: true,
      tokens: {
        ...tokens,
        accessToken: refreshed.access_token ?? tokens.accessToken,
        refreshToken: refreshed.refresh_token ?? tokens.refreshToken,
        expiresAt,
        refreshExpiresAt,
      },
    };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Could not refresh QuickBooks Online access.",
    };
  }
}

export async function saveQboOAuthTokens(
  supabase: ClientDb,
  input: {
    code: string;
    origin: string;
    realmId: string;
  },
) {
  const tokens = await exchangeQboCode(input.code, input.origin);
  const expiresAt = Date.now() + (tokens.expires_in ?? 3600) * 1000;
  const refreshExpiresAt = tokens.x_refresh_token_expires_in
    ? Date.now() + tokens.x_refresh_token_expires_in * 1000
    : null;
  const sandbox = intuitEnvironment() === "sandbox";
  let companyName = "";
  if (tokens.access_token) {
    const info = await qboRequest<{
      CompanyInfo?: { CompanyName?: string };
      QueryResponse?: { CompanyInfo?: Array<{ CompanyName?: string }> };
    }>({
      accessToken: tokens.access_token,
      realmId: input.realmId,
      sandbox,
      path: "/companyinfo/" + encodeURIComponent(input.realmId),
    });
    if (info.ok) {
      companyName =
        info.data.CompanyInfo?.CompanyName ||
        info.data.QueryResponse?.CompanyInfo?.[0]?.CompanyName ||
        "";
    }
  }
  const { error } = await supabase.rpc("save_qbo_tokens", {
    p_realm_id: input.realmId,
    p_company_name: companyName,
    p_sandbox: sandbox,
    p_refresh_token: tokens.refresh_token ?? "",
    p_access_token: tokens.access_token ?? "",
    p_token_expires_at: new Date(expiresAt).toISOString(),
    p_refresh_token_expires_at: refreshExpiresAt ? new Date(refreshExpiresAt).toISOString() : null,
  });
  if (error) throw error;
  return { companyName, sandbox };
}

export async function disconnectQboCompany(supabase: ClientDb) {
  const tokens = await loadQboCredentials(supabase);
  if (tokens?.refreshToken) await revokeQboToken(tokens.refreshToken);
  else if (tokens?.accessToken) await revokeQboToken(tokens.accessToken);
  const { error } = await supabase.rpc("disconnect_qbo");
  if (error) throw error;
}

export async function loadEntityMaps(supabase: ClientDb, companyId: string) {
  const { data, error } = await supabase
    .from("qbo_entity_maps")
    .select("kind, local_id, qbo_id, qbo_sync_token, display_name")
    .eq("company_id", companyId);
  if (error) return { error, maps: [] as QboEntityMapRow[] };
  return { error: null, maps: (data ?? []) as QboEntityMapRow[] };
}

function mapLookup(maps: QboEntityMapRow[], kind: string, localId: string) {
  return maps.find((row) => row.kind === kind && row.local_id === localId) ?? null;
}

async function rememberMap(
  supabase: ClientDb,
  maps: QboEntityMapRow[],
  input: { kind: string; localId: string; qboId: string; syncToken?: string; displayName?: string },
) {
  await supabase.rpc("upsert_qbo_entity_map", {
    p_kind: input.kind,
    p_local_id: input.localId,
    p_qbo_id: input.qboId,
    p_qbo_sync_token: input.syncToken ?? "",
    p_display_name: input.displayName ?? "",
  });
  const existing = mapLookup(maps, input.kind, input.localId);
  if (existing) {
    existing.qbo_id = input.qboId;
    existing.qbo_sync_token = input.syncToken ?? "";
    existing.display_name = input.displayName ?? existing.display_name;
  } else {
    maps.push({
      kind: input.kind,
      local_id: input.localId,
      qbo_id: input.qboId,
      qbo_sync_token: input.syncToken ?? "",
      display_name: input.displayName ?? "",
    });
  }
}

async function findOrCreateByDisplayName(input: {
  tokens: QboTokenBundle;
  entity: "Customer" | "Vendor" | "Item" | "Account";
  displayName: string;
  createBody: Record<string, unknown>;
}): Promise<{ ok: true; id: string; syncToken: string; name: string } | { ok: false; conflict: QboConflict }> {
  const escaped = input.displayName.replace(/'/g, "\\'");
  const query = await qboRequest<{
    QueryResponse?: Record<string, Array<{ Id?: string; SyncToken?: string; DisplayName?: string; Name?: string }>>;
  }>({
    accessToken: input.tokens.accessToken,
    realmId: input.tokens.realmId,
    sandbox: input.tokens.sandbox,
    path: "/query",
    query: {
      query: qboQuery(
        input.entity,
        input.entity === "Item" || input.entity === "Account"
          ? `Name = '${escaped}'`
          : `DisplayName = '${escaped}'`,
        1,
      ),
    },
  });
  if (!query.ok) {
    return { ok: false, conflict: classifyQboApiError(query.error) };
  }
  const list = query.data.QueryResponse?.[input.entity] ?? [];
  const hit = list[0];
  if (hit?.Id) {
    return {
      ok: true,
      id: hit.Id,
      syncToken: hit.SyncToken ?? "0",
      name: hit.DisplayName || hit.Name || input.displayName,
    };
  }
  const created = await qboRequest<Record<string, { Id?: string; SyncToken?: string; DisplayName?: string; Name?: string }>>({
    accessToken: input.tokens.accessToken,
    realmId: input.tokens.realmId,
    sandbox: input.tokens.sandbox,
    method: "POST",
    path: `/${input.entity.toLowerCase()}`,
    body: input.createBody,
  });
  if (!created.ok) {
    return { ok: false, conflict: classifyQboApiError(created.error) };
  }
  const entity = created.data[input.entity];
  if (!entity?.Id) {
    return {
      ok: false,
      conflict: { kind: "api_error", message: `QuickBooks Online did not return a ${input.entity} id.` },
    };
  }
  return {
    ok: true,
    id: entity.Id,
    syncToken: entity.SyncToken ?? "0",
    name: entity.DisplayName || entity.Name || input.displayName,
  };
}

export type QboSyncBook = {
  invoices: Invoice[];
  invoiceLines: InvoiceLine[];
  expenses: Expense[];
  payments: Payment[];
  jobs: Job[];
  contacts: Contact[];
  clients: Client[];
  opportunities: Opportunity[];
  expenseCategories: ExpenseCategory[];
};

export type QboSyncResult = {
  kind: "invoice" | "expense" | "payment";
  id: string;
  ok: boolean;
  qboId?: string;
  conflict?: QboConflict;
  message: string;
};

async function ensureCustomerAndJob(input: {
  supabase: ClientDb;
  tokens: QboTokenBundle;
  maps: QboEntityMapRow[];
  invoice?: Invoice;
  expense?: Expense;
  payment?: Payment;
  job?: Job;
  book: QboSyncBook;
}): Promise<{ ok: true; customerId: string; customerName: string } | { ok: false; conflict: QboConflict }> {
  const job = input.job;
  const customerName = resolveCustomerName(
    {
      clientId: input.invoice?.clientId ?? job?.clientId ?? null,
      jobId: job?.id ?? input.invoice?.jobId ?? null,
      primaryContactId: job?.primaryContactId ?? null,
    },
    {
      clients: input.book.clients,
      contacts: input.book.contacts,
      jobs: job ? [job] : input.book.jobs,
      opportunities: input.book.opportunities,
    },
  );
  const parentName = qboDisplayName({ customerName });
  let parentMap = mapLookup(input.maps, "customer", job?.clientId || customerName);
  if (!parentMap?.qbo_id) {
    const parent = await findOrCreateByDisplayName({
      tokens: input.tokens,
      entity: "Customer",
      displayName: parentName,
      createBody: buildQboCustomerPayload({
        displayName: parentName,
        street: job?.street,
        city: job?.city,
        state: job?.state,
        postalCode: job?.postalCode,
        phone: input.book.contacts.find((c) => c.id === job?.primaryContactId)?.phone,
      }),
    });
    if (!parent.ok) return parent;
    await rememberMap(input.supabase, input.maps, {
      kind: "customer",
      localId: job?.clientId || customerName,
      qboId: parent.id,
      syncToken: parent.syncToken,
      displayName: parent.name,
    });
    parentMap = mapLookup(input.maps, "customer", job?.clientId || customerName);
  }

  if (!job) {
    return {
      ok: true,
      customerId: parentMap!.qbo_id,
      customerName: parentMap!.display_name || parentName,
    };
  }

  let jobMap = mapLookup(input.maps, "job", job.id);
  if (!jobMap?.qbo_id) {
    const jobName = qboDisplayName({ customerName, jobCode: job.code, jobName: job.name }, true);
    const child = await findOrCreateByDisplayName({
      tokens: input.tokens,
      entity: "Customer",
      displayName: jobName,
      createBody: buildQboCustomerPayload({
        displayName: jobName,
        street: job.street,
        city: job.city,
        state: job.state,
        postalCode: job.postalCode,
        parentId: parentMap!.qbo_id,
        asJob: true,
      }),
    });
    if (!child.ok) return child;
    await rememberMap(input.supabase, input.maps, {
      kind: "job",
      localId: job.id,
      qboId: child.id,
      syncToken: child.syncToken,
      displayName: child.name,
    });
    jobMap = mapLookup(input.maps, "job", job.id);
  }
  return {
    ok: true,
    customerId: jobMap!.qbo_id,
    customerName: jobMap!.display_name || job.name,
  };
}

async function ensureServiceItem(input: {
  supabase: ClientDb;
  tokens: QboTokenBundle;
  maps: QboEntityMapRow[];
  itemName: string;
}): Promise<{ ok: true; itemId: string; itemName: string } | { ok: false; conflict: QboConflict }> {
  const localId = "default_item";
  const existing = mapLookup(input.maps, "item", localId);
  if (existing?.qbo_id) return { ok: true, itemId: existing.qbo_id, itemName: existing.display_name || input.itemName };
  const created = await findOrCreateByDisplayName({
    tokens: input.tokens,
    entity: "Item",
    displayName: input.itemName,
    createBody: {
      Name: input.itemName.slice(0, 100),
      Type: "Service",
      IncomeAccountRef: { name: "Services" },
    },
  });
  if (!created.ok) return created;
  await rememberMap(input.supabase, input.maps, {
    kind: "item",
    localId,
    qboId: created.id,
    syncToken: created.syncToken,
    displayName: created.name,
  });
  return { ok: true, itemId: created.id, itemName: created.name };
}

async function ensureExpenseAccount(input: {
  supabase: ClientDb;
  tokens: QboTokenBundle;
  maps: QboEntityMapRow[];
  accountName: string;
  localId: string;
}): Promise<{ ok: true; accountId: string; accountName: string } | { ok: false; conflict: QboConflict }> {
  const existing = mapLookup(input.maps, "account", input.localId);
  if (existing?.qbo_id) {
    return { ok: true, accountId: existing.qbo_id, accountName: existing.display_name || input.accountName };
  }
  const created = await findOrCreateByDisplayName({
    tokens: input.tokens,
    entity: "Account",
    displayName: input.accountName,
    createBody: {
      Name: input.accountName.slice(0, 100),
      AccountType: "Cost of Goods Sold",
    },
  });
  if (!created.ok) return created;
  await rememberMap(input.supabase, input.maps, {
    kind: "account",
    localId: input.localId,
    qboId: created.id,
    syncToken: created.syncToken,
    displayName: created.name,
  });
  return { ok: true, accountId: created.id, accountName: created.name };
}

async function ensureVendor(input: {
  supabase: ClientDb;
  tokens: QboTokenBundle;
  maps: QboEntityMapRow[];
  vendorName: string;
}): Promise<{ ok: true; vendorId: string; vendorName: string } | { ok: false; conflict: QboConflict }> {
  const localId = input.vendorName.trim().toLowerCase();
  const existing = mapLookup(input.maps, "vendor", localId);
  if (existing?.qbo_id) {
    return { ok: true, vendorId: existing.qbo_id, vendorName: existing.display_name || input.vendorName };
  }
  const created = await findOrCreateByDisplayName({
    tokens: input.tokens,
    entity: "Vendor",
    displayName: input.vendorName.trim(),
    createBody: { DisplayName: input.vendorName.trim().slice(0, 100) },
  });
  if (!created.ok) return created;
  await rememberMap(input.supabase, input.maps, {
    kind: "vendor",
    localId,
    qboId: created.id,
    syncToken: created.syncToken,
    displayName: created.name,
  });
  return { ok: true, vendorId: created.id, vendorName: created.name };
}

export async function syncQboInvoice(input: {
  supabase: ClientDb;
  companyId: string;
  tokens: QboTokenBundle;
  maps: QboEntityMapRow[];
  connection: QboConnectionPublic;
  invoiceId: string;
  book: QboSyncBook;
}): Promise<QboSyncResult> {
  const invoice = input.book.invoices.find((row) => row.id === input.invoiceId);
  if (!invoice) {
    return { kind: "invoice", id: input.invoiceId, ok: false, message: "Invoice not found.", conflict: { kind: "api_error", message: "Invoice not found." } };
  }
  const job = invoice.jobId ? input.book.jobs.find((row) => row.id === invoice.jobId) : undefined;
  const lines = input.book.invoiceLines.filter((line) => line.invoiceId === invoice.id);
  const customer = await ensureCustomerAndJob({
    supabase: input.supabase,
    tokens: input.tokens,
    maps: input.maps,
    invoice,
    job,
    book: input.book,
  });
  if (!customer.ok) {
    return { kind: "invoice", id: invoice.id, ok: false, message: customer.conflict.message, conflict: customer.conflict };
  }
  const item = await ensureServiceItem({
    supabase: input.supabase,
    tokens: input.tokens,
    maps: input.maps,
    itemName: input.connection.defaultItemName || "Services",
  });
  if (!item.ok) {
    return { kind: "invoice", id: invoice.id, ok: false, message: item.conflict.message, conflict: item.conflict };
  }
  const built = buildQboInvoicePayload({
    invoice,
    lines,
    customerId: customer.customerId,
    customerName: customer.customerName,
    itemId: item.itemId,
    itemName: item.itemName,
  });
  if (built.conflict) {
    return { kind: "invoice", id: invoice.id, ok: false, message: built.conflict.message, conflict: built.conflict };
  }
  const existing = mapLookup(input.maps, "invoice", invoice.id);
  const body = existing?.qbo_id
    ? { ...built.payload, Id: existing.qbo_id, SyncToken: existing.qbo_sync_token || "0", sparse: true }
    : built.payload;
  const posted = await qboRequest<{ Invoice?: { Id?: string; SyncToken?: string } }>({
    accessToken: input.tokens.accessToken,
    realmId: input.tokens.realmId,
    sandbox: input.tokens.sandbox,
    method: "POST",
    path: "/invoice",
    body,
  });
  if (!posted.ok) {
    const conflict = classifyQboApiError(posted.error);
    await markLocalStatus(input.supabase, "invoices", invoice.id, "error");
    return { kind: "invoice", id: invoice.id, ok: false, message: conflict.message, conflict };
  }
  const qboId = posted.data.Invoice?.Id ?? "";
  await rememberMap(input.supabase, input.maps, {
    kind: "invoice",
    localId: invoice.id,
    qboId,
    syncToken: posted.data.Invoice?.SyncToken ?? "0",
    displayName: invoice.number,
  });
  await markLocalStatus(input.supabase, "invoices", invoice.id, "entered", qboId);
  return { kind: "invoice", id: invoice.id, ok: true, qboId, message: `Posted invoice ${invoice.number}.` };
}

export async function syncQboExpense(input: {
  supabase: ClientDb;
  companyId: string;
  tokens: QboTokenBundle;
  maps: QboEntityMapRow[];
  connection: QboConnectionPublic;
  expenseId: string;
  book: QboSyncBook;
}): Promise<QboSyncResult> {
  const expense = input.book.expenses.find((row) => row.id === input.expenseId);
  if (!expense) {
    return { kind: "expense", id: input.expenseId, ok: false, message: "Expense not found.", conflict: { kind: "api_error", message: "Expense not found." } };
  }
  const categories = expenseCategoriesOrDefaults(input.book.expenseCategories);
  const job = expense.jobId ? input.book.jobs.find((row) => row.id === expense.jobId) : undefined;
  const vendor = await ensureVendor({
    supabase: input.supabase,
    tokens: input.tokens,
    maps: input.maps,
    vendorName: expense.vendor,
  });
  if (!vendor.ok) {
    return { kind: "expense", id: expense.id, ok: false, message: vendor.conflict.message, conflict: vendor.conflict };
  }
  const accountName =
    categories.find((item) => item.key === expense.account)?.qbAccountName ||
    input.connection.defaultExpenseAccount ||
    "Cost of Goods Sold";
  const account = await ensureExpenseAccount({
    supabase: input.supabase,
    tokens: input.tokens,
    maps: input.maps,
    accountName,
    localId: expense.account || "expense",
  });
  if (!account.ok) {
    return { kind: "expense", id: expense.id, ok: false, message: account.conflict.message, conflict: account.conflict };
  }
  let customerId: string | null = null;
  let customerName: string | undefined;
  if (job) {
    const customer = await ensureCustomerAndJob({
      supabase: input.supabase,
      tokens: input.tokens,
      maps: input.maps,
      expense,
      job,
      book: input.book,
    });
    if (!customer.ok) {
      return { kind: "expense", id: expense.id, ok: false, message: customer.conflict.message, conflict: customer.conflict };
    }
    customerId = customer.customerId;
    customerName = customer.customerName;
  }
  const built = buildQboBillPayload({
    expense,
    job,
    vendorId: vendor.vendorId,
    vendorName: vendor.vendorName,
    accountId: account.accountId,
    accountName: account.accountName,
    customerId,
    customerName,
    categories,
  });
  if (built.conflict) {
    return { kind: "expense", id: expense.id, ok: false, message: built.conflict.message, conflict: built.conflict };
  }
  const existing = mapLookup(input.maps, "bill", expense.id);
  const body = existing?.qbo_id
    ? { ...built.payload, Id: existing.qbo_id, SyncToken: existing.qbo_sync_token || "0", sparse: true }
    : built.payload;
  const posted = await qboRequest<{ Bill?: { Id?: string; SyncToken?: string } }>({
    accessToken: input.tokens.accessToken,
    realmId: input.tokens.realmId,
    sandbox: input.tokens.sandbox,
    method: "POST",
    path: "/bill",
    body,
  });
  if (!posted.ok) {
    const conflict = classifyQboApiError(posted.error);
    await markLocalStatus(input.supabase, "expenses", expense.id, "error", undefined, "Bill");
    return { kind: "expense", id: expense.id, ok: false, message: conflict.message, conflict };
  }
  const qboId = posted.data.Bill?.Id ?? "";
  await rememberMap(input.supabase, input.maps, {
    kind: "bill",
    localId: expense.id,
    qboId,
    syncToken: posted.data.Bill?.SyncToken ?? "0",
    displayName: expense.number,
  });
  await markLocalStatus(input.supabase, "expenses", expense.id, "entered", qboId, "Bill");
  return { kind: "expense", id: expense.id, ok: true, qboId, message: `Posted bill ${expense.number}.` };
}

export async function syncQboPayment(input: {
  supabase: ClientDb;
  companyId: string;
  tokens: QboTokenBundle;
  maps: QboEntityMapRow[];
  connection: QboConnectionPublic;
  paymentId: string;
  book: QboSyncBook;
}): Promise<QboSyncResult> {
  const payment = input.book.payments.find((row) => row.id === input.paymentId);
  if (!payment) {
    return { kind: "payment", id: input.paymentId, ok: false, message: "Payment not found.", conflict: { kind: "api_error", message: "Payment not found." } };
  }
  const invoice = payment.invoiceId
    ? input.book.invoices.find((row) => row.id === payment.invoiceId)
    : undefined;
  const job =
    (payment.jobId ? input.book.jobs.find((row) => row.id === payment.jobId) : undefined) ||
    (invoice?.jobId ? input.book.jobs.find((row) => row.id === invoice.jobId) : undefined);
  const customer = await ensureCustomerAndJob({
    supabase: input.supabase,
    tokens: input.tokens,
    maps: input.maps,
    invoice,
    payment,
    job,
    book: input.book,
  });
  if (!customer.ok) {
    return { kind: "payment", id: payment.id, ok: false, message: customer.conflict.message, conflict: customer.conflict };
  }
  const invoiceMap = invoice ? mapLookup(input.maps, "invoice", invoice.id) : null;
  const invoiceQboId = invoiceMap?.qbo_id || null;
  const built = buildQboPaymentPayload({
    payment,
    invoice,
    customerId: customer.customerId,
    customerName: customer.customerName,
    invoiceQboId,
  });
  if (built.conflict) {
    return { kind: "payment", id: payment.id, ok: false, message: built.conflict.message, conflict: built.conflict };
  }
  const posted = await qboRequest<{ Payment?: { Id?: string; SyncToken?: string } }>({
    accessToken: input.tokens.accessToken,
    realmId: input.tokens.realmId,
    sandbox: input.tokens.sandbox,
    method: "POST",
    path: "/payment",
    body: built.payload,
  });
  if (!posted.ok) {
    const conflict = classifyQboApiError(posted.error);
    await markLocalStatus(input.supabase, "payments", payment.id, "error");
    return { kind: "payment", id: payment.id, ok: false, message: conflict.message, conflict };
  }
  const qboId = posted.data.Payment?.Id ?? "";
  await rememberMap(input.supabase, input.maps, {
    kind: "payment",
    localId: payment.id,
    qboId,
    syncToken: posted.data.Payment?.SyncToken ?? "0",
    displayName: payment.reference || payment.method,
  });
  await markLocalStatus(input.supabase, "payments", payment.id, "entered", qboId);
  return { kind: "payment", id: payment.id, ok: true, qboId, message: "Posted payment." };
}

async function markLocalStatus(
  supabase: ClientDb,
  table: "invoices" | "expenses" | "payments",
  id: string,
  status: "entered" | "error" | "queued",
  txnId?: string,
  txnKind?: string,
) {
  if (table === "invoices") {
    await supabase
      .from("invoices")
      .update({
        qb_status: status,
        ...(txnId != null ? { qb_txn_id: txnId } : {}),
      })
      .eq("id", id);
    return;
  }
  if (table === "payments") {
    await supabase
      .from("payments")
      .update({
        qb_status: status,
        ...(txnId != null ? { qb_txn_id: txnId } : {}),
      })
      .eq("id", id);
    return;
  }
  await supabase
    .from("expenses")
    .update({
      qb_status: status,
      ...(txnId != null ? { qb_txn_id: txnId } : {}),
      ...(txnKind ? { qb_txn_kind: txnKind } : {}),
    })
    .eq("id", id);
}

export async function recordQboSyncMeta(
  supabase: ClientDb,
  companyId: string,
  input: { error?: string | null },
) {
  await supabase
    .from("qbo_connections")
    .update({
      last_sync_at: new Date().toISOString(),
      last_error: input.error?.trim() || "",
      updated_at: new Date().toISOString(),
    })
    .eq("company_id", companyId);
}
