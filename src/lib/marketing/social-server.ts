import { appOrigin } from "@/lib/app-origin";
import { isGoogleOAuthConfigured } from "@/lib/google-calendar";
import { googleEmailForToken } from "@/lib/google-gmail";
import {
  createGoogleLocalPost,
  listGoogleBusinessAccounts,
  listGoogleBusinessLocations,
  refreshGoogleBusinessToken,
} from "@/lib/marketing/google-business";
import {
  listMetaPages,
  publishFacebookPagePost,
  publishInstagramMedia,
  type MetaPageAccount,
} from "@/lib/marketing/meta-graph";
import { marketingDb } from "@/lib/marketing/db";
import { isMetaConfigured, socialConfigStatus } from "@/lib/marketing/social-config";
import type { MarketingSocialStatus } from "@/lib/marketing/types";
import { loadProfileCompany } from "@/lib/eagleview-server";
import { createAnonClient } from "@/lib/supabase/anon";
import { createClient } from "@/lib/supabase/server";

export type SocialChannel = "facebook" | "instagram" | "google";

export type SocialAccountRow = {
  id: string;
  provider: "meta" | "google_business";
  channel: SocialChannel;
  externalAccountId: string;
  externalAccountName: string;
  metaPageId: string;
  instagramBusinessId: string;
  googleAccountName: string;
  googleLocationName: string;
  linked: boolean;
  linkedAt: string | null;
};

export type SocialPostRow = {
  id: string;
  title: string;
  body: string;
  channels: SocialChannel[];
  photoUrls: string[];
  jobId: string | null;
  materialId: string | null;
  status: MarketingSocialStatus | "publishing" | "failed";
  scheduledFor: string;
  postedAt: string | null;
  error: string;
  publishResults: Array<{ channel: SocialChannel; ok: boolean; id?: string; error?: string; mocked?: boolean }>;
  createdByName: string;
  createdAt: string;
  updatedAt: string;
};

export type PublishResult = {
  channel: SocialChannel;
  ok: boolean;
  id?: string;
  error?: string;
  mocked?: boolean;
};

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string");
}

function asChannels(value: unknown): SocialChannel[] {
  return asStringArray(value).filter((item): item is SocialChannel =>
    item === "facebook" || item === "instagram" || item === "google",
  );
}

function mapAccount(row: Record<string, unknown>): SocialAccountRow {
  return {
    id: String(row.id),
    provider: row.provider === "google_business" ? "google_business" : "meta",
    channel: (row.channel as SocialChannel) || "facebook",
    externalAccountId: String(row.external_account_id ?? ""),
    externalAccountName: String(row.external_account_name ?? ""),
    metaPageId: String(row.meta_page_id ?? ""),
    instagramBusinessId: String(row.instagram_business_id ?? ""),
    googleAccountName: String(row.google_account_name ?? ""),
    googleLocationName: String(row.google_location_name ?? ""),
    linked: Boolean(row.linked),
    linkedAt: row.linked_at ? String(row.linked_at) : null,
  };
}

function mapPost(row: Record<string, unknown>): SocialPostRow {
  const results = Array.isArray(row.publish_results) ? row.publish_results : [];
  return {
    id: String(row.id),
    title: String(row.title ?? ""),
    body: String(row.body ?? ""),
    channels: asChannels(row.channels),
    photoUrls: asStringArray(row.photo_urls),
    jobId: row.job_id ? String(row.job_id) : null,
    materialId: row.material_id ? String(row.material_id) : null,
    status: (row.status as SocialPostRow["status"]) || "idea",
    scheduledFor: row.scheduled_for ? String(row.scheduled_for) : "",
    postedAt: row.posted_at ? String(row.posted_at) : null,
    error: String(row.error ?? ""),
    publishResults: results
      .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === "object")
      .map((item) => ({
        channel: (item.channel as SocialChannel) || "facebook",
        ok: Boolean(item.ok),
        id: typeof item.id === "string" ? item.id : undefined,
        error: typeof item.error === "string" ? item.error : undefined,
        mocked: Boolean(item.mocked),
      })),
    createdByName: String(row.created_by_name ?? ""),
    createdAt: String(row.created_at ?? ""),
    updatedAt: String(row.updated_at ?? ""),
  };
}

