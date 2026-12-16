"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { ChooseContractDialog } from "@/components/choose-contract-dialog";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import { Download } from "lucide-react";
import { InvoiceTextPayStatus, TextToPayDialog } from "@/components/text-to-pay-dialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { BackToJobButton } from "@/components/back-to-job";
import { RecordPaymentDialog } from "@/components/create-ops-dialogs";
import { CommitInput, CommitTextarea } from "@/components/estimate-writer";
import { InvoiceLinesEditor } from "@/components/invoice-lines-editor";
import { RecordProperty } from "@/components/app-shell";
import { InvoiceDocument } from "@/components/invoice-document";
import { InvoiceFilesPanel } from "@/components/invoice-files";
import { InvoicePayPanel } from "@/components/document-pay-panel";
import { EmptyState, LoadingScreen } from "@/components/page-chrome";
import { ShareLinkDialog } from "@/components/share-link-dialog";
import { canAddSecondHomeowner, relatedContactIdsWithHomeowner, secondHomeownerDraft, shareContactsForInvoice } from "@/lib/parties";
import { InvoiceStatusBadge } from "@/components/status-badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { invoiceEditLock } from "@/lib/invoice-lines";
import { PaperArchiveButton, PaperArchivedBanner } from "@/components/paper-archive-button";
import { downloadInvoicePdf } from "@/lib/document-pdf";
import { filesForInvoicePdf, invoiceAttachmentSkipMessage } from "@/lib/invoice-pdf-attachments";
import { useCrm } from "@/lib/crm-store";
import {
  invoiceContractForDocument,
  invoiceContractTypesFromCompany,
} from "@/lib/contract-types";
import { DEFAULT_INVOICE_TERMS, invoiceFollowsCompanyTerms } from "@/lib/document-terms";
import { documentProjectManager, letterheadCompanyForRecord, shareEmailOwnerFromBook } from "@/lib/document-owner";
import { cardHeaderLogo } from "@/lib/card";
import { formatJobSite } from "@/lib/leads";
import { homeownersOnJob } from "@/lib/parties";
import { formatCurrencyFull, formatDate, formatMoney } from "@/lib/format";
import { jobPaperHref, jobRecordHref } from "@/lib/job-record";
import { canViewProjectFinancials } from "@/lib/visibility";
import { shareUrl } from "@/lib/share";
import type { Invoice } from "@/lib/types";
import {
  derivedInvoiceStatus,
  invoiceBalance,
  invoiceTotal,
  paidOnInvoice,
} from "@/lib/money";
import {
  textToPayAudience,
  textToPayCollectibleFromBooks,
  textToPayGuard,
} from "@/lib/text-to-pay";

