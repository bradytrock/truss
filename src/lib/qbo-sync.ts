import { invoiceTotal } from "@/lib/money";
import { expenseQbRefNumber, expenseRequiresJob } from "@/lib/qbwc/work";
import type {
  Expense,
  Invoice,
  InvoiceLine,
  Job,
  Payment,
} from "@/lib/types";

export type QboConflictKind =
  | "missing_job"
  | "missing_vendor"
  | "missing_amount"
  | "missing_lines"
  | "invoice_not_in_qbo"
  | "already_entered"
  | "stale_sync_token"
  | "duplicate_name"
  | "api_error";

export type QboConflict = {
  kind: QboConflictKind;
  message: string;
  field?: string;
};

export type QboCustomerPayload = {
  DisplayName: string;
  CompanyName?: string;
  PrimaryEmailAddr?: { Address: string };
  PrimaryPhone?: { FreeFormNumber: string };
  BillAddr?: {
    Line1?: string;
    City?: string;
    CountrySubDivisionCode?: string;
    PostalCode?: string;
  };
  Job?: boolean;
  ParentRef?: { value: string };
};

export type QboInvoicePayload = {
  DocNumber: string;
  TxnDate: string;
  DueDate?: string;
  PrivateNote?: string;
  CustomerRef: { value: string; name?: string };
  Line: Array<{
    Amount: number;
    DetailType: "SalesItemLineDetail";
    Description?: string;
    SalesItemLineDetail: {
      ItemRef: { value: string; name?: string };
      Qty?: number;
      UnitPrice?: number;
    };
  }>;
};

export type QboPaymentPayload = {
  TotalAmt: number;
  TxnDate: string;
  PaymentRefNum?: string;
  CustomerRef: { value: string; name?: string };
  Line?: Array<{
    Amount: number;
    LinkedTxn: Array<{ TxnId: string; TxnType: "Invoice" }>;
  }>;
};

export type QboBillPayload = {
  DocNumber: string;
  TxnDate: string;
  PrivateNote?: string;
  VendorRef: { value: string; name?: string };
  Line: Array<{
    Amount: number;
    DetailType: "AccountBasedExpenseLineDetail";
    Description?: string;
    AccountBasedExpenseLineDetail: {
      AccountRef: { value: string; name?: string };
      CustomerRef?: { value: string; name?: string };
      BillableStatus?: "Billable" | "NotBillable" | "HasBeenBilled";
    };
  }>;
};

export function qboDisplayName(parts: { customerName: string; jobCode?: string; jobName?: string }, asJob = false) {
  const customer = parts.customerName.trim() || "Homeowner";
  if (!asJob) return customer.slice(0, 100);
  const job = (parts.jobCode?.trim() || parts.jobName?.trim() || "Job").slice(0, 50);
  return `${customer.slice(0, 48)}:${job}`.slice(0, 100);
}

export function buildQboCustomerPayload(input: {
  displayName: string;
  street?: string;
  city?: string;
  state?: string;
  postalCode?: string;
  phone?: string;
  email?: string;
  parentId?: string;
  asJob?: boolean;
}): QboCustomerPayload {
  const payload: QboCustomerPayload = {
    DisplayName: input.displayName.slice(0, 100),
  };
  if (input.asJob) payload.Job = true;
  if (input.parentId) payload.ParentRef = { value: input.parentId };
  if (input.phone?.trim()) payload.PrimaryPhone = { FreeFormNumber: input.phone.trim() };
  if (input.email?.trim()) payload.PrimaryEmailAddr = { Address: input.email.trim() };
  if (input.street || input.city || input.state || input.postalCode) {
    payload.BillAddr = {
      ...(input.street ? { Line1: input.street } : {}),
      ...(input.city ? { City: input.city } : {}),
      ...(input.state ? { CountrySubDivisionCode: input.state } : {}),
      ...(input.postalCode ? { PostalCode: input.postalCode } : {}),
    };
  }
  return payload;
}

