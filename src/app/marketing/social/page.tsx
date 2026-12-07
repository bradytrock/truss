"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { toast } from "sonner";
import { SuiteCard, StatCard, SuitePage, SuiteTitle, ToneBadge, PhotoWell } from "@/components/marketing/suite-ui";
import { Button } from "@/components/ui/button";
import type { SocialAccountRow, SocialPostRow } from "@/lib/marketing/social-server";
import type { SocialIntegrationNeed } from "@/lib/marketing/social-config";

type SocialStatusPayload = {
  metaConfigured?: boolean;
  googleConfigured?: boolean;
  accounts?: SocialAccountRow[];
  posts?: SocialPostRow[];
  needs?: SocialIntegrationNeed[];
  schemaReady?: boolean;
  schemaError?: string;
  error?: string;
};

function applySocialStatus(
  payload: SocialStatusPayload,
  setters: {
    setMetaConfigured: (value: boolean) => void;
    setGoogleConfigured: (value: boolean) => void;
    setAccounts: (value: SocialAccountRow[]) => void;
    setPosts: (value: SocialPostRow[]) => void;
    setNeeds: (value: SocialIntegrationNeed[]) => void;
    setSchemaReady: (value: boolean) => void;
  },
) {
  setters.setMetaConfigured(Boolean(payload.metaConfigured));
  setters.setGoogleConfigured(Boolean(payload.googleConfigured));
  setters.setAccounts(payload.accounts ?? []);
  setters.setPosts(payload.posts ?? []);
  setters.setNeeds(payload.needs ?? []);
  setters.setSchemaReady(payload.schemaReady !== false);
}

