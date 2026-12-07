/** Host config for Meta Graph + Google Business Profile social publishing. */

export type SocialIntegrationNeed = {
  key: string;
  label: string;
  detail: string;
};

export function metaAppId() {
  return process.env.META_APP_ID?.trim() || process.env.FACEBOOK_APP_ID?.trim() || "";
}

export function metaAppSecret() {
  return process.env.META_APP_SECRET?.trim() || process.env.FACEBOOK_APP_SECRET?.trim() || "";
}

export function isMetaConfigured() {
  return Boolean(metaAppId() && metaAppSecret());
}

export function googleBusinessRedirectUri(origin: string) {
  return (
    process.env.GOOGLE_BUSINESS_REDIRECT_URI?.trim() ||
    `${origin}/api/marketing/social/google/callback`
  );
}

export function metaRedirectUri(origin: string) {
  return process.env.META_REDIRECT_URI?.trim() || `${origin}/api/marketing/social/meta/callback`;
}

export function metaGraphVersion() {
  return process.env.META_GRAPH_VERSION?.trim() || "v21.0";
}

export function socialIntegrationNeeds(input: {
  googleOAuthConfigured: boolean;
  metaConfigured: boolean;
}): SocialIntegrationNeed[] {
  const needs: SocialIntegrationNeed[] = [];
  if (!input.metaConfigured) {
    needs.push(
      {
        key: "META_APP_ID",
        label: "Meta App ID",
        detail: "Create a Meta app with Facebook Login + Instagram Graph API, then paste the App ID.",
      },
      {
        key: "META_APP_SECRET",
        label: "Meta App Secret",
        detail: "From the Meta app dashboard. Required to exchange OAuth codes for page tokens.",
      },
      {
        key: "meta_review",
        label: "Meta App Review",
        detail:
          "Request pages_manage_posts, pages_read_engagement, pages_show_list, instagram_basic, and instagram_content_publish. Instagram posting needs a Professional account linked to a Facebook Page.",
      },
      {
        key: "meta_redirect",
        label: "OAuth redirect",
        detail: "Allow {origin}/api/marketing/social/meta/callback (or META_REDIRECT_URI) in the Meta app.",
      },
    );
  }
  if (!input.googleOAuthConfigured) {
    needs.push(
      {
        key: "GOOGLE_CLIENT_ID",
        label: "Google OAuth client ID",
        detail: "Same Google Cloud OAuth client used for Calendar/Gmail, or a dedicated one.",
      },
      {
        key: "GOOGLE_CLIENT_SECRET",
        label: "Google OAuth client secret",
        detail: "Required to connect Google Business Profile for local posts.",
      },
    );
  }
  needs.push({
    key: "google_business_scope",
    label: "Google Business Profile API",
    detail:
      "Enable the Business Profile APIs in Google Cloud and add the business.manage scope. OAuth redirect: {origin}/api/marketing/social/google/callback (or GOOGLE_BUSINESS_REDIRECT_URI).",
  });
  return needs;
}

export function socialConfigStatus(googleOAuthConfigured: boolean) {
  const metaConfigured = isMetaConfigured();
  return {
    metaConfigured,
    googleConfigured: googleOAuthConfigured,
    needs: socialIntegrationNeeds({ googleOAuthConfigured, metaConfigured }),
  };
}
