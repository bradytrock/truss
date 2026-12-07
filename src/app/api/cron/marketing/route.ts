import { NextResponse } from "next/server";
import { processDueDripEnrollments } from "@/lib/marketing/drip-server";
import { processDueSocialPosts } from "@/lib/marketing/social-server";
import { readSessionUser } from "@/lib/session-user";
import { createClient } from "@/lib/supabase/server";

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
    const supabase = await createClient();
    const user = await readSessionUser(supabase);
    return Boolean(user);
  } catch {
    return false;
  }
}

export async function GET(request: Request) {
  if (!cronAuthorized(request) && !(await staffAuthorized())) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }

  const [social, drips] = await Promise.all([
    processDueSocialPosts(20),
    processDueDripEnrollments(40),
  ]);

  return NextResponse.json({
    ok: true,
    social,
    drips,
  });
}

export async function POST(request: Request) {
  return GET(request);
}
