export type AppNavItem = { href: string; label: string };
export type AppNavSection = { id: "main" | "work" | "money" | "admin"; label?: string; items: AppNavItem[] };

export type AppNavAccess = {
  showEstimates: boolean;
  showInvoices: boolean;
  showAccounting: boolean;
  showReports: boolean;
};

const MAIN: AppNavItem[] = [
  { href: "/", label: "Home" },
  { href: "/messages", label: "Inbox" },
  { href: "/tasks", label: "Tasks" },
];

const WORK: AppNavItem[] = [
  { href: "/jobs", label: "Jobs" },
  { href: "/calendar", label: "Calendar" },
  { href: "/map", label: "Map" },
  { href: "/permits", label: "Permits" },
  { href: "/photos", label: "Photos" },
  { href: "/contacts", label: "Contacts" },
];

/** Left menu. Money and Admin drop out entirely when the seat cannot open any item in them. */
export function appNavSections(access: AppNavAccess): AppNavSection[] {
  const sections: AppNavSection[] = [
    { id: "main", items: MAIN },
    { id: "work", label: "Work", items: WORK },
  ];
  const money: AppNavItem[] = [];
  if (access.showEstimates) money.push({ href: "/estimates", label: "Estimates" });
  if (access.showInvoices) money.push({ href: "/invoices", label: "Invoices" });
  if (money.length > 0) sections.push({ id: "money", label: "Money", items: money });
  const admin: AppNavItem[] = [];
  if (access.showAccounting) admin.push({ href: "/accounting", label: "Accounting" });
  if (access.showReports) admin.push({ href: "/reports", label: "Reports" });
  if (admin.length > 0) sections.push({ id: "admin", label: "Admin", items: admin });
  return sections;
}

/** Pinned under the scroll area. Training, then Settings. */
export function appNavFooterItems(access: { showTraining: boolean; showSettings: boolean }): AppNavItem[] {
  return [
    ...(access.showTraining ? [{ href: "/training", label: "Training" }] : []),
    ...(access.showSettings ? [{ href: "/settings", label: "Settings" }] : []),
  ];
}
