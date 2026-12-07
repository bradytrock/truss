import { materialOrderLinesFor, materialOrderTotal } from "@/lib/material-orders";
import { jobPaperHref } from "@/lib/job-record";
import type { Expense, MaterialOrder, MaterialOrderLine } from "@/lib/types";
import { roundMoney } from "@/lib/estimate-totals";

export function liveMaterialOrdersForJob(jobId: string, orders: MaterialOrder[]) {
  return orders.filter((order) => order.jobId === jobId && !order.archivedAt);
}

/** Sent / confirmed / delivered / returned — anything that left draft. */
export function placedMaterialOrders(orders: MaterialOrder[]) {
  return orders.filter((order) => order.status !== "draft");
}

export function materialOrdersCost(input: {
  orders: MaterialOrder[];
  lines: MaterialOrderLine[];
  /** When true, only non-draft orders count. */
  placedOnly?: boolean;
}) {
  const orders = input.placedOnly ? placedMaterialOrders(input.orders) : input.orders;
  return roundMoney(
    orders.reduce(
      (sum, order) => sum + materialOrderTotal(materialOrderLinesFor(order.id, input.lines)),
      0,
    ),
  );
}

export function materialsExpenseTotal(expenses: Expense[]) {
  return roundMoney(
    expenses.filter((expense) => expense.account === "materials").reduce((sum, expense) => sum + expense.amount, 0),
  );
}

export type JobMaterialCostSnapshot = {
  ordered: number;
  orderedCount: number;
  draftCount: number;
  returnedCount: number;
  billed: number;
  /** Ordered (placed) minus materials vendor bills on the job. */
  open: number;
  href: string;
};

/** Ordered material cost vs materials expenses for job profitability. */
export function jobMaterialCostSnapshot(input: {
  jobId: string;
  orders: MaterialOrder[];
  lines: MaterialOrderLine[];
  expenses: Expense[];
}): JobMaterialCostSnapshot {
  const live = liveMaterialOrdersForJob(input.jobId, input.orders);
  const placed = placedMaterialOrders(live);
  const ordered = materialOrdersCost({ orders: placed, lines: input.lines });
  const billed = materialsExpenseTotal(
    input.expenses.filter((expense) => expense.jobId === input.jobId),
  );
  return {
    ordered,
    orderedCount: placed.length,
    draftCount: live.length - placed.length,
    returnedCount: live.filter((order) => order.status === "returned").length,
    billed,
    open: roundMoney(Math.max(0, ordered - billed)),
    href: jobPaperHref(input.jobId),
  };
}
