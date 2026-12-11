"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import dynamic from "next/dynamic";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { LayoutGrid, Menu, Search } from "lucide-react";
import { toast } from "sonner";
import { useCrm } from "@/lib/crm-store";
import { PermitCloseoutHost } from "@/components/permit-closeout-host";
import { onboardingStep } from "@/lib/invite-onboarding";
import { createClient } from "@/lib/supabase/client";
import { jobRecordHref } from "@/lib/job-record";
import { formatTaskAssignees, taskAssignees } from "@/lib/task-desk";
import { phoneSearchText } from "@/lib/phone";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import {
  DropdownMenu,
  DropdownMenuGroup,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  canViewReports,
  canManageSettings,
  canManageAutomations,
  canViewAccounting,
  canViewInsurance,
  canViewLiens,
  canViewPayAtClose,
  canViewProjectFinancials,
  canViewTraining,
  canCreateEstimates,
} from "@/lib/visibility";
import { groupLoginAsTargets, readLoginAsRecent, recentLoginAsTargets, rememberLoginAsRecent } from "@/lib/login-as";
import { isoDateFromLocalDate, lienAttentionCount } from "@/lib/liens";
import { isInboxPath } from "@/lib/inbox";
import { messageThreads } from "@/lib/job-messages";
import { openedAtFor, threadUnreadCount } from "@/lib/message-threads";
import { openDialerPopup } from "@/lib/calls/popup";
import { useSoftphone } from "@/lib/calls/softphone";
import { allowsNotification } from "@/lib/notification-prefs";
import { useSavedNotificationPrefs } from "@/lib/notification-prefs-client";
import { actionableReturningClientNotices } from "@/lib/returning-client";
import { actionableJobCodeReviews } from "@/lib/job-code";
import { isBusinessDevelopment } from "@/lib/bd";
import { COURSE } from "@/lib/training/engine";
import { SEAT_ROLE_LABELS } from "@/lib/types";
import { cn } from "@/lib/utils";
import { BrandMark, ProductWordmark } from "@/components/brand";
import { CreateMenu } from "@/components/create-menu";
import { NotificationsMenu } from "@/components/notifications-menu";
import { isAutomationBuilderPath, SettingsMobileBar, settingsSectionLabel } from "@/components/settings-nav";

const AssistantPanel = dynamic(
  () => import("@/components/assistant-panel").then((mod) => mod.AssistantPanel),
  { loading: () => <div className="size-8 shrink-0" aria-hidden /> },
);
const CreateOpportunityDialog = dynamic(() =>
  import("@/components/create-records").then((mod) => mod.CreateOpportunityDialog),
);
const CreateClientDialog = dynamic(() =>
  import("@/components/create-records").then((mod) => mod.CreateClientDialog),
);
const CreateEventDialog = dynamic(() =>
  import("@/components/create-ops-dialogs").then((mod) => mod.CreateEventDialog),
);
const CreateTaskDialog = dynamic(() =>
  import("@/components/create-task-dialog").then((mod) => mod.CreateTaskDialog),
);
const LogExpenseDialog = dynamic(() =>
  import("@/components/log-financial-dialogs").then((mod) => mod.LogExpenseDialog),
);
const LogForecastedExpenseDialog = dynamic(() =>
  import("@/components/log-financial-dialogs").then((mod) => mod.LogForecastedExpenseDialog),
);
const LogPaymentDialog = dynamic(() =>
  import("@/components/log-financial-dialogs").then((mod) => mod.LogPaymentDialog),
);
const FirstWelcomeHost = dynamic(() =>
  import("@/components/welcome-screen").then((mod) => mod.FirstWelcomeHost),
);

type NavItem = { href: string; label: string };
type NavSection = { id: string; label?: string; items: NavItem[] };

function navSections(options: { bdOnly: boolean }): NavSection[] {
  if (options.bdOnly) {
    return [
      {
        id: "main",
        items: [
          { href: "/", label: "Home" },
          { href: "/messages", label: "Inbox" },
          { href: "/calls", label: "Calls" },
          { href: "/jobs", label: "Jobs" },
          { href: "/permits", label: "Permits" },
          { href: "/map", label: "Map" },
          { href: "/contacts", label: "Agents & contacts" },
          { href: "/tasks", label: "Tasks" },
          { href: "/photos", label: "Photos" },
        ],
      },
    ];
  }
  return [
    {
      id: "work",
      items: [
        { href: "/", label: "Home" },
        { href: "/messages", label: "Inbox" },
        { href: "/calls", label: "Calls" },
        { href: "/jobs", label: "Jobs" },
        { href: "/permits", label: "Permits" },
        { href: "/map", label: "Map" },
        { href: "/contacts", label: "Contacts" },
        { href: "/calendar", label: "Calendar" },
        { href: "/schedule", label: "Schedule" },
        { href: "/tasks", label: "Tasks" },
      ],
    },
    {
      id: "money",
      label: "Money",
      items: [
        { href: "/estimates", label: "Estimates" },
        { href: "/invoices", label: "Invoices" },
        { href: "/commissions", label: "Commissions" },
        { href: "/insurance", label: "Insurance" },
        { href: "/liens", label: "Liens" },
        { href: "/pay-at-close", label: "Pay at close" },
      ],
    },
    {
      id: "library",
      label: "Library",
      items: [
        { href: "/training", label: "Training" },
        { href: "/photos", label: "Photos" },
      ],
    },
  ];
}

