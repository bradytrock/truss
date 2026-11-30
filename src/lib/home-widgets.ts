import type { SeatRole } from "@/lib/types";

/**
 * The Home dashboard is a grid of widgets. Each widget has a fixed id, a
 * category, the sizes it can take, and whether it already has data behind it.
 * Layouts are a list of placements (widget + size) that the person can
 * rearrange, resize, add to, or remove from. Templates are starter layouts.
 */

export const HOME_WIDGET_CATEGORIES = ["schedule", "sales", "production", "money", "team"] as const;
export type HomeWidgetCategory = (typeof HOME_WIDGET_CATEGORIES)[number];

export const HOME_WIDGET_CATEGORY_LABELS: Record<HomeWidgetCategory, string> = {
  schedule: "Schedule",
  sales: "Sales",
  production: "Production",
  money: "Money",
  team: "Team & data",
};

/** One-letter glyph shown on edit cards and in the library. */
export const HOME_WIDGET_CATEGORY_GLYPH: Record<HomeWidgetCategory, string> = {
  schedule: "S",
  sales: "$",
  production: "P",
  money: "M",
  team: "T",
};

export const HOME_WIDGET_SIZES = ["S", "M", "L"] as const;
export type HomeWidgetSize = (typeof HOME_WIDGET_SIZES)[number];

/** Columns on the 12-column grid. */
export const HOME_WIDGET_SIZE_COLUMNS: Record<HomeWidgetSize, 4 | 6 | 12> = {
  S: 4,
  M: 6,
  L: 12,
};

export const HOME_WIDGET_IDS = [
  "thisWeek",
  "todayAgenda",
  "unscheduled",
  "crewSchedule",
  "inspectionsDue",
  "needsYou",
  "monthPacing",
  "proposalsToChase",
  "hotSignals",
  "pipelineFlow",
  "openLeads",
  "leadSources",
  "agentRoi",
  "jobsByStage",
  "dataCleanup",
  "materialOrders",
  "hailMap",
  "supplements",
  "punchList",
  "moneyQueue",
  "payments",
  "invoicesOut",
  "commissions",
  "activity",
  "cassioBrief",
  "teamLeaderboard",
] as const;

export type HomeWidgetId = (typeof HOME_WIDGET_IDS)[number];

export type HomeWidgetDefinition = {
  id: HomeWidgetId;
  label: string;
  category: HomeWidgetCategory;
  description: string;
  sizes: HomeWidgetSize[];
  defaultSize: HomeWidgetSize;
  /** Where the numbers come from, shown in the library. */
  source: string;
  /** Ready widgets have live data. The rest render a placeholder until they are built. */
  ready: boolean;
  /** When set, only these roles see the widget in the library. */
  roles?: SeatRole[];
};

