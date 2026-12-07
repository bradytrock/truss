import assert from "node:assert/strict";
import { fillEstimate } from "./estimate-totals.ts";
import {
  depositLabel,
  estimateDeposit,
  jobMoney,
  jobMoneyBar,
  joinSignerNames,
  paperActivity,
  paperNextStep,
  progressBillAmount,
} from "./job-paper.ts";
import type {
  CompanyAuditEvent,
  EstimateLine,
  EstimateSignatureEvent,
  Invoice,
  InvoiceLine,
  MaterialOrder,
  MaterialOrderLine,
  Payment,
} from "./types.ts";

const job = { id: "job-1", opportunityId: null, contractValue: 0, startDate: "2026-09-28" };

const signed = fillEstimate({
  id: "est-1",
  number: "EST-1057",
  name: "Whitby roof",
  clientId: null,
  opportunityId: null,
  jobId: "job-1",
  contactId: "c-1",
  status: "accepted",
  notes: "",
  validUntil: null,
  sentAt: "2026-10-30T15:00:00.000Z",
  acceptedAt: "2026-11-02T15:00:00.000Z",
  createdAt: "2026-10-29T15:00:00.000Z",
  taxRate: 0,
  depositKind: "percent",
  depositValue: 30,
  signatureName: "Jenn Whitby",
  secondSignatureName: "Tom Whitby",
});

const lines: EstimateLine[] = [
  {
    id: "l-1",
    estimateId: "est-1",
    catalogItemId: null,
    title: "Roof",
    description: "",
    quantity: 1,
    unit: "LS",
    unitCost: 500_320,
    sortOrder: 0,
    groupName: "",
    optional: false,
    selected: true,
    taxable: false,
    package: "",
    photoIds: [],
  },
];

function invoice(id: string, status: Invoice["status"], extra: Partial<Invoice> = {}): Invoice {
  return {
    id,
    number: id.toUpperCase(),
    name: "Whitby roof — Deposit",
    clientId: null,
    jobId: "job-1",
    estimateId: "est-1",
    status,
    issuedAt: "2026-11-03",
    dueAt: "2026-11-10",
    notes: "",
    terms: "",
    shareToken: "",
    qbStatus: "not_in_qb",
    ...extra,
  };
}

function invoiceLine(invoiceId: string, unitCost: number): InvoiceLine {
  return { id: `${invoiceId}-line`, invoiceId, description: "Deposit", quantity: 1, unit: "LS", unitCost, sortOrder: 0 };
}

function payment(id: string, invoiceId: string, amount: number): Payment {
  return {
    id,
    invoiceId,
    jobId: "job-1",
    amount,
    method: "check",
    paidAt: "2026-11-05",
    reference: "",
    receiptUrl: "",
    receiptStoragePath: null,
    qbStatus: "not_in_qb",
    createdBy: "Sam Rogers",
    postingStatus: "posted",
  };
}

const order: MaterialOrder = {
  id: "mo-1",
  number: "MO-1001",
  jobId: "job-1",
  estimateId: null,
  vendor: "ABC Supply",
  notes: "",
  neededBy: null,
  createdBy: "Sam Rogers",
  createdAt: "2026-11-04T15:00:00.000Z",
  archivedAt: null,
  status: "sent",
  fulfillment: "delivery",
  window: "morning",
  onCalendar: true,
  quickNotes: [],
  sentAt: "2026-11-04T15:00:00.000Z",
  confirmedAt: null,
  deliveredAt: null,
  returnedAt: null,
  branch: "",
  accountNumber: "",
};
const orderLines: MaterialOrderLine[] = [
  { id: "mol-1", materialOrderId: "mo-1", catalogItemId: null, name: "Shingles", quantity: 10, unit: "SQ", unitCost: 120, sortOrder: 0 },
];

const fmt = {
  formatDate: (iso: string) => iso.slice(0, 10),
  formatMoney: (value: number) => `$${Math.round(value).toLocaleString("en-US")}`,
};

