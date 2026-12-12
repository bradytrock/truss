import { NextResponse } from "next/server";
import {
  dropboxCredentials,
  dropboxErrorResponse,
  dropboxSession,
  jobDropboxFolder,
  readJobFileBytes,
  uploadDropboxBytes,
} from "@/lib/dropbox-server";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(request: Request) {
  try {
    const { supabase } = await dropboxSession();
    const form = await request.formData();
    const jobId = String(form.get("jobId") ?? "").trim();
    const jobFileId = String(form.get("jobFileId") ?? "").trim();
    const file = form.get("file");
    if (!jobId) return NextResponse.json({ error: "Missing job." }, { status: 400 });

    const folder = await jobDropboxFolder(supabase, jobId);
    if (!folder) return NextResponse.json({ error: "Link a Dropbox folder on this job first." }, { status: 400 });
    const creds = await dropboxCredentials(supabase);

    let name = "";
    let bytes: Uint8Array;
    if (jobFileId) {
      const stored = await readJobFileBytes(supabase, jobId, jobFileId);
      name = stored.name;
      bytes = stored.bytes;
    } else if (file instanceof File) {
      name = file.name;
      bytes = new Uint8Array(await file.arrayBuffer());
    } else {
      return NextResponse.json({ error: "Choose a file to upload to Dropbox." }, { status: 400 });
    }

    const saved = await uploadDropboxBytes(creds.accessToken, folder.folder_id, name, bytes, creds.rootNamespaceId);
    const { error } = await supabase.rpc("record_dropbox_event", {
      p_job_id: jobId,
      p_action: "uploaded",
      p_folder_id: folder.folder_id,
      p_folder_path: folder.folder_path,
      p_file_id: saved.id,
      p_file_name: saved.name,
    });
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({ ok: true, file: saved });
  } catch (error) {
    return dropboxErrorResponse(error);
  }
}