const DEF: Record<HomeWidgetId, Omit<HomeWidgetDefinition, "id">> = {
  thisWeek: {
    label: "This week",
    category: "schedule",
    description: "7-day calendar of builds, inspections, deliveries and adjuster meetings, with crew filter",
    sizes: ["S", "M", "L"],
    defaultSize: "L",
    source: "Calendar + jobs",
    ready: true,
  },
  todayAgenda: {
    label: "Today agenda",
    category: "schedule",
    description: "Today's appointments in time order with call and directions buttons",
    sizes: ["S", "M"],
    defaultSize: "S",
    source: "Calendar",
    ready: true,
  },
  unscheduled: {
    label: "Unscheduled jobs",
    category: "schedule",
    description: "Jobs ready for a build date, with one-tap scheduling",
    sizes: ["S", "M"],
    defaultSize: "S",
    source: "Jobs",
    ready: true,
  },
  crewSchedule: {
    label: "Crew schedule",
    category: "schedule",
    description: "Each crew's jobs for the week, with gaps highlighted",
    sizes: ["M", "L"],
    defaultSize: "L",
    source: "Crews + calendar",
    ready: false,
  },
  inspectionsDue: {
    label: "Inspections due",
    category: "schedule",
    description: "Initial, re-inspect and final inspections still to book",
    sizes: ["S", "M"],
    defaultSize: "S",
    source: "Jobs",
    ready: false,
  },
  needsYou: {
    label: "Needs you today",
    category: "sales",
    description: "Callbacks, overdue tasks, reviews and approvals — most urgent first",
    sizes: ["M", "L"],
    defaultSize: "M",
    source: "Tasks + proposals + accounting",
    ready: true,
  },
  monthPacing: {
    label: "Month pacing",
    category: "sales",
    description: "Signed vs unsigned against the monthly goal",
    sizes: ["S", "M", "L"],
    defaultSize: "S",
    source: "Contracts",
    ready: true,
  },
  proposalsToChase: {
    label: "Proposals to chase",
    category: "sales",
    description: "Unsigned proposals ranked by engagement, with one-tap nudge",
    sizes: ["S", "M", "L"],
    defaultSize: "M",
    source: "Proposals",
    ready: true,
  },
  hotSignals: {
    label: "Hot signals",
    category: "sales",
    description: "Homeowners opening proposals right now, with call and text",
    sizes: ["S", "M"],
    defaultSize: "S",
    source: "Proposal views",
    ready: true,
  },
  pipelineFlow: {
    label: "Pipeline value",
    category: "sales",
    description: "Dollar value at every stage of the jobs board",
    sizes: ["S", "M", "L"],
    defaultSize: "S",
    source: "Jobs board",
    ready: true,
  },
  openLeads: {
    label: "Open leads",
    category: "sales",
    description: "Lead count, estimated value and where they came from",
    sizes: ["S", "M"],
    defaultSize: "S",
    source: "Leads",
    ready: true,
  },
  leadSources: {
    label: "Lead sources",
    category: "sales",
    description: "Closed-won dollars by source this month",
    sizes: ["S", "M"],
    defaultSize: "S",
    source: "Leads + contracts",
    ready: false,
  },
  agentRoi: {
    label: "Agent ROI",
    category: "sales",
    description: "Referral partners ranked by the work they sent",
    sizes: ["L"],
    defaultSize: "L",
    source: "Partners",
    ready: true,
    roles: ["business_development"],
  },
  jobsByStage: {
    label: "Jobs by stage",
    category: "production",
    description: "Precon, in progress and punch list counts with drill-in",
    sizes: ["S", "M"],
    defaultSize: "S",
    source: "Jobs",
    ready: true,
  },
  dataCleanup: {
    label: "Data cleanup",
    category: "production",
    description: "Jobs with mismatched customers, missing values or addresses",
    sizes: ["M", "L"],
    defaultSize: "L",
    source: "Jobs",
    ready: true,
  },
  materialOrders: {
    label: "Material orders",
    category: "production",
    description: "Orders placed, delivered and still to confirm",
    sizes: ["S", "M"],
    defaultSize: "S",
    source: "Material orders",
    ready: false,
  },
  hailMap: {
    label: "Hail map",
    category: "production",
    description: "Recent storm cells over your jobs and open leads",
    sizes: ["M", "L"],
    defaultSize: "M",
    source: "Storm feed",
    ready: false,
  },
  supplements: {
    label: "Supplements",
    category: "production",
    description: "Insurance supplements waiting on the adjuster",
    sizes: ["S", "M"],
    defaultSize: "S",
    source: "Insurance",
    ready: false,
  },
  punchList: {
    label: "Punch list",
    category: "production",
    description: "Open punch items by job, oldest first",
    sizes: ["S", "M"],
    defaultSize: "S",
    source: "Jobs",
    ready: false,
  },
  moneyQueue: {
    label: "Money queue",
    category: "money",
    description: "Invoices, expenses and payments waiting on approval, plus items sent back",
    sizes: ["S", "M"],
    defaultSize: "S",
    source: "Accounting",
    ready: true,
  },
  payments: {
    label: "Payments",
    category: "money",
    description: "Money collected this week and deposits still pending",
    sizes: ["S", "M"],
    defaultSize: "S",
    source: "Payments",
    ready: false,
  },
  invoicesOut: {
    label: "Invoices outstanding",
    category: "money",
    description: "Sent invoices by age, with overdue first",
    sizes: ["S", "M"],
    defaultSize: "S",
    source: "Invoices",
    ready: false,
  },
  commissions: {
    label: "Commissions",
    category: "money",
    description: "Closeouts ready to release and what each person is owed",
    sizes: ["S", "M"],
    defaultSize: "S",
    source: "Commissions",
    ready: false,
  },
  activity: {
    label: "Activity feed",
    category: "team",
    description: "Live calls, texts, proposals and expenses",
    sizes: ["S", "M"],
    defaultSize: "S",
    source: "Everything",
    ready: true,
  },
  cassioBrief: {
    label: "Cassio brief",
    category: "team",
    description: "Two-sentence summary of what changed and what to do next",
    sizes: ["M", "L"],
    defaultSize: "M",
    source: "Cassio",
    ready: true,
  },
  teamLeaderboard: {
    label: "Team leaderboard",
    category: "team",
    description: "Signed dollars by person against each goal",
    sizes: ["M", "L"],
    defaultSize: "M",
    source: "Contracts",
    ready: false,
  },
};