// Signed estimate, nothing billed: contract comes from the proposal and everything is left to bill.
{
  const money = jobMoney({
    job,
    market: "residential",
    estimates: [signed],
    estimateLines: lines,
    invoices: [],
    invoiceLines: [],
    payments: [],
    materialOrders: [],
    materialOrderLines: [],
  });
  assert.equal(money.contract, 500_320);
  assert.equal(money.contractSource, "signed_estimate");
  assert.equal(money.contractEstimate?.id, "est-1");
  assert.equal(money.invoiced, 0);
  assert.equal(money.collected, 0);
  assert.equal(money.leftToBill, 500_320);
  assert.equal(money.invoicedShare, 0);
  assert.equal(money.materialsOrdered, 0);
  assert.deepEqual(jobMoneyBar(money), { collected: 0, outstanding: 0, unbilled: 1 });

  const deposit = estimateDeposit(signed, lines, "residential");
  assert.equal(deposit.total, 500_320);
  assert.equal(deposit.deposit, 150_096);
  assert.equal(depositLabel(signed), "30%");

  const step = paperNextStep({ job, estimates: [signed], invoices: [], money, depositAmount: deposit.deposit, ...fmt });
  assert.equal(step.kind, "bill_deposit");
  assert.equal(step.title, "Next up: bill the deposit");
  assert.match(step.detail, /EST-1057 is signed and the job started 2026-09-28/);
  assert.equal(step.suggestMaterials, true);
}

// A sent deposit invoice that is partly paid: invoiced, collected, outstanding and left-to-bill all move.
{
  const invoices = [invoice("inv-1001", "sent"), invoice("inv-1002", "draft", { name: "Whitby roof — Progress 50%" })];
  const invoiceLines = [invoiceLine("inv-1001", 150_096), invoiceLine("inv-1002", 100_064)];
  const money = jobMoney({
    job,
    market: "residential",
    estimates: [signed],
    estimateLines: lines,
    invoices,
    invoiceLines,
    payments: [payment("pay-1", "inv-1001", 50_000)],
    materialOrders: [order, { ...order, id: "mo-2", number: "MO-1002", status: "draft" }],
    materialOrderLines: orderLines,
  });
  assert.equal(money.invoiced, 150_096);
  assert.equal(money.drafted, 100_064);
  assert.equal(money.collected, 50_000);
  assert.equal(money.outstanding, 100_096);
  assert.equal(money.leftToBill, 500_320 - 150_096 - 100_064);
  assert.equal(Math.round(money.invoicedShare * 100), 30);
  assert.equal(money.materialsOrdered, 1_200);
  assert.equal(money.materialOrderCount, 1);
  assert.equal(money.materialDraftCount, 1);
  const bar = jobMoneyBar(money);
  assert.ok(Math.abs(bar.collected - 50_000 / 500_320) < 1e-9);
  assert.ok(Math.abs(bar.outstanding - 100_096 / 500_320) < 1e-9);
  assert.ok(Math.abs(bar.collected + bar.outstanding + bar.unbilled - 1) < 1e-9);

  const step = paperNextStep({
    job,
    estimates: [signed],
    invoices: invoices.map((item) => ({ ...item, balance: item.id === "inv-1001" ? 100_096 : 0 })),
    money,
    depositAmount: 150_096,
    ...fmt,
  });
  assert.equal(step.kind, "collect_invoice");
  assert.equal(step.invoiceId, "inv-1001");
  assert.match(step.title, /collect \$100,096 on INV-1001/);
  assert.equal(step.suggestMaterials, false);

  assert.equal(progressBillAmount(500_320, 60, 250_160), 50_032);
  assert.equal(progressBillAmount(500_320, 40, 250_160), 0);
}

// Everything invoiced and paid reads as complete; paid but under-billed asks for the remaining balance.
{
  const paidInvoices = [invoice("inv-1001", "paid")];
  const paidLines = [invoiceLine("inv-1001", 500_320)];
  const money = jobMoney({
    job,
    market: "residential",
    estimates: [signed],
    estimateLines: lines,
    invoices: paidInvoices,
    invoiceLines: paidLines,
    payments: [payment("pay-1", "inv-1001", 500_320)],
    materialOrders: [],
    materialOrderLines: [],
  });
  const done = paperNextStep({
    job,
    estimates: [signed],
    invoices: paidInvoices.map((item) => ({ ...item, balance: 0 })),
    money,
    depositAmount: 0,
    ...fmt,
  });
  assert.equal(done.kind, "complete");

  const partial = jobMoney({
    ...{ job, market: "residential" as const, estimates: [signed], estimateLines: lines },
    invoices: [invoice("inv-1001", "paid")],
    invoiceLines: [invoiceLine("inv-1001", 150_096)],
    payments: [payment("pay-1", "inv-1001", 150_096)],
    materialOrders: [],
    materialOrderLines: [],
  });
  const remaining = paperNextStep({
    job,
    estimates: [signed],
    invoices: [{ ...invoice("inv-1001", "paid"), balance: 0 }],
    money: partial,
    depositAmount: 150_096,
    ...fmt,
  });
  assert.equal(remaining.kind, "bill_remaining");
  assert.match(remaining.title, /\$350,224/);
}