export default function InvoiceDetailPage() {
  const { id } = useParams<{ id: string }>();
  const crm = useCrm();
  const invoice = crm.getInvoice(id);
  const [payOpen, setPayOpen] = useState(false);
  const [textPayOpen, setTextPayOpen] = useState(false);
  const [textPayRefresh, setTextPayRefresh] = useState(0);
  const [shareOpen, setShareOpen] = useState(false);
  const [chooseContractOpen, setChooseContractOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [tab, setTab] = useState("write");
  const [pdfBusy, setPdfBusy] = useState(false);

  if (!crm.hydrated) return <LoadingScreen />;
  if (!canViewProjectFinancials(crm.effectiveStaff?.role)) {
    const jobId = invoice?.jobId;
    return (
      <EmptyState
        title="Invoices stay with the office"
        description="Business development sees the amount a job sold for on that job."
        action={
          <Button nativeButton={false} render={<Link href={jobId ? jobRecordHref(jobId) : "/jobs"} />}>
            {jobId ? "Back to the job" : "Back to jobs"}
          </Button>
        }
      />
    );
  }
  if (!invoice) {
    return (
      <EmptyState
        title="Invoice not found"
        description="It may have been removed when demo data was reset."
        action={
          <Button nativeButton={false} render={<Link href="/invoices" />}>
            Back to invoices
          </Button>
        }
      />
    );
  }

  const record: Invoice = invoice;
  const job = record.jobId ? crm.getJob(record.jobId) : undefined;
  const estimate = record.estimateId ? crm.getEstimate(record.estimateId) : undefined;
  const lines = crm.invoiceLines
    .filter((line) => line.invoiceId === record.id)
    .sort((a, b) => a.sortOrder - b.sortOrder);
  const payments = crm.payments.filter((payment) => payment.invoiceId === record.id);
  const status = derivedInvoiceStatus(record, crm.invoiceLines, crm.payments);
  const total = invoiceTotal(record.id, crm.invoiceLines);
  const paid = paidOnInvoice(record.id, crm.payments);
  const balance = invoiceBalance(record.id, crm.invoiceLines, crm.payments);
  const payRecipients = textToPayAudience({
    homeowners: job
      ? homeownersOnJob(job, crm.contacts).map((contact) => ({
          id: contact.id,
          name: contact.name,
          phone: contact.phone,
          title: contact.title,
          isReferralPartner: contact.isReferralPartner,
        }))
      : [],
    shareContacts: shareContactsForInvoice(record, {
      clients: crm.clients,
      contacts: crm.contacts,
      jobs: crm.jobs,
      opportunities: crm.opportunities,
      estimates: crm.estimates,
    }).map((person) => ({
      id: person.id,
      name: person.name,
      phone: person.phone,
      title: person.role ?? "",
    })),
  });
  const collectible = textToPayCollectibleFromBooks(record.id, lines, payments);
  const payGuard = textToPayGuard({
    balance: collectible,
    mobileCount: payRecipients.length,
    status: record.status,
  });
  const editLock = invoiceEditLock({ status: record.status, qbStatus: record.qbStatus, paid });
  const customer = crm.customerName(record);
  const opportunityId = job?.opportunityId || estimate?.opportunityId;
  const opportunity = opportunityId ? crm.getOpportunity(opportunityId) : undefined;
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
  const emailOwner = shareEmailOwnerFromBook({
    job,
    opportunity,
    staff: crm.staff,
    fallbackStaffId: crm.user.staffId,
    senderStaff: crm.effectiveStaff ?? crm.viewer,
    companyPhone: letterhead.phone,
    companyEmail: crm.company.email,
    companySignature: crm.company.defaultEmailSignature,
  });
  const propertyAddress =
    formatJobSite({
      street: job?.street,
      city: job?.city,
      state: job?.state,
      postalCode: job?.postalCode,
    }) ||
    job?.location?.trim() ||
    "";

  async function downloadPdf() {
    if (lines.length === 0) {
      toast.error("Add at least one line before generating a PDF.");
      return;
    }
    setPdfBusy(true);
    try {
      const skipped = await downloadInvoicePdf({
        invoice: record,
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
          : { name: record.name },
        files: filesForInvoicePdf(crm.invoiceFiles, record.id),
      });
      const skipMessage = invoiceAttachmentSkipMessage(skipped);
      if (skipMessage) toast.message(skipMessage);
    } catch {
      toast.error("Could not build the PDF.");
    } finally {
      setPdfBusy(false);
    }
  }

  const invoiceContracts = invoiceContractTypesFromCompany(crm.company, DEFAULT_INVOICE_TERMS);
  const selectedContract = invoiceContractForDocument(crm.company, record, DEFAULT_INVOICE_TERMS);
  const canChooseContract = invoiceFollowsCompanyTerms(record) && record.status !== "void";

  async function deliver(markSent: boolean, contractTypeId?: string) {
    setPending(true);
    try {
      if (markSent) await crm.sendInvoice(record.id, contractTypeId ? { contractTypeId } : undefined);
      else await crm.ensureInvoiceShareToken(record.id);
      if (markSent) setTab("preview");
      setShareOpen(true);
    } finally {
      setPending(false);
    }
  }

  async function openShare(markSent: boolean) {
    if (markSent && invoiceContracts.length > 1) {
      setChooseContractOpen(true);
      return;
    }
    await deliver(markSent, markSent ? selectedContract.id : undefined);
  }

  return (
    <div className="space-y-5">
      <div className="sticky top-0 z-20 -mx-5 flex flex-col gap-3 border-b bg-background/95 px-5 py-3 backdrop-blur sm:-mx-7 sm:px-7 lg:static lg:mx-0 lg:border-0 lg:bg-transparent lg:px-0 lg:py-0 lg:backdrop-blur-none">
        <BackToJobButton jobId={record.jobId} />
        <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <p className="mb-1 text-xs font-medium tracking-wide text-muted-foreground uppercase">
            {record.number}
          </p>
          {editLock.editable ? (
            <CommitInput
              className="font-heading h-auto border-0 bg-transparent px-0 text-[1.85rem] leading-[1.1] font-medium shadow-none focus-visible:ring-0"
              value={record.name}
              aria-label="Invoice name"
              onCommit={(value) => {
                if (value.trim()) void crm.updateInvoice(record.id, { name: value.trim() });
              }}
            />
          ) : (
            <h1 className="font-heading text-[1.85rem] leading-[1.1] font-medium text-balance">
              {record.name}
            </h1>
          )}
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <InvoiceStatusBadge status={status} />
            <span className="text-sm text-muted-foreground">{customer}</span>
          </div>
          {editLock.reason ? (
            <p className="mt-2 max-w-xl text-sm text-muted-foreground">{editLock.reason}</p>
          ) : null}
        </div>
        <div className="flex flex-wrap gap-2">
          {editLock.canReturnToDraft ? (
            <Button
              variant="outline"
              disabled={pending}
              onClick={() => {
                void crm.updateInvoice(record.id, { status: "draft" });
                setTab("write");
                toast.message(`${record.number} is a draft again. Change the lines, then send it.`);
              }}
            >
              Edit lines
            </Button>
          ) : null}
          <Button variant="outline" disabled={pending || pdfBusy || lines.length === 0} onClick={() => void downloadPdf()}>
            <Download />
            {pdfBusy ? "Building…" : "PDF"}
          </Button>
          {record.status === "draft" ? (
            <Button disabled={pending || lines.length === 0} onClick={() => void openShare(true)}>
              Send
            </Button>
          ) : (
            <Button variant="outline" disabled={pending} onClick={() => void openShare(false)}>
              Share
            </Button>
          )}
          {status !== "void" && status !== "paid" ? (
            <Button variant={record.status === "draft" ? "outline" : "default"} onClick={() => setPayOpen(true)}>
              Record payment
            </Button>
          ) : null}
          {record.status !== "void" ? (
            <span
              className="inline-flex"
              title={payGuard.ok ? "Text the homeowner a card payment link" : payGuard.reason}
            >
              <Button
                variant="outline"
                disabled={!payGuard.ok}
                className={payGuard.ok ? undefined : "pointer-events-none"}
                onClick={() => {
                  if (payGuard.ok) setTextPayOpen(true);
                }}
              >
                Text to pay
              </Button>
            </span>
          ) : null}
          {status !== "void" && status !== "paid" ? (
            <Button
              variant="outline"
              onClick={() => {
                void crm.voidInvoice(record.id);
                toast.message("Invoice voided.");
              }}
            >
              Void
            </Button>
          ) : null}
          <PaperArchiveButton
            archivedAt={record.archivedAt}
            label={record.number}
            pending={pending}
            onChange={(archivedAt) => crm.updateInvoice(record.id, { archivedAt })}
          />
        </div>
        </div>
        {record.archivedAt ? <PaperArchivedBanner label={record.number} /> : null}
      </div>

      <section className="grid gap-3 sm:grid-cols-3">
        <Card size="sm">
          <CardHeader>
            <p className="text-xs text-muted-foreground">Total</p>
            <CardTitle className="text-xl tabular-nums">{formatCurrencyFull(total)}</CardTitle>
          </CardHeader>
        </Card>
        <Card size="sm">
          <CardHeader>
            <p className="text-xs text-muted-foreground">Paid</p>
            <CardTitle className="text-xl tabular-nums">{formatCurrencyFull(paid)}</CardTitle>
          </CardHeader>
        </Card>
        <Card size="sm">
          <CardHeader>
            <p className="text-xs text-muted-foreground">Balance</p>
            <CardTitle className="text-xl tabular-nums">{formatCurrencyFull(balance)}</CardTitle>
          </CardHeader>
        </Card>
      </section>

      <InvoiceTextPayStatus invoiceId={record.id} payments={payments} refreshKey={textPayRefresh} />

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="space-y-4">
          {editLock.editable ? (
            <Tabs value={tab} onValueChange={setTab}>
              <TabsList>
                <TabsTrigger value="write">Write</TabsTrigger>
                <TabsTrigger value="preview">Preview</TabsTrigger>
              </TabsList>
              <TabsContent value="write" className="mt-4">
                <InvoiceLinesEditor invoiceId={record.id} />
              </TabsContent>
              <TabsContent value="preview" className="mt-4 space-y-4">
                <InvoiceDocument
                  invoice={record}
                  lines={lines}
                  payments={payments}
                  customer={customer}
                  company={crm.company}
                  status={status}
                  onTermsChange={(terms) => void crm.updateInvoice(record.id, { terms })}
                />
                <InvoicePayPanel
                  invoice={record}
                  lines={lines}
                  payments={payments}
                  company={crm.company}
                  token={record.shareToken}
                  payable={false}
                />
              </TabsContent>
            </Tabs>
          ) : (
            <>
              <InvoiceDocument
                invoice={record}
                lines={lines}
                payments={payments}
                customer={customer}
                company={crm.company}
                status={status}
                onTermsChange={
                  status === "void" ? undefined : (terms) => void crm.updateInvoice(record.id, { terms })
                }
              />
              <InvoicePayPanel
                invoice={record}
                lines={lines}
                payments={payments}
                company={crm.company}
                token={record.shareToken}
                payable={status !== "void" && status !== "draft"}
              />
            </>
          )}

          <Card>
            <CardHeader className="border-b">
              <CardTitle>Attachments</CardTitle>
            </CardHeader>
            <CardContent>
              <InvoiceFilesPanel
                invoiceId={record.id}
                disabled={record.status === "void"}
              />
              <p className="mt-3 text-xs text-muted-foreground">Added to the end of the invoice PDF.</p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="border-b">
              <CardTitle>Notes</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              <CommitTextarea
                rows={3}
                value={record.notes}
                disabled={record.status === "void"}
                placeholder="Allowance details, exclusions, or anything else that belongs after the total."
                onCommit={(value) => void crm.updateInvoice(record.id, { notes: value })}
              />
              <p className="text-xs text-muted-foreground">
                Prints after the total on the invoice, the client link, and the PDF. Payment terms start on the next PDF page.
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="border-b">
              <CardTitle>Payments</CardTitle>
            </CardHeader>
            <CardContent>
              {payments.length === 0 ? (
                <p className="py-4 text-sm text-muted-foreground">No payments recorded yet.</p>
              ) : (
                <ul className="divide-y">
                  {payments.map((payment) => (
                    <li key={payment.id} className="flex items-start justify-between gap-3 py-2.5 first:pt-0">
                      <div>
                        <p className="text-sm font-medium tabular-nums">{formatMoney(payment.amount)}</p>
                        <p className="text-xs text-muted-foreground">
                          {payment.method} · {formatDate(payment.paidAt)}
                          {payment.reference ? ` · ${payment.reference}` : ""}
                        </p>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader className="border-b">
              <CardTitle>Billing</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="mb-3 grid gap-1.5">
                <Label htmlFor="invoice-contract-type">Contract</Label>
                {canChooseContract ? (
                  <Select
                    value={selectedContract.id}
                    items={invoiceContracts.map((item) => ({ value: item.id, label: item.name }))}
                    onValueChange={(value) => {
                      if (!value || value === record.contractTypeId) return;
                      void crm.updateInvoice(record.id, { contractTypeId: String(value) });
                    }}
                  >
                    <SelectTrigger id="invoice-contract-type">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {invoiceContracts.map((item) => (
                        <SelectItem key={item.id} value={item.id}>
                          {item.name}
                          {item.isDefault ? " · Default" : ""}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                ) : (
                  <p className="text-sm">{selectedContract.name}</p>
                )}
                <p className="text-xs text-muted-foreground">
                  {canChooseContract
                    ? "Locked language comes from this contract. You can still change it when you send."
                    : "Sent invoices keep the contract they went out with."}
                </p>
              </div>
              <RecordProperty label="Issued">
                {editLock.editable ? (
                  <CommitInput
                    type="date"
                    aria-label="Issued date"
                    value={record.issuedAt.slice(0, 10)}
                    onCommit={(value) => {
                      if (value) void crm.updateInvoice(record.id, { issuedAt: value });
                    }}
                  />
                ) : (
                  formatDate(record.issuedAt)
                )}
              </RecordProperty>
              <RecordProperty label="Due">
                {editLock.editable ? (
                  <CommitInput
                    type="date"
                    aria-label="Due date"
                    value={record.dueAt?.slice(0, 10) ?? ""}
                    onCommit={(value) => void crm.updateInvoice(record.id, { dueAt: value || null })}
                  />
                ) : (
                  formatDate(record.dueAt)
                )}
              </RecordProperty>
              <RecordProperty label="Job">
                {job ? (
                  <Link href={jobPaperHref(job.id)} className="hover:underline">
                    {job.name}
                  </Link>
                ) : (
                  "—"
                )}
              </RecordProperty>
              <RecordProperty label="From estimate">
                {estimate ? (
                  <Link href={`/estimates/${estimate.id}`} className="hover:underline">
                    {estimate.number}
                  </Link>
                ) : (
                  "—"
                )}
              </RecordProperty>
            </CardContent>
          </Card>
        </div>
      </div>

      <RecordPaymentDialog open={payOpen} onOpenChange={setPayOpen} invoiceId={record.id} />
      <TextToPayDialog
        open={textPayOpen}
        onOpenChange={setTextPayOpen}
        invoiceId={record.id}
        invoiceNumber={record.number}
        companyName={letterhead.name}
        recipients={payRecipients}
        onTexted={async (sent) => {
          await crm.logOutboundText({
            to: sent.to,
            content: sent.content,
            jobId: record.jobId,
            contactId: sent.contactId,
            name: sent.name,
            handle: sent.handle,
          });
          setTextPayRefresh((value) => value + 1);
        }}
      />
      <ChooseContractDialog
        open={chooseContractOpen}
        onOpenChange={setChooseContractOpen}
        title="Choose a contract"
        description="This payment language goes out with the invoice. Amounts already typed on payment lines stay put."
        contracts={invoiceContracts}
        selectedId={selectedContract.id}
        pending={pending}
        onConfirm={(contractTypeId) => {
          setChooseContractOpen(false);
          void deliver(true, contractTypeId);
        }}
      />
      <ShareLinkDialog
        open={shareOpen}
        onOpenChange={setShareOpen}
        title={`Share ${record.number}`}
        description="Email or text this to the homeowner, or copy the link. They can open the invoice and download a PDF — no login required."
        url={record.shareToken ? shareUrl("i", record.shareToken) : ""}
        kind="invoice"
        documentNumber={record.number}
        documentName={record.name}
        propertyAddress={propertyAddress}
        jobStreet={job?.street}
        jobCity={job?.city}
        jobState={job?.state}
        jobPostalCode={job?.postalCode}
        companyName={crm.company.name}
        companyLogoUrl={cardHeaderLogo(crm.company)}
        emailTemplates={crm.company.emailTemplates}
        sender={emailOwner}
        recipients={shareContactsForInvoice(record, crm)}
        onDownloadPdf={downloadPdf}
        onAddSigner={
          job && canAddSecondHomeowner(job, crm.contacts)
            ? async ({ name, phone, email }) => {
                try {
                  const primaryId = estimate?.contactId || job.primaryContactId;
                  const primaryContact = primaryId ? crm.getContact(primaryId) : undefined;
                  const created = await crm.addContact(
                    secondHomeownerDraft({
                      name,
                      phone,
                      email,
                      clientId: primaryContact?.clientId ?? job.clientId ?? null,
                      ownerStaffId: primaryContact?.ownerStaffId || crm.user.staffId,
                    }),
                  );
                  const ok = await crm.updateJob(job.id, {
                    relatedContactIds: relatedContactIdsWithHomeowner(job.relatedContactIds, created.id),
                  });
                  if (!ok) {
                    toast.error("Could not add them to the job.");
                    return false;
                  }
                  toast.success(`${created.name} will get this invoice too.`);
                  return true;
                } catch (error) {
                  toast.error(error instanceof Error ? error.message : "Could not add that person.");
                  return false;
                }
              }
            : undefined
        }
        onTexted={(sent) =>
          crm.logOutboundText({
            ...sent,
            jobId: record.jobId,
            contactId: sent.contactId,
          })
        }
        onEmailed={(sent) =>
          crm.logOutboundEmail({
            ...sent,
            jobId: record.jobId,
            contactId: sent.contactId,
          })
        }
      />
    </div>
  );
}
