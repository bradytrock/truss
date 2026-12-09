import assert from "node:assert/strict";
import { CASSIO_SILENCE } from "./cassio-guard.ts";
import { runCassioAction } from "./cassio-actions.ts";

let calls = 0;
const text = await runCassioAction({
  name: "estimate_activity",
  args: { query: "Bryce" },
  token: "token",
  audience: "group",
  latestText: "Has Bryce opened it?",
  seedChatId: "iMessage;+;chat1",
  rpc: async () => {
    calls += 1;
    return { ok: true };
  },
  sendSeed: async () => {
    calls += 1;
    return true;
  },
  readBook: async () => {
    calls += 1;
    return "Bryce Jones estimate 1042 balance due $10";
  },
});
assert.equal(text, CASSIO_SILENCE);
assert.equal(calls, 0);

const seeds = await runCassioAction({
  name: "estimate_activity",
  args: { query: "Bryce" },
  token: "token",
  audience: "seeds",
  latestText: "Has Bryce opened it?",
  seedChatId: "iMessage;+;chat1",
  rpc: async () => {
    calls += 1;
    return { ok: true };
  },
  sendSeed: async () => true,
  readBook: async () => "Bryce Jones estimate 1042 opened once",
});
assert.equal(seeds, "Bryce Jones estimate 1042 opened once");
assert.equal(calls, 0);

const seedsMoney = await runCassioAction({
  name: "estimate_activity",
  args: { query: "Bryce" },
  token: "token",
  audience: "seeds",
  latestText: "What's the balance?",
  seedChatId: "iMessage;+;chat1",
  rpc: async () => ({ ok: true }),
  sendSeed: async () => true,
  readBook: async () => "Balance due $10",
});
assert.equal(seedsMoney, CASSIO_SILENCE);

const seedsWrite = await runCassioAction({
  name: "log_client_communication",
  args: { client: "Bryce Jones", kind: "note", body: "Called" },
  token: "token",
  audience: "seeds",
  latestText: "Leave a note on Bryce",
  seedChatId: "iMessage;+;chat1",
  rpc: async () => {
    calls += 1;
    return { ok: true };
  },
  sendSeed: async () => true,
  readBook: async () => "unused",
});
assert.match(seedsWrite, /private text/);
assert.equal(calls, 0);

const prepared = await runCassioAction({
  name: "log_client_communication",
  args: { client: "Bryce Jones", kind: "call", body: "Left a voicemail" },
  token: "token",
  audience: "owner_dm",
  latestText: "Log a call with Bryce Jones",
  seedChatId: "",
  rpc: async (name, args) => {
    if (name === "cassio_visible_client") {
      return { ok: true, clientId: "c1", name: "Bryce Jones", openJobId: "j1", openJobCode: "BJ081926-A" };
    }
    if (name === "cassio_action_remember") return { ok: true, summary: args.p_summary };
    return { ok: false };
  },
  sendSeed: async () => false,
  readBook: async () => "unused",
});
assert.match(prepared, /Reply YES/);
assert.match(prepared, /job BJ081926-A/);

const noted = await runCassioAction({
  name: "job_notes",
  args: { job: "Jones" },
  token: "token",
  audience: "seeds",
  latestText: "Estimate Jones",
  seedChatId: "iMessage;+;chat1",
  rpc: async (name) => {
    assert.equal(name, "cassio_job_notes");
    return {
      ok: true,
      code: "BJ081926-A",
      name: "Jones",
      notes: [{ type: "note", body: "Two layers, budget $8400" }],
      squares: null,
      templates: ["Architectural"],
      gaps: ["square count", "template name"],
    };
  },
  sendSeed: async () => false,
  readBook: async () => "unused",
});
assert.match(noted, /Two layers/);
assert.doesNotMatch(noted, /\$/);

const drafted = await runCassioAction({
  name: "draft_estimate",
  args: { job: "Jones", template: "Architectural", squares: 28 },
  token: "token",
  audience: "owner_dm",
  latestText: "28 square architectural",
  seedChatId: "",
  rpc: async (name, args) => {
    assert.equal(name, "cassio_draft_estimate");
    assert.equal(args.p_squares, 28);
    return { ok: true, number: "EST-1042", code: "BJ081926-A", name: "Jones", lines: [], total: 12400, status: "draft" };
  },
  sendSeed: async () => false,
  readBook: async () => "unused",
});
assert.match(drafted, /EST-1042/);
assert.match(drafted, /\$12,400/);

