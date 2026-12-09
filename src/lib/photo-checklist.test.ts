import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  ROOF_REPLACEMENT_TEMPLATE,
  categoryForChecklistItem,
  checklistItemStatus,
  checklistPhotoLabel,
  checklistProgress,
  checklistTemplatesToCopy,
  draftsForTemplate,
  groupJobChecklist,
  isMissingChecklistSchema,
  missingRequiredPhotoWarning,
  naReasonError,
  photoChecklistBadge,
  photoChecklistDetail,
  templateDraftError,
  templatesToApply,
  type JobChecklistItem,
  type PhotoChecklistTemplate,
} from "./photo-checklist.ts";

function template(partial: Partial<PhotoChecklistTemplate> & Pick<PhotoChecklistTemplate, "id" | "trade">): PhotoChecklistTemplate {
  return {
    name: partial.name ?? partial.id,
    description: "",
    seedKey: null,
    items: partial.items ?? [
      { id: `${partial.id}-a`, name: "Front elevation", description: "", required: true, sortOrder: 10 },
      { id: `${partial.id}-b`, name: "Optional detail", description: "", required: false, sortOrder: 20 },
    ],
    ...partial,
  };
}

function item(partial: Partial<JobChecklistItem> & Pick<JobChecklistItem, "id">): JobChecklistItem {
  return {
    jobId: "job-1",
    templateId: "roof",
    templateItemId: partial.id,
    name: partial.name ?? partial.id,
    description: "",
    required: true,
    sortOrder: 10,
    naReason: "",
    naAt: null,
    ...partial,
  };
}

const roof = template({ id: "roof", trade: "roofing", name: "Roof replacement" });
const gutters = template({ id: "gutters", trade: "gutters", name: "Gutters" });
const anyJob = template({ id: "any", trade: null, name: "Every job" });

assert.equal(ROOF_REPLACEMENT_TEMPLATE.items.length, 10);
assert.ok(ROOF_REPLACEMENT_TEMPLATE.items.every((shot) => shot.required));
assert.deepEqual(
  ROOF_REPLACEMENT_TEMPLATE.items.map((shot) => shot.name),
  [
    "Front elevation",
    "Each roof slope before",
    "Decking",
    "Ice & water",
    "Underlayment",
    "Flashing and valleys",
    "Ridge vent",
    "Each slope after",
    "Dumpster and cleanup",
    "Address and house number",
  ],
);

const sql = readFileSync(
  new URL("../../supabase/migrations/20261209120000_photo_checklists.sql", import.meta.url),
  "utf8",
);
for (const shot of ROOF_REPLACEMENT_TEMPLATE.items) {
  assert.ok(sql.includes(`'${shot.name}'`), `migration seeds ${shot.name}`);
}
assert.ok(sql.includes("company isolation"));
assert.ok(sql.includes("enable row level security"));
assert.match(sql, /does not send email/i);

assert.deepEqual(
  templatesToApply([roof, gutters, anyJob], ["roofing"], []).map((row) => row.id),
  ["roof", "any"],
);
assert.deepEqual(
  templatesToApply([roof, gutters], ["gutters"], []).map((row) => row.id),
  ["gutters"],
);
assert.deepEqual(
  templatesToApply([roof, gutters, anyJob], ["roofing", "gutters"], ["gutters"]).map((row) => row.id),
  ["roof", "any"],
);
assert.deepEqual(
  templatesToApply([roof, anyJob], [], []).map((row) => row.id),
  ["any"],
);
assert.deepEqual(
  templatesToApply([roof, gutters], [], []).map((row) => row.id),
  ["roof"],
);

const healed = checklistTemplatesToCopy(
  [roof],
  ["roofing"],
  [{ templateId: "roof", dismissed: false }],
  [],
);
assert.deepEqual(healed.map((row) => row.id), ["roof"]);
assert.deepEqual(
  checklistTemplatesToCopy([roof], ["roofing"], [{ templateId: "roof", dismissed: true }], []).map((row) => row.id),
  [],
);
assert.deepEqual(
  checklistTemplatesToCopy(
    [roof],
    ["roofing"],
    [{ templateId: "roof", dismissed: false }],
    [item({ id: "kept", templateId: "roof" })],
  ).map((row) => row.id),
  [],
);

const drafts = draftsForTemplate(roof, [
  { templateItemId: "roof-a", sortOrder: 40 },
]);
assert.equal(drafts.length, 1);
assert.equal(drafts[0]?.templateItemId, "roof-b");
assert.equal(drafts[0]?.sortOrder, 50);
assert.equal(draftsForTemplate(roof, [{ templateItemId: "roof-a", sortOrder: 10 }, { templateItemId: "roof-b", sortOrder: 20 }]).length, 0);

