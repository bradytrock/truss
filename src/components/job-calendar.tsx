"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { EventKindBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { formatDate, formatTime, localYmd, startOfWeek } from "@/lib/format";
import { HOME_EVENT_COLORS, eventsOnDay, homeDayKey } from "@/lib/home-day-calendar";
import { splitJobEvents, weekStartForDay } from "@/lib/job-event";
import { weekDaysFrom } from "@/lib/schedule-dispatch";
import type { ScheduleEvent } from "@/lib/types";
import { cn } from "@/lib/utils";

export function JobCalendarPanel({
  events,
  viewerName,
  canCreate,
  focus,
  onCreate,
  onOpen,
}: {
  events: ScheduleEvent[];
  viewerName: string;
  canCreate: boolean;
  /** Jump the week to this day after an event is saved. */
  focus?: { day: string; nonce: number } | null;
  onCreate: (day?: string) => void;
  onOpen: (event: ScheduleEvent) => void;
}) {
  const [weekOverride, setWeekOverride] = useState<Date | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [seenNonce, setSeenNonce] = useState<number | null>(null);
  if (focus && focus.nonce !== seenNonce) {
    setSeenNonce(focus.nonce);
    setWeekOverride(weekStartForDay(focus.day));
    setSelected(focus.day);
  }
  const anchor = weekOverride ?? startOfWeek(new Date());

  const days = weekDaysFrom(anchor);
  const weekStart = localYmd(days[0] ?? anchor);
  const weekEnd = localYmd(days[days.length - 1] ?? anchor);
  const { upcoming, earlier } = splitJobEvents(events);
  const selectedEvents = selected ? eventsOnDay(events, selected) : null;

  return (
    <section className="overflow-hidden rounded-[12px] border bg-card" aria-label="This job's calendar">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b px-4 py-3">
        <div className="min-w-0">
          <h2 className="text-sm font-medium">This job&apos;s calendar</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Installs, repairs, and other visits. Each one is also on that person&apos;s calendar.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            nativeButton={false}
            variant="outline"
            size="sm"
            className="rounded-lg bg-card"
            render={<Link href="/calendar" />}
          >
            Your calendar
          </Button>
          {canCreate ? (
            <Button type="button" size="sm" className="rounded-lg" onClick={() => onCreate()}>
              <Plus data-icon="inline-start" />
              New event
            </Button>
          ) : null}
        </div>
      </div>

      <div className="px-4 py-4">
        <div className="mb-3 flex items-center justify-between gap-2">
          <Button
            type="button"
            variant="outline"
            size="icon-sm"
            aria-label="Previous week"
            onClick={() => {
              const next = new Date(anchor);
              next.setDate(anchor.getDate() - 7);
              setWeekOverride(startOfWeek(next));
              setSelected(null);
            }}
          >
            <ChevronLeft className="size-4" />
          </Button>
          <button
            type="button"
            className="text-sm font-medium hover:underline"
            onClick={() => {
              setWeekOverride(startOfWeek(new Date()));
              setSelected(null);
            }}
          >
            Week of {formatDate(weekStart)}
          </button>
          <Button
            type="button"
            variant="outline"
            size="icon-sm"
            aria-label="Next week"
            onClick={() => {
              const next = new Date(anchor);
              next.setDate(anchor.getDate() + 7);
              setWeekOverride(startOfWeek(next));
              setSelected(null);
            }}
          >
            <ChevronRight className="size-4" />
          </Button>
        </div>
        <div className="grid grid-cols-7 gap-1">
          {days.map((day) => {
            const key = localYmd(day);
            const dayEvents = eventsOnDay(events, key);
            const today = key === localYmd(new Date());
            const label = day.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
            return (
              <div
                key={key}
                className={cn(
                  "min-h-16 rounded-lg border p-1.5",
                  selected === key && "border-primary",
                  today && selected !== key && "bg-muted/50",
                )}
              >
                <button
                  type="button"
                  className="w-full text-left"
                  aria-label={dayEvents.length ? `Show ${label}` : `Add an event on ${label}`}
                  onClick={() => {
                    if (dayEvents.length === 0) {
                      if (canCreate) onCreate(key);
                      return;
                    }
                    setSelected((current) => (current === key ? null : key));
                  }}
                >
                  <span className="block text-[10px] font-semibold tracking-wide text-muted-foreground uppercase">
                    {day.toLocaleDateString("en-US", { weekday: "narrow" })}
                  </span>
                  <span className={cn("block text-sm font-medium tabular-nums", today && "text-primary")}>
                    {day.getDate()}
                  </span>
                </button>
                <ul className="mt-1 space-y-0.5">
                  {dayEvents.slice(0, 2).map((item) => (
                    <li key={item.id}>
                      <button
                        type="button"
                        className="block w-full truncate rounded px-0.5 text-left text-[10px] font-medium hover:underline"
                        style={{ color: HOME_EVENT_COLORS[item.kind] }}
                        onClick={() => onOpen(item)}
                      >
                        {item.title}
                      </button>
                    </li>
                  ))}
                  {dayEvents.length > 2 ? (
                    <li className="px-0.5 text-[10px] text-muted-foreground">+{dayEvents.length - 2}</li>
                  ) : null}
                </ul>
              </div>
            );
          })}
        </div>
        <p className="mt-2 text-xs text-muted-foreground">
          {formatDate(weekStart)} – {formatDate(weekEnd)}
          {canCreate ? ". Click an empty day to add a visit." : "."}
        </p>
      </div>

      <div className="border-t px-4 py-4">
        {selectedEvents ? (
          <div>
            <div className="mb-2 flex items-center justify-between gap-2">
              <p className="text-sm font-medium">{dayHeading(selected!)}</p>
              <button type="button" className="text-xs font-medium text-primary hover:underline" onClick={() => setSelected(null)}>
                Show all
              </button>
            </div>
            {selectedEvents.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nothing on this day.</p>
            ) : (
              <EventList events={selectedEvents} viewerName={viewerName} onOpen={onOpen} />
            )}
          </div>
        ) : events.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Nothing on this job&apos;s calendar yet. Add an install, repair, or inspection and it shows up here and on your calendar.
          </p>
        ) : (
          <div className="space-y-5">
            <Agenda title="Upcoming" events={upcoming} viewerName={viewerName} onOpen={onOpen} empty="Nothing coming up on this job." />
            {earlier.length > 0 ? (
              <Agenda title="Earlier" events={earlier} viewerName={viewerName} onOpen={onOpen} newestDayFirst />
            ) : null}
          </div>
        )}
      </div>
    </section>
  );
}

