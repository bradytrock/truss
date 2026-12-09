import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { jobCloseoutBlock } from "@/lib/permits";

/** Open permits that stop a job from being completed. Null when the table cannot be read. */
export async function readJobPermitCloseoutBlock(supabase: SupabaseClient<Database>, jobId: string) {
  const { data, error } = await supabase.from("permits").select("id, number, status").eq("job_id", jobId);
  if (error || !data) return null;
  return jobCloseoutBlock(data);
}