export const HOME_WIDGETS: HomeWidgetDefinition[] = HOME_WIDGET_IDS.map((id) => ({ id, ...DEF[id] }));

const BY_ID = new Map(HOME_WIDGETS.map((widget) => [widget.id, widget]));

export function homeWidget(id: HomeWidgetId) {
  return BY_ID.get(id) as HomeWidgetDefinition;
}

export function isHomeWidgetId(value: unknown): value is HomeWidgetId {
  return typeof value === "string" && BY_ID.has(value as HomeWidgetId);
}

export function isHomeWidgetSize(value: unknown): value is HomeWidgetSize {
  return typeof value === "string" && (HOME_WIDGET_SIZES as readonly string[]).includes(value);
}

export type HomeWidgetPlacement = {
  id: HomeWidgetId;
  size: HomeWidgetSize;
};

export const HOME_TEMPLATE_IDS = ["command", "sales", "production", "blank"] as const;
export type HomeTemplateId = (typeof HOME_TEMPLATE_IDS)[number];

export type HomeTemplate = {
  id: HomeTemplateId;
  /** Short name on the template chips: "A · Command Center". */
  label: string;
  /** Name on the View button and under the greeting: "Command Center view". */
  viewLabel: string;
  description: string;
  widgets: HomeWidgetPlacement[];
};

export const HOME_TEMPLATES: HomeTemplate[] = [
  {
    id: "command",
    label: "A · Command Center",
    viewLabel: "Command Center",
    description: "Your list, today's calendar, the month, the board and the feed.",
    widgets: [
      { id: "needsYou", size: "M" },
      { id: "todayAgenda", size: "M" },
      { id: "monthPacing", size: "S" },
      { id: "proposalsToChase", size: "S" },
      { id: "jobsByStage", size: "S" },
      { id: "pipelineFlow", size: "L" },
      { id: "dataCleanup", size: "M" },
      { id: "activity", size: "M" },
    ],
  },
  {
    id: "sales",
    label: "B · Sales",
    viewLabel: "Sales",
    description: "Signed vs goal, proposals to chase, hot signals and the pipeline.",
    widgets: [
      { id: "monthPacing", size: "M" },
      { id: "hotSignals", size: "S" },
      { id: "openLeads", size: "S" },
      { id: "proposalsToChase", size: "L" },
      { id: "needsYou", size: "M" },
      { id: "pipelineFlow", size: "S" },
      { id: "activity", size: "S" },
    ],
  },
  {
    id: "production",
    label: "C · Production",
    viewLabel: "Production & Office",
    description: "The week ahead, jobs by stage, the money queue and data cleanup.",
    widgets: [
      { id: "thisWeek", size: "L" },
      { id: "jobsByStage", size: "S" },
      { id: "moneyQueue", size: "S" },
      { id: "unscheduled", size: "S" },
      { id: "dataCleanup", size: "L" },
      { id: "activity", size: "S" },
      { id: "pipelineFlow", size: "S" },
    ],
  },
  {
    id: "blank",
    label: "Blank",
    viewLabel: "Custom",
    description: "Start empty and add only what you want.",
    widgets: [],
  },
];

export function homeTemplate(id: HomeTemplateId) {
  return HOME_TEMPLATES.find((template) => template.id === id) ?? HOME_TEMPLATES[0];
}

export type HomeLayout = {
  /** Template the layout started from. "blank" once it has been customised past recognition. */
  template: HomeTemplateId;
  widgets: HomeWidgetPlacement[];
};

export function defaultHomeLayout(template: HomeTemplateId = "command"): HomeLayout {
  return { template, widgets: homeTemplate(template).widgets.map((widget) => ({ ...widget })) };
}

/** Template whose widget list matches exactly, or "blank" for a custom layout. */
export function matchingTemplate(widgets: HomeWidgetPlacement[]): HomeTemplateId {
  for (const template of HOME_TEMPLATES) {
    if (template.id === "blank") continue;
    if (sameWidgets(template.widgets, widgets)) return template.id;
  }
  return "blank";
}

