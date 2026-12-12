import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { DROPBOX_OAUTH_STATE, dropboxAuthUrl, dropboxFinishUrl, isDropboxOAuthConfigured } from "@/lib/dropbox";
import { DropboxRequestError, dropboxSession } from "@/lib/dropbox-server";
import { googleRequestOrigin } from "@/lib/google-origin";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const origin = googleRequestOrigin(request);
  const next = url.searchParams.get("next");
  const finish = dropboxFinishUrl(origin, next);

  if (!isDropboxOAuthConfigured()) {
    finish.searchParams.set("dropbox", "unconfigured");
    return NextResponse.redirect(finish);
  }

  try {
    await dropboxSession();
  } catch (error) {
    finish.searchParams.set("dropbox", "error");
    finish.searchParams.set("reason", error instanceof DropboxRequestError ? error.message : "sign_in");
    return NextResponse.redirect(finish);
  }

  const nonce = crypto.randomUUID();
  const state = Buffer.from(JSON.stringify({ nonce, next: next ?? "" })).toString("base64url");
  const store = await cookies();
  store.set(DROPBOX_OAUTH_STATE, nonce, {
    httpOnly: true,
    sameSite: "lax",
    secure: origin.startsWith("https"),
    path: "/",
    maxAge: 600,
  });
  return NextResponse.redirect(dropboxAuthUrl({ origin, state }));
}
