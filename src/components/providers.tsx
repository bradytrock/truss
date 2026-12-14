"use client";

import { isPublicAppPath } from "@/lib/auth-paths";
import { CALLING_UI_ENABLED } from "@/lib/calls/feature";
import { isDialerPopupPath } from "@/lib/calls/popup";
import { isLegalPath } from "@/lib/legal";
import { ThemeProvider } from "next-themes";
import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { useSyncExternalStore, type ReactNode } from "react";

const Toaster = dynamic(() => import("@/components/ui/sonner").then((mod) => mod.Toaster));
const ConfirmHost = dynamic(() => import("@/components/ui/confirm-dialog").then((mod) => mod.ConfirmHost));
const TooltipProvider = dynamic(() =>
  import("@/components/ui/tooltip").then((mod) => mod.TooltipProvider),
);
const AppShell = dynamic(() => import("@/components/app-shell").then((mod) => mod.AppShell));
const CrmProvider = dynamic(() => import("@/lib/crm-store").then((mod) => mod.CrmProvider));
const UserbackIdentity = dynamic(() =>
  import("@/components/userback-identity").then((mod) => mod.UserbackIdentity),
);
const SoftphoneBar = dynamic(() => import("@/components/softphone-bar").then((mod) => mod.SoftphoneBar));
const SoftphoneProvider = dynamic(() =>
  import("@/lib/calls/softphone").then((mod) => mod.SoftphoneProvider),
);
const LeadAlertHost = dynamic(() =>
  import("@/components/lead-alerts/lead-alert-host").then((mod) => mod.LeadAlertHost),
);

function subscribeToClient() {
  return () => {};
}

export function Providers({ children }: { children: ReactNode }) {
  const clientReady = useSyncExternalStore(subscribeToClient, () => true, () => false);
  return (
    <ThemeProvider attribute="class" defaultTheme="light" enableSystem={false}>
      <div className="flex min-h-dvh flex-1 flex-col">
        <Shell>{children}</Shell>
        {clientReady ? <Toaster /> : null}
        {clientReady ? <ConfirmHost /> : null}
      </div>
    </ThemeProvider>
  );
}

function Book({ children }: { children: ReactNode }) {
  return (
    <CrmProvider>
      <UserbackIdentity />
      {children}
    </CrmProvider>
  );
}

function Shell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  if (isPublicAppPath(pathname) && !pathname.startsWith("/api/")) {
    const isAuth =
      pathname.startsWith("/login") ||
      pathname.startsWith("/signup") ||
      pathname.startsWith("/welcome") ||
      pathname.startsWith("/auth") ||
      isLegalPath(pathname);
    if (isAuth) return children;
    return <Book>{children}</Book>;
  }

  // Compact dialer popup: softphone only, no app chrome, so the main window stays usable.
  if (isDialerPopupPath(pathname)) {
    if (!CALLING_UI_ENABLED) {
      return <Book>{children}</Book>;
    }
    return (
      <Book>
        <SoftphoneProvider>
          {children}
          <SoftphoneBar />
        </SoftphoneProvider>
      </Book>
    );
  }

  return (
    <Book>
      <TooltipProvider delay={200}>
        {CALLING_UI_ENABLED ? (
          <SoftphoneProvider>
            <AppShell>{children}</AppShell>
            <SoftphoneBar />
          </SoftphoneProvider>
        ) : (
          <AppShell>{children}</AppShell>
        )}
        <LeadAlertHost />
      </TooltipProvider>
    </Book>
  );
}
