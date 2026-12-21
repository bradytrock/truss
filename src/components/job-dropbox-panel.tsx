"use client";

import { useCallback, useEffect, useState } from "react";
import { Copy, FolderOpen, Link2Off, Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { dropboxConnectHref } from "@/lib/dropbox";
import { formatFileSize, formatRelative } from "@/lib/format";
import { jobRecordHref } from "@/lib/job-record";
import { useCrm } from "@/lib/crm-store";
import { cn } from "@/lib/utils";
import { confirmDialog } from "@/components/ui/confirm-dialog";

type Status = {
  configured?: boolean;
  linked?: boolean;
  email?: string;
  displayName?: string;
  migration?: string | null;
  error?: string;
};

type Entry = {
  id: string;
  name: string;
  tag: "file" | "folder";
  size: number;
  clientModified: string;
  access?: "full" | "traverse";
};

type FolderLink = {
  id: string;
  name: string;
  path: string;
  linkedByEmail: string;
  linkedAt: string;
};

type AuditEvent = {
  id: string;
  actor_name: string;
  dropbox_email: string;
  action: string;
  file_name: string;
  created_at: string;
};

type Crumb = { id: string | null; name: string; access?: "full" | "traverse" };

function eventText(event: AuditEvent) {
  if (event.action === "uploaded") return `uploaded ${event.file_name} to Dropbox`;
  if (event.action === "copied_to_files") return `copied ${event.file_name} onto Files`;
  if (event.action === "linked_folder") return `linked ${event.file_name || "a folder"}`;
  if (event.action === "unlinked_folder") return `unlinked ${event.file_name || "the folder"}`;
  return event.action;
}

export function JobDropboxPanel({ jobId, disabled }: { jobId: string; disabled?: boolean }) {
  const crm = useCrm();
  const [status, setStatus] = useState<Status | null>(null);
  const [folder, setFolder] = useState<FolderLink | null>(null);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [events, setEvents] = useState<AuditEvent[]>([]);
  const [cursor, setCursor] = useState("");
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [picking, setPicking] = useState(false);
  const [crumbs, setCrumbs] = useState<Crumb[]>([{ id: null, name: "Dropbox" }]);
  const [browse, setBrowse] = useState<Entry[]>([]);
  const [browseCursor, setBrowseCursor] = useState("");
  const [browseMore, setBrowseMore] = useState(false);
  const [fromFiles, setFromFiles] = useState(false);
  const [notice, setNotice] = useState("");
  const jobFiles = (crm.jobFiles ?? []).filter((file) => file.jobId === jobId);
  const impersonating = Boolean(crm.impersonatedStaff);
  const returnPath = jobRecordHref(jobId, { tab: "dropbox" });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [statusResponse, jobResponse] = await Promise.all([
        fetch("/api/dropbox/status"),
        fetch(`/api/dropbox/job?jobId=${encodeURIComponent(jobId)}`),
      ]);
      const statusJson = (await statusResponse.json()) as Status;
      const jobJson = (await jobResponse.json()) as {
        error?: string;
        folder?: FolderLink | null;
        entries?: Entry[];
        events?: AuditEvent[];
        cursor?: string;
        hasMore?: boolean;
      };
      setStatus(statusJson);
      if (!jobResponse.ok) {
        toast.error(jobJson.error || "Could not load this job's Dropbox folder.");
        return;
      }
      setNotice(statusJson.linked ? jobJson.error ?? "" : "");
      setFolder(jobJson.folder ?? null);
      setEntries(jobJson.entries ?? []);
      setEvents(jobJson.events ?? []);
      setCursor(jobJson.cursor ?? "");
      setHasMore(Boolean(jobJson.hasMore));
    } catch {
      toast.error("Could not reach Dropbox.");
    } finally {
      setLoading(false);
    }
  }, [jobId]);

  useEffect(() => {
    let cancelled = false;
    void Promise.all([
      fetch("/api/dropbox/status").then((response) => response.json()),
      fetch(`/api/dropbox/job?jobId=${encodeURIComponent(jobId)}`).then((response) => response.json()),
    ])
      .then(([statusJson, jobJson]: [Status, { error?: string; folder?: FolderLink | null; entries?: Entry[]; events?: AuditEvent[]; cursor?: string; hasMore?: boolean }]) => {
        if (cancelled) return;
        setStatus(statusJson);
        setNotice(statusJson.linked ? jobJson.error ?? "" : "");
        setFolder(jobJson.folder ?? null);
        setEntries(jobJson.entries ?? []);
        setEvents(jobJson.events ?? []);
        setCursor(jobJson.cursor ?? "");
        setHasMore(Boolean(jobJson.hasMore));
        setLoading(false);
      })
      .catch(() => {
        if (cancelled) return;
        toast.error("Could not reach Dropbox.");
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [jobId]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const flag = params.get("dropbox");
    if (!flag) return;
    if (flag === "connected") toast.success("Dropbox connected for your account.");
    else if (flag === "unconfigured") toast.error("Dropbox app keys are not set on this CRM yet.");
    else toast.error(params.get("reason") || "Dropbox did not connect.");
    params.delete("dropbox");
    params.delete("reason");
    const qs = params.toString();
    window.history.replaceState(null, "", qs ? `/jobs?${qs}` : "/jobs");
  }, []);

  async function openBrowse(nextCrumbs: Crumb[], pageCursor = "") {
    const current = nextCrumbs[nextCrumbs.length - 1];
    setBusy(true);
    try {
      const params = new URLSearchParams();
      if (current?.id) params.set("folderId", current.id);
      if (pageCursor) params.set("cursor", pageCursor);
      const response = await fetch(`/api/dropbox/browse?${params.toString()}`);
      const json = (await response.json()) as { error?: string; entries?: Entry[]; cursor?: string; hasMore?: boolean };
      if (!response.ok) {
        toast.error(json.error || "Could not open that Dropbox folder.");
        return;
      }
      setCrumbs(nextCrumbs);
      setBrowse((currentEntries) => (pageCursor ? [...currentEntries, ...(json.entries ?? [])] : json.entries ?? []));
      setBrowseCursor(json.cursor ?? "");
      setBrowseMore(Boolean(json.hasMore));
      setPicking(true);
    } finally {
      setBusy(false);
    }
  }

  async function linkCurrent() {
    const current = crumbs[crumbs.length - 1];
    if (!current?.id) return;
    setBusy(true);
    try {
      const response = await fetch("/api/dropbox/job", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jobId, folderId: current.id }),
      });
      const json = (await response.json()) as { error?: string };
      if (!response.ok) {
        toast.error(json.error || "Could not link that folder.");
        return;
      }
      toast.success("Dropbox folder linked. Files stay in Dropbox until you copy one onto Files.");
      setPicking(false);
      await load();
    } finally {
      setBusy(false);
    }
  }

  async function unlink() {
    if (!(await confirmDialog("Unlink this Dropbox folder from the job? Files stay in Dropbox and on the Files tab."))) return;
    setBusy(true);
    try {
      const response = await fetch("/api/dropbox/job", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jobId }),
      });
      const json = (await response.json()) as { error?: string };
      if (!response.ok) {
        toast.error(json.error || "Could not unlink that folder.");
        return;
      }
      toast.success("Dropbox folder unlinked.");
      await load();
    } finally {
      setBusy(false);
    }
  }

  async function upload(list: FileList | null) {
    const file = list?.[0];
    if (!file) return;
    const body = new FormData();
    body.set("jobId", jobId);
    body.set("file", file);
    await sendToDropbox(body, file.name);
  }

  async function sendJobFile(jobFileId: string, name: string) {
    const body = new FormData();
    body.set("jobId", jobId);
    body.set("jobFileId", jobFileId);
    await sendToDropbox(body, name);
    setFromFiles(false);
  }

  async function sendToDropbox(body: FormData, name: string) {
    setBusy(true);
    try {
      const response = await fetch("/api/dropbox/upload", { method: "POST", body });
      const json = (await response.json()) as { error?: string };
      if (!response.ok) {
        toast.error(json.error || "Could not upload to Dropbox.");
        return;
      }
      toast.success(`${name} is in the Dropbox folder. The Files tab was left as it was.`);
      await load();
    } finally {
      setBusy(false);
    }
  }

  async function copyToFiles(entry: Entry) {
    setBusy(true);
    try {
      const response = await fetch("/api/dropbox/copy", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jobId, fileId: entry.id }),
      });
      const json = (await response.json()) as { error?: string };
      if (!response.ok) {
        toast.error(json.error || "Could not copy that file onto the job.");
        return;
      }
      toast.success(`${entry.name} was copied onto the Files tab. The Dropbox file is still there.`);
      await crm.reload().catch(() => undefined);
      await load();
    } finally {
      setBusy(false);
    }
  }

  async function moreLinked() {
    if (!cursor) return;
    setBusy(true);
    try {
      const response = await fetch(`/api/dropbox/job?jobId=${encodeURIComponent(jobId)}&cursor=${encodeURIComponent(cursor)}`);
      const json = (await response.json()) as { error?: string; entries?: Entry[]; cursor?: string; hasMore?: boolean };
      if (!response.ok) {
        toast.error(json.error || "Could not load more files.");
        return;
      }
      setEntries((current) => [...current, ...(json.entries ?? [])]);
      setCursor(json.cursor ?? "");
      setHasMore(Boolean(json.hasMore));
    } finally {
      setBusy(false);
    }
  }

  const locked = disabled || impersonating || busy;

  return (
    <section className="rounded-[12px] border bg-card p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold">Dropbox</h3>
          <p className="mt-0.5 max-w-2xl text-xs text-muted-foreground">
            A separate folder for this job. Choosing a folder lists the team folders your Dropbox account can open.
            Uploads land only in Dropbox. Copy a file when you want it on the Files tab.
            Every action uses your own Dropbox login and is written to the audit list below.
          </p>
        </div>
        {status?.linked && folder ? (
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" variant="outline" className="bg-card" disabled={locked} onClick={() => setFromFiles(true)}>
              <Upload data-icon="inline-start" />
              From job files
            </Button>
            <label className={cn("inline-flex", locked && "pointer-events-none opacity-50")}>
              <input type="file" className="sr-only" disabled={locked} onChange={(event) => void upload(event.target.files)} />
              <span className="inline-flex h-7 items-center gap-1 rounded-[min(var(--radius-md),12px)] border border-border bg-card px-2.5 text-[0.8rem] font-medium">
                <Upload className="size-3.5" />
                Upload to Dropbox
              </span>
            </label>
            <Button type="button" size="sm" variant="outline" className="bg-card" disabled={locked} onClick={() => void unlink()}>
              <Link2Off data-icon="inline-start" />
              Unlink
            </Button>
          </div>
        ) : null}
      </div>

      {impersonating ? (
        <p className="mt-3 text-sm text-muted-foreground">
          Dropbox follows the person who is signed in. Stop viewing as someone else before connecting or moving files.
        </p>
      ) : null}

      {loading ? <p className="mt-4 text-sm text-muted-foreground">Loading Dropbox…</p> : null}

      {!loading && status?.migration ? (
        <p className="mt-4 text-sm text-muted-foreground">
          Dropbox storage is not in this database yet. Run <code>{status.migration}</code> in the SQL editor.
        </p>
      ) : null}

      {!loading && !status?.migration && status && !status.configured ? (
        <p className="mt-4 text-sm text-muted-foreground">
          Dropbox is not turned on for this CRM yet. An admin needs to add the Dropbox app keys.
        </p>
      ) : null}

      {!loading && status?.configured && !status.linked && !status.migration && !impersonating ? (
        <div className="mt-4">
          <Button nativeButton={false} size="sm" render={<a href={dropboxConnectHref(returnPath)} />}>
            Connect your Dropbox
          </Button>
          <p className="mt-2 text-xs text-muted-foreground">You sign in as yourself. Nobody else can use your Dropbox token.</p>
        </div>
      ) : null}

      {!loading && status?.linked && !folder && !picking ? (
        <div className="mt-4 space-y-2">
          <p className="text-sm">
            Connected as <span className="font-medium">{status.displayName || status.email}</span>
            {status.email ? <span className="text-muted-foreground"> · {status.email}</span> : null}
          </p>
          <Button type="button" size="sm" disabled={locked} onClick={() => void openBrowse([{ id: null, name: "Dropbox" }])}>
            <FolderOpen data-icon="inline-start" />
            Choose a folder
          </Button>
        </div>
      ) : null}

      {picking ? (
        <div className="mt-4 space-y-3">
          <div className="flex flex-wrap items-center gap-1 text-sm">
            {crumbs.map((crumb, index) => (
              <span key={`${crumb.id ?? "root"}-${index}`} className="inline-flex items-center gap-1">
                {index > 0 ? <span className="text-muted-foreground">/</span> : null}
                <button
                  type="button"
                  className="hover:underline"
                  onClick={() => void openBrowse(crumbs.slice(0, index + 1))}
                >
                  {crumb.name}
                </button>
              </span>
            ))}
          </div>
          <ul className="divide-y rounded-lg border">
            {browse.length === 0 ? <li className="px-3 py-4 text-sm text-muted-foreground">This folder is empty.</li> : null}
            {browse.map((entry) => (
              <li key={entry.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                {entry.tag === "folder" ? (
                  <button
                    type="button"
                    className="min-w-0 truncate text-left hover:underline"
                    onClick={() => void openBrowse([...crumbs, { id: entry.id, name: entry.name, access: entry.access }])}
                  >
                    {entry.name}
                  </button>
                ) : (
                  <span className="min-w-0 truncate text-muted-foreground">{entry.name}</span>
                )}
                {entry.tag === "file" ? <span className="shrink-0 text-xs text-muted-foreground">{formatFileSize(entry.size)}</span> : null}
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              disabled={locked || !crumbs[crumbs.length - 1]?.id || crumbs[crumbs.length - 1]?.access === "traverse"}
              onClick={() => void linkCurrent()}
            >
              Use this folder
            </Button>
            {crumbs[crumbs.length - 1]?.access === "traverse" ? (
              <p className="w-full text-xs text-muted-foreground">
                You can open this folder to reach one you have access to. It cannot be the job folder.
              </p>
            ) : null}
            <Button type="button" size="sm" variant="outline" onClick={() => setPicking(false)}>
              Cancel
            </Button>
            {browseMore ? (
              <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void openBrowse(crumbs, browseCursor)}>
                Show more
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}

      {!loading && folder && !picking ? (
        <div className="mt-4 space-y-3">
          <p className="text-sm">
            <span className="font-medium">{folder.name}</span>
            <span className="text-muted-foreground"> · {folder.path}</span>
          </p>
          <p className="text-xs text-muted-foreground">
            Linked {formatRelative(folder.linkedAt)}
            {folder.linkedByEmail ? ` by ${folder.linkedByEmail}` : ""}.
            {status?.linked ? ` You are browsing with ${status.email || "your Dropbox"}.` : " Connect your Dropbox to open it."}
          </p>
          {notice ? <p className="text-sm text-muted-foreground">{notice}</p> : null}
          {status?.linked ? (
          <ul className="divide-y rounded-lg border">
            {entries.length === 0 && !notice ? <li className="px-3 py-4 text-sm text-muted-foreground">This Dropbox folder has no files yet.</li> : null}
            {entries.map((entry) => (
              <li key={entry.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                <span className="min-w-0 truncate">{entry.name}</span>
                {entry.tag === "file" ? (
                  <span className="flex shrink-0 items-center gap-2">
                    <span className="text-xs text-muted-foreground">{formatFileSize(entry.size)}</span>
                    <Button type="button" size="xs" variant="outline" disabled={locked} onClick={() => void copyToFiles(entry)}>
                      <Copy data-icon="inline-start" />
                      Copy to Files
                    </Button>
                  </span>
                ) : (
                  <span className="text-xs text-muted-foreground">Folder</span>
                )}
              </li>
            ))}
          </ul>
          ) : null}
          {status?.linked && hasMore ? (
            <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void moreLinked()}>
              Show more
            </Button>
          ) : null}
          {status?.linked ? (
            <Button type="button" size="sm" variant="ghost" disabled={locked} onClick={() => void openBrowse([{ id: null, name: "Dropbox" }])}>
              Choose a different folder
            </Button>
          ) : null}
        </div>
      ) : null}

      {fromFiles ? (
        <div className="mt-4 rounded-lg border p-3">
          <p className="text-sm font-medium">Send a Files-tab copy into Dropbox</p>
          <p className="mt-1 text-xs text-muted-foreground">The original stays on Files. Dropbox gets its own copy.</p>
          <ul className="mt-2 divide-y">
            {jobFiles.length === 0 ? <li className="py-2 text-sm text-muted-foreground">This job has no CRM files yet.</li> : null}
            {jobFiles.map((file) => (
              <li key={file.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                <span className="min-w-0 truncate">{file.name}</span>
                <Button type="button" size="xs" variant="outline" disabled={locked} onClick={() => void sendJobFile(file.id, file.name)}>
                  Send
                </Button>
              </li>
            ))}
          </ul>
          <Button type="button" size="sm" variant="ghost" className="mt-1" onClick={() => setFromFiles(false)}>
            Close
          </Button>
        </div>
      ) : null}

      {events.length > 0 ? (
        <div className="mt-5">
          <h4 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">Audit</h4>
          <ul className="mt-2 space-y-1 text-sm">
            {events.map((event) => (
              <li key={event.id} className="text-muted-foreground">
                <span className="text-foreground">{event.actor_name || "Someone"}</span>
                {event.dropbox_email ? ` (${event.dropbox_email}) ` : " "}
                {eventText(event)}
                <span> · {formatRelative(event.created_at)}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}
