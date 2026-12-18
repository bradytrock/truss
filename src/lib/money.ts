import type { Invoice, InvoiceLine, Payment } from "@/lib/types";
import { daysUntil } from "@/lib/format";
import { postedPaidOnInvoice } from "./payment-posting";

export function lineAmount(line: { quantity: number; unitCost: number }) {
  return line.quantity * line.unitCost;
}

export function sumLines(lines: { quantity: number; unitCost: number }[]) {
  return lines.reduce((sum, line) => sum + lineAmount(line), 0);
}

export function paidOnInvoice(invoiceId: string, payments: Payment[]) {
  return postedPaidOnInvoice(invoiceId, payments);
}

export function invoiceTotal(invoiceId: string, lines: InvoiceLine[]) {
  return sumLines(lines.filter((line) => line.invoiceId === invoiceId));
}

export function invoiceBalance(invoiceId: string, lines: InvoiceLine[], payments: Payment[]) {
  const total = invoiceTotal(invoiceId, lines);
  const due = total - paidOnInvoice(invoiceId, payments);
  // A credit invoice (negative total) keeps the negative balance. An ordinary
  // invoice does not show a credit just because it was overpaid.
  if (total < 0) return due;
  return Math.max(0, due);
}

export function derivedInvoiceStatus(
  invoice: Invoice,
  lines: InvoiceLine[],
  payments: Payment[]
) {
  if (invoice.status === "void" || invoice.status === "draft") return invoice.status;
  const total = invoiceTotal(invoice.id, lines);
  const paid = paidOnInvoice(invoice.id, payments);
  if (total > 0 && paid >= total) return "paid" as const;
  if (paid > 0) return "partial" as const;
  const due = daysUntil(invoice.dueAt);
  if (due !== null && due < 0) return "overdue" as const;
  return invoice.status;
}

export { nextNumber } from "./document-numbers";
