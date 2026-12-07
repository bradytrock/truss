import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { googleRequestOrigin, isGoogleOAuthConfigured } from "@/lib/google-calendar";
import { GBP_OAUTH_STATE, googleBusinessAuthUrl } from "@/lib/marketing/google-business";

export const runtime = "nodejs";

function marketingReturnPath(value: string | null) {
  if (!value) return "/marketing/social";
  if (!value.startsWith("/marketing")) return "/marketing/social";
  if (value.startsWith("//") || value.includes("://")) return "/marketing/social";
  return value;
}

export async function GET(request: Request) {
  if (!isGoogleOAuthConfigured()) {
    return NextResponse.json(
      {
        error:
          "Google OAuth is not configured. Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET, enable the Business Profile APIs, and allow the Google Business redirect URI.",
      },
      { status: 400 },
    );
  }
  const url = new URL(request.url);
  const origin = googleRequestOrigin(request);
  const nonce = crypto.randomUUID();
  const next = marketingReturnPath(url.searchParams.get("next"));
  const state = Buffer.from(JSON.stringify({ nonce, next })).toString("base64url");
  const store = await cookies();
  store.set(GBP_OAUTH_STATE, nonce, {
    httpOnly: true,
    sameSite: "lax",
    secure: origin.startsWith("https"),
    path: "/",
    maxAge: 600,
  });
  return NextResponse.redirect(googleBusinessAuthUrl({ origin, state }));
}
