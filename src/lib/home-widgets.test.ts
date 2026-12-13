import assert from "node:assert/strict";
import { HOME_WIDGETS, homeWidget, universalHomeLayout } from "./home-widgets.ts";

const ids = (sections: ReturnType<typeof universalHomeLayout>) =>
  sections.flatMap((section) => section.widgets.map((widget) => widget.id));

// Registry is coherent.
{
  assert.equal(HOME_WIDGETS.length, 26);
  for (const widget of HOME_WIDGETS) {
    assert.ok(widget.sizes.includes(widget.defaultSize), `${widget.id} default size is listed`);
    assert.ok(widget.description.length > 0);
  }
}

// Every seat's Home only uses ready widgets at sizes they support, once each.
for (const role of ["company_admin", "project_manager", "business_development", undefined] as const) {
  for (const canViewAccounting of [true, false]) {
    for (const flaggedRecords of [0, 3]) {
      const sections = universalHomeLayout({ role, canViewAccounting, flaggedRecords });
      const placed = ids(sections);
      assert.equal(new Set(placed).size, placed.length, "no widget twice");
      for (const section of sections) {
        assert.ok(section.widgets.length > 0, `${section.id} is not empty`);
        for (const placement of section.widgets) {
          const definition = homeWidget(placement.id);
          assert.ok(definition.ready, `${placement.id} is ready`);
          assert.ok(definition.sizes.includes(placement.size), `${placement.id} supports ${placement.size}`);
        }
      }
    }
  }
}

// Same core for everyone, in reading order.
{
  const sections = universalHomeLayout({ role: "project_manager", canViewAccounting: false, flaggedRecords: 0 });
  assert.deepEqual(
    sections.map((section) => section.id),
    ["today", "month", "week", "pipeline"],
  );
  assert.deepEqual(ids(sections), [
    "needsYou",
    "todayAgenda",
    "monthPacing",
    "proposalsToChase",
    "jobsByStage",
    "thisWeek",
    "pipelineFlow",
    "activity",
  ]);
}

// Back office only shows what the seat can use and what has something in it.
{
  const accounting = ids(universalHomeLayout({ role: "company_admin", canViewAccounting: true, flaggedRecords: 0 }));
  assert.ok(accounting.includes("moneyQueue"));
  assert.ok(!accounting.includes("dataCleanup"), "clean data hides the cleanup widget");

  const flagged = ids(universalHomeLayout({ role: "project_manager", canViewAccounting: false, flaggedRecords: 2 }));
  assert.ok(flagged.includes("dataCleanup"));
  assert.ok(!flagged.includes("moneyQueue"), "money queue needs accounting access");

  const bd = ids(universalHomeLayout({ role: "business_development", canViewAccounting: false, flaggedRecords: 0 }));
  assert.ok(bd.includes("agentRoi"));
  assert.ok(!ids(universalHomeLayout({ role: "project_manager", canViewAccounting: false, flaggedRecords: 0 })).includes("agentRoi"));
}

console.log("home-widgets tests passed");
