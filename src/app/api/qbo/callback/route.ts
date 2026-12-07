import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { QBO_OAUTH_STATE, qboRequestOrigin } from "@/lib/qbo";
import { saveQboOAuthTokens } from "@/lib/qbo-server";
import { oauthFinishUrl } from "@/lib/invite-onboarding";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { isMissingQbo, missingQboMessage } from "@/lib/supabase/schema-errors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const origin = qboRequestOrigin(request);
  const code = url.searchParams.get("code");
  const realmId = url.searchParams.get("realmId") || url.searchParams.get("realm_id") || "";
  const stateRaw = url.searchParams.get("state");
  const err = url.searchParams.get("error");
  let nextPath = "/settings/integrations/quickbooks";

  const finish = (status: "connected" | "error", reason?: string) => {
    const dest = oauthFinishUrl(origin, nextPath, "/settings/integrations/quickbooks");
    dest.searchParams.set("qbo", status);
    if (reason) dest.searchParams.set("reason", reason.slice(0, 180));
    return NextResponse.redirect(dest);
  };

  if (err || !code || !stateRaw) {
    return finish("error", err || "missing_code");
  }

  try {
    const state = JSON.parse(Buffer.from(stateRaw, "base64url").toString()) as {
      nonce?: string;
      next?: string;
    };
    const store = await cookies();
    const nonce = store.get(QBO_OAUTH_STATE)?.value;
    store.delete(QBO_OAUTH_STATE);
    if (!nonce || nonce !== state.nonce) {
      return finish("error", "state");
    }
    nextPath = state.next || nextPath;
  } catch {
    return finish("error", "state");
  }

  if (!realmId) {
    return finish("error", "missing_realm");
  }

  if (!isSupabaseConfigured()) {
    return finish("error", "supabase_required");
  }

  try {
    const supabase = await createClient();
    await saveQboOAuthTokens(supabase, { code, origin, realmId });
    return finish("connected");
  } catch (error) {
    if (isMissingQbo(error as { message?: string; code?: string })) {
      return finish("error", missingQboMessage());
    }
    return finish(
      "error",
      error instanceof Error ? error.message : "token_exchange",
    );
  }
}
