import assert from "node:assert/strict";
import { appNavFooterItems, appNavSections } from "./app-nav.ts";

const full = appNavSections({
  showEstimates: true,
  showInvoices: true,
  showAccounting: true,
  showReports: true,
});

assert.deepEqual(
  full.map((section) => [section.label ?? "", ...section.items.map((item) => item.label)]),
  [
    ["", "Home", "Inbox", "Tasks"],
    ["Work", "Jobs", "Calendar", "Map", "Permits", "Photos", "Contacts"],
    ["Money", "Estimates", "Invoices"],
    ["Admin", "Accounting", "Reports"],
  ],
);

assert.deepEqual(
  full.flatMap((section) => section.items.map((item) => item.href)),
  [
    "/",
    "/messages",
    "/tasks",
    "/jobs",
    "/calendar",
    "/map",
    "/permits",
    "/photos",
    "/contacts",
    "/estimates",
    "/invoices",
    "/accounting",
    "/reports",
  ],
);

const labels = full.flatMap((section) => section.items.map((item) => item.label));
for (const removed of ["Calls", "Schedule", "Commissions", "Insurance", "Liens", "Pay at close"]) {
  assert.equal(labels.includes(removed), false, removed);
}

assert.deepEqual(
  appNavFooterItems({ showTraining: true, showSettings: true }).map((item) => item.label),
  ["Training", "Settings"],
);

const office = appNavSections({
  showEstimates: true,
  showInvoices: true,
  showAccounting: false,
  showReports: true,
});
assert.deepEqual(
  office.map((section) => section.id),
  ["main", "work", "money", "admin"],
);
assert.deepEqual(office.at(-1)?.items.map((item) => item.label), ["Reports"]);

const bd = appNavSections({
  showEstimates: false,
  showInvoices: false,
  showAccounting: false,
  showReports: true,
});
assert.deepEqual(
  bd.map((section) => section.id),
  ["main", "work", "admin"],
);
assert.deepEqual(appNavFooterItems({ showTraining: false, showSettings: false }), []);
