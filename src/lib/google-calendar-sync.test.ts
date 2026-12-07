import assert from "node:assert/strict";
import {
  googlePullPatch,
  organizerStaffForSync,
  shouldPushEventToGoogle,
} from "./google-calendar-sync.ts";
import type { CalendarAccount, ScheduleEvent, StaffMember } from "./types.ts";

assert.equal(shouldPushEventToGoogle({ kind: "meeting", syncToGoogle: false, guestEmails: [] }), false);
assert.equal(shouldPushEventToGoogle({ kind: "production", syncToGoogle: undefined, guestEmails: [] }), true);
assert.equal(shouldPushEventToGoogle({ kind: "meeting", syncToGoogle: true, guestEmails: [] }), true);
assert.equal(
  shouldPushEventToGoogle({ kind: "meeting", syncToGoogle: false, guestEmails: ["a@b.com"], googleEventId: "" }),
  true,
);

const staff: StaffMember[] = [
  {
    id: "alex",
    name: "Alex Rivera",
    title: "Lead",
    role: "superintendent",
    teamId: null,
    initials: "AR",
    email: "alex@example.com",
    phone: "",
    cardSlug: "alex.rivera",
    emailSignature: "",
    locked: false,
    restricted: false,
    inviteExpiresAt: null,
    inviteToken: null,
  },
];
const accounts: CalendarAccount[] = [
  {
    staffId: "alex",
    googleEmail: "alex@gmail.com",
    calendarId: "primary",
    linked: true,
    linkedAt: "2026-12-01T00:00:00.000Z",
    shareWithTeam: false,
    source: "google",
  },
];

assert.equal(
  organizerStaffForSync({
    event: { assigneeStaffId: "alex", assignee: "Alex Rivera", googleOrganizerStaffId: null },
    staff,
    accounts,
  }),
  "alex",
);

const event: ScheduleEvent = {
  id: "evt-1",
  title: "Install",
  kind: "production",
  startsAt: "2026-12-08T14:00:00.000Z",
  endsAt: "2026-12-08T22:00:00.000Z",
  location: "12 Oak",
  assignee: "Alex",
  opportunityId: null,
  jobId: null,
  clientId: null,
  notes: "",
  googleEventId: "g-1",
};

assert.equal(
  googlePullPatch(event, {
    googleEventId: "g-1",
    title: "Install",
    startsAt: event.startsAt,
    endsAt: event.endsAt,
    location: "12 Oak",
  }),
  null,
);

const patch = googlePullPatch(
  event,
  {
    googleEventId: "g-1",
    title: "Install moved",
    startsAt: "2026-12-08T15:00:00.000Z",
    endsAt: "2026-12-08T23:00:00.000Z",
    location: "12 Oak",
    updatedAt: "2026-12-08T12:00:00.000Z",
  },
  "2026-12-08T11:00:00.000Z",
);
assert.equal(patch?.title, "Install moved");
assert.equal(patch?.startsAt, "2026-12-08T15:00:00.000Z");

const keepLocal = googlePullPatch(
  event,
  {
    googleEventId: "g-1",
    title: "Install moved",
    startsAt: "2026-12-08T15:00:00.000Z",
    endsAt: "2026-12-08T23:00:00.000Z",
    location: "12 Oak",
    updatedAt: "2026-12-08T12:00:00.000Z",
  },
  "2026-12-08T13:00:00.000Z",
);
assert.equal(keepLocal, null);

console.log("google-calendar-sync.test.ts: ok");
