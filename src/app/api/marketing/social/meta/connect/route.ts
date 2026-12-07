import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { googleRequestOrigin } from "@/lib/google-calendar";
import { isMetaConfigured } from "@/lib/marketing/social-config";
import { META_OAUTH_STATE, metaAuthUrl } from "@/lib/marketing/meta-graph";
export const runtime = "nodejs";

function marketingReturnPath(value: string | null) {
  if (!value) return "/marketing/social";
  if (!value.startsWith("/marketing")) return "/marketing/social";
  if (value.startsWith("//") || value.includes("://")) return "/marketing/social";
  return value;
}

export async function GET(request: Request) {
  if (!isMetaConfigured()) {
    return NextResponse.json(
      {
        error:
          "Meta is not configured. Add META_APP_ID and META_APP_SECRET, then complete Meta App Review for pages_manage_posts and Instagram publishing.",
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
  store.set(META_OAUTH_STATE, nonce, {
    httpOnly: true,
    sameSite: "lax",
    secure: origin.startsWith("https"),
    path: "/",
    maxAge: 600,
  });
  return NextResponse.redirect(metaAuthUrl({ origin, state }));
}
