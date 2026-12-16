import {
  WORK_COLUMNS,
  boardCardAddress,
  boardCardCue,
  boardCardDetails,
  boardCardName,
  boardLensMatches,
  canonicalizeWorkColumn,
  columnAfterCloseoutSubmitted,
  columnAfterInspectionScheduled,
  isShelvedWorkColumn,
  patchForWorkColumn,
  workColumnFor,
} from "./work-board";

function assert(condition: unknown, message: string) {
  if (!condition) throw new Error(message);
}

const gregory = boardCardDetails({
  title: "Gregory — 9144 Shadow Ridge Drive, Highland Village, TX 75077",
  customerName: "Shawn Gregory",
  location: "9144 Shadow Ridge Drive, Highland Village, TX 75077",
  street: "9144 Shadow Ridge Drive",
});
assert(!gregory.showCustomer, "last name already in title");
assert(!gregory.showLocation, "address already in title");
assert(gregory.title === "Gregory — 9144 Shadow Ridge Drive", "street stays on the title line");
assert(gregory.streetLine === "", "street is not repeated");
assert(gregory.locality === "Highland Village, TX 75077", "city state zip drop below the street");

const distinct = boardCardDetails({
  title: "Roof replacement",
  customerName: "Shawn Gregory",
  location: "9144 Shadow Ridge Drive, Highland Village, TX 75077",
  street: "9144 Shadow Ridge Drive",
});
assert(distinct.showCustomer, "customer is extra");
assert(distinct.showLocation, "location is extra");
assert(distinct.title === "Roof replacement", "title stays the job name");
assert(distinct.streetLine === "9144 Shadow Ridge Drive", "street gets its own full line");
assert(distinct.locality === "Highland Village, TX 75077", "city state zip sit under the street");

const missing = boardCardDetails({
  title: undefined as unknown as string,
  customerName: undefined as unknown as string,
  location: undefined as unknown as string,
});
assert(missing.title === "", "nullish title does not throw");
assert(!missing.showCustomer, "nullish customer is hidden");
assert(!missing.showLocation, "nullish location is hidden");
assert(missing.streetLine === "", "nullish street is hidden");
assert(missing.locality === "", "nullish locality is hidden");

const structured = boardCardDetails({
  title: "Whitby — 100 falcon Ct, Argyle, TX 76226",
  customerName: "Whitby",
  location: "100 falcon Ct, Argyle, TX 76226",
  street: "100 falcon Ct",
  city: "Argyle",
  state: "TX",
  postalCode: "76226",
});
assert(structured.title === "Whitby — 100 falcon Ct", "structured street stays with the name");
assert(structured.locality === "Argyle, TX 76226", "structured city state zip");
assert(structured.streetLine === "", "structured street is not repeated");

