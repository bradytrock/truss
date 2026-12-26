import assert from "node:assert/strict";
import {
  activityAgeLabel,
  activityIndex,
  boardPillLabel,
  closedJobCount,
  compareJobsByActivity,
  jobsDeskCsv,
  jobsDeskLensCounts,
  jobsDeskPasses,
  latestActivityAt,
  listHealthLabel,
  listRowsForStage,
  openBookStats,
  openShare,
  jobSourceLine,
} from "./jobs-desk";
import type { JobsDeskFacts } from "./jobs-desk";
import type { BoardCue } from "./work-board";

function row(patch: Partial<JobsDeskFacts> & Pick<JobsDeskFacts, "column">): JobsDeskFacts {
  return {
    value: 1000,
    cue: { label: "On track · 3d", tone: "steady" },
    activityAt: "2026-12-01T00:00:00.000Z",
    ownerId: "bj",
    sourceKey: "website",
    market: "residential",
    trades: ["roofing"],
    deleted: false,
    ...patch,
  };
}

const followUp: BoardCue = { label: "Viewed · follow up", tone: "attention" };
const aging: BoardCue = { label: "Aging · 35d", tone: "aging" };
const stale: BoardCue = { label: "Stale · 65d", tone: "stale" };

const rows = [
  row({ column: "lead", value: 387_000, ownerId: "bj" }),
  row({ column: "proposal_sent", value: 166_000, cue: followUp, ownerId: "ho" }),
  row({ column: "supplementing", value: 8_763, ownerId: "sr" }),
  row({ column: "in_progress", value: 244_000, ownerId: "bj" }),
  row({ column: "punch", value: 3_687, cue: stale, ownerId: "bj" }),
  row({ column: "complete", value: 1_100_000, cue: { label: "Done", tone: "done" }, ownerId: "bj" }),
  row({ column: "lead", value: 0, cue: aging, sourceKey: "", ownerId: "nn", market: "commercial", trades: ["gutters"] }),
];

const query = {
  lens: "all" as const,
  viewerId: "bj",
  ownerIds: null,
  source: "",
  market: "" as const,
  trade: "",
};

assert.equal(jobsDeskPasses(rows[0]!, query), true);
assert.equal(jobsDeskPasses(rows[1]!, { ...query, lens: "mine" }), false, "mine is the viewer's book");
assert.equal(jobsDeskPasses(rows[0]!, { ...query, lens: "mine" }), true);
assert.equal(jobsDeskPasses(rows[1]!, { ...query, lens: "follow_up" }), true);
assert.equal(jobsDeskPasses(rows[0]!, { ...query, lens: "follow_up" }), false);
assert.equal(jobsDeskPasses(rows[6]!, { ...query, source: "__none" }), true, "not set is an empty source");
assert.equal(jobsDeskPasses(rows[0]!, { ...query, source: "website" }), true);
assert.equal(jobsDeskPasses(rows[0]!, { ...query, market: "commercial" }), false);
assert.equal(jobsDeskPasses(rows[6]!, { ...query, trade: "gutters" }), true);
assert.equal(jobsDeskPasses(rows[0]!, { ...query, ownerIds: new Set(["ho"]) }), false);

const counts = jobsDeskLensCounts(rows, query);
assert.equal(counts.all, 7, "all jobs includes complete");
assert.equal(counts.follow_up, 1);
assert.equal(counts.aging, 1);
assert.equal(counts.stale, 1);
assert.equal(counts.no_estimate, 1);

const open = openBookStats(rows);
assert.equal(open.count, 6);
assert.equal(open.value, 387_000 + 166_000 + 8_763 + 244_000 + 3_687);
assert.equal(openShare(387_000, open.value).label, "48% of open");
assert.equal(openShare(166_000, open.value).label, "21% of open");
assert.equal(openShare(8_763, open.value).label, "1% of open");
assert.equal(openShare(244_000, open.value).label, "30% of open");
assert.equal(openShare(3_687, open.value).label, "<1% of open");
assert.equal(openShare(0, open.value).label, "0% of open");
assert.equal(closedJobCount(rows), 1);

assert.equal(boardPillLabel(followUp), "Follow up");
assert.equal(boardPillLabel(aging), "Aging · 35d");
assert.equal(listHealthLabel({ label: "On track · 3d", tone: "steady" }), "On track");
assert.equal(listHealthLabel({ label: "Sent · 6d", tone: "steady" }), "Sent");
assert.equal(listHealthLabel(followUp), "Viewed · follow up");
assert.equal(listHealthLabel(stale), "Stale · 65d");

assert.equal(jobSourceLine("referral", "Bruce M."), "Referral · Bruce M.");
assert.equal(jobSourceLine("realtor", "Jeremy"), "Realtor · Jeremy");
assert.equal(jobSourceLine("past_client", ""), "Past Client");
assert.equal(jobSourceLine("", ""), "Not set");

const index = activityIndex([
  { entityType: "job", entityId: "a", createdAt: "2026-12-01T00:00:00.000Z" },
  { entityType: "job", entityId: "a", createdAt: "2026-12-10T00:00:00.000Z" },
  { entityType: "opportunity", entityId: "opp", createdAt: "2026-12-12T00:00:00.000Z" },
]);
assert.equal(latestActivityAt(index, "a", "opp", null), "2026-12-12T00:00:00.000Z");
assert.equal(latestActivityAt(index, "missing", null, "2026-11-01"), "2026-11-01");
assert.equal(activityAgeLabel("2026-12-14T12:00:00.000Z", new Date("2026-12-14T18:00:00.000Z")), "Today");
assert.equal(activityAgeLabel("2026-12-11T12:00:00.000Z", new Date("2026-12-14T18:00:00.000Z")), "3d ago");
assert.equal(activityAgeLabel(null), "No activity");

const named = [
  { name: "Keown", activityAt: "2026-12-14", column: "proposal_sent" as const },
  { name: "Defoe", activityAt: "2026-12-11", column: "in_progress" as const },
  { name: "Quiet", activityAt: null, column: "lead" as const },
];
const recent = [...named].sort(compareJobsByActivity("desc"));
assert.deepEqual(recent.map((item) => item.name), ["Keown", "Defoe", "Quiet"]);
const oldest = [...named].sort(compareJobsByActivity("asc"));
assert.deepEqual(oldest.map((item) => item.name), ["Defoe", "Keown", "Quiet"]);

const listed = listRowsForStage(named, false, null);
assert.equal(listed.length, 3);
assert.equal(listRowsForStage(named, false, "in_progress").length, 1);

const csv = jobsDeskCsv([
  {
    name: "Keown, \"Pat\"",
    address: "2628 Potomac Dr, Flower Mound",
    code: "BJ120926-A",
    column: "proposal_sent",
    value: 96000,
    repName: "Brady Jones",
    source: "Realtor · Jeremy",
    activityLabel: "Today",
    health: "Viewed · follow up",
  },
]);
assert.match(csv, /^Job,Address,Code,Stage,Value,Rep,Source,Activity,Health/);
assert.match(csv, /"Keown, ""Pat"""/);
assert.match(csv, /Proposal sent,96000/);

console.log("jobs desk tests passed");
