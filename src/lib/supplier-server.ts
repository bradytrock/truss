import type { SupabaseClient } from "@supabase/supabase-js";
import {
  parseSupplierProvider,
  type SupplierConnectionPublic,
  type SupplierProvider,
} from "@/lib/supplier-integrations";
import type { Database } from "@/lib/supabase/database.types";

type SupplierRow = Database["public"]["Tables"]["supplier_connections"]["Row"];

function hintForSecret(value: string) {
  const trimmed = value.trim();
  if (!trimmed) return "";
  if (trimmed.length <= 4) return "••••";
  return `••••${trimmed.slice(-4)}`;
}

export function publicSupplierConnection(row: SupplierRow | null | undefined): SupplierConnectionPublic | null {
  if (!row) return null;
  const provider = parseSupplierProvider(row.provider);
  if (!provider) return null;
  return {
    provider,
    accountNumber: row.account_number ?? "",
    branch: row.branch ?? "",
    username: row.username ?? "",
    apiKeyHint: row.api_key_hint || hintForSecret(row.api_key),
    notes: row.notes ?? "",
    linked: Boolean(row.linked),
    linkedAt: row.linked_at,
    linkedBy: row.linked_by ?? "",
    updatedAt: row.updated_at ?? null,
  };
}

export async function loadSupplierConnection(
  supabase: SupabaseClient<Database>,
  companyId: string,
  provider: SupplierProvider,
) {
  const { data, error } = await supabase
    .from("supplier_connections")
    .select("*")
    .eq("company_id", companyId)
    .eq("provider", provider)
    .maybeSingle();
  return { row: (data as SupplierRow | null) ?? null, error };
}

export async function listSupplierConnections(supabase: SupabaseClient<Database>, companyId: string) {
  const { data, error } = await supabase.from("supplier_connections").select("*").eq("company_id", companyId);
  return {
    rows: ((data as SupplierRow[] | null) ?? []).map(publicSupplierConnection).filter(Boolean) as SupplierConnectionPublic[],
    error,
  };
}

export function supplierApiKeyHint(apiKey: string) {
  return hintForSecret(apiKey);
}
