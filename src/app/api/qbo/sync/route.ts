import { NextResponse } from "next/server";
import { loadProfileCompany } from "@/lib/eagleview-server";
import {
  ensureQboAccessToken,
  loadEntityMaps,
  loadQboConnection,
  recordQboSyncMeta,
  syncQboExpense,
  syncQboInvoice,
  syncQboPayment,
  type QboSyncBook,
  type QboSyncResult,
} from "@/lib/qbo-server";
import {
  mapClient,
  mapContact,
  mapExpense,
  mapExpenseCategory,
  mapInvoice,
  mapInvoiceLine,
  mapJob,
  mapOpportunity,
  mapPayment,
} from "@/lib/supabase/mappers";
import { createClient } from "@/lib/supabase/server";
import { isMissingQbo, missingQboMessage } from "@/lib/supabase/schema-errors";
import { canManageSettings, canViewAccounting } from "@/lib/visibility";
import type { SeatRole } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type SyncBody = {
  kind?: "invoice" | "expense" | "payment" | "queued";
  id?: string;
  limit?: number;
};

export async function POST(request: Request) {
  const supabase = await createClient();
  const { profile, error: authError } = await loadProfileCompany(supabase);
  if (!profile) {
    return NextResponse.json({ error: authError || "Unauthorized." }, { status: 401 });
  }
  const role = (profile.role as SeatRole | undefined) ?? "project_manager";
  if (!canManageSettings(role) && !canViewAccounting(role)) {
    return NextResponse.json({ error: "Only accounting or a company admin can sync QuickBooks Online." }, { status: 403 });
  }

  const body = (await request.json().catch(() => null)) as SyncBody | null;
  const { connection, error: connectionError } = await loadQboConnection(supabase, profile.company_id);
  if (connectionError) {
    if (isMissingQbo(connectionError)) {
      return NextResponse.json({ error: missingQboMessage(), sql: missingQboMessage() }, { status: 400 });
    }
    return NextResponse.json({ error: connectionError.message }, { status: 400 });
  }
  if (!connection?.linked) {
    return NextResponse.json(
      { error: "Connect QuickBooks Online under Settings → Integrations → QuickBooks first." },
      { status: 400 },
    );
  }

  const access = await ensureQboAccessToken(supabase);
  if (!access.ok) {
    await recordQboSyncMeta(supabase, profile.company_id, { error: access.error });
    return NextResponse.json({ error: access.error }, { status: 400 });
  }

  const { maps, error: mapError } = await loadEntityMaps(supabase, profile.company_id);
  if (mapError && isMissingQbo(mapError)) {
    return NextResponse.json({ error: missingQboMessage(), sql: missingQboMessage() }, { status: 400 });
  }

  const book = await loadSyncBook(supabase, profile.company_id);
  if (!book.ok) {
    return NextResponse.json({ error: book.error }, { status: 400 });
  }

  const results: QboSyncResult[] = [];
  const limit = Math.min(Math.max(body?.limit ?? 10, 1), 25);

  try {
    if (body?.kind === "invoice" && body.id) {
      results.push(
        await syncQboInvoice({
          supabase,
          companyId: profile.company_id,
          tokens: access.tokens,
          maps,
          connection,
          invoiceId: body.id,
          book: book.data,
        }),
      );
    } else if (body?.kind === "expense" && body.id) {
      results.push(
        await syncQboExpense({
          supabase,
          companyId: profile.company_id,
          tokens: access.tokens,
          maps,
          connection,
          expenseId: body.id,
          book: book.data,
        }),
      );
    } else if (body?.kind === "payment" && body.id) {
      results.push(
        await syncQboPayment({
          supabase,
          companyId: profile.company_id,
          tokens: access.tokens,
          maps,
          connection,
          paymentId: body.id,
          book: book.data,
        }),
      );
    } else {
      const invoices = book.data.invoices.filter((row) => row.qbStatus === "queued").slice(0, limit);
      for (const invoice of invoices) {
        results.push(
          await syncQboInvoice({
            supabase,
            companyId: profile.company_id,
            tokens: access.tokens,
            maps,
            connection,
            invoiceId: invoice.id,
            book: book.data,
          }),
        );
      }
      const remaining = Math.max(0, limit - results.length);
      const expenses = book.data.expenses.filter((row) => row.qbStatus === "queued").slice(0, remaining);
      for (const expense of expenses) {
        results.push(
          await syncQboExpense({
            supabase,
            companyId: profile.company_id,
            tokens: access.tokens,
            maps,
            connection,
            expenseId: expense.id,
            book: book.data,
          }),
        );
      }
      const payRemaining = Math.max(0, limit - results.length);
      const payments = book.data.payments.filter((row) => row.qbStatus === "queued").slice(0, payRemaining);
      for (const payment of payments) {
        results.push(
          await syncQboPayment({
            supabase,
            companyId: profile.company_id,
            tokens: access.tokens,
            maps,
            connection,
            paymentId: payment.id,
            book: book.data,
          }),
        );
      }
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "QuickBooks Online sync failed.";
    await recordQboSyncMeta(supabase, profile.company_id, { error: message });
    return NextResponse.json({ error: message, results }, { status: 400 });
  }

  const failed = results.find((row) => !row.ok);
  await recordQboSyncMeta(supabase, profile.company_id, { error: failed?.message ?? null });
  return NextResponse.json({
    ok: results.every((row) => row.ok),
    results,
    posted: results.filter((row) => row.ok).length,
    failed: results.filter((row) => !row.ok).length,
  });
}

async function loadSyncBook(supabase: Awaited<ReturnType<typeof createClient>>, companyId: string) {
  const [
    invoices,
    invoiceLines,
    expenses,
    payments,
    jobs,
    contacts,
    clients,
    opportunities,
    categories,
  ] = await Promise.all([
    supabase.from("invoices").select("*").eq("company_id", companyId),
    supabase.from("invoice_lines").select("*").eq("company_id", companyId),
    supabase.from("expenses").select("*").eq("company_id", companyId),
    supabase.from("payments").select("*").eq("company_id", companyId),
    supabase.from("jobs").select("*").eq("company_id", companyId),
    supabase.from("contacts").select("*").eq("company_id", companyId),
    supabase.from("clients").select("*").eq("company_id", companyId),
    supabase.from("opportunities").select("*").eq("company_id", companyId),
    supabase.from("expense_categories").select("*").eq("company_id", companyId),
  ]);

  const firstError =
    invoices.error ||
    invoiceLines.error ||
    expenses.error ||
    payments.error ||
    jobs.error ||
    contacts.error ||
    clients.error ||
    opportunities.error;
  if (firstError) return { ok: false as const, error: firstError.message };

  const data: QboSyncBook = {
    invoices: (invoices.data ?? []).map(mapInvoice),
    invoiceLines: (invoiceLines.data ?? []).map(mapInvoiceLine),
    expenses: (expenses.data ?? []).map(mapExpense),
    payments: (payments.data ?? []).map(mapPayment),
    jobs: (jobs.data ?? []).map(mapJob),
    contacts: (contacts.data ?? []).map(mapContact),
    clients: (clients.data ?? []).map(mapClient),
    opportunities: (opportunities.data ?? []).map(mapOpportunity),
    expenseCategories: categories.error ? [] : (categories.data ?? []).map(mapExpenseCategory),
  };
  return { ok: true as const, data };
}