export async function marketingSocialAuth() {
  const raw = await createClient();
  const supabase = marketingDb(raw);
  const { profile, error } = await loadProfileCompany(raw);
  if (!profile?.company_id) {
    return { supabase, error: error || "Sign in to continue.", status: 401 as const };
  }
  return { supabase, profile, error: null, status: 200 as const };
}

export async function getSocialStatus() {
  const auth = await marketingSocialAuth();
  if (!auth.profile) return { error: auth.error, status: auth.status };
  const config = socialConfigStatus(isGoogleOAuthConfigured());
  const { data, error } = await auth.supabase
    .from("marketing_social_accounts")
    .select("*")
    .eq("company_id", auth.profile.company_id)
    .eq("linked", true)
    .order("created_at", { ascending: true });
  if (error) {
    return {
      status: 200 as const,
      ...config,
      accounts: [] as SocialAccountRow[],
      schemaReady: !/relation|does not exist|schema cache/i.test(error.message),
      schemaError: error.message,
    };
  }
  return {
    status: 200 as const,
    ...config,
    accounts: ((data ?? []) as Record<string, unknown>[]).map((row) => mapAccount(row)),
    schemaReady: true,
  };
}

export async function listSocialPosts() {
  const auth = await marketingSocialAuth();
  if (!auth.profile) return { error: auth.error, status: auth.status };
  const { data, error } = await auth.supabase
    .from("marketing_social_posts")
    .select("*")
    .eq("company_id", auth.profile.company_id)
    .order("created_at", { ascending: false })
    .limit(80);
  if (error) {
    return {
      status: 200 as const,
      posts: [] as SocialPostRow[],
      schemaReady: !/relation|does not exist|schema cache/i.test(error.message),
      schemaError: error.message,
    };
  }
  return {
    status: 200 as const,
    posts: ((data ?? []) as Record<string, unknown>[]).map((row) => mapPost(row)),
    schemaReady: true,
  };
}

export async function upsertSocialPost(input: {
  id: string;
  title: string;
  body: string;
  channels: SocialChannel[];
  photoUrls?: string[];
  jobId?: string | null;
  materialId?: string | null;
  status: SocialPostRow["status"];
  scheduledFor?: string;
}) {
  const auth = await marketingSocialAuth();
  if (!auth.profile) return { error: auth.error, status: auth.status };
  const channels = input.channels.length ? input.channels : (["instagram"] as SocialChannel[]);
  const scheduledFor =
    input.status === "scheduled" || input.status === "publishing"
      ? input.scheduledFor || new Date().toISOString()
      : input.scheduledFor || null;
  const row = {
    id: input.id,
    company_id: auth.profile.company_id,
    title: input.title.trim() || "Social post",
    body: input.body.trim(),
    channels,
    photo_urls: input.photoUrls ?? [],
    job_id: input.jobId || null,
    material_id: input.materialId || null,
    status: input.status === "publishing" ? "scheduled" : input.status,
    scheduled_for: scheduledFor,
    created_by_staff_id: auth.profile.staff_id,
    created_by_name: auth.profile.full_name || "",
    updated_at: new Date().toISOString(),
  };
  const { data, error } = await auth.supabase
    .from("marketing_social_posts")
    .upsert(row, { onConflict: "id" })
    .select("*")
    .maybeSingle();
  if (error) {
    return {
      error: /relation|does not exist|schema cache/i.test(error.message)
        ? "Apply the marketing social migration before saving posts to the server."
        : error.message,
      status: 400 as const,
    };
  }
  return { status: 200 as const, post: mapPost((data ?? row) as Record<string, unknown>) };
}

