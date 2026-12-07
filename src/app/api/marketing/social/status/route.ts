import { NextResponse } from "next/server";
import { getSocialStatus, listSocialPosts } from "@/lib/marketing/social-server";
import { isSupabaseConfigured } from "@/lib/supabase/env";

export const runtime = "nodejs";

export async function GET() {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({
      metaConfigured: false,
      googleConfigured: false,
      accounts: [],
      posts: [],
      needs: [],
      schemaReady: false,
    });
  }
  const [status, posts] = await Promise.all([getSocialStatus(), listSocialPosts()]);
  if ("error" in status && status.error) {
    return NextResponse.json({ error: status.error }, { status: status.status });
  }
  if ("error" in posts && posts.error) {
    return NextResponse.json({ error: posts.error }, { status: posts.status });
  }
  return NextResponse.json({ ...status, posts: "posts" in posts ? posts.posts : [] });
}
