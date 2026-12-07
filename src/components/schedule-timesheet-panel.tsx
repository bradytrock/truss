"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Clock3, LogIn, LogOut } from "lucide-react";
import { toast } from "sonner";
import { EmptyState } from "@/components/page-chrome";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useCrm } from "@/lib/crm-store";
import { formatDate, formatTime, localYmd } from "@/lib/format";
import {
  canClockIn,
  canClockOut,
  openTimesheetForStaff,
  suggestJobForClockIn,
  timesheetDurationHours,
  timesheetRowLabel,
  type TimesheetEntry,
} from "@/lib/schedule-timesheets";
import {
  fetchTimesheets,
  postTimesheet,
  readLocalTimesheets,
  writeLocalTimesheets,
} from "@/lib/timesheet-client";
import { cn } from "@/lib/utils";

export function ScheduleTimesheetPanel() {
  const crm = useCrm();
  const viewer = crm.impersonatedStaff ? crm.effectiveStaff : crm.viewer;
  const [entries, setEntries] = useState<TimesheetEntry[]>(() => readLocalTimesheets());
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [jobId, setJobId] = useState("");

  const staffId = viewer?.id ?? "";
  const suggestion = useMemo(() => {
    if (!viewer) return null;
    return suggestJobForClockIn({ staff: viewer, events: crm.events ?? [] });
  }, [crm.events, viewer]);
  const linkedJobId = jobId || suggestion?.jobId || "";

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      const result = await fetchTimesheets({
        from: new Date(Date.now() - 14 * 86_400_000).toISOString(),
      });
      if (result.local) {
        setEntries(readLocalTimesheets());
      } else {
        setEntries(result.entries);
        writeLocalTimesheets(result.entries);
      }
    } catch (error) {
      setEntries(readLocalTimesheets());
      toast.message(error instanceof Error ? error.message : "Using local timesheets.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const result = await fetchTimesheets({
          from: new Date(Date.now() - 14 * 86_400_000).toISOString(),
        });
        if (cancelled) return;
        if (result.local) setEntries(readLocalTimesheets());
        else {
          setEntries(result.entries);
          writeLocalTimesheets(result.entries);
        }
      } catch {
        if (!cancelled) setEntries(readLocalTimesheets());
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const mine = useMemo(
    () => entries.filter((entry) => !staffId || entry.staffId === staffId),
    [entries, staffId],
  );
  const open = staffId ? openTimesheetForStaff(entries, staffId) : null;
  const activeJobs = useMemo(
    () =>
      (crm.jobs ?? []).filter(
        (job) => !job.deletedAt && (job.status === "precon" || job.status === "in_progress"),
      ),
    [crm.jobs],
  );

  async function clockIn() {
    if (!staffId) return;
    setBusy(true);
    try {
      const result = await postTimesheet({
        action: "clock_in",
        staffId,
        id: crypto.randomUUID(),
        jobId: linkedJobId || null,
        scheduleEventId: suggestion?.id ?? null,
      });
      const entry = result.entry;
      const next = result.local
        ? [entry, ...readLocalTimesheets().filter((item) => item.id !== entry.id)]
        : [entry, ...entries.filter((item) => item.id !== entry.id)];
      setEntries(next);
      writeLocalTimesheets(next);
      toast.success("Clocked in.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not clock in.");
    } finally {
      setBusy(false);
    }
  }

  async function clockOut() {
    if (!staffId || !open) return;
    setBusy(true);
    try {
      const result = await postTimesheet({
        action: "clock_out",
        staffId,
        entryId: open.id,
      });
      const entry = result.entry;
      const next = (result.local ? readLocalTimesheets() : entries).map((item) =>
        item.id === entry.id ? entry : item,
      );
      if (!next.some((item) => item.id === entry.id)) next.unshift(entry);
      setEntries(next);
      writeLocalTimesheets(next);
      toast.success("Clocked out.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not clock out.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 border border-[#d8d8d8] bg-white p-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0 space-y-2">
          <div className="flex items-center gap-2">
            <Clock3 className="size-4 text-muted-foreground" />
            <h2 className="font-heading text-base font-medium">Crew timesheets</h2>
          </div>
          <p className="text-sm text-muted-foreground">
            Clock in against the job you are on. Open punches stay tied to the schedule event when one is live.
          </p>
          <div className="max-w-md">
            <Select
              value={linkedJobId || "none"}
              onValueChange={(value) => setJobId(value === "none" ? "" : String(value ?? ""))}
              items={[
                { value: "none", label: "No job linked" },
                ...activeJobs.map((job) => ({
                  value: job.id,
                  label: crm.customerName(job) || job.name || job.code,
                })),
              ]}
            >
              <SelectTrigger className="h-10 w-full rounded-lg bg-white">
                <SelectValue placeholder="Link a job" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">No job linked</SelectItem>
                {activeJobs.map((job) => (
                  <SelectItem key={job.id} value={job.id}>
                    {crm.customerName(job) || job.name || job.code}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            disabled={busy || !staffId || !canClockIn(entries, staffId)}
            onClick={() => void clockIn()}
          >
            <LogIn className="size-4" />
            Clock in
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={busy || !staffId || !canClockOut(entries, staffId)}
            onClick={() => void clockOut()}
          >
            <LogOut className="size-4" />
            Clock out
          </Button>
          <Button type="button" variant="ghost" disabled={busy || loading} onClick={() => void reload()}>
            Refresh
          </Button>
        </div>
      </div>

      {open ? (
        <div className="border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-950">
          On the clock since {formatTime(open.clockInAt)}
          {open.jobId
            ? ` · ${crm.jobs.find((job) => job.id === open.jobId)?.name || "linked job"}`
            : ""}
        </div>
      ) : null}

      {loading ? (
        <p className="text-sm text-muted-foreground">Loading timesheets…</p>
      ) : mine.length === 0 ? (
        <EmptyState
          title="No punches yet"
          description="Clock in when a crew starts a job. Hours roll up for the day here."
        />
      ) : (
        <div className="overflow-hidden border border-[#d8d8d8]">
          <table className="w-full text-left text-sm">
            <thead className="bg-[#f3f3f3] text-[11px] tracking-wide text-muted-foreground uppercase">
              <tr>
                <th className="px-3 py-2 font-semibold">Who</th>
                <th className="px-3 py-2 font-semibold">Work</th>
                <th className="px-3 py-2 font-semibold">In</th>
                <th className="px-3 py-2 font-semibold">Out</th>
                <th className="px-3 py-2 font-semibold">Hours</th>
              </tr>
            </thead>
            <tbody>
              {mine.map((entry) => {
                const label = timesheetRowLabel({
                  entry,
                  staff: crm.book.staff,
                  jobs: crm.jobs ?? [],
                  events: crm.events ?? [],
                });
                return (
                  <tr key={entry.id} className="border-t border-[#ebebeb]">
                    <td className="px-3 py-2">{label.person}</td>
                    <td className="px-3 py-2">{label.work}</td>
                    <td className="px-3 py-2">
                      {formatDate(localYmd(new Date(entry.clockInAt)))} {formatTime(entry.clockInAt)}
                    </td>
                    <td className={cn("px-3 py-2", !entry.clockOutAt && "text-emerald-700")}>
                      {entry.clockOutAt ? formatTime(entry.clockOutAt) : "Open"}
                    </td>
                    <td className="px-3 py-2 tabular-nums">{timesheetDurationHours(entry).toFixed(2)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
