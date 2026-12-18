import assert from "node:assert/strict";
import { jobNewMenuGroups } from "./job-new-menu.ts";

const flags = {
  showEstimate: true,
  showChangeOrder: true,
  showInvoice: true,
  showPayAtClose: true,
  showMaterialOrder: true,
  showExpense: true,
  showPermit: true,
  showCloseout: true,
};

const groups = jobNewMenuGroups(flags);
assert.deepEqual(
  groups.map((group) => group.label),
  ["Sales & billing", "Materials", "Schedule", "Log on this job", "Permits & closeout"],
);

const event = groups.find((group) => group.id === "schedule")?.items[0];
assert.deepEqual(event, {
  id: "event",
  title: "Event",
  detail: "Install, repair, or inspection on your calendar and this job",
  shortcut: "S",
});

const shortcuts = groups.flatMap((group) => group.items.map((item) => item.shortcut).filter(Boolean));
assert.equal(shortcuts.filter((shortcut) => shortcut === "S").length, 1);
assert.ok(shortcuts.includes("E"));

const hidden = jobNewMenuGroups({ ...flags, showEvent: false, showMaterialOrder: false, showPermit: false, showCloseout: false });
assert.equal(
  hidden.some((group) => group.items.some((item) => item.id === "event")),
  false,
);
assert.deepEqual(
  hidden.map((group) => group.id),
  ["sales", "log"],
);

console.log("job-new-menu.test.ts ok");