/** Suite apps in the App Launcher only — never duplicate sidebar destinations here. */
function appLauncherItems() {
  return [
    { href: "/", label: "TheRoofingCRM" },
    { href: "/marketing", label: "Marketing Suite" },
  ];
}

function adminNavItems(options: {
  showReports: boolean;
  showAccounting: boolean;
  showSettings: boolean;
}) {
  return [
    ...(options.showAccounting ? [{ href: "/accounting", label: "Accounting" }] : []),
    ...(options.showReports
      ? [{ href: "/reports", label: "Reports" }]
      : []),
    ...(options.showSettings ? [{ href: "/settings", label: "Settings" }] : []),
  ];
}

function itemIsActive(pathname: string, href: string) {
  if (href === "/") return pathname === "/";
  if (href === "/accounting") return pathname === "/accounting" || pathname.startsWith("/accounting/");
  if (href === "/jobs") return pathname.startsWith("/jobs") || pathname.startsWith("/material-orders");
  if (href === "/insurance") return pathname === "/insurance" || pathname.startsWith("/insurance/");
  if (href === "/liens") return pathname === "/liens" || pathname.startsWith("/liens/");
  if (href === "/pay-at-close") return pathname === "/pay-at-close" || pathname.startsWith("/pay-at-close/");
  if (href === "/map") return pathname === "/map" || pathname.startsWith("/map?") || pathname === "/storm" || pathname.startsWith("/storm/");
  if (href === "/messages") return isInboxPath(pathname);
  if (href === "/settings") return pathname.startsWith("/settings");
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { effectiveStaff, user } = useCrm();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [create, setCreate] = useState<
    "opportunity" | "client" | "event" | "expense" | "forecast" | "payment" | "task" | null
  >(null);

  useEffect(() => {
    if (!user.id) return;
    let cancelled = false;
    const supabase = createClient();
    void supabase
      .from("profiles")
      .select("onboarding_step")
      .eq("id", user.id)
      .maybeSingle()
      .then(({ data }) => {
        if (cancelled) return;
        const step = onboardingStep(data?.onboarding_step);
        if (step === "profile" || step === "tools") router.replace("/welcome");
      });
    return () => {
      cancelled = true;
    };
  }, [router, user.id]);

  useEffect(() => {
    const hrefs = [
      "/",
      "/messages",
      "/mail",
      "/jobs",
      "/map",
      "/contacts",
      "/calendar",
      "/schedule",
      "/tasks",
      "/estimates",
      "/invoices",
      "/commissions",
      "/insurance",
      "/liens",
      "/pay-at-close",
      "/training",
      "/photos",
      "/accounting",
      "/reports",
      "/settings",
      "/marketing",
    ];
    for (const href of hrefs) router.prefetch(href);
    const warm = window.setTimeout(() => {
      void import("@/components/create-records");
      void import("@/components/create-ops-dialogs");
      void import("@/components/create-task-dialog");
      void import("@/components/log-financial-dialogs");
      void import("@/components/assistant-panel");
    }, 1200);
    return () => window.clearTimeout(warm);
  }, [router]);

  const launcherApps = appLauncherItems();
  const inboxLayout = isInboxPath(pathname);
  const mapLayout = pathname === "/map" || pathname === "/storm";
  const measureLayout = /^\/jobs\/[^/]+\/measure(?:\/order)?$/.test(pathname);
  // The contact book pages and scrolls its own list, so the page itself must not scroll.
  const contactsLayout = pathname === "/contacts";
  // The jobs board scrolls inside the page so stage headers can stick without
  // a top inset. That inset was landing on the first card in each column.
  const jobsBoardLayout = pathname === "/jobs";
  const fillLayout = inboxLayout || mapLayout || measureLayout || contactsLayout || jobsBoardLayout;
  const marketingSuite = pathname === "/marketing" || pathname.startsWith("/marketing/");

  if (marketingSuite) {
    return <div className="flex h-dvh min-h-0 w-full flex-1 flex-col overflow-hidden bg-[#f4f3f1]">{children}</div>;
  }

  return (
    <div
      className={cn(
        "grid w-full flex-1 bg-sidebar md:grid-cols-[13.5rem_minmax(0,1fr)]",
        fillLayout ? "h-dvh max-h-dvh min-h-0 overflow-hidden" : "min-h-dvh",
      )}
    >
      <aside
        className={cn(
          "hidden flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground md:flex",
          fillLayout ? "h-full min-h-0" : "sticky top-0 h-dvh self-start",
        )}
      >
        <div className="flex items-start gap-1 border-b border-sidebar-border px-3 py-3.5">
          <AppLauncher apps={launcherApps} pathname={pathname} />
          <Link href="/" prefetch className="min-w-0 flex-1 rounded-sm px-1.5 py-0.5 hover:bg-white/6">
            <ProductWordmark className="font-heading block truncate text-[0.95rem] font-medium tracking-tight" />
            <span className="mt-0.5 block truncate text-[10px] text-sidebar-foreground/50">
              {user.company}
            </span>
          </Link>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto py-1">
          <Nav pathname={pathname} />
        </div>
        <div className="mt-auto border-t border-sidebar-border px-3 py-3">
          <SidebarSoftphone />
        </div>
      </aside>

      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent
          side="left"
          className="flex h-full w-72 flex-col bg-sidebar p-0 text-sidebar-foreground sm:max-w-72"
        >
          <SheetHeader className="sr-only">
            <SheetTitle>Navigation</SheetTitle>
          </SheetHeader>
          <div className="flex items-start gap-1 border-b border-sidebar-border px-3 py-4">
            <AppLauncher apps={launcherApps} pathname={pathname} />
            <div className="min-w-0 flex-1 px-1.5">
              <BrandMark
                className="inline-flex items-center gap-2 text-sidebar-foreground"
                markClassName="size-4 text-primary"
              />
              <p className="mt-1.5 truncate text-[11px] text-sidebar-foreground/45">{user.company}</p>
            </div>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto py-1">
            <Nav pathname={pathname} onNavigate={() => setMobileOpen(false)} />
          </div>
          <div className="mt-auto border-t border-sidebar-border px-3 py-3">
            <SidebarSoftphone />
          </div>
        </SheetContent>
      </Sheet>

      <div
        className={cn(
          "flex min-w-0 flex-col bg-background",
          fillLayout ? "h-full min-h-0 overflow-hidden" : "min-h-dvh",
        )}
      >
        <header className={cn("z-30 border-b bg-background", fillLayout ? "shrink-0" : "sticky top-0")}>
          <div className="flex h-14 items-center gap-2 px-3 sm:gap-3 sm:px-5">
            <Button
              variant="ghost"
              size="icon"
              className="md:hidden"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation"
            >
              <Menu />
            </Button>
            <SettingsCrumb />
            <SearchTrigger />
            <div className="ml-auto flex items-center gap-1.5">
              <CompanyAdminPill />
              <NotificationsMenu />
              <AssistantPanel
                className={
                  pathname.startsWith("/settings")
                    ? "bg-neutral-950 text-white hover:bg-neutral-800 hover:text-white"
                    : undefined
                }
              />
              <CreateMenu
                bdOnly={Boolean(effectiveStaff && isBusinessDevelopment(effectiveStaff.role))}
                onCreate={setCreate}
              />
              <UserMenu />
            </div>
          </div>
          <SettingsMobileBar />
        </header>

        <ScopeBanners />
        <PermitCloseoutHost />
        <main
          className={cn(
            "bg-background",
            mapLayout
              ? "flex min-h-0 flex-1 flex-col overflow-hidden p-0"
              : measureLayout
                ? "flex min-h-0 flex-1 flex-col overflow-hidden p-0"
                : inboxLayout
                  ? "flex min-h-0 flex-1 flex-col overflow-hidden"
                  : contactsLayout || jobsBoardLayout
                    ? "flex min-h-0 flex-1 flex-col overflow-hidden p-5 sm:p-7"
                    : cn(
                        "flex-1 p-5 sm:p-7",
                        pathname.startsWith("/settings") &&
                          !isAutomationBuilderPath(pathname) &&
                          "bg-[#f6f5f3] p-0 sm:p-0",
                      ),
          )}
        >
          {children}
        </main>
      </div>

      {create === "opportunity" ? (
        <CreateOpportunityDialog
          open
          onOpenChange={(open) => setCreate(open ? "opportunity" : null)}
        />
      ) : null}
      {create === "client" ? (
        <CreateClientDialog open onOpenChange={(open) => setCreate(open ? "client" : null)} />
      ) : null}
      {create === "event" ? (
        <CreateEventDialog open onOpenChange={(open) => setCreate(open ? "event" : null)} />
      ) : null}
      {create === "task" ? (
        <CreateTaskDialog open onOpenChange={(open) => setCreate(open ? "task" : null)} />
      ) : null}
      {create === "expense" ? (
        <LogExpenseDialog open onOpenChange={(open) => setCreate(open ? "expense" : null)} />
      ) : null}
      {create === "forecast" ? (
        <LogForecastedExpenseDialog
          open
          onOpenChange={(open) => setCreate(open ? "forecast" : null)}
        />
      ) : null}
      {create === "payment" ? (
        <LogPaymentDialog open onOpenChange={(open) => setCreate(open ? "payment" : null)} />
      ) : null}
      <FirstWelcomeHost />
    </div>
  );
}


