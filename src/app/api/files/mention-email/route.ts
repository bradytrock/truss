import { NextResponse } from "next/server";
import { sendFileMentionEmails } from "@/lib/file-mention-email-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  let body: Record<string, unknown> = {};
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Could not read that request." }, { status: 400 });
  }

  const result = await sendFileMentionEmails(body);
  const { status, ...payload } = result;
  return NextResponse.json(payload, { status });
}
