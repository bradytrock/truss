import { googleRequestOrigin } from "@/lib/google-origin";

/** Reuse the same proxy-aware origin helper Google Calendar uses. */
export const qboRequestOrigin = googleRequestOrigin;

export const QBO_OAUTH_STATE = "theroofingcrm_qbo_oauth";
export const QBO_SCOPE = "com.intuit.quickbooks.accounting";

export const QBO_AUTH_URL = "https://appcenter.intuit.com/connect/oauth2";
export const QBO_TOKEN_URL = "https://oauth.platform.intuit.com/oauth2/v1/tokens/bearer";
export const QBO_REVOKE_URL = "https://developer.api.intuit.com/v2/oauth2/tokens/revoke";

export const QBO_API_PRODUCTION = "https://quickbooks.api.intuit.com";
export const QBO_API_SANDBOX = "https://sandbox-quickbooks.api.intuit.com";

/** Host Intuit app credentials required to connect QuickBooks Online. */
export const QBO_REQUIRED_CREDENTIALS = [
  {
    key: "INTUIT_CLIENT_ID",
    label: "Client ID",
    detail: "From the Intuit Developer app → Keys & OAuth.",
  },
  {
    key: "INTUIT_CLIENT_SECRET",
    label: "Client secret",
    detail: "Development or Production secret for that same app.",
  },
] as const;

export const QBO_OPTIONAL_CREDENTIALS = [
  {
    key: "INTUIT_REDIRECT_URI",
    label: "Redirect URI override",
    detail: "Defaults to {origin}/api/qbo/callback. Must match a Redirect URI on the Intuit app.",
  },
  {
    key: "INTUIT_ENVIRONMENT",
    label: "Environment",
    detail: 'Set to "production" for live companies. Defaults to sandbox.',
  },
] as const;

export type QboEntityKind =
  | "customer"
  | "job"
  | "vendor"
  | "item"
  | "account"
  | "invoice"
  | "payment"
  | "bill";

export type QboConnectionPublic = {
  linked: boolean;
  linkedAt: string | null;
  realmId: string;
  companyName: string;
  sandbox: boolean;
  preferred: boolean;
  defaultItemName: string;
  defaultIncomeAccount: string;
  defaultExpenseAccount: string;
  lastSyncAt: string | null;
  lastError: string;
};

export type QboTokenBundle = {
  realmId: string;
  companyName: string;
  sandbox: boolean;
  linked: boolean;
  refreshToken: string;
  accessToken: string;
  expiresAt: number;
  refreshExpiresAt: number | null;
};

export function intuitClientId() {
  return (
    process.env.INTUIT_CLIENT_ID?.trim() ||
    process.env.QUICKBOOKS_CLIENT_ID?.trim() ||
    process.env.QBO_CLIENT_ID?.trim() ||
    ""
  );
}

export function intuitClientSecret() {
  return (
    process.env.INTUIT_CLIENT_SECRET?.trim() ||
    process.env.QUICKBOOKS_CLIENT_SECRET?.trim() ||
    process.env.QBO_CLIENT_SECRET?.trim() ||
    ""
  );
}

export function isQboOAuthConfigured() {
  return Boolean(intuitClientId() && intuitClientSecret());
}

export function intuitEnvironment(): "sandbox" | "production" {
  const raw =
    process.env.INTUIT_ENVIRONMENT?.trim().toLowerCase() ||
    process.env.QBO_ENVIRONMENT?.trim().toLowerCase() ||
    "";
  if (raw === "production" || raw === "prod" || raw === "live") return "production";
  return "sandbox";
}

export function qboApiBase(sandbox: boolean) {
  return sandbox ? QBO_API_SANDBOX : QBO_API_PRODUCTION;
}

export function qboRedirectUri(origin: string) {
  return (
    process.env.INTUIT_REDIRECT_URI?.trim() ||
    process.env.QBO_REDIRECT_URI?.trim() ||
    `${origin}/api/qbo/callback`
  );
}

export function qboAuthUrl(params: { origin: string; state: string }) {
  const url = new URL(QBO_AUTH_URL);
  url.searchParams.set("client_id", intuitClientId());
  url.searchParams.set("redirect_uri", qboRedirectUri(params.origin));
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", QBO_SCOPE);
  url.searchParams.set("state", params.state);
  return url.toString();
}

