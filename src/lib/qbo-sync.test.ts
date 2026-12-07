import assert from "node:assert/strict";
import {
  buildQboBillPayload,
  buildQboCustomerPayload,
  buildQboInvoicePayload,
  buildQboPaymentPayload,
  classifyQboApiError,
  qboDisplayName,
} from "./qbo-sync.ts";
import type { Expense, Invoice, InvoiceLine, Job, Payment } from "./types.ts";

function invoice(partial: Partial<Invoice> & Pick<Invoice, "id" | "number">): Invoice {
  return {
    name: partial.name ?? "",
    clientId: null,
    jobId: partial.jobId ?? "job1",
    estimateId: null,
    status: partial.status ?? "sent",
    issuedAt: partial.issuedAt ?? "2026-09-04",
    dueAt: null,
    notes: "",
    terms: "",
    shareToken: "",
    qbStatus: partial.qbStatus ?? "queued",
    ...partial,
  };
}

function line(partial: Partial<InvoiceLine> & Pick<InvoiceLine, "id" | "unitCost">): InvoiceLine {
  return {
    invoiceId: "inv1",
    description: "Shingles",
    quantity: 1,
    unit: "LS",
    sortOrder: 0,
    ...partial,
  };
}

function expense(partial: Partial<Expense> & Pick<Expense, "id" | "amount">): Expense {
  return {
    number: "EXP-1",
    invoiceNumber: "",
    jobId: "job1",
    vendor: "ABC Supply",
    incurredAt: "2026-09-02",
    method: "ach",
    memo: "Materials",
    receiptUrl: "",
    receiptStoragePath: null,
    account: "materials",
    qbStatus: "queued",
    extractedByAi: false,
    createdAt: "2026-09-02",
    createdBy: "",
    ...partial,
  } as Expense;
}

function payment(partial: Partial<Payment> & Pick<Payment, "id" | "amount">): Payment {
  return {
    invoiceId: "inv1",
    jobId: "job1",
    method: "check",
    reference: "4419",
    paidAt: "2026-09-15",
    receiptUrl: "",
    receiptStoragePath: null,
    qbStatus: "queued",
    createdBy: "",
    ...partial,
  } as Payment;
}

function job(partial: Partial<Job> & Pick<Job, "id" | "name">): Job {
  return {
    code: "BJ090426-A",
    opportunityId: null,
    clientId: null,
    primaryContactId: null,
    status: "in_progress",
    contractValue: 0,
    startDate: "2026-09-01",
    substantialCompletion: null,
    superintendent: "",
    projectManager: "",
    location: "",
    ownerStaffId: "",
    description: "",
    tags: [],
    street: "100 Falcon Ct",
    city: "Denver",
    state: "CO",
    postalCode: "80202",
    salesRep: "",
    assigned: [],
    subcontractorIds: [],
    relatedContactIds: [],
    customFields: [],
    projectType: "",
    market: "residential",
    leadSource: "",
    primaryPhotoId: null,
    deletedAt: null,
    deletedReason: "",
    deletedBy: "",
    ...partial,
  } as Job;
}

assert.equal(qboDisplayName({ customerName: "Ada Lovelace" }), "Ada Lovelace");
assert.equal(qboDisplayName({ customerName: "Ada Lovelace", jobCode: "BJ090426-A" }, true), "Ada Lovelace:BJ090426-A");

const customer = buildQboCustomerPayload({
  displayName: "Ada Lovelace",
  street: "100 Falcon Ct",
  city: "Denver",
  state: "CO",
  postalCode: "80202",
  phone: "303-555-0100",
});
assert.equal(customer.DisplayName, "Ada Lovelace");
assert.equal(customer.BillAddr?.City, "Denver");
assert.equal(customer.PrimaryPhone?.FreeFormNumber, "303-555-0100");

const builtInvoice = buildQboInvoicePayload({
  invoice: invoice({ id: "inv1", number: "INV-200", name: "Draw 1" }),
  lines: [line({ id: "l1", unitCost: 1200, quantity: 1 })],
  customerId: "99",
  customerName: "Ada Lovelace:BJ090426-A",
  itemId: "21",
  itemName: "Services",
});
assert.equal(builtInvoice.conflict, null);
assert.equal(builtInvoice.payload.DocNumber, "INV-200");
assert.equal(builtInvoice.payload.CustomerRef.value, "99");
assert.equal(builtInvoice.payload.Line[0]?.Amount, 1200);

const emptyLines = buildQboInvoicePayload({
  invoice: invoice({ id: "inv2", number: "INV-201" }),
  lines: [],
  customerId: "99",
  itemId: "21",
});
assert.equal(emptyLines.conflict?.kind, "missing_lines");

const already = buildQboInvoicePayload({
  invoice: invoice({ id: "inv3", number: "INV-202", qbStatus: "entered" }),
  lines: [line({ id: "l2", unitCost: 10 })],
  customerId: "99",
  itemId: "21",
});
assert.equal(already.conflict?.kind, "already_entered");

const builtPayment = buildQboPaymentPayload({
  payment: payment({ id: "pay1", amount: 500 }),
  invoice: invoice({ id: "inv1", number: "INV-200", qbStatus: "entered" }),
  customerId: "99",
  invoiceQboId: "145",
});
assert.equal(builtPayment.conflict, null);
assert.equal(builtPayment.payload.TotalAmt, 500);
assert.equal(builtPayment.payload.Line?.[0]?.LinkedTxn[0]?.TxnId, "145");

const blockedPayment = buildQboPaymentPayload({
  payment: payment({ id: "pay2", amount: 500 }),
  invoice: invoice({ id: "inv1", number: "INV-200", qbStatus: "queued" }),
  customerId: "99",
  invoiceQboId: null,
});
assert.equal(blockedPayment.conflict?.kind, "invoice_not_in_qbo");

const builtBill = buildQboBillPayload({
  expense: expense({ id: "exp1", amount: 400 }),
  job: job({ id: "job1", name: "Falcon" }),
  vendorId: "55",
  accountId: "80",
  customerId: "99",
});
assert.equal(builtBill.conflict, null);
assert.equal(builtBill.payload.VendorRef.value, "55");
assert.equal(builtBill.payload.Line[0]?.Amount, 400);
assert.equal(builtBill.payload.Line[0]?.AccountBasedExpenseLineDetail.CustomerRef?.value, "99");

const noVendor = buildQboBillPayload({
  expense: expense({ id: "exp2", amount: 400, vendor: "  " }),
  vendorId: "55",
  accountId: "80",
});
assert.equal(noVendor.conflict?.kind, "missing_vendor");

const noJob = buildQboBillPayload({
  expense: expense({ id: "exp3", amount: 400, jobId: null }),
  vendorId: "55",
  accountId: "80",
});
assert.equal(noJob.conflict?.kind, "missing_job");

assert.equal(classifyQboApiError({ message: "Stale Object Error", detail: "Sync Token" }).kind, "stale_sync_token");
assert.equal(classifyQboApiError({ message: "Duplicate Name Exists Error" }).kind, "duplicate_name");
assert.equal(classifyQboApiError({ message: "Authorization Failure" }).kind, "api_error");

console.log("qbo-sync.test.ts ok");
