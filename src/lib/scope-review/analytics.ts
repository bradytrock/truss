import type { ItemStatus } from "./types.ts";

export type AnalyticsFact = {
  jobId: string;
  carrier: string;
  adjuster: string;
  rep: string;
  lineType: string;
  lineLabel: string;
  included: boolean;
  status: ItemStatus;
  /** True once a later carrier scope was compared to this request. */
  decided: boolean;
  requestedAmount: number | null;
  approvedAmount: number | null;
  recoveredAmount: number;
};

export type AnalyticsBucket = {
  key: string;
  requested: number;
  approved: number;
  recovered: number;
  decided: number;
  approvedCount: number;
  partialCount: number;
  outstandingCount: number;
  approvalRate: number | null;
};

export type LineCarrierStat = AnalyticsBucket & {
  carrier: string;
  lineType: string;
  lineLabel: string;
};

export type ScopeAnalytics = {
  totals: { requested: number; approved: number; recovered: number; approvalRate: number | null };
  byCarrier: AnalyticsBucket[];
  byAdjuster: AnalyticsBucket[];
  byRep: AnalyticsBucket[];
  byClaim: AnalyticsBucket[];
  byLineType: AnalyticsBucket[];
  byCarrierLine: LineCarrierStat[];
};

function money(value: number) {
  return Math.round(value * 100) / 100;
}

function addFact(bucket: AnalyticsBucket, fact: AnalyticsFact) {
  if (fact.included && fact.requestedAmount != null) bucket.requested = money(bucket.requested + fact.requestedAmount);
  if (fact.approvedAmount != null) bucket.approved = money(bucket.approved + fact.approvedAmount);
  bucket.recovered = money(bucket.recovered + fact.recoveredAmount);
  if (!fact.decided || !fact.included) return;
  bucket.decided += 1;
  if (fact.status === "approved") bucket.approvedCount += 1;
  else if (fact.status === "partial") bucket.partialCount += 1;
  else if (fact.status === "outstanding") bucket.outstandingCount += 1;
}

function finish<T extends AnalyticsBucket>(bucket: T): T {
  return {
    ...bucket,
    approvalRate: bucket.decided > 0 ? Math.round((bucket.approvedCount / bucket.decided) * 1000) / 1000 : null,
  };
}

function bucketize(facts: AnalyticsFact[], keyOf: (fact: AnalyticsFact) => string) {
  const map = new Map<string, AnalyticsBucket>();
  for (const fact of facts) {
    const key = keyOf(fact).trim() || "Unknown";
    const current = map.get(key) ?? {
      key,
      requested: 0,
      approved: 0,
      recovered: 0,
      decided: 0,
      approvedCount: 0,
      partialCount: 0,
      outstandingCount: 0,
      approvalRate: null,
    };
    addFact(current, fact);
    map.set(key, current);
  }
  return [...map.values()].map(finish).sort((a, b) => b.requested - a.requested || a.key.localeCompare(b.key));
}

/** Latest row per job and line type wins, so a revised scope does not double-count. */
export function latestFacts(facts: AnalyticsFact[]) {
  const seen = new Set<string>();
  const latest: AnalyticsFact[] = [];
  for (const fact of facts) {
    const key = `${fact.jobId}|${fact.lineType}`;
    if (seen.has(key)) continue;
    seen.add(key);
    latest.push(fact);
  }
  return latest;
}

export function summarizeScopeAnalytics(facts: AnalyticsFact[]): ScopeAnalytics {
  const rows = facts.filter((fact) => fact.included || fact.recoveredAmount > 0 || fact.decided);
  const byCarrier = bucketize(rows, (fact) => fact.carrier || "Unknown carrier");
  const totalsBucket: AnalyticsBucket = {
    key: "all",
    requested: 0,
    approved: 0,
    recovered: 0,
    decided: 0,
    approvedCount: 0,
    partialCount: 0,
    outstandingCount: 0,
    approvalRate: null,
  };
  for (const fact of rows) addFact(totalsBucket, fact);
  const totals = finish(totalsBucket);
  const lineMap = new Map<string, LineCarrierStat>();
  for (const fact of rows) {
    const carrier = fact.carrier || "Unknown carrier";
    const key = `${carrier}|${fact.lineType}`;
    const current = lineMap.get(key) ?? {
      key,
      carrier,
      lineType: fact.lineType,
      lineLabel: fact.lineLabel || fact.lineType,
      requested: 0,
      approved: 0,
      recovered: 0,
      decided: 0,
      approvedCount: 0,
      partialCount: 0,
      outstandingCount: 0,
      approvalRate: null,
    };
    addFact(current, fact);
    lineMap.set(key, current);
  }
  return {
    totals: {
      requested: totals.requested,
      approved: totals.approved,
      recovered: totals.recovered,
      approvalRate: totals.approvalRate,
    },
    byCarrier,
    byAdjuster: bucketize(rows, (fact) => fact.adjuster || "Unknown adjuster"),
    byRep: bucketize(rows, (fact) => fact.rep || "Unassigned"),
    byClaim: bucketize(rows, (fact) => fact.jobId),
    byLineType: bucketize(rows, (fact) => fact.lineLabel || fact.lineType),
    byCarrierLine: [...lineMap.values()].map(finish).sort((a, b) => b.decided - a.decided || a.carrier.localeCompare(b.carrier)),
  };
}

export type ApprovalHint = {
  carrier: string;
  lineType: string;
  lineLabel: string;
  approved: number;
  decided: number;
  text: string;
};

/** Shown while building a supplement. Hidden until the carrier has 3 decided items of that type. */
export function approvalHints(facts: AnalyticsFact[], carrier: string, minimum = 3): ApprovalHint[] {
  const name = carrier.trim();
  if (!name) return [];
  const stats = summarizeScopeAnalytics(facts.filter((fact) => fact.carrier.trim().toLowerCase() === name.toLowerCase()));
  return stats.byCarrierLine
    .filter((row) => row.decided >= minimum)
    .map((row) => ({
      carrier: name,
      lineType: row.lineType,
      lineLabel: row.lineLabel,
      approved: row.approvedCount,
      decided: row.decided,
      text: `${name} approved ${row.lineLabel.toLowerCase()} ${row.approvedCount}/${row.decided} times.`,
    }));
}
