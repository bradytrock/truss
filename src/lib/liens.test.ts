import assert from "node:assert/strict";
import {
  LIEN_DATE_DISCLAIMER,
  LIEN_DEADLINE_RULES,
  addCalendarDays,
  addCalendarMonths,
  buildLienTrackerRows,
  computedFilingDeadline,
  computedPreLienDue,
  dayOfNthMonthAfter,
  emptyJobLien,
  filingDeadlinePhrase,
  foreclosureDeadline,
  jobLienPayload,
  knownStateCode,
  lienActivityNote,
  lienAttentionCount,
  lienIsOpen,
  lienReminderDates,
  lienRuleForState,
  lienStateMismatch,
  lienUrgency,
  lienUrgencyLabel,
  lienWaiverPayload,
  nearestActionableDeadline,
  projectedFilingDeadline,
  resolveLienStatus,
  suggestLienStatus,
  waiverTitle,
  withLienDeadlines,
  type JobLien,
  type LienDeadlineRule,
  type LienWaiver,
} from "./liens.ts";

const ok = LIEN_DEADLINE_RULES.find((rule) => rule.state === "OK");
assert.ok(ok);
assert.equal(ok.role, "original_contractor");
assert.equal(ok.filingMonthsAfterLastFurnished, 4);
assert.equal(ok.preLienDaysAfterFirstFurnished, null);
assert.match(LIEN_DATE_DISCLAIMER, /verify with your attorney/i);

assert.equal(addCalendarMonths("2026-06-15", 4), "2026-10-15");
assert.equal(addCalendarMonths("2026-01-31", 4), "2026-05-31");
assert.equal(addCalendarMonths("2026-05-31", 4), "2026-09-30");
assert.equal(addCalendarMonths("2026-10-31", 4), "2027-02-28");
assert.equal(addCalendarMonths("2023-10-31", 4), "2024-02-29");
assert.equal(addCalendarMonths("2026-11-30", 4), "2027-03-30");
assert.equal(addCalendarMonths("not-a-date", 4), null);

const base = emptyJobLien("job-1", {
  id: "lien-1",
  ownerName: "  Ada Owner  ",
  propertyAddress: "  10 Elm St, Tulsa, OK  ",
  updatedAt: "2026-06-01T00:00:00.000Z",
});

const furnished: JobLien = {
  ...base,
  state: "ok",
  firstFurnishedDate: "2026-06-01",
  lastFurnishedDate: "2026-06-15",
};

assert.equal(computedFilingDeadline(furnished), "2026-10-15");
assert.equal(computedPreLienDue(furnished), null);
assert.equal(lienRuleForState("Oklahoma")?.state, "OK");
assert.equal(computedFilingDeadline({ ...furnished, lastFurnishedDate: null }), null);

const texas = lienRuleForState("TX");
assert.ok(texas);
assert.equal(texas.citation, "Texas Prop. Code ch. 53");
assert.equal(texas.ownerCopyDaysAfterFiling, 5);
assert.equal(texas.foreclosureYearsAfterFilingDeadline, 1);
assert.equal(filingDeadlinePhrase(texas), "15th day of 3rd month after completion");
assert.equal(dayOfNthMonthAfter("2026-12-09", 3, 15), "2027-03-15");
assert.equal(dayOfNthMonthAfter("2026-01-31", 1, 31), "2026-02-28");
assert.equal(computedFilingDeadline({ ...furnished, state: "TX", lastFurnishedDate: "2026-12-09" }), "2027-03-15");
assert.equal(
  projectedFilingDeadline({ ...furnished, state: "TX", lastFurnishedDate: null, firstFurnishedDate: "2026-12-09" }),
  "2027-03-15",
);
assert.equal(projectedFilingDeadline({ ...furnished, state: "TX", lastFurnishedDate: null, firstFurnishedDate: null }), null);
assert.equal(foreclosureDeadline("2027-03-15", texas), "2028-03-15");
assert.deepEqual(
  lienReminderDates("2027-03-15").map((item) => item.date),
  ["2027-02-13", "2027-03-08"],
);
assert.equal(addCalendarDays("2027-03-15", -30), "2027-02-13");
assert.equal(knownStateCode("Texas"), "TX");
assert.equal(knownStateCode("tx"), "TX");
assert.equal(knownStateCode(""), null);
assert.equal(knownStateCode("Nope"), null);
assert.equal(lienStateMismatch("OK", "TX"), "TX");
assert.equal(lienStateMismatch("Texas", "TX"), null);
assert.equal(lienStateMismatch("OK", ""), null);

