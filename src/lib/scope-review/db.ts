import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { assertScopeReviewDownloadOnly } from "./no-send.ts";

export const SCOPE_REVIEW_MIGRATIONS = [
  "supabase/migrations/20261208010000_insurance_scope_review.sql",
  "supabase/migrations/20261208020000_job_photo_ai.sql",
  "supabase/migrations/20261208030000_roof_accessory_counts.sql",
] as const;

/** Tables from the scope-review migrations are not in the generated Database type yet. */
export type ScopeQuery = {
  select: (columns?: string) => ScopeQuery;
  insert: (row: Record<string, unknown> | Array<Record<string, unknown>>) => ScopeQuery;
  update: (row: Record<string, unknown>) => ScopeQuery;
  upsert: (row: Record<string, unknown>, options?: { onConflict?: string }) => ScopeQuery;
  delete: () => ScopeQuery;
  eq: (column: string, value: unknown) => ScopeQuery;
  lt: (column: string, value: unknown) => ScopeQuery;
  in: (column: string, value: unknown[]) => ScopeQuery;
  order: (column: string, options?: { ascending?: boolean }) => ScopeQuery;
  limit: (count: number) => ScopeQuery;
  maybeSingle: () => Promise<{ data: Record<string, unknown> | null; error: QueryError }>;
  single: () => Promise<{ data: Record<string, unknown> | null; error: QueryError }>;
  then: Promise<{ data: Record<string, unknown>[] | null; error: QueryError }>["then"];
};

export type QueryError = { message: string; code?: string } | null;

type LooseClient = {
  from: (table: string) => ScopeQuery;
};

export function scopeDb(supabase: SupabaseClient<Database>) {
  assertScopeReviewDownloadOnly();
  return supabase as unknown as LooseClient;
}

export function isMissingScopeTable(error: QueryError) {
  if (!error) return false;
  const message = (error.message ?? "").toLowerCase();
  return (
    error.code === "42P01" ||
    error.code === "PGRST204" ||
    error.code === "PGRST205" ||
    message.includes("schema cache") ||
    message.includes("could not find") ||
    message.includes("does not exist")
  );
}

export function missingScopeSchemaMessage() {
  return `Scope review is not in the database yet. Run ${SCOPE_REVIEW_MIGRATIONS.join(", then ")} in the SQL editor. Do not apply them to production from the app.`;
}

export async function rowsOf(query: ScopeQuery) {
  const result = await query;
  return { data: (result.data ?? []) as Record<string, unknown>[], error: result.error };
}
