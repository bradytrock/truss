"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useState, type FormEvent, type ReactNode } from "react";
import { CalendarDays, ClipboardCheck, Flag, Home, MapPin, Search, Users } from "lucide-react";
import { toast } from "sonner";
import { queuePhotoAnalysis } from "@/components/photo-analysis-controls";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
import { EstimateStatusBadge } from "@/components/status-badge";
import { initials, formatCurrencyFull } from "@/lib/format";
import { amountForEstimate, lineIncluded, linesForEstimate } from "@/lib/estimate-totals";
import { estimateReadyToInvoice } from "@/lib/estimate-signers";
import { estimatesForInvoiceStart } from "@/lib/invoice-start";
import { jobForLead } from "@/lib/job-record";
import { withCoOwnerSigner } from "@/lib/parties";
import { workMarket } from "@/lib/market";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { EventLocationField } from "@/components/event-location-field";
import { guestInviteHint, parseGuestEmails, partitionGuestEmails } from "@/lib/calendar-invite";
import { useCrm } from "@/lib/crm-store";
import { eventLocationPlaces, resolveTypedEventLink } from "@/lib/event-location";
import { localYmd } from "@/lib/format";
import { LogPaymentDialog } from "@/components/log-financial-dialogs";
import {
  EVENT_KIND_LABELS,
  PHOTO_CATEGORIES,
  PHOTO_CATEGORY_LABELS,
  type EventKind,
  type PhotoCategory,
  type ScheduleEvent,
} from "@/lib/types";
import { canCreateInvoices } from "@/lib/visibility";

type InvoiceStartStep = "ask" | "estimate" | "blank";