/** Template to highlight in the UI: null for a custom layout, "blank" only when empty. */
export function activeHomeTemplate(widgets: HomeWidgetPlacement[]): HomeTemplateId | null {
  const matched = matchingTemplate(widgets);
  if (matched === "blank" && widgets.length > 0) return null;
  return matched;
}

export function sameWidgets(left: HomeWidgetPlacement[], right: HomeWidgetPlacement[]) {
  if (left.length !== right.length) return false;
  return left.every((item, index) => item.id === right[index]?.id && item.size === right[index]?.size);
}

export function homeViewLabel(layout: HomeLayout) {
  const matched = matchingTemplate(layout.widgets);
  if (matched !== "blank") return homeTemplate(matched).viewLabel;
  if (layout.widgets.length === 0) return "Blank";
  return "Custom";
}

/** Drop unknown ids, duplicates and sizes the widget does not support. */
export function normalizeHomeLayout(raw: unknown): HomeLayout | null {
  if (!raw || typeof raw !== "object") return null;
  const record = raw as { template?: unknown; widgets?: unknown };
  if (!Array.isArray(record.widgets)) return null;
  const seen = new Set<HomeWidgetId>();
  const widgets: HomeWidgetPlacement[] = [];
  for (const item of record.widgets) {
    if (!item || typeof item !== "object") continue;
    const id = (item as { id?: unknown }).id;
    if (!isHomeWidgetId(id) || seen.has(id)) continue;
    const definition = homeWidget(id);
    const size = (item as { size?: unknown }).size;
    seen.add(id);
    widgets.push({ id, size: isHomeWidgetSize(size) && definition.sizes.includes(size) ? size : definition.defaultSize });
  }
  const template =
    typeof record.template === "string" && (HOME_TEMPLATE_IDS as readonly string[]).includes(record.template)
      ? (record.template as HomeTemplateId)
      : matchingTemplate(widgets);
  return { template, widgets };
}

export function addHomeWidget(layout: HomeLayout, id: HomeWidgetId, size?: HomeWidgetSize): HomeLayout {
  if (layout.widgets.some((widget) => widget.id === id)) return layout;
  const definition = homeWidget(id);
  const chosen = size && definition.sizes.includes(size) ? size : definition.defaultSize;
  return { ...layout, widgets: [...layout.widgets, { id, size: chosen }] };
}

export function removeHomeWidget(layout: HomeLayout, id: HomeWidgetId): HomeLayout {
  return { ...layout, widgets: layout.widgets.filter((widget) => widget.id !== id) };
}

export function resizeHomeWidget(layout: HomeLayout, id: HomeWidgetId, size: HomeWidgetSize): HomeLayout {
  if (!homeWidget(id).sizes.includes(size)) return layout;
  return { ...layout, widgets: layout.widgets.map((widget) => (widget.id === id ? { ...widget, size } : widget)) };
}

export function moveHomeWidget(layout: HomeLayout, id: HomeWidgetId, delta: number): HomeLayout {
  const from = layout.widgets.findIndex((widget) => widget.id === id);
  if (from < 0) return layout;
  const to = Math.max(0, Math.min(layout.widgets.length - 1, from + delta));
  if (to === from) return layout;
  const next = layout.widgets.slice();
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return { ...layout, widgets: next };
}

export function reorderHomeWidgets(layout: HomeLayout, activeId: string, overId: string): HomeLayout {
  const from = layout.widgets.findIndex((widget) => widget.id === activeId);
  const to = layout.widgets.findIndex((widget) => widget.id === overId);
  if (from < 0 || to < 0 || from === to) return layout;
  const next = layout.widgets.slice();
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return { ...layout, widgets: next };
}

export function applyHomeTemplate(template: HomeTemplateId): HomeLayout {
  return defaultHomeLayout(template);
}

/** Widgets this seat may put on Home. */
export function availableHomeWidgets(role: SeatRole | undefined) {
  return HOME_WIDGETS.filter((widget) => !widget.roles || (role ? widget.roles.includes(role) : false));
}

/** Keep only widgets this seat may see. */
export function visibleHomeWidgets(layout: HomeLayout, role: SeatRole | undefined): HomeWidgetPlacement[] {
  const allowed = new Set(availableHomeWidgets(role).map((widget) => widget.id));
  return layout.widgets.filter((widget) => allowed.has(widget.id));
}

