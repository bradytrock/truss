import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import { JobCalendarPanel } from "./job-calendar.tsx";
import { JobEventFields } from "./job-event-dialog.tsx";
import type { ScheduleEvent } from "../lib/types.ts";

function visit(partial: Partial<ScheduleEvent> & Pick<ScheduleEvent, "id" | "title" | "kind" | "startsAt" | "endsAt">): ScheduleEvent {
  return {
    location: "410 Shady Oaks Ln",
    assignee: "Alex Rivera",
    assigneeStaffId: "alex",
    teamId: "crew-a",
    opportunityId: null,
    jobId: "job-1",
    clientId: "client-1",
    notes: "",
    ...partial,
  };
}

const now = new Date();
const start = new Date(now);
start.setHours(10, 0, 0, 0);
const end = new Date(now);
end.setHours(14, 0, 0, 0);
const yesterday = new Date(now);
yesterday.setDate(now.getDate() - 2);
yesterday.setHours(9, 0, 0, 0);
const yesterdayEnd = new Date(yesterday);
yesterdayEnd.setHours(11, 0, 0, 0);

const html = renderToStaticMarkup(
  <JobCalendarPanel
    events={[
      visit({
        id: "install",
        title: "Install · Whitfield roof",
        kind: "production",
        startsAt: start.toISOString(),
        endsAt: end.toISOString(),
      }),
      visit({
        id: "repair",
        title: "Repair · chimney leak",
        kind: "repair",
        startsAt: yesterday.toISOString(),
        endsAt: yesterdayEnd.toISOString(),
      }),
    ]}
    viewerName="Alex Rivera"
    canCreate
    onCreate={() => {}}
    onOpen={() => {}}
  />,
);

assert.match(html, /This job&#x27;s calendar|This job's calendar/);
assert.match(html, /Install · Whitfield roof/);
assert.match(html, /Repair · chimney leak/);
assert.match(html, /Your calendar/);
assert.match(html, /href="\/calendar"/);
assert.match(html, /You/);
assert.match(html, /Upcoming/);
assert.match(html, /Earlier/);
assert.match(html, /New event/);

const empty = renderToStaticMarkup(
  <JobCalendarPanel events={[]} viewerName="Alex Rivera" canCreate onCreate={() => {}} onOpen={() => {}} />,
);
assert.match(empty, /Nothing on this job&#x27;s calendar yet|Nothing on this job's calendar yet/);
assert.match(empty, /your calendar/);

const fields = renderToStaticMarkup(
  <JobEventFields
    title="Install · Whitfield roof"
    onTitle={() => {}}
    kind="production"
    onKind={() => {}}
    date="2026-12-16"
    onDate={() => {}}
    start="08:00"
    onStart={() => {}}
    end="16:00"
    onEnd={() => {}}
    span="8 hours"
    location="410 Shady Oaks Ln"
    onLocation={() => {}}
    assignee="Alex Rivera"
    onAssignee={() => {}}
    people={[
      { id: "alex", name: "Alex Rivera", teamId: "crew-a" },
      { id: "priya", name: "Priya Shah", teamId: "crew-b" },
    ]}
    viewerName="Alex Rivera"
    notes=""
    onNotes={() => {}}
  />,
);
assert.match(fields, /Install/);
assert.match(fields, /Repair/);
assert.match(fields, /Inspection/);
assert.match(fields, /aria-checked="true"/);
assert.match(fields, /Install · Whitfield roof/);
assert.match(fields, /410 Shady Oaks Ln/);
assert.match(fields, /On your calendar and this job&#x27;s calendar|On your calendar and this job's calendar/);
assert.match(fields, /8 hours/);

console.log("job-calendar.test.tsx ok");
