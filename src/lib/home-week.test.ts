import assert from "node:assert/strict";
import { buildHomeWeek, homeWeekStart } from "./home-week.ts";
import type { Job, ScheduleEvent } from "./types.ts";

// Sunday, Nov 29 2026 at 7:27 PM.
const now = new Date(2026, 10, 29, 19, 27);

function event(partial: Partial<ScheduleEvent> & Pick<ScheduleEvent, "id" | "kind" | "startsAt" | "endsAt">): ScheduleEvent {
  return {
    title: partial.id,
    location: "",
    assignee: "",
    opportunityId: null,
    jobId: null,
    clientId: null,
    notes: "",
    ...partial,
  };
}

const job = { id: "j1", code: "BJ1", name: "Springman — 8302 Brentwood", deletedAt: null } as Job;

// Week starts on the Sunday that contains `now` and covers seven days.
{
  const start = homeWeekStart(now);
  assert.equal(start.getDay(), 0);
  assert.equal(start.getDate(), 29);
  assert.equal(homeWeekStart(now, 1).getDate(), 6);
  assert.equal(homeWeekStart(new Date(2026, 11, 2), 0).getDate(), 29, "a Wednesday rolls back to Sunday");
}

// Chips land on the right day, carry the job name and tone, and the crew filter narrows them.
{
  const week = buildHomeWeek({
    now,
    jobs: [job],
    events: [
      event({ id: "build", kind: "production", startsAt: "2026-11-30T07:30:00", endsAt: "2026-11-30T16:00:00", jobId: "j1", assignee: "Crew A" }),
      event({ id: "inspect", kind: "inspection", startsAt: "2026-11-30T14:00:00", endsAt: "2026-11-30T15:00:00", title: "City inspection", assignee: "Crew B" }),
      event({ id: "adjuster", kind: "meeting", startsAt: "2026-12-01T10:00:00", endsAt: "2026-12-01T11:00:00", title: "Claim meeting" }),
      event({ id: "late", kind: "production", startsAt: "2026-12-07T07:30:00", endsAt: "2026-12-07T16:00:00" }),
    ],
  });
  assert.equal(week.rangeLabel, "Nov 29 – Dec 5");
  assert.equal(week.navLabel, "This week");
  assert.equal(week.days.length, 7);
  assert.equal(week.days[0].label, "Sun 29");
  assert.equal(week.days[0].today, true);
  assert.equal(week.days[6].label, "Sat 5");
  assert.equal(week.total, 3, "next week's build stays out");

  const monday = week.days[1];
  assert.equal(monday.chips.length, 2);
  assert.deepEqual(
    monday.chips.map((chip) => [chip.time, chip.kind, chip.tone, chip.title, chip.who]),
    [
      ["All day", "Install", "build", "Springman — 8302 Brentwood", "Crew A"],
      ["2:00", "Inspection", "inspect", "City inspection", "Crew B"],
    ],
  );
  assert.equal(monday.chips[0].href, "/jobs?job=j1", "job chips open the job");
  assert.equal(monday.chips[1].href, "/calendar", "loose events open the calendar");
  assert.equal(monday.note, "Month-end close");
  assert.equal(week.days[2].chips[0]?.tone, "meeting");
  assert.deepEqual(week.crews, ["Crew A", "Crew B"]);

  const crewA = buildHomeWeek({ now, jobs: [job], events: [], crew: "Crew A" });
  assert.equal(crewA.total, 0);
  const filtered = buildHomeWeek({
    now,
    jobs: [job],
    crew: "Crew B",
    events: [
      event({ id: "build", kind: "production", startsAt: "2026-11-30T07:30:00", endsAt: "2026-11-30T16:00:00", jobId: "j1", assignee: "Crew A" }),
      event({ id: "inspect", kind: "inspection", startsAt: "2026-11-30T14:00:00", endsAt: "2026-11-30T15:00:00", assignee: "Crew B" }),
    ],
  });
  assert.equal(filtered.total, 1);
  assert.equal(filtered.days[1].chips[0].id, "inspect");
}

// Navigating weeks relabels and shifts the window.
{
  const next = buildHomeWeek({ now, offset: 1, jobs: [], events: [] });
  assert.equal(next.navLabel, "Next week");
  assert.equal(next.rangeLabel, "Dec 6 – 12");
  assert.equal(next.days.some((day) => day.today), false);
  assert.equal(buildHomeWeek({ now, offset: -1, jobs: [], events: [] }).navLabel, "Last week");
  assert.equal(buildHomeWeek({ now, offset: 3, jobs: [], events: [] }).navLabel, "Dec 20 – 26");
}

console.log("home-week tests passed");
