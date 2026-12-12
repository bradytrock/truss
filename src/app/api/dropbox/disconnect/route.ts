import { NextResponse } from "next/server";
import { dropboxCredentials, dropboxErrorResponse, dropboxSession, revokeDropboxToken } from "@/lib/dropbox-server";

export async function POST() {
  try {
    const { supabase } = await dropboxSession();
    try {
      const creds = await dropboxCredentials(supabase);
      await revokeDropboxToken(creds.accessToken);
    } catch {
      // Disconnect still clears the local tokens when Dropbox is already unreachable.
    }
    const { error } = await supabase.rpc("disconnect_dropbox");
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return dropboxErrorResponse(error);
  }
}
