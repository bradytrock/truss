import { NextResponse } from "next/server";
import { requireInsuranceAccess } from "@/lib/scope-review/auth";
import { assertScopeReviewDownloadOnly } from "@/lib/scope-review/no-send";
import { loadAnalytics } from "@/lib/scope-review/store";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  assertScopeReviewDownloadOnly();
  try {
    const supabase = await createClient();
    const access = await requireInsuranceAccess(supabase);
    if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
    const analytics = await loadAnalytics(supabase, access.profile.company_id);
    return NextResponse.json(analytics);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not load scope analytics.";
    const missing = message.includes("not in the database yet");
    return NextResponse.json({ error: message }, { status: missing ? 503 : 500 });
  }
}
