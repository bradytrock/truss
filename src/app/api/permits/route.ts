import { NextResponse } from "next/server";
import { handlePermitRequest, loadPermitDetail } from "@/lib/permits-server";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const supabase = await createClient();
  const body = (await request.json().catch(() => null)) as unknown;
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ error: "Missing permit request." }, { status: 400 });
  }
  const result = await handlePermitRequest(supabase, body as Record<string, unknown>);
  return NextResponse.json(result.body, { status: result.status });
}

export async function GET(request: Request) {
  const supabase = await createClient();
  const permitId = new URL(request.url).searchParams.get("permit") ?? "";
  const result = await loadPermitDetail(supabase, permitId);
  return NextResponse.json(result.body, { status: result.status });
}