async function loadAccountCredentials(
  supabase: ReturnType<typeof marketingDb>,
  accountId: string,
) {
  const { data, error } = await supabase.rpc("marketing_social_credentials", {
    p_account_id: accountId,
  });
  if (error) throw new Error(error.message);
  const row = Array.isArray(data) ? data[0] : data;
  if (!row) throw new Error("That social account is not linked.");
  return row as {
    account_id: string;
    refresh_token: string;
    access_token: string;
    token_expires_at: string | null;
    provider: string;
    channel: string;
    meta_page_id: string;
    instagram_business_id: string;
    google_account_name: string;
    google_location_name: string;
  };
}

async function ensureGoogleAccessToken(
  supabase: ReturnType<typeof marketingDb>,
  accountId: string,
  creds: Awaited<ReturnType<typeof loadAccountCredentials>>,
) {
  const expiresAt = creds.token_expires_at ? Date.parse(creds.token_expires_at) : 0;
  if (creds.access_token && expiresAt > Date.now() + 60_000) {
    return creds.access_token;
  }
  if (!creds.refresh_token) {
    throw new Error("Reconnect Google Business Profile — the refresh token is missing.");
  }
  const refreshed = await refreshGoogleBusinessToken(creds.refresh_token);
  const accessToken = refreshed.access_token ?? "";
  if (!accessToken) throw new Error("Google did not refresh the access token.");
  const nextExpires = new Date(Date.now() + (refreshed.expires_in ?? 3600) * 1000).toISOString();
  await supabase.rpc("save_marketing_social_tokens", {
    p_account_id: accountId,
    p_refresh_token: creds.refresh_token,
    p_access_token: accessToken,
    p_token_expires_at: nextExpires,
  });
  return accessToken;
}

export async function saveMetaConnection(input: {
  userAccessToken: string;
  expiresIn?: number;
  page?: MetaPageAccount | null;
  forInstagram?: boolean;
}) {
  const auth = await marketingSocialAuth();
  if (!auth.profile) return { error: auth.error, status: auth.status };
  if (!isMetaConfigured()) {
    return { error: "Meta App ID and App Secret are not configured on the host.", status: 400 as const };
  }
  const pages = input.page ? [input.page] : await listMetaPages(input.userAccessToken);
  if (!pages.length) {
    return { error: "No Facebook Pages were returned for that Meta login.", status: 400 as const };
  }

  const saved: SocialAccountRow[] = [];
  for (const page of pages) {
    const pageToken = page.access_token || input.userAccessToken;
    const expiresAt = new Date(Date.now() + (input.expiresIn ?? 60 * 60 * 24 * 60) * 1000).toISOString();

    const { data: fbAccount, error: fbError } = await auth.supabase
      .from("marketing_social_accounts")
      .upsert(
        {
          company_id: auth.profile.company_id,
          provider: "meta",
          channel: "facebook",
          external_account_id: page.id,
          external_account_name: page.name,
          meta_page_id: page.id,
          instagram_business_id: page.instagram_business_account?.id || "",
          linked: true,
          linked_at: new Date().toISOString(),
        },
        { onConflict: "company_id,provider,channel,external_account_id" },
      )
      .select("*")
      .maybeSingle();
    if (fbError || !fbAccount) {
      return { error: fbError?.message || "Could not save the Facebook Page.", status: 400 as const };
    }
    await auth.supabase.rpc("save_marketing_social_tokens", {
      p_account_id: fbAccount.id,
      p_refresh_token: "",
      p_access_token: pageToken,
      p_token_expires_at: expiresAt,
    });
    saved.push(mapAccount(fbAccount as Record<string, unknown>));

    if (page.instagram_business_account?.id) {
      const { data: igAccount, error: igError } = await auth.supabase
        .from("marketing_social_accounts")
        .upsert(
          {
            company_id: auth.profile.company_id,
            provider: "meta",
            channel: "instagram",
            external_account_id: page.instagram_business_account.id,
            external_account_name: `${page.name} Instagram`,
            meta_page_id: page.id,
            instagram_business_id: page.instagram_business_account.id,
            linked: true,
            linked_at: new Date().toISOString(),
          },
          { onConflict: "company_id,provider,channel,external_account_id" },
        )
        .select("*")
        .maybeSingle();
      if (!igError && igAccount) {
        await auth.supabase.rpc("save_marketing_social_tokens", {
          p_account_id: igAccount.id,
          p_refresh_token: "",
          p_access_token: pageToken,
          p_token_expires_at: expiresAt,
        });
        saved.push(mapAccount(igAccount as Record<string, unknown>));
      }
    }
  }

  return { status: 200 as const, accounts: saved };
}

