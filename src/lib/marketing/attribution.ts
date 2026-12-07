import { randomBytes } from "node:crypto";

export function newAttributionToken() {
  return randomBytes(18).toString("hex");
}

export function marketingTrackPath(token: string, destination?: string) {
  const base = `/api/marketing/r/${encodeURIComponent(token)}`;
  if (!destination) return base;
  return `${base}?to=${encodeURIComponent(destination)}`;
}

export function marketingTrackUrl(origin: string, token: string, destination?: string) {
  return `${origin.replace(/\/+$/, "")}${marketingTrackPath(token, destination)}`;
}

export function safeAttributionDestination(raw: string, origin: string) {
  const value = raw.trim();
  if (!value) return origin;
  try {
    const url = new URL(value, origin);
    if (url.protocol !== "http:" && url.protocol !== "https:") return origin;
    // Same-origin or absolute http(s) destinations only.
    return url.toString();
  } catch {
    return origin;
  }
}

export type CampaignAttributionSummary = {
  clicks: number;
  leads: number;
  ctas: number;
};

export function summarizeAttributions(
  rows: Array<{ kind?: string | null }>,
): CampaignAttributionSummary {
  let clicks = 0;
  let leads = 0;
  let ctas = 0;
  for (const row of rows) {
    if (row.kind === "lead") leads += 1;
    else if (row.kind === "cta") ctas += 1;
    else if (row.kind === "click" || row.kind === "view") clicks += 1;
  }
  return { clicks, leads, ctas };
}
