import { NextResponse } from "next/server";
import { listReviewRequests, sendReviewRequest } from "@/lib/marketing/review-server";
import { isSupabaseConfigured } from "@/lib/supabase/env";

export const runtime = "nodejs";

export async function GET() {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ requests: [], schemaReady: false });
  }
  const result = await listReviewRequests();
  if ("error" in result && result.error) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }
  return NextResponse.json(result);
}

export async function POST(request: Request) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "Connect Supabase before sending review asks." }, { status: 400 });
  }
  let body: Record<string, unknown> = {};
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Could not read that request." }, { status: 400 });
  }
  const channel = body.channel === "email" ? "email" : body.channel === "copy" ? "copy" : "sms";
  const result = await sendReviewRequest({
    jobId: typeof body.jobId === "string" ? body.jobId : null,
    contactId: typeof body.contactId === "string" ? body.contactId : null,
    channel,
    reviewUrl: typeof body.reviewUrl === "string" ? body.reviewUrl : "",
    message: typeof body.message === "string" ? body.message : undefined,
  });
  if ("error" in result && result.error) {
    return NextResponse.json({ error: result.error }, { status: result.status ?? 400 });
  }
  return NextResponse.json(result);
}
