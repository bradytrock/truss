"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useCrm } from "@/lib/crm-store";
import { formatDate } from "@/lib/format";
import { quantityUnitLabel } from "@/lib/line-format";
import { DEFAULT_QB_BANK, DEFAULT_QB_CC, DEFAULT_QB_ITEM, workFromBook } from "@/lib/qbwc/work";
import { qbwcFile } from "@/lib/qbwc/soap";
import { requestForStep, STEP_LABELS, INVOICE_PREVIEW_STEPS } from "@/lib/qbwc/steps";
import { missingQbwcMessage } from "@/lib/supabase/schema-errors";
import type { Invoice } from "@/lib/types";

type ConnectorInfo = {
  configured: boolean;
  sql?: string;
  vendorSql?: string;
  username?: string;
  ownerId?: string;
  fileId?: string;
  itemName?: string;
  bankAccount?: string;
  ccAccount?: string;
  lastConnectedAt?: string | null;
  lastError?: string;
  appUrl?: string;
  vendorCount?: number;
  vendorsSyncedAt?: string | null;
  vendorSyncRequested?: boolean;
};

function randomPassword() {
  const bytes = new Uint8Array(18);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => byte.toString(36).padStart(2, "0"))
    .join("")
    .replace(/[^a-z0-9]/gi, "")
    .slice(0, 20);
}

