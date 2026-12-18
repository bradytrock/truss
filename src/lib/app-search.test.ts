import assert from "node:assert/strict";
import {
  buildSearchIndex,
  hitsForIds,
  recentJobIds,
  runSearch,
  searchHomeStats,
  type AppSearchInput,
} from "./app-search.ts";
import { clearRecentSearches, rememberRecentRecord, rememberRecentSearch, readRecentRecords, readRecentSearches } from "./app-search-history.ts";
import type { Estimate, EstimateLine, Invoice, InvoiceLine, Job, Payment } from "./types.ts";
import type { JobInsurance } from "./insurance.ts";
import { emptyPermitRequestDetails, type Permit } from "./permits.ts";

const NOW = new Date("2026-12-14T18:00:00Z");

const memory = new Map<string, string>();
Object.assign(globalThis, {
  localStorage: {
    getItem: (key: string) => memory.get(key) ?? null,
    setItem: (key: string, value: string) => memory.set(key, value),
    removeItem: (key: string) => memory.delete(key),
  },
});

function job(partial: Partial<Job> & Pick<Job, "id" | "name">): Job {
  return {
    code: "",
    opportunityId: null,
    clientId: null,
    primaryContactId: null,
    status: "precon",
    contractValue: 0,
    startDate: "2026-01-01",
    substantialCompletion: null,
    superintendent: "",
    projectManager: "",
    location: "",
    ownerStaffId: "",
    description: "",
    tags: [],
    street: "",
    city: "",
    state: "",
    postalCode: "",
    salesRep: "",
    assigned: [],
    subcontractorIds: [],
    relatedContactIds: [],
    customFields: [],
    projectType: "roofing",
    market: "residential",
    trades: ["roofing"],
    leadSource: "",
    primaryPhotoId: null,
    deletedAt: null,
    deletedReason: "",
    deletedBy: "",
    ...partial,
  };
}

function estimate(partial: Partial<Estimate> & Pick<Estimate, "id" | "number" | "name" | "status">): Estimate {
  return {
    clientId: null,
    opportunityId: null,
    jobId: null,
    contactId: null,
    secondContactId: null,
    notes: "",
    validUntil: null,
    sentAt: null,
    acceptedAt: null,
    secondAcceptedAt: null,
    ownerSignedAt: null,
    ownerSignedName: "",
    ownerSignedImage: "",
    ownerSignedStaffId: null,
    ownerSignedTitle: "",
    createdAt: "2026-12-01T00:00:00Z",
    taxRate: 0,
    discountKind: "amount",
    discountValue: 0,
    discountDescription: "",
    depositKind: "amount",
    depositValue: 0,
    intro: "",
    terms: "",
    street: "",
    city: "",
    state: "",
    postalCode: "",
    shareToken: "",
    secondShareToken: "",
    signatureName: "",
    signatureImage: "",
    secondSignatureName: "",
    secondSignatureImage: "",
    packageMode: "",
    selectedPackage: "",
    marginPercent: 0,
    subtotalOverride: null,
    hideLinePrices: false,
    contractTypeId: null,
    ...partial,
  };
}

function line(partial: Partial<EstimateLine> & Pick<EstimateLine, "id" | "estimateId">): EstimateLine {
  return {
    catalogItemId: null,
    title: "Roof",
    description: "",
    quantity: 1,
    unit: "ea",
    unitCost: 0,
    sortOrder: 0,
    groupName: "",
    optional: false,
    selected: true,
    taxable: false,
    package: "",
    photoIds: [],
    ...partial,
  };
}

function invoice(partial: Partial<Invoice> & Pick<Invoice, "id" | "number">): Invoice {
  return {
    name: "",
    clientId: null,
    jobId: null,
    estimateId: null,
    status: "sent",
    issuedAt: "2026-11-01",
    dueAt: "2026-11-15",
    notes: "",
    terms: "",
    shareToken: "",
    qbStatus: "not_in_qb",
    ...partial,
  };
}

function invoiceLine(partial: Partial<InvoiceLine> & Pick<InvoiceLine, "id" | "invoiceId">): InvoiceLine {
  return { description: "Draw", quantity: 1, unit: "ea", unitCost: 0, sortOrder: 0, ...partial };
}

function payment(partial: Partial<Payment> & Pick<Payment, "id" | "amount" | "paidAt">): Payment {
  return {
    invoiceId: null,
    jobId: null,
    amount: partial.amount,
    method: "check",
    paidAt: partial.paidAt,
    reference: "",
    receiptUrl: "",
    receiptStoragePath: null,
    qbStatus: "not_in_qb",
    createdBy: "",
    postingStatus: "posted",
    ...partial,
  };
}