export function buildQboInvoicePayload(input: {
  invoice: Invoice;
  lines: InvoiceLine[];
  customerId: string;
  customerName?: string;
  itemId: string;
  itemName?: string;
}): { payload: QboInvoicePayload; conflict: QboConflict | null } {
  if (input.invoice.qbStatus === "entered") {
    return {
      payload: emptyInvoice(),
      conflict: {
        kind: "already_entered",
        message: `Invoice ${input.invoice.number} is already in QuickBooks.`,
      },
    };
  }
  const billable = input.lines.filter((line) => line.quantity * line.unitCost !== 0 || line.description.trim());
  if (billable.length === 0) {
    return {
      payload: emptyInvoice(),
      conflict: { kind: "missing_lines", message: "Add at least one invoice line before posting to QuickBooks Online." },
    };
  }
  const total = invoiceTotal(input.invoice.id, input.lines);
  if (!(total > 0)) {
    return {
      payload: emptyInvoice(),
      conflict: { kind: "missing_amount", message: "That invoice has no amount." },
    };
  }
  return {
    conflict: null,
    payload: {
      DocNumber: input.invoice.number.slice(0, 21),
      TxnDate: input.invoice.issuedAt.slice(0, 10),
      ...(input.invoice.dueAt ? { DueDate: input.invoice.dueAt.slice(0, 10) } : {}),
      ...(input.invoice.notes.trim() ? { PrivateNote: input.invoice.notes.trim().slice(0, 4000) } : {}),
      CustomerRef: {
        value: input.customerId,
        ...(input.customerName ? { name: input.customerName } : {}),
      },
      Line: billable.map((line) => {
        const amount = Math.round(line.quantity * line.unitCost * 100) / 100;
        return {
          Amount: amount,
          DetailType: "SalesItemLineDetail" as const,
          Description: line.description.trim() || input.invoice.name || "Contract work",
          SalesItemLineDetail: {
            ItemRef: {
              value: input.itemId,
              ...(input.itemName ? { name: input.itemName } : {}),
            },
            Qty: line.quantity,
            UnitPrice: line.unitCost,
          },
        };
      }),
    },
  };
}

export function buildQboPaymentPayload(input: {
  payment: Payment;
  invoice?: Invoice | null;
  customerId: string;
  customerName?: string;
  invoiceQboId?: string | null;
}): { payload: QboPaymentPayload; conflict: QboConflict | null } {
  if (!(input.payment.amount > 0)) {
    return {
      payload: { TotalAmt: 0, TxnDate: "", CustomerRef: { value: "" } },
      conflict: { kind: "missing_amount", message: "That payment has no amount." },
    };
  }
  if (input.payment.invoiceId) {
    if (!input.invoice) {
      return {
        payload: { TotalAmt: 0, TxnDate: "", CustomerRef: { value: "" } },
        conflict: { kind: "invoice_not_in_qbo", message: "That payment is missing its invoice." },
      };
    }
    if (input.invoice.qbStatus !== "entered" || !input.invoiceQboId) {
      return {
        payload: { TotalAmt: 0, TxnDate: "", CustomerRef: { value: "" } },
        conflict: {
          kind: "invoice_not_in_qbo",
          message: `Push ${input.invoice.number} to QuickBooks Online first, then push this payment.`,
        },
      };
    }
  }
  const payload: QboPaymentPayload = {
    TotalAmt: input.payment.amount,
    TxnDate: input.payment.paidAt.slice(0, 10),
    CustomerRef: {
      value: input.customerId,
      ...(input.customerName ? { name: input.customerName } : {}),
    },
  };
  if (input.payment.reference.trim()) {
    payload.PaymentRefNum = input.payment.reference.trim().slice(0, 21);
  }
  if (input.invoiceQboId) {
    payload.Line = [
      {
        Amount: input.payment.amount,
        LinkedTxn: [{ TxnId: input.invoiceQboId, TxnType: "Invoice" }],
      },
    ];
  }
  return { payload, conflict: null };
}