export function QbwcPanel({ compact = false }: { compact?: boolean } = {}) {
  const [info, setInfo] = useState<ConnectorInfo | null>(null);
  const [itemName, setItemName] = useState(DEFAULT_QB_ITEM);
  const [bankAccount, setBankAccount] = useState(DEFAULT_QB_BANK);
  const [ccAccount, setCcAccount] = useState(DEFAULT_QB_CC);
  const [appUrl, setAppUrl] = useState("");
  const [password, setPassword] = useState("");
  const [pending, setPending] = useState(false);
  const [preview, setPreview] = useState<Invoice | null>(null);

  useEffect(() => {
    let cancelled = false;
    void fetch("/api/qbwc/setup")
      .then((response) => response.json())
      .then((data: ConnectorInfo & { error?: string }) => {
        if (cancelled) return;
        setInfo(data);
        if (data.itemName) setItemName(data.itemName);
        if (data.bankAccount) setBankAccount(data.bankAccount);
        if (data.ccAccount) setCcAccount(data.ccAccount);
        if (data.appUrl) setAppUrl(data.appUrl);
      })
      .catch(() => {
        if (!cancelled) setInfo({ configured: false, sql: missingQbwcMessage() });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function save(nextPassword: string) {
    setPending(true);
    try {
      const response = await fetch("/api/qbwc/setup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: nextPassword, itemName, bankAccount, ccAccount, appUrl }),
      });
      const data = (await response.json()) as {
        error?: string;
        username?: string;
        ownerId?: string;
        fileId?: string;
        itemName?: string;
        bankAccount?: string;
        ccAccount?: string;
        appUrl?: string;
        qwc?: string;
      };
      if (!response.ok) {
        toast.error(data.error || "Could not save the Web Connector.");
        return null;
      }
      setInfo((current) => ({
        configured: true,
        username: data.username,
        ownerId: data.ownerId,
        fileId: data.fileId,
        itemName: data.itemName,
        bankAccount: data.bankAccount ?? bankAccount,
        ccAccount: data.ccAccount ?? ccAccount,
        appUrl: data.appUrl,
        lastConnectedAt: current?.lastConnectedAt ?? null,
        lastError: current?.lastError ?? "",
      }));
      if (data.appUrl) setAppUrl(data.appUrl);
      return data;
    } finally {
      setPending(false);
    }
  }

  async function handleCreate() {
    const next = randomPassword();
    const saved = await save(next);
    if (!saved) return;
    setPassword(next);
    toast.success("Password generated. Copy it into the Web Connector — Truss does not store it in plain text.");
  }

  async function handleSaveItem() {
    const saved = await save("");
    if (saved) toast.success("Saved the QuickBooks item and account names.");
  }

  async function handlePullVendors() {
    setPending(true);
    try {
      const response = await fetch("/api/qbwc/setup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ requestVendorSync: true }),
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        toast.error(data.error || "Could not queue a vendor pull.");
        return;
      }
      setInfo((current) => (current ? { ...current, vendorSyncRequested: true } : current));
      toast.success("Next Web Connector update will pull vendors from QuickBooks into the expense dropdown.");
    } finally {
      setPending(false);
    }
  }

  function downloadQwc() {
    if (!info?.username || !info.ownerId || !info.fileId) {
      toast.error("Create a connector password first.");
      return;
    }
    const xml = qbwcFile({
      appUrl: appUrl || `${window.location.origin}/api/qbwc`,
      userName: info.username,
      ownerId: info.ownerId,
      fileId: info.fileId,
      supportUrl: window.location.origin,
    });
    const blob = new Blob([xml], { type: "application/xml" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "truss-quickbooks.qwc";
    link.click();
    URL.revokeObjectURL(url);
  }

  if (compact) {
    return (
      <section className="rounded-2xl border border-[#ece7e1] bg-white p-5 shadow-[0_1px_2px_rgba(28,25,23,0.04)]">
        <div className="flex items-start justify-between gap-3">
          <h3 className="text-base font-semibold">Connection settings</h3>
          <p className="max-w-36 text-right text-xs text-[#8a847c]">Names must match QuickBooks exactly</p>
        </div>
        {info?.sql ? <p className="mt-3 rounded-xl bg-[#f6f4f0] px-3 py-2 text-sm">{info.sql}</p> : null}
        {info?.lastError ? <p className="mt-3 text-sm text-[#c43832]">{info.lastError}</p> : null}
        <div className="mt-4 space-y-3">
          <CompactField label="Income item · used on every invoice line">
            <Input id="qb-item" value={itemName} onChange={(event) => setItemName(event.target.value)} placeholder={DEFAULT_QB_ITEM} />
          </CompactField>
          <CompactField label="Bank account · deposits and payments">
            <Input id="qb-bank" value={bankAccount} onChange={(event) => setBankAccount(event.target.value)} placeholder={DEFAULT_QB_BANK} />
          </CompactField>
          <CompactField label="Credit card account · card expenses">
            <Input id="qb-cc" value={ccAccount} onChange={(event) => setCcAccount(event.target.value)} placeholder={DEFAULT_QB_CC} />
          </CompactField>
          <CompactField label="Connector URL · must be https, reachable from the office PC">
            <Input id="qb-url" value={appUrl} onChange={(event) => setAppUrl(event.target.value)} placeholder="https://your-host/api/qbwc" />
          </CompactField>
        </div>
        <div className="mt-4 flex gap-2">
          <Button type="button" className="h-10 rounded-xl bg-[#1c1c1c] text-white hover:bg-[#333]" onClick={() => void handleSaveItem()} disabled={pending}>
            Save
          </Button>
          <Button type="button" variant="outline" className="h-10 rounded-xl" disabled={!info?.configured || pending} onClick={() => void handlePullVendors()}>
            Pull vendors
          </Button>
        </div>
        <Button type="button" variant="outline" className="mt-2 h-10 w-full rounded-xl" onClick={() => void handleCreate()} disabled={pending}>
          Reset password
        </Button>
        {password ? <p className="mt-2 font-mono text-xs">Password, shown once: {password}</p> : null}
        <details className="mt-3 text-sm">
          <summary className="cursor-pointer text-[#6f6a64]">How posting works</summary>
          <p className="mt-2 text-xs leading-relaxed text-[#6f6a64]">
            Approved invoices land on Customer:Job. Charge-account purchases, receipts, and reimbursements post as
            a vendor bill on that same Customer:Job. Credit card charges stay credit card charges for now. Payments
            receive against an invoice that is already in QuickBooks, on that same Customer:Job. The Web Connector on the office PC picks up
            the queue on its next update.
          </p>
        </details>
      </section>
    );
  }

  return (
    <Card>
      <CardHeader className="border-b">
        <CardTitle>QuickBooks Web Connector</CardTitle>
        <CardDescription>
          Approved invoices, expenses, and payments post into QuickBooks Desktop after you push them
          from Accounting. Invoices land on Customer:Job. Expenses post as a vendor bill or a credit card
          charge on that same Customer:Job. Office and insurance can stay on the company. Payments
          receive against the invoice that is already in QuickBooks, on that same Customer:Job.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4 pt-4">
        {info?.sql ? (
          <p className="rounded-md border bg-muted/40 px-3 py-2 text-sm">{info.sql}</p>
        ) : null}
        {info?.vendorSql ? (
          <p className="rounded-md border bg-muted/40 px-3 py-2 text-sm">
            Expense payees need a vendor list from QuickBooks. Paste {info.vendorSql} in the SQL
            editor, then pull vendors (or run Update Selected in the Web Connector).
          </p>
        ) : null}
        {info?.lastError ? (
          <p className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
            Last connector error: {info.lastError}
          </p>
        ) : null}
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="grid gap-1.5">
            <Label htmlFor="qb-item">Income item in QuickBooks</Label>
            <Input
              id="qb-item"
              value={itemName}
              onChange={(event) => setItemName(event.target.value)}
              placeholder={DEFAULT_QB_ITEM}
            />
            <p className="text-xs text-muted-foreground">
              Every invoice line uses this item. Descriptions, quantities, and rates come from the
              invoice. Create it in QB or let the connector add it.
            </p>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="qb-url">Connector URL</Label>
            <Input
              id="qb-url"
              value={appUrl}
              onChange={(event) => setAppUrl(event.target.value)}
              placeholder="https://your-host/api/qbwc"
            />
            <p className="text-xs text-muted-foreground">
              QuickBooks Desktop and the Web Connector run on a Windows PC. Use an https URL the office
              machine can reach. Localhost only works if QB is on this same computer.
            </p>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="qb-bank">Bank account in QuickBooks</Label>
            <Input
              id="qb-bank"
              value={bankAccount}
              onChange={(event) => setBankAccount(event.target.value)}
              placeholder={DEFAULT_QB_BANK}
            />
            <p className="text-xs text-muted-foreground">
              Deposits and invoice payments use this account. Charge-account purchases, receipts, and
              reimbursements post as vendor bills on Customer:Job. Credit card charges still use the card
              account below. The name must match QB exactly.
            </p>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="qb-cc">Credit card account in QuickBooks</Label>
            <Input
              id="qb-cc"
              value={ccAccount}
              onChange={(event) => setCcAccount(event.target.value)}
              placeholder={DEFAULT_QB_CC}
            />
            <p className="text-xs text-muted-foreground">
              Credit card charges still post on this account, on Customer:Job. Create it in QB if it
              is not there. Charge-account purchases, receipts, and reimbursements post as a vendor
              bill on that same Customer:Job and use the numbered chart accounts (Construction
              Materials Costs, Subcontractors Expense, and the rest).
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" onClick={() => void handleCreate()} disabled={pending}>
            {info?.configured ? "Rotate password" : "Create connector password"}
          </Button>
          <Button type="button" variant="outline" onClick={() => void handleSaveItem()} disabled={pending}>
            Save QuickBooks names
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={!info?.configured || pending}
            onClick={() => void handlePullVendors()}
          >
            Pull vendors from QuickBooks
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={!info?.configured || pending}
            onClick={downloadQwc}
          >
            <Download />
            Download .qwc
          </Button>
        </div>
        {info?.username ? (
          <dl className="grid gap-1 text-sm">
            <div className="flex flex-wrap gap-x-3">
              <dt className="text-muted-foreground">Username</dt>
              <dd className="font-mono">{info.username}</dd>
            </div>
            {password ? (
              <div className="flex flex-wrap gap-x-3">
                <dt className="text-muted-foreground">Password (shown once)</dt>
                <dd className="font-mono">{password}</dd>
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">
                The password is hashed. Rotate it if the office PC lost it.
              </p>
            )}
            {info.lastConnectedAt ? (
              <div className="flex flex-wrap gap-x-3">
                <dt className="text-muted-foreground">Last connected</dt>
                <dd>{formatDate(info.lastConnectedAt)}</dd>
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">
                Not connected yet. On the office PC: install QuickBooks Web Connector, File → Add an
                application, pick the .qwc, paste the password, keep the company file open, then Update
                Selected.
              </p>
            )}
            <div className="flex flex-wrap gap-x-3">
              <dt className="text-muted-foreground">Vendors in Truss</dt>
              <dd>
                {typeof info.vendorCount === "number" ? info.vendorCount : 0}
                {info.vendorsSyncedAt ? ` · pulled ${formatDate(info.vendorsSyncedAt)}` : " · not pulled yet"}
                {info.vendorSyncRequested ? " · queued for next update" : ""}
              </dd>
            </div>
            <p className="text-xs text-muted-foreground">
              Expense payees come from this list. The connector pulls active vendors automatically on the
              first update and about once a day after that.
            </p>
          </dl>
        ) : null}
        <InvoicePreviewList itemName={itemName} onPreview={setPreview} />
      </CardContent>
      <QbPreviewDialog invoice={preview} itemName={itemName} onClose={() => setPreview(null)} />
    </Card>
  );
}

function CompactField({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs text-[#8a847c]">{label}</span>
      {children}
    </label>
  );
}

function InvoicePreviewList({
  itemName,
  onPreview,
}: {
  itemName: string;
  onPreview: (invoice: Invoice) => void;
}) {
  const crm = useCrm();
  const rows = useMemo(() => {
    return crm.invoices
      .filter((invoice) => invoice.status !== "void")
      .map((invoice) => {
        const job = invoice.jobId ? crm.getJob(invoice.jobId) : undefined;
        const lines = crm.invoiceLines.filter((line) => line.invoiceId === invoice.id);
        const { blocked, work } = workFromBook({
          invoice,
          job,
          lines,
          contacts: crm.contacts,
          clients: crm.clients,
          opportunities: crm.opportunities,
          itemName,
        });
        return { invoice, job, blocked, work };
      });
  }, [crm, itemName]);

  const queued = rows.filter((row) => !row.blocked && row.invoice.qbStatus === "queued");
  const waiting = rows.filter((row) => !row.blocked && row.invoice.qbStatus === "not_in_qb");
  const queuedExpenses = crm.expenses.filter((item) => item.qbStatus === "queued").length;
  const queuedPayments = crm.payments.filter((item) => item.qbStatus === "queued").length;
  if (queued.length === 0 && queuedExpenses === 0 && queuedPayments === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        {waiting.length > 0
          ? `${waiting.length} invoice${waiting.length === 1 ? "" : "s"} can go to QuickBooks. Push ${waiting.length === 1 ? "it" : "them"} from Accounting to put ${waiting.length === 1 ? "it" : "them"} in this queue.`
          : "Nothing is queued. Push an invoice, expense, or payment from Accounting, then run the Web Connector."}
      </p>
    );
  }
  return (
    <div className="grid gap-2">
      <p className="text-sm font-medium">
        {queued.length} invoice{queued.length === 1 ? "" : "s"}
        {queuedExpenses ? ` · ${queuedExpenses} expense${queuedExpenses === 1 ? "" : "s"}` : ""}
        {queuedPayments ? ` · ${queuedPayments} payment${queuedPayments === 1 ? "" : "s"}` : ""}{" "}
        in the Web Connector queue
      </p>
      <ul className="grid gap-2">
        {queued.slice(0, 8).map(({ invoice, work }) => (
          <li key={invoice.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2">
            <div className="min-w-0">
              <p className="font-medium">{invoice.number}</p>
              <p className="truncate text-xs text-muted-foreground">
                {work.customerName}:{work.jobCode} · {work.lines.length} line
                {work.lines.length === 1 ? "" : "s"}
              </p>
            </div>
            <Button type="button" size="sm" variant="outline" onClick={() => onPreview(invoice)}>
              Preview what QB will get
            </Button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function QbPreviewDialog({
  invoice,
  itemName,
  onClose,
}: {
  invoice: Invoice | null;
  itemName: string;
  onClose: () => void;
}) {
  const crm = useCrm();
  const preview = useMemo(() => {
    if (!invoice) return null;
    const job = invoice.jobId ? crm.getJob(invoice.jobId) : undefined;
    const lines = crm.invoiceLines.filter((line) => line.invoiceId === invoice.id);
    return workFromBook({
      invoice,
      job,
      lines,
      contacts: crm.contacts,
      clients: crm.clients,
      opportunities: crm.opportunities,
      itemName,
    });
  }, [crm, invoice, itemName]);

  const steps = useMemo(() => {
    if (!preview || preview.blocked) return [];
    return INVOICE_PREVIEW_STEPS.map((step) => ({
      step,
      label: STEP_LABELS[step],
      xml: requestForStep(step, preview.work),
    }));
  }, [preview]);

  return (
    <Dialog open={Boolean(invoice)} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>QuickBooks payload · {invoice?.number}</DialogTitle>
          <DialogDescription>
            The Web Connector will find or create the customer, then the job under that customer, then
            add the invoice with these parsed lines. Nothing is typed by hand.
          </DialogDescription>
        </DialogHeader>
        {preview?.blocked ? (
          <p className="text-sm">{preview.blocked}</p>
        ) : preview ? (
          <div className="grid gap-3 text-sm">
            <p>
              <span className="text-muted-foreground">Customer:Job</span>{" "}
              <span className="font-mono">
                {preview.work.customerName}:{preview.work.jobCode}
              </span>
            </p>
            <ul className="grid gap-1">
              {preview.work.lines.map((line, index) => (
                <li key={`${line.description}-${index}`} className="flex justify-between gap-3">
                  <span className="min-w-0 truncate">
                    {quantityUnitLabel(line.quantity, line.unit)} · {line.description}
                  </span>
                  <span className="shrink-0 tabular-nums">{line.unitCost.toFixed(2)}</span>
                </li>
              ))}
            </ul>
            {steps.map((item) => (
              <details key={item.step} className="rounded-md border">
                <summary className="cursor-pointer px-3 py-2 text-sm font-medium">{item.label}</summary>
                <pre className="overflow-x-auto border-t bg-muted/40 p-3 text-xs leading-snug">
                  {item.xml}
                </pre>
              </details>
            ))}
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