export type HomeLibraryFilter = "all" | HomeWidgetCategory;

export function filterHomeLibrary(
  widgets: HomeWidgetDefinition[],
  query: { filter?: HomeLibraryFilter; search?: string } = {},
) {
  const filter = query.filter ?? "all";
  const needle = (query.search ?? "").trim().toLowerCase();
  return widgets.filter((widget) => {
    if (filter !== "all" && widget.category !== filter) return false;
    if (!needle) return true;
    const haystack = `${widget.label} ${widget.description} ${widget.source} ${HOME_WIDGET_CATEGORY_LABELS[widget.category]}`.toLowerCase();
    return haystack.includes(needle);
  });
}

export function homeWidgetSizeClass(size: HomeWidgetSize) {
  switch (size) {
    case "S":
      return "md:col-span-1 lg:col-span-4";
    case "M":
      return "md:col-span-1 lg:col-span-6";
    default:
      return "md:col-span-2 lg:col-span-12";
  }
}

/**
 * Who a saved layout applies to. "me" wins over "pms" (every project manager)
 * which wins over "all" (everyone in the company).
 */
export const HOME_LAYOUT_SCOPES = ["me", "pms", "all"] as const;
export type HomeLayoutScope = (typeof HOME_LAYOUT_SCOPES)[number];

export const HOME_LAYOUT_SCOPE_LABELS: Record<HomeLayoutScope, string> = {
  me: "Just me",
  pms: "All Project Managers",
  all: "Everyone",
};

export function homeLayoutStorageKey(companyId: string, scope: HomeLayoutScope, staffId: string) {
  const company = companyId || "local";
  if (scope === "me") return `truss.home.v3:${company}:me:${staffId || "anon"}`;
  return `truss.home.v3:${company}:${scope}`;
}

type Storage = { getItem(key: string): string | null; setItem(key: string, value: string): void; removeItem(key: string): void };

function storage(): Storage | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function readHomeLayout(store: Storage | null, key: string): HomeLayout | null {
  if (!store) return null;
  try {
    const raw = store.getItem(key);
    if (!raw) return null;
    return normalizeHomeLayout(JSON.parse(raw));
  } catch {
    return null;
  }
}

/** Load the layout that applies to this seat: their own, then their role's, then the company's. */
export function loadHomeLayout(input: {
  companyId: string;
  staffId: string;
  role: SeatRole | undefined;
  store?: Storage | null;
}): { layout: HomeLayout; scope: HomeLayoutScope | null } {
  const store = input.store === undefined ? storage() : input.store;
  const own = readHomeLayout(store, homeLayoutStorageKey(input.companyId, "me", input.staffId));
  if (own) return { layout: own, scope: "me" };
  if (input.role === "project_manager") {
    const pms = readHomeLayout(store, homeLayoutStorageKey(input.companyId, "pms", input.staffId));
    if (pms) return { layout: pms, scope: "pms" };
  }
  const all = readHomeLayout(store, homeLayoutStorageKey(input.companyId, "all", input.staffId));
  if (all) return { layout: all, scope: "all" };
  return { layout: defaultHomeLayoutFor(input.role), scope: null };
}

/** Starter layout for a seat that has never customised Home. */
export function defaultHomeLayoutFor(role: SeatRole | undefined): HomeLayout {
  if (role === "business_development") {
    return addHomeWidget(defaultHomeLayout("sales"), "agentRoi");
  }
  return defaultHomeLayout("command");
}

export function saveHomeLayout(input: {
  companyId: string;
  staffId: string;
  scope: HomeLayoutScope;
  layout: HomeLayout;
  store?: Storage | null;
}) {
  const store = input.store === undefined ? storage() : input.store;
  if (!store) return;
  store.setItem(homeLayoutStorageKey(input.companyId, input.scope, input.staffId), JSON.stringify(input.layout));
}

export function clearHomeLayout(input: { companyId: string; staffId: string; scope: HomeLayoutScope; store?: Storage | null }) {
  const store = input.store === undefined ? storage() : input.store;
  if (!store) return;
  store.removeItem(homeLayoutStorageKey(input.companyId, input.scope, input.staffId));
}

/** Company admins can publish a layout to a role or to everyone. */
export function homeLayoutScopesFor(role: SeatRole | undefined): HomeLayoutScope[] {
  if (role === "company_admin") return ["me", "pms", "all"];
  return ["me"];
}