export function buildQboBillPayload(input: {
  expense: Expense;
  job?: Job | null;
  vendorId: string;
  vendorName?: string;
  accountId: string;
  accountName?: string;
  customerId?: string | null;
  customerName?: string;
  categories?: readonly { key: string; requiresJob: boolean }[];
}): { payload: QboBillPayload; conflict: QboConflict | null } {
  const expense = input.expense;
  if (!expense.vendor.trim()) {
    return {
      payload: emptyBill(),
      conflict: { kind: "missing_vendor", message: "Add a vendor so QuickBooks Online has a payee.", field: "vendor" },
    };
  }
  if (!(expense.amount > 0)) {
    return {
      payload: emptyBill(),
      conflict: { kind: "missing_amount", message: "That expense has no amount." },
    };
  }
  const needsJob = expenseRequiresJob(expense.account, input.categories) || Boolean(expense.jobId);
  if (needsJob) {
    if (!expense.jobId) {
      return {
        payload: emptyBill(),
        conflict: {
          kind: "missing_job",
          message: "Assign this expense to a job so QuickBooks Online costs it to the customer, not company overhead.",
          field: "jobId",
        },
      };
    }
    if (!input.job) {
      return {
        payload: emptyBill(),
        conflict: {
          kind: "missing_job",
          message: "That job is missing. Pick a live job before posting the bill.",
          field: "jobId",
        },
      };
    }
    if (!input.customerId) {
      return {
        payload: emptyBill(),
        conflict: {
          kind: "missing_job",
          message: "Create the QuickBooks Online customer/job for this expense first.",
          field: "customerId",
        },
      };
    }
  }
  const ref = expenseQbRefNumber(expense);
  return {
    conflict: null,
    payload: {
      DocNumber: ref.slice(0, 21),
      TxnDate: expense.incurredAt.slice(0, 10),
      ...(expense.memo.trim() ? { PrivateNote: expense.memo.trim().slice(0, 4000) } : {}),
      VendorRef: {
        value: input.vendorId,
        ...(input.vendorName ? { name: input.vendorName } : {}),
      },
      Line: [
        {
          Amount: expense.amount,
          DetailType: "AccountBasedExpenseLineDetail",
          Description: expense.memo.trim() || expense.vendor,
          AccountBasedExpenseLineDetail: {
            AccountRef: {
              value: input.accountId,
              ...(input.accountName ? { name: input.accountName } : {}),
            },
            ...(input.customerId
              ? {
                  CustomerRef: {
                    value: input.customerId,
                    ...(input.customerName ? { name: input.customerName } : {}),
                  },
                  BillableStatus: "NotBillable" as const,
                }
              : {}),
          },
        },
      ],
    },
  };
}

export function classifyQboApiError(error: { message: string; detail?: string; faultType?: string }): QboConflict {
  const text = `${error.message} ${error.detail ?? ""}`.toLowerCase();
  if (text.includes("stale object") || text.includes("sync token")) {
    return {
      kind: "stale_sync_token",
      message: "QuickBooks Online changed this record. Refresh the mapping and try again.",
    };
  }
  if (text.includes("duplicate") || text.includes("already exists") || text.includes("name supplied already exists")) {
    return {
      kind: "duplicate_name",
      message: error.detail || error.message || "A matching QuickBooks Online record already exists.",
    };
  }
  return {
    kind: "api_error",
    message: error.detail ? `${error.message} (${error.detail})` : error.message,
  };
}

function emptyInvoice(): QboInvoicePayload {
  return {
    DocNumber: "",
    TxnDate: "",
    CustomerRef: { value: "" },
    Line: [],
  };
}

function emptyBill(): QboBillPayload {
  return {
    DocNumber: "",
    TxnDate: "",
    VendorRef: { value: "" },
    Line: [],
  };
}
