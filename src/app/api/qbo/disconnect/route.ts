import { NextResponse } from "next/server";
import { disconnectQboCompany } from "@/lib/qbo-server";
import { loadProfileCompany } from "@/lib/eagleview-server";
import { createClient } from "@/lib/supabase/server";
import { canManageSettings, canViewAccounting } from "@/lib/visibility";
import { isMissingQbo, missingQboMessage } from "@/lib/supabase/schema-errors";
import type { SeatRole } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST() {
  const supabase = await createClient();
  const { profile, error: authError } = await loadProfileCompany(supabase);
  if (!profile) {
    return NextResponse.json({ error: authError || "Unauthorized." }, { status: 401 });
  }
  const role = (profile.role as SeatRole | undefined) ?? "project_manager";
  if (!canManageSettings(role) && !canViewAccounting(role)) {
    return NextResponse.json({ error: "Only accounting or a company admin can disconnect QuickBooks Online." }, { status: 403 });
  }
  try {
    await disconnectQboCompany(supabase);
    return NextResponse.json({ ok: true, linked: false });
  } catch (error) {
    if (isMissingQbo(error as { message?: string; code?: string })) {
      return NextResponse.json({ error: missingQboMessage(), sql: missingQboMessage() }, { status: 400 });
    }
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not disconnect QuickBooks Online." },
      { status: 400 },
    );
  }
}
