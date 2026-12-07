import { includedLines, linesForEstimate } from "@/lib/estimate-totals";
import { scopedEstimateLines } from "@/lib/estimate-packages";
import { fillMaterialOrderLine } from "@/lib/material-orders";
import type {
  CatalogItem,
  Estimate,
  EstimateLine,
  MaterialOrderLine,
} from "@/lib/types";

/** Included proposal lines that should land on a supplier material order. */
export function isMaterialEstimateLine(
  line: Pick<EstimateLine, "catalogItemId" | "title" | "groupName">,
  catalog: CatalogItem[],
) {
  if (line.catalogItemId) {
    const item = catalog.find((entry) => entry.id === line.catalogItemId);
    if (item) return item.kind === "material";
  }
  const group = (line.groupName ?? "").trim().toLowerCase();
  if (group.includes("material")) return true;
  const title = line.title.trim().toLowerCase();
  if (!title) return false;
  if (/\b(labor|install|tear[- ]?off|permit|subcontract|dumpster|equipment rental)\b/.test(title)) {
    return false;
  }
  // Custom lines with no catalog row still copy when they look like field materials.
  return /\b(shingle|underlay|felt|ice|water|flash|drip|ridge|starter|vent|nail|screw|sealant|pipe jack|coil)\b/.test(
    title,
  );
}

export function materialEstimateLinesForOrder(
  estimate: Pick<Estimate, "id" | "packageMode" | "selectedPackage">,
  estimateLines: EstimateLine[],
  catalog: CatalogItem[],
) {
  const scoped = scopedEstimateLines(estimate, linesForEstimate(estimateLines, estimate.id));
  return includedLines(scoped).filter((line) => isMaterialEstimateLine(line, catalog));
}

export function materialOrderLinesFromEstimate(input: {
  orderId: string;
  estimate: Pick<Estimate, "id" | "packageMode" | "selectedPackage">;
  estimateLines: EstimateLine[];
  catalog: CatalogItem[];
}): MaterialOrderLine[] {
  const catalogById = new Map(input.catalog.map((item) => [item.id, item]));
  return materialEstimateLinesForOrder(input.estimate, input.estimateLines, input.catalog).map(
    (line, index) => {
      const item = line.catalogItemId ? catalogById.get(line.catalogItemId) : undefined;
      return fillMaterialOrderLine({
        id: crypto.randomUUID(),
        materialOrderId: input.orderId,
        catalogItemId: item?.id ?? line.catalogItemId,
        name: item?.name?.trim() || line.title.trim() || "Material",
        quantity: Number.isFinite(line.quantity) ? Number(line.quantity) : 1,
        unit: (item?.unit || line.unit || "EA").trim() || "EA",
        // Prefer the price-book cost so the order tracks job cost, not the sold price.
        unitCost: item ? item.unitCost : line.unitCost,
        sortOrder: index + 1,
      });
    },
  );
}

export function materialEstimateOrderSummary(
  estimate: Pick<Estimate, "id" | "packageMode" | "selectedPackage" | "number">,
  estimateLines: EstimateLine[],
  catalog: CatalogItem[],
) {
  const lines = materialEstimateLinesForOrder(estimate, estimateLines, catalog);
  return {
    count: lines.length,
    label:
      lines.length === 0
        ? `No material lines on ${estimate.number}`
        : lines.length === 1
          ? `1 material line from ${estimate.number}`
          : `${lines.length} material lines from ${estimate.number}`,
  };
}