function SocialPageInner() {
  const params = useSearchParams();
  const [loading, setLoading] = useState(true);
  const [metaConfigured, setMetaConfigured] = useState(false);
  const [googleConfigured, setGoogleConfigured] = useState(false);
  const [accounts, setAccounts] = useState<SocialAccountRow[]>([]);
  const [posts, setPosts] = useState<SocialPostRow[]>([]);
  const [needs, setNeeds] = useState<SocialIntegrationNeed[]>([]);
  const [schemaReady, setSchemaReady] = useState(true);
  const [busyId, setBusyId] = useState("");

  async function reload() {
    setLoading(true);
    try {
      const response = await fetch("/api/marketing/social/status");
      const payload = (await response.json()) as SocialStatusPayload;
      if (!response.ok) throw new Error(payload.error || "Could not load social.");
      applySocialStatus(payload, {
        setMetaConfigured,
        setGoogleConfigured,
        setAccounts,
        setPosts,
        setNeeds,
        setSchemaReady,
      });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not load social.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let cancelled = false;
    void fetch("/api/marketing/social/status")
      .then((response) => response.json())
      .then((payload: SocialStatusPayload) => {
        if (cancelled) return;
        applySocialStatus(payload, {
          setMetaConfigured,
          setGoogleConfigured,
          setAccounts,
          setPosts,
          setNeeds,
          setSchemaReady,
        });
        setLoading(false);
      })
      .catch(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (params.get("meta") === "connected") toast.success("Meta accounts connected");
    if (params.get("google") === "connected") toast.success("Google Business Profile connected");
    if (params.get("meta") === "error") toast.error(params.get("reason") || "Meta connect failed");
    if (params.get("google") === "error") toast.error(params.get("reason") || "Google connect failed");
  }, [params]);

  const facebookOn = accounts.some((account) => account.channel === "facebook" && account.linked);
  const instagramOn = accounts.some((account) => account.channel === "instagram" && account.linked);
  const googleOn = accounts.some((account) => account.channel === "google" && account.linked);
  const drafts = posts.filter((post) => post.status !== "posted");
  const scheduled = posts.filter((post) => post.status === "scheduled");
  const showSetup = !metaConfigured || !googleConfigured || !schemaReady;

  async function approve(post: SocialPostRow) {
    setBusyId(post.id);
    try {
      const scheduledFor = post.scheduledFor || new Date(new Date().getTime() + 5 * 60_000).toISOString();
      const response = await fetch("/api/marketing/social/posts", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          id: post.id,
          title: post.title,
          body: post.body,
          channels: post.channels,
          photoUrls: post.photoUrls,
          jobId: post.jobId,
          materialId: post.materialId,
          status: "scheduled",
          scheduledFor,
        }),
      });
      const payload = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(payload.error || "Could not schedule.");
      toast.success("Scheduled. Cron publishes when due, or publish now.");
      await reload();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not schedule.");
    } finally {
      setBusyId("");
    }
  }

  async function publishNow(post: SocialPostRow) {
    setBusyId(post.id);
    try {
      const response = await fetch("/api/marketing/social/posts", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "publish", id: post.id, force: true }),
      });
      const payload = (await response.json()) as { error?: string; ok?: boolean };
      if (!response.ok) throw new Error(payload.error || "Publish failed.");
      toast.success(payload.ok ? "Published" : payload.error || "Publish finished with errors");
      await reload();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Publish failed.");
    } finally {
      setBusyId("");
    }
  }

  async function disconnect(accountId: string) {
    setBusyId(accountId);
    try {
      const response = await fetch("/api/marketing/social/disconnect", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ accountId }),
      });
      const payload = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(payload.error || "Could not disconnect.");
      toast.success("Disconnected");
      await reload();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not disconnect.");
    } finally {
      setBusyId("");
    }
  }

  return (
    <SuitePage>
      <SuiteTitle
        title="Social"
        description="Draft from job photos, approve, schedule, and publish to Facebook, Instagram, and Google Business Profile."
        action={
          <div className="flex flex-wrap gap-2">
            <Button nativeButton={false} variant="outline" render={<Link href="/marketing/social/compose" />}>
              Create post
            </Button>
          </div>
        }
      />

      {showSetup ? (
        <SuiteCard className="space-y-3 p-4">
          <h2 className="font-medium">Connect publishing before posts go live</h2>
          <p className="text-sm text-[#6f6a64]">
            Drafts and schedules save either way. Publishing needs host credentials and a connected Page / listing.
          </p>
          {!schemaReady ? (
            <p className="text-sm text-amber-800">
              Apply migration <code>20261207216000_marketing_social_drips.sql</code> so posts and OAuth tokens persist.
            </p>
          ) : null}
          <ul className="space-y-2 text-sm">
            {needs.map((need) => (
              <li key={need.key} className="rounded-lg bg-[#f6f4f1] px-3 py-2">
                <span className="font-medium">{need.label}</span>
                <span className="mt-0.5 block text-[#6f6a64]">{need.detail.replaceAll("{origin}", typeof window !== "undefined" ? window.location.origin : "https://crmtrock.com")}</span>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap gap-2 pt-1">
            {metaConfigured ? (
              // Full-document OAuth redirect (API route, not a page soft-nav).
              // eslint-disable-next-line @next/next/no-html-link-for-pages -- OAuth must hard-navigate
              <a
                href="/api/marketing/social/meta/connect"
                className="inline-flex h-8 items-center rounded-md bg-primary px-3 text-sm text-primary-foreground"
              >
                Connect Meta
              </a>
            ) : (
              <Button type="button" size="sm" disabled>
                Connect Meta
              </Button>
            )}
            {googleConfigured ? (
              // eslint-disable-next-line @next/next/no-html-link-for-pages -- OAuth must hard-navigate
              <a
                href="/api/marketing/social/google/connect"
                className="inline-flex h-8 items-center rounded-md border px-3 text-sm"
              >
                Connect Google Business
              </a>
            ) : (
              <Button type="button" size="sm" variant="outline" disabled>
                Connect Google Business
              </Button>
            )}
          </div>
        </SuiteCard>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { name: "Instagram", on: instagramOn, ready: metaConfigured },
          { name: "Facebook", on: facebookOn, ready: metaConfigured },
          { name: "Google Business Profile", on: googleOn, ready: googleConfigured },
        ].map((account) => (
          <SuiteCard key={account.name} className="p-3">
            <p className="font-medium">{account.name}</p>
            <p className={`text-xs ${account.on ? "text-emerald-700" : "text-[#8a8680]"}`}>
              {account.on ? "Connected" : account.ready ? "Not connected" : "Host credentials missing"}
            </p>
          </SuiteCard>
        ))}
        <SuiteCard className="p-3">
          <p className="font-medium">Linked accounts</p>
          <p className="text-xs text-[#8a8680]">{accounts.length} ready to publish</p>
        </SuiteCard>
      </div>

      {accounts.length > 0 ? (
        <SuiteCard className="divide-y">
          {accounts.map((account) => (
            <div key={account.id} className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
              <div className="min-w-0 flex-1">
                <p className="font-medium capitalize">{account.channel}</p>
                <p className="text-xs text-[#8a8680]">{account.externalAccountName || account.externalAccountId}</p>
              </div>
              <Button type="button" size="sm" variant="outline" disabled={busyId === account.id} onClick={() => void disconnect(account.id)}>
                Disconnect
              </Button>
            </div>
          ))}
        </SuiteCard>
      ) : null}

      <div className="flex items-end justify-between">
        <h2 className="font-heading text-2xl font-medium">Queue</h2>
        <span className="text-xs text-[#8a8680]">{loading ? "Loading…" : `${drafts.length} open`}</span>
      </div>
      <p className="text-sm text-[#6f6a64]">Nothing publishes until someone approves it — then schedule or publish now.</p>
      {drafts.length === 0 ? (
        <SuiteCard className="p-6 text-sm text-[#6f6a64]">
          No drafts yet. Start from a finished job and schedule across connected accounts.
          <div className="mt-3">
            <Button nativeButton={false} render={<Link href="/marketing/social/compose" />}>Draft a post</Button>
          </div>
        </SuiteCard>
      ) : (
        <div className="grid gap-3 md:grid-cols-3">
          {drafts.map((post) => (
            <SuiteCard key={post.id} className="p-3">
              <ToneBadge tone={post.channels.includes("instagram") ? "ink" : "red"}>
                {post.channels.join(" · ") || "social"}
              </ToneBadge>
              {post.photoUrls[0] ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={post.photoUrls[0]} alt="" className="mt-2 h-36 w-full rounded object-cover" />
              ) : (
                <PhotoWell className="mt-2 h-36" />
              )}
              <p className="mt-2 font-medium">{post.title}</p>
              <p className="line-clamp-3 text-sm text-[#6f6a64]">{post.body}</p>
              <p className="mt-2 text-[11px] tracking-wide text-[#8a8680] uppercase">{post.status}</p>
              {post.error ? <p className="mt-1 text-xs text-amber-800">{post.error}</p> : null}
              <div className="mt-3 flex flex-wrap gap-2">
                {post.status !== "scheduled" ? (
                  <Button type="button" size="sm" disabled={busyId === post.id} onClick={() => void approve(post)}>
                    Approve
                  </Button>
                ) : null}
                <Button type="button" size="sm" variant="outline" disabled={busyId === post.id} onClick={() => void publishNow(post)}>
                  Publish now
                </Button>
                <Button nativeButton={false} size="sm" variant="outline" render={<Link href={`/marketing/social/compose?post=${post.id}`} />}>
                  Edit
                </Button>
              </div>
            </SuiteCard>
          ))}
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-3">
        <StatCard label="Posts" value={String(posts.length)} hint="Saved on the company" />
        <StatCard label="Scheduled" value={String(scheduled.length)} hint="Waiting for cron or Publish now" />
        <StatCard label="Channels ready" value={String([facebookOn, instagramOn, googleOn].filter(Boolean).length)} hint="OAuth-linked accounts" />
      </div>
    </SuitePage>
  );
}

export default function MarketingSocialPage() {
  return (
    <Suspense fallback={<SuitePage>Loading social…</SuitePage>}>
      <SocialPageInner />
    </Suspense>
  );
}
