"use client";

import { useMemo } from "react";
import { toast } from "sonner";
import { InvoiceDocument } from "@/components/invoice-document";
import { InvoicePayPanel } from "@/components/document-pay-panel";
import {
  ShareFrame,
  ShareLoading,
  ShareMissing,
  SharePdfButton,
  type ShareDocumentChrome,
} from "@/components/share-frame";
import { downloadInvoicePdf } from "@/lib/document-pdf";
import { filesForInvoicePdf, invoiceAttachmentSkipMessage } from "@/lib/invoice-pdf-attachments";
import { useCrm } from "@/lib/crm-store";
import { documentProjectManager, letterheadCompanyForRecord } from "@/lib/document-owner";
import { derivedInvoiceStatus } from "@/lib/money";
import { homeownersOnJob } from "@/lib/parties";
import type { InvoiceStatus } from "@/lib/types";
import { parseSharedInvoice, type ShareSender, type SharedInvoicePayload } from "@/lib/share";
import { useRemoteShare } from "@/lib/use-remote-share";

function invoiceChrome(number: string, status: InvoiceStatus): ShareDocumentChrome {
  if (status === "paid") return { kind: "invoice", number, statusLabel: "Paid in full", tone: "done" };
  if (status === "overdue") return { kind: "invoice", number, statusLabel: "Overdue", tone: "alert" };
  if (status === "void") return { kind: "invoice", number, statusLabel: "Void", tone: "alert" };
  return { kind: "invoice", number, statusLabel: "Balance due", tone: "ready" };
}

export function ShareInvoiceClient({
  token,
  initial,
  initialSender,
}: {
  token: string;
  initial: SharedInvoicePayload | null;
  initialSender: ShareSender | null;
}) {
  const crm = useCrm();

  const fromStore = useMemo(
    () => crm.invoices.find((invoice) => invoice.shareToken === token),
    [crm.invoices, token],
  );
  const { remote, remoteState, sender } = useRemoteShare({
    token,
    hasLocal: Boolean(fromStore),
    path: "/api/share/invoice/",
    parse: parseSharedInvoice,
    initial,
    initialSender,
  });

  if (fromStore) {
    const lines = crm.invoiceLines
      .filter((line) => line.invoiceId === fromStore.id)
      .sort((a, b) => a.sortOrder - b.sortOrder);
    const payments = crm.payments.filter((payment) => payment.invoiceId === fromStore.id);
    const status = derivedInvoiceStatus(fromStore, crm.invoiceLines, crm.payments);
    const customer = crm.customerName(fromStore);
    const job = fromStore.jobId ? crm.jobs.find((item) => item.id === fromStore.jobId) : undefined;
    const linkedEstimate = fromStore.estimateId
      ? crm.estimates.find((item) => item.id === fromStore.estimateId)
      : undefined;
    const opportunityId = job?.opportunityId || linkedEstimate?.opportunityId;
    const opportunity = opportunityId
      ? crm.opportunities.find((item) => item.id === opportunityId)
      : undefined;
    const letterhead = letterheadCompanyForRecord({
      company: crm.company,
      job,
      opportunity,
      staff: crm.staff,
      fallbackStaffId: crm.user.staffId,
      inBook: true,
    });
    const projectManager = documentProjectManager({
      job,
      opportunity,
      staff: crm.staff,
      fallbackStaffId: crm.user.staffId,
      companyPhone: letterhead.phone,
    });
    return (
      <ShareFrame
        document={invoiceChrome(fromStore.number, status)}
        actions={
          <SharePdfButton
            disabled={lines.length === 0}
            onClick={() =>
              void downloadInvoicePdf({
                invoice: fromStore,
                lines,
                payments,
                company: letterhead,
                customer,
                homeowners: homeownersOnJob(job, crm.contacts),
                projectManager,
                jobCode: job?.code,
                site: job
                  ? {
                      street: job.street,
                      city: job.city,
                      state: job.state,
                      postalCode: job.postalCode,
                      name: job.name,
                    }
                  : { name: fromStore.name },
                files: filesForInvoicePdf(crm.invoiceFiles, fromStore.id),
              })
                .then((skipped) => {
                  const skipMessage = invoiceAttachmentSkipMessage(skipped);
                  if (skipMessage) toast.message(skipMessage);
                })
                .catch(() => toast.error("Could not build the PDF."))
            }
          />
        }
      >
        <InvoiceDocument
          company={crm.company}
          invoice={fromStore}
          lines={lines}
          payments={payments}
          customer={customer}
          status={status}
          showStatus={false}
        />
        <InvoicePayPanel
          invoice={fromStore}
          lines={lines}
          payments={payments}
          company={crm.company}
          token={token}
        />
      </ShareFrame>
    );
  }

  if (!remote) {
    if (!crm.hydrated || remoteState !== "missing") {
      return <ShareLoading kind="invoice" />;
    }
    return <ShareMissing kind="invoice" sender={sender} />;
  }

  return (
    <ShareFrame
      document={invoiceChrome(remote.invoice.number, remote.invoice.status)}
      actions={
        <SharePdfButton
          disabled={remote.lines.length === 0}
          onClick={() =>
            void downloadInvoicePdf({
              invoice: remote.invoice,
              lines: remote.lines,
              payments: remote.payments,
              company: remote.company,
              customer: remote.customer,
              homeowners: remote.homeowners,
              projectManager: remote.projectManager,
            }).catch(() => toast.error("Could not build the PDF."))
          }
        />
      }
    >
      <InvoiceDocument
        company={remote.company}
        invoice={remote.invoice}
        lines={remote.lines}
        payments={remote.payments}
        customer={remote.customer}
        status={remote.invoice.status}
        showStatus={false}
        projectManager={remote.projectManager}
      />
      <InvoicePayPanel
        invoice={remote.invoice}
        lines={remote.lines}
        payments={remote.payments}
        company={remote.company}
        token={token}
      />
    </ShareFrame>
  );
}