export function CreateInvoiceDialog({
  open,
  onOpenChange,
  defaultClientId,
  defaultJobId,
  onCreated,
  unsavedGuard = true,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultClientId?: string | null;
  defaultJobId?: string;
  onCreated?: (invoiceId: string) => void;
  unsavedGuard?: boolean;
}) {
  const router = useRouter();
  const {
    jobs,
    opportunities,
    estimates,
    estimateLines,
    invoices,
    contacts,
    addInvoice,
    convertEstimateToInvoice,
    customerName,
    effectiveStaff,
    viewer,
  } = useCrm();
  const [step, setStep] = useState<InvoiceStartStep>("ask");
  const [estimateId, setEstimateId] = useState("");
  const [estimateQuery, setEstimateQuery] = useState("");
  const [jobId, setJobId] = useState(defaultJobId ?? jobs[0]?.id ?? "");
  const dueDefault = (() => {
    const date = new Date();
    date.setDate(date.getDate() + 30);
    return localYmd(date);
  })();
  const [dueAt, setDueAt] = useState(dueDefault);
  const [notes, setNotes] = useState("");
  const [pending, setPending] = useState(false);
  const allowed = canCreateInvoices(effectiveStaff?.role ?? viewer?.role);

  const fallbackJobId = jobs[0]?.id ?? "";

  useEffect(() => {
    if (!open) return;
    setStep("ask");
    setEstimateId("");
    setEstimateQuery("");
    setPending(false);
    setJobId(defaultJobId ?? fallbackJobId);
    const date = new Date();
    date.setDate(date.getDate() + 30);
    setDueAt(localYmd(date));
    setNotes("");
  }, [defaultJobId, fallbackJobId, open]);

  const job = jobs.find((item) => item.id === jobId);
  const lockedToJob = Boolean(defaultJobId);
  const estimateHaystack = useMemo(
    () => (estimate: (typeof estimates)[number]) => {
      const relatedJob = jobs.find((item) => item.id === estimate.jobId);
      return [customerName(estimate), relatedJob?.name, relatedJob?.code].filter(Boolean).join(" ");
    },
    [customerName, jobs],
  );
  const invoiceEstimates = useMemo(
    () =>
      estimates.filter((estimate) => {
        const relatedJob =
          jobs.find((item) => item.id === estimate.jobId) ?? jobForLead(jobs, estimate.opportunityId);
        return estimateReadyToInvoice(withCoOwnerSigner(estimate, relatedJob, contacts));
      }),
    [contacts, estimates, jobs],
  );
  const scopedEstimates = useMemo(
    () => estimatesForInvoiceStart(invoiceEstimates, { jobId: defaultJobId, haystack: estimateHaystack }),
    [defaultJobId, estimateHaystack, invoiceEstimates],
  );
  const visibleEstimates = useMemo(
    () =>
      estimatesForInvoiceStart(invoiceEstimates, {
        jobId: defaultJobId,
        query: estimateQuery,
        haystack: estimateHaystack,
      }),
    [defaultJobId, estimateHaystack, estimateQuery, invoiceEstimates],
  );
  const jobHasEstimates = useMemo(
    () =>
      estimates.some(
        (estimate) => !estimate.archivedAt && (!defaultJobId || estimate.jobId === defaultJobId),
      ),
    [defaultJobId, estimates],
  );
  const invoicedEstimateIds = useMemo(() => {
    const ids = new Set<string>();
    for (const invoice of invoices) {
      if (!invoice.estimateId || invoice.archivedAt || invoice.status === "void") continue;
      ids.add(invoice.estimateId);
    }
    return ids;
  }, [invoices]);
  const selectedIncluded = estimateId
    ? linesForEstimate(estimateLines, estimateId).filter(lineIncluded).length
    : 0;

  function finish(invoiceId: string) {
    onOpenChange(false);
    if (onCreated) onCreated(invoiceId);
    else router.push(`/invoices/${invoiceId}`);
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (pending) return;
    if (!allowed) {
      toast.error("This seat cannot create invoices.");
      return;
    }
    const invoiceName = job?.name.trim() || (job ? customerName(job) : "") || "Invoice";
    if (!jobId || !job) {
      toast.error("A job is required.");
      return;
    }
    setPending(true);
    try {
      const invoice = await addInvoice({
        name: invoiceName,
        clientId: job.clientId ?? defaultClientId ?? null,
        jobId,
        dueAt: dueAt || null,
        notes,
      });
      toast.success(`${invoice.number} drafted.`);
      finish(invoice.id);
    } catch {
      setPending(false);
    }
  }

  async function handleConvert() {
    if (pending) return;
    if (!allowed) {
      toast.error("This seat cannot create invoices.");
      return;
    }
    if (!estimateId) {
      toast.error("Pick an estimate.");
      return;
    }
    if (selectedIncluded === 0) {
      toast.error("Add at least one included line before converting.");
      return;
    }
    setPending(true);
    try {
      const invoice = await convertEstimateToInvoice(estimateId);
      const source = estimates.find((item) => item.id === estimateId);
      toast.success(
        source ? `${invoice.number} drafted from ${source.number}.` : `${invoice.number} drafted.`,
      );
      finish(invoice.id);
    } catch {
      setPending(false);
    }
  }

  return (
    <Dialog
      unsavedGuard={unsavedGuard}
      open={open}
      onOpenChange={(next) => {
        if (pending) return;
        onOpenChange(next);
      }}
    >
      <DialogContent className="sm:max-w-lg">
        {step === "ask" ? (
          <>
            <DialogHeader>
              <DialogTitle>New invoice</DialogTitle>
              <DialogDescription>
                Are you creating this invoice from an existing estimate?
              </DialogDescription>
            </DialogHeader>
            <div className="grid gap-2">
              <button
                type="button"
                disabled={!allowed || pending}
                onClick={() => setStep("estimate")}
                className="rounded-md border px-3 py-3 text-left hover:bg-muted/40 disabled:opacity-50"
              >
                <span className="block font-medium">Yes, from an estimate</span>
                <span className="mt-0.5 block text-xs text-muted-foreground">
                  The invoice uses that estimate&apos;s name and included lines.
                </span>
              </button>
              <button
                type="button"
                disabled={!allowed || pending}
                onClick={() => setStep("blank")}
                className="rounded-md border px-3 py-3 text-left hover:bg-muted/40 disabled:opacity-50"
              >
                <span className="block font-medium">No, start blank</span>
                <span className="mt-0.5 block text-xs text-muted-foreground">
                  Continue with a new draft on a job.
                </span>
              </button>
              {allowed ? null : (
                <p className="text-sm text-muted-foreground">This seat cannot create invoices.</p>
              )}
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
            </DialogFooter>
          </>
        ) : null}

        {step === "estimate" ? (
          <>
            <DialogHeader>
              <DialogTitle>Choose an estimate</DialogTitle>
              <DialogDescription>
                The invoice keeps this estimate&apos;s name and included lines.
              </DialogDescription>
            </DialogHeader>
            {scopedEstimates.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                {jobHasEstimates
                  ? "Convert to invoice after both homeowners have signed, or after a signed contract is on file."
                  : lockedToJob
                    ? "This job has no estimates yet."
                    : "No estimates in the book yet."}
              </p>
            ) : (
              <div className="grid gap-2">
                {scopedEstimates.length > 5 ? (
                  <div className="relative">
                    <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      value={estimateQuery}
                      onChange={(event) => setEstimateQuery(event.target.value)}
                      placeholder="Search estimates"
                      className="pl-8"
                      aria-label="Search estimates"
                    />
                  </div>
                ) : null}
                {visibleEstimates.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No estimates match that search.</p>
                ) : (
                  <ul className="max-h-72 space-y-1 overflow-y-auto rounded-md border p-1">
                    {visibleEstimates.map((estimate) => {
                      const selected = estimateId === estimate.id;
                      const relatedJob = jobs.find((item) => item.id === estimate.jobId);
                      const opportunity = opportunities.find((item) => item.id === estimate.opportunityId);
                      const included = linesForEstimate(estimateLines, estimate.id).filter(lineIncluded).length;
                      const amount = amountForEstimate(
                        estimate,
                        estimateLines,
                        workMarket(relatedJob, opportunity),
                      );
                      return (
                        <li key={estimate.id}>
                          <button
                            type="button"
                            aria-pressed={selected}
                            onClick={() => setEstimateId(estimate.id)}
                            className={`flex w-full items-start justify-between gap-3 rounded-md px-3 py-2 text-left ${
                              selected ? "bg-muted/60" : "hover:bg-muted/40"
                            }`}
                          >
                            <span className="min-w-0">
                              <span className="block font-medium">
                                {estimate.number}
                                <span className="font-normal text-muted-foreground"> · {estimate.name}</span>
                              </span>
                              <span className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                                <EstimateStatusBadge status={estimate.status} />
                                <span>
                                  {included} {included === 1 ? "line" : "lines"}
                                  {relatedJob && !lockedToJob ? ` · ${relatedJob.name}` : ""}
                                  {invoicedEstimateIds.has(estimate.id) ? " · Already invoiced" : ""}
                                </span>
                              </span>
                            </span>
                            <span className="shrink-0 text-sm tabular-nums text-muted-foreground">
                              {formatCurrencyFull(amount)}
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
                {estimateId && selectedIncluded === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    This estimate has no included lines to bill.
                  </p>
                ) : null}
              </div>
            )}
            <DialogFooter>
              <Button type="button" variant="outline" disabled={pending} onClick={() => setStep("ask")}>
                Back
              </Button>
              {scopedEstimates.length === 0 ? (
                <Button type="button" disabled={pending} onClick={() => setStep("blank")}>
                  Start blank
                </Button>
              ) : (
                <Button
                  type="button"
                  disabled={pending || !estimateId || selectedIncluded === 0}
                  onClick={() => void handleConvert()}
                >
                  {pending ? "Creating…" : "Create invoice"}
                </Button>
              )}
            </DialogFooter>
          </>
        ) : null}

        {step === "blank" ? (
          <>
            <DialogHeader>
              <DialogTitle>New invoice</DialogTitle>
              <DialogDescription>
                Named after the job. Change the title on the invoice if you need a draw or deposit name.
              </DialogDescription>
            </DialogHeader>
            <form onSubmit={handleSubmit} className="grid gap-3">
              <Field label="Job">
                <Select
                  value={jobId}
                  onValueChange={(value) => setJobId(String(value ?? ""))}
                  disabled={lockedToJob}
                  items={jobs.map((item) => ({
                    value: item.id,
                    label: `${item.name} — ${customerName(item)}`,
                  }))}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {jobs.map((item) => (
                      <SelectItem key={item.id} value={item.id}>
                        {item.name} — {customerName(item)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <Field label="Due" htmlFor="inv-due">
                <Input
                  id="inv-due"
                  type="date"
                  value={dueAt}
                  onChange={(event) => setDueAt(event.target.value)}
                />
              </Field>
              <Field label="Notes" htmlFor="inv-notes">
                <Textarea
                  id="inv-notes"
                  value={notes}
                  onChange={(event) => setNotes(event.target.value)}
                  rows={2}
                  placeholder="Prints after the total on the invoice and PDF."
                />
              </Field>
              <DialogFooter>
                <Button type="button" variant="outline" disabled={pending} onClick={() => setStep("ask")}>
                  Back
                </Button>
                <Button type="submit" disabled={pending}>
                  {pending ? "Creating…" : "Create draft"}
                </Button>
              </DialogFooter>
            </form>
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function timeFromIso(iso: string) {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

export function CreateEventDialog({
  open,
  onOpenChange,
  defaultDay,
  defaultStart,
  defaultEnd,
  defaultTitle,
  event,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultDay?: string;
  defaultStart?: string;
  defaultEnd?: string;
  defaultTitle?: string;
  event?: ScheduleEvent | null;
}) {
  const {
    jobs,
    clients,
    opportunities,
    teamMembers,
    user,
    addScheduleEvent,
    updateScheduleEvent,
    deleteScheduleEvent,
    staff,
    contacts,
  } = useCrm();
  const locationPlaces = useMemo(
    () => eventLocationPlaces({ jobs, clients, contacts }),
    [jobs, clients, contacts],
  );
  const people = teamMembers.length > 0 ? teamMembers : [user.name].filter(Boolean);
  const defaultAssignee = user.name || people[0] || "";
  const [title, setTitle] = useState("");
  const [kind, setKind] = useState<EventKind>("meeting");
  const [date, setDate] = useState(localYmd(new Date()));
  const [startTime, setStartTime] = useState("09:00");
  const [endTime, setEndTime] = useState("10:00");
  const [location, setLocation] = useState("");
  const [assignee, setAssignee] = useState(defaultAssignee);
  const [jobId, setJobId] = useState("");
  const [opportunityId, setOpportunityId] = useState("");
  const [notes, setNotes] = useState("");
  const [guestEmails, setGuestEmails] = useState<string[]>([]);
  const [guestDraft, setGuestDraft] = useState("");
  const guestInputId = useId();
  const guestListId = useId();
  const guestHintId = useId();
  const editing = Boolean(event);
  const guestRoster = {
    staffEmails: staff.map((member) => member.email),
  };
  const guestPreview = partitionGuestEmails(parseGuestEmails([...guestEmails, guestDraft]), guestRoster);
  const contactOptions = contacts.filter((contact) => contact.email.trim());

  useEffect(() => {
    if (!open) return;
    if (event) {
      setTitle(event.title);
      setKind(event.kind);
      setDate(localYmd(new Date(event.startsAt)));
      setStartTime(timeFromIso(event.startsAt));
      setEndTime(timeFromIso(event.endsAt));
      setLocation(event.location);
      setAssignee(event.assignee || defaultAssignee);
      setJobId(event.jobId ?? "");
      setOpportunityId(event.opportunityId ?? "");
      setNotes(event.notes);
      setGuestEmails(parseGuestEmails(event.guestEmails ?? []));
      setGuestDraft("");
      return;
    }
    setTitle(defaultTitle ?? "");
    setKind("meeting");
    setDate(defaultDay || localYmd(new Date()));
    setStartTime(defaultStart || "09:00");
    setEndTime(defaultEnd || "10:00");
    setLocation("");
    setAssignee(defaultAssignee);
    setJobId("");
    setOpportunityId("");
    setNotes("");
    setGuestEmails([]);
    setGuestDraft("");
  }, [
    open,
    event,
    defaultDay,
    defaultStart,
    defaultEnd,
    defaultTitle,
    defaultAssignee,
  ]);

  function commitGuestDraft(raw: string, announce = true) {
    const emails = parseGuestEmails(raw);
    if (raw.trim() && emails.length === 0) {
      if (announce) toast.error("Enter an email address.");
      return null;
    }
    const next = parseGuestEmails([...guestEmails, ...emails]);
    setGuestEmails(next);
    setGuestDraft("");
    return next;
  }

  async function handleSubmit(formEvent: FormEvent) {
    formEvent.preventDefault();
    if (!title.trim()) {
      toast.error("Give the event a title.");
      return;
    }
    const committedGuests = commitGuestDraft(guestDraft);
    if (!committedGuests) return;
    let nextLocation = location.trim();
    let nextJobId = jobId;
    if (!nextJobId && nextLocation) {
      const linked = resolveTypedEventLink(nextLocation, locationPlaces);
      if (linked) {
        nextJobId = linked.jobId;
        if (linked.location) nextLocation = linked.location;
      }
    }
    const job = jobs.find((item) => item.id === nextJobId);
    const opportunity = opportunities.find((item) => item.id === opportunityId);
    const assigneeMember = staff.find((member) => member.name === assignee);
    const payload = {
      title: title.trim(),
      kind,
      startsAt: new Date(`${date}T${startTime}:00`).toISOString(),
      endsAt: new Date(`${date}T${endTime}:00`).toISOString(),
      location: nextLocation,
      assignee,
      assigneeStaffId: assigneeMember?.id ?? null,
      teamId: assigneeMember?.teamId ?? null,
      opportunityId: opportunityId || null,
      jobId: nextJobId || null,
      clientId: job?.clientId ?? opportunity?.clientId ?? null,
      notes,
      guestEmails: committedGuests,
      reminderHoursBefore: 24,
      syncToGoogle:
        kind === "inspection" ||
        kind === "production" ||
        kind === "repair" ||
        kind === "punch" ||
        committedGuests.length > 0,
    };
    try {
      if (event) {
        await updateScheduleEvent(event.id, payload);
        toast.success("Event updated.");
      } else {
        await addScheduleEvent(payload);
        toast.success("Event added to the week.");
      }
      onOpenChange(false);
    } catch {
      // Store already toasted.
    }
  }

  async function handleDelete() {
    if (!event) return;
    try {
      await deleteScheduleEvent(event.id);
      toast.success("Event deleted.");
      onOpenChange(false);
    } catch {
      // Store already toasted.
    }
  }

  const kindOptions: { value: EventKind; label: string; icon: ReactNode }[] = [
    { value: "site_walk", label: EVENT_KIND_LABELS.site_walk, icon: <MapPin className="size-3.5" /> },
    { value: "inspection", label: EVENT_KIND_LABELS.inspection, icon: <Search className="size-3.5" /> },
    { value: "production", label: EVENT_KIND_LABELS.production, icon: <Home className="size-3.5" /> },
    { value: "repair", label: EVENT_KIND_LABELS.repair, icon: <ClipboardCheck className="size-3.5" /> },
    { value: "meeting", label: EVENT_KIND_LABELS.meeting, icon: <Users className="size-3.5" /> },
    { value: "pre_bid", label: EVENT_KIND_LABELS.pre_bid, icon: <Flag className="size-3.5" /> },
    { value: "punch", label: EVENT_KIND_LABELS.punch, icon: <ClipboardCheck className="size-3.5" /> },
  ];
  const span = formatDuration(startTime, endTime);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className={quickDialogClass("xl")}>
        <QuickHeader
          tone="blue"
          icon={<CalendarDays className="size-5" />}
          title={editing ? "Edit event" : "Schedule an event"}
          description="Site walks, inspections, production days and owner meetings."
        />
        <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
          <div className={`${quickDialogBodyClass} flex-1 space-y-4 px-5 py-4`}>
          <div>
            <QuickLabel htmlFor="evt-title" required>Title</QuickLabel>
            <Input
              id="evt-title"
              className={quickFieldClass}
              value={title}
              onChange={(formEvent) => setTitle(formEvent.target.value)}
              placeholder="e.g. Pre-bid walk"
              autoFocus
            />
          </div>
          <div>
            <QuickLabel>Type</QuickLabel>
            <ChoicePills
              label="Event type"
              value={kind}
              onChange={setKind}
              options={kindOptions}
            />
          </div>
          <QuickSection>When & where</QuickSection>
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <QuickLabel htmlFor="evt-date">Date</QuickLabel>
              <DateField
                id="evt-date"
                label="Date"
                value={date}
                display={formatWeekdayDate}
                onChange={setDate}
              />
            </div>
            <div>
              <QuickLabel htmlFor="evt-start">Start</QuickLabel>
              <TimeField id="evt-start" label="Start" value={startTime} onChange={setStartTime} />
            </div>
            <div>
              <QuickLabel htmlFor="evt-end">End</QuickLabel>
              <TimeField id="evt-end" label="End" value={endTime} onChange={setEndTime} />
            </div>
          </div>
          {span ? <p className="-mt-2 text-xs text-muted-foreground">{span}</p> : null}
          <div>
            <QuickLabel htmlFor="evt-loc">Location</QuickLabel>
            <EventLocationField
              key={open ? `${event?.id ?? "new"}:${defaultDay ?? ""}:${defaultStart ?? ""}` : "closed"}
              id="evt-loc"
              value={location}
              jobId={jobId}
              places={locationPlaces}
              onValueChange={setLocation}
              onJobIdChange={setJobId}
            />
          </div>
          <div>
            <QuickLabel>Assignee</QuickLabel>
            <Select
              value={assignee}
              onValueChange={(value) => setAssignee(String(value ?? ""))}
              items={people.map((person) => ({
                value: person,
                label: person === user.name ? `${person} (you)` : person,
              }))}
            >
              <SelectTrigger className="h-10 w-full rounded-lg bg-white data-[size=default]:h-10">
                <span className="flex min-w-0 items-center gap-2">
                  <span className="grid size-6 shrink-0 place-items-center rounded-full bg-neutral-900 text-[10px] font-medium text-white">
                    {initials(assignee)}
                  </span>
                  <SelectValue />
                </span>
              </SelectTrigger>
              <SelectContent>
                {people.map((person) => (
                  <SelectItem key={person} value={person}>
                    {person === user.name ? `${person} (you)` : person}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <p className="text-[11px] font-semibold tracking-[0.14em] text-muted-foreground uppercase">
            Link & invite <span className="font-normal tracking-normal normal-case">· optional</span>
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <QuickLabel>Job</QuickLabel>
              <Select
                value={jobId || "none"}
                onValueChange={(value) => setJobId(value === "none" ? "" : String(value ?? ""))}
                items={[
                  { value: "none", label: "None" },
                  ...jobs.map((job) => ({ value: job.id, label: job.name })),
                ]}
              >
                <SelectTrigger className={`${quickFieldClass} w-full`}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">None</SelectItem>
                  {jobs.map((job) => (
                    <SelectItem key={job.id} value={job.id}>
                      {job.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <QuickLabel>Pursuit</QuickLabel>
              <Select
                value={opportunityId || "none"}
                onValueChange={(value) =>
                  setOpportunityId(value === "none" ? "" : String(value ?? ""))
                }
                items={[
                  { value: "none", label: "None" },
                  ...opportunities.map((opportunity) => ({
                    value: opportunity.id,
                    label: opportunity.name,
                  })),
                ]}
              >
                <SelectTrigger className={`${quickFieldClass} w-full`}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">None</SelectItem>
                  {opportunities.map((opportunity) => (
                    <SelectItem key={opportunity.id} value={opportunity.id}>
                      {opportunity.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div>
            <QuickLabel htmlFor={guestInputId}>Invite guests</QuickLabel>
            <Input
              id={guestInputId}
              className={quickFieldClass}
              value={guestDraft}
              list={guestListId}
              onChange={(formEvent) => {
                const value = formEvent.target.value;
                if (/[,\n;]$/.test(value)) {
                  commitGuestDraft(value);
                  return;
                }
                setGuestDraft(value);
              }}
              onKeyDown={(formEvent) => {
                if (formEvent.key === "Enter") {
                  formEvent.preventDefault();
                  commitGuestDraft(guestDraft);
                }
              }}
              onBlur={() => {
                if (guestDraft.trim()) commitGuestDraft(guestDraft, false);
              }}
              aria-describedby={guestHintId}
              placeholder="Add emails, separated by commas"
            />
            <datalist id={guestListId}>
              {contactOptions.map((contact) => (
                <option key={contact.id} value={contact.email}>
                  {contact.name}
                </option>
              ))}
            </datalist>
            {guestEmails.length > 0 ? (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {guestEmails.map((email) => (
                  <span
                    key={email}
                    className="inline-flex items-center gap-1 rounded-full border border-border bg-muted px-2 py-0.5 text-xs"
                  >
                    {email}
                    <button
                      type="button"
                      className="text-muted-foreground hover:text-foreground"
                      aria-label={`Remove ${email}`}
                      onClick={() => setGuestEmails((current) => current.filter((item) => item !== email))}
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
            ) : null}
            <p id={guestHintId} className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
              {guestEmails.length > 0 || guestDraft.trim()
                ? guestInviteHint(guestPreview.outside, guestPreview.inside)
                : "Outside guests get a Google Calendar invite. Teammates already see it here."}
            </p>
          </div>
          <div>
            <QuickLabel htmlFor="evt-notes">Notes</QuickLabel>
            <Textarea
              id="evt-notes"
              className="min-h-20 rounded-lg bg-white"
              value={notes}
              onChange={(formEvent) => setNotes(formEvent.target.value)}
              placeholder="Gate code, who to ask for, what to bring"
              rows={2}
            />
          </div>
          </div>
          <QuickFooter
            onCancel={() => onOpenChange(false)}
            submitLabel={editing ? "Save changes" : "Add event"}
            note={
              editing ? (
                <Button type="button" variant="ghost" className="text-destructive" onClick={() => void handleDelete()}>
                  Delete
                </Button>
              ) : null
            }
          />
        </form>
      </DialogContent>
    </Dialog>
  );
}


export function RecordPaymentDialog({
  open,
  onOpenChange,
  invoiceId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  invoiceId: string;
}) {
  const { invoices } = useCrm();
  const invoice = invoices.find((item) => item.id === invoiceId);
  return (
    <LogPaymentDialog
      open={open}
      onOpenChange={onOpenChange}
      defaultInvoiceId={invoiceId}
      defaultJobId={invoice?.jobId}
    />
  );
}

export function AddPhotoDialog({
  open,
  onOpenChange,
  jobId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  jobId: string;
}) {
  const { addJobPhoto } = useCrm();
  const [caption, setCaption] = useState("");
  const [category, setCategory] = useState<PhotoCategory>("progress");
  const [takenAt, setTakenAt] = useState(localYmd(new Date()));
  const [imageUrl, setImageUrl] = useState("");
  const [file, setFile] = useState<File | undefined>();
  const [pending, setPending] = useState(false);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    const photo = await addJobPhoto({
      jobId,
      caption,
      category,
      takenAt,
      imageUrl,
      file,
    });
    if (photo) queuePhotoAnalysis(photo.jobId, [photo.id]);
    setPending(false);
    if (file || imageUrl.trim()) {
      toast.success("Photo added to the job.");
      onOpenChange(false);
      setCaption("");
      setImageUrl("");
      setFile(undefined);
    }
  }

  return (
    <Dialog unsavedGuard={false} open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Add job photo</DialogTitle>
          <DialogDescription>
            Upload from the field or paste a URL. Files go to the company job-photos bucket.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="grid gap-3">
          <Field label="Caption" htmlFor="ph-cap">
            <Input
              id="ph-cap"
              value={caption}
              onChange={(event) => setCaption(event.target.value)}
              placeholder="What should the office see?"
            />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Tag">
              <Select
                value={category}
                onValueChange={(value) => setCategory(value as PhotoCategory)}
                items={PHOTO_CATEGORIES.map((item) => ({
                  value: item,
                  label: PHOTO_CATEGORY_LABELS[item],
                }))}
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {PHOTO_CATEGORIES.map((item) => (
                    <SelectItem key={item} value={item}>
                      {PHOTO_CATEGORY_LABELS[item]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field label="Taken" htmlFor="ph-date">
              <Input
                id="ph-date"
                type="date"
                value={takenAt}
                onChange={(event) => setTakenAt(event.target.value)}
              />
            </Field>
          </div>
          <Field label="Upload">
            <Input
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              onChange={(event) => setFile(event.target.files?.[0])}
            />
          </Field>
          <Field label="Or image URL" htmlFor="ph-url">
            <Input
              id="ph-url"
              value={imageUrl}
              onChange={(event) => setImageUrl(event.target.value)}
              placeholder="https://"
            />
          </Field>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : "Add photo"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function Field({
  label,
  htmlFor,
  children,
}: {
  label: string;
  htmlFor?: string;
  children: ReactNode;
}) {
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
    </div>
  );
}
