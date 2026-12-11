import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { appOrigin } from "@/lib/app-origin";
import {
  internalMailboxFor,
  isInternalPermitMailbox,
  parseSweepContext,
  planPermitSweep,
  utcDay,
} from "@/lib/permits";
import { deliverPermitEmails } from "@/lib/permits-send";
import { readSessionUser } from "@/lib/session-user";
import type { Database, Json } from "@/lib/supabase/database.types";
import { getSupabaseUrl } from "@/lib/supabase/env";
import { createClient as createServerClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

function cronAuthorized(request: Request) {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return false;
  const header = request.headers.get("authorization")?.trim() ?? "";
  if (header === `Bearer ${secret}`) return true;
  return new URL(request.url).searchParams.get("secret") === secret;
}

async function staffAuthorized() {
  try {
    const supabase = await createServerClient();
    const user = await readSessionUser(supabase);
    return Boolean(user);
  } catch {
    return false;
  }
}

/** Service role only. permit_sweep_context and permit_commit_sweep are not granted to anon. */
function serviceClient() {
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ?? "";
  const url = getSupabaseUrl();
  if (!serviceKey || !url) return null;
  return createClient<Database>(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function commitEmails(value: unknown) {
  if (!value || typeof value !== "object") return [];
  const emails = (value as { emails?: unknown }).emails;
  if (!Array.isArray(emails)) return [];
  const messages: Array<{ to: string; subject: string; body: string; href: string; staffId: string }> = [];
  for (const item of emails) {
    if (!item || typeof item !== "object") continue;
    const row = item as Record<string, unknown>;
    const to = typeof row.to === "string" ? row.to.trim() : "";
    const subject = typeof row.subject === "string" ? row.subject : "";
    const body = typeof row.body === "string" ? row.body : "";
    const href = typeof row.href === "string" ? row.href : "/permits";
    const staffId = typeof row.staffId === "string" ? row.staffId : "";
    if (!to || !subject || !staffId) continue;
    messages.push({ to, subject, body, href, staffId });
  }
  return messages;
}

/**
 * Daily permit sweep. Reminders are 30, 14, 7, and 1 days before expiration.
 * The assignee is first. At 7 and 1 days the company notification list is added.
 * Past-due permits are marked Expired. A permit with no inspection activity for
 * 150 days gets one warning. Each reminder kind is recorded once.
 */
export async function GET(request: Request) {
  if (!cronAuthorized(request) && !(await staffAuthorized())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const supabase = serviceClient();
  if (!supabase) {
    return NextResponse.json(
      { error: "SUPABASE_SERVICE_ROLE_KEY is not set.", reminded: 0 },
      { status: 500 },
    );
  }
  const contextResult = await supabase.rpc("permit_sweep_context");
  if (contextResult.error) {
    return NextResponse.json({ error: contextResult.error.message, reminded: 0 }, { status: 500 });
  }
  const context = parseSweepContext(contextResult.data, utcDay());
  const actions = planPermitSweep({ today: context.today, companies: context.companies });
  const allowed = new Set<string>();
  const replyByStaff = new Map<string, string>();
  for (const company of context.companies) {
    const reply = isInternalPermitMailbox(company.companyEmail) ? company.companyEmail.trim().toLowerCase() : "";
    for (const member of company.staff) {
      const email = internalMailboxFor(company.staff, member.id);
      if (email) allowed.add(email);
      if (reply) replyByStaff.set(member.id, reply);
    }
  }

  const committed = await supabase.rpc("permit_commit_sweep", {
    p_plan: { today: context.today, actions } as unknown as Json,
  });
  if (committed.error) {
    return NextResponse.json({ error: committed.error.message, planned: actions.length }, { status: 500 });
  }

  const origin = (await appOrigin()) || "https://crmtrock.com";
  const messages = commitEmails(committed.data).map((message) => ({
    ...message,
    replyTo: replyByStaff.get(message.staffId) || "",
  }));
  const delivery = await deliverPermitEmails({
    messages,
    allowed,
    origin,
    fromName: "TheRoofingCRM",
  });

  return NextResponse.json({
    today: context.today,
    companies: context.companies.length,
    planned: actions.length,
    emailed: delivery.sent,
    skipped: delivery.skipped,
  });
}
