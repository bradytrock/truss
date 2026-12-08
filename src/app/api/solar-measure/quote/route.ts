import { NextResponse } from "next/server";
import { loadProfileCompany } from "@/lib/eagleview-server";
import { quoteRoofAtAddress } from "@/lib/solar-measure-server";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Rough satellite measurement and a price range. Does not create a job or an estimate. */
export async function POST(request: Request) {
  const supabase = await createClient();
  const { profile, error: authError } = await loadProfileCompany(supabase);
  if (!profile) return NextResponse.json({ error: authError || "Unauthorized." }, { status: 401 });
  const body = (await request.json().catch(() => null)) as { address?: string; lat?: number; lng?: number } | null;
  const address = body?.address?.trim() ?? "";
  const quoted = await quoteRoofAtAddress({
    supabase,
    companyId: profile.company_id,
    address,
    lat: body?.lat,
    lng: body?.lng,
  });
  if (!quoted.ok) return NextResponse.json({ error: quoted.error }, { status: quoted.status });
  return NextResponse.json({
    ok: true,
    cached: quoted.cached,
    lat: quoted.lat,
    lng: quoted.lng,
    measurement: quoted.roof,
    priceRange: quoted.priceRange,
  });
}
