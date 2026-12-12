import { NextResponse } from "next/server";
import { dropboxFileId, mimeFromFileName } from "@/lib/dropbox";
import {
  assertDropboxFileInFolder,
  copyDropboxFileToJob,
  downloadDropboxFile,
  dropboxCredentials,
  dropboxErrorResponse,
  dropboxSession,
  jobDropboxFolder,
} from "@/lib/dropbox-server";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(request: Request) {
  try {
    const { supabase, profile } = await dropboxSession();
    const body = (await request.json()) as { jobId?: string; fileId?: string };
    const fileId = dropboxFileId(body.fileId);
    if (!body.jobId || !fileId) {
      return NextResponse.json({ error: "Choose a Dropbox file to copy onto the job." }, { status: 400 });
    }
    const folder = await jobDropboxFolder(supabase, body.jobId);
    if (!folder) return NextResponse.json({ error: "Link a Dropbox folder on this job first." }, { status: 400 });

    const creds = await dropboxCredentials(supabase);
    const meta = await assertDropboxFileInFolder(creds.accessToken, folder.folder_id, fileId, creds.rootNamespaceId);
    const downloaded = await downloadDropboxFile(creds.accessToken, meta.id, creds.rootNamespaceId);
    const saved = await copyDropboxFileToJob({
      supabase,
      companyId: profile.company_id,
      uploadedBy: profile.id,
      createdBy: profile.full_name || creds.displayName || creds.email,
      jobId: body.jobId,
      fileName: meta.name || downloaded.name,
      bytes: downloaded.bytes,
      contentType: mimeFromFileName(meta.name || downloaded.name),
    });
    const { error } = await supabase.rpc("record_dropbox_event", {
      p_job_id: body.jobId,
      p_action: "copied_to_files",
      p_folder_id: folder.folder_id,
      p_folder_path: folder.folder_path,
      p_file_id: meta.id,
      p_file_name: saved.name,
    });
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({ ok: true, file: saved });
  } catch (error) {
    return dropboxErrorResponse(error);
  }
}
