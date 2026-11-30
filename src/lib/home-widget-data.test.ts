import assert from "node:assert/strict";
import { buildHomeDesk } from "./home-desk.ts";
import { cassioBrief, chaseSummary, hotSignals, proposalsToChase, unscheduledJobs } from "./home-widget-data.ts";
import type { Estimate, EstimateLine, EstimateSignatureEvent, Job, ScheduleEvent } from "./types.ts";

const now = new Date(2026, 10, 29, 19, 27);

function job(partial: Pick<Job, "id" | "status"> & Partial<Job>): Job {
  return {
    code: partial.id.toUpperCase(),
    opportunityId: null,
    name: partial.id,
    clientId: null,
    primaryContactId: null,
    contractValue: 0,
    startDate: "2026-11-01",
    substantialCompletion: null,
    superintendent: "",
    projectManager: "",
    location: "",
    ownerStaffId: "brady",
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
    trades: [],
    leadSource: "",
    primaryPhotoId: null,
    deletedAt: null,
    deletedReason: "",
    deletedBy: "",
    ...partial,
  };
}

function estimate(partial: Partial<Estimate> & Pick<Estimate, "id">): Estimate {
  return {
    number: "",
    jobId: null,
    opportunityId: null,
    contactId: null,
    status: "sent",
    sentAt: null,
    acceptedAt: null,
    shareToken: "",
    archivedAt: null,
    createdAt: "2026-11-01T12:00:00",
    ...partial,
  } as Estimate;
}

function opened(partial: Partial<EstimateSignatureEvent> & Pick<EstimateSignatureEvent, "id" | "estimateId" | "createdAt">): EstimateSignatureEvent {
  return {
    kind: "opened",
    signerRole: "",
    contactId: null,
    signerName: "",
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
    ...partial,
  } as EstimateSignatureEvent;
}

function event(partial: Partial<ScheduleEvent> & Pick<ScheduleEvent, "id" | "startsAt">): ScheduleEvent {
  return {
    title: partial.id,
    kind: "production",
    endsAt: partial.startsAt,
    location: "",
    assignee: "",
    opportunityId: null,
    jobId: null,
    clientId: null,
    notes: "",
    ...partial,
  };
}

const contacts = [
  { id: "c-shelly", name: "Shelly Tedder", phone: "(214) 555-0101" },
  { id: "c-mike", name: "Mike Hawbaker", phone: "" },
];

// Proposals to chase: hot (opened recently) first, then most viewed, then oldest.
{
  const jobs = [
    job({ id: "shelly", status: "precon", name: "Shelly Tedder", primaryContactId: "c-shelly", street: "5309 Singing Brook Rd" }),
    job({ id: "mike", status: "precon", name: "Mike Hawbaker", primaryContactId: "c-mike" }),
    job({ id: "old", status: "precon", name: "Old Lead" }),
  ];
  const rows = proposalsToChase({
    now,
    jobs,
    opportunities: [],
    lines: [] as EstimateLine[],
    contacts,
    customerName: (item) => item.name,
    estimates: [
      estimate({ id: "e-shelly", number: "EST-1259", jobId: "shelly", status: "viewed", sentAt: "2026-11-25T10:00:00" }),
      estimate({ id: "e-mike", number: "EST-1227", jobId: "mike", status: "sent", sentAt: "2026-11-10T10:00:00" }),
      estimate({ id: "e-old", number: "EST-1100", jobId: "old", status: "sent", sentAt: "2026-10-01T10:00:00" }),
      estimate({ id: "e-signed", number: "EST-1300", jobId: "shelly", status: "accepted", sentAt: "2026-11-20T10:00:00" }),
      estimate({ id: "e-draft", number: "EST-1301", jobId: "mike", status: "draft" }),
    ],
    signatureEvents: [
      opened({ id: "o1", estimateId: "e-shelly", createdAt: "2026-11-29T18:00:00", signerName: "Shelly Tedder" }),
      opened({ id: "o2", estimateId: "e-shelly", createdAt: "2026-11-28T09:00:00" }),
      opened({ id: "o3", estimateId: "e-mike", createdAt: "2026-11-12T09:00:00" }),
      opened({ id: "o4", estimateId: "e-mike", createdAt: "2026-11-13T09:00:00" }),
      opened({ id: "o5", estimateId: "e-mike", createdAt: "2026-11-14T09:00:00" }),
    ],
  });
  assert.deepEqual(
    rows.map((row) => row.number),
    ["EST-1259", "EST-1227", "EST-1100"],
  );
  assert.equal(rows[0].hot, true);
  assert.equal(rows[0].detail, "Opened 2× · sent 4 days ago");
  assert.equal(rows[0].title, "Shelly Tedder");
  assert.equal(rows[0].place, "5309 Singing Brook Rd");
  assert.equal(rows[0].phone, "(214) 555-0101");
  assert.ok(rows[0].textHref.includes("shelly"));
  assert.equal(rows[1].hot, false);
  assert.equal(rows[1].views, 3);
  assert.equal(rows[2].detail, "Not opened yet · sent 59 days ago");
  assert.equal(chaseSummary(rows), "3 unsigned · $0");
  assert.equal(chaseSummary([]), "Nothing unsigned");
}

