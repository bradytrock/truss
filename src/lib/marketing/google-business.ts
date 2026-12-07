import {
  googleClientId,
  googleClientSecret,
  isGoogleOAuthConfigured,
  refreshGoogleAccessToken,
} from "@/lib/google-calendar";
import { googleBusinessRedirectUri } from "@/lib/marketing/social-config";

export { isGoogleOAuthConfigured };

export const GBP_OAUTH_STATE = "theroofingcrm_gbp_oauth";

export const GBP_SCOPES = [
  "https://www.googleapis.com/auth/business.manage",
  "https://www.googleapis.com/auth/userinfo.email",
].join(" ");

export function googleBusinessAuthUrl(params: { origin: string; state: string }) {
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.searchParams.set("client_id", googleClientId());
  url.searchParams.set("redirect_uri", googleBusinessRedirectUri(params.origin));
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", GBP_SCOPES);
  url.searchParams.set("access_type", "offline");
  url.searchParams.set("prompt", "consent");
  url.searchParams.set("include_granted_scopes", "true");
  url.searchParams.set("state", params.state);
  return url.toString();
}

export async function exchangeGoogleBusinessCode(code: string, origin: string) {
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: googleClientId(),
      client_secret: googleClientSecret(),
      redirect_uri: googleBusinessRedirectUri(origin),
      grant_type: "authorization_code",
    }),
  });
  const json = (await response.json()) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    error?: string;
    error_description?: string;
  };
  if (!response.ok || !json.access_token) {
    throw new Error(json.error_description || json.error || "Google did not return tokens.");
  }
  return json;
}

export async function refreshGoogleBusinessToken(refreshToken: string) {
  return refreshGoogleAccessToken(refreshToken);
}

export type GoogleBusinessAccount = {
  name: string;
  accountName?: string;
  type?: string;
};

export type GoogleBusinessLocation = {
  name: string;
  title?: string;
  storefrontAddress?: { addressLines?: string[]; locality?: string };
};

export async function listGoogleBusinessAccounts(accessToken: string) {
  const response = await fetch("https://mybusinessaccountmanagement.googleapis.com/v1/accounts", {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const json = (await response.json()) as {
    accounts?: GoogleBusinessAccount[];
    error?: { message?: string };
  };
  if (!response.ok) {
    throw new Error(json.error?.message || "Could not list Google Business accounts.");
  }
  return json.accounts ?? [];
}

export async function listGoogleBusinessLocations(accessToken: string, accountName: string) {
  const parent = accountName.startsWith("accounts/") ? accountName : `accounts/${accountName}`;
  const url = new URL(
    `https://mybusinessbusinessinformation.googleapis.com/v1/${parent}/locations`,
  );
  url.searchParams.set("readMask", "name,title,storefrontAddress");
  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const json = (await response.json()) as {
    locations?: GoogleBusinessLocation[];
    error?: { message?: string };
  };
  if (!response.ok) {
    throw new Error(json.error?.message || "Could not list Google Business locations.");
  }
  return json.locations ?? [];
}

export async function createGoogleLocalPost(input: {
  accessToken: string;
  locationName: string;
  summary: string;
  mediaUrl?: string;
}) {
  const parent = input.locationName.startsWith("accounts/")
    ? input.locationName
    : `accounts/${input.locationName}`;
  const body: Record<string, unknown> = {
    languageCode: "en-US",
    summary: input.summary.slice(0, 1500),
    topicType: "STANDARD",
  };
  if (input.mediaUrl) {
    body.media = [
      {
        mediaFormat: "PHOTO",
        sourceUrl: input.mediaUrl,
      },
    ];
  }
  const response = await fetch(
    `https://mybusiness.googleapis.com/v4/${parent}/localPosts`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${input.accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    },
  );
  const json = (await response.json()) as { name?: string; error?: { message?: string } };
  if (!response.ok || !json.name) {
    throw new Error(json.error?.message || "Google Business local post failed.");
  }
  return { id: json.name };
}
