import { loadProfileCompany } from "@/lib/eagleview-server";
import type { Database } from "@/lib/supabase/database.types";
import type { SupabaseClient } from "@supabase/supabase-js";
import { SEAT_ROLES, type SeatRole } from "@/lib/types";
import { canManageSettings, canViewInsurance } from "@/lib/visibility";
import { assertScopeReviewDownloadOnly } from "./no-send.ts";

export type ScopeProfile = {
  id: string;
  company_id: string;
  full_name: string;
  role: string;
  staff_id: string | null;
};

function asRole(value: string | null | undefined): SeatRole | undefined {
  if (!value) return undefined;
  return (SEAT_ROLES as readonly string[]).includes(value) ? (value as SeatRole) : undefined;
}

export async function requireInsuranceAccess(supabase: SupabaseClient<Database>) {
  assertScopeReviewDownloadOnly();
  const { profile, error } = await loadProfileCompany(supabase);
  if (!profile?.company_id) {
    return { ok: false as const, status: 401, error: error || "Sign in to continue." };
  }
  const role = asRole(profile.role);
  if (!canViewInsurance(role)) {
    return { ok: false as const, status: 403, error: "Insurance scope review is not available for this seat." };
  }
  return { ok: true as const, profile: profile as ScopeProfile, role };
}

export async function requireScopeSettings(supabase: SupabaseClient<Database>) {
  const access = await requireInsuranceAccess(supabase);
  if (!access.ok) return access;
  if (!access.role || !canManageSettings(access.role)) {
    return { ok: false as const, status: 403, error: "Company admins edit scope rules." };
  }
  return access;
}