function AppLauncher({
  apps,
  pathname,
}: {
  apps: Array<{ href: string; label: string }>;
  pathname: string;
}) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        nativeButton
        aria-label="App launcher"
        className={cn(
          "inline-flex size-8 shrink-0 items-center justify-center rounded-md text-sidebar-foreground transition-colors",
          "hover:bg-white/8 hover:text-white outline-none",
        )}
      >
        <LayoutGrid className="size-4" />
      </PopoverTrigger>
      <PopoverContent align="start" sideOffset={6} className="w-64 gap-0 p-2">
        <p className="px-2 py-1 text-[10px] tracking-[0.14em] text-muted-foreground uppercase">
          Apps
        </p>
        <div className="flex flex-col gap-0.5 p-1">
          {apps.map((item) => {
            const active =
              item.href === "/"
                ? !pathname.startsWith("/marketing")
                : itemIsActive(pathname, item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                prefetch
                onClick={() => setOpen(false)}
                className={cn(
                  "rounded-sm px-2.5 py-2 text-sm hover:bg-accent hover:text-accent-foreground",
                  active && "bg-accent font-medium",
                )}
              >
                {item.label}
              </Link>
            );
          })}
        </div>
      </PopoverContent>
    </Popover>
  );
}


function SidebarSoftphone() {
  const phone = useSoftphone();
  if (phone.incoming.length > 0 && !phone.active) {
    const leg = phone.incoming[0];
    return (
      <div className="rounded-xl border border-emerald-400/40 bg-emerald-500/15 p-3">
        <p className="text-[10px] tracking-[0.14em] text-emerald-100/90 uppercase">Incoming</p>
        <p className="mt-1 truncate text-sm text-white">
          {leg.contactName || leg.fromNumber || "Unknown caller"}
        </p>
        <div className="mt-2 flex gap-1.5">
          <button
            type="button"
            className="flex-1 rounded-lg border border-white/15 bg-black/20 py-1.5 text-xs text-white hover:bg-black/30"
            onClick={() => void phone.decline(leg.legId)}
          >
            Decline
          </button>
          <button
            type="button"
            className="flex-1 rounded-lg bg-white py-1.5 text-xs font-medium text-black hover:bg-white/90"
            onClick={() => void phone.answer(leg.legId)}
          >
            Answer
          </button>
        </div>
      </div>
    );
  }
  if (phone.active) {
    return (
      <div className="rounded-xl border border-white/10 bg-black/20 p-3">
        <p className="flex items-center gap-2 text-xs text-white/85">
          <span className="size-1.5 animate-pulse rounded-full bg-emerald-400" />
          On a call
        </p>
        <button
          type="button"
          className="mt-2 w-full rounded-lg border border-white/15 bg-white/5 py-1.5 text-xs text-white hover:bg-white/10"
          onClick={() => {
            if (!openDialerPopup()) toast.error("Allow pop-ups to open the dialer window.");
          }}
        >
          Open dialer
        </button>
      </div>
    );
  }
  if (phone.ready) {
    return (
      <div className="rounded-xl border border-white/10 bg-black/20 p-3">
        <p className="flex items-center gap-2 text-xs text-white/85">
          <span className="size-1.5 rounded-full bg-emerald-400" />
          Softphone ready
        </p>
        <button
          type="button"
          className="mt-2 w-full rounded-lg border border-white/15 bg-white/5 py-1.5 text-xs text-white hover:bg-white/10"
          onClick={() => {
            if (!openDialerPopup()) toast.error("Allow pop-ups to open the dialer window.");
          }}
        >
          Open dialer
        </button>
      </div>
    );
  }
  return <LivePulse tone="dark" />;
}