const precon = { status: "precon" as const, opportunityId: "opp-1", deletedAt: null };
assert(workColumnFor(precon, { stage: "supplementing" }) === "supplementing", "supplementing stays its own column");
assert(workColumnFor(precon, { stage: "estimating" }) === "supplementing", "estimating folds into supplementing");
assert(workColumnFor(precon, { stage: "interview" }) === "proposal_sent", "follow-up still maps to proposal sent");
assert(workColumnFor(precon, { stage: "bid_submitted" }) === "proposal_sent", "proposal sent stays proposal sent");
assert(workColumnFor(precon, { stage: "inspection" }) === "inspection", "inspection is its own column");
assert(workColumnFor(precon, { stage: "pursuing" }) === "lead", "a lead stays a lead");
assert(
  workColumnFor({ ...precon, status: "in_progress" }, { stage: "inspection" }) === "in_progress",
  "in progress still wins over an inspection stage",
);
assert(
  workColumnFor({ ...precon, status: "complete" }, { stage: "inspection" }) === "complete",
  "a finished job stays complete",
);
assert(workColumnFor(precon, { stage: "awarded" }) === "in_progress", "awarded maps to in progress");
assert(workColumnFor(precon, { stage: "unqualified" }) === "unqualified", "unqualified is its own column");
assert(workColumnFor({ ...precon, deletedAt: "2026-01-01" }, { stage: "unqualified" }) === "deleted", "delete still wins over unqualified");
assert(
  JSON.stringify(patchForWorkColumn("unqualified")) ===
    JSON.stringify({ status: "on_hold", stage: "unqualified" }),
  "unqualified parks the job without deleting it",
);
assert(
  WORK_COLUMNS.indexOf("unqualified") === WORK_COLUMNS.indexOf("lost") - 1,
  "unqualified sits immediately before lost",
);
assert(
  JSON.stringify(patchForWorkColumn("supplementing")) ===
    JSON.stringify({ status: "precon", stage: "supplementing" }),
  "dragging to supplementing writes precon + supplementing",
);
assert(
  WORK_COLUMNS.indexOf("in_progress") === WORK_COLUMNS.indexOf("supplementing") + 1,
  "in progress sits immediately after supplementing",
);
assert(
  WORK_COLUMNS.indexOf("inspection") === WORK_COLUMNS.indexOf("lead") + 1,
  "inspection sits immediately after lead",
);
assert(
  WORK_COLUMNS.indexOf("proposal_sent") === WORK_COLUMNS.indexOf("inspection") + 1,
  "proposal sent sits immediately after inspection",
);
assert(
  JSON.stringify(patchForWorkColumn("inspection")) ===
    JSON.stringify({ status: "precon", stage: "inspection" }),
  "dragging to inspection writes precon + inspection",
);
assert(
  JSON.stringify(patchForWorkColumn("lead")) === JSON.stringify({ status: "precon", stage: "pursuing" }),
  "dragging to lead still writes pursuing",
);
assert(
  JSON.stringify(patchForWorkColumn("proposal_sent")) ===
    JSON.stringify({ status: "precon", stage: "bid_submitted" }),
  "dragging to proposal sent still writes bid submitted",
);
assert(!(WORK_COLUMNS as readonly string[]).includes("estimating"), "estimating is no longer its own column");
assert(canonicalizeWorkColumn("estimating") === "supplementing", "old estimating column name maps to supplementing");

