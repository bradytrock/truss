export type JobNewItemId =
  | "estimate"
  | "change-order"
  | "invoice"
  | "pay-at-close"
  | "materials"
  | "event"
  | "interaction"
  | "expense"
  | "permit"
  | "closeout";

export type JobNewMenuItem = {
  id: JobNewItemId;
  title: string;
  detail: string;
  shortcut?: string;
  disabled?: boolean;
};

export type JobNewMenuGroup = {
  id: "sales" | "materials" | "schedule" | "log" | "field";
  label: string;
  items: JobNewMenuItem[];
};

export type JobNewMenuInput = {
  showEstimate: boolean;
  showChangeOrder: boolean;
  showInvoice: boolean;
  showPayAtClose: boolean;
  payAtCloseStarted?: boolean;
  showMaterialOrder: boolean;
  /** Defaults on. */
  showEvent?: boolean;
  showExpense: boolean;
  showPermit: boolean;
  showCloseout: boolean;
  closeoutReturned?: boolean;
  closeoutBusy?: boolean;
};

function fieldSectionLabel(items: { id: string }[]) {
  const permit = items.some((item) => item.id === "permit");
  const closeout = items.some((item) => item.id === "closeout");
  if (permit && closeout) return "Permits & closeout";
  if (closeout) return "Closeout";
  return "Permits";
}

/** Rows in the job New menu. Event is its own Schedule section. */
export function jobNewMenuGroups(input: JobNewMenuInput): JobNewMenuGroup[] {
  const sales: JobNewMenuItem[] = [];
  if (input.showEstimate) {
    sales.push({
      id: "estimate",
      title: "Estimate",
      detail: "Scope and price for the homeowner",
      shortcut: "E",
    });
  }
  if (input.showChangeOrder) {
    sales.push({
      id: "change-order",
      title: "Change order",
      detail: "Add or credit scope after the estimate is signed",
      shortcut: "C",
    });
  }
  if (input.showInvoice) {
    sales.push({
      id: "invoice",
      title: "Invoice",
      detail: "Bill the homeowner or carrier",
      shortcut: "I",
    });
  }
  if (input.showPayAtClose) {
    sales.push({
      id: "pay-at-close",
      title: "Pay at Close Request",
      detail: input.payAtCloseStarted
        ? "Continue the qualification or open the request"
        : "Qualify a repair paid from seller proceeds; needs company admin approval",
      shortcut: "P",
    });
  }

  const log: JobNewMenuItem[] = [
    {
      id: "interaction",
      title: "Interaction",
      detail: "Call, visit or note",
      shortcut: "N",
    },
  ];
  if (input.showExpense) {
    log.push({
      id: "expense",
      title: "Expense",
      detail: "Job cost: dump fee, permit, labor",
      shortcut: "X",
    });
  }

  const field: JobNewMenuItem[] = [];
  if (input.showPermit) {
    field.push({
      id: "permit",
      title: "Request permit",
      detail: "Open a request in the permits queue",
      shortcut: "R",
    });
  }
  if (input.showCloseout) {
    field.push({
      id: "closeout",
      title: input.closeoutReturned ? "Send again for closeout" : "Send for closeout",
      detail: input.closeoutReturned ? "Accounting sent this back" : "Send this job to accounting",
      shortcut: "C",
      disabled: input.closeoutBusy,
    });
  }

  const groups: JobNewMenuGroup[] = [];
  if (sales.length) groups.push({ id: "sales", label: "Sales & billing", items: sales });
  if (input.showMaterialOrder) {
    groups.push({
      id: "materials",
      label: "Materials",
      items: [{ id: "materials", title: "Material order", detail: "Blank order to supplier" }],
    });
  }
  if (input.showEvent !== false) {
    groups.push({
      id: "schedule",
      label: "Schedule",
      items: [
        {
          id: "event",
          title: "Event",
          detail: "Install, repair, or inspection on your calendar and this job",
          shortcut: "S",
        },
      ],
    });
  }
  groups.push({ id: "log", label: "Log on this job", items: log });
  if (field.length) groups.push({ id: "field", label: fieldSectionLabel(field), items: field });
  return groups;
}