function dayHeading(key: string | null) {
  if (!key) return "";
  return new Date(`${key}T12:00:00`).toLocaleDateString("en-US", {
    weekday: "long",
    month: "short",
    day: "numeric",
  });
}

function groupByDay(events: ScheduleEvent[]) {
  const sorted = events.slice().sort((left, right) => left.startsAt.localeCompare(right.startsAt));
  const groups: { key: string; events: ScheduleEvent[] }[] = [];
  for (const event of sorted) {
    const key = homeDayKey(event.startsAt);
    const last = groups[groups.length - 1];
    if (last?.key === key) last.events.push(event);
    else groups.push({ key, events: [event] });
  }
  return groups;
}

function Agenda({
  title,
  events,
  viewerName,
  onOpen,
  empty,
  newestDayFirst = false,
}: {
  title: string;
  events: ScheduleEvent[];
  viewerName: string;
  onOpen: (event: ScheduleEvent) => void;
  empty?: string;
  newestDayFirst?: boolean;
}) {
  const groups = groupByDay(events);
  if (newestDayFirst) groups.reverse();
  return (
    <div>
      <p className="text-[11px] font-semibold tracking-[0.14em] text-muted-foreground uppercase">{title}</p>
      {events.length === 0 && empty ? <p className="mt-2 text-sm text-muted-foreground">{empty}</p> : null}
      <div className="mt-2 space-y-3">
        {groups.map((group) => (
          <div key={group.key}>
            <p className="mb-1 text-xs font-medium text-muted-foreground">{dayHeading(group.key)}</p>
            <EventList events={group.events} viewerName={viewerName} onOpen={onOpen} />
          </div>
        ))}
      </div>
    </div>
  );
}

function EventList({
  events,
  viewerName,
  onOpen,
}: {
  events: ScheduleEvent[];
  viewerName: string;
  onOpen: (event: ScheduleEvent) => void;
}) {
  return (
    <ul className="divide-y overflow-hidden rounded-lg border">
      {events.map((event) => (
        <li key={event.id}>
          <button
            type="button"
            className="flex w-full items-start gap-3 px-3 py-2.5 text-left hover:bg-muted/50"
            onClick={() => onOpen(event)}
          >
            <span className="w-28 shrink-0 pt-0.5 text-sm text-muted-foreground tabular-nums">
              {formatTime(event.startsAt)}–{formatTime(event.endsAt)}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium">{event.title}</span>
              <span className="block truncate text-xs text-muted-foreground">
                {[event.assignee.trim() === viewerName.trim() ? "You" : event.assignee, event.location]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            </span>
            <EventKindBadge kind={event.kind} />
          </button>
        </li>
      ))}
    </ul>
  );
}
