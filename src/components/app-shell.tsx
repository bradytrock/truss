"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import dynamic from "next/dynamic";
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type FocusEvent as ReactFocusEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import {
  ArrowUpRight,
  Bell,
  BookOpen,
  Briefcase,
  Calendar,
  ChartColumn,
  ChevronRight,
  ClipboardList,
  DollarSign,
  File,
  FileText,
  House,
  ImageIcon,
  Inbox,
  LayoutGrid,
  LogOut,
  Map as MapIcon,
  Menu,
  MessageCircle,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Settings,
  SquareCheck,
  User,
  UserRoundArrowLeft,
  Users,
  type LucideIcon,
} from "lucide-react";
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
  DropdownMenuContent,
  DropdownMenuItem,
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
import { appNavFooterItems, appNavSections, type AppNavIcon } from "@/lib/app-nav";
import { groupLoginAsTargets, readLoginAsRecent, recentLoginAsTargets, rememberLoginAsRecent } from "@/lib/login-as";
import { isInboxPath } from "@/lib/inbox";
import { messageThreads } from "@/lib/job-messages";
import { openedAtFor, threadUnreadCount } from "@/lib/message-threads";
import { allowsNotification } from "@/lib/notification-prefs";
import { useSavedNotificationPrefs } from "@/lib/notification-prefs-client";
import { actionableReturningClientNotices } from "@/lib/returning-client";
import { actionableJobCodeReviews } from "@/lib/job-code";
import { isBusinessDevelopment } from "@/lib/bd";
import { COURSE } from "@/lib/training/engine";
import { SEAT_ROLE_LABELS, type SeatRole } from "@/lib/types";
import { cn } from "@/lib/utils";
import { ProductWordmark } from "@/components/brand";
import { PRODUCT_NAME } from "@/lib/product";
import { CreateMenu } from "@/components/create-menu";
import { NotificationsMenu, useNotificationUnreadCount } from "@/components/notifications-menu";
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

