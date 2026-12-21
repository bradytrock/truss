"use client";

import Link from "next/link";
import { Suspense } from "react";
import { Button } from "@/components/ui/button";
import { IntegrationSettingsChrome } from "@/components/integration-settings-chrome";
import { EmptyState, ErrorBanner, LoadingScreen } from "@/components/page-chrome";
import { QboPanel } from "@/components/qbo-panel";
import { QbwcPanel } from "@/components/qbwc-panel";
import { useCrm } from "@/lib/crm-store";
import { canManageSettings, canViewAccounting } from "@/lib/visibility";

export default function QuickBooksSettingsPage() {
  const crm = useCrm();
  const viewer = crm.effectiveStaff;

  if (!crm.hydrated) return <LoadingScreen />;

  const canOpen =
    Boolean(viewer && canViewAccounting(viewer.role)) ||
    Boolean(crm.viewer && canManageSettings(crm.viewer.role, crm.viewer));

  if (!canOpen) {
    return (
      <EmptyState
        title="QuickBooks settings are restricted"
        description="Company admin and the Accounting seat set up Desktop Web Connector and QuickBooks Online."
        action={
          <Button nativeButton={false} variant="outline" render={<Link href="/" />}>
            Back to home
          </Button>
        }
      />
    );
  }

  return (
    <div className="space-y-5">
      {crm.hydrateError ? (
        <ErrorBanner message={crm.hydrateError} onRetry={() => void crm.reload()} />
      ) : null}
      <IntegrationSettingsChrome
        title="QuickBooks"
        description="Connect QuickBooks Online over OAuth, or keep posting through the Desktop Web Connector. Approved invoices hang on Customer:Job. Charge-account purchases, receipts, and reimbursements post as vendor bills; credit card charges stay credit card charges."
        actions={
          <Button nativeButton={false} variant="outline" render={<Link href="/accounting" />}>
            Accounting
          </Button>
        }
      >
        <div className="space-y-8">
          <section className="space-y-3">
            <div>
              <h2 className="text-lg font-semibold tracking-tight">QuickBooks Online</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Preferred when Intuit app credentials are on the host. Sync runs from Accounting → Sync without a Windows Web Connector poll.
              </p>
            </div>
            <Suspense fallback={<LoadingScreen />}>
              <QboPanel />
            </Suspense>
          </section>
          <section className="space-y-3 border-t border-[#ebe6df] pt-8">
            <div>
              <h2 className="text-lg font-semibold tracking-tight">QuickBooks Desktop</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Web Connector posts approved invoices onto Customer:Job. Charge-account purchases, receipts, and reimbursements post as a vendor bill on that Customer:Job. Credit card charges stay credit card charges for now.
              </p>
            </div>
            <QbwcPanel />
          </section>
        </div>
      </IntegrationSettingsChrome>
    </div>
  );
}
