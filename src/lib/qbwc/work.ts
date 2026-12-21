import { resolveCustomerName } from "@/lib/parties";
import type {
  Client,
  Contact,
  Expense,
  ExpenseAccount,
  Invoice,
  InvoiceLine,
  Job,
  Opportunity,
  Payment,
} from "@/lib/types";
import { expenseChartLabel } from "@/lib/expense-categories";
import { qbChartAccountLabel } from "@/lib/qbwc/accounts";
import { customerAliasName, customerJobFullName, qbName, type QbInvoiceLine } from "@/lib/qbwc/qbxml";

export const DEFAULT_QB_ITEM = "Contract work";
export const DEFAULT_QB_BANK = "Checking";
export const DEFAULT_QB_CC = "Credit Card";

export type QbwcStep =
  | "customer_query"
  | "customer_add"
  | "customer_alias_query"
  | "customer_alias_add"
  | "job_query"
  | "job_add"
  | "item_query"
  | "item_add"
  | "invoice_add"
  | "vendor_query"
  | "vendor_add"
  | "vendor_list_query"
  | "account_query"
  | "expense_add"
  | "txn_void"
  | "payment_add";

/** Session step may carry `+alias` so later requests hang the job under `Name Cust` without extra SQL. */
export const QBWC_ALIAS_FLAG = "+alias";

export function splitQbwcStep(raw: string): { step: QbwcStep; useAlias: boolean } {
  const useAlias = raw.endsWith(QBWC_ALIAS_FLAG);
  const step = (useAlias ? raw.slice(0, -QBWC_ALIAS_FLAG.length) : raw) as QbwcStep;
  return { step, useAlias };
}

export function taggedQbwcStep(step: QbwcStep, useAlias: boolean) {
  if (!useAlias) return step;
  if (
    step === "customer_query" ||
    step === "customer_add" ||
    step === "customer_alias_query" ||
    step === "customer_alias_add" ||
    step === "vendor_query" ||
    step === "vendor_add" ||
    step === "vendor_list_query"
  ) {
    return step;
  }
  return `${step}${QBWC_ALIAS_FLAG}`;
}

/** Job expenses and payments must hang on a Customer:Job ListID. */
export function resolveQbwcStep(rawStep: string, work?: QbwcWork | null) {
  const { step, useAlias } = splitQbwcStep(rawStep);
  if (work?.kind === "payment") {
    if (step === "payment_add" && work.hasJob && !work.jobListId?.trim()) {
      return taggedQbwcStep("job_query", useAlias);
    }
    return rawStep;
  }
  if (work?.kind !== "expense") return rawStep;
  const posting = step === "expense_add" || step === "txn_void" || step === "account_query";
  if (!posting) return rawStep;
  if (work.hasJob && !work.jobListId?.trim()) {
    return taggedQbwcStep("job_query", useAlias);
  }
  if ((step === "expense_add" || step === "txn_void") && !work.accountListId?.trim()) {
    return taggedQbwcStep("account_query", useAlias);
  }
  return rawStep;
}

export type QbInvoiceWork = {
  kind: "invoice";
  invoiceId: string;
  number: string;
  name: string;
  issuedAt: string;
  dueAt: string | null;
  notes: string;
  customerName: string;
  jobCode: string;
  jobName: string;
  street: string;
  city: string;
  state: string;
  postalCode: string;
  phone: string;
  itemName: string;
  lines: QbInvoiceLine[];
  customerListId?: string;
  jobListId?: string;
};

export type QbExpenseWork = {
  kind: "expense";
  expenseId: string;
  number: string;
  /** Vendor invoice or receipt number. Empty when the slip has none. */
  invoiceNumber: string;
  vendor: string;
  accountName: string;
  /** Chart account number, e.g. 53600. Empty on payloads from before the chart map. */
  accountNumber: string;
  amount: number;
  payWith: "credit_card" | "bill";
  txnDate: string;
  memo: string;
  payAccount: string;
  customerName: string;
  jobCode: string;
  jobName: string;
  street: string;
  city: string;
  state: string;
  postalCode: string;
  phone: string;
  hasJob: boolean;
  customerListId?: string;
  jobListId?: string;
  /** ListID of the numbered chart account the bill line must hit. */
  accountListId?: string;
  /** Previous Check, unattached Bill, or credit card charge TxnID to void before posting the job bill. */
  replaceTxnId?: string;
  replaceTxnKind?: "check" | "bill" | "credit_card";
};

