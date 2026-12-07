import { NextResponse } from "next/server";
import { marketingDb } from "@/lib/marketing/db";
import { marketingCampaignAuth } from "@/lib/marketing/email-campaign-server";
import { isSupabaseConfigured } from "@/lib/supabase/env";

export const runtime = "nodejs";

export async function POST(request: Request) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "Supabase is not configured." }, { status: 400 });
  }
  const auth = await marketingCampaignAuth();
  if (!auth.profile) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  let body: Record<string, unknown> = {};
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Could not read that request." }, { status: 400 });
  }

  const opportunityId = typeof body.opportunityId === "string" ? body.opportunityId.trim() : "";
  if (!opportunityId) {
    return NextResponse.json({ error: "opportunityId is required." }, { status: 400 });
  }

  const { data, error } = await marketingDb(auth.supabase).rpc("attribute_lead_to_email_campaign", {
    p_company_id: auth.profile.company_id,
    p_opportunity_id: opportunityId,
    p_contact_id: typeof body.contactId === "string" ? body.contactId : null,
    p_email: typeof body.email === "string" ? body.email : null,
    p_token: typeof body.token === "string" ? body.token : null,
  });
  if (error) {
    return NextResponse.json(
      {
        error: /function|schema cache|does not exist/i.test(error.message)
          ? "Apply the marketing attribution migration first."
          : error.message,
      },
      { status: 400 },
    );
  }
  if (!data) {
    return NextResponse.json({
      ok: false,
      matched: false,
      message: "No recent campaign send matched that lead.",
    });
  }
  return NextResponse.json({ ok: true, matched: true, attribution: data });
}
