"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { missingQboMessage } from "@/lib/supabase/schema-errors";
import { cn } from "@/lib/utils";

type ChecklistItem = {
  key: string;
  label: string;
  detail: string;
  present?: boolean;
};

type EntityMap = {
  kind: string;
  localId: string;
  qboId: string;
  displayName: string;
  syncToken: string;
};

type QboSetup = {
  configured?: boolean;
  linked?: boolean;
  sql?: string | null;
  redirectUri?: string;
  connection?: {
    companyName?: string;
    realmId?: string;
    sandbox?: boolean;
    preferred?: boolean;
    defaultItemName?: string;
    defaultIncomeAccount?: string;
    defaultExpenseAccount?: string;
    lastSyncAt?: string | null;
    lastError?: string;
    linkedAt?: string | null;
  } | null;
  checklist?: {
    configured: boolean;
    required: ChecklistItem[];
    optional: ChecklistItem[];
    scopes: string[];
    redirectPath: string;
    developerUrl: string;
    notes: string[];
  };
  maps?: EntityMap[];
  error?: string;
};

export function QboPanel({ compact = false }: { compact?: boolean } = {}) {
  const search = useSearchParams();
  const [info, setInfo] = useState<QboSetup | null>(null);
  const [pending, setPending] = useState(false);
  const [itemName, setItemName] = useState("Services");
  const [incomeAccount, setIncomeAccount] = useState("Services");
  const [expenseAccount, setExpenseAccount] = useState("Cost of Goods Sold");

  async function reload() {
    const response = await fetch("/api/qbo/setup");
    const data = (await response.json()) as QboSetup;
    setInfo(data);
    if (data.connection?.defaultItemName) setItemName(data.connection.defaultItemName);
    if (data.connection?.defaultIncomeAccount) setIncomeAccount(data.connection.defaultIncomeAccount);
    if (data.connection?.defaultExpenseAccount) setExpenseAccount(data.connection.defaultExpenseAccount);
  }

  useEffect(() => {
    let cancelled = false;
    const status = search.get("qbo");
    void fetch("/api/qbo/setup")
      .then((response) => response.json())
      .then((data: QboSetup) => {
        if (cancelled) return;
        setInfo(data);
        if (data.connection?.defaultItemName) setItemName(data.connection.defaultItemName);
        if (data.connection?.defaultIncomeAccount) setIncomeAccount(data.connection.defaultIncomeAccount);
        if (data.connection?.defaultExpenseAccount) setExpenseAccount(data.connection.defaultExpenseAccount);
        if (status === "connected") toast.success("QuickBooks Online connected.");
        if (status === "error") toast.error(search.get("reason") || "Could not connect QuickBooks Online.");
      })
      .catch(() => {
        if (!cancelled) setInfo({ configured: false, linked: false, sql: missingQboMessage() });
      });
    return () => {
      cancelled = true;
    };
    // Intentionally once on mount — OAuth return query is read here, then ignored.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const maps = info?.maps ?? [];
  const linked = Boolean(info?.linked);
  const configured = Boolean(info?.configured);
  const missingCreds = useMemo(
    () => (info?.checklist?.required ?? []).filter((item) => item.present === false),
    [info],
  );

  async function saveDefaults() {
    setPending(true);
    try {
      const response = await fetch("/api/qbo/setup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          preferred: true,
          defaultItemName: itemName,
          defaultIncomeAccount: incomeAccount,
          defaultExpenseAccount: expenseAccount,
        }),
      });
      const data = (await response.json()) as QboSetup & { error?: string };
      if (!response.ok) {
        toast.error(data.error || "Could not save QuickBooks Online defaults.");
        return;
      }
      setInfo((prev) => ({ ...prev, ...data, linked: data.linked ?? prev?.linked }));
      toast.success("Saved QuickBooks Online defaults.");
    } finally {
      setPending(false);
    }
  }

  async function disconnect() {
    setPending(true);
    try {
      const response = await fetch("/api/qbo/disconnect", { method: "POST" });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        toast.error(data.error || "Could not disconnect.");
        return;
      }
      toast.success("Disconnected QuickBooks Online.");
      await reload();
    } finally {
      setPending(false);
    }
  }

  async function clearMap(row: EntityMap) {
    setPending(true);
    try {
      const response = await fetch("/api/qbo/setup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clearMapId: { kind: row.kind, localId: row.localId } }),
      });
      const data = (await response.json()) as QboSetup & { error?: string };
      if (!response.ok) {
        toast.error(data.error || "Could not clear that mapping.");
        return;
      }
      setInfo((prev) => ({ ...prev, ...data }));
      toast.success("Cleared mapping. The next sync will recreate it.");
    } finally {
      setPending(false);
    }
  }

  if (compact) {
    return (
      <section className="rounded-2xl border border-[#ebe6df] bg-white p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold">QuickBooks Online</h3>
            <p className="mt-1 text-sm text-[#6f6a64]">
              {linked
                ? info?.connection?.companyName || "Connected"
                : configured
                  ? "Ready to connect"
                  : "Needs Intuit app credentials"}
            </p>
          </div>
          {linked ? (
            <span className="rounded-full bg-[#e7f6ea] px-2.5 py-1 text-xs font-medium text-[#217a45]">Live</span>
          ) : (
            <span className="rounded-full bg-[#f3f1ec] px-2.5 py-1 text-xs font-medium text-[#5c5854]">Offline</span>
          )}
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          {linked ? (
            <Button type="button" variant="outline" className="rounded-full" disabled={pending} onClick={() => void disconnect()}>
              Disconnect
            </Button>
          ) : configured ? (
            <Button nativeButton={false} className="rounded-full" render={<Link href="/api/qbo/connect?next=/settings/integrations/quickbooks" />}>
              Connect Online
            </Button>
          ) : (
            <Button nativeButton={false} variant="outline" className="rounded-full" render={<Link href="/settings/integrations/quickbooks" />}>
              Setup guide
            </Button>
          )}
        </div>
      </section>
    );
  }

  return (
    <div className="space-y-4">
      {info?.sql ? (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
          {info.sql}
        </div>
      ) : null}

      {!configured ? (
        <Card className="border-[#ebe6df] shadow-none">
          <CardHeader>
            <CardTitle>QuickBooks Online is not configured on this host</CardTitle>
            <CardDescription>
              Truss needs an Intuit Developer app before anyone can connect a company file. Desktop Web Connector keeps working without these.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div>
              <p className="text-sm font-medium">Required host credentials</p>
              <ul className="mt-2 space-y-2">
                {(info?.checklist?.required ?? [
                  { key: "INTUIT_CLIENT_ID", label: "Client ID", detail: "Intuit Developer app Keys & OAuth" },
                  { key: "INTUIT_CLIENT_SECRET", label: "Client secret", detail: "Development or Production secret" },
                ]).map((item) => (
                  <li key={item.key} className="rounded-xl bg-[#f7f5f1] px-3 py-2 text-sm">
                    <div className="flex items-center justify-between gap-3">
                      <span className="font-medium">{item.label}</span>
                      <code className="text-xs text-[#6f6a64]">{item.key}</code>
                    </div>
                    <p className="mt-1 text-[#6f6a64]">{item.detail}</p>
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <p className="text-sm font-medium">Also set on the Intuit app</p>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-[#6f6a64]">
                <li>
                  Redirect URI: <code className="text-[#1a1a1a]">{info?.redirectUri || "{origin}/api/qbo/callback"}</code>
                </li>
                <li>
                  Scope: <code className="text-[#1a1a1a]">com.intuit.quickbooks.accounting</code>
                </li>
                <li>Optional: <code className="text-[#1a1a1a]">INTUIT_ENVIRONMENT=production</code> after sandbox testing</li>
              </ul>
            </div>
            {info?.checklist?.notes?.length ? (
              <ul className="space-y-1 text-sm text-[#6f6a64]">
                {info.checklist.notes.map((note) => (
                  <li key={note}>• {note}</li>
                ))}
              </ul>
            ) : null}
            {info?.checklist?.developerUrl ? (
              <Button nativeButton={false} variant="outline" className="rounded-full" render={<a href={info.checklist.developerUrl} target="_blank" rel="noreferrer" />}>
                Open Intuit Developer docs
              </Button>
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      {configured && !linked ? (
        <Card className="border-[#ebe6df] shadow-none">
          <CardHeader>
            <CardTitle>Connect QuickBooks Online</CardTitle>
            <CardDescription>
              OAuth links this office to one QuickBooks Online company. Approved invoices, bills, and payments then post over the Intuit API instead of waiting on the Desktop Web Connector.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap items-center gap-3">
            <Button nativeButton={false} className="rounded-full" render={<Link href="/api/qbo/connect?next=/settings/integrations/quickbooks" />}>
              Connect QuickBooks Online
            </Button>
            {missingCreds.length === 0 ? (
              <p className="text-sm text-[#6f6a64]">Redirect URI: {info?.redirectUri}</p>
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      {linked ? (
        <Card className="border-[#ebe6df] shadow-none">
          <CardHeader>
            <CardTitle>{info?.connection?.companyName || "QuickBooks Online"}</CardTitle>
            <CardDescription>
              Realm {info?.connection?.realmId || "—"} · {info?.connection?.sandbox === false ? "Production" : "Sandbox"}
              {info?.connection?.linkedAt ? ` · connected ${new Date(info.connection.linkedAt).toLocaleDateString()}` : ""}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            {info?.connection?.lastError ? (
              <p className="rounded-xl bg-[#fde8e6] px-3 py-2 text-sm text-[#c43832]">{info.connection.lastError}</p>
            ) : null}
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label htmlFor="qbo-item">Default service item</Label>
                <Input id="qbo-item" value={itemName} onChange={(event) => setItemName(event.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="qbo-income">Income account name</Label>
                <Input id="qbo-income" value={incomeAccount} onChange={(event) => setIncomeAccount(event.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="qbo-expense">Expense account name</Label>
                <Input id="qbo-expense" value={expenseAccount} onChange={(event) => setExpenseAccount(event.target.value)} />
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button type="button" className="rounded-full" disabled={pending} onClick={() => void saveDefaults()}>
                Save defaults
              </Button>
              <Button type="button" variant="outline" className="rounded-full" disabled={pending} onClick={() => void disconnect()}>
                Disconnect
              </Button>
              <Button nativeButton={false} variant="outline" className="rounded-full" render={<Link href="/accounting?tab=sync" />}>
                Open sync queue
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : null}

      {linked ? (
        <Card className="border-[#ebe6df] shadow-none">
          <CardHeader>
            <CardTitle>Entity mapping</CardTitle>
            <CardDescription>
              Customers, jobs, vendors, items, and posted documents remember their QuickBooks Online ids here. Clear a stale row to resolve SyncToken conflicts.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {maps.length === 0 ? (
              <p className="text-sm text-[#6f6a64]">No mappings yet. They appear after the first successful Online sync.</p>
            ) : (
              <div className="overflow-hidden rounded-xl border border-[#ebe6df]">
                <table className="w-full text-left text-sm">
                  <thead className="bg-[#f7f5f1] text-xs text-[#6f6a64]">
                    <tr>
                      <th className="px-3 py-2 font-medium">Kind</th>
                      <th className="px-3 py-2 font-medium">Name</th>
                      <th className="px-3 py-2 font-medium">QBO id</th>
                      <th className="px-3 py-2" />
                    </tr>
                  </thead>
                  <tbody>
                    {maps.map((row) => (
                      <tr key={`${row.kind}:${row.localId}`} className="border-t border-[#ebe6df]">
                        <td className="px-3 py-2 capitalize">{row.kind}</td>
                        <td className="px-3 py-2">{row.displayName || row.localId}</td>
                        <td className="px-3 py-2 font-mono text-xs">{row.qboId}</td>
                        <td className="px-3 py-2 text-right">
                          <button
                            type="button"
                            className={cn("text-xs font-medium text-[#c43832] hover:underline")}
                            disabled={pending}
                            onClick={() => void clearMap(row)}
                          >
                            Clear
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
