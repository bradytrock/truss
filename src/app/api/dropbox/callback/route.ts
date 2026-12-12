import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { DROPBOX_OAUTH_STATE, dropboxFinishUrl, dropboxReturnPath } from "@/lib/dropbox";
import { dropboxCurrentAccount, dropboxSession, exchangeDropboxCode } from "@/lib/dropbox-server";
import { googleRequestOrigin } from "@/lib/google-origin";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const origin = googleRequestOrigin(request);
  const code = url.searchParams.get("code");
  const stateRaw = url.searchParams.get("state");
  const err = url.searchParams.get("error");
  let next = "";

  const fail = (reason: string, path = next) => {
    const dest = dropboxFinishUrl(origin, path);
    dest.searchParams.set("dropbox", "error");
    dest.searchParams.set("reason", reason);
    return NextResponse.redirect(dest);
  };

  if (!stateRaw) return fail(err || "missing_code");

  try {
    const state = JSON.parse(Buffer.from(stateRaw, "base64url").toString()) as { nonce?: string; next?: string };
    const store = await cookies();
    const nonce = store.get(DROPBOX_OAUTH_STATE)?.value;
    store.delete(DROPBOX_OAUTH_STATE);
    if (!nonce || nonce !== state.nonce) return fail("state");
    next = dropboxReturnPath(state.next ?? "") ?? "";
  } catch {
    return fail("state");
  }

  if (err || !code) return fail(err || "missing_code");

  try {
    const { supabase } = await dropboxSession();
    const tokens = await exchangeDropboxCode(code, origin);
    const account = await dropboxCurrentAccount(tokens.access_token ?? "");
    const expiresAt = new Date(Date.now() + (tokens.expires_in ?? 14400) * 1000).toISOString();
    const { error } = await supabase.rpc("save_dropbox_tokens", {
      p_dropbox_account_id: account.accountId,
      p_dropbox_email: account.email,
      p_display_name: account.displayName,
      p_refresh_token: tokens.refresh_token ?? "",
      p_access_token: tokens.access_token ?? "",
      p_token_expires_at: expiresAt,
    });
    if (error) return fail(error.message);
    const dest = dropboxFinishUrl(origin, next);
    dest.searchParams.set("dropbox", "connected");
    return NextResponse.redirect(dest);
  } catch (error) {
    const reason = error instanceof Error ? error.message : "token";
    return fail(reason.slice(0, 180));
  }
}
