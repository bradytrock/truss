import { NextResponse } from "next/server";
import { isQboOAuthConfigured, qboCredentialChecklist, qboRedirectUri, qboRequestOrigin } from "@/lib/qbo";
import { loadQboConnection } from "@/lib/qbo-server";
import { loadProfileCompany } from "@/lib/eagleview-server";
import { createClient } from "@/lib/supabase/server";
import { isMissingQbo, missingQboMessage } from "@/lib/supabase/schema-errors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const configured = isQboOAuthConfigured();
  const origin = qboRequestOrigin(request);
  const checklist = qboCredentialChecklist(configured);

  const supabase = await createClient();
  const { profile, error: authError } = await loadProfileCompany(supabase);
  if (!profile) {
    return NextResponse.json({
      configured,
      linked: false,
      error: authError || "Unauthorized.",
      checklist,
      redirectUri: qboRedirectUri(origin),
    });
  }

  const { connection, error } = await loadQboConnection(supabase, profile.company_id);
  if (error) {
    if (isMissingQbo(error)) {
      return NextResponse.json({
        configured,
        linked: false,
        sql: missingQboMessage(),
        checklist,
        redirectUri: qboRedirectUri(origin),
      });
    }
    return NextResponse.json({ error: error.message, configured, checklist }, { status: 400 });
  }

  return NextResponse.json({
    configured,
    linked: Boolean(connection?.linked),
    connection,
    checklist,
    redirectUri: qboRedirectUri(origin),
    environment: connection?.sandbox === false ? "production" : "sandbox",
    sql: null,
  });
}
