import assert from "node:assert/strict";
import {
  HOME_TEMPLATES,
  HOME_WIDGETS,
  activeHomeTemplate,
  addHomeWidget,
  availableHomeWidgets,
  defaultHomeLayout,
  defaultHomeLayoutFor,
  filterHomeLibrary,
  homeLayoutScopesFor,
  homeViewLabel,
  homeWidget,
  loadHomeLayout,
  matchingTemplate,
  moveHomeWidget,
  normalizeHomeLayout,
  removeHomeWidget,
  reorderHomeWidgets,
  resizeHomeWidget,
  saveHomeLayout,
  visibleHomeWidgets,
} from "./home-widgets.ts";

function memoryStore() {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
    removeItem: (key: string) => void map.delete(key),
    keys: () => [...map.keys()],
  };
}

// Registry is coherent.
{
  assert.equal(HOME_WIDGETS.length, 26);
  for (const widget of HOME_WIDGETS) {
    assert.ok(widget.sizes.includes(widget.defaultSize), `${widget.id} default size is listed`);
    assert.ok(widget.description.length > 0);
  }
  for (const template of HOME_TEMPLATES) {
    for (const placement of template.widgets) {
      const definition = homeWidget(placement.id);
      assert.ok(definition.ready, `${template.id} only uses ready widgets (${placement.id})`);
      assert.ok(definition.sizes.includes(placement.size), `${template.id}: ${placement.id} supports ${placement.size}`);
    }
    assert.equal(matchingTemplate(template.widgets), template.widgets.length ? template.id : "blank");
  }
}

// Layout edits.
{
  const base = defaultHomeLayout("production");
  assert.equal(homeViewLabel(base), "Production & Office");
  assert.equal(base.widgets[0]?.id, "thisWeek");

  const added = addHomeWidget(base, "hotSignals");
  assert.equal(added.widgets.at(-1)?.id, "hotSignals");
  assert.equal(added.widgets.at(-1)?.size, "S");
  assert.equal(addHomeWidget(added, "hotSignals"), added, "adding twice is a no-op");
  assert.equal(homeViewLabel(added), "Custom");
  assert.equal(activeHomeTemplate(base.widgets), "production");
  assert.equal(activeHomeTemplate(added.widgets), null, "custom layouts highlight no template");
  assert.equal(activeHomeTemplate([]), "blank");

  const removed = removeHomeWidget(added, "thisWeek");
  assert.ok(!removed.widgets.some((widget) => widget.id === "thisWeek"));

  const resized = resizeHomeWidget(base, "jobsByStage", "M");
  assert.equal(resized.widgets.find((widget) => widget.id === "jobsByStage")?.size, "M");
  assert.equal(resizeHomeWidget(base, "jobsByStage", "L"), base, "unsupported size is ignored");

  const moved = moveHomeWidget(base, "jobsByStage", -1);
  assert.equal(moved.widgets[0]?.id, "jobsByStage");
  assert.equal(moved.widgets[1]?.id, "thisWeek");
  assert.equal(moveHomeWidget(base, "thisWeek", -1), base, "cannot move past the start");

  const reordered = reorderHomeWidgets(base, "pipelineFlow", "thisWeek");
  assert.equal(reordered.widgets[0]?.id, "pipelineFlow");
  assert.equal(reordered.widgets.length, base.widgets.length);
}

// Normalising stored data drops junk and fixes sizes.
{
  const normalized = normalizeHomeLayout({
    widgets: [
      { id: "thisWeek", size: "L" },
      { id: "thisWeek", size: "S" },
      { id: "notAWidget", size: "S" },
      { id: "jobsByStage", size: "L" },
      "garbage",
    ],
  });
  assert.ok(normalized);
  assert.deepEqual(normalized.widgets, [
    { id: "thisWeek", size: "L" },
    { id: "jobsByStage", size: "S" },
  ]);
  assert.equal(normalized.template, "blank");
  assert.equal(normalizeHomeLayout(null), null);
  assert.equal(normalizeHomeLayout({ widgets: "nope" }), null);
}

// Persistence scopes: mine wins, then my role's, then everyone's, then the default.
{
  const store = memoryStore();
  const args = { companyId: "co", staffId: "brady", role: "project_manager" as const, store };
  assert.deepEqual(loadHomeLayout(args), { layout: defaultHomeLayout("command"), scope: null });

  saveHomeLayout({ ...args, scope: "all", layout: defaultHomeLayout("sales") });
  assert.equal(loadHomeLayout(args).scope, "all");
  assert.equal(homeViewLabel(loadHomeLayout(args).layout), "Sales");

  saveHomeLayout({ ...args, scope: "pms", layout: defaultHomeLayout("production") });
  assert.equal(loadHomeLayout(args).scope, "pms");
  assert.equal(loadHomeLayout({ ...args, role: "estimator" }).scope, "all", "role layout only applies to that role");

  saveHomeLayout({ ...args, scope: "me", layout: defaultHomeLayout("blank") });
  assert.equal(loadHomeLayout(args).scope, "me");
  assert.equal(loadHomeLayout(args).layout.widgets.length, 0);
  assert.equal(loadHomeLayout({ ...args, staffId: "sam" }).scope, "pms", "personal layout stays personal");

  assert.deepEqual(homeLayoutScopesFor("company_admin"), ["me", "pms", "all"]);
  assert.deepEqual(homeLayoutScopesFor("project_manager"), ["me"]);
}

// Role gating.
{
  assert.ok(!availableHomeWidgets("project_manager").some((widget) => widget.id === "agentRoi"));
  assert.ok(availableHomeWidgets("business_development").some((widget) => widget.id === "agentRoi"));
  const bd = defaultHomeLayoutFor("business_development");
  assert.equal(bd.widgets.at(-1)?.id, "agentRoi");
  assert.ok(!visibleHomeWidgets(bd, "project_manager").some((widget) => widget.id === "agentRoi"));
  assert.equal(defaultHomeLayoutFor("estimator").template, "command");
}

// Library search and filters.
{
  const all = availableHomeWidgets("company_admin");
  assert.equal(filterHomeLibrary(all, { filter: "money" }).every((widget) => widget.category === "money"), true);
  assert.deepEqual(
    filterHomeLibrary(all, { search: "hail" }).map((widget) => widget.id),
    ["hailMap"],
  );
  assert.ok(filterHomeLibrary(all, { search: "calendar" }).some((widget) => widget.id === "thisWeek"));
  assert.equal(filterHomeLibrary(all, { search: "zzz" }).length, 0);
}

console.log("home-widgets tests passed");