export type QbPaymentWork = {
  kind: "payment";
  paymentId: string;
  amount: number;
  txnDate: string;
  reference: string;
  memo: string;
  customerName: string;
  jobCode: string;
  jobName: string;
  invoiceNumber: string;
  invoiceTxnId: string;
  depositAccount: string;
  hasJob: boolean;
  street?: string;
  city?: string;
  state?: string;
  postalCode?: string;
  phone?: string;
  customerListId?: string;
  jobListId?: string;
};

export type QbVendorSyncWork = {
  kind: "vendor_sync";
  iteratorId: string;
};

export type QbwcWork = QbInvoiceWork | QbExpenseWork | QbPaymentWork | QbVendorSyncWork;

export function invoicePushBlocked(input: {
  invoice: Invoice;
  job?: Job;
  lines: InvoiceLine[];
}): string | null {
  if (input.invoice.status === "void") return "Voided invoices stay out of QuickBooks.";
  if (!input.job) return "Assign this invoice to a job so QuickBooks can hang it on Customer:Job.";
  if (input.lines.length === 0) return "Add line items first. The connector will not guess amounts.";
  return null;
}

export function invoiceReadyReason(input: {
  invoice: Invoice;
  job?: Job;
  lines: InvoiceLine[];
}): string | null {
  if (input.invoice.qbStatus === "entered") return "Already entered in QuickBooks.";
  if (input.invoice.qbStatus === "error") {
    return "QuickBooks rejected this last time. Retry after you fix the customer, job, or item name.";
  }
  return invoicePushBlocked(input);
}

export function workFromInvoice(input: {
  invoice: Invoice;
  job: Job;
  lines: InvoiceLine[];
  customerName: string;
  phone?: string;
  itemName?: string;
}): QbInvoiceWork {
  const lines = [...input.lines]
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((line) => ({
      description: line.description.trim() || input.invoice.name,
      quantity: line.quantity,
      unit: line.unit,
      unitCost: line.unitCost,
    }));
  return {
    kind: "invoice",
    invoiceId: input.invoice.id,
    number: input.invoice.number,
    name: input.invoice.name,
    issuedAt: input.invoice.issuedAt,
    dueAt: input.invoice.dueAt,
    notes: input.invoice.notes,
    customerName: input.customerName.trim() || "Homeowner",
    jobCode: input.job.code.trim() || input.job.name,
    jobName: input.job.name,
    street: input.job.street,
    city: input.job.city,
    state: input.job.state,
    postalCode: input.job.postalCode,
    phone: input.phone ?? "",
    itemName: qbName(input.itemName?.trim() || DEFAULT_QB_ITEM),
    lines,
  };
}

export function workFromBook(input: {
  invoice: Invoice;
  job?: Job;
  lines: InvoiceLine[];
  contacts: Contact[];
  clients: Client[];
  opportunities: Opportunity[];
  itemName?: string;
}): { work: QbInvoiceWork; blocked: string | null } {
  const blocked = invoiceReadyReason({
    invoice: input.invoice,
    job: input.job,
    lines: input.lines,
  });
  if (blocked || !input.job) {
    return {
      blocked: blocked || "Assign this invoice to a job so QuickBooks can hang it on Customer:Job.",
      work: {
        kind: "invoice",
        invoiceId: input.invoice.id,
        number: input.invoice.number,
        name: input.invoice.name,
        issuedAt: input.invoice.issuedAt,
        dueAt: input.invoice.dueAt,
        notes: input.invoice.notes,
        customerName: "Homeowner",
        jobCode: "",
        jobName: "",
        street: "",
        city: "",
        state: "",
        postalCode: "",
        phone: "",
        itemName: input.itemName || DEFAULT_QB_ITEM,
        lines: [],
      },
    };
  }
  const customerName = resolveCustomerName(input.invoice, {
    clients: input.clients,
    contacts: input.contacts,
    jobs: [input.job],
    opportunities: input.opportunities,
  });
  const contact =
    input.contacts.find((item) => item.id === input.job?.primaryContactId) ??
    input.contacts.find((item) => item.clientId && item.clientId === input.invoice.clientId);
  return {
    blocked: null,
    work: workFromInvoice({
      invoice: input.invoice,
      job: input.job,
      lines: input.lines,
      customerName,
      phone: contact?.phone,
      itemName: input.itemName,
    }),
  };
}

/** Office and insurance may stay on the company. Everything else is a job cost. */
export const COMPANY_OVERHEAD_ACCOUNTS: ExpenseAccount[] = ["office", "insurance"];

const COMPANY_OVERHEAD = new Set<string>(COMPANY_OVERHEAD_ACCOUNTS);

export function expenseRequiresJob(
  account: string,
  categories?: readonly { key: string; requiresJob: boolean }[],
) {
  const match = categories?.find((item) => item.key === account);
  if (match) return match.requiresJob;
  return !COMPANY_OVERHEAD.has(account);
}