function LivePulse({ tone = "light" }: { tone?: "light" | "dark" }) {
  const { configured, liveStatus } = useCrm();
  const muted = tone === "dark" ? "text-sidebar-foreground/45" : "text-muted-foreground";
  if (!configured) {
    return <span className={cn("text-[10px] tracking-[0.14em] uppercase", muted)}>Local book</span>;
  }
  const label =
    liveStatus === "live" ? "Live" : liveStatus === "connecting" ? "Connecting" : "Reconnecting";
  return (
    <p
      className={cn("flex items-center gap-2 text-[10px] tracking-[0.14em] uppercase", muted)}
      title="This book updates when someone saves in the field app."
    >
      <span
        className={cn(
          "size-1.5 rounded-full",
          liveStatus === "live" ? "bg-emerald-500" : "bg-current/40",
          liveStatus === "connecting" && "animate-pulse",
        )}
      />
      {label}
    </p>
  );
}

function Nav({ pathname, onNavigate }: { pathname: string; onNavigate?: () => void }) {
  const { effectiveStaff, returningClientLeads, tasks, jobs, jobLiens, book, user } = useCrm();
  const notificationPrefs = useSavedNotificationPrefs(effectiveStaff?.id);
  const inboxUnread = useMemo(() => {
    const messages = Array.isArray(book?.messages) ? book.messages : [];
    const contacts = Array.isArray(book?.contacts) ? book.contacts : [];
    const opportunities = Array.isArray(book?.opportunities) ? book.opportunities : [];
    const opens = Array.isArray(book?.messageThreadOpens) ? book.messageThreadOpens : [];
    try {
      return messageThreads(messages, contacts, jobs, opportunities).reduce((count, thread) => {
        return count + (threadUnreadCount(thread, openedAtFor(opens, user.id, thread.key)) > 0 ? 1 : 0);
      }, 0);
    } catch {
      return 0;
    }
  }, [book, jobs, user.id]);
  const returningCount =
    notificationPrefs && !allowsNotification(notificationPrefs, "returning_client", "in_app")
      ? 0
      : actionableReturningClientNotices(returningClientLeads, effectiveStaff).length;
  const homeBadge = returningCount + actionableJobCodeReviews(tasks, jobs, effectiveStaff).length;
  const lienBadge =
    effectiveStaff && canViewLiens(effectiveStaff.role)
      ? lienAttentionCount(jobLiens ?? [], isoDateFromLocalDate(new Date()))
      : 0;
  const navOptions = {
    showReports: Boolean(effectiveStaff && canViewReports(effectiveStaff.role)),
    showAccounting: Boolean(effectiveStaff && canViewAccounting(effectiveStaff.role)),
    showSettings: Boolean(
      effectiveStaff &&
        (canManageSettings(effectiveStaff.role, effectiveStaff) ||
          canManageAutomations(effectiveStaff.role, effectiveStaff)),
    ),
    bdOnly: Boolean(effectiveStaff && isBusinessDevelopment(effectiveStaff.role)),
  };
  const sections = navSections({ bdOnly: navOptions.bdOnly });
  const adminItems = adminNavItems(navOptions);

  function linkClass(active: boolean) {
    return cn(
      "flex items-center rounded-md px-2.5 py-1.5 text-[13px] tracking-tight transition-colors",
      active
        ? "bg-white/8 font-medium text-white"
        : "text-sidebar-foreground/58 hover:bg-white/4 hover:text-white",
    );
  }

  return (
    <nav className="flex flex-col gap-3 px-2 py-2">
      {sections.map((section) => (
        <div key={section.id} className="flex flex-col gap-0.5">
          {section.label ? (
            <p className="px-2.5 pb-1 text-[10px] tracking-[0.14em] text-sidebar-foreground/40 uppercase">
              {section.label}
            </p>
          ) : null}
          {section.items.map((item) => {
            const active = itemIsActive(pathname, item.href);
            if (item.href === "/calls") {
              return (
                <button
                  key={item.href}
                  type="button"
                  className={cn(linkClass(false), "w-full text-left")}
                  onClick={() => {
                    onNavigate?.();
                    openDialerPopup();
                  }}
                >
                  {item.label}
                </button>
              );
            }
            return (
              <Link
                key={item.href}
                href={item.href}
                prefetch
                onClick={onNavigate}
                className={linkClass(active)}
              >
                {item.label}
                {item.href === "/" && homeBadge > 0 ? (
                  <span className="ml-auto min-w-4 rounded-full bg-primary px-1.5 text-center text-[10px] font-medium text-primary-foreground">
                    {homeBadge}
                  </span>
                ) : null}
                {item.href === "/messages" && inboxUnread > 0 ? (
                  <span className="ml-auto min-w-4 rounded-full bg-primary px-1.5 text-center text-[10px] font-medium text-primary-foreground">
                    {inboxUnread > 99 ? "99+" : inboxUnread}
                  </span>
                ) : null}
                {item.href === "/liens" && lienBadge > 0 ? (
                  <span className="ml-auto min-w-4 rounded-full bg-primary px-1.5 text-center text-[10px] font-medium text-primary-foreground">
                    {lienBadge > 99 ? "99+" : lienBadge}
                  </span>
                ) : null}
              </Link>
            );
          })}
        </div>
      ))}
      {adminItems.length > 0 ? (
        <div className="flex flex-col gap-0.5 border-t border-sidebar-border pt-3">
          <p className="px-2.5 pb-1 text-[10px] tracking-[0.14em] text-sidebar-foreground/40 uppercase">
            Admin
          </p>
          {adminItems.map((item) => {
            const active = itemIsActive(pathname, item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                prefetch
                onClick={onNavigate}
                className={linkClass(active)}
              >
                {item.label}
              </Link>
            );
          })}
        </div>
      ) : null}
    </nav>
  );
}

