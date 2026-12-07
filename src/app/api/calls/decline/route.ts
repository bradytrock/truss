import { NextResponse } from "next/server";
import { requireCallingUser } from "@/lib/calls/server";
import { isMissingCalling } from "@/lib/supabase/schema-errors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

export async function POST(request: Request) {
  const auth = await requireCallingUser();
  if ("error" in auth) return NextResponse.json({ error: auth.error }, { status: 401 });

  const body = (await request.json().catch(() => null)) as { legId?: string } | null;
  const legId = typeof body?.legId === "string" ? body.legId.trim() : "";
  if (!legId) return NextResponse.json({ error: "Missing call leg." }, { status: 400 });

  const cancelled = await auth.supabase.rpc("calling_cancel_leg", { p_leg_id: legId });
  if (!cancelled.error) {
    const row = asRecord(cancelled.data) ?? {};
    if (row.ok === false) {
      return NextResponse.json({ error: row.error || "Could not decline that call." }, { status: 400 });
    }
    return NextResponse.json({ ok: true });
  }

  // Before the compliance migration, reuse calling_fail_leg so Decline still works.
  if (isMissingCalling(cancelled.error) || /calling_cancel_leg/i.test(cancelled.error.message)) {
    const failed = await auth.supabase.rpc("calling_fail_leg", { p_leg_id: legId });
    if (failed.error) {
      return NextResponse.json({ error: failed.error.message }, { status: 400 });
    }
    return NextResponse.json({ ok: true, fallback: "fail_leg" });
  }

  return NextResponse.json({ error: cancelled.error.message }, { status: 400 });
}