export async function saveGoogleBusinessConnection(input: {
  accessToken: string;
  refreshToken: string;
  expiresIn?: number;
  accountName?: string;
  locationName?: string;
  locationTitle?: string;
}) {
  const auth = await marketingSocialAuth();
  if (!auth.profile) return { error: auth.error, status: auth.status };
  if (!isGoogleOAuthConfigured()) {
    return { error: "Google OAuth is not configured on the host.", status: 400 as const };
  }

  let accountName = input.accountName || "";
  let locationName = input.locationName || "";
  let locationTitle = input.locationTitle || "";

  if (!accountName || !locationName) {
    const accounts = await listGoogleBusinessAccounts(input.accessToken);
    accountName = accountName || accounts[0]?.name || "";
    if (!accountName) {
      return { error: "No Google Business Profile accounts were returned.", status: 400 as const };
    }
    const locations = await listGoogleBusinessLocations(input.accessToken, accountName);
    locationName = locationName || locations[0]?.name || "";
    locationTitle = locationTitle || locations[0]?.title || locationName;
    if (!locationName) {
      return { error: "No Google Business locations were returned for that account.", status: 400 as const };
    }
  }

  const email = await googleEmailForToken(input.accessToken).catch(() => "");
  const { data: account, error } = await auth.supabase
    .from("marketing_social_accounts")
    .upsert(
      {
        company_id: auth.profile.company_id,
        provider: "google_business",
        channel: "google",
        external_account_id: locationName,
        external_account_name: locationTitle || email || "Google Business Profile",
        google_account_name: accountName,
        google_location_name: locationName,
        linked: true,
        linked_at: new Date().toISOString(),
      },
      { onConflict: "company_id,provider,channel,external_account_id" },
    )
    .select("*")
    .maybeSingle();
  if (error || !account) {
    return { error: error?.message || "Could not save the Google Business location.", status: 400 as const };
  }

  await auth.supabase.rpc("save_marketing_social_tokens", {
    p_account_id: account.id,
    p_refresh_token: input.refreshToken,
    p_access_token: input.accessToken,
    p_token_expires_at: new Date(Date.now() + (input.expiresIn ?? 3600) * 1000).toISOString(),
  });

  return { status: 200 as const, account: mapAccount(account as Record<string, unknown>) };
}

export async function disconnectSocialAccount(accountId: string) {
  const auth = await marketingSocialAuth();
  if (!auth.profile) return { error: auth.error, status: auth.status };
  const { error } = await auth.supabase
    .from("marketing_social_accounts")
    .update({ linked: false })
    .eq("id", accountId)
    .eq("company_id", auth.profile.company_id);
  if (error) return { error: error.message, status: 400 as const };
  return { status: 200 as const, ok: true };
}

async function publishToChannel(input: {
  supabase: ReturnType<typeof marketingDb>;
  account: SocialAccountRow;
  channel: SocialChannel;
  body: string;
  photoUrl?: string;
}): Promise<PublishResult> {
  const creds = await loadAccountCredentials(input.supabase, input.account.id);

  if (input.channel === "facebook") {
    if (!creds.meta_page_id || !creds.access_token) {
      return { channel: "facebook", ok: false, error: "Facebook Page token is missing. Reconnect Meta." };
    }
    const result = await publishFacebookPagePost({
      pageId: creds.meta_page_id,
      pageAccessToken: creds.access_token,
      message: input.body,
      imageUrl: input.photoUrl,
    });
    return { channel: "facebook", ok: true, id: result.id };
  }

  if (input.channel === "instagram") {
    if (!creds.instagram_business_id || !creds.access_token) {
      return { channel: "instagram", ok: false, error: "Instagram Business account is missing. Reconnect Meta." };
    }
    if (!input.photoUrl) {
      return { channel: "instagram", ok: false, error: "Instagram requires an image URL on the post." };
    }
    const result = await publishInstagramMedia({
      igUserId: creds.instagram_business_id,
      pageAccessToken: creds.access_token,
      caption: input.body,
      imageUrl: input.photoUrl,
    });
    return { channel: "instagram", ok: true, id: result.id };
  }

  const accessToken = await ensureGoogleAccessToken(input.supabase, input.account.id, creds);
  if (!creds.google_location_name) {
    return { channel: "google", ok: false, error: "Google Business location is missing. Reconnect GBP." };
  }
  const result = await createGoogleLocalPost({
    accessToken,
    locationName: creds.google_location_name,
    summary: input.body,
    mediaUrl: input.photoUrl,
  });
  return { channel: "google", ok: true, id: result.id };
}

