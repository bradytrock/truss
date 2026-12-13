import type { SeatRole } from "@/lib/types";

/**
 * The Home dashboard is a fixed grid of widgets, the same for every seat (see
 * universalHomeLayout). Each widget has an id, a category, the sizes it can
 * take, and whether it already has data behind it.
 */

export const HOME_WIDGET_CATEGORIES = ["schedule", "sales", "production", "money", "team"] as const;
export type HomeWidgetCategory = (typeof HOME_WIDGET_CATEGORIES)[number];

/** One-letter glyph shown on placeholder cards. */
export const HOME_WIDGET_CATEGORY_GLYPH: Record<HomeWidgetCategory, string> = {
  schedule: "S",
  sales: "$",
  production: "P",
  money: "M",
  team: "T",
};

export const HOME_WIDGET_SIZES = ["S", "M", "L"] as const;
export type HomeWidgetSize = (typeof HOME_WIDGET_SIZES)[number];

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
    ready: true,
  },
  inspectionsDue: {
    label: "Inspections due",
    category: "schedule",
    description: "Initial, re-inspect and final inspections still to book",
    sizes: ["S", "M"],
    defaultSize: "S",
    source: "Jobs",
    ready: true,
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

export type HomeWidgetPlacement = {
  id: HomeWidgetId;
  size: HomeWidgetSize;
};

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

export type HomeSection = {
  id: "today" | "month" | "week" | "pipeline" | "office";
  title: string;
  widgets: HomeWidgetPlacement[];
};

/**
 * The one Home everyone gets. The order reads top to bottom as the day goes:
 * what needs you and what's on the calendar, how the month is tracking, the
 * week ahead, the pipeline, then back-office queues. Nothing is rearranged per
 * person; a widget is only left out when the seat can't use it or it is empty.
 */
export function universalHomeLayout(input: {
  role: SeatRole | undefined;
  /** Accounting seats see the money queue. */
  canViewAccounting: boolean;
  /** Records the data-cleanup check flagged. Zero hides the widget. */
  flaggedRecords: number;
}): HomeSection[] {
  const pipeline: HomeWidgetPlacement[] = [
    { id: "pipelineFlow", size: "M" },
    { id: "activity", size: "M" },
  ];
  if (input.role === "business_development") pipeline.push({ id: "agentRoi", size: "L" });

  const office: HomeWidgetPlacement[] = [];
  if (input.canViewAccounting) office.push({ id: "moneyQueue", size: "M" });
  if (input.flaggedRecords > 0) office.push({ id: "dataCleanup", size: "M" });

  const sections: HomeSection[] = [
    {
      id: "today",
      title: "Today",
      widgets: [
        { id: "needsYou", size: "M" },
        { id: "todayAgenda", size: "M" },
      ],
    },
    {
      id: "month",
      title: "This month",
      widgets: [
        { id: "monthPacing", size: "S" },
        { id: "proposalsToChase", size: "S" },
        { id: "jobsByStage", size: "S" },
      ],
    },
    { id: "week", title: "This week", widgets: [{ id: "thisWeek", size: "L" }] },
    { id: "pipeline", title: "Pipeline & activity", widgets: pipeline },
    { id: "office", title: "Back office", widgets: office },
  ];
  return sections.filter((section) => section.widgets.length > 0);
}