function permit(partial: Partial<Permit> & Pick<Permit, "id" | "jobId" | "status">): Permit {
  return {
    companyId: "co",
    number: "",
    type: "reroof",
    jurisdiction: "",
    neededBy: null,
    notes: "",
    requestDetails: emptyPermitRequestDetails(),
    assigneeStaffId: null,
    requestedByName: "",
    permitNumber: "",
    issuedOn: null,
    expiresOn: null,
    feeAmount: null,
    permitPdfName: "",
    permitPdfPath: "",
    permitPdfUrl: "",
    finalDocumentName: "",
    finalDocumentPath: "",
    finalDocumentUrl: "",
    attachments: [],
    denyReason: "",
    createdAt: "2026-12-01T00:00:00Z",
    updatedAt: "2026-12-01T00:00:00Z",
    ...partial,
  };
}

function base(partial: Partial<AppSearchInput> = {}): AppSearchInput {
  return {
    jobs: [],
    opportunities: [],
    contacts: [],
    clients: [],
    estimates: [],
    estimateLines: [],
    invoices: [],
    invoiceLines: [],
    payments: [],
    activities: [],
    events: [],
    photos: [],
    permits: [],
    insurance: [],
    includeEstimates: true,
    includeInvoices: true,
    includeInsurance: true,
    now: NOW,
    ...partial,
  };
}

const whitfield = job({
  id: "job-whit",
  code: "WF-1",
  name: "Whitfield — Full roof replacement",
  status: "in_progress",
  contractValue: 24850,
  primaryContactId: "c-karen",
  street: "4512 Oak Hollow Dr",
  city: "Flower Mound",
  state: "TX",
  superintendent: "Rico Alvarez",
});
const nguyen = job({
  id: "job-nguyen",
  name: "Nguyen — Hail damage inspection",
  status: "precon",
  street: "18 Highland",
  city: "Flower Mound",
});
const oakridge = job({
  id: "job-hoa",
  name: "Oakridge HOA — Clubhouse re-roof",
  status: "precon",
  market: "commercial",
  street: "900 Oakridge Blvd",
  city: "Lewisville",
});
const deleted = job({ id: "job-gone", name: "Oak gone", deletedAt: "2026-01-01T00:00:00Z" });

const karen = {
  id: "c-karen",
  clientId: null,
  name: "Karen Whitfield",
  title: "",
  email: "karen@example.com",
  phone: "(972) 555-0148",
  ownerStaffId: "",
  isReferralPartner: false,
  listingWatchUrl: "",
  listingWatchEnabled: false,
};
const dale = {
  id: "c-dale",
  clientId: null,
  name: "Dale Oakes",
  title: "Adjuster",
  email: "dale@statefarm.example",
  phone: "(214) 555-0199",
  ownerStaffId: "",
  isReferralPartner: false,
  listingWatchUrl: "",
  listingWatchEnabled: false,
};

const claim: JobInsurance = {
  id: "claim-1",
  jobId: "job-whit",
  carrier: "State Farm",
  claimNumber: "0921-HL",
  policyNumber: "POL-9",
  dateOfLoss: null,
  peril: "hail",
  status: "approved",
  deductible: 0,
  rcv: 0,
  acv: 0,
  depreciation: 0,
  recoverable: true,
  overheadProfit: 0,
  mortgageCompany: "",
  loanNumber: "",
  adjusterName: "Dale Oakes",
  adjusterEmail: "dale@statefarm.example",
  adjusterPhone: "(214) 555-0199",
  notes: "",
  lineItems: [],
  documents: [],
  supplements: [],
  checks: [],
  updatedAt: "2026-12-01T00:00:00Z",
};

const hoaEstimate = estimate({
  id: "est-1",
  number: "EST-2291",
  name: "Oakridge HOA clubhouse",
  status: "draft",
  jobId: "job-hoa",
});
const hoaLine = line({ id: "ln-1", estimateId: "est-1", quantity: 1, unitCost: 86300 });
const signedEstimate = estimate({
  id: "est-2",
  number: "EST-100",
  name: "Whitfield roof",
  status: "accepted",
  jobId: "job-whit",
});
const signedLine = line({ id: "ln-2", estimateId: "est-2", quantity: 1, unitCost: 24850 });

const overdueInvoice = invoice({
  id: "inv-1",
  number: "INV-1038",
  name: "Henderson repair",
  jobId: "job-nguyen",
  status: "sent",
  dueAt: "2020-01-01",
});
const overdueLine = invoiceLine({ id: "il-1", invoiceId: "inv-1", unitCost: 4200 });

