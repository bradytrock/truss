/** Sentinel for "apply measurements to the estimate being created". */
export const NEW_ESTIMATE_MEASUREMENT_TARGET = "__new__";

type JobEstimate = {
  id: string;
  jobId?: string | null;
  opportunityId?: string | null;
  archivedAt?: string | null;
  number?: string | null;
  name?: string | null;
};

/** Estimates on this job that can receive EagleView measurements. */
export function jobEstimatesForMeasurements<T extends JobEstimate>(
  estimates: T[],
  jobId: string,
  opportunityId?: string | null,
): T[] {
  const opportunity = opportunityId?.trim() ?? "";
  return estimates
    .filter((estimate) => {
      if (estimate.archivedAt) return false;
      if (estimate.jobId === jobId) return true;
      return Boolean(!estimate.jobId && opportunity && estimate.opportunityId === opportunity);
    })
    .sort((a, b) =>
      estimateMeasurementLabel(a).localeCompare(estimateMeasurementLabel(b), undefined, { numeric: true }),
    );
}

export function estimateMeasurementLabel(estimate: { number?: string | null; name?: string | null }) {
  const number = estimate.number?.trim() ?? "";
  const name = estimate.name?.trim() ?? "";
  if (number && name && name.toLowerCase() !== number.toLowerCase()) return `${number} · ${name}`;
  return number || name || "Estimate";
}

/** Resolve the estimate id that should receive measurements. */
export function appliedMeasurementEstimateId(input: {
  createdEstimateId: string;
  selectedId?: string | null;
}) {
  const selected = input.selectedId?.trim() ?? "";
  if (!selected || selected === NEW_ESTIMATE_MEASUREMENT_TARGET) return input.createdEstimateId;
  return selected;
}

function trimNumber(value: number) {
  return String(Math.round(value * 100) / 100);
}

/** One line under the populate question: squares, waste, pitch. */
export function eagleviewReportSummary(order: {
  totalSquares?: number | null;
  wastePercent?: number | null;
  pitchSummary?: string | null;
  measurements?: { suggestedSquares?: number | null } | null;
}) {
  const parts: string[] = [];
  const squares = order.totalSquares;
  if (squares != null && Number.isFinite(squares)) parts.push(`${trimNumber(squares)} squares`);
  const suggested = order.measurements?.suggestedSquares;
  if (suggested != null && Number.isFinite(suggested) && suggested !== squares) {
    parts.push(`${trimNumber(suggested)} with waste`);
  } else if (order.wastePercent != null && Number.isFinite(order.wastePercent)) {
    parts.push(`${trimNumber(order.wastePercent)}% waste`);
  }
  const pitch = order.pitchSummary?.trim();
  if (pitch) parts.push(pitch);
  return parts.join(" · ");
}