const lump = await runCassioAction({
  name: "draft_estimate",
  args: {
    job: "Jones",
    lumpSum: 18500,
    lines: [
      { title: "Tear off", description: "Haul debris" },
      { title: "Architectural shingles", quantity: 28, unit: "SQ" },
    ],
  },
  token: "token",
  audience: "owner_dm",
  latestText: "Jones: tear off, 28 SQ architectural, lump sum 18500",
  seedChatId: "",
  rpc: async (name, args) => {
    assert.equal(name, "cassio_lump_estimate");
    assert.equal(args.p_lump, 18500);
    const lines = args.p_lines as { title: string; quantity: number; unit: string }[];
    assert.equal(lines[0]?.title, "Tear off");
    assert.equal(lines[1]?.quantity, 28);
    assert.equal(lines[1]?.unit, "SQ");
    return {
      ok: true,
      number: "EST-1043",
      code: "BJ081926-A",
      name: "Jones",
      lines: [
        { title: "Tear off", quantity: 1, unit: "LS" },
        { title: "Architectural shingles", quantity: 28, unit: "SQ" },
      ],
      total: 18500,
      lump: true,
      status: "draft",
    };
  },
  sendSeed: async () => false,
  readBook: async () => "unused",
});
assert.match(lump, /EST-1043/);
assert.match(lump, /Lump sum \$18,500/);
assert.match(lump, /Line prices are hidden/);

const draftedGroup = await runCassioAction({
  name: "draft_estimate",
  args: { job: "Jones", template: "Architectural", squares: 28 },
  token: "token",
  audience: "seeds",
  latestText: "28 square architectural",
  seedChatId: "iMessage;+;chat1",
  rpc: async () => ({ ok: true, number: "EST-1042", code: "BJ081926-A", name: "Jones", lines: [], total: 12400, status: "draft" }),
  sendSeed: async () => false,
  readBook: async () => "unused",
});
assert.match(draftedGroup, /EST-1042/);
assert.doesNotMatch(draftedGroup, /\$/);

const lead = await runCassioAction({
  name: "create_lead",
  args: { firstName: "Bryce", lastName: "Jones", phone: "5125550100", source: "phone" },
  token: "token",
  audience: "owner_dm",
  latestText: "New lead Bryce Jones 5125550100, he called",
  seedChatId: "",
  senderPhone: "+15125550100",
  rpc: async (name, args) => {
    assert.equal(name, "cassio_action_remember");
    assert.equal(args.p_kind, "lead");
    assert.equal(args.p_phone, "+15125550100");
    return { ok: true, summary: args.p_summary };
  },
  sendSeed: async () => false,
  readBook: async () => "unused",
});
assert.match(lead, /Reply YES/);
assert.match(lead, /Bryce Jones/);

const saved = await runCassioAction({
  name: "create_lead",
  args: { firstName: "Brady", lastName: "Jones", phone: "1231231208", source: "past_client" },
  token: "token",
  audience: "owner_dm",
  latestText: "Yes save it",
  seedChatId: "",
  rpc: async (name, args) => {
    assert.equal(name, "cassio_action_commit");
    assert.equal(args.p_kind, "lead");
    return { ok: true, kind: "lead", summary: "Opened lead BJ120826-B for Brady Jones." };
  },
  sendSeed: async () => false,
  readBook: async () => "unused",
});
assert.match(saved, /Saved\. Opened lead BJ120826-B/);

const lookedUp = await runCassioAction({
  name: "get_job",
  args: { job: "Jones" },
  token: "token",
  audience: "seeds",
  latestText: "Where is the Jones job?",
  seedChatId: "iMessage;+;chat1",
  rpc: async (name) => {
    assert.equal(name, "cassio_crm_read");
    return { ok: true, action: "job", code: "BJ081926-A", name: "Jones", column: "lead", soldFor: 8400 };
  },
  sendSeed: async () => false,
  readBook: async () => "unused",
});
assert.match(lookedUp, /BJ081926-A/);
assert.doesNotMatch(lookedUp, /\$/);

console.log("cassio-actions.test.ts ok");