const book = base({
  jobs: [whitfield, nguyen, oakridge, deleted],
  contacts: [karen, dale],
  estimates: [hoaEstimate, signedEstimate],
  estimateLines: [hoaLine, signedLine],
  invoices: [overdueInvoice],
  invoiceLines: [overdueLine],
  payments: [payment({ id: "pay-1", jobId: "job-whit", amount: 5000, paidAt: "2026-12-12T15:00:00Z" })],
  insurance: [claim],
  events: [
    {
      id: "ev-1",
      title: "Install",
      kind: "production",
      startsAt: "2026-12-18T15:00:00Z",
      endsAt: "2026-12-18T20:00:00Z",
      location: "",
      assignee: "",
      opportunityId: null,
      jobId: "job-whit",
      clientId: null,
      notes: "",
    },
    {
      id: "ev-2",
      title: "Hail inspection",
      kind: "inspection",
      startsAt: "2026-12-16T15:00:00Z",
      endsAt: "2026-12-16T16:00:00Z",
      location: "",
      assignee: "",
      opportunityId: null,
      jobId: "job-nguyen",
      clientId: null,
      notes: "",
    },
  ],
  permits: [
    permit({
      id: "permit-1",
      jobId: "job-whit",
      status: "issued",
      permitNumber: "BP-26-0418",
      jurisdiction: "Flower Mound",
    }),
  ],
  photos: [
    {
      id: "photo-1",
      jobId: "job-hoa",
      caption: "Oak ridge clubhouse deck",
      notes: "",
      category: "before",
      takenAt: "2026-12-02T00:00:00Z",
      imageUrl: "https://example.com/oak.jpg",
      storagePath: null,
    },
    {
      id: "photo-2",
      jobId: "job-hoa",
      caption: "Removed",
      category: "progress",
      takenAt: "2026-12-03T00:00:00Z",
      imageUrl: "",
      storagePath: null,
      deletedAt: "2026-12-04T00:00:00Z",
    },
  ],
  opportunities: [
    {
      id: "opp-1",
      code: "LD-9",
      name: "Martinez fence",
      clientId: null,
      primaryContactId: "c-karen",
      stage: "pursuing",
      value: 8000,
      bidDueAt: null,
      preBidWalkAt: null,
      location: "100 Main",
      projectType: "roofing",
      deliveryMethod: "bid",
      estimator: "",
      winProbability: 20,
      nextStep: "",
      createdAt: "2026-12-01T00:00:00Z",
      ownerStaffId: "",
    },
  ],
});

const index = buildSearchIndex(book);
const oak = runSearch(index, "oak", "all");

assert.equal(oak.counts.jobs >= 2, true);
assert.equal(oak.groups[0]?.id, "jobs");
assert.equal(oak.groups[0]?.hits[0]?.title, "Oakridge HOA — Clubhouse re-roof");
assert.equal(oak.groups[0]?.hits.some((hit) => hit.title.startsWith("Whitfield")), true);
assert.equal(oak.hits ? false : oak.groups.every((group) => group.hits.every((hit) => hit.id !== "job:job-gone")), true);
assert.equal(oak.counts.contacts, 2);
assert.equal(oak.counts.money, 2);
assert.equal(oak.counts.permits, 1);
assert.equal(oak.counts.photos, 1);
assert.equal(oak.total, oak.counts.jobs + oak.counts.contacts + oak.counts.money + oak.counts.permits + oak.counts.photos);

const whitfieldHit = oak.groups[0]?.hits.find((hit) => hit.id === "job:job-whit");
assert.equal(whitfieldHit?.badge?.label, "SIGNED");
assert.equal(whitfieldHit?.detail.pipeline?.map((step) => step.state).join(","), "done,done,current");
assert.match(whitfieldHit?.detail.rows.find((row) => row.label === "Insurance")?.value ?? "", /State Farm/);
assert.match(whitfieldHit?.detail.rows.find((row) => row.label === "Last activity")?.value ?? "", /Install scheduled/);
assert.match(whitfieldHit?.detail.note ?? "", /Deposit paid/);

const nguyenHit = runSearch(index, "nguyen", "jobs").groups[0]?.hits[0];
assert.equal(nguyenHit?.badge?.label, "OVERDUE");

const hoaHit = runSearch(index, "clubhouse", "all").groups.find((group) => group.id === "jobs")?.hits[0];
assert.equal(hoaHit?.badge?.label, "UNSIGNED");
assert.equal(hoaHit?.amount, "$86,300");

