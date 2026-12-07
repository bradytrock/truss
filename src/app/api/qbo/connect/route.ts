import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import {
  QBO_OAUTH_STATE,
  isQboOAuthConfigured,
  qboAuthUrl,
  qboRequestOrigin,
} from "@/lib/qbo";
import { oauthReturnPath } from "@/lib/invite-onboarding";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (!isQboOAuthConfigured()) {
    return NextResponse.json(
      {
        error:
          "QuickBooks Online OAuth is not configured. Add INTUIT_CLIENT_ID and INTUIT_CLIENT_SECRET on the host.",
      },
      { status: 400 },
    );
  }
  const url = new URL(request.url);
  const origin = qboRequestOrigin(request);
  const nonce = crypto.randomUUID();
  const next =
    oauthReturnPath(url.searchParams.get("next")) ?? "/settings/integrations/quickbooks";
  const state = Buffer.from(JSON.stringify({ nonce, next })).toString("base64url");
  const store = await cookies();
  store.set(QBO_OAUTH_STATE, nonce, {
    httpOnly: true,
    sameSite: "lax",
    secure: origin.startsWith("https"),
    path: "/",
    maxAge: 600,
  });
  return NextResponse.redirect(qboAuthUrl({ origin, state }));
}