function SettingsCrumb() {
  const pathname = usePathname();
  const label = settingsSectionLabel(pathname);
  if (!label || isAutomationBuilderPath(pathname)) return null;
  return (
    <p className="hidden shrink-0 items-center gap-1.5 text-sm sm:flex">
      <Link href="/settings" className="text-muted-foreground hover:text-foreground">
        Settings
      </Link>
      <span className="text-muted-foreground/70">/</span>
      <span className="font-medium text-foreground">{label}</span>
    </p>
  );
}

function CompanyAdminPill() {
  const pathname = usePathname();
  const { viewer, impersonatedStaff } = useCrm();
  if (!pathname.startsWith("/settings") || isAutomationBuilderPath(pathname)) return null;
  if (!viewer || !canManageSettings(viewer.role, viewer)) return null;
  const label = impersonatedStaff ? `Viewing as ${impersonatedStaff.name}` : "Company admin view";
  return (
    <span className="hidden rounded-full border border-[#e4e0db] bg-white px-3 py-1 text-xs text-muted-foreground lg:inline">
      {label}
    </span>
  );
}

export function SearchTrigger() {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const onSettings = pathname.startsWith("/settings") && !isAutomationBuilderPath(pathname);
  const router = useRouter();
  const { opportunities, jobs, contacts, estimates, invoices, materialOrders, materialOrderTemplates, viewer, effectiveStaff, tasks, jobInsurance, jobLiens, jobPayAtClose } = useCrm();
  const seatRole = effectiveStaff?.role ?? viewer?.role;
  const showFinancials = canViewProjectFinancials(seatRole);
  const showInsurance = canViewInsurance(seatRole);
  const showLiens = canViewLiens(seatRole);
  const showPayAtClose = canViewPayAtClose(seatRole);
  const showEstimates = canCreateEstimates(seatRole);
  const showTraining = canViewTraining(seatRole);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen((current) => !current);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <>
      <Button
        variant="ghost"
        size={onSettings ? "sm" : "icon"}
        className={cn(
          "text-muted-foreground hover:text-foreground",
          onSettings &&
            "h-9 min-w-0 flex-1 justify-start gap-2 rounded-full border border-[#e6e1db] bg-[#f6f5f3] px-3 font-normal hover:bg-[#f3f1ee] sm:max-w-md",
        )}
        onClick={() => setOpen(true)}
        aria-label="Search"
        title="Search (⌘K)"
      >
        <Search className="size-4" />
        {onSettings ? (
          <>
            <span className="truncate text-sm">Search jobs, contacts, people</span>
            <span className="ml-auto hidden rounded-md border bg-white px-1.5 py-0.5 text-[10px] text-muted-foreground sm:inline">
              ⌘K
            </span>
          </>
        ) : null}
      </Button>
      {open ? (
      <CommandDialog
        open={open}
        onOpenChange={setOpen}
        title="Search TheRoofingCRM"
        description="Jump to a pursuit, job, or contact"
        className="sm:max-w-lg"
      >
        <Command>
          <CommandInput placeholder="Search by project, owner, city, or phone..." />
          <CommandList>
            <CommandEmpty>No matching records.</CommandEmpty>
            <CommandGroup heading="Pursuits">
              {opportunities.map((opportunity) => (
                <CommandItem
                  key={opportunity.id}
                  value={`${opportunity.code} ${opportunity.name} ${opportunity.location}`}
                  onSelect={() => {
                    setOpen(false);
                    router.push(`/opportunities/${opportunity.id}`);
                  }}
                >
                  <span className="min-w-0 truncate">{opportunity.name}</span>
                  {opportunity.code ? (
                    <span className="ml-auto font-mono text-[10px] text-muted-foreground">
                      {opportunity.code}
                    </span>
                  ) : null}
                </CommandItem>
              ))}
            </CommandGroup>
            <CommandGroup heading="Jobs">
              {jobs.map((job) => {
                const homeowner = contacts.find((contact) => contact.id === job.primaryContactId);
                return (
                <CommandItem
                  key={job.id}
                  value={`${job.code} ${job.name} ${job.location} ${homeowner?.name ?? ""} ${phoneSearchText(homeowner?.phone)}`}
                  onSelect={() => {
                    setOpen(false);
                    router.push(`/jobs?job=${job.id}`);
                  }}
                >
                  <span className="min-w-0 truncate">{job.name}</span>
                  {job.code ? (
                    <span className="ml-auto font-mono text-[10px] text-muted-foreground">{job.code}</span>
                  ) : null}
                </CommandItem>
                );
              })}
            </CommandGroup>
            <CommandGroup heading="Tasks">
              <CommandItem
                value="tasks todo desk reminders deadline assign"
                onSelect={() => {
                  setOpen(false);
                  router.push("/tasks");
                }}
              >
                Task desk
              </CommandItem>
              {tasks
                .filter((task) => !task.completed)
                .slice(0, 12)
                .map((task) => (
                  <CommandItem
                    key={task.id}
                    value={`${task.title} ${taskAssignees(task).join(" ")} task`}
                    onSelect={() => {
                      setOpen(false);
                      router.push("/tasks");
                    }}
                  >
                    <span className="min-w-0 truncate">{task.title}</span>
                    {taskAssignees(task).length ? (
                      <span className="ml-auto max-w-[45%] truncate text-[10px] text-muted-foreground">
                        {formatTaskAssignees(task)}
                      </span>
                    ) : null}
                  </CommandItem>
                ))}
            </CommandGroup>
            <CommandGroup heading="Inbox">
              <CommandItem
                value="inbox messages texts sms photon homeowner"
                onSelect={() => {
                  setOpen(false);
                  router.push("/messages");
                }}
              >
                Texts with homeowners
              </CommandItem>
              <CommandItem
                value="inbox mail gmail email job"
                onSelect={() => {
                  setOpen(false);
                  router.push("/mail");
                }}
              >
                Mail tagged to jobs
              </CommandItem>
              <CommandItem
                value="calls dialer phone softphone livekit popup"
                onSelect={() => {
                  setOpen(false);
                  openDialerPopup();
                }}
              >
                Open dialer
              </CommandItem>
            </CommandGroup>
            <CommandGroup heading="Photos">
              <CommandItem
                value="photos company feed field"
                onSelect={() => {
                  setOpen(false);
                  router.push("/photos");
                }}
              >
                All company photos
              </CommandItem>
            </CommandGroup>
            <CommandGroup heading="Contacts">
              {contacts.map((contact) => (
                <CommandItem
                  key={contact.id}
                  value={`${contact.name} ${contact.title} ${contact.email} ${phoneSearchText(contact.phone)}`}
                  onSelect={() => {
                    setOpen(false);
                    router.push(`/contacts?contact=${contact.id}`);
                  }}
                >
                  {contact.name}
                </CommandItem>
              ))}
            </CommandGroup>
            {showInsurance ? (
            <CommandGroup heading="Insurance">
              <CommandItem
                value="insurance claims supplements checks carrier"
                onSelect={() => {
                  setOpen(false);
                  router.push("/insurance");
                }}
              >
                Insurance desk
              </CommandItem>
              {(jobInsurance ?? []).map((claim) => {
                const job = jobs.find((item) => item.id === claim.jobId);
                return (
                  <CommandItem
                    key={claim.id}
                    value={`${claim.carrier} ${claim.claimNumber} ${claim.policyNumber} ${claim.adjusterName} ${claim.adjusterEmail} ${phoneSearchText(claim.adjusterPhone)} ${job?.name ?? ""} ${job?.code ?? ""} supplement`}
                    onSelect={() => {
                      setOpen(false);
                      router.push(jobRecordHref(claim.jobId, { tab: "insurance" }));
                    }}
                  >
                    <span className="min-w-0 truncate">
                      {claim.carrier || "Claim"}
                      {claim.claimNumber ? ` · ${claim.claimNumber}` : ""}
                    </span>
                    <span className="ml-auto truncate text-[10px] text-muted-foreground">{job?.name}</span>
                  </CommandItem>
                );
              })}
            </CommandGroup>
            ) : null}
            {showLiens ? (
            <CommandGroup heading="Liens">
              <CommandItem
                value="liens lien tracker mechanic materialman waiver deadline"
                onSelect={() => {
                  setOpen(false);
                  router.push("/liens");
                }}
              >
                Lien tracker
              </CommandItem>
              {(jobLiens ?? []).map((record) => {
                const job = jobs.find((item) => item.id === record.jobId);
                return (
                  <CommandItem
                    key={record.id}
                    value={`${record.ownerName} ${record.propertyAddress} ${record.state} ${job?.name ?? ""} ${job?.code ?? ""} lien waiver`}
                    onSelect={() => {
                      setOpen(false);
                      router.push(jobRecordHref(record.jobId, { tab: "liens" }));
                    }}
                  >
                    <span className="min-w-0 truncate">
                      {job?.name ?? "Lien file"}
                      {record.ownerName ? ` · ${record.ownerName}` : ""}
                    </span>
                    <span className="ml-auto truncate text-[10px] text-muted-foreground">{job?.code}</span>
                  </CommandItem>
                );
              })}
            </CommandGroup>
            ) : null}
            {showPayAtClose ? (
            <CommandGroup heading="Pay at close">
              <CommandItem
                value="pay at close desk equity risk closing title escrow"
                onSelect={() => {
                  setOpen(false);
                  router.push("/pay-at-close");
                }}
              >
                Pay at close desk
              </CommandItem>
              {(jobPayAtClose ?? []).map((record) => {
                const job = jobs.find((item) => item.id === record.jobId);
                return (
                  <CommandItem
                    key={record.id}
                    value={`${record.titleCompany} ${record.escrowOfficer} ${record.escrowFileNumber} ${record.listingAgent} ${record.signerNames} ${job?.name ?? ""} ${job?.code ?? ""} pay at close`}
                    onSelect={() => {
                      setOpen(false);
                      router.push(jobRecordHref(record.jobId, { tab: "pay-at-close" }));
                    }}
                  >
                    <span className="min-w-0 truncate">
                      {job?.name ?? "Pay at close"}
                      {record.titleCompany ? ` · ${record.titleCompany}` : ""}
                    </span>
                    <span className="ml-auto truncate text-[10px] text-muted-foreground">{job?.code}</span>
                  </CommandItem>
                );
              })}
            </CommandGroup>
            ) : null}
            {showEstimates ? (
            <CommandGroup heading="Estimates">
              {viewer && canManageSettings(viewer.role, viewer) ? (
                <CommandItem
                  value="price book catalog labor material settings"
                  onSelect={() => {
                    setOpen(false);
                    router.push("/settings/price-book");
                  }}
                >
                  Price book
                </CommandItem>
              ) : null}
              <CommandItem
                value="estimate templates company"
                onSelect={() => {
                  setOpen(false);
                  router.push("/estimates/templates");
                }}
              >
                Company templates
              </CommandItem>
              {estimates.map((estimate) => (
                <CommandItem
                  key={estimate.id}
                  value={`${estimate.number} ${estimate.name}`}
                  onSelect={() => {
                    setOpen(false);
                    router.push(`/estimates/${estimate.id}`);
                  }}
                >
                  {estimate.number} · {estimate.name}
                </CommandItem>
              ))}
            </CommandGroup>
            ) : null}
            {showFinancials ? (
            <CommandGroup heading="Invoices">
              {invoices.map((invoice) => (
                <CommandItem
                  key={invoice.id}
                  value={`${invoice.number} ${invoice.name}`}
                  onSelect={() => {
                    setOpen(false);
                    router.push(`/invoices/${invoice.id}`);
                  }}
                >
                  {invoice.number} · {invoice.name}
                </CommandItem>
              ))}
            </CommandGroup>
            ) : null}
            <CommandGroup heading="Material orders">
              <CommandItem
                value="material order templates company hail roof"
                onSelect={() => {
                  setOpen(false);
                  router.push("/material-orders/templates");
                }}
              >
                Material order templates
              </CommandItem>
              {(materialOrders ?? []).map((order) => (
                <CommandItem
                  key={order.id}
                  value={`${order.number} ${order.vendor} material order`}
                  onSelect={() => {
                    setOpen(false);
                    router.push(`/material-orders/${order.id}`);
                  }}
                >
                  {order.number}
                  {order.vendor.trim() ? ` · ${order.vendor}` : ""}
                </CommandItem>
              ))}
              {(materialOrderTemplates ?? []).map((template) => (
                <CommandItem
                  key={template.id}
                  value={`${template.name} ${template.vendor} material order template`}
                  onSelect={() => {
                    setOpen(false);
                    router.push(`/material-orders/templates/${template.id}`);
                  }}
                >
                  {template.name}
                </CommandItem>
              ))}
            </CommandGroup>
            {showTraining ? (
            <CommandGroup heading="Training">
              {COURSE.chapters.map((chapter) => (
                <CommandItem
                  key={chapter.id}
                  value={`${chapter.title} ${chapter.tagline} training ${chapter.id}`}
                  onSelect={() => {
                    setOpen(false);
                    router.push(`/training/${chapter.id}`);
                  }}
                >
                  {chapter.title}
                </CommandItem>
              ))}
            </CommandGroup>
            ) : null}
          </CommandList>
        </Command>
      </CommandDialog>
      ) : null}
    </>
  );
}