const now = new Date(2026, 9, 28, 15, 0, 0);
const yesterday = boardCardCue({ column: "lead", openedAt: "2026-10-27", now });
assert(yesterday.label === "New · yesterday" && yesterday.tone === "fresh", "a lead from yesterday stays new");
assert(boardCardCue({ column: "lead", openedAt: "2026-10-26", now }).label === "New · 2d", "a two-day lead stays new");
assert(boardCardCue({ column: "lead", openedAt: "2026-10-22", now }).label === "On track · 6d", "a lead past a couple of days is on track");
assert(
  boardCardCue({ column: "inspection", openedAt: "2026-10-21", now }).label === "Inspection · 7d",
  "a fresh inspection names the stage",
);
assert(
  boardCardCue({ column: "inspection", openedAt: "2026-09-04", now }).label === "Stale · 54d",
  "an old inspection still goes stale",
);
assert(boardCardCue({ column: "lead", openedAt: "2026-10-01", now }).label === "Aging · 27d", "a lead past two weeks is aging");
assert(boardCardCue({ column: "lead", openedAt: "2026-09-04", now }).label === "Stale · 54d", "a lead past a month and a half is stale");
const viewed = boardCardCue({ column: "proposal_sent", openedAt: "2026-10-20", estimate: "viewed", now });
assert(
  viewed.label === "Viewed · follow up" && viewed.tone === "attention",
  "a viewed proposal asks for follow up",
);
assert(
  boardCardCue({ column: "supplementing", openedAt: "2026-10-21", now }).label === "Supplementing · 7d",
  "fresh supplementing names the stage",
);
assert(boardCardCue({ column: "in_progress", startedAt: "2026-10-20", now }).label === "On track · 8d", "fresh production stays on track");
assert(boardCardCue({ column: "in_progress", startedAt: "2026-10-11", now }).label === "Aging · 17d", "production past two weeks is aging");
assert(boardCardCue({ column: "complete", now }).label === "Done", "finished work is done");
assert(boardCardName("Shawn Gonzales", "Gonzales — 5400 Ragan Dr") === "Gonzales", "person cards use the last name");
assert(boardCardName("Northline Roofing LLC", "Northline — site") === "Northline Roofing LLC", "company names stay whole");
assert(boardCardName("", "Roof replacement — 1 Main") === "Roof replacement", "blank customer falls back to the title");
assert(
  boardCardName("Goldthwaith — 2010 Thomas Pl, Fort Worth, TX 76107", "Goldthwaith — 2010 Thomas Pl") === "Goldthwaith",
  "a deal title used as the customer keeps the last name",
);
assert(
  boardCardName("Linda Goldthwaith — 2010 Thomas Pl, Fort Worth, TX", "Goldthwaith — 2010 Thomas Pl") === "Goldthwaith",
  "a person plus street still uses the last name",
);
assert(
  boardCardName("Collins — 5907 Dog", "Collins — 5907 Dog Leg Ct") === "Collins",
  "a short deal title does not use the street word as the name",
);
assert(
  boardCardName("Northline Roofing LLC — 100 Main St, Dallas, TX", "Northline — 100 Main") === "Northline Roofing LLC",
  "a company deal title stays the company name",
);
assert(boardCardName("Davilia", "Davilia — 5301 Pine Valley Drive") === "Davilia", "a one-word customer stays as written");
assert(boardCardName("", "") === "Untitled job", "a blank card is untitled");
assert(
  boardCardAddress({ street: "5400 Ragan Dr", city: "The Colony", state: "TX" }) === "5400 Ragan Dr, The Colony",
  "address is street and city",
);
assert(isShelvedWorkColumn("lost"), "lost is closed");
assert(!isShelvedWorkColumn("complete"), "complete stays on the open board");
assert(columnAfterInspectionScheduled("lead") === "inspection", "an inspection moves a lead");
assert(columnAfterInspectionScheduled("inspection") === null, "a second inspection stays in inspection");
assert(columnAfterInspectionScheduled("proposal_sent") === null, "an inspection does not pull a proposal back");
assert(columnAfterInspectionScheduled("in_progress") === null, "an inspection does not pull production back");
assert(columnAfterInspectionScheduled("on_hold") === null, "an inspection leaves a held job held");
assert(columnAfterInspectionScheduled("lost") === null, "an inspection leaves a lost job lost");
assert(columnAfterCloseoutSubmitted("punch") === "complete", "closeout finishes a punch job");
assert(columnAfterCloseoutSubmitted("in_progress") === "complete", "closeout finishes production");
assert(columnAfterCloseoutSubmitted("lead") === "complete", "closeout finishes a lead that was submitted");
assert(columnAfterCloseoutSubmitted("complete") === null, "a finished job stays finished");
assert(columnAfterCloseoutSubmitted("lost") === null, "closeout leaves a lost job lost");
assert(columnAfterCloseoutSubmitted("unqualified") === null, "closeout leaves an unqualified job unqualified");
assert(columnAfterCloseoutSubmitted("deleted") === null, "closeout leaves a deleted job deleted");

const onTrack = { label: "On track · 6d", tone: "steady" as const };
const followUp = { label: "Viewed · follow up", tone: "attention" as const };
const agingCue = { label: "Aging · 20d", tone: "aging" as const };
const staleCue = { label: "Stale · 50d", tone: "stale" as const };
assert(boardLensMatches("all", onTrack, 100), "all keeps every card");
assert(boardLensMatches("follow_up", followUp, 100), "follow-up is a viewed proposal");
assert(!boardLensMatches("follow_up", agingCue, 0), "aging is not the follow-up lens");
assert(boardLensMatches("aging", agingCue, 100), "aging lens matches an aging cue");
assert(!boardLensMatches("aging", staleCue, 100), "stale does not count as aging");
assert(boardLensMatches("stale", staleCue, 100), "stale lens matches a stale cue");
assert(boardLensMatches("no_estimate", onTrack, 0), "no estimate is a zero amount");
assert(!boardLensMatches("no_estimate", onTrack, 1), "a dollar still counts as an estimate");

console.log("work-board card tests passed");
