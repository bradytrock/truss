import { NextResponse } from "next/server";
import { eagleviewMockAllowed, eagleviewNotConfiguredPayload } from "@/lib/eagleview";
import {
  loadProfileCompany,
  syncEagleviewOrderReport,
} from "@/lib/eagleview-server";
import { createClient } from "@/lib/supabase/server";
import {
  isMissingEagleview,
  missingEagleviewMessage,
} from "@/lib/supabase/schema-errors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Pull measurements (+ PDF) for a ready / in-progress order. */
export async function POST(request: Request) {
  const supabase = await createClient();
  const { profile, error: authError } = await loadProfileCompany(supabase);
  if (!profile) {
    return NextResponse.json({ error: authError || "Unauthorized." }, { status: 401 });
  }

  const body = (await request.json().catch(() => null)) as { orderId?: string } | null;
  const orderId = typeof body?.orderId === "string" ? body.orderId.trim() : "";
  if (!orderId) {
    return NextResponse.json({ error: "Pick an EagleView order." }, { status: 400 });
  }

  const { data: orderRow, error: orderError } = await supabase
    .from("eagleview_orders")
    .select("*")
    .eq("id", orderId)
    .eq("company_id", profile.company_id)
    .maybeSingle();

  if (orderError) {
    if (isMissingEagleview(orderError)) {
      return NextResponse.json({ error: missingEagleviewMessage() }, { status: 400 });
    }
    return NextResponse.json({ error: orderError.message }, { status: 400 });
  }
  if (!orderRow) {
    return NextResponse.json({ error: "That EagleView order was not found." }, { status: 404 });
  }

  if (orderRow.mocked && !eagleviewMockAllowed()) {
    return NextResponse.json(eagleviewNotConfiguredPayload(), { status: 503 });
  }

  const synced = await syncEagleviewOrderReport({
    supabase,
    companyId: profile.company_id,
    orderRow,
    actorName: profile.full_name || "",
    uploadedBy: profile.id,
    allowMock: eagleviewMockAllowed(),
  });

  if (!synced.ok) {
    const status =
      synced.code === "eagleview_mock_disabled"
        ? 503
        : synced.code === "missing_report_id"
          ? 400
          : 502;
    return NextResponse.json(
      synced.code === "eagleview_mock_disabled"
        ? eagleviewNotConfiguredPayload()
        : { error: synced.error },
      { status },
    );
  }

  return NextResponse.json({ ok: true, order: synced.order });
}