// Without a signed estimate the saved contract value is used and the next step points at the paperwork.
{
  const draft = fillEstimate({ ...signed, id: "est-2", number: "EST-1058", status: "draft", acceptedAt: null, signatureName: "", secondSignatureName: "" });
  const money = jobMoney({
    job: { ...job, contractValue: 42_000 },
    market: "residential",
    estimates: [draft],
    estimateLines: [],
    invoices: [],
    invoiceLines: [],
    payments: [],
    materialOrders: [],
    materialOrderLines: [],
  });
  assert.equal(money.contract, 42_000);
  assert.equal(money.contractSource, "job");
  assert.equal(money.contractEstimate, null);
  const step = paperNextStep({ job, estimates: [draft], invoices: [], money, depositAmount: 0, ...fmt });
  assert.equal(step.kind, "send_estimate");
  assert.equal(step.estimateId, "est-2");

  const empty = paperNextStep({
    job,
    estimates: [],
    invoices: [],
    money: { ...money, contract: 0, contractSource: "none" },
    depositAmount: 0,
    ...fmt,
  });
  assert.equal(empty.kind, "create_estimate");

  const sent = fillEstimate({ ...draft, status: "viewed", sentAt: "2026-10-30T15:00:00.000Z" });
  const waiting = paperNextStep({ job, estimates: [sent], invoices: [], money, depositAmount: 0, ...fmt });
  assert.equal(waiting.kind, "collect_signature");
  assert.match(waiting.detail, /went out 2026-10-30 and has been opened/);
}

// Signer names collapse to first names when the homeowners share a last name.
assert.equal(joinSignerNames(["Jenn Whitby", "Tom Whitby"]), "Jenn & Tom");
assert.equal(joinSignerNames(["Jenn Whitby", "Tom Alvarez"]), "Jenn Whitby & Tom Alvarez");
assert.equal(joinSignerNames(["Jenn Whitby", "Jenn Whitby"]), "Jenn Whitby");
assert.equal(joinSignerNames(["  ", "Tom Whitby"]), "Tom Whitby");
assert.equal(joinSignerNames([]), "");

