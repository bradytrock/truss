import { NextResponse } from "next/server";
import { isDropboxOAuthConfigured } from "@/lib/dropbox";
import { dropboxErrorResponse, dropboxSession } from "@/lib/dropbox-server";

export async function GET() {
  try {
    const { supabase, staffId } = await dropboxSession();
    const { data, error } = await supabase
      .from("dropbox_accounts")
      .select("dropbox_email, display_name, linked, linked_at")
      .eq("staff_id", staffId)
      .maybeSingle();
    if (error) {
      const missing = /dropbox_accounts|schema cache|could not find the/i.test(error.message);
      return NextResponse.json({
        configured: isDropboxOAuthConfigured(),
        linked: false,
        email: "",
        displayName: "",
        linkedAt: null,
        migration: missing ? "supabase/migrations/20261212120000_dropbox.sql" : null,
        error: missing ? undefined : error.message,
      });
    }
    return NextResponse.json({
      configured: isDropboxOAuthConfigured(),
      linked: Boolean(data?.linked),
      email: data?.linked ? data.dropbox_email : "",
      displayName: data?.linked ? data.display_name : "",
      linkedAt: data?.linked ? data.linked_at : null,
    });
  } catch (error) {
    return dropboxErrorResponse(error);
  }
}