const required = item({ id: "front", name: "Front elevation" });
const optional = item({ id: "extra", name: "Optional detail", required: false, sortOrder: 20 });
const slope = item({ id: "slope", name: "Each roof slope before", sortOrder: 30 });
const links = [
  { id: "link-1", jobId: "job-1", itemId: "front", photoId: "cam-1" },
  { id: "link-2", jobId: "job-1", itemId: "slope", photoId: "trashed" },
];

assert.equal(checklistItemStatus(required, links, new Set(["cam-1"])), "captured");
assert.equal(checklistItemStatus(required, links, new Set()), "missing");
assert.equal(
  checklistItemStatus({ ...slope, naAt: "2026-12-09T00:00:00.000Z", naReason: "Flat roof, no slope" }, links, new Set()),
  "na",
);
assert.equal(
  checklistItemStatus({ ...slope, naAt: "2026-12-09T00:00:00.000Z", naReason: "  " }, [], new Set()),
  "missing",
);
assert.equal(
  checklistItemStatus(
    { ...required, naAt: "2026-12-09T00:00:00.000Z", naReason: "Not needed" },
    links,
    new Set(["cam-1"]),
  ),
  "captured",
);

const progress = checklistProgress([required, optional, { ...slope, naAt: "2026-12-09T00:00:00.000Z", naReason: "No second slope" }], links, new Set(["cam-1"]));
assert.equal(progress.required, 2);
assert.equal(progress.satisfied, 2);
assert.equal(progress.missing, 0);
assert.equal(progress.captured, 1);
assert.equal(progress.requiredNa, 1);
assert.equal(progress.complete, true);
assert.equal(photoChecklistBadge(progress).label, "Photos complete");
assert.equal(photoChecklistDetail(progress), "Every required photo is in. 1 marked N/A.");

const open = checklistProgress([required, slope], links, new Set(["cam-1"]));
assert.equal(open.satisfied, 1);
assert.equal(open.missing, 1);
assert.equal(open.complete, false);
assert.equal(photoChecklistBadge(open).label, "Photos 1/2");
assert.equal(photoChecklistBadge(open).tone, "missing");
assert.match(photoChecklistDetail(open), /1 required photo is still missing/);

const optionalOnly = checklistProgress([optional], [], new Set());
assert.equal(optionalOnly.complete, false);
assert.equal(optionalOnly.missing, 0);
assert.equal(photoChecklistBadge(optionalOnly).tone, "idle");

assert.equal(missingRequiredPhotoWarning("punch", open), null);
assert.equal(missingRequiredPhotoWarning("lost", open), null);
assert.equal(missingRequiredPhotoWarning("complete", progress), null);
assert.match(missingRequiredPhotoWarning("complete", open) ?? "", /1 required photo is still missing \(1\/2\)/);
assert.match(missingRequiredPhotoWarning("complete", open) ?? "", /not a block/);

assert.equal(naReasonError("  "), "Add a reason for N/A.");
assert.equal(naReasonError("x".repeat(501)), "Keep the reason under 500 characters.");
assert.equal(naReasonError("Homeowner refused attic access"), null);

assert.equal(templateDraftError({ name: " ", items: [{ name: "Front" }] }), "Name the checklist.");
assert.equal(templateDraftError({ name: "Roof", items: [] }), "Add at least one photo.");
assert.equal(templateDraftError({ name: "Roof", items: [{ name: " " }] }), "Every photo needs a name.");
assert.equal(
  templateDraftError({ name: "Roof", items: [{ name: "Front" }, { name: "front" }] }),
  "Photo names on a checklist have to be unique.",
);
assert.equal(templateDraftError({ name: "Roof", items: [{ name: "Front" }] }), null);

assert.equal(categoryForChecklistItem("Each roof slope before"), "before");
assert.equal(categoryForChecklistItem("Each slope after"), "after");
assert.equal(categoryForChecklistItem("Decking"), "progress");
assert.equal(checklistPhotoLabel({ caption: " Front ", companycamPhotoId: "cc-1" }), "Front · CompanyCam");
assert.equal(checklistPhotoLabel({ caption: "", companycamPhotoId: "" }), "Untitled photo");

const groups = groupJobChecklist(
  [item({ id: "b", templateId: "gutters", sortOrder: 20, name: "Downspout" }), item({ id: "a", templateId: "roof", sortOrder: 10, name: "Front elevation" })],
  [roof, gutters],
);
assert.deepEqual(
  groups.map((group) => [group.label, group.items.map((row) => row.id)]),
  [
    ["Roof replacement", ["a"]],
    ["Gutters", ["b"]],
  ],
);

assert.equal(isMissingChecklistSchema({ code: "PGRST205", message: "Could not find the table photo_checklist_templates" }), true);
assert.equal(isMissingChecklistSchema({ code: "23514", message: "check violation" }), false);
assert.equal(isMissingChecklistSchema(null), false);

console.log("photo-checklist.test.ts ok");
