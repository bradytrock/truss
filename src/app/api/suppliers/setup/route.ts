import { NextResponse } from "next/server";
import { loadProfileCompany } from "@/lib/eagleview-server";
import {
  isMissingSupplierConnections,
  missingSupplierConnectionsMessage,
  parseSupplierProvider,
  supplierCredentialGaps,
  supplierProviderDefinition,
  type SupplierProvider,
} from "@/lib/supplier-integrations";
import {
  listSupplierConnections,
  loadSupplierConnection,
  publicSupplierConnection,
  supplierApiKeyHint,
} from "@/lib/supplier-server";
import { createClient } from "@/lib/supabase/server";
import type { SeatRole } from "@/lib/types";
import { canManageSettings } from "@/lib/visibility";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function schemaMissing(error: { message?: string; code?: string } | null | undefined) {
  if (!isMissingSupplierConnections(error)) return null;
  return NextResponse.json({ configured: false, sql: missingSupplierConnectionsMessage() });
}

function readProvider(request: Request, body?: Record<string, unknown> | null): SupplierProvider | null {
  const url = new URL(request.url);
  return parseSupplierProvider(url.searchParams.get("provider") ?? body?.provider);
}

export async function GET(request: Request) {
  const supabase = await createClient();
  const { profile, error: authError } = await loadProfileCompany(supabase);
  if (!profile) return NextResponse.json({ error: authError || "Unauthorized." }, { status: 401 });

  const role = (profile.role as SeatRole | undefined) ?? "project_manager";
  const admin = canManageSettings(role);
  const provider = readProvider(request);

  // Full directory is admin-only. Anyone signed in can read one provider's public status
  // so material-order send can say whether credentials are saved.
  if (!provider) {
    if (!admin) {
      return NextResponse.json({ error: "Only a company admin can list supplier connections." }, { status: 403 });
    }
    const listed = await listSupplierConnections(supabase, profile.company_id);
    const missing = schemaMissing(listed.error);
    if (missing) return missing;
    if (listed.error) return NextResponse.json({ error: listed.error.message }, { status: 400 });
    return NextResponse.json({ connections: listed.rows, sql: null });
  }

  const definition = supplierProviderDefinition(provider);
  const { row, error } = await loadSupplierConnection(supabase, profile.company_id, provider);
  const missing = schemaMissing(error);
  if (missing) return missing;
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  return NextResponse.json({
    provider,
    definition: admin && definition
      ? {
          id: definition.id,
          name: definition.name,
          emptyState: definition.emptyState,
          partnerNeeds: definition.partnerNeeds,
          credentials: definition.credentials,
          apiReady: definition.apiReady,
        }
      : definition
        ? { id: definition.id, name: definition.name, apiReady: definition.apiReady }
        : null,
    connection: publicSupplierConnection(row),
    sql: null,
  });
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const { profile, error: authError } = await loadProfileCompany(supabase);
  if (!profile) return NextResponse.json({ error: authError || "Unauthorized." }, { status: 401 });

  const role = (profile.role as SeatRole | undefined) ?? "project_manager";
  if (!canManageSettings(role)) {
    return NextResponse.json({ error: "Only a company admin can change supplier settings." }, { status: 403 });
  }

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const provider = readProvider(request, body);
  if (!provider) {
    return NextResponse.json({ error: "Choose a supplier integration." }, { status: 400 });
  }
  const definition = supplierProviderDefinition(provider);
  if (!definition) {
    return NextResponse.json({ error: "Unknown supplier." }, { status: 400 });
  }

  const { row, error: loadError } = await loadSupplierConnection(supabase, profile.company_id, provider);
  const missingLoad = schemaMissing(loadError);
  if (missingLoad) {
    return NextResponse.json({ error: missingSupplierConnectionsMessage(), sql: missingSupplierConnectionsMessage() }, { status: 400 });
  }
  if (loadError) return NextResponse.json({ error: loadError.message }, { status: 400 });

  if (body?.disconnect === true) {
    const { error } = await supabase.from("supplier_connections").upsert(
      {
        company_id: profile.company_id,
        provider,
        account_number: "",
        branch: "",
        username: "",
        api_key: "",
        api_key_hint: "",
        notes: typeof body.notes === "string" ? body.notes : row?.notes ?? "",
        linked: false,
        linked_at: null,
        linked_by: "",
        updated_at: new Date().toISOString(),
      },
      { onConflict: "company_id,provider" },
    );
    if (error) {
      if (isMissingSupplierConnections(error)) {
        return NextResponse.json({ error: missingSupplierConnectionsMessage(), sql: missingSupplierConnectionsMessage() }, { status: 400 });
      }
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    return NextResponse.json({ ok: true, linked: false, connection: null, provider });
  }

  const accountNumber =
    typeof body?.accountNumber === "string" ? body.accountNumber.trim() : row?.account_number ?? "";
  const branch = typeof body?.branch === "string" ? body.branch.trim() : row?.branch ?? "";
  const username = typeof body?.username === "string" ? body.username.trim() : row?.username ?? "";
  const pastedKey = typeof body?.apiKey === "string" ? body.apiKey.trim() : "";
  const apiKey = pastedKey || row?.api_key || "";
  const notes = typeof body?.notes === "string" ? body.notes.trim() : row?.notes ?? "";

  const gaps = supplierCredentialGaps(definition, {
    accountNumber,
    branch,
    username,
    apiKey,
  });
  if (gaps.length) {
    return NextResponse.json(
      { error: `Add ${gaps.join(", ")} before connecting ${definition.name}.` },
      { status: 400 },
    );
  }

  const now = new Date().toISOString();
  const { data, error } = await supabase
    .from("supplier_connections")
    .upsert(
      {
        company_id: profile.company_id,
        provider,
        account_number: accountNumber,
        branch,
        username,
        api_key: apiKey,
        api_key_hint: supplierApiKeyHint(apiKey),
        notes,
        linked: true,
        linked_at: row?.linked_at ?? now,
        linked_by: profile.full_name || "admin",
        updated_at: now,
      },
      { onConflict: "company_id,provider" },
    )
    .select("*")
    .single();

  if (error) {
    if (isMissingSupplierConnections(error)) {
      return NextResponse.json({ error: missingSupplierConnectionsMessage(), sql: missingSupplierConnectionsMessage() }, { status: 400 });
    }
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({
    ok: true,
    linked: true,
    provider,
    connection: publicSupplierConnection(data),
    apiReady: definition.apiReady,
    message: definition.apiReady
      ? `${definition.name} is connected.`
      : `${definition.name} credentials are saved. Live portal submit stays off until partner API access is approved — orders still email the PDF.`,
  });
}
