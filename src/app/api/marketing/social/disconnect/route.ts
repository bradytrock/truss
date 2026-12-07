import { NextResponse } from "next/server";
import { disconnectSocialAccount } from "@/lib/marketing/social-server";
import { isSupabaseConfigured } from "@/lib/supabase/env";

export const runtime = "nodejs";

export async function POST(request: Request) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "Supabase is not configured." }, { status: 400 });
  }
  let body: Record<string, unknown> = {};
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Could not read that request." }, { status: 400 });
  }
  const accountId = typeof body.accountId === "string" ? body.accountId : "";
  if (!accountId) return NextResponse.json({ error: "Missing accountId." }, { status: 400 });
  const result = await disconnectSocialAccount(accountId);
  if ("error" in result && result.error) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }
  return NextResponse.json(result);
}
