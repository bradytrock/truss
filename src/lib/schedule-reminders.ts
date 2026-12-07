import type { Contact, ScheduleEvent } from "./types";

export const DEFAULT_REMINDER_HOURS_BEFORE = 24;

export type ReminderCandidate = {
  event: ScheduleEvent;
  contactId: string | null;
  remindAt: string;
  channel: "sms" | "email";
  message: string;
};

function reminderStamp(startsAt: string, hoursBefore: number) {
  const start = Date.parse(startsAt);
  if (!Number.isFinite(start)) return null;
  return new Date(start - hoursBefore * 3_600_000).toISOString();
}

export function customerReminderCopy(event: Pick<ScheduleEvent, "title" | "startsAt" | "location" | "kind">) {
  const when = new Date(event.startsAt);
  const day = when.toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
  const time = when.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  const place = event.location.trim() ? ` at ${event.location.trim()}` : "";
  return `Reminder: ${event.title || "your appointment"} is ${day} at ${time}${place}. Reply if you need to reschedule.`;
}

/** Events that should fire a customer reminder now (or within the look-ahead window). */
export function dueCustomerReminders(input: {
  events: ScheduleEvent[];
  now?: Date;
  lookAheadMinutes?: number;
}): ReminderCandidate[] {
  const now = input.now ?? new Date();
  const lookAhead = (input.lookAheadMinutes ?? 15) * 60_000;
  const stamp = now.getTime();
  const out: ReminderCandidate[] = [];
  for (const event of input.events) {
    if (event.customerRemindedAt) continue;
    if (!event.clientId && !event.jobId) continue;
    const hours = event.reminderHoursBefore ?? DEFAULT_REMINDER_HOURS_BEFORE;
    if (hours <= 0) continue;
    const remindAt = reminderStamp(event.startsAt, hours);
    if (!remindAt) continue;
    const remindMs = Date.parse(remindAt);
    if (!Number.isFinite(remindMs)) continue;
    if (remindMs > stamp + lookAhead) continue;
    if (Date.parse(event.startsAt) <= stamp) continue;
    out.push({
      event,
      contactId: null,
      remindAt,
      channel: "sms",
      message: customerReminderCopy(event),
    });
  }
  return out.sort((left, right) => left.remindAt.localeCompare(right.remindAt));
}

export function attachReminderContact(
  candidate: ReminderCandidate,
  contacts: Contact[],
  primaryContactId: string | null | undefined,
): ReminderCandidate {
  const contact =
    (primaryContactId && contacts.find((item) => item.id === primaryContactId)) ||
    contacts.find((item) => item.clientId === candidate.event.clientId) ||
    null;
  if (!contact) return candidate;
  const hasPhone = Boolean(contact.phone?.trim());
  return {
    ...candidate,
    contactId: contact.id,
    channel: hasPhone ? "sms" : "email",
  };
}

export function markRemindedPatch(at = new Date()) {
  return { customerRemindedAt: at.toISOString() };
}