export type QboTokenResponse = {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  x_refresh_token_expires_in?: number;
  token_type?: string;
  error?: string;
  error_description?: string;
};

async function postTokenForm(body: URLSearchParams) {
  const basic = Buffer.from(`${intuitClientId()}:${intuitClientSecret()}`).toString("base64");
  const response = await fetch(QBO_TOKEN_URL, {
    method: "POST",
    headers: {
      Authorization: `Basic ${basic}`,
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "application/json",
    },
    body,
  });
  const json = (await response.json()) as QboTokenResponse;
  if (!response.ok || !json.access_token) {
    throw new Error(json.error_description || json.error || "Intuit did not return tokens.");
  }
  return json;
}

export async function exchangeQboCode(code: string, origin: string) {
  return postTokenForm(
    new URLSearchParams({
      code,
      redirect_uri: qboRedirectUri(origin),
      grant_type: "authorization_code",
    }),
  );
}

export async function refreshQboAccessToken(refreshToken: string) {
  return postTokenForm(
    new URLSearchParams({
      refresh_token: refreshToken,
      grant_type: "refresh_token",
    }),
  );
}

export async function revokeQboToken(token: string) {
  if (!token.trim() || !isQboOAuthConfigured()) return;
  const basic = Buffer.from(`${intuitClientId()}:${intuitClientSecret()}`).toString("base64");
  await fetch(QBO_REVOKE_URL, {
    method: "POST",
    headers: {
      Authorization: `Basic ${basic}`,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({ token }),
  }).catch(() => undefined);
}

export type QboApiError = {
  status: number;
  message: string;
  faultType?: string;
  detail?: string;
};

export async function qboRequest<T = unknown>(input: {
  accessToken: string;
  realmId: string;
  sandbox: boolean;
  method?: "GET" | "POST";
  path: string;
  query?: Record<string, string>;
  body?: unknown;
}): Promise<{ ok: true; data: T } | { ok: false; error: QboApiError }> {
  const url = new URL(`${qboApiBase(input.sandbox)}/v3/company/${encodeURIComponent(input.realmId)}${input.path}`);
  url.searchParams.set("minorversion", "75");
  for (const [key, value] of Object.entries(input.query ?? {})) {
    url.searchParams.set(key, value);
  }
  const response = await fetch(url.toString(), {
    method: input.method ?? (input.body ? "POST" : "GET"),
    headers: {
      Authorization: `Bearer ${input.accessToken}`,
      Accept: "application/json",
      "Content-Type": "application/json",
    },
    body: input.body == null ? undefined : JSON.stringify(input.body),
  });
  const json = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  if (!response.ok) {
    const fault = (json.Fault as { Error?: Array<{ Message?: string; Detail?: string; code?: string }>; type?: string } | undefined) ?? undefined;
    const first = fault?.Error?.[0];
    return {
      ok: false,
      error: {
        status: response.status,
        message: first?.Message || `QuickBooks Online returned ${response.status}.`,
        faultType: fault?.type,
        detail: first?.Detail || first?.code,
      },
    };
  }
  return { ok: true, data: json as T };
}

export function qboQuery(entity: string, where?: string, max = 100) {
  const clause = where?.trim() ? ` where ${where.trim()}` : "";
  return `select * from ${entity}${clause} maxresults ${max}`;
}

/** Credentials Brady must paste into the Intuit Developer portal / host env. */
export function qboCredentialChecklist(configured: boolean) {
  return {
    configured,
    required: QBO_REQUIRED_CREDENTIALS.map((item) => ({
      ...item,
      present: Boolean(
        item.key === "INTUIT_CLIENT_ID" ? intuitClientId() : intuitClientSecret(),
      ),
    })),
    optional: QBO_OPTIONAL_CREDENTIALS,
    scopes: [QBO_SCOPE],
    redirectPath: "/api/qbo/callback",
    developerUrl: "https://developer.intuit.com/app/developer/qbo/docs/get-started",
    notes: [
      "Create an Intuit Developer app with QuickBooks Online Accounting API access.",
      "Add the production host redirect URI (and localhost for local testing).",
      "Use the Development keys with a sandbox company first; switch INTUIT_ENVIRONMENT=production for live.",
      "Truss stores per-company OAuth tokens in Postgres — never paste company refresh tokens into .env.",
    ],
  };
}
