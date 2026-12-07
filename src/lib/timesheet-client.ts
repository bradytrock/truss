import type { TimesheetEntry } from "@/lib/schedule-timesheets";

const STORAGE_KEY = "theroofingcrm.timesheets";

export function readLocalTimesheets(): TimesheetEntry[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as TimesheetEntry[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function writeLocalTimesheets(entries: TimesheetEntry[]) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(entries));
  } catch {
    // ignore quota / private mode
  }
}

export async function fetchTimesheets(params?: { from?: string; to?: string }) {
  const url = new URL("/api/schedule/timesheets", window.location.origin);
  if (params?.from) url.searchParams.set("from", params.from);
  if (params?.to) url.searchParams.set("to", params.to);
  const response = await fetch(url.toString(), { credentials: "include" });
  if (!response.ok) {
    const json = (await response.json().catch(() => null)) as { error?: string } | null;
    throw new Error(json?.error || "Could not load timesheets.");
  }
  const json = (await response.json()) as { entries: TimesheetEntry[]; local?: boolean };
  return json;
}

export async function postTimesheet(body: {
  action: "clock_in" | "clock_out";
  staffId: string;
  jobId?: string | null;
  scheduleEventId?: string | null;
  notes?: string;
  /** Client UUID for clock-in retries / clock-out target. */
  entryId?: string;
  id?: string;
}) {
  const response = await fetch("/api/schedule/timesheets", {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const json = (await response.json().catch(() => null)) as
    | { entry?: TimesheetEntry; error?: string; local?: boolean }
    | null;
  if (!response.ok || !json?.entry) {
    throw new Error(json?.error || "Could not update timesheet.");
  }
  return { entry: json.entry, local: Boolean(json.local) };
}
