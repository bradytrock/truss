import { NextResponse } from "next/server";
import { loadInvoiceTextPay, prepareInvoiceTextPay } from "@/lib/text-to-pay-link";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: RouteContext) {
  const { id } = await context.params;
  const loaded = await loadInvoiceTextPay(id);
  if (!loaded.ok) return NextResponse.json({ error: loaded.error }, { status: loaded.status });
  return NextResponse.json({ ok: true, links: loaded.links });
}

/** Creates or reuses a Checkout link. This route never sends a text. */
export async function POST(request: Request, context: RouteContext) {
  const { id } = await context.params;
  const prepared = await prepareInvoiceTextPay({ invoiceId: id, request });
  if (!prepared.ok) return NextResponse.json({ error: prepared.error }, { status: prepared.status });
  return NextResponse.json({ ok: true, reused: prepared.reused, sent: false, link: prepared.link });
}
