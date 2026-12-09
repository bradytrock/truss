import { NextResponse } from "next/server";
import { sendInvoiceTextPay } from "@/lib/text-to-pay-send";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: RouteContext) {
  const { id } = await context.params;
  const body = (await request.json().catch(() => null)) as {
    confirm?: boolean;
    linkId?: string;
    content?: string;
    recipients?: { to?: string; name?: string; contactId?: string | null }[];
  } | null;
  const sent = await sendInvoiceTextPay({
    invoiceId: id,
    confirm: body?.confirm === true,
    linkId: typeof body?.linkId === "string" ? body.linkId : "",
    content: typeof body?.content === "string" ? body.content : "",
    recipients: Array.isArray(body?.recipients) ? body.recipients : [],
  });
  if (!sent.ok) return NextResponse.json({ error: sent.error, results: sent.results }, { status: sent.status });
  return NextResponse.json({ ok: true, results: sent.results });
}
