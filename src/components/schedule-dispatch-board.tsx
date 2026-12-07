"use client";

import Link from "next/link";
import { useMemo, useState, type ReactNode } from "react";
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { AlertTriangle, GripVertical } from "lucide-react";
import { toast } from "sonner";
import { EventKindBadge } from "@/components/status-badge";
import { EmptyState, RecordCode } from "@/components/page-chrome";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { KanbanScroller } from "@/components/board-scroll-slider";
import { useCrm } from "@/lib/crm-store";
import { formatDate, formatTime, localYmd, startOfWeek } from "@/lib/format";
import {
  buildDispatchLanes,
  crewCapacityForDay,
  draftDispatchAssignment,
  findScheduleConflicts,
  moveEventToLaneDay,
  resolveEventTeamId,
  unscheduledDispatchJobs,
  weekDaysFrom,
  type DispatchEventKind,
} from "@/lib/schedule-dispatch";
import type { Job, ScheduleEvent, Team } from "@/lib/types";
import { cn } from "@/lib/utils";

function cellId(laneKey: string, day: string) {
  return `cell:${laneKey}:${day}`;
}

function parseCellId(id: string) {
  if (!id.startsWith("cell:")) return null;
  const [, laneKey, day] = id.split(":");
  if (!laneKey || !day) return null;
  return { laneKey, day };
}

function JobChip({ job, customer }: { job: Job; customer: string }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: `job:${job.id}`,
    data: { type: "job", jobId: job.id },
  });
  return (
    <div
      ref={setNodeRef}
      className={cn(
        "flex cursor-grab items-start gap-2 border border-[#d8d8d8] bg-white px-2.5 py-2 text-left shadow-[0_1px_0_rgba(0,0,0,0.04)] active:cursor-grabbing",
        isDragging && "opacity-40",
      )}
      {...listeners}
      {...attributes}
    >
      <GripVertical className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
      <div className="min-w-0">
        <p className="truncate text-sm font-medium text-[#181818]">{customer || job.name}</p>
        <p className="truncate text-xs text-muted-foreground">
          <RecordCode code={job.code} />
          {job.location ? ` · ${job.location}` : ""}
        </p>
      </div>
    </div>
  );
}

