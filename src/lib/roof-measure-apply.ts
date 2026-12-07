import type { EagleviewMeasurements } from "./eagleview.ts";
import { measureRoof, type RoofDrawing } from "./roof-measure.ts";
import {
  buildRoofReport,
  squaresToThirds,
  supplierMaterials,
  type MaterialLine,
} from "./roof-report.ts";

/** Why a traced report cannot yet feed estimates / material orders. */
export function roofReportApplyBlockers(input: {
  status?: string | null;
  drawing: RoofDrawing;
  imagePath?: string | null;
}) {
  const blockers: string[] = [];
  if (input.status && input.status !== "ready") {
    blockers.push("Mark the roof report ready before applying measurements.");
  }
  if (!input.imagePath?.trim()) {
    blockers.push("Add a satellite or aerial photo before marking the report ready.");
  }
  if (input.drawing.facets.length === 0) {
    blockers.push("Trace at least one roof plane.");
  }
  const totals = measureRoof(input.drawing);
  if (!totals.calibrated) {
    blockers.push("Set the scale on a known length so squares can be calculated.");
  }
  if (totals.calibrated && totals.squares <= 0) {
    blockers.push("Squares are still zero — check the scale and facet outlines.");
  }
  return blockers;
}

export function roofReportIsReadyToApply(input: {
  status?: string | null;
  drawing: RoofDrawing;
  imagePath?: string | null;
}) {
  return roofReportApplyBlockers(input).length === 0;
}

/** Convert an in-house drawing into the measurement shape estimate formulas already understand. */
export function measurementsFromRoofDrawing(drawing: RoofDrawing): EagleviewMeasurements {
  const totals = measureRoof(drawing);
  const drip =
    totals.lengths.drip > 0
      ? totals.lengths.drip
      : totals.lengths.eave + totals.lengths.rake;
  return {
    totalSquares: totals.squares,
    totalAreaSqFt: totals.surfaceSqFt,
    wastePercent: drawing.wastePercent,
    suggestedSquares: totals.suggestedSquares,
    pitchSummary: totals.predominantPitch,
    ridgesLf: totals.lengths.ridge,
    hipsLf: totals.lengths.hip,
    valleysLf: totals.lengths.valley,
    eavesLf: totals.lengths.eave,
    rakesLf: totals.lengths.rake,
    dripEdgeLf: drip,
    parapetWallsLf: totals.lengths.parapet,
    flashingLf: totals.lengths.flashing,
    stepFlashingLf: totals.lengths.step_flashing,
    facets: totals.facetCount,
    notes: "In-house roof measurement",
  };
}

/** Map EagleView (or bridged) lengths into the same supplier takeoff lines the PDF uses. */
export function supplierMaterialsFromMeasurements(
  measurements: EagleviewMeasurements,
): MaterialLine[] {
  const squares = measurements.suggestedSquares ?? measurements.totalSquares ?? 0;
  const orderThirds = squaresToThirds(squares);
  const eaves = measurements.eavesLf ?? 0;
  const hips = measurements.hipsLf ?? 0;
  const ridges = measurements.ridgesLf ?? 0;
  const valleys = measurements.valleysLf ?? 0;
  const drip =
    measurements.dripEdgeLf ??
    (measurements.eavesLf ?? 0) + (measurements.rakesLf ?? 0);
  const step = measurements.stepFlashingLf ?? 0;
  return supplierMaterials({
    orderThirds,
    eavesFt: eaves,
    hipsRidgesFt: hips + ridges,
    valleysFt: valleys,
    dripFt: drip,
    stepFt: step,
    lowSlopeSqFt: 0,
  }).filter((line) => line.qty > 0);
}

export function materialLinesFromRoofDrawing(drawing: RoofDrawing): MaterialLine[] {
  return buildRoofReport(drawing).materials.filter((line) => line.qty > 0);
}

export function materialOrderLineDrafts(
  materials: MaterialLine[],
  materialOrderId: string,
  startSort = 1,
) {
  return materials
    .filter((line) => line.qty > 0 && line.name.trim())
    .map((line, index) => ({
      id: crypto.randomUUID(),
      materialOrderId,
      catalogItemId: null as string | null,
      name: line.name,
      quantity: line.qty,
      unit: line.unit || "EA",
      unitCost: 0,
      sortOrder: startSort + index,
    }));
}
