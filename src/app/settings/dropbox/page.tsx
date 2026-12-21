"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { EmptyState, LoadingScreen } from "@/components/page-chrome";
import { SettingsPageHeader } from "@/components/settings-chrome";
import { dropboxConnectHref } from "@/lib/dropbox";
import { useCrm } from "@/lib/crm-store";
import { confirmDialog } from "@/components/ui/confirm-dialog";

type Status = {
  configured?: boolean;
  linked?: boolean;
  email?: string;
  displayName?: string;
  linkedAt?: string | null;
  migration?: string | null;
  error?: string;
};

export default function DropboxSettingsPage() {
  const crm = useCrm();
  const [status, setStatus] = useState<Status | null>(null);
  const [pending, setPending] = useState(false);

  async function refresh() {
    const response = await fetch("/api/dropbox/status");
    const json = (await response.json()) as Status;
    setStatus(json);
  }

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const flag = params.get("dropbox");
    if (flag === "connected") toast.success("Dropbox connected for your account.");
    else if (flag === "unconfigured") toast.error("Dropbox app keys are not set on this CRM yet.");
    else if (flag === "error") toast.error(params.get("reason") || "Dropbox did not connect.");
    if (flag) {
      window.history.replaceState(null, "", "/settings/dropbox");
    }
    let cancelled = false;
    void fetch("/api/dropbox/status")
      .then((response) => response.json())
      .then((json: Status) => {
        if (!cancelled) setStatus(json);
      })
      .catch(() => {
        if (!cancelled) setStatus({ configured: false, linked: false });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function disconnect() {
    if (!(await confirmDialog("Disconnect your Dropbox from Truss? Job folder links stay, and the next person still uses their own login."))) return;
    setPending(true);
    try {
      const response = await fetch("/api/dropbox/disconnect", { method: "POST" });
      const json = (await response.json()) as { error?: string };
      if (!response.ok) {
        toast.error(json.error || "Could not disconnect Dropbox.");
        return;
      }
      toast.success("Dropbox disconnected.");
      await refresh();
    } finally {
      setPending(false);
    }
  }

  if (!crm.hydrated) return <LoadingScreen />;
  if (!crm.viewer) {
    return <EmptyState title="Sign in to connect Dropbox" description="Each person connects their own Dropbox account." />;
  }

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <SettingsPageHeader
        eyebrow="You"
        title="Dropbox"
        description="Connect the Dropbox account that is yours. Job folders stay off the Files tab. Uploads and copies are recorded with your name and Dropbox email."
      />
      {crm.impersonatedStaff ? (
        <p className="text-sm text-muted-foreground">
          You are viewing someone else’s seat. Dropbox connects to the person who is signed in, so stop viewing as them before connecting.
        </p>
      ) : null}
      {!status ? <p className="text-sm text-muted-foreground">Checking Dropbox…</p> : null}
      {status?.migration ? (
        <p className="text-sm text-muted-foreground">
          The Dropbox tables are not in this database yet. Run <code>{status.migration}</code> in the SQL editor.
        </p>
      ) : null}
      {status && !status.migration && !status.configured ? (
        <p className="text-sm text-muted-foreground">
          Dropbox is not turned on for this CRM yet. An admin needs to add the Dropbox app keys on the host.
        </p>
      ) : null}
      {status?.configured && !status.linked && !status.migration && !crm.impersonatedStaff ? (
        <Button nativeButton={false} render={<a href={dropboxConnectHref("/settings/dropbox")} />}>
          Connect your Dropbox
        </Button>
      ) : null}
      {status?.linked ? (
        <div className="space-y-3 rounded-xl border bg-white p-4">
          <p className="text-sm">
            Connected as <span className="font-medium">{status.displayName || status.email}</span>
          </p>
          {status.email ? <p className="text-sm text-muted-foreground">{status.email}</p> : null}
          <Button type="button" variant="outline" disabled={pending} onClick={() => void disconnect()}>
            Disconnect
          </Button>
        </div>
      ) : null}
      {status?.error ? <p className="text-sm text-destructive">{status.error}</p> : null}
    </div>
  );
}