const dayRule: LienDeadlineRule = {
  state: "ZZ",
  name: "Sample",
  role: "subcontractor",
  filingMonthsAfterLastFurnished: null,
  filingDaysAfterLastFurnished: 90,
  preLienDaysAfterFirstFurnished: 20,
  summary: "Sample day-count rule for tests.",
};
assert.equal(computedFilingDeadline({ ...furnished, state: "ZZ" }, [dayRule]), "2026-09-13");
assert.equal(computedPreLienDue({ ...furnished, state: "ZZ" }, [dayRule]), "2026-06-21");

const prepared = withLienDeadlines(furnished);
assert.equal(prepared.state, "OK");
assert.equal(prepared.ownerName, "Ada Owner");
assert.equal(prepared.propertyAddress, "10 Elm St, Tulsa, OK");
assert.equal(prepared.lienFilingDeadline, "2026-10-15");
assert.equal(prepared.preLienNoticeDueDate, null);
assert.equal(prepared.status, "monitoring");

assert.equal(suggestLienStatus(prepared), "monitoring");
assert.equal(
  suggestLienStatus({ ...prepared, preLienNoticeSentDate: "2026-06-20" }),
  "notice_sent",
);
assert.equal(suggestLienStatus({ ...prepared, lienFiledDate: "2026-07-01" }), "filed");
assert.equal(suggestLienStatus({ ...prepared, lienReleaseDate: "2026-08-01" }), "released");

const noticed = withLienDeadlines({ ...prepared, preLienNoticeSentDate: "2026-06-20" });
assert.equal(noticed.status, "notice_sent");
const filed = withLienDeadlines({ ...noticed, lienFiledDate: "2026-07-01" });
assert.equal(filed.status, "filed");
const released = withLienDeadlines({ ...filed, lienReleaseDate: "2026-08-01" });
assert.equal(released.status, "released");

const optedOut = withLienDeadlines({
  ...furnished,
  status: "not_needed",
  lienFiledDate: "2026-07-01",
  lienReleaseDate: "2026-08-01",
});
assert.equal(optedOut.status, "not_needed");
assert.equal(lienIsOpen(optedOut.status), false);

const paid = withLienDeadlines({ ...filed, status: "paid" });
assert.equal(paid.status, "paid");
assert.equal(resolveLienStatus({ ...filed, status: "released" }), "released");
assert.equal(lienIsOpen("monitoring"), true);
assert.equal(lienIsOpen("notice_sent"), true);
assert.equal(lienIsOpen("filed"), true);
assert.equal(lienIsOpen("released"), false);

const manualNotice = withLienDeadlines({
  ...furnished,
  preLienNoticeDueDate: "2026-06-25",
});
assert.equal(manualNotice.preLienNoticeDueDate, "2026-06-25");
assert.equal(nearestActionableDeadline(manualNotice)?.kind, "pre_lien");
assert.equal(nearestActionableDeadline(manualNotice)?.date, "2026-06-25");

const filingOnly = withLienDeadlines(furnished);
assert.equal(nearestActionableDeadline(filingOnly)?.kind, "filing");
assert.equal(lienUrgency(filingOnly, "2026-10-01"), "due_soon");
assert.equal(lienUrgencyLabel(filingOnly, "2026-10-01"), "Filing deadline due in 14 days");
assert.equal(lienUrgency(filingOnly, "2026-10-02"), "due_soon");
assert.equal(lienUrgency(filingOnly, "2026-09-30"), "ok");
assert.equal(lienUrgency(filingOnly, "2026-10-15"), "due_soon");
assert.equal(lienUrgencyLabel(filingOnly, "2026-10-15"), "Filing deadline due today");
assert.equal(lienUrgency(filingOnly, "2026-10-16"), "overdue");
assert.equal(lienUrgencyLabel(filingOnly, "2026-10-16"), "Filing deadline 1 day overdue");
assert.equal(lienUrgency(filed, "2026-10-20"), "none");
assert.equal(lienUrgency(released, "2026-06-01"), "none");

const preLienHot = withLienDeadlines({
  ...furnished,
  preLienNoticeDueDate: "2026-06-10",
});
assert.equal(lienUrgency(preLienHot, "2026-06-12"), "overdue");
assert.match(lienUrgencyLabel(preLienHot, "2026-06-12") ?? "", /Pre-lien/);

