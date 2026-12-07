import { NextResponse } from "next/server";
import { isQboOAuthConfigured, qboCredentialChecklist, qboRedirectUri, qboRequestOrigin } from "@/lib/qbo";
import { loadEntityMaps, loadQboConnection } from "@/lib/qbo-server";
import { loadProfileCompany } from "@/lib/eagleview-server";
import { createClient } from "@/lib/supabase/server";
import { canManageSettings, canViewAccounting } from "@/lib/visibility";
import { isMissingQbo, missingQboMessage } from "@/lib/supabase/schema-errors";
import type { SeatRole } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const configured = isQboOAuthConfigured();
  const origin = qboRequestOrigin(request);
  const checklist = qboCredentialChecklist(configured);
  const supabase = await createClient();
  const { profile, error: authError } = await loadProfileCompany(supabase);
  if (!profile) {
    return NextResponse.json({ error: authError || "Unauthorized.", configured, checklist }, { status: 401 });
  }

  const { connection, error } = await loadQboConnection(supabase, profile.company_id);
  if (error) {
    if (isMissingQbo(error)) {
      return NextResponse.json({
        configured,
        linked: false,
        sql: missingQboMessage(),
        checklist,
        redirectUri: qboRedirectUri(origin),
        maps: [],
      });
    }
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  const { maps } = await loadEntityMaps(supabase, profile.company_id);
  return NextResponse.json({
    configured,
    linked: Boolean(connection?.linked),
    connection,
    checklist,
    redirectUri: qboRedirectUri(origin),
    maps: maps.map((row) => ({
      kind: row.kind,
      localId: row.local_id,
      qboId: row.qbo_id,
      displayName: row.display_name,
      syncToken: row.qbo_sync_token,
    })),
    sql: null,
  });
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const { profile, error: authError } = await loadProfileCompany(supabase);
  if (!profile) {
    return NextResponse.json({ error: authError || "Unauthorized." }, { status: 401 });
  }
  const role = (profile.role as SeatRole | undefined) ?? "project_manager";
  if (!canManageSettings(role) && !canViewAccounting(role)) {
    return NextResponse.json({ error: "Only accounting or a company admin can change QuickBooks Online settings." }, { status: 403 });
  }

  const body = (await request.json().catch(() => null)) as
    | {
        preferred?: boolean;
        defaultItemName?: string;
        defaultIncomeAccount?: string;
        defaultExpenseAccount?: string;
        clearMapId?: { kind: string; localId: string };
      }
    | null;

  if (body?.clearMapId?.kind && body.clearMapId.localId) {
    const { error } = await supabase
      .from("qbo_entity_maps")
      .delete()
      .eq("company_id", profile.company_id)
      .eq("kind", body.clearMapId.kind)
      .eq("local_id", body.clearMapId.localId);
    if (error) {
      if (isMissingQbo(error)) {
        return NextResponse.json({ error: missingQboMessage(), sql: missingQboMessage() }, { status: 400 });
      }
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
  }

  const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (typeof body?.preferred === "boolean") patch.preferred = body.preferred;
  if (typeof body?.defaultItemName === "string") patch.default_item_name = body.defaultItemName.trim() || "Services";
  if (typeof body?.defaultIncomeAccount === "string") {
    patch.default_income_account = body.defaultIncomeAccount.trim() || "Services";
  }
  if (typeof body?.defaultExpenseAccount === "string") {
    patch.default_expense_account = body.defaultExpenseAccount.trim() || "Cost of Goods Sold";
  }

  if (Object.keys(patch).length > 1) {
    const { error } = await supabase.from("qbo_connections").upsert({
      company_id: profile.company_id,
      ...patch,
    });
    if (error) {
      if (isMissingQbo(error)) {
        return NextResponse.json({ error: missingQboMessage(), sql: missingQboMessage() }, { status: 400 });
      }
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
  }

  const { connection } = await loadQboConnection(supabase, profile.company_id);
  const { maps } = await loadEntityMaps(supabase, profile.company_id);
  return NextResponse.json({
    ok: true,
    linked: Boolean(connection?.linked),
    connection,
    maps: maps.map((row) => ({
      kind: row.kind,
      localId: row.local_id,
      qboId: row.qbo_id,
      displayName: row.display_name,
      syncToken: row.qbo_sync_token,
    })),
  });
}
