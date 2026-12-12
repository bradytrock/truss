import { NextResponse } from "next/server";
import { dropboxFolderId } from "@/lib/dropbox";
import {
  DropboxRequestError,
  dropboxCredentials,
  dropboxErrorResponse,
  dropboxMetadata,
  dropboxSession,
  jobDropboxFolder,
  listDropboxFolder,
} from "@/lib/dropbox-server";

export async function GET(request: Request) {
  try {
    const { supabase } = await dropboxSession();
    const jobId = new URL(request.url).searchParams.get("jobId") ?? "";
    if (!jobId) return NextResponse.json({ error: "Missing job." }, { status: 400 });
    const folder = await jobDropboxFolder(supabase, jobId);
    const { data: events, error: eventError } = await supabase
      .from("dropbox_events")
      .select("id, actor_name, dropbox_email, action, file_name, folder_path, created_at")
      .eq("job_id", jobId)
      .order("created_at", { ascending: false })
      .limit(20);
    if (eventError && !/dropbox_events|schema cache|could not find the/i.test(eventError.message)) {
      return NextResponse.json({ error: eventError.message }, { status: 400 });
    }
    const linked = folder
      ? {
          id: folder.folder_id,
          name: folder.folder_name,
          path: folder.folder_path,
          linkedByEmail: folder.linked_by_email,
          linkedAt: folder.linked_at,
        }
      : null;
    if (!folder || !linked) {
      return NextResponse.json({ folder: null, entries: [], cursor: "", hasMore: false, events: events ?? [] });
    }
    let creds;
    try {
      creds = await dropboxCredentials(supabase);
    } catch (error) {
      if (error instanceof DropboxRequestError) {
        return NextResponse.json({
          folder: linked,
          entries: [],
          cursor: "",
          hasMore: false,
          events: events ?? [],
          error: error.message,
        });
      }
      throw error;
    }
    try {
      const cursor = new URL(request.url).searchParams.get("cursor") || undefined;
      const page = await listDropboxFolder(creds.accessToken, folder.folder_id, cursor, creds.rootNamespaceId);
      return NextResponse.json({ folder: linked, ...page, events: events ?? [] });
    } catch (error) {
      const message = error instanceof DropboxRequestError ? error.message : "Could not list that Dropbox folder.";
      return NextResponse.json({
        folder: linked,
        entries: [],
        cursor: "",
        hasMore: false,
        events: events ?? [],
        error: message,
      });
    }
  } catch (error) {
    return dropboxErrorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    const { supabase } = await dropboxSession();
    const body = (await request.json()) as { jobId?: string; folderId?: string };
    const folderId = dropboxFolderId(body.folderId);
    if (!body.jobId || !folderId) {
      return NextResponse.json({ error: "Choose a Dropbox folder for this job." }, { status: 400 });
    }
    const creds = await dropboxCredentials(supabase);
    const meta = await dropboxMetadata(creds.accessToken, folderId, creds.rootNamespaceId);
    if (meta.tag !== "folder") {
      return NextResponse.json({ error: "Choose a folder, not a file." }, { status: 400 });
    }
    if (meta.access !== "full") {
      return NextResponse.json(
        { error: "Open a folder inside that one. Your Dropbox account cannot use this folder itself." },
        { status: 400 },
      );
    }
    if (!meta.pathLower || meta.pathLower === "/") {
      return NextResponse.json({ error: "Link a job folder inside Dropbox, not the whole account." }, { status: 400 });
    }
    const { data, error } = await supabase.rpc("link_job_dropbox_folder", {
      p_job_id: body.jobId,
      p_folder_id: meta.id,
      p_folder_path: meta.pathDisplay || meta.pathLower,
      p_folder_name: meta.name || "Dropbox folder",
    });
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({
      ok: true,
      id: data,
      folder: { id: meta.id, name: meta.name, path: meta.pathDisplay || meta.pathLower },
    });
  } catch (error) {
    return dropboxErrorResponse(error);
  }
}

export async function DELETE(request: Request) {
  try {
    const { supabase } = await dropboxSession();
    const body = (await request.json()) as { jobId?: string };
    if (!body.jobId) return NextResponse.json({ error: "Missing job." }, { status: 400 });
    const { error } = await supabase.rpc("unlink_job_dropbox_folder", { p_job_id: body.jobId });
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return dropboxErrorResponse(error);
  }
}