// Paper activity merges signature events and paper audit rows, newest first, and skips noise.
{
  const signatureEvents: EstimateSignatureEvent[] = [
    {
      id: "s-1",
      estimateId: "est-1",
      kind: "sent",
      signerRole: "primary",
      contactId: "c-1",
      signerName: "",
      tokenSuffix: "",
      tokenSha256: "",
      ipAddress: "",
      forwardedFor: "",
      userAgent: "",
      acceptLanguage: "",
      timeZone: "",
      deliveryChannel: "sms",
      deliveryTo: "+19405550100",
      consentText: "",
      consentVersion: "",
      documentSha256: "",
      capturedInOffice: false,
      staffId: null,
      createdAt: "2026-10-30T15:00:00.000Z",
    },
    {
      id: "s-2",
      estimateId: "est-1",
      kind: "signed",
      signerRole: "primary",
      contactId: "c-1",
      signerName: "Jenn Whitby",
      tokenSuffix: "",
      tokenSha256: "",
      ipAddress: "",
      forwardedFor: "",
      userAgent: "",
      acceptLanguage: "",
      timeZone: "",
      deliveryChannel: "",
      deliveryTo: "",
      consentText: "",
      consentVersion: "",
      documentSha256: "",
      capturedInOffice: false,
      staffId: null,
      createdAt: "2026-11-01T15:00:00.000Z",
    },
    {
      id: "s-3",
      estimateId: "est-other",
      kind: "signed",
      signerRole: "primary",
      contactId: null,
      signerName: "Someone Else",
      tokenSuffix: "",
      tokenSha256: "",
      ipAddress: "",
      forwardedFor: "",
      userAgent: "",
      acceptLanguage: "",
      timeZone: "",
      deliveryChannel: "",
      deliveryTo: "",
      consentText: "",
      consentVersion: "",
      documentSha256: "",
      capturedInOffice: false,
      staffId: null,
      createdAt: "2026-11-01T16:00:00.000Z",
    },
  ];
  const audit = (over: Partial<CompanyAuditEvent>): CompanyAuditEvent => ({
    id: "a",
    entityType: "invoice",
    entityId: "inv-1001",
    action: "created",
    actor: "Sam Rogers",
    actorStaffId: null,
    summary: "Created Invoice “INV-1001”",
    beforeState: {},
    afterState: { number: "INV-1001" },
    changedFields: [],
    relatedJobId: "job-1",
    relatedOpportunityId: null,
    revertedAt: null,
    revertedBy: "",
    revertOfEventId: null,
    createdAt: "2026-11-03T15:00:00.000Z",
    ...over,
  });
  const auditEvents = [
    audit({ id: "a-1" }),
    audit({ id: "a-2", action: "status_changed", summary: "draft → sent", createdAt: "2026-11-03T16:00:00.000Z" }),
    audit({ id: "a-3", action: "viewed", summary: "Viewed Invoice “INV-1001”", createdAt: "2026-11-03T17:00:00.000Z" }),
    audit({ id: "a-4", entityType: "job", entityId: "job-1", summary: "Created Job", createdAt: "2026-11-03T18:00:00.000Z" }),
    audit({ id: "a-5", relatedJobId: "job-9", entityId: "inv-9", afterState: { number: "INV-9" }, createdAt: "2026-11-03T19:00:00.000Z" }),
    audit({
      id: "a-6",
      entityType: "payment",
      entityId: "pay-1",
      afterState: { amount: 50_000 },
      summary: "Created Payment",
      createdAt: "2026-11-05T15:00:00.000Z",
    }),
    audit({
      id: "a-7",
      entityType: "estimate",
      entityId: "est-1",
      action: "status_changed",
      summary: "viewed → accepted",
      createdAt: "2026-11-01T15:00:01.000Z",
    }),
  ];
  const items = paperActivity({
    jobId: "job-1",
    estimates: [signed],
    invoices: [invoice("inv-1001", "sent")],
    payments: [payment("pay-1", "inv-1001", 50_000)],
    auditEvents,
    signatureEvents,
    contactName: (id) => (id === "c-1" ? "Jenn Whitby" : ""),
  });
  assert.deepEqual(
    items.map((item) => item.id),
    ["audit-a-6", "audit-a-2", "audit-a-1", "sig-s-2", "sig-s-1"],
  );
  const [paid, sentInvoice, created, signedBy, wentOut] = items;
  assert.equal(paid.verb, "recorded a $50,000 payment on");
  assert.equal(paid.document, "INV-1001");
  assert.equal(sentInvoice.verb, "marked sent");
  assert.equal(created.verb, "created");
  assert.equal(created.document, "INV-1001");
  assert.equal(signedBy.actor, "Jenn Whitby");
  assert.equal(signedBy.verb, "signed");
  assert.equal(signedBy.document, "EST-1057");
  assert.equal(wentOut.actor, "");
  assert.equal(wentOut.verb, "went out");
  assert.equal(wentOut.tail, "to Jenn Whitby");
}

// With no audit or signature rows at all, the records themselves tell the story.
{
  const items = paperActivity({
    jobId: "job-1",
    estimates: [signed],
    invoices: [invoice("inv-1001", "sent"), invoice("inv-1002", "draft", { issuedAt: "2026-11-06" })],
    payments: [payment("pay-1", "inv-1001", 50_000)],
    auditEvents: [],
    signatureEvents: [],
    contactName: (id) => (id === "c-1" ? "Jenn Whitby" : ""),
  });
  assert.deepEqual(
    items.map((item) => `${item.id}@${item.at.slice(0, 10)}`),
    [
      "inv-created-inv-1002@2026-11-06",
      "pay-pay-1@2026-11-05",
      "inv-created-inv-1001@2026-11-03",
      "est-signed-est-1-primary@2026-11-02",
      "est-sent-est-1@2026-10-30",
    ],
  );
  const [draft, paid, issued, signedBy, wentOut] = items;
  assert.equal(draft.verb, "drafted");
  assert.equal(draft.documentFirst, true);
  assert.equal(paid.actor, "Sam Rogers");
  assert.equal(paid.verb, "recorded a $50,000 payment on");
  assert.equal(paid.document, "INV-1001");
  assert.equal(issued.verb, "issued");
  assert.equal(issued.tail, "against EST-1057");
  assert.equal(signedBy.actor, "Jenn Whitby");
  assert.equal(wentOut.tail, "to Jenn Whitby");
  assert.equal(wentOut.documentFirst, true);
}

console.log("job-paper tests passed");