export function expensePushBlocked(input: {
  expense: Expense;
  job?: Job | null;
  categories?: readonly { key: string; requiresJob: boolean }[];
}) {
  const expense = input.expense;
  if (!expense.vendor.trim()) return "Add a vendor so QuickBooks has a payee.";
  if (!(expense.amount > 0)) return "That expense has no amount.";
  const needsJob = expenseRequiresJob(expense.account, input.categories) || Boolean(expense.jobId);
  if (!needsJob) return null;
  if (!expense.jobId) {
    return "Assign this expense to a job so QuickBooks costs it to Customer:Job, not company overhead.";
  }
  if (!input.job) {
    return "That job is missing. Pick a live job so QuickBooks can hang this on Customer:Job.";
  }
  return null;
}

export function paymentPushBlocked(input: { payment: Payment; invoice?: Invoice; job?: Job }) {
  if (!(input.payment.amount > 0)) return "That payment has no amount.";
  if (input.payment.invoiceId) {
    if (!input.invoice) return "That payment is missing its invoice.";
    if (input.invoice.qbStatus !== "entered") {
      return `Push ${input.invoice.number} to QuickBooks first, then push this payment.`;
    }
    if (input.invoice.jobId && input.payment.jobId && input.payment.jobId !== input.invoice.jobId) {
      return "Put this payment on the same job as the invoice so QuickBooks receives it on Customer:Job.";
    }
    return null;
  }
  if (!input.job) return "Assign this payment to an invoice or a job so QuickBooks knows the customer.";
  return null;
}

export function qbExpenseAccountName(
  account: string,
  categories?: readonly { key: string; qbAccountNumber: string; qbAccountName: string }[],
) {
  if (categories?.length) return expenseChartLabel(account, categories);
  return qbChartAccountLabel(account);
}

export function customerFullName(work: { customerName: string }) {
  return qbName(work.customerName);
}

export function billedCustomerName(work: { customerName: string }, useAlias: boolean) {
  const name = customerFullName(work);
  return useAlias ? customerAliasName(name) : name;
}

export function jobFullName(work: { customerName: string; jobCode: string; jobName?: string }, useAlias = false) {
  return customerJobFullName(billedCustomerName(work, useAlias), work.jobCode || work.jobName || "Job");
}

/** ReceivePayment CustomerRef must match the invoice customer — Customer:Job when the invoice hangs on a job. */
export function paymentCustomerRef(work: QbPaymentWork, useAlias = false) {
  return work.hasJob ? jobFullName(work, useAlias) : billedCustomerName(work, useAlias);
}

/** QuickBooks RefNumber: the vendor invoice when we logged one, otherwise the CRM expense number. */
export function expenseQbRefNumber(input: { number: string; invoiceNumber?: string | null }) {
  const invoice = input.invoiceNumber?.trim() ?? "";
  return invoice || input.number;
}

/** Leftover check from an earlier mistaken CheckAdd. */
export function expenseReplacesCheck(work: QbExpenseWork) {
  return (
    work.payWith === "bill" &&
    Boolean(work.replaceTxnId?.trim()) &&
    work.replaceTxnKind !== "bill" &&
    work.replaceTxnKind !== "credit_card"
  );
}

/** Bill already in A/P with no Customer:Job — void it, then add it on the job. */
export function expenseRepairsBill(work: QbExpenseWork) {
  return work.payWith === "bill" && Boolean(work.replaceTxnId?.trim()) && work.replaceTxnKind === "bill";
}

/** Credit card charge that should now be a vendor bill — void the charge, then add the bill. */
export function expenseReplacesCharge(work: QbExpenseWork) {
  return work.payWith === "bill" && Boolean(work.replaceTxnId?.trim()) && work.replaceTxnKind === "credit_card";
}

function resolvedIds(row: Record<string, unknown>) {
  return {
    ...(asString(row.customerListId) ? { customerListId: asString(row.customerListId) } : {}),
    ...(asString(row.jobListId) ? { jobListId: asString(row.jobListId) } : {}),
    ...(asString(row.accountListId) ? { accountListId: asString(row.accountListId) } : {}),
  };
}

