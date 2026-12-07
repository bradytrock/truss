import { NextResponse } from "next/server";
import {
  enrollContactsInDrip,
  listDripSequences,
  setDripSequenceActive,
} from "@/lib/marketing/drip-server";
import { isSupabaseConfigured } from "@/lib/supabase/env";

export const runtime = "nodejs";

export async function GET() {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ sequences: [], schemaReady: false });
  }
  const result = await listDripSequences();
  if ("error" in result && result.error) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }
  return NextResponse.json(result);
}

export async function POST(request: Request) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "Connect Supabase before using drips." }, { status: 400 });
  }
  let body: Record<string, unknown> = {};
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Could not read that request." }, { status: 400 });
  }

  if (body.action === "toggle" && typeof body.sequenceId === "string") {
    const result = await setDripSequenceActive(body.sequenceId, Boolean(body.active));
    if ("error" in result && result.error) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json(result);
  }

  if (body.action === "enroll" && typeof body.sequenceId === "string") {
    const contactIds = Array.isArray(body.contactIds)
      ? body.contactIds.filter((id): id is string => typeof id === "string" && id.trim().length > 0)
      : [];
    const result = await enrollContactsInDrip({
      sequenceId: body.sequenceId,
      contactIds,
      jobId: typeof body.jobId === "string" ? body.jobId : null,
    });
    if ("error" in result && result.error) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json(result);
  }

  return NextResponse.json({ error: "Unknown drip action." }, { status: 400 });
}