function EventChip({
  event,
  conflicted,
}: {
  event: ScheduleEvent;
  conflicted: boolean;
}) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: `event:${event.id}`,
    data: { type: "event", eventId: event.id },
  });
  return (
    <div
      ref={setNodeRef}
      className={cn(
        "group relative border bg-white px-2 py-1.5 text-left shadow-[0_1px_0_rgba(0,0,0,0.04)]",
        conflicted ? "border-amber-400" : "border-[#d8d8d8]",
        isDragging && "opacity-40",
      )}
      {...listeners}
      {...attributes}
    >
      <div className="flex items-start gap-1.5">
        <GripVertical className="mt-0.5 size-3 shrink-0 text-muted-foreground" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-[#181818]">{event.title}</p>
          <p className="truncate text-[11px] text-muted-foreground">
            {formatTime(event.startsAt)}–{formatTime(event.endsAt)}
            {event.assignee ? ` · ${event.assignee}` : ""}
          </p>
          <div className="mt-1 flex flex-wrap items-center gap-1">
            <EventKindBadge kind={event.kind} />
            {conflicted ? (
              <Badge variant="outline" className="border-amber-300 text-amber-800">
                Conflict
              </Badge>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}

function DropCell({
  id,
  children,
  overloaded,
  hours,
  capacity,
}: {
  id: string;
  children: ReactNode;
  overloaded: boolean;
  hours: number;
  capacity: number;
}) {
  const { setNodeRef, isOver } = useDroppable({ id });
  return (
    <div
      ref={setNodeRef}
      className={cn(
        "min-h-[7.5rem] space-y-1.5 border border-[#e4e4e4] bg-[#fafafa] p-1.5",
        isOver && "border-[#181818] bg-white",
        overloaded && "bg-amber-50/70",
      )}
    >
      <div className="flex items-center justify-between px-0.5 text-[10px] font-medium tracking-wide text-muted-foreground uppercase">
        <span>
          {hours}/{capacity}h
        </span>
        {overloaded ? (
          <span className="inline-flex items-center gap-0.5 text-amber-800 normal-case">
            <AlertTriangle className="size-3" /> Over
          </span>
        ) : null}
      </div>
      {children}
    </div>
  );
}

export function ScheduleDispatchBoard({
  anchor,
  kindFilter = "production",
}: {
  anchor: Date;
  kindFilter?: DispatchEventKind;
}) {
  const crm = useCrm();
  const [activeId, setActiveId] = useState<string | null>(null);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 8 } }));

  const weekStart = useMemo(() => startOfWeek(anchor), [anchor]);
  const days = useMemo(() => weekDaysFrom(weekStart), [weekStart]);
  const dayKeys = useMemo(() => days.map((day) => localYmd(day)), [days]);
  const lanes = useMemo(
    () => buildDispatchLanes(crm.book.teams, crm.book.staff),
    [crm.book.staff, crm.book.teams],
  );

  const conflicts = useMemo(
    () => findScheduleConflicts(crm.events ?? [], crm.book.staff),
    [crm.book.staff, crm.events],
  );
  const conflictIds = useMemo(() => {
    const ids = new Set<string>();
    for (const conflict of conflicts) {
      ids.add(conflict.eventId);
      ids.add(conflict.otherEventId);
    }
    return ids;
  }, [conflicts]);

  const unscheduled = useMemo(
    () =>
      unscheduledDispatchJobs({
        jobs: crm.jobs ?? [],
        events: crm.events ?? [],
      }),
    [crm.events, crm.jobs],
  );

  const eventsByCell = useMemo(() => {
    const map = new Map<string, ScheduleEvent[]>();
    for (const event of crm.events ?? []) {
      const day = localYmd(new Date(event.startsAt));
      if (!dayKeys.includes(day)) continue;
      const teamId = resolveEventTeamId(event, crm.book.staff, crm.book.teams);
      const laneKey = teamId ?? "unassigned";
      const key = cellId(laneKey, day);
      const list = map.get(key) ?? [];
      list.push(event);
      map.set(key, list);
    }
    for (const list of map.values()) {
      list.sort((left, right) => left.startsAt.localeCompare(right.startsAt));
    }
    return map;
  }, [crm.book.staff, crm.book.teams, crm.events, dayKeys]);

  const activeJob =
    activeId?.startsWith("job:")
      ? (crm.jobs.find((job) => job.id === activeId.slice(4)) ?? null)
      : null;
  const activeEvent =
    activeId?.startsWith("event:")
      ? ((crm.events ?? []).find((event) => event.id === activeId.slice(6)) ?? null)
      : null;

  function onDragStart(event: DragStartEvent) {
    setActiveId(String(event.active.id));
  }

  async function onDragEnd(event: DragEndEvent) {
    setActiveId(null);
    const overId = event.over ? String(event.over.id) : "";
    const target = parseCellId(overId);
    if (!target) return;
    const team: Team | null =
      target.laneKey === "unassigned"
        ? null
        : (crm.book.teams.find((item) => item.id === target.laneKey) ?? null);

    const active = String(event.active.id);
    try {
      if (active.startsWith("job:")) {
        const job = crm.jobs.find((item) => item.id === active.slice(4));
        if (!job) return;
        const draft = draftDispatchAssignment({
          job,
          day: target.day,
          team,
          staff: crm.book.staff,
          kind: kindFilter,
          title: crm.customerName(job),
        });
        await crm.addScheduleEvent(draft);
        toast.success(`Scheduled on ${formatDate(target.day)}.`);
        return;
      }
      if (active.startsWith("event:")) {
        const current = (crm.events ?? []).find((item) => item.id === active.slice(6));
        if (!current) return;
        const patch = moveEventToLaneDay({
          event: current,
          day: target.day,
          team,
          staff: crm.book.staff,
        });
        await crm.updateScheduleEvent(current.id, patch);
        toast.success("Moved on the board.");
      }
    } catch {
      // store toasted
    }
  }

  return (
    <DndContext sensors={sensors} onDragStart={onDragStart} onDragEnd={onDragEnd}>
      <div className="grid gap-4 lg:grid-cols-[240px_minmax(0,1fr)]">
        <aside className="space-y-3">
          <div>
            <h2 className="font-heading text-sm font-medium">Unscheduled jobs</h2>
            <p className="text-xs text-muted-foreground">Drag onto a crew day to dispatch.</p>
          </div>
          <div className="space-y-2">
            {unscheduled.length === 0 ? (
              <EmptyState
                title="Caught up"
                description="Every active job already has a field day on the calendar."
              />
            ) : (
              unscheduled.slice(0, 40).map((job) => (
                <JobChip key={job.id} job={job} customer={crm.customerName(job)} />
              ))
            )}
          </div>
        </aside>

        <div className="min-w-0">
          <KanbanScroller>
            <div
              className="grid min-w-[720px] gap-px bg-[#d8d8d8]"
              style={{ gridTemplateColumns: `160px repeat(${dayKeys.length}, minmax(132px, 1fr))` }}
            >
              <div className="bg-[#f3f3f3] px-3 py-2 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
                Crew
              </div>
              {days.map((day) => (
                <div
                  key={localYmd(day)}
                  className="bg-[#f3f3f3] px-2 py-2 text-center text-[11px] font-semibold text-[#181818]"
                >
                  <div>{day.toLocaleDateString("en-US", { weekday: "short" })}</div>
                  <div className="font-normal text-muted-foreground">{formatDate(localYmd(day))}</div>
                </div>
              ))}

              {lanes.map((lane) => (
                <div key={lane.key} className="contents">
                  <div className="bg-white px-3 py-3">
                    <p className="text-sm font-medium text-[#181818]">{lane.label}</p>
                    <p className="text-xs text-muted-foreground">
                      {lane.leadName || (lane.memberNames[0] ?? "No lead")}
                    </p>
                  </div>
                  {dayKeys.map((day) => {
                    const capacity = crewCapacityForDay({
                      teamId: lane.team?.id ?? null,
                      day,
                      events: crm.events ?? [],
                      staff: crm.book.staff,
                      teams: crm.book.teams,
                    });
                    const events = eventsByCell.get(cellId(lane.key, day)) ?? [];
                    return (
                      <DropCell
                        key={cellId(lane.key, day)}
                        id={cellId(lane.key, day)}
                        overloaded={capacity.overloaded}
                        hours={capacity.scheduledHours}
                        capacity={capacity.capacityHours}
                      >
                        {events.map((item) => (
                          <EventChip
                            key={item.id}
                            event={item}
                            conflicted={conflictIds.has(item.id)}
                          />
                        ))}
                      </DropCell>
                    );
                  })}
                </div>
              ))}
            </div>
          </KanbanScroller>

          {conflicts.length > 0 ? (
            <div className="mt-3 flex items-start gap-2 border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-950">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" />
              <div>
                <p className="font-medium">
                  {conflicts.length} assignee conflict{conflicts.length === 1 ? "" : "s"} this week
                </p>
                <p className="text-xs text-amber-900/80">
                  Same person is double-booked. Move one of the overlapping visits.
                </p>
              </div>
            </div>
          ) : null}

          <div className="mt-3 flex flex-wrap gap-2">
            <Button nativeButton={false} variant="outline" size="sm" render={<Link href="/calendar" />}>
              Open calendar
            </Button>
            <Button nativeButton={false} variant="outline" size="sm" render={<Link href="/jobs" />}>
              Jobs board
            </Button>
          </div>
        </div>
      </div>

      <DragOverlay>
        {activeJob ? (
          <div className="border border-[#181818] bg-white px-3 py-2 text-sm shadow-lg">
            {crm.customerName(activeJob) || activeJob.name}
          </div>
        ) : null}
        {activeEvent ? (
          <div className="border border-[#181818] bg-white px-3 py-2 text-sm shadow-lg">
            {activeEvent.title}
          </div>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}
