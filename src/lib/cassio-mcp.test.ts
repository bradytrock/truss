import assert from "node:assert/strict";
import { formatCassioCrm, formatDraftEstimate, formatEstimateActivity, formatJobNotes, formatRecentUpdates, handleCassioMcp } from "./cassio-mcp.ts";

const opened = formatEstimateActivity({
  ok: true,
  seat: "Maya Chen",
  matches: [
    {
      contact: "Bryce Jones",
      estimate: "1042",
      name: "Roof",
      status: "viewed",
      sentAt: "2026-11-16T15:00:00Z",
      job: "BJ081926-A",
      address: "12 Oak St",
      opens: 1,
      lastOpenedAt: "2026-11-17T18:04:00Z",
    },
  ],
});
assert.match(opened, /Maya Chen/);
assert.match(opened, /Bryce Jones/);
assert.match(opened, /opened 1 time/);
assert.match(opened, /1042/);

assert.match(formatEstimateActivity({ ok: true, matches: [] }), /No estimate/);
assert.match(formatEstimateActivity({ ok: false, error: "This number is not connected to a Truss book." }), /not connected/);
assert.match(formatRecentUpdates({ ok: true, seat: "Maya", matches: [] }), /last 14 days/);

const listed = await handleCassioMcp({ jsonrpc: "2.0", id: 1, method: "tools/list" }, async () => "unused");
const tools = (listed.body as { result: { tools: { name: string; annotations: { readOnlyHint: boolean } }[] } }).result
  .tools;
assert.equal(tools.length, 20);
assert.equal(tools.filter((tool) => tool.annotations.readOnlyHint).length, 8);
assert.equal(tools.some((tool) => tool.name === "search_book" && tool.annotations.readOnlyHint), true);
assert.equal(tools.some((tool) => tool.name === "create_lead" && tool.annotations.readOnlyHint === false), true);
assert.equal(tools.some((tool) => tool.name === "job_notes" && tool.annotations.readOnlyHint), true);
assert.equal(tools.some((tool) => tool.name === "draft_estimate" && tool.annotations.readOnlyHint === false), true);

const notes = formatJobNotes({
  ok: true,
  code: "BJ081926-A",
  name: "Jones",
  description: "Two layers",
  notes: [{ type: "note", body: "They want architectural, budget $8,400" }],
  squares: null,
  templates: ["Architectural"],
  gaps: ["square count", "template name"],
});
assert.match(notes, /Two layers/);
assert.match(notes, /architectural/);
assert.doesNotMatch(notes, /\$/);
assert.match(notes, /Ask only for: square count, template name/);

const draft = formatDraftEstimate(
  {
    ok: true,
    number: "EST-1042",
    code: "BJ081926-A",
    name: "Jones",
    lines: [{ title: "Architectural", quantity: 28, unit: "SQ" }],
    total: 12400,
    status: "draft",
  },
  true,
);
assert.match(draft, /EST-1042/);
assert.match(draft, /\$12,400/);
assert.match(draft, /not sent/);
const lumpDraft = formatDraftEstimate(
  {
    ok: true,
    number: "EST-1043",
    code: "BJ081926-A",
    name: "Jones",
    lines: [{ title: "Tear off", quantity: 1, unit: "LS" }],
    total: 18500,
    lump: true,
    status: "draft",
  },
  true,
);
assert.match(lumpDraft, /Lump sum \$18,500/);
assert.match(lumpDraft, /Line prices are hidden/);
assert.match(lumpDraft, /not sent/);
const groupDraft = formatDraftEstimate(
  { ok: true, number: "EST-1042", code: "BJ081926-A", name: "Jones", lines: [], total: 12400, status: "draft" },
  false,
);
assert.doesNotMatch(groupDraft, /\$/);
assert.equal(tools.some((tool) => tool.name === "share_lead_status" && tool.annotations.readOnlyHint === false), true);

const book = formatCassioCrm(
  {
    ok: true,
    action: "job",
    code: "BJ081926-A",
    name: "Jones",
    contact: "Bryce Jones",
    column: "lead",
    soldFor: 8400,
    estimates: [{ number: "EST-1042", name: "Roof", status: "draft" }],
  },
  true,
);
assert.match(book, /BJ081926-A/);
assert.match(book, /\$8,400/);
const quiet = formatCassioCrm(
  { ok: true, action: "estimate", number: "EST-1042", name: "Roof", status: "draft", lineTotal: 12400, lines: [] },
  false,
);
assert.match(quiet, /EST-1042/);
assert.doesNotMatch(quiet, /\$/);

const called = await handleCassioMcp(
  { jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "estimate_activity", arguments: { query: "Bryce" } } },
  async (name, args) => `${name}:${args.query}`,
);
assert.match(JSON.stringify(called.body), /estimate_activity:Bryce/);

const note = await handleCassioMcp({ jsonrpc: "2.0", method: "notifications/initialized" }, async () => "unused");
assert.equal(note.status, 202);
assert.equal(note.body, null);

console.log("cassio-mcp.test.ts ok");
