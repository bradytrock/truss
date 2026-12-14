export type AppNavIcon =
  | "home"
  | "inbox"
  | "tasks"
  | "jobs"
  | "calendar"
  | "map"
  | "permits"
  | "photos"
  | "contacts"
  | "estimates"
  | "invoices"
  | "accounting"
  | "reports"
  | "training"
  | "settings";

export type AppNavItem = { href: string; label: string; icon: AppNavIcon };
export type AppNavSection = { id: "main" | "work" | "money" | "admin"; label?: string; items: AppNavItem[] };

export type AppNavAccess = {
  showEstimates: boolean;
  showInvoices: boolean;
  showAccounting: boolean;
  showReports: boolean;
};

const MAIN: AppNavItem[] = [
  { href: "/", label: "Home", icon: "home" },
  { href: "/messages", label: "Inbox", icon: "inbox" },
  { href: "/tasks", label: "Tasks", icon: "tasks" },
];

const WORK: AppNavItem[] = [
  { href: "/jobs", label: "Jobs", icon: "jobs" },
  { href: "/calendar", label: "Calendar", icon: "calendar" },
  { href: "/map", label: "Map", icon: "map" },
  { href: "/permits", label: "Permits", icon: "permits" },
  { href: "/photos", label: "Photos", icon: "photos" },
  { href: "/contacts", label: "Contacts", icon: "contacts" },
];

/** Left menu. Money and Admin drop out entirely when the seat cannot open any item in them. */
export function appNavSections(access: AppNavAccess): AppNavSection[] {
  const sections: AppNavSection[] = [
    { id: "main", items: MAIN },
    { id: "work", label: "Work", items: WORK },
  ];
  const money: AppNavItem[] = [];
  if (access.showEstimates) money.push({ href: "/estimates", label: "Estimates", icon: "estimates" });
  if (access.showInvoices) money.push({ href: "/invoices", label: "Invoices", icon: "invoices" });
  if (money.length > 0) sections.push({ id: "money", label: "Money", items: money });
  const admin: AppNavItem[] = [];
  if (access.showAccounting) admin.push({ href: "/accounting", label: "Accounting", icon: "accounting" });
  if (access.showReports) admin.push({ href: "/reports", label: "Reports", icon: "reports" });
  if (admin.length > 0) sections.push({ id: "admin", label: "Admin", items: admin });
  return sections;
}

/** Pinned under the scroll area. Training, then Settings. */
export function appNavFooterItems(access: { showTraining: boolean; showSettings: boolean }): AppNavItem[] {
  return [
    ...(access.showTraining ? [{ href: "/training", label: "Training", icon: "training" as const }] : []),
    ...(access.showSettings ? [{ href: "/settings", label: "Settings", icon: "settings" as const }] : []),
  ];
}
