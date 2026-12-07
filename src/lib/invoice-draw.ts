/** Draw kinds created through create_invoice_draw (deposit / progress / final). */
export const INVOICE_DRAW_KINDS = ["deposit", "progress", "final"] as const;
export type InvoiceDrawKind = (typeof INVOICE_DRAW_KINDS)[number];

export function isInvoiceDrawKind(value: string | null | undefined): value is InvoiceDrawKind {
  return INVOICE_DRAW_KINDS.includes(value as InvoiceDrawKind);
}

/** Labels and due-date offsets match the Paper tab's previous client-side draws. */
export function invoiceDrawDefaults(kind: InvoiceDrawKind, input?: { percent?: number | null; jobName?: string }) {
  const jobName = input?.jobName?.trim() || "Job";
  const percent = input?.percent != null && Number.isFinite(input.percent) ? Number(input.percent) : null;
  if (kind === "deposit") {
    return {
      title: "Deposit",
      label: "Deposit",
      name: `${jobName} — Deposit`,
      dueInDays: 7,
    };
  }
  if (kind === "final") {
    return {
      title: "Final balance",
      label: "Final balance",
      name: `${jobName} — Final balance`,
      dueInDays: 30,
    };
  }
  if (percent != null && percent > 0) {
    const pretty = Number.isInteger(percent) ? String(percent) : String(percent);
    return {
      title: `Progress billing · ${pretty}% complete`,
      label: `Progress ${pretty}%`,
      name: `${jobName} — Progress ${pretty}%`,
      dueInDays: 30,
    };
  }
  return {
    title: "Progress billing",
    label: "Progress",
    name: `${jobName} — Progress`,
    dueInDays: 30,
  };
}

export function dueDatePlusDays(days: number, from = new Date()) {
  const due = new Date(from);
  due.setDate(due.getDate() + days);
  return due.toISOString().slice(0, 10);
}

export type CreateInvoiceDrawResult = {
  ok: boolean;
  duplicate?: boolean;
  error?: string;
  invoice_id?: string;
  number?: string;
  draw_kind?: string;
  draw_index?: number | null;
  estimate_id?: string | null;
  job_id?: string | null;
  status?: string;
  due_at?: string | null;
  name?: string;
  amount?: number;
  share_token?: string;
  line_count?: number;
};

function parseInvoiceRpcResult(data: unknown, fallbackError: string): CreateInvoiceDrawResult {
  if (!data || typeof data !== "object") {
    return { ok: false, error: fallbackError };
  }
  const row = data as Record<string, unknown>;
  return {
    ok: row.ok === true,
    duplicate: row.duplicate === true,
    error: typeof row.error === "string" ? row.error : undefined,
    invoice_id: typeof row.invoice_id === "string" ? row.invoice_id : undefined,
    number: typeof row.number === "string" ? row.number : undefined,
    draw_kind: typeof row.draw_kind === "string" ? row.draw_kind : undefined,
    draw_index: typeof row.draw_index === "number" ? row.draw_index : row.draw_index == null ? null : Number(row.draw_index),
    estimate_id: typeof row.estimate_id === "string" ? row.estimate_id : row.estimate_id == null ? null : undefined,
    job_id: typeof row.job_id === "string" ? row.job_id : row.job_id == null ? null : undefined,
    status: typeof row.status === "string" ? row.status : undefined,
    due_at: typeof row.due_at === "string" ? row.due_at : row.due_at == null ? null : undefined,
    name: typeof row.name === "string" ? row.name : undefined,
    amount: typeof row.amount === "number" ? row.amount : row.amount != null ? Number(row.amount) : undefined,
    share_token: typeof row.share_token === "string" ? row.share_token : undefined,
    line_count: typeof row.line_count === "number" ? row.line_count : row.line_count != null ? Number(row.line_count) : undefined,
  };
}

export function parseCreateInvoiceDrawResult(data: unknown): CreateInvoiceDrawResult {
  return parseInvoiceRpcResult(data, "Could not create the invoice draw.");
}

export function parseConvertEstimateToInvoiceResult(data: unknown): CreateInvoiceDrawResult {
  return parseInvoiceRpcResult(data, "Could not convert the estimate.");
}

/** Line payload for convert_estimate_to_invoice (snake or camel keys accepted server-side). */
export function invoiceLinesPayloadForConvert(
  lines: Array<{
    description: string;
    quantity: number;
    unit: string;
    unitCost: number;
    sortOrder: number;
  }>,
) {
  return lines.map((line) => ({
    description: line.description,
    quantity: line.quantity,
    unit: line.unit,
    unit_cost: line.unitCost,
    sort_order: line.sortOrder,
  }));
}