assert.equal(lienAttentionCount([filingOnly, filed, released], "2026-10-16"), 1);

const other = withLienDeadlines({
  ...emptyJobLien("job-2", { id: "lien-2", updatedAt: "2026-01-01T00:00:00.000Z" }),
  state: "OK",
  lastFurnishedDate: "2026-01-01",
  status: "monitoring",
});
assert.equal(other.lienFilingDeadline, "2026-05-01");

const closed = withLienDeadlines({
  ...emptyJobLien("job-3", { id: "lien-3" }),
  status: "paid",
  ownerName: "Paid Person",
});

const rows = buildLienTrackerRows({
  liens: [filingOnly, other, closed, filed],
  jobs: [
    { id: "job-1", name: "Elm roof", code: "TR100", location: "10 Elm St" },
    { id: "job-2", name: "Oak roof", code: "TR050", location: "2 Oak Ave" },
    { id: "job-3", name: "Paid roof", code: "TR200", location: "9 Paid Ln" },
  ],
  filter: "open",
  today: "2026-10-16",
});
assert.deepEqual(
  rows.map((row) => `${row.lien.jobId}:${row.lien.status}`),
  ["job-2:monitoring", "job-1:monitoring", "job-1:filed"],
);
assert.equal(rows[0].urgency, "overdue");
assert.equal(rows[1].urgency, "overdue");
assert.equal(rows[2].daysUntil, null);

const attention = buildLienTrackerRows({
  liens: [filingOnly, other, filed],
  jobs: [],
  filter: "attention",
  today: "2026-04-20",
});
assert.equal(attention.length, 1);
assert.equal(attention[0].lien.jobId, "job-2");

const searched = buildLienTrackerRows({
  liens: [filingOnly, other],
  jobs: [{ id: "job-1", name: "Elm roof", code: "TR100", location: "10 Elm St" }],
  filter: "all",
  today: "2026-01-01",
  query: "elm",
});
assert.equal(searched.length, 1);
assert.equal(searched[0].lien.id, "lien-1");

const paidRows = buildLienTrackerRows({
  liens: [closed, filingOnly],
  jobs: [],
  filter: "paid",
  today: "2026-01-01",
});
assert.equal(paidRows.length, 1);
assert.equal(paidRows[0].lien.status, "paid");

const payload = jobLienPayload(
  { ...furnished, id: "lien-1", updatedAt: "2026-06-16T12:00:00.000Z" },
  "company-1",
);
assert.equal(payload.company_id, "company-1");
assert.equal(payload.job_id, "job-1");
assert.equal(payload.state, "OK");
assert.equal(payload.lien_filing_deadline, "2026-10-15");
assert.equal(payload.status, "monitoring");
assert.equal(payload.owner_name, "Ada Owner");
assert.equal(payload.county_recorder, "");
assert.equal(payload.homestead, "unknown");

assert.match(lienActivityNote(undefined, prepared) ?? "", /Lien tracking started/);
assert.equal(
  lienActivityNote(prepared, { ...prepared, status: "notice_sent" }),
  "Lien status is Notice sent.",
);
assert.equal(lienActivityNote(prepared, { ...prepared, notes: "called the owner" }), null);

const waiver: LienWaiver = {
  id: "waiver-1",
  jobId: "job-1",
  lienId: "lien-1",
  direction: "given",
  condition: "conditional",
  scope: "partial",
  waiverDate: "2026-07-04T00:00:00.000Z",
  amount: 1500,
  party: "  ABC Supply  ",
  storagePath: "company/job-files/job-1/lien-waivers/waiver-1.pdf",
  fileName: "waiver.pdf",
  contentType: "application/pdf",
  createdAt: "2026-07-04T00:00:00.000Z",
  updatedAt: "2026-07-04T00:00:00.000Z",
};
assert.equal(waiverTitle(waiver), "Conditional partial · given");
const waiverRow = lienWaiverPayload(waiver, "company-1");
assert.equal(waiverRow.party, "ABC Supply");
assert.equal(waiverRow.waiver_date, "2026-07-04");
assert.equal(waiverRow.direction, "given");
assert.equal(waiverRow.condition, "conditional");
assert.equal(waiverRow.scope, "partial");
assert.equal(waiverRow.storage_path, waiver.storagePath);

console.log("liens.test.ts ok");