const claimHit = runSearch(index, "0921", "all");
assert.equal(claimHit.groups.some((group) => group.hits.some((hit) => hit.id === "job:job-whit")), true);

const daleHit = runSearch(index, "dale", "contacts").groups[0]?.hits[0];
assert.equal(daleHit?.badge?.label, "ADJUSTER");
assert.match(daleHit?.subtitle ?? "", /State Farm/);

const money = runSearch(index, "2291", "money");
assert.equal(money.groups.length, 1);
assert.equal(money.groups[0]?.hits[0]?.id, "estimate:est-1");
assert.equal(money.total, 1);

const permitHit = runSearch(index, "BP-26-0418", "permits").groups[0]?.hits[0];
assert.equal(permitHit?.badge?.label, "APPROVED");
assert.equal(permitHit?.href, "/permits?permit=permit-1");

const hiddenMoney = runSearch(
  buildSearchIndex(base({ ...book, includeEstimates: false, includeInvoices: false, includeInsurance: false })),
  "0921",
  "all",
);
assert.equal(hiddenMoney.total, 0);
assert.equal(hiddenMoney.counts.money, 0);

const quietInsurance = runSearch(
  buildSearchIndex({ ...book, includeInsurance: false }),
  "state farm",
  "all",
);
assert.equal(quietInsurance.groups.some((group) => group.hits.some((hit) => hit.id === "job:job-whit")), false);
const quietWhitfield = runSearch(
  buildSearchIndex({ ...book, includeInsurance: false }),
  "whitfield",
  "jobs",
).groups[0]?.hits[0];
assert.equal(quietWhitfield?.detail.rows.some((row) => row.label === "Insurance"), false);
assert.match(quietWhitfield?.detail.rows.find((row) => row.label === "Contract")?.value ?? "", /24,850/);

assert.equal(runSearch(index, "   ", "all").total, 0);

const lead = runSearch(index, "martinez", "jobs").groups[0]?.hits[0];
assert.equal(lead?.id, "opportunity:opp-1");
assert.equal(lead?.badge?.label, "LEAD");

const covered = buildSearchIndex({
  ...book,
  jobs: [...book.jobs, job({ id: "job-martinez", name: "Martinez fence", opportunityId: "opp-1" })],
});
assert.equal(runSearch(covered, "LD-9", "all").groups.some((group) => group.hits.some((hit) => hit.id === "opportunity:opp-1")), false);
assert.equal(runSearch(covered, "LD-9", "all").groups.some((group) => group.hits.some((hit) => hit.id === "job:job-martinez")), true);

assert.deepEqual(hitsForIds(index, ["contact:c-karen", "missing", "contact:c-karen"]).map((hit) => hit.id), ["contact:c-karen"]);

assert.deepEqual(
  recentJobIds(
    {
      jobs: [whitfield, nguyen],
      activities: [
        { id: "a1", entityType: "job", entityId: "job-nguyen", type: "note", body: "Called", createdAt: "2026-12-10T00:00:00Z", author: "Sam" },
        { id: "a2", entityType: "job", entityId: "job-whit", type: "note", body: "Older", createdAt: "2026-12-01T00:00:00Z", author: "Sam" },
      ],
    },
    1,
  ),
  ["job:job-nguyen"],
);

const stats = searchHomeStats({
  now: NOW,
  events: [{ startsAt: "2026-12-14T15:00:00Z" }, { startsAt: "2026-12-15T15:00:00Z" }],
  permits: [{ status: "submitted" }, { status: "issued" }, { status: "inspection_scheduled" }],
});
assert.equal(stats.calendar, "1 appointment today");
assert.equal(stats.permits, "2 awaiting inspection");
assert.equal(stats.map, "Jobs near me");

clearRecentSearches("co");
assert.deepEqual(rememberRecentSearch("co", " oak "), ["oak"]);
assert.deepEqual(rememberRecentSearch("co", "Oak"), ["Oak"]);
assert.deepEqual(rememberRecentSearch("co", "claim 0921"), ["claim 0921", "Oak"]);
assert.deepEqual(readRecentSearches("co"), ["claim 0921", "Oak"]);
clearRecentSearches("co");
assert.deepEqual(readRecentSearches("co"), []);
assert.deepEqual(rememberRecentRecord("co", "job:job-whit"), ["job:job-whit"]);
assert.deepEqual(rememberRecentRecord("co", "contact:c-karen"), ["contact:c-karen", "job:job-whit"]);
assert.deepEqual(readRecentRecords("co"), ["contact:c-karen", "job:job-whit"]);

console.log("app-search.test.ts ok");