function ScopeBanners() {
  const { impersonatedStaff, stopLoginAs, scopeLabel, viewer } = useCrm();
  if (!viewer) return null;
  return (
    <div className="shrink-0 space-y-0">
      {impersonatedStaff ? (
        <div className="flex flex-col gap-2 border-b border-primary/20 bg-primary/8 px-4 py-2 text-sm sm:flex-row sm:items-center sm:justify-between">
          <p>
            Logged in as <span className="font-medium">{impersonatedStaff.name}</span>
            <span className="text-muted-foreground"> · {SEAT_ROLE_LABELS[impersonatedStaff.role]}</span>
            . You are viewing their jobs and contact book.
          </p>
          <Button size="sm" variant="outline" onClick={stopLoginAs}>
            Exit Login As
          </Button>
        </div>
      ) : (
        <p className="border-b px-4 py-1.5 text-[11px] text-muted-foreground">{scopeLabel}</p>
      )}
    </div>
  );
}

function LoginAsDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { loginAs, loginAsOptions, teams, viewer } = useCrm();
  const [recentIds, setRecentIds] = useState<string[]>([]);

  useEffect(() => {
    if (!open || !viewer) return;
    setRecentIds(readLoginAsRecent(viewer.id));
  }, [open, viewer]);

  const recent = useMemo(
    () => recentLoginAsTargets(loginAsOptions, recentIds),
    [loginAsOptions, recentIds],
  );
  const groups = useMemo(
    () => groupLoginAsTargets(loginAsOptions, teams ?? []),
    [loginAsOptions, teams],
  );

  function pick(staffId: string) {
    if (viewer) rememberLoginAsRecent(viewer.id, staffId);
    loginAs(staffId);
    onOpenChange(false);
  }

  return (
    <CommandDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Login As"
      description="Search a seat and view their jobs and contact book"
      className="sm:max-w-md"
    >
      <Command>
        <CommandInput placeholder="Search by name, role, or team…" />
        <CommandList>
          <CommandEmpty>No matching seats.</CommandEmpty>
          {recent.length > 0 ? (
            <CommandGroup heading="Recent">
              {recent.map((member) => (
                <CommandItem
                  key={`recent-${member.id}`}
                  value={`recent ${member.name} ${member.title} ${SEAT_ROLE_LABELS[member.role]}`}
                  onSelect={() => pick(member.id)}
                >
                  <span className="min-w-0 truncate">{member.name}</span>
                  <span className="ml-auto text-xs text-muted-foreground">
                    {SEAT_ROLE_LABELS[member.role]}
                  </span>
                </CommandItem>
              ))}
            </CommandGroup>
          ) : null}
          {groups.map(([heading, members]) => (
            <CommandGroup key={heading} heading={heading}>
              {members.map((member) => (
                <CommandItem
                  key={member.id}
                  value={`${member.name} ${member.title} ${SEAT_ROLE_LABELS[member.role]} ${heading}`}
                  onSelect={() => pick(member.id)}
                >
                  <span className="min-w-0 truncate">{member.name}</span>
                  <span className="ml-auto text-xs text-muted-foreground">
                    {SEAT_ROLE_LABELS[member.role]}
                  </span>
                </CommandItem>
              ))}
            </CommandGroup>
          ))}
        </CommandList>
      </Command>
    </CommandDialog>
  );
}

