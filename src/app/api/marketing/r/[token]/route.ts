import { NextResponse } from "next/server";
import { safeAttributionDestination } from "@/lib/marketing/attribution";
import { marketingDb } from "@/lib/marketing/db";
import { createAnonClient } from "@/lib/supabase/anon";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { appOrigin } from "@/lib/app-origin";

export const runtime = "nodejs";

export async function GET(
  request: Request,
  context: { params: Promise<{ token: string }> },
) {
  const { token } = await context.params;
  const origin = await appOrigin().catch(() => new URL(request.url).origin);
  const destination = safeAttributionDestination(
    new URL(request.url).searchParams.get("to") || "",
    origin,
  );

  if (!isSupabaseConfigured() || !token || token.length < 8) {
    return NextResponse.redirect(destination);
  }

  const supabase = marketingDb(createAnonClient());
  await supabase.rpc("record_marketing_attribution_click", {
    p_token: token,
    p_destination: destination,
    p_kind: "click",
  });

  return NextResponse.redirect(destination);
}
