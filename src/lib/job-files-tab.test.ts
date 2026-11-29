import assert from "node:assert/strict";
import {
  fileExtensionLabel,
  fileTypeLabel,
  groupExpensesByVendor,
  matchesSearch,
  qbSummary,
  vendorKey,
} from "./job-files-tab.ts";
import type { Expense } from "./types.ts";

function expense(partial: Partial<Expense> & Pick<Expense, "id" | "vendor" | "amount">): Expense {
  return {
    number: partial.id,
    invoiceNumber: "",
    jobId: "job-1",
    account: "materials",
    incurredAt: "2026-09-01",
    method: "check",
    memo: "",
    receiptUrl: "",
    receiptStoragePath: null,
    qbStatus: "entered",
    extractedByAi: false,
    createdAt: "2026-09-01T00:00:00.000Z",
    createdBy: "Sam",
    ...partial,
  };
}

// File labels
assert.equal(fileExtensionLabel({ name: "TSOW - Jenn Whitby 9.22.26.pdf", mimeType: "application/pdf" }), "PDF");
assert.equal(fileExtensionLabel({ name: "roof", mimeType: "image/jpeg" }), "JPEG");
assert.equal(fileTypeLabel({ name: "TSOW - Jenn Whitby 9.22.26.pdf", mimeType: "application/pdf" }), "Scope of work");
assert.equal(fileTypeLabel({ name: "EagleView SR092826 2026-10-01.pdf", mimeType: "application/pdf" }), "EagleView report");
assert.equal(fileTypeLabel({ name: "IMG_2231.jpg", mimeType: "image/jpeg" }), "Photo");
assert.equal(fileTypeLabel({ name: "notes.txt", mimeType: "text/plain" }), "Document");

// Vendor keys collapse punctuation and corporate suffixes
assert.equal(vendorKey("David's Remodeling LLC"), "davidsremodeling");
assert.equal(vendorKey("Davids Remodeling"), "davidsremodeling");
assert.equal(vendorKey("Front Range Roll-Off"), vendorKey("Front Range Rolloff"));
assert.equal(vendorKey("DF Relo, Inc. DBA Daryl Flood Moving & Storage"), "darylfloodmovingstorage");
assert.notEqual(vendorKey("Gustavo Lopez"), vendorKey("Right Plumbing Solutions"));

// Grouping: biggest group is canonical, lookalikes point at it
const groups = groupExpensesByVendor([
  expense({ id: "e1", vendor: "David's Remodeling LLC", amount: 100, incurredAt: "2026-09-01" }),
  expense({ id: "e2", vendor: "David's Remodeling LLC", amount: 250, incurredAt: "2026-09-05", qbStatus: "not_in_qb" }),
  expense({ id: "e3", vendor: "Davids Remodeling", amount: 40 }),
  expense({ id: "e4", vendor: "Gustavo Lopez", amount: 900 }),
]);
assert.deepEqual(
  groups.map((group) => group.vendor),
  ["David's Remodeling LLC", "Gustavo Lopez", "Davids Remodeling"],
);
assert.equal(groups[0].total, 350);
assert.equal(groups[0].synced, 1);
assert.equal(groups[0].expenses[0].id, "e2", "newest bill first");
assert.equal(groups[0].similarTo, null);
assert.equal(groups[2].similarTo, "David's Remodeling LLC");
assert.equal(groups[1].similarTo, null);

// QuickBooks summary
assert.deepEqual(qbSummary([]).label, "Nothing synced yet");
assert.equal(qbSummary(["entered", "entered"]).label, "All 2 in QuickBooks");
assert.equal(qbSummary(["entered", "entered"]).tone, "done");
assert.equal(qbSummary(["entered", "not_in_qb", "queued"]).label, "1 of 3 in QuickBooks");
assert.equal(qbSummary(["entered", "error"]).tone, "danger");

// Search
assert.equal(matchesSearch("", "anything"), true);
assert.equal(matchesSearch("whit", "TSOW - Jenn Whitby.pdf"), true);
assert.equal(matchesSearch("plumb", "Gustavo Lopez", "Right Plumbing Solutions"), true);
assert.equal(matchesSearch("xyz", "Gustavo Lopez", null), false);

console.log("job-files-tab tests passed");