export async function publishSocialPost(postId: string, options?: { force?: boolean }) {
  const auth = await marketingSocialAuth();
  if (!auth.profile) return { error: auth.error, status: auth.status };

  const { data: postRow, error: postError } = await auth.supabase
    .from("marketing_social_posts")
    .select("*")
    .eq("id", postId)
    .eq("company_id", auth.profile.company_id)
    .maybeSingle();
  if (postError || !postRow) {
    return { error: postError?.message || "Post not found.", status: 404 as const };
  }
  const post = mapPost(postRow as Record<string, unknown>);
  if (!options?.force && post.status !== "scheduled" && post.status !== "failed" && post.status !== "idea") {
    return { error: `Post is ${post.status} and cannot be published.`, status: 400 as const };
  }

  const { data: accounts } = await auth.supabase
    .from("marketing_social_accounts")
    .select("*")
    .eq("company_id", auth.profile.company_id)
    .eq("linked", true);
  const linked = ((accounts ?? []) as Record<string, unknown>[]).map((row) => mapAccount(row));
  const channels = post.channels.length ? post.channels : (["facebook"] as SocialChannel[]);
  const photoUrl = post.photoUrls.find((url) => /^https?:\/\//i.test(url));
  const results: PublishResult[] = [];

  await auth.supabase
    .from("marketing_social_posts")
    .update({ status: "publishing", error: "", updated_at: new Date().toISOString() })
    .eq("id", post.id);

  for (const channel of channels) {
    const account = linked.find((item: SocialAccountRow) => item.channel === channel);
    if (!account) {
      results.push({
        channel,
        ok: false,
        error:
          channel === "google"
            ? "Connect Google Business Profile first."
            : channel === "instagram"
              ? "Connect Instagram via Meta first."
              : "Connect Facebook via Meta first.",
      });
      continue;
    }
    try {
      results.push(
        await publishToChannel({
          supabase: auth.supabase,
          account,
          channel,
          body: post.body || post.title,
          photoUrl,
        }),
      );
    } catch (error) {
      results.push({
        channel,
        ok: false,
        error: error instanceof Error ? error.message : "Publish failed.",
      });
    }
  }

  const anyOk = results.some((item) => item.ok);
  const allFailed = results.length > 0 && results.every((item) => !item.ok);
  const error = results
    .filter((item) => !item.ok)
    .map((item) => `${item.channel}: ${item.error || "failed"}`)
    .join("; ");

  await auth.supabase
    .from("marketing_social_posts")
    .update({
      status: allFailed ? "failed" : anyOk ? "posted" : "failed",
      posted_at: anyOk ? new Date().toISOString() : null,
      error: error || "",
      publish_results: results,
      updated_at: new Date().toISOString(),
    })
    .eq("id", post.id);

  return {
    status: 200 as const,
    ok: anyOk,
    results,
    error: allFailed ? error : "",
  };
}

export async function processDueSocialPosts(limit = 20) {
  const supabase = marketingDb(createAnonClient());
  const { data, error } = await supabase.rpc("claim_due_marketing_social_posts", {
    p_limit: limit,
  });
  if (error) {
    return {
      ok: false,
      error: error.message,
      processed: 0,
    };
  }
  const rows = Array.isArray(data) ? data : [];
  let posted = 0;
  let failed = 0;
  for (const row of rows) {
    const post = mapPost(row as Record<string, unknown>);
    const companyId = String((row as { company_id?: string }).company_id || "");
    const { data: accounts } = await supabase.rpc("marketing_social_accounts_for_cron", {
      p_company_id: companyId,
    });
    const linked = (Array.isArray(accounts) ? accounts : []).map((item) =>
      mapAccount(item as Record<string, unknown>),
    );
    const channels = post.channels.length ? post.channels : (["facebook"] as SocialChannel[]);
    const photoUrl = post.photoUrls.find((url) => /^https?:\/\//i.test(url));
    const results: PublishResult[] = [];

    for (const channel of channels) {
      const account = linked.find((item) => item.channel === channel);
      if (!account) {
        results.push({ channel, ok: false, error: "Account not connected." });
        continue;
      }
      try {
        const { data: credsRows, error: credsError } = await supabase.rpc(
          "marketing_social_credentials_for_cron",
          { p_account_id: account.id },
        );
        if (credsError) throw new Error(credsError.message);
        const creds = (Array.isArray(credsRows) ? credsRows[0] : credsRows) as
          | {
              access_token: string;
              refresh_token: string;
              token_expires_at: string | null;
              meta_page_id: string;
              instagram_business_id: string;
              google_location_name: string;
            }
          | undefined;
        if (!creds) throw new Error("Missing credentials for connected account.");

        if (channel === "facebook") {
          const published = await publishFacebookPagePost({
            pageId: creds.meta_page_id,
            pageAccessToken: creds.access_token,
            message: post.body || post.title,
            imageUrl: photoUrl,
          });
          results.push({ channel, ok: true, id: published.id });
        } else if (channel === "instagram") {
          if (!photoUrl) throw new Error("Instagram requires an image.");
          const published = await publishInstagramMedia({
            igUserId: creds.instagram_business_id,
            pageAccessToken: creds.access_token,
            caption: post.body || post.title,
            imageUrl: photoUrl,
          });
          results.push({ channel, ok: true, id: published.id });
        } else {
          let accessToken = creds.access_token;
          const expiresAt = creds.token_expires_at ? Date.parse(creds.token_expires_at) : 0;
          if (!accessToken || expiresAt <= Date.now() + 60_000) {
            const refreshed = await refreshGoogleBusinessToken(creds.refresh_token);
            accessToken = refreshed.access_token ?? "";
            await supabase.rpc("save_marketing_social_tokens_for_cron", {
              p_account_id: account.id,
              p_refresh_token: creds.refresh_token,
              p_access_token: accessToken,
              p_token_expires_at: new Date(
                Date.now() + (refreshed.expires_in ?? 3600) * 1000,
              ).toISOString(),
            });
          }
          const published = await createGoogleLocalPost({
            accessToken,
            locationName: creds.google_location_name,
            summary: post.body || post.title,
            mediaUrl: photoUrl,
          });
          results.push({ channel, ok: true, id: published.id });
        }
      } catch (error) {
        results.push({
          channel,
          ok: false,
          error: error instanceof Error ? error.message : "Publish failed.",
        });
      }
    }

    const anyOk = results.some((item) => item.ok);
    const allFailed = results.length > 0 && results.every((item) => !item.ok);
    if (anyOk) posted += 1;
    if (allFailed) failed += 1;
    await supabase.rpc("finalize_marketing_social_post", {
      p_id: post.id,
      p_status: allFailed ? "failed" : anyOk ? "posted" : "failed",
      p_error: results
        .filter((item) => !item.ok)
        .map((item) => `${item.channel}: ${item.error || "failed"}`)
        .join("; "),
      p_publish_results: results,
      p_posted_at: anyOk ? new Date().toISOString() : null,
    });
  }

  return {
    ok: true,
    processed: rows.length,
    posted,
    failed,
    origin: await appOrigin().catch(() => ""),
  };
}