export function UserMenu() {
  const router = useRouter();
  const { signOut, user, loginAsOptions, viewer, impersonatedStaff, stopLoginAs } = useCrm();
  const [loginAsOpen, setLoginAsOpen] = useState(false);
  const seatPhoto = (impersonatedStaff ?? viewer)?.photoUrl?.trim() ?? "";

  return (
    <>
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            size="icon"
            className="rounded-full"
            aria-label="Account"
          />
        }
      >
        <Avatar size="sm">
          {seatPhoto ? <AvatarImage src={seatPhoto} alt="" /> : null}
          <AvatarFallback className="bg-sidebar text-sidebar-foreground">
            {user.initials}
          </AvatarFallback>
        </Avatar>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-56">
        <DropdownMenuGroup>
          <DropdownMenuLabel>
            <div className="flex flex-col">
              <span className="text-sm text-foreground">{viewer?.name ?? user.name}</span>
              <span className="text-xs font-normal">
                {viewer ? SEAT_ROLE_LABELS[viewer.role] : user.title}
              </span>
            </div>
          </DropdownMenuLabel>
        </DropdownMenuGroup>
        {loginAsOptions.length > 0 || impersonatedStaff ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              {loginAsOptions.length > 0 ? (
                <DropdownMenuItem onClick={() => setLoginAsOpen(true)}>Login As…</DropdownMenuItem>
              ) : null}
              {impersonatedStaff ? (
                <DropdownMenuItem onClick={() => stopLoginAs()}>Exit Login As</DropdownMenuItem>
              ) : null}
            </DropdownMenuGroup>
          </>
        ) : null}
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => router.push("/profile")}>Profile</DropdownMenuItem>
        <DropdownMenuItem onClick={() => router.push("/settings/notifications")}>Notifications</DropdownMenuItem>
        <DropdownMenuItem onClick={() => router.push("/settings/cassio")}>Cassio on iMessage</DropdownMenuItem>
        {viewer &&
        (canManageSettings(viewer.role, viewer) || canManageAutomations(viewer.role, viewer)) ? (
          <DropdownMenuItem
            onClick={() =>
              router.push(
                canManageSettings(viewer.role, viewer) ? "/settings" : "/settings/automations",
              )
            }
          >
            Settings
          </DropdownMenuItem>
        ) : null}
        <DropdownMenuItem onClick={() => void signOut()}>Sign out</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
    {loginAsOpen ? <LoginAsDialog open onOpenChange={setLoginAsOpen} /> : null}
    </>
  );
}

export function RecordProperty({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="grid gap-1 border-b py-3 last:border-b-0">
      <p className="text-[11px] tracking-wide text-muted-foreground uppercase">{label}</p>
      <div className="text-sm">{children}</div>
    </div>
  );
}
