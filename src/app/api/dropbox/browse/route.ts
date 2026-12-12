import { NextResponse } from "next/server";
import { dropboxCredentials, dropboxErrorResponse, dropboxSession, listDropboxFolder } from "@/lib/dropbox-server";

export async function GET(request: Request) {
  try {
    const { supabase } = await dropboxSession();
    const creds = await dropboxCredentials(supabase);
    const url = new URL(request.url);
    const folderId = url.searchParams.get("folderId");
    const cursor = url.searchParams.get("cursor") || undefined;
    const page = await listDropboxFolder(creds.accessToken, folderId, cursor, creds.rootNamespaceId);
    return NextResponse.json(page);
  } catch (error) {
    return dropboxErrorResponse(error);
  }
}
