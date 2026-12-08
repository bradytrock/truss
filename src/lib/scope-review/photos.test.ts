import assert from "node:assert/strict";
import { mergePhotoMatches, parsePhotoAnalysis, parsePhotoMatchResponse, suggestPhotoMatches } from "./photos.ts";

const suggestions = suggestPhotoMatches({
  items: [
    { id: "drip", ruleKey: "drip_edge", description: "Drip edge" },
    { id: "pipes", ruleKey: "pipe_jacks", description: "Pipe jack" },
  ],
  photos: [
    { id: "p1", caption: "Drip edge close-up at the eave", notes: "", tags: [], component: "" },
    { id: "p2", caption: "Field", notes: "Accepted AI note", tags: ["pipe_jack", "hail"], component: "pipe_jack" },
    { id: "p3", caption: "Kitchen", notes: "", tags: [], component: "overview" },
  ],
});
assert.deepEqual(suggestions.find((item) => item.itemId === "drip")?.photoIds, ["p1"]);
assert.deepEqual(suggestions.find((item) => item.itemId === "pipes")?.photoIds, ["p2"]);

const draft = parsePhotoAnalysis({
  notes: "Hail hits and granule loss on the field shingles.",
  component: "shingles",
  damage: ["hail", "granule loss"],
  condition: "damaged",
});
assert.equal(draft?.component, "shingles");
assert.deepEqual(draft?.damageTypes, ["hail", "granule_loss"]);
assert.ok(draft?.tags.includes("hail"));
assert.equal(parsePhotoAnalysis({ notes: "", component: "other", damage: [] }), null);

const ai = parsePhotoMatchResponse(
  { matches: [{ itemId: "drip", photoIds: ["p1", "missing"] }, { itemId: "nope", photoIds: ["p1"] }] },
  new Set(["drip", "pipes"]),
  new Set(["p1", "p2"]),
);
const merged = mergePhotoMatches(suggestions, ai);
assert.equal(merged.find((item) => item.itemId === "drip")?.source, "ai");
assert.deepEqual(merged.find((item) => item.itemId === "drip")?.photoIds, ["p1"]);
assert.equal(merged.find((item) => item.itemId === "pipes")?.source, "tags");
