import { NextResponse } from "next/server";
import {
  listSocialPosts,
  publishSocialPost,
  upsertSocialPost,
  type SocialChannel,
} from "@/lib/marketing/social-server";
import { isSupabaseConfigured } from "@/lib/supabase/env";

export const runtime = "nodejs";
export const maxDuration = 60;

function asChannels(value: unknown): SocialChannel[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (item): item is SocialChannel =>
      item === "facebook" || item === "instagram" || item === "google",
  );
}

export async function GET() {
  if (!isSupabaseConfigured()) return NextResponse.json({ posts: [] });
  const result = await listSocialPosts();
  if ("error" in result && result.error) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }
  return NextResponse.json(result);
}

export async function POST(request: Request) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "Connect Supabase before saving social posts." }, { status: 400 });
  }
  let body: Record<string, unknown> = {};
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Could not read that request." }, { status: 400 });
  }

  if (body.action === "publish" && typeof body.id === "string") {
    const result = await publishSocialPost(body.id, { force: Boolean(body.force) });
    if ("error" in result && result.error && result.status !== 200) {
      return NextResponse.json({ error: result.error, results: "results" in result ? result.results : [] }, { status: result.status });
    }
    return NextResponse.json(result);
  }

  const id = typeof body.id === "string" ? body.id.trim() : "";
  if (!id) return NextResponse.json({ error: "Missing post id." }, { status: 400 });
  const status = typeof body.status === "string" ? body.status : "idea";
  if (!["idea", "scheduled", "posted", "failed", "publishing"].includes(status)) {
    return NextResponse.json({ error: "Unknown post status." }, { status: 400 });
  }

  const result = await upsertSocialPost({
    id,
    title: typeof body.title === "string" ? body.title : "",
    body: typeof body.body === "string" ? body.body : "",
    channels: asChannels(body.channels),
    photoUrls: Array.isArray(body.photoUrls)
      ? body.photoUrls.filter((item): item is string => typeof item === "string")
      : [],
    jobId: typeof body.jobId === "string" ? body.jobId : null,
    materialId: typeof body.materialId === "string" ? body.materialId : null,
    status: status as "idea" | "scheduled" | "posted" | "failed" | "publishing",
    scheduledFor: typeof body.scheduledFor === "string" ? body.scheduledFor : undefined,
  });
  if ("error" in result && result.error) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }

  if (body.publishNow === true && result.post) {
    const published = await publishSocialPost(result.post.id, { force: true });
    return NextResponse.json({ ...result, publish: published });
  }

  return NextResponse.json(result);
}