export function parseWorkPayload(raw: unknown): QbwcWork | null {
  if (!raw || typeof raw !== "object") return null;
  const row = raw as Record<string, unknown>;
  const kind = asString(row.kind) || (row.expenseId ? "expense" : row.paymentId ? "payment" : "invoice");
  if (kind === "vendor_sync") {
    return { kind: "vendor_sync", iteratorId: asString(row.iteratorId) };
  }
  if (kind === "expense") {
    const expenseId = asString(row.expenseId);
    const vendor = asString(row.vendor);
    if (!expenseId || !vendor) return null;
    return {
      kind: "expense",
      expenseId,
      number: asString(row.number, expenseId),
      invoiceNumber: asString(row.invoiceNumber),
      vendor,
      accountName: asString(row.accountName, "Other"),
      accountNumber: asString(row.accountNumber),
      amount: asNumber(row.amount),
      payWith: asPayWith(row.payWith, asString(row.payAccount)),
      txnDate: asString(row.txnDate),
      memo: asString(row.memo),
      payAccount: asString(row.payAccount, DEFAULT_QB_BANK),
      customerName: asString(row.customerName),
      jobCode: asText(row.jobCode),
      jobName: asText(row.jobName),
      street: asString(row.street),
      city: asString(row.city),
      state: asString(row.state),
      postalCode: asString(row.postalCode),
      phone: asString(row.phone),
      hasJob: expenseHasJob(row),
      ...(asString(row.replaceTxnId) ? { replaceTxnId: asString(row.replaceTxnId) } : {}),
      ...(asReplaceTxnKind(row.replaceTxnKind)
        ? { replaceTxnKind: asReplaceTxnKind(row.replaceTxnKind) }
        : {}),
      ...resolvedIds(row),
    };
  }
  if (kind === "payment") {
    const paymentId = asString(row.paymentId);
    if (!paymentId) return null;
    return {
      kind: "payment",
      paymentId,
      amount: asNumber(row.amount),
      txnDate: asString(row.txnDate),
      reference: asString(row.reference),
      memo: asString(row.memo),
      customerName: asString(row.customerName, "Homeowner"),
      jobCode: asString(row.jobCode),
      jobName: asString(row.jobName),
      invoiceNumber: asString(row.invoiceNumber),
      invoiceTxnId: asString(row.invoiceTxnId),
      depositAccount: asString(row.depositAccount, DEFAULT_QB_BANK),
      hasJob: asBool(row.hasJob) || Boolean(asText(row.jobCode)) || Boolean(asText(row.jobId)),
      street: asString(row.street),
      city: asString(row.city),
      state: asString(row.state),
      postalCode: asString(row.postalCode),
      phone: asString(row.phone),
      ...resolvedIds(row),
    };
  }
  const invoiceId = asString(row.invoiceId);
  const number = asString(row.number);
  if (!invoiceId || !number) return null;
  const linesRaw = Array.isArray(row.lines) ? row.lines : [];
  return {
    kind: "invoice",
    invoiceId,
    number,
    name: asString(row.name, number),
    issuedAt: asString(row.issuedAt),
    dueAt: asString(row.dueAt) || null,
    notes: asString(row.notes),
    customerName: asString(row.customerName, "Homeowner"),
    jobCode: asString(row.jobCode),
    jobName: asString(row.jobName),
    street: asString(row.street),
    city: asString(row.city),
    state: asString(row.state),
    postalCode: asString(row.postalCode),
    phone: asString(row.phone),
    itemName: asString(row.itemName, DEFAULT_QB_ITEM),
    lines: linesRaw
      .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === "object")
      .map((line) => ({
        description: asString(line.description),
        quantity: asNumber(line.quantity, 1),
        unit: asString(line.unit, "ea"),
        unitCost: asNumber(line.unitCost),
      })),
    ...resolvedIds(row),
  };
}

function isAccountsPayable(name: string) {
  return /accounts\s*payable|^a\s*\/?\s*p$/i.test(name.trim());
}

function asPayWith(value: unknown, payAccount = ""): QbExpenseWork["payWith"] {
  if (value === "credit_card" && !isAccountsPayable(payAccount)) return "credit_card";
  return "bill";
}

function asReplaceTxnKind(value: unknown): QbExpenseWork["replaceTxnKind"] | undefined {
  return value === "bill" || value === "check" || value === "credit_card" ? value : undefined;
}

function asString(value: unknown, fallback = "") {
  return typeof value === "string" ? value : fallback;
}

function asText(value: unknown, fallback = "") {
  if (typeof value === "string") return value;
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return fallback;
}

function asBool(value: unknown) {
  return value === true || value === "true" || value === "t" || value === 1 || value === "1";
}

function expenseHasJob(row: Record<string, unknown>) {
  return asBool(row.hasJob) || Boolean(asText(row.jobId)) || Boolean(asText(row.jobCode));
}

function asNumber(value: unknown, fallback = 0) {
  const n = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  return Number.isFinite(n) ? n : fallback;
}