/** Suite apps in the App Launcher only — never duplicate sidebar destinations here. */
function appLauncherItems() {
  return [
    { href: "/", label: "TheRoofingCRM" },
    { href: "/marketing", label: "Marketing Suite" },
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
      "/tasks",
      "/estimates",
      "/invoices",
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
  const sidebar = useSidebarCollapse();
  const sidebarRevealed = !sidebar.collapsed || sidebar.peek;

  if (marketingSuite) {
    return <div className="flex h-dvh min-h-0 w-full flex-1 flex-col overflow-hidden bg-[#f4f3f1]">{children}</div>;
  }

  return (
    <div
      className={cn(
        "app-shell-grid grid w-full flex-1 bg-[#0c0c0e]",
        sidebar.ready && "is-sidebar-ready",
        fillLayout ? "h-dvh max-h-dvh min-h-0 overflow-hidden" : "min-h-dvh",
      )}
      style={{ ["--app-sidebar" as string]: sidebar.collapsed ? SIDEBAR_COLLAPSED : SIDEBAR_EXPANDED }}
    >
      <aside
        className={cn(
          "relative hidden md:block",
          fillLayout ? "h-full min-h-0" : "sticky top-0 h-dvh self-start",
          sidebar.peek && "z-40",
        )}
        onPointerEnter={sidebar.onPointerEnter}
        onMouseEnter={sidebar.onMouseEnter}
        onPointerLeave={sidebar.onPointerLeave}
        onMouseLeave={sidebar.onPointerLeave}
        onFocusCapture={sidebar.onFocusCapture}
        onBlurCapture={sidebar.onBlurCapture}
      >
        <div
          className={cn(
            "absolute inset-y-0 left-0 overflow-hidden border-r border-white/10 bg-[#0c0c0e]",
            sidebar.peek && "shadow-[16px_0_40px_rgba(0,0,0,0.45)]",
            sidebar.ready &&
              "transition-[width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none",
          )}
          style={{ width: sidebarRevealed ? SIDEBAR_EXPANDED : SIDEBAR_COLLAPSED }}
        >
          <SidebarChrome
            apps={launcherApps}
            pathname={pathname}
            company={user.company}
            revealed={sidebarRevealed}
            pinnedOpen={!sidebar.collapsed}
            onToggle={sidebar.toggle}
            onPeekLock={sidebar.setPeekLock}
            showCollapse
          />
        </div>
      </aside>

      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent
          side="left"
          showCloseButton
          className="flex h-full w-64 flex-col gap-0 bg-[#0c0c0e] p-0 text-white sm:max-w-64"
        >
          <SheetHeader className="sr-only">
            <SheetTitle>Navigation</SheetTitle>
          </SheetHeader>
          <SidebarChrome
            apps={launcherApps}
            pathname={pathname}
            company={user.company}
            revealed
            pinnedOpen
            onNavigate={() => setMobileOpen(false)}
            showCollapse={false}
          />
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
            <SearchTrigger hideOnDesktop />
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


const SIDEBAR_EXPANDED = "16rem";
const SIDEBAR_COLLAPSED = "4.125rem";
const SIDEBAR_STORAGE_KEY = "truss.sidebarCollapsed";
const OPEN_SEARCH_EVENT = "truss-open-search";

const NAV_ICONS: Record<AppNavIcon, LucideIcon> = {
  home: House,
  inbox: Inbox,
  tasks: SquareCheck,
  jobs: Briefcase,
  calendar: Calendar,
  map: MapIcon,
  permits: FileText,
  photos: ImageIcon,
  contacts: Users,
  estimates: ClipboardList,
  invoices: File,
  accounting: DollarSign,
  reports: ChartColumn,
  training: BookOpen,
  settings: Settings,
};

export function openAppSearch() {
  window.dispatchEvent(new Event(OPEN_SEARCH_EVENT));
}

function useSidebarCollapse() {
  const [collapsed, setCollapsed] = useState(false);
  const [ready, setReady] = useState(false);
  const [peek, setPeek] = useState(false);
  const collapsedRef = useRef(false);
  const hoveringRef = useRef(false);
  const peekLockRef = useRef(false);
  const suppressPeekRef = useRef(false);
  const openTimer = useRef<number | null>(null);
  const closeTimer = useRef<number | null>(null);

  useLayoutEffect(() => {
    const stored = window.localStorage.getItem(SIDEBAR_STORAGE_KEY) === "1";
    collapsedRef.current = stored;
    setCollapsed(stored);
    const frame = requestAnimationFrame(() => {
      requestAnimationFrame(() => setReady(true));
    });
    return () => cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    return () => {
      if (openTimer.current) window.clearTimeout(openTimer.current);
      if (closeTimer.current) window.clearTimeout(closeTimer.current);
    };
  }, []);

  function clearTimers() {
    if (openTimer.current) window.clearTimeout(openTimer.current);
    if (closeTimer.current) window.clearTimeout(closeTimer.current);
    openTimer.current = null;
    closeTimer.current = null;
  }

  function toggle() {
    const next = !collapsedRef.current;
    collapsedRef.current = next;
    window.localStorage.setItem(SIDEBAR_STORAGE_KEY, next ? "1" : "0");
    if (next) suppressPeekRef.current = true;
    clearTimers();
    setPeek(false);
    setCollapsed(next);
  }

  function setPeekLock(locked: boolean) {
    peekLockRef.current = locked;
    if (!locked && !hoveringRef.current) {
      clearTimers();
      setPeek(false);
    }
  }

  const touchRef = useRef(false);

  function beginPeek() {
    hoveringRef.current = true;
    if (!collapsedRef.current || suppressPeekRef.current || touchRef.current) return;
    if (closeTimer.current) window.clearTimeout(closeTimer.current);
    openTimer.current = window.setTimeout(() => setPeek(true), 70);
  }

  function onPointerEnter(event: ReactPointerEvent<HTMLElement>) {
    if (event.pointerType === "touch") {
      touchRef.current = true;
      return;
    }
    beginPeek();
  }

  function onMouseEnter() {
    beginPeek();
  }

  function onPointerLeave(event: ReactPointerEvent<HTMLElement>) {
    const next = event.relatedTarget;
    if (next instanceof Element && next.closest("[data-slot='popover-content']")) return;
    hoveringRef.current = false;
    suppressPeekRef.current = false;
    if (openTimer.current) window.clearTimeout(openTimer.current);
    if (peekLockRef.current) return;
    closeTimer.current = window.setTimeout(() => setPeek(false), 120);
  }

  function onFocusCapture() {
    if (!collapsedRef.current || suppressPeekRef.current) return;
    clearTimers();
    setPeek(true);
  }

  function onBlurCapture(event: ReactFocusEvent<HTMLElement>) {
    const next = event.relatedTarget;
    if (next instanceof Node && event.currentTarget.contains(next)) return;
    if (!hoveringRef.current && !peekLockRef.current) setPeek(false);
  }

  return {
    collapsed,
    ready,
    peek,
    toggle,
    setPeekLock,
    onPointerEnter,
    onMouseEnter,
    onPointerLeave,
    onFocusCapture,
    onBlurCapture,
  };
}

function SidebarChrome({
  apps,
  pathname,
  company,
  revealed,
  pinnedOpen,
  onToggle,
  onNavigate,
  onPeekLock,
  showCollapse,
}: {
  apps: Array<{ href: string; label: string }>;
  pathname: string;
  company: string;
  revealed: boolean;
  pinnedOpen: boolean;
  onToggle?: () => void;
  onNavigate?: () => void;
  onPeekLock?: (locked: boolean) => void;
  showCollapse: boolean;
}) {
  const expandedChrome = useExpandedChrome(revealed);
  return (
    <div className="flex h-full w-[16rem] shrink-0 flex-col bg-[#0c0c0e] text-white">
      <SidebarBrand
        apps={apps}
        pathname={pathname}
        company={company}
        onPeekLock={onPeekLock}
        onNavigate={onNavigate}
        reserveClose={!showCollapse}
      />
      <div className="px-4 pb-2">
        <button
          type="button"
          onClick={() => {
            onNavigate?.();
            openAppSearch();
          }}
          aria-label="Search"
          aria-keyshortcuts="Meta+K Control+K"
          className={cn(
            "flex h-9 items-center overflow-hidden rounded-lg border border-white/10 bg-white/[0.05] text-[13px] text-white/50 transition-[width,background-color] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-white/[0.08] hover:text-white/80 motion-reduce:transition-none",
            revealed ? "w-full gap-2 pr-2.5 pl-2.5" : "w-9 justify-center",
          )}
        >
          <Search className="size-4 shrink-0" />
          <span className={cn("truncate text-left", revealed ? "min-w-0 flex-1" : "sr-only")}>Search</span>
          <span className={cn("shrink-0 text-[11px] tracking-wide text-white/35", revealed ? "inline" : "hidden")}>
            ⌘K
          </span>
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto">
        <Nav pathname={pathname} revealed={revealed} expandedChrome={expandedChrome} onNavigate={onNavigate} />
      </div>
      <SidebarFooter
        pathname={pathname}
        revealed={revealed}
        pinnedOpen={pinnedOpen}
        onToggle={onToggle}
        onNavigate={onNavigate}
        showCollapse={showCollapse}
        expandedChrome={expandedChrome}
      />
    </div>
  );
}

function useExpandedChrome(revealed: boolean) {
  const [expandedChrome, setExpandedChrome] = useState(revealed);
  const seen = useRef(false);
  useEffect(() => {
    if (revealed) {
      seen.current = true;
      setExpandedChrome(true);
      return;
    }
    if (!seen.current) {
      setExpandedChrome(false);
      return;
    }
    const id = window.setTimeout(() => setExpandedChrome(false), 280);
    return () => window.clearTimeout(id);
  }, [revealed]);
  return expandedChrome;
}

function SidebarBrand({
  apps,
  pathname,
  company,
  onPeekLock,
  onNavigate,
  reserveClose,
}: {
  apps: Array<{ href: string; label: string }>;
  pathname: string;
  company: string;
  onPeekLock?: (locked: boolean) => void;
  onNavigate?: () => void;
  reserveClose?: boolean;
}) {
  return (
    <div className={cn("flex items-center gap-2 px-4 pt-4 pb-3", reserveClose && "pr-12")}>
      <Link
        href="/"
        prefetch
        onClick={onNavigate}
        aria-label={PRODUCT_NAME}
        className="grid size-9 shrink-0 place-items-center rounded-lg bg-[#e11d2e] text-[12px] font-bold tracking-tight text-white"
      >
        TR
      </Link>
      <span className="w-5 shrink-0" aria-hidden />
      <Link href="/" prefetch onClick={onNavigate} className="min-w-0 flex-1 overflow-hidden rounded-md py-0.5">
        <ProductWordmark
          leadClassName="text-white"
          className="block truncate text-[15px] leading-tight font-semibold tracking-tight text-white"
        />
        <span className="mt-0.5 block truncate text-[11px] leading-tight text-white/45">{company}</span>
      </Link>
      <AppLauncher apps={apps} pathname={pathname} onPeekLock={onPeekLock} />
    </div>
  );
}

function AppLauncher({
  apps,
  pathname,
  onPeekLock,
}: {
  apps: Array<{ href: string; label: string }>;
  pathname: string;
  onPeekLock?: (locked: boolean) => void;
}) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        onPeekLock?.(next);
      }}
    >
      <PopoverTrigger
        nativeButton
        aria-label="App launcher"
        className={cn(
          "inline-flex size-8 shrink-0 items-center justify-center rounded-md text-white/70 transition-colors",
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


function SidebarLink({
  href,
  label,
  icon,
  active,
  badge,
  revealed,
  expandedChrome,
  onNavigate,
}: {
  href: string;
  label: string;
  icon: AppNavIcon;
  active: boolean;
  badge?: string;
  revealed: boolean;
  expandedChrome: boolean;
  onNavigate?: () => void;
}) {
  const Icon = NAV_ICONS[icon];
  return (
    <Link
      href={href}
      prefetch
      onClick={onNavigate}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex h-9 items-center rounded-lg text-[13px] tracking-tight transition-colors",
        expandedChrome && active && "bg-[#4a1d24] font-medium text-white",
        expandedChrome && !active && "text-white/75 hover:bg-white/[0.06] hover:text-white",
        !expandedChrome && "text-white/75",
      )}
    >
      <span
        className={cn(
          "relative grid size-9 shrink-0 place-items-center rounded-lg",
          !expandedChrome && active && "bg-[#4a1d24] text-white",
          !expandedChrome && !active && "hover:bg-white/[0.06] hover:text-white",
        )}
      >
        <Icon className="size-[18px]" strokeWidth={1.75} aria-hidden />
        {badge && !expandedChrome ? (
          <span className="absolute top-1.5 right-1.5 size-1.5 rounded-full bg-[#e11d2e]" />
        ) : null}
      </span>
      <span className="w-5 shrink-0" aria-hidden />
      <span
        className={cn(
          "min-w-0 flex-1 truncate pr-1 whitespace-nowrap transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none",
          revealed ? "translate-x-0" : "-translate-x-1",
        )}
      >
        {label}
      </span>
      {badge && expandedChrome ? (
        <span className="mr-2 grid h-5 min-w-5 place-items-center rounded-full bg-[#e11d2e] px-1.5 text-[10px] font-semibold text-white">
          {badge}
        </span>
      ) : null}
    </Link>
  );
}

function SidebarFooter({
  pathname,
  revealed,
  pinnedOpen,
  onToggle,
  onNavigate,
  showCollapse,
  expandedChrome,
}: {
  pathname: string;
  revealed: boolean;
  pinnedOpen: boolean;
  onToggle?: () => void;
  onNavigate?: () => void;
  showCollapse: boolean;
  expandedChrome: boolean;
}) {
  const { effectiveStaff } = useCrm();
  const showTraining = Boolean(effectiveStaff && canViewTraining(effectiveStaff.role));
  const showSettings = Boolean(
    effectiveStaff &&
      (canManageSettings(effectiveStaff.role, effectiveStaff) ||
        canManageAutomations(effectiveStaff.role, effectiveStaff)),
  );
  const items = appNavFooterItems({ showTraining, showSettings }).map((item) =>
    item.href === "/settings" && effectiveStaff && !canManageSettings(effectiveStaff.role, effectiveStaff)
      ? { ...item, href: "/settings/automations" }
      : item,
  );
  const toggleLabel = pinnedOpen ? "Collapse" : "Expand";
  if (items.length === 0 && !showCollapse) return null;

  return (
    <div className="mt-auto border-t border-white/10 px-4 py-2">
      {items.length > 0 ? (
        <div className="flex flex-col gap-0.5 pb-1">
          {items.map((item) => (
            <SidebarLink
              key={item.label}
              href={item.href}
              label={item.label}
              icon={item.icon}
              active={item.icon === "settings" ? pathname.startsWith("/settings") : itemIsActive(pathname, item.href)}
              revealed={revealed}
              expandedChrome={expandedChrome}
              onNavigate={onNavigate}
            />
          ))}
        </div>
      ) : null}
      {showCollapse ? (
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={pinnedOpen}
          aria-label={toggleLabel}
          title={pinnedOpen ? "Collapse sidebar" : "Expand sidebar"}
          className="flex h-9 w-full items-center rounded-lg text-[13px] text-white/70 transition-colors hover:bg-white/[0.06] hover:text-white"
        >
          <span className="grid size-9 shrink-0 place-items-center">
            {pinnedOpen ? (
              <PanelLeftClose className="size-[18px]" strokeWidth={1.75} />
            ) : (
              <PanelLeftOpen className="size-[18px]" strokeWidth={1.75} />
            )}
          </span>
          <span className="w-5 shrink-0" aria-hidden />
          <span
            className={cn(
              "truncate whitespace-nowrap transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none",
              revealed ? "translate-x-0" : "-translate-x-1",
            )}
          >
            {toggleLabel}
          </span>
        </button>
      ) : null}
    </div>
  );
}

function Nav({
  pathname,
  revealed,
  expandedChrome,
  onNavigate,
}: {
  pathname: string;
  revealed: boolean;
  expandedChrome: boolean;
  onNavigate?: () => void;
}) {
  const { effectiveStaff, returningClientLeads, tasks, jobs, book, user } = useCrm();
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
  const sections = appNavSections({
    showEstimates: Boolean(effectiveStaff && canCreateEstimates(effectiveStaff.role)),
    showInvoices: Boolean(effectiveStaff && canViewProjectFinancials(effectiveStaff.role)),
    showAccounting: Boolean(effectiveStaff && canViewAccounting(effectiveStaff.role)),
    showReports: Boolean(effectiveStaff && canViewReports(effectiveStaff.role)),
  });

  return (
    <nav className="flex flex-col gap-0.5 px-4 pb-3">
      {sections.map((section) => (
        <div key={section.id} className="flex flex-col gap-0.5">
          {section.label ? (
            expandedChrome ? (
              <p className="pt-3 pr-2 pb-1 pl-14 text-[10px] font-medium tracking-[0.16em] text-white/35 uppercase">
                {section.label}
              </p>
            ) : (
              <div className="mx-1 my-2 h-px bg-white/10" />
            )
          ) : null}
          {section.items.map((item) => {
            const count = item.href === "/" ? homeBadge : item.href === "/messages" ? inboxUnread : 0;
            return (
              <SidebarLink
                key={item.href}
                href={item.href}
                label={item.label}
                icon={item.icon}
                active={itemIsActive(pathname, item.href)}
                badge={count > 0 ? (count > 99 ? "99+" : String(count)) : undefined}
                revealed={revealed}
                expandedChrome={expandedChrome}
                onNavigate={onNavigate}
              />
            );
          })}
        </div>
      ))}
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

export function SearchTrigger({ hideOnDesktop = false }: { hideOnDesktop?: boolean } = {}) {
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
    function onOpenSearch() {
      setOpen(true);
    }
    window.addEventListener("keydown", onKey);
    window.addEventListener(OPEN_SEARCH_EVENT, onOpenSearch);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener(OPEN_SEARCH_EVENT, onOpenSearch);
    };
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
          hideOnDesktop && !onSettings && "md:hidden",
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

function accountRoleShort(role: SeatRole | undefined) {
  if (role === "company_admin") return "Admin";
  if (!role) return "";
  return SEAT_ROLE_LABELS[role];
}

const accountMenuRow =
  "mx-2 cursor-pointer gap-3 rounded-[10px] py-2.5 pr-3 pl-5 text-sm font-normal text-foreground focus:bg-[#f4f3f1] focus:text-foreground";

const accountMenuFrame =
  "w-[min(22.5rem,calc(100vw-1.5rem))] min-w-[min(22.5rem,calc(100vw-1.5rem))] overflow-hidden rounded-[18px] p-0 shadow-[0_18px_50px_-20px_rgba(20,20,20,0.4)] ring-black/[0.06]";

function AccountMenuBody({
  name,
  initials,
  photoUrl,
  roleLabel,
  companyName,
  showLoginAs,
  actingLabel,
  showExitLoginAs,
  unreadCount,
  showSettings,
  settingsHref,
  onLoginAs,
  onExitLoginAs,
  onSignOut,
}: {
  name: string;
  initials: string;
  photoUrl: string;
  roleLabel: string;
  companyName: string;
  showLoginAs: boolean;
  actingLabel: string;
  showExitLoginAs: boolean;
  unreadCount: number;
  showSettings: boolean;
  settingsHref: string;
  onLoginAs: () => void;
  onExitLoginAs: () => void;
  onSignOut: () => void;
}) {
  const unreadLabel = unreadCount > 9 ? "9+" : String(unreadCount);

  return (
    <>
      <div className="flex items-center gap-3 px-4 pt-4 pb-3">
        <Avatar className="size-11 after:hidden">
          {photoUrl ? <AvatarImage src={photoUrl} alt="" /> : null}
          <AvatarFallback className="bg-[#1a1a1a] text-sm font-semibold text-white">
            {initials}
          </AvatarFallback>
        </Avatar>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[15px] leading-5 font-semibold text-foreground">{name}</p>
          <div className="mt-1 flex min-w-0 items-center gap-2">
            {roleLabel ? (
              <span className="shrink-0 rounded-[5px] bg-[#fdecee] px-1.5 py-0.5 text-[12px] leading-none font-medium text-primary dark:bg-primary/15">
                {roleLabel}
              </span>
            ) : null}
            {companyName ? (
              <span className="truncate text-[13px] text-muted-foreground">{companyName}</span>
            ) : null}
          </div>
        </div>
      </div>

      {showLoginAs || showExitLoginAs ? (
        <div className="px-4 pb-3">
          {showLoginAs ? (
            <DropdownMenuItem
              className="gap-2.5 rounded-[12px] border border-dashed border-[#d4d4d4] bg-transparent px-3 py-2.5 text-sm focus:bg-[#f7f6f5] focus:text-foreground dark:border-neutral-600"
              onClick={onLoginAs}
            >
              <UserRoundArrowLeft className="size-[18px] scale-x-[-1] text-muted-foreground" aria-hidden />
              <span className="font-medium text-foreground">Login as...</span>
              {actingLabel ? (
                <span className="ml-auto max-w-36 truncate text-[13px] text-muted-foreground">
                  {actingLabel}
                </span>
              ) : (
                <span className="ml-auto" />
              )}
              <ChevronRight className="size-4 text-muted-foreground" aria-hidden />
            </DropdownMenuItem>
          ) : null}
          {showExitLoginAs ? (
            <DropdownMenuItem
              className="mt-1 h-8 cursor-pointer justify-center rounded-[10px] text-xs font-medium text-muted-foreground focus:text-foreground"
              onClick={onExitLoginAs}
            >
              Exit login as
            </DropdownMenuItem>
          ) : null}
        </div>
      ) : null}

      <div className="h-px bg-border" />

      <div className="py-2">
        <DropdownMenuItem className={accountMenuRow} nativeButton={false} render={<Link href="/profile" />}>
          <User className="size-[18px] text-muted-foreground" aria-hidden />
          Profile
        </DropdownMenuItem>
        <DropdownMenuItem
          className={cn(accountMenuRow, "focus:[&_[data-notification-count]]:text-primary-foreground")}
          nativeButton={false}
          render={<Link href="/settings/notifications" />}
        >
          <Bell className="size-[18px] text-muted-foreground" aria-hidden />
          Notifications
          {unreadCount > 0 ? (
            <span
              data-notification-count=""
              className="ml-auto inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1 text-[11px] font-semibold text-primary-foreground"
            >
              {unreadLabel}
            </span>
          ) : null}
        </DropdownMenuItem>
        <DropdownMenuItem
          className={cn(
            accountMenuRow,
            "[&_svg:first-child]:text-primary focus:[&_svg:first-child]:text-primary focus:[&_svg:last-child]:text-muted-foreground",
          )}
          nativeButton={false}
          render={<Link href="/settings/cassio" />}
        >
          <MessageCircle className="size-[18px] text-primary" aria-hidden />
          Cassio on iMessage
          <ArrowUpRight className="ml-auto size-4 text-muted-foreground" aria-hidden />
        </DropdownMenuItem>
        {showSettings ? (
          <DropdownMenuItem className={accountMenuRow} nativeButton={false} render={<Link href={settingsHref} />}>
            <Settings className="size-[18px] text-muted-foreground" aria-hidden />
            Settings
          </DropdownMenuItem>
        ) : null}
      </div>

      <div className="h-px bg-border" />

      <DropdownMenuItem
        variant="destructive"
        className="cursor-pointer gap-3 rounded-none py-3.5 pr-4 pl-7 text-sm font-semibold focus:bg-[#fdecee]"
        onClick={onSignOut}
      >
        <LogOut className="size-[18px]" aria-hidden />
        Sign out
      </DropdownMenuItem>
    </>
  );
}

export function UserMenu() {
  const { signOut, user, company, loginAsOptions, viewer, impersonatedStaff, stopLoginAs } = useCrm();
  const [loginAsOpen, setLoginAsOpen] = useState(false);
  const unreadCount = useNotificationUnreadCount();
  const seatPhoto = (impersonatedStaff ?? viewer)?.photoUrl?.trim() ?? "";
  const showLoginAs = loginAsOptions.length > 0;
  const actingLabel = impersonatedStaff
    ? impersonatedStaff.name.trim().split(/\s+/)[0] || impersonatedStaff.name
    : accountRoleShort(viewer?.role ?? user.role);
  const showSettings = Boolean(
    viewer && (canManageSettings(viewer.role, viewer) || canManageAutomations(viewer.role, viewer)),
  );
  const settingsHref =
    viewer && canManageSettings(viewer.role, viewer) ? "/settings" : "/settings/automations";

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
        <DropdownMenuContent align="end" sideOffset={10} className={accountMenuFrame}>
          <AccountMenuBody
            name={viewer?.name ?? user.name}
            initials={viewer?.initials || user.initials}
            photoUrl={viewer?.photoUrl?.trim() ?? ""}
            roleLabel={viewer ? SEAT_ROLE_LABELS[viewer.role] : user.title}
            companyName={(company.name || user.company || "").trim()}
            showLoginAs={showLoginAs}
            actingLabel={actingLabel}
            showExitLoginAs={Boolean(impersonatedStaff)}
            unreadCount={unreadCount}
            showSettings={showSettings}
            settingsHref={settingsHref}
            onLoginAs={() => setLoginAsOpen(true)}
            onExitLoginAs={() => stopLoginAs()}
            onSignOut={() => void signOut()}
          />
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
