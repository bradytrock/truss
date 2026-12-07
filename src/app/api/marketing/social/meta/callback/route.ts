import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { googleRequestOrigin } from "@/lib/google-calendar";
import {
  META_OAUTH_STATE,
  exchangeLongLivedUserToken,
  exchangeMetaCode,
} from "@/lib/marketing/meta-graph";
import { saveMetaConnection } from "@/lib/marketing/social-server";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const origin = googleRequestOrigin(request);
  const dest = new URL("/marketing/social", origin);
  const code = url.searchParams.get("code");
  const stateRaw = url.searchParams.get("state");
  const err = url.searchParams.get("error");

  if (err || !code || !stateRaw) {
    dest.searchParams.set("meta", "error");
    dest.searchParams.set("reason", err || "missing_code");
    return NextResponse.redirect(dest);
  }

  try {
    const state = JSON.parse(Buffer.from(stateRaw, "base64url").toString()) as {
      nonce?: string;
      next?: string;
    };
    const store = await cookies();
    const nonce = store.get(META_OAUTH_STATE)?.value;
    store.delete(META_OAUTH_STATE);
    if (!nonce || nonce !== state.nonce) {
      throw new Error("OAuth state mismatch.");
    }
    if (state.next?.startsWith("/marketing")) {
      dest.pathname = state.next;
    }

    const shortLived = await exchangeMetaCode(code, origin);
    const longLived = await exchangeLongLivedUserToken(shortLived.access_token!);
    const saved = await saveMetaConnection({
      userAccessToken: longLived.access_token!,
      expiresIn: longLived.expires_in,
    });
    if ("error" in saved && saved.error) {
      dest.searchParams.set("meta", "error");
      dest.searchParams.set("reason", saved.error);
      return NextResponse.redirect(dest);
    }
    dest.searchParams.set("meta", "connected");
    const accountCount = "accounts" in saved && Array.isArray(saved.accounts) ? saved.accounts.length : 0;
    dest.searchParams.set("accounts", String(accountCount));
    return NextResponse.redirect(dest);
  } catch (error) {
    dest.searchParams.set("meta", "error");
    dest.searchParams.set(
      "reason",
      error instanceof Error ? error.message : "token_exchange",
    );
    return NextResponse.redirect(dest);
  }
}
