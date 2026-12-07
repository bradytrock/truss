import { metaAppId, metaAppSecret, metaGraphVersion, metaRedirectUri } from "@/lib/marketing/social-config";

export const META_OAUTH_STATE = "theroofingcrm_meta_oauth";

export const META_SCOPES = [
  "pages_show_list",
  "pages_read_engagement",
  "pages_manage_posts",
  "instagram_basic",
  "instagram_content_publish",
  "business_management",
].join(",");

type GraphError = { message?: string; type?: string; code?: number };

function graphBase() {
  return `https://graph.facebook.com/${metaGraphVersion()}`;
}

export function metaAuthUrl(params: { origin: string; state: string }) {
  const url = new URL(`https://www.facebook.com/${metaGraphVersion()}/dialog/oauth`);
  url.searchParams.set("client_id", metaAppId());
  url.searchParams.set("redirect_uri", metaRedirectUri(params.origin));
  url.searchParams.set("state", params.state);
  url.searchParams.set("scope", META_SCOPES);
  url.searchParams.set("response_type", "code");
  return url.toString();
}

export async function exchangeMetaCode(code: string, origin: string) {
  const url = new URL(`${graphBase()}/oauth/access_token`);
  url.searchParams.set("client_id", metaAppId());
  url.searchParams.set("client_secret", metaAppSecret());
  url.searchParams.set("redirect_uri", metaRedirectUri(origin));
  url.searchParams.set("code", code);
  const response = await fetch(url);
  const json = (await response.json()) as {
    access_token?: string;
    expires_in?: number;
    error?: GraphError;
  };
  if (!response.ok || !json.access_token) {
    throw new Error(json.error?.message || "Meta did not return an access token.");
  }
  return json;
}

export async function exchangeLongLivedUserToken(shortLivedToken: string) {
  const url = new URL(`${graphBase()}/oauth/access_token`);
  url.searchParams.set("grant_type", "fb_exchange_token");
  url.searchParams.set("client_id", metaAppId());
  url.searchParams.set("client_secret", metaAppSecret());
  url.searchParams.set("fb_exchange_token", shortLivedToken);
  const response = await fetch(url);
  const json = (await response.json()) as {
    access_token?: string;
    expires_in?: number;
    error?: GraphError;
  };
  if (!response.ok || !json.access_token) {
    throw new Error(json.error?.message || "Meta could not extend the user token.");
  }
  return json;
}

export type MetaPageAccount = {
  id: string;
  name: string;
  access_token: string;
  instagram_business_account?: { id: string };
};

export async function listMetaPages(userAccessToken: string): Promise<MetaPageAccount[]> {
  const url = new URL(`${graphBase()}/me/accounts`);
  url.searchParams.set(
    "fields",
    "id,name,access_token,instagram_business_account{id,username}",
  );
  url.searchParams.set("access_token", userAccessToken);
  const response = await fetch(url);
  const json = (await response.json()) as { data?: MetaPageAccount[]; error?: GraphError };
  if (!response.ok) {
    throw new Error(json.error?.message || "Could not list Facebook Pages.");
  }
  return json.data ?? [];
}

export async function publishFacebookPagePost(input: {
  pageId: string;
  pageAccessToken: string;
  message: string;
  link?: string;
  imageUrl?: string;
}) {
  if (input.imageUrl) {
    const url = new URL(`${graphBase()}/${input.pageId}/photos`);
    const body = new URLSearchParams({
      url: input.imageUrl,
      caption: input.message,
      access_token: input.pageAccessToken,
    });
    const response = await fetch(url, { method: "POST", body });
    const json = (await response.json()) as { id?: string; post_id?: string; error?: GraphError };
    if (!response.ok || (!json.id && !json.post_id)) {
      throw new Error(json.error?.message || "Facebook photo post failed.");
    }
    return { id: json.post_id || json.id || "" };
  }

  const url = new URL(`${graphBase()}/${input.pageId}/feed`);
  const body = new URLSearchParams({
    message: input.message,
    access_token: input.pageAccessToken,
  });
  if (input.link) body.set("link", input.link);
  const response = await fetch(url, { method: "POST", body });
  const json = (await response.json()) as { id?: string; error?: GraphError };
  if (!response.ok || !json.id) {
    throw new Error(json.error?.message || "Facebook post failed.");
  }
  return { id: json.id };
}

export async function publishInstagramMedia(input: {
  igUserId: string;
  pageAccessToken: string;
  caption: string;
  imageUrl: string;
}) {
  const createUrl = new URL(`${graphBase()}/${input.igUserId}/media`);
  const createBody = new URLSearchParams({
    image_url: input.imageUrl,
    caption: input.caption,
    access_token: input.pageAccessToken,
  });
  const createRes = await fetch(createUrl, { method: "POST", body: createBody });
  const created = (await createRes.json()) as { id?: string; error?: GraphError };
  if (!createRes.ok || !created.id) {
    throw new Error(created.error?.message || "Instagram media container failed.");
  }

  const publishUrl = new URL(`${graphBase()}/${input.igUserId}/media_publish`);
  const publishBody = new URLSearchParams({
    creation_id: created.id,
    access_token: input.pageAccessToken,
  });
  const publishRes = await fetch(publishUrl, { method: "POST", body: publishBody });
  const published = (await publishRes.json()) as { id?: string; error?: GraphError };
  if (!publishRes.ok || !published.id) {
    throw new Error(published.error?.message || "Instagram publish failed.");
  }
  return { id: published.id, containerId: created.id };
}

export function pickDefaultMetaPages(pages: MetaPageAccount[]) {
  const facebook = pages[0] ?? null;
  const instagram = pages.find((page) => page.instagram_business_account?.id) ?? null;
  return { facebook, instagram };
}
