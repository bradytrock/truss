"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { IntegrationSettingsChrome } from "@/components/integration-settings-chrome";
import { SettingsAdminGate } from "@/components/settings-nav";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  missingSupplierConnectionsMessage,
  supplierProviderDefinition,
  type SupplierConnectionPublic,
  type SupplierProvider,
} from "@/lib/supplier-integrations";
import { formatDateShort } from "@/lib/format";
import { confirmDialog } from "@/components/ui/confirm-dialog";

type SetupPayload = {
  connection?: SupplierConnectionPublic | null;
  sql?: string | null;
  error?: string;
  message?: string;
  apiReady?: boolean;
};

export function SupplierIntegrationSettings({ provider }: { provider: SupplierProvider }) {
  const definition = supplierProviderDefinition(provider);
  if (!definition) return null;

  return (
    <SettingsAdminGate
      title={`${definition.name} settings are restricted`}
      description={`Only a company admin can connect ${definition.name} for this office.`}
    >
      <IntegrationSettingsChrome title={definition.name} description={definition.detail}>
        <SupplierIntegrationForm provider={provider} />
      </IntegrationSettingsChrome>
    </SettingsAdminGate>
  );
}

function SupplierIntegrationForm({ provider }: { provider: SupplierProvider }) {
  const definition = supplierProviderDefinition(provider)!;
  const [info, setInfo] = useState<SetupPayload | null>(null);
  const [accountNumber, setAccountNumber] = useState("");
  const [branch, setBranch] = useState("");
  const [username, setUsername] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [notes, setNotes] = useState("");
  const [pending, setPending] = useState(false);

  async function refresh() {
    try {
      const response = await fetch(`/api/suppliers/setup?provider=${provider}`);
      const data = (await response.json()) as SetupPayload & {
        connection?: SupplierConnectionPublic | null;
      };
      setInfo(data);
      if (data.connection) {
        setAccountNumber(data.connection.accountNumber);
        setBranch(data.connection.branch);
        setUsername(data.connection.username);
        setNotes(data.connection.notes);
      }
    } catch {
      setInfo({ sql: missingSupplierConnectionsMessage() });
    }
  }

  useEffect(() => {
    let cancelled = false;
    void fetch(`/api/suppliers/setup?provider=${provider}`)
      .then((response) => response.json())
      .then((data: SetupPayload & { connection?: SupplierConnectionPublic | null }) => {
        if (cancelled) return;
        setInfo(data);
        if (data.connection) {
          setAccountNumber(data.connection.accountNumber);
          setBranch(data.connection.branch);
          setUsername(data.connection.username);
          setNotes(data.connection.notes);
        }
      })
      .catch(() => {
        if (!cancelled) setInfo({ sql: missingSupplierConnectionsMessage() });
      });
    return () => {
      cancelled = true;
    };
  }, [provider]);

  async function save(extra?: { disconnect?: boolean }) {
    if (extra?.disconnect && !(await confirmDialog(`Disconnect ${definition.name} for this company?`))) return;
    setPending(true);
    try {
      const response = await fetch(`/api/suppliers/setup?provider=${provider}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider,
          accountNumber,
          branch,
          username,
          apiKey: apiKey.trim() || undefined,
          notes,
          ...extra,
        }),
      });
      const data = (await response.json()) as SetupPayload & { ok?: boolean };
      if (!response.ok) {
        toast.error(data.error || `Could not save ${definition.name}.`);
        if (data.sql) setInfo((current) => ({ ...current, sql: data.sql }));
        return;
      }
      setApiKey("");
      if (extra?.disconnect) toast.success(`${definition.name} disconnected.`);
      else toast.success(data.message || `${definition.name} saved.`);
      await refresh();
    } finally {
      setPending(false);
    }
  }

  const linked = Boolean(info?.connection?.linked);
  const sql = info?.sql;

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">{linked ? "Connected" : "Not connected"}</CardTitle>
          <CardDescription>{definition.emptyState}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {sql ? (
            <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-950">
              {sql}
            </p>
          ) : null}

          {!linked ? (
            <div className="rounded-lg border bg-muted/40 px-4 py-3">
              <p className="text-sm font-medium">What Brady needs to connect {definition.shortName}</p>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-muted-foreground">
                {definition.partnerNeeds.map((need) => (
                  <li key={need}>{need}</li>
                ))}
              </ul>
              <p className="mt-3 text-sm text-muted-foreground">
                Until those are in place, keep emailing the material-order PDF. Saving credentials here does not
                invent a portal submit.
              </p>
            </div>
          ) : (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-950">
              <p className="font-medium">
                Credentials saved
                {info?.connection?.linkedAt ? ` · ${formatDateShort(info.connection.linkedAt)}` : ""}
                {info?.connection?.linkedBy ? ` · ${info.connection.linkedBy}` : ""}
              </p>
              <p className="mt-1">
                {definition.apiReady
                  ? `Live ${definition.name} submit is enabled for matching vendors.`
                  : `Live ${definition.name} portal submit is still waiting on partner API access. Orders continue to email the PDF.`}
              </p>
              {info?.connection?.apiKeyHint ? (
                <p className="mt-1 text-muted-foreground">API key on file: {info.connection.apiKeyHint}</p>
              ) : null}
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            {definition.credentials.map((field) => {
              const value =
                field.key === "accountNumber"
                  ? accountNumber
                  : field.key === "branch"
                    ? branch
                    : field.key === "username"
                      ? username
                      : apiKey;
              const setValue =
                field.key === "accountNumber"
                  ? setAccountNumber
                  : field.key === "branch"
                    ? setBranch
                    : field.key === "username"
                      ? setUsername
                      : setApiKey;
              return (
                <div key={field.key} className={field.key === "apiKey" ? "sm:col-span-2" : undefined}>
                  <Label htmlFor={`supplier-${provider}-${field.key}`}>{field.label}</Label>
                  <Input
                    id={`supplier-${provider}-${field.key}`}
                    type={field.kind}
                    autoComplete="off"
                    value={value}
                    onChange={(event) => setValue(event.target.value)}
                    placeholder={
                      field.key === "apiKey" && linked
                        ? "Leave blank to keep the saved key"
                        : field.required
                          ? "Required"
                          : "Optional"
                    }
                    className="mt-1.5"
                  />
                  <p className="mt-1 text-xs text-muted-foreground">{field.help}</p>
                </div>
              );
            })}
          </div>

          <div>
            <Label htmlFor={`supplier-${provider}-notes`}>Internal notes</Label>
            <Textarea
              id={`supplier-${provider}-notes`}
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              placeholder="Who owns the account, branch preferences, escalation contacts…"
              className="mt-1.5 min-h-24"
            />
          </div>

          <div className="flex flex-wrap gap-2">
            <Button type="button" disabled={pending} onClick={() => void save()}>
              {linked ? "Save credentials" : "Save credentials"}
            </Button>
            {linked ? (
              <Button
                type="button"
                variant="outline"
                disabled={pending}
                onClick={() => void save({ disconnect: true })}
              >
                Disconnect
              </Button>
            ) : null}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