// Hot signals: only opens inside the window, one row per proposal, newest first.
{
  const jobs = [job({ id: "shelly", status: "precon", name: "Shelly Tedder", primaryContactId: "c-shelly" })];
  const rows = hotSignals({
    now,
    jobs,
    contacts,
    estimates: [
      estimate({ id: "e-shelly", number: "EST-1259", jobId: "shelly", status: "viewed" }),
      estimate({ id: "e-mike", number: "EST-1227", contactId: "c-mike", status: "viewed" }),
      estimate({ id: "e-done", number: "EST-1000", status: "accepted" }),
    ],
    signatureEvents: [
      opened({ id: "a", estimateId: "e-shelly", createdAt: "2026-11-29T18:12:00", signerName: "Shelly" }),
      opened({ id: "b", estimateId: "e-shelly", createdAt: "2026-11-29T17:00:00" }),
      opened({ id: "c", estimateId: "e-mike", createdAt: "2026-11-28T08:00:00" }),
      opened({ id: "d", estimateId: "e-mike", createdAt: "2026-11-20T08:00:00" }),
      opened({ id: "e", estimateId: "e-done", createdAt: "2026-11-29T18:00:00" }),
      opened({ id: "f", estimateId: "missing", createdAt: "2026-11-29T18:00:00" }),
    ],
  });
  assert.deepEqual(
    rows.map((row) => [row.who, row.number, row.when, row.views]),
    [
      ["Shelly", "EST-1259", "1h ago", 2],
      ["Mike Hawbaker", "EST-1227", "1d ago", 2],
    ],
  );
  assert.equal(rows[0].phone, "(214) 555-0101");
  assert.equal(rows[0].href, "/jobs?job=shelly");
  assert.equal(rows[1].phone, "", "no number means no call button");
  assert.equal(rows[1].href, "/estimates/e-mike");
  assert.equal(hotSignals({ now, jobs, contacts, estimates: [], signatureEvents: [], hours: 1 }).length, 0);
}

// Unscheduled: active jobs with nothing on the calendar from today on.
{
  const model = unscheduledJobs({
    now,
    customerName: (item) => item.name,
    jobs: [
      job({ id: "a", status: "in_progress", startDate: "2026-11-02" }),
      job({ id: "b", status: "in_progress", startDate: "2026-11-01" }),
      job({ id: "c", status: "precon" }),
      job({ id: "d", status: "precon" }),
      job({ id: "e", status: "complete" }),
      job({ id: "f", status: "on_hold" }),
      job({ id: "g", status: "precon", deletedAt: "2026-11-01T00:00:00" }),
    ],
    events: [
      event({ id: "future", startsAt: "2026-12-02T08:00:00", jobId: "b" }),
      event({ id: "past", startsAt: "2026-11-20T08:00:00", jobId: "c" }),
      event({ id: "today", startsAt: "2026-11-29T08:00:00", jobId: "d" }),
    ],
  });
  assert.equal(model.inProgress, 1);
  assert.equal(model.precon, 1);
  assert.deepEqual(
    model.jobs.map((item) => [item.id, item.stage]),
    [
      ["a", "in_progress"],
      ["c", "precon"],
    ],
  );
  assert.equal(model.summary, "1 job in progress and 1 in precon have nothing on the calendar yet.");
  const clean = unscheduledJobs({ now, customerName: (item) => item.name, jobs: [job({ id: "e", status: "complete" })], events: [] });
  assert.equal(clean.summary, "Every active job has a date on the calendar.");
  assert.equal(clean.jobs.length, 0);
}

// Cassio brief: status sentence, then the single next step.
{
  const desk = buildHomeDesk({
    now,
    firstName: "Brady",
    jobs: [],
    opportunities: [],
    estimates: [estimate({ id: "e1", status: "sent", sentAt: "2026-11-20T10:00:00" })],
    lines: [] as EstimateLine[],
    tasks: [],
    events: [],
    activities: [],
    contacts: [],
    customerName: (item) => item.name,
    closeouts: [],
    signed: { amount: 125_000, count: 4, avg: 31_250 },
    quota: 250_000,
    qb: { invoiceCount: 11, expenseCount: 34, paymentCount: 24 },
    accounting: [],
    returning: [],
    jobCodes: [],
    viewer: null,
  });
  const brief = cassioBrief(desk);
  assert.equal(
    brief.status,
    "You have 1 review and 2 money items waiting, and $125K signed this month, 50% of the $250K goal with 1 day left.",
  );
  assert.equal(brief.next, "Start with the 1 unsigned proposal — $0 is sitting with homeowners.");

  const quiet = cassioBrief({ ...desk, counts: { all: 0, calls: 0, reviews: 0, money: 0 }, proposals: { count: 0, amount: 0 }, jobs: { ...desk.jobs, missingContract: 0 }, attention: [] });
  assert.ok(quiet.status.startsWith("You have nothing waiting on you, and"));
  assert.equal(quiet.next, "Nothing is on fire. Work the open leads.");
}

console.log("home-widget-data tests passed");
