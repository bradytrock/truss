"use client";

import { useState, type FormEvent } from "react";
import { CalendarDays } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  ChoicePills,
  DateField,
  QuickFooter,
  QuickHeader,
  QuickLabel,
  QuickSection,
  TimeField,
  formatDuration,
  formatWeekdayDate,
  quickDialogBodyClass,
  quickDialogClass,
  quickFieldClass,
} from "@/components/quick-action-form";
import { useCrm } from "@/lib/crm-store";
import { initials } from "@/lib/format";
import { jobAddress } from "@/lib/job-record";
import {
  JOB_EVENT_KINDS,
  buildJobEvent,
  defaultJobEventSlot,
  eventCalendarLine,
  jobEventAssignees,
  jobEventTitle,
  jobEventWindow,
  placedCalendarLine,
  removedCalendarLine,
  updatedCalendarLine,
  type JobEventPerson,
} from "@/lib/job-event";
import { EVENT_KIND_LABELS, type EventKind, type Job, type ScheduleEvent } from "@/lib/types";

function timeFromIso(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "09:00";
  return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

export function JobEventDialog({
  open,
  onOpenChange,
  job,
  event,
  defaultDay,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  job: Job;
  event?: ScheduleEvent | null;
  defaultDay?: string;
  onSaved?: (event: ScheduleEvent) => void;
}) {
  return (
    <Dialog unsavedGuard={false} open={open} onOpenChange={onOpenChange}>
      {open ? (
        <JobEventEditor
          key={`${event?.id ?? "new"}:${defaultDay ?? ""}`}
          job={job}
          event={event}
          defaultDay={defaultDay}
          onOpenChange={onOpenChange}
          onSaved={onSaved}
        />
      ) : null}
    </Dialog>
  );
}

function JobEventEditor({
  job,
  event,
  defaultDay,
  onOpenChange,
  onSaved,
}: {
  job: Job;
  event?: ScheduleEvent | null;
  defaultDay?: string;
  onOpenChange: (open: boolean) => void;
  onSaved?: (event: ScheduleEvent) => void;
}) {
  const { user, staff, addScheduleEvent, updateScheduleEvent, deleteScheduleEvent } = useCrm();
  const viewerName = user.name || "";
  const roster = jobEventAssignees({
    staff,
    viewerName,
    viewerStaffId: user.staffId || null,
  });
  const viewerPerson =
    roster.find((person) => user.staffId && person.id === user.staffId) ??
    roster.find((person) => person.name === viewerName);
  const people = (() => {
    const assigned = event?.assignee.trim();
    if (assigned && !roster.some((person) => person.name === assigned)) {
      return [...roster, { id: event?.assigneeStaffId ?? "", name: assigned, teamId: event?.teamId ?? null }];
    }
    return roster;
  })();
  const seed = event
    ? {
        title: event.title,
        titleEdited: true,
        kind: event.kind,
        date: localDay(event.startsAt),
        start: timeFromIso(event.startsAt),
        end: timeFromIso(event.endsAt),
        timeEdited: true,
        location: event.location,
        assignee: event.assignee || viewerPerson?.name || viewerName,
        notes: event.notes,
      }
    : (() => {
        const slot = defaultJobEventSlot(new Date(), "production");
        return {
          title: jobEventTitle("production", job.name),
          titleEdited: false,
          kind: "production" as const,
          date: defaultDay || slot.date,
          start: slot.start,
          end: slot.end,
          timeEdited: false,
          location: jobAddress(job),
          assignee: viewerPerson?.name || viewerName,
          notes: "",
        };
      })();

  const [title, setTitle] = useState(seed.title);
  const [titleEdited, setTitleEdited] = useState(seed.titleEdited);
  const [kind, setKind] = useState<EventKind>(seed.kind);
  const [date, setDate] = useState(seed.date);
  const [start, setStart] = useState(seed.start);
  const [end, setEnd] = useState(seed.end);
  const [timeEdited, setTimeEdited] = useState(seed.timeEdited);
  const [location, setLocation] = useState(seed.location);
  const [assignee, setAssignee] = useState(seed.assignee);
  const [notes, setNotes] = useState(seed.notes);
  const [pending, setPending] = useState(false);
  const editing = Boolean(event);

  function pickKind(next: EventKind) {
    setKind(next);
    if (!titleEdited) setTitle(jobEventTitle(next, job.name));
    if (!timeEdited) {
      const window = jobEventWindow(next);
      setStart(window.start);
      setEnd(window.end);
    }
  }

  async function handleSubmit(formEvent: FormEvent) {
    formEvent.preventDefault();
    const person = people.find((item) => item.name === assignee);
    const draft = buildJobEvent({
      job,
      kind,
      title,
      date,
      start,
      end,
      location,
      notes,
      assigneeName: assignee,
      assigneeStaffId: person?.id ?? null,
      teamId: person?.teamId ?? null,
    });
    if (!draft) {
      toast.error("Pick a date, and an end time after the start.");
      return;
    }
    setPending(true);
    try {
      const saved = event
        ? await updateScheduleEvent(event.id, draft)
        : await addScheduleEvent(draft);
      toast.success(
        event
          ? updatedCalendarLine(draft.assignee, viewerName)
          : placedCalendarLine(draft.kind, draft.assignee, viewerName),
      );
      onOpenChange(false);
      onSaved?.(saved);
    } catch {
      // The store already explains the failure.
    } finally {
      setPending(false);
    }
  }

  async function handleDelete() {
    if (!event) return;
    setPending(true);
    try {
      await deleteScheduleEvent(event.id);
      toast.success(removedCalendarLine(event.assignee, viewerName));
      onOpenChange(false);
    } catch {
      // The store already explains the failure.
    } finally {
      setPending(false);
    }
  }

  const span = formatDuration(start, end);

  return (
      <DialogContent className={quickDialogClass("lg")}>
        <QuickHeader
          tone="blue"
          icon={<CalendarDays className="size-5" />}
          title={editing ? "Edit event" : "New event"}
          description={eventCalendarLine(assignee, viewerName)}
        />
        <form onSubmit={(formEvent) => void handleSubmit(formEvent)} className="flex min-h-0 flex-1 flex-col">
          <JobEventFields
            title={title}
            onTitle={(value) => {
              setTitleEdited(true);
              setTitle(value);
            }}
            kind={kind}
            onKind={pickKind}
            date={date}
            onDate={setDate}
            start={start}
            onStart={(value) => {
              setTimeEdited(true);
              setStart(value);
            }}
            end={end}
            onEnd={(value) => {
              setTimeEdited(true);
              setEnd(value);
            }}
            span={span}
            location={location}
            onLocation={setLocation}
            assignee={assignee}
            onAssignee={setAssignee}
            people={people}
            viewerName={viewerName}
            notes={notes}
            onNotes={setNotes}
          />
          <QuickFooter
            onCancel={() => onOpenChange(false)}
            pending={pending}
            submitLabel={editing ? "Save event" : "Add to calendars"}
            note={
              editing ? (
                <Button
                  type="button"
                  variant="ghost"
                  className="text-destructive"
                  disabled={pending}
                  onClick={() => void handleDelete()}
                >
                  Delete
                </Button>
              ) : null
            }
          />
        </form>
      </DialogContent>
  );
}

function localDay(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function JobEventFields({
  title,
  onTitle,
  kind,
  onKind,
  date,
  onDate,
  start,
  onStart,
  end,
  onEnd,
  span,
  location,
  onLocation,
  assignee,
  onAssignee,
  people,
  viewerName,
  notes,
  onNotes,
}: {
  title: string;
  onTitle: (value: string) => void;
  kind: EventKind;
  onKind: (kind: EventKind) => void;
  date: string;
  onDate: (value: string) => void;
  start: string;
  onStart: (value: string) => void;
  end: string;
  onEnd: (value: string) => void;
  span: string;
  location: string;
  onLocation: (value: string) => void;
  assignee: string;
  onAssignee: (value: string) => void;
  people: JobEventPerson[];
  viewerName: string;
  notes: string;
  onNotes: (value: string) => void;
}) {
  return (
    <div className={`${quickDialogBodyClass} flex-1 space-y-4 px-5 py-4`}>
      <div>
        <QuickLabel>Type</QuickLabel>
        <ChoicePills
          label="Event type"
          value={kind}
          onChange={onKind}
          options={JOB_EVENT_KINDS.map((value) => ({ value, label: EVENT_KIND_LABELS[value] }))}
        />
      </div>
      <div>
        <QuickLabel htmlFor="job-event-title">Title</QuickLabel>
        <Input
          id="job-event-title"
          className={quickFieldClass}
          value={title}
          onChange={(formEvent) => onTitle(formEvent.target.value)}
          placeholder="Install · Smith roof"
        />
      </div>
      <QuickSection>When</QuickSection>
      <div className="grid gap-3 sm:grid-cols-3">
        <div>
          <QuickLabel htmlFor="job-event-date">Date</QuickLabel>
          <DateField id="job-event-date" label="Date" value={date} display={formatWeekdayDate} onChange={onDate} />
        </div>
        <div>
          <QuickLabel htmlFor="job-event-start">Start</QuickLabel>
          <TimeField id="job-event-start" label="Start" value={start} onChange={onStart} />
        </div>
        <div>
          <QuickLabel htmlFor="job-event-end">End</QuickLabel>
          <TimeField id="job-event-end" label="End" value={end} onChange={onEnd} />
        </div>
      </div>
      {span ? <p className="-mt-2 text-xs text-muted-foreground">{span}</p> : null}
      <div>
        <QuickLabel htmlFor="job-event-where">Where</QuickLabel>
        <Input
          id="job-event-where"
          className={quickFieldClass}
          value={location}
          onChange={(formEvent) => onLocation(formEvent.target.value)}
          placeholder="Job site"
        />
      </div>
      <div>
        <QuickLabel>Whose calendar</QuickLabel>
        <Select
          value={assignee}
          onValueChange={(value) => onAssignee(String(value ?? ""))}
          items={people.map((person) => ({
            value: person.name,
            label: person.name === viewerName ? `${person.name} (you)` : person.name,
          }))}
        >
          <SelectTrigger className="h-10 w-full rounded-lg bg-white data-[size=default]:h-10" aria-label="Whose calendar">
            <span className="flex min-w-0 items-center gap-2">
              <span className="grid size-6 shrink-0 place-items-center rounded-full bg-neutral-900 text-[10px] font-medium text-white">
                {initials(assignee)}
              </span>
              <SelectValue />
            </span>
          </SelectTrigger>
          <SelectContent>
            {people.map((person) => (
              <SelectItem key={person.id || person.name} value={person.name}>
                {person.name === viewerName ? `${person.name} (you)` : person.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <p className="mt-1.5 text-xs text-muted-foreground">{eventCalendarLine(assignee, viewerName)}</p>
      </div>
      <div>
        <QuickLabel htmlFor="job-event-notes" optional>
          Notes
        </QuickLabel>
        <Textarea
          id="job-event-notes"
          className="min-h-16 rounded-lg bg-white"
          value={notes}
          onChange={(formEvent) => onNotes(formEvent.target.value)}
          placeholder="Gate code, who to ask for, what to bring"
          rows={2}
        />
      </div>
    </div>
  );
}
