"use client";

import Link from "next/link";
import dynamic from "next/dynamic";
import { useMemo, useState, type ReactNode } from "react";
import { ChevronDown, ChevronLeft, ChevronRight, Hammer, MessageSquare, Phone, Sparkles } from "lucide-react";
import { BdRoiPanel } from "@/components/bd-roi";
import { HomeActivity } from "@/components/home-activity";
import { PacingChart } from "@/components/home-pacing-chart";
import {
  AttentionTableBody,
  MoneyQueueBody,
  NeedsYouBody,
  PipelineStagesBody,
  TodayBody,
  ghostButton,
  moneyQueueRows,
  solidButton,
  type NeedsYouHandlers,
} from "@/components/home-desk";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { formatCurrency, formatCurrencyFull } from "@/lib/format";
import type { HomeActivityFeed } from "@/lib/home-activity";
import type { HomeDeskModel } from "@/lib/home-desk";
import {
  cassioBrief,
  chaseSummary,
  crewScheduleModel,
  hotSignals,
  inspectionsDue,
  proposalsToChase,
  unscheduledJobs,
  type HomeContact,
} from "@/lib/home-widget-data";
import { HOME_WEEK_TONE_LABELS, buildHomeWeek, type HomeWeekChip, type HomeWeekTone } from "@/lib/home-week";
import {
  HOME_WIDGET_CATEGORY_GLYPH,
  homeWidget,
  type HomeWidgetCategory,
  type HomeWidgetDefinition,
  type HomeWidgetId,
  type HomeWidgetSize,
} from "@/lib/home-widgets";
import { digitsOnly } from "@/lib/phone";
import type {
  CrmState,
  Estimate,
  EstimateLine,
  EstimateSignatureEvent,
  Job,
  Opportunity,
  ScheduleEvent,
  StaffMember,
  Team,
} from "@/lib/types";
import { cn } from "@/lib/utils";

const CreateEventDialog = dynamic(() =>
  import("@/components/create-ops-dialogs").then((mod) => mod.CreateEventDialog),
);

/** Everything a widget might read. Built once on the page and shared. */
export type HomeWidgetData = {
  now: Date;
  desk: HomeDeskModel;
  activity: HomeActivityFeed;
  handlers: NeedsYouHandlers;
  jobs: Job[];
  opportunities: Opportunity[];
  events: ScheduleEvent[];
  teams: Team[];
  staff: StaffMember[];
  estimates: Estimate[];
  lines: EstimateLine[];
  signatureEvents: EstimateSignatureEvent[];
  contacts: HomeContact[];
  customerName: (job: Job) => string;
  /** Only business development seats have the ROI report. */
  bd: { state: CrmState; viewer: StaffMember } | null;
};

export const CATEGORY_GLYPH_CLASS: Record<HomeWidgetCategory, string> = {
  schedule: "bg-[#eceefc] text-[#4f58c9]",
  sales: "bg-[#fde8e6] text-[#c43832]",
  production: "bg-[#f4ecdf] text-[#8a5a24]",
  money: "bg-[#e4f3e8] text-[#1c6b3c]",
  team: "bg-[#f3e6f6] text-[#6d3486]",
};

export function CategoryGlyph({ category, className }: { category: HomeWidgetCategory; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "grid size-7 shrink-0 place-items-center rounded-lg text-[12px] font-bold",
        CATEGORY_GLYPH_CLASS[category],
        className,
      )}
    >
      {HOME_WIDGET_CATEGORY_GLYPH[category]}
    </span>
  );
}

/** The white card every widget sits in: title, a muted count, optional controls, the ⋮ menu. */
export function WidgetFrame({
  title,
  meta,
  controls,
  menu,
  children,
  className,
}: {
  title: string;
  meta?: ReactNode;
  controls?: ReactNode;
  menu?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("flex h-full min-w-0 flex-col rounded-2xl bg-white shadow-[0_0_0_1px_rgba(0,0,0,0.08)]", className)}>
      <header className="flex min-h-[3.25rem] items-center gap-2 px-5 pt-4 pb-3">
        <h2 className="flex min-w-0 flex-wrap items-baseline gap-x-2 text-[15px] font-semibold tracking-tight text-foreground">
          <span className="truncate">{title}</span>
          {meta ? <span className="text-[12.5px] font-normal text-muted-foreground">{meta}</span> : null}
        </h2>
        <div className="ml-auto flex shrink-0 items-center gap-1.5">
          {controls}
          {menu}
        </div>
      </header>
      <div className="min-w-0 flex-1">{children}</div>
    </section>
  );
}

/** Small round outline button used for ‹ › and dropdown triggers inside a widget header. */
export const chipButton =
  "inline-flex h-7 items-center gap-1 rounded-lg border border-black/10 bg-white px-2 text-[12px] font-medium text-foreground hover:bg-muted disabled:opacity-40";

export const iconChipButton =
  "inline-flex size-7 items-center justify-center rounded-lg border border-black/10 bg-white text-foreground hover:bg-muted disabled:opacity-40";

/** Where the ⋮ "Open" item goes for each widget. */
export const WIDGET_HREF: Partial<Record<HomeWidgetId, { label: string; href: string }>> = {
  thisWeek: { label: "Open calendar", href: "/calendar" },
  todayAgenda: { label: "Open calendar", href: "/calendar" },
  unscheduled: { label: "Open jobs", href: "/jobs" },
  crewSchedule: { label: "Open schedule", href: "/schedule" },
  inspectionsDue: { label: "Open schedule", href: "/schedule" },
  needsYou: { label: "All tasks", href: "/tasks" },
  monthPacing: { label: "Open reports", href: "/reports" },
  proposalsToChase: { label: "Open proposals", href: "/estimates" },
  hotSignals: { label: "Open proposals", href: "/estimates" },
  pipelineFlow: { label: "Open board", href: "/jobs" },
  openLeads: { label: "Open leads", href: "/opportunities" },
  leadSources: { label: "Open reports", href: "/reports" },
  agentRoi: { label: "Open partners", href: "/marketing/partners" },
  jobsByStage: { label: "Open jobs", href: "/jobs" },
  dataCleanup: { label: "All jobs", href: "/jobs" },
  materialOrders: { label: "Open material orders", href: "/material-orders" },
  hailMap: { label: "Open storm map", href: "/storm" },
  supplements: { label: "Open insurance", href: "/insurance" },
  punchList: { label: "Open jobs", href: "/jobs" },
  moneyQueue: { label: "Open accounting", href: "/accounting?tab=review" },
  payments: { label: "Open accounting", href: "/accounting" },
  invoicesOut: { label: "Open invoices", href: "/invoices" },
  commissions: { label: "Open commissions", href: "/commissions" },
  activity: { label: "Open inbox", href: "/messages" },
  cassioBrief: { label: "Open chat", href: "/chat" },
  teamLeaderboard: { label: "Open reports", href: "/reports" },
};

export function HomeWidget({
  id,
  size,
  data,
  menu,
}: {
  id: HomeWidgetId;
  size: HomeWidgetSize;
  data: HomeWidgetData;
  menu?: ReactNode;
}) {
  const definition = homeWidget(id);
  switch (id) {
    case "thisWeek":
      return <ThisWeekWidget data={data} size={size} menu={menu} />;
    case "todayAgenda":
      return (
        <WidgetFrame
          title="Today"
          meta={data.desk.upcoming.length ? `${data.desk.upcoming.length} left` : undefined}
          controls={<HeaderLink href="/calendar">Calendar</HeaderLink>}
          menu={menu}
        >
          <TodayBody desk={data.desk} />
        </WidgetFrame>
      );
    case "unscheduled":
      return <UnscheduledWidget data={data} size={size} menu={menu} />;
    case "crewSchedule":
      return <CrewScheduleWidget data={data} size={size} menu={menu} />;
    case "inspectionsDue":
      return <InspectionsDueWidget data={data} size={size} menu={menu} />;
    case "needsYou":
      return (
        <WidgetFrame title="Needs you today" meta={`${data.desk.counts.all} item${data.desk.counts.all === 1 ? "" : "s"}`} menu={menu}>
          <NeedsYouBody desk={data.desk} {...data.handlers} />
        </WidgetFrame>
      );
    case "monthPacing":
      return <MonthPacingWidget desk={data.desk} size={size} menu={menu} />;
    case "proposalsToChase":
      return <ProposalsToChaseWidget data={data} size={size} menu={menu} />;
    case "hotSignals":
      return <HotSignalsWidget data={data} size={size} menu={menu} />;
    case "pipelineFlow":
      return (
        <WidgetFrame title="Pipeline value" meta="unweighted" controls={<HeaderLink href="/jobs">Open board</HeaderLink>} menu={menu}>
          <PipelineStagesBody desk={data.desk} compact={size === "S"} />
        </WidgetFrame>
      );
    case "openLeads":
      return <OpenLeadsWidget desk={data.desk} menu={menu} />;
    case "agentRoi":
      return data.bd ? (
        <BdRoiPanel state={data.bd.state} viewer={data.bd.viewer} />
      ) : (
        <ComingSoonWidget definition={definition} menu={menu} note="Only business development seats have this report." />
      );
    case "jobsByStage":
      return <JobsByStageWidget desk={data.desk} size={size} menu={menu} />;
    case "dataCleanup":
      return (
        <WidgetFrame
          title="Data cleanup"
          meta={data.desk.attention.length ? `${data.desk.attention.length} flagged record${data.desk.attention.length === 1 ? "" : "s"}` : "clean"}
          controls={<HeaderLink href="/jobs">All jobs</HeaderLink>}
          menu={menu}
        >
          <AttentionTableBody desk={data.desk} limit={size === "M" ? 3 : 4} />
        </WidgetFrame>
      );
    case "moneyQueue": {
      const rows = moneyQueueRows(data.desk);
      return (
        <WidgetFrame title="Money queue" meta={`${rows.length} item${rows.length === 1 ? "" : "s"}`} menu={menu}>
          <MoneyQueueBody desk={data.desk} {...data.handlers} />
        </WidgetFrame>
      );
    }
    case "activity":
      return (
        <WidgetFrame
          title="Activity"
          meta={
            <span className="inline-flex items-center gap-1.5">
              {data.activity.counts.all}
              <span className="inline-flex items-center gap-1 rounded-full bg-[#f2fcf4] px-1.5 py-px text-[11px] font-medium text-[#3f613a]">
                <span className="size-1.5 rounded-full bg-[#649d56]" />
                live
              </span>
            </span>
          }
          menu={menu}
        >
          <div className="max-h-[34rem] overflow-y-auto overscroll-contain">
            <HomeActivity feed={data.activity} embedded />
          </div>
        </WidgetFrame>
      );
    case "cassioBrief":
      return <CassioBriefWidget desk={data.desk} menu={menu} />;
    default:
      return <ComingSoonWidget definition={definition} menu={menu} />;
  }
}

function HeaderLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className="text-[12.5px] font-medium text-primary hover:underline">
      {children}
    </Link>
  );
}

/* ---------- This week ---------- */

const TONE_CHIP: Record<HomeWeekTone, string> = {
  build: "bg-[#f1ead9] text-[#3f3426]",
  inspect: "bg-[#f1f1ef] text-[#3b3b3b]",
  meeting: "bg-[#eceefc] text-[#2f3680]",
};

const TONE_DOT: Record<HomeWeekTone, string> = {
  build: "bg-[#c9a961]",
  inspect: "bg-[#a3a3a3]",
  meeting: "bg-[#4f58c9]",
};

function ThisWeekWidget({ data, size, menu }: { data: HomeWidgetData; size: HomeWidgetSize; menu?: ReactNode }) {
  const [offset, setOffset] = useState(0);
  const [crew, setCrew] = useState("");
  const week = useMemo(
    () => buildHomeWeek({ now: data.now, offset, crew, events: data.events, jobs: data.jobs }),
    [crew, data.events, data.jobs, data.now, offset],
  );
  const stacked = size === "S";

  return (
    <WidgetFrame
      title="This week"
      meta={week.rangeLabel}
      controls={
        <>
          <button type="button" className={iconChipButton} aria-label="Previous week" onClick={() => setOffset((value) => value - 1)}>
            <ChevronLeft className="size-3.5" />
          </button>
          <button type="button" className={chipButton} onClick={() => setOffset(0)} disabled={offset === 0}>
            {week.navLabel}
          </button>
          <button type="button" className={iconChipButton} aria-label="Next week" onClick={() => setOffset((value) => value + 1)}>
            <ChevronRight className="size-3.5" />
          </button>
          {week.crews.length > 0 ? (
            <DropdownMenu>
              <DropdownMenuTrigger className={cn(chipButton, "hidden sm:inline-flex")}>
                {crew || "All crews"}
                <ChevronDown className="size-3" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="min-w-44">
                <DropdownMenuItem onClick={() => setCrew("")}>All crews</DropdownMenuItem>
                {week.crews.map((name) => (
                  <DropdownMenuItem key={name} onClick={() => setCrew(name)}>
                    {name}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}
          <HeaderLink href="/calendar">Calendar</HeaderLink>
        </>
      }
      menu={menu}
    >
      <div
        className={cn(
          "border-t border-black/5",
          stacked ? "divide-y divide-black/5" : "grid grid-cols-7 divide-x divide-black/5",
        )}
      >
        {week.days.map((day) => (
          <div
            key={day.key}
            className={cn(
              stacked ? "flex gap-3 px-4 py-2.5" : "flex min-h-[11rem] flex-col px-2.5 py-3",
              day.today && "bg-[#fbf1f1]",
            )}
          >
            <p
              className={cn(
                "flex items-baseline gap-1.5 text-[13px] font-semibold",
                stacked && "w-16 shrink-0 flex-col items-start gap-0",
                day.today ? "text-primary" : day.past ? "text-muted-foreground" : "text-foreground",
              )}
            >
              {day.label}
              {day.today ? <span className="text-[9px] font-bold tracking-[0.12em] text-primary/80">TODAY</span> : null}
            </p>
            <div className={cn("flex min-w-0 flex-1 flex-col gap-1.5", stacked ? "" : "mt-2")}>
              {day.chips.length === 0 ? (
                <p className="text-[12px] text-muted-foreground">{day.today ? "Nothing scheduled" : day.past ? "" : "Open"}</p>
              ) : (
                day.chips.map((chip) => <WeekChip key={chip.id} chip={chip} />)
              )}
              {day.note ? <p className="mt-auto pt-2 text-[12px] font-medium text-primary">{day.note}</p> : null}
            </div>
          </div>
        ))}
      </div>
      <footer className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-black/5 px-5 py-2.5 text-[11.5px] text-muted-foreground">
        {(Object.keys(HOME_WEEK_TONE_LABELS) as HomeWeekTone[]).map((tone) => (
          <span key={tone} className="inline-flex items-center gap-1.5">
            <span className={cn("size-2 rounded-[3px]", TONE_DOT[tone])} />
            {HOME_WEEK_TONE_LABELS[tone]}
          </span>
        ))}
        <span className="ml-auto">
          {week.total} event{week.total === 1 ? "" : "s"}
          {crew ? ` for ${crew}` : ""}
        </span>
      </footer>
    </WidgetFrame>
  );
}

function WeekChip({ chip }: { chip: HomeWeekChip }) {
  return (
    <Link href={chip.href} className={cn("block rounded-lg px-2 py-1.5 no-underline hover:brightness-95", TONE_CHIP[chip.tone])}>
      <span className="block truncate text-[12px] font-semibold">
        {chip.time} · {chip.kind}
      </span>
      <span className="block truncate text-[11.5px] opacity-75">
        {[chip.title, chip.who].filter(Boolean).join(" · ")}
      </span>
    </Link>
  );
}

/* ---------- Crew schedule ---------- */

function CrewScheduleWidget({ data, size, menu }: { data: HomeWidgetData; size: HomeWidgetSize; menu?: ReactNode }) {
  const model = useMemo(
    () =>
      crewScheduleModel({
        teams: data.teams,
        staff: data.staff,
        events: data.events,
        now: data.now,
      }),
    [data.events, data.now, data.staff, data.teams],
  );
  const listed = size === "S" ? model.rows.slice(0, 3) : model.rows.slice(0, 8);
  return (
    <WidgetFrame
      title="Crew schedule"
      meta={model.rows.length ? `${model.rows.length} crew${model.rows.length === 1 ? "" : "s"}` : undefined}
      controls={<HeaderLink href="/schedule">Schedule</HeaderLink>}
      menu={menu}
    >
      <div className="px-5 pb-4">
        <p className="text-[13px] leading-relaxed text-muted-foreground">{model.summary}</p>
      </div>
      {listed.length > 0 ? (
        <ul className="border-t border-black/5">
          {listed.map((row) => (
            <li key={row.key} className="flex items-center gap-3 border-t border-black/5 px-5 py-2.5 first:border-t-0">
              <div className="min-w-0 flex-1">
                <Link href={row.href} className="block truncate text-[13.5px] font-semibold text-foreground hover:underline">
                  {row.label}
                </Link>
                <p className="truncate text-[12px] text-muted-foreground">
                  {row.scheduledHours}h / {row.capacityHours}h
                  {row.overloadedDays
                    ? ` · ${row.overloadedDays} overloaded day${row.overloadedDays === 1 ? "" : "s"}`
                    : ` · ${row.openSlots} open`}
                </p>
              </div>
            </li>
          ))}
        </ul>
      ) : null}
    </WidgetFrame>
  );
}

/* ---------- Inspections due ---------- */

function InspectionsDueWidget({ data, size, menu }: { data: HomeWidgetData; size: HomeWidgetSize; menu?: ReactNode }) {
  const model = useMemo(
    () =>
      inspectionsDue({
        now: data.now,
        jobs: data.jobs,
        events: data.events,
        customerName: data.customerName,
      }),
    [data.customerName, data.events, data.jobs, data.now],
  );
  const listed = size === "S" ? model.jobs.slice(0, 4) : model.jobs.slice(0, 8);
  return (
    <WidgetFrame
      title="Inspections due"
      meta={model.jobs.length ? `${model.jobs.length}` : undefined}
      controls={<HeaderLink href="/schedule">Schedule</HeaderLink>}
      menu={menu}
    >
      <div className="px-5 pb-4">
        <p className="text-[13px] leading-relaxed text-muted-foreground">{model.summary}</p>
      </div>
      {listed.length > 0 ? (
        <ul className="border-t border-black/5">
          {listed.map((job) => (
            <li key={job.id} className="flex items-center gap-3 border-t border-black/5 px-5 py-2.5 first:border-t-0">
              <div className="min-w-0 flex-1">
                <Link href={job.href} className="block truncate text-[13.5px] font-semibold text-foreground hover:underline">
                  {job.title}
                </Link>
                <p className="truncate text-[12px] text-muted-foreground">
                  {[job.code, job.place].filter(Boolean).join(" · ")}
                </p>
              </div>
              <Link href="/schedule" className={ghostButton}>
                Book
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
    </WidgetFrame>
  );
}

/* ---------- Unscheduled ---------- */

function UnscheduledWidget({ data, size, menu }: { data: HomeWidgetData; size: HomeWidgetSize; menu?: ReactNode }) {
  const [draft, setDraft] = useState<{ title: string } | null>(null);
  const model = useMemo(
    () => unscheduledJobs({ now: data.now, jobs: data.jobs, events: data.events, customerName: data.customerName }),
    [data.customerName, data.events, data.jobs, data.now],
  );
  const listed = size === "M" ? model.jobs.slice(0, 5) : [];
  const total = model.jobs.length;

  return (
    <WidgetFrame title="Unscheduled" meta={total ? "ready for a date" : undefined} menu={menu}>
      <div className="px-5 pb-5">
        <p className="text-[13px] leading-relaxed text-muted-foreground">{model.summary}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" className={solidButton} onClick={() => setDraft({ title: "Build" })}>
            Schedule a build
          </button>
          <button type="button" className={ghostButton} onClick={() => setDraft({ title: "Inspection" })}>
            Book inspection
          </button>
        </div>
      </div>
      {listed.length > 0 ? (
        <ul className="border-t border-black/5">
          {listed.map((job) => (
            <li key={job.id} className="flex items-center gap-3 border-t border-black/5 px-5 py-2.5 first:border-t-0">
              <Hammer className="size-3.5 shrink-0 text-muted-foreground" />
              <div className="min-w-0 flex-1">
                <Link href={job.href} className="block truncate text-[13.5px] font-semibold text-foreground hover:underline">
                  {job.title}
                </Link>
                <p className="truncate text-[12px] text-muted-foreground">
                  {[job.code, job.stage === "in_progress" ? "In progress" : "Precon", job.place].filter(Boolean).join(" · ")}
                </p>
              </div>
              <button type="button" className={ghostButton} onClick={() => setDraft({ title: `${job.title} — build` })}>
                Schedule
              </button>
            </li>
          ))}
          {total > listed.length ? (
            <li className="px-5 py-2.5 text-[12.5px] text-muted-foreground">
              +{total - listed.length} more ·{" "}
              <Link href="/jobs" className="font-medium text-primary hover:underline">
                All jobs
              </Link>
            </li>
          ) : null}
        </ul>
      ) : null}
      {draft ? (
        <CreateEventDialog
          open
          onOpenChange={(open) => {
            if (!open) setDraft(null);
          }}
          defaultTitle={draft.title}
        />
      ) : null}
    </WidgetFrame>
  );
}

/* ---------- Month pacing ---------- */

function MonthPacingWidget({ desk, size, menu }: { desk: HomeDeskModel; size: HomeWidgetSize; menu?: ReactNode }) {
  const { signed, proposals } = desk;
  const goal = signed.quota;
  const unsignedPercent = goal > 0 ? Math.min(100 - signed.percent, Math.round((proposals.amount / goal) * 100)) : 0;
  return (
    <WidgetFrame title="Month pacing" meta={desk.monthLabel} controls={<HeaderLink href="/reports">Reports</HeaderLink>} menu={menu}>
      <div className="px-5 pb-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-[2rem] leading-none font-semibold tracking-tight text-foreground tabular-nums">{formatCurrency(signed.amount)}</p>
            <p className="mt-1 text-[12.5px] text-muted-foreground">
              {signed.count} contract{signed.count === 1 ? "" : "s"} signed
              {signed.count ? ` · avg ${formatCurrency(signed.avg)}` : ""}
            </p>
          </div>
          {size !== "S" ? (
            <div className="text-right">
              <p className="text-[1.35rem] leading-none font-semibold tracking-tight text-foreground tabular-nums">{formatCurrency(proposals.amount)}</p>
              <p className="mt-1 text-[12.5px] text-muted-foreground">
                unsigned in {proposals.count} proposal{proposals.count === 1 ? "" : "s"}
              </p>
            </div>
          ) : null}
        </div>
        <PacingChart
          className={cn("mt-4", size === "S" ? "h-28" : "h-36")}
          byDay={signed.byDay}
          daysInMonth={signed.daysInMonth}
          goal={goal}
          monthIndex={new Date().getMonth()}
        />
        <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px] text-muted-foreground">
          {goal > 0 ? (
            <>
              <PaceBadge amount={signed.amount} goal={goal} pacePercent={signed.pacePercent} />
              <span>
                {signed.percent}% of {formatCurrency(goal)} · {signed.daysLeft} day{signed.daysLeft === 1 ? "" : "s"} left
                {size !== "S" && proposals.amount > 0 ? <> · signing everything out gets you to {Math.min(100, signed.percent + unsignedPercent)}%</> : null}
              </span>
            </>
          ) : (
            <Link href="/settings" className="font-medium text-primary hover:underline">
              Set a monthly goal
            </Link>
          )}
        </p>
        {size === "S" && proposals.count > 0 ? (
          <p className="mt-3 text-[12.5px] text-muted-foreground">
            {formatCurrencyFull(proposals.amount)} unsigned ·{" "}
            <Link href="/estimates" className="font-medium text-primary hover:underline">
              Nudge {proposals.count} →
            </Link>
          </p>
        ) : null}
      </div>
    </WidgetFrame>
  );
}

/** Ahead of or behind a straight-line path to the monthly goal. */
export function PaceBadge({ amount, goal, pacePercent }: { amount: number; goal: number; pacePercent: number }) {
  const expected = (goal * pacePercent) / 100;
  const gap = amount - expected;
  const ahead = gap >= 0;
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2 py-0.5 text-[11.5px] font-medium tabular-nums",
        ahead ? "bg-[#e4f3e8] text-[#1c6b3c]" : "bg-[#fde8e6] text-[#b3261e]",
      )}
    >
      {ahead ? (gap < 1 ? "On pace" : `${formatCurrency(gap)} ahead of pace`) : `${formatCurrency(-gap)} behind pace`}
    </span>
  );
}

/* ---------- Proposals to chase ---------- */

function ProposalsToChaseWidget({ data, size, menu }: { data: HomeWidgetData; size: HomeWidgetSize; menu?: ReactNode }) {
  const rows = useMemo(
    () =>
      proposalsToChase({
        now: data.now,
        estimates: data.estimates,
        lines: data.lines,
        signatureEvents: data.signatureEvents,
        jobs: data.jobs,
        opportunities: data.opportunities,
        contacts: data.contacts,
        customerName: data.customerName,
      }),
    [data],
  );
  const limit = size === "S" ? 3 : size === "M" ? 5 : 8;
  const visible = rows.slice(0, limit);
  return (
    <WidgetFrame title="Proposals to chase" meta={chaseSummary(rows)} controls={<HeaderLink href="/estimates">All proposals</HeaderLink>} menu={menu}>
      {visible.length === 0 ? (
        <p className="px-5 py-8 text-sm text-muted-foreground">Nothing is waiting on a signature.</p>
      ) : (
        <ul>
          {visible.map((row) => (
            <li key={row.id} className="flex items-center gap-3 border-t border-black/5 px-5 py-3">
              <div className="min-w-0 flex-1">
                <Link href={row.href} className="flex items-center gap-2 text-[14px] font-semibold text-foreground hover:underline">
                  <span className="truncate">{row.title}</span>
                  {row.hot ? (
                    <span className="shrink-0 rounded bg-[#fde8e6] px-1.5 py-0.5 text-[10px] font-semibold tracking-[0.08em] text-[#c43832]">HOT</span>
                  ) : null}
                </Link>
                <p className="truncate text-[12.5px] text-muted-foreground">
                  {[row.number, formatCurrencyFull(row.amount), row.detail].filter(Boolean).join(" · ")}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                {size !== "S" && row.textHref ? (
                  <Link href={row.textHref} className={ghostButton}>
                    Text
                  </Link>
                ) : null}
                <Link href={row.href} className={solidButton}>
                  Nudge
                </Link>
              </div>
            </li>
          ))}
          {rows.length > visible.length ? (
            <li className="border-t border-black/5 px-5 py-2.5 text-[12.5px] text-muted-foreground">
              +{rows.length - visible.length} more ·{" "}
              <Link href="/estimates" className="font-medium text-primary hover:underline">
                All proposals
              </Link>
            </li>
          ) : null}
        </ul>
      )}
    </WidgetFrame>
  );
}

/* ---------- Hot signals ---------- */

function HotSignalsWidget({ data, size, menu }: { data: HomeWidgetData; size: HomeWidgetSize; menu?: ReactNode }) {
  const rows = useMemo(
    () =>
      hotSignals({
        now: data.now,
        estimates: data.estimates,
        signatureEvents: data.signatureEvents,
        jobs: data.jobs,
        contacts: data.contacts,
      }),
    [data],
  );
  const visible = rows.slice(0, size === "S" ? 4 : 8);
  return (
    <WidgetFrame title="Hot signals" meta={rows.length ? `${rows.length} reading now` : "last 48 hours"} menu={menu}>
      {visible.length === 0 ? (
        <p className="px-5 py-8 text-sm text-muted-foreground">No one has opened a proposal in the last two days.</p>
      ) : (
        <ul>
          {visible.map((row) => (
            <li key={row.id} className="flex items-center gap-3 border-t border-black/5 px-5 py-3">
              <span className="relative flex size-2 shrink-0">
                <span className="absolute inline-flex size-full animate-ping rounded-full bg-[#c43832]/50" />
                <span className="relative inline-flex size-2 rounded-full bg-[#c43832]" />
              </span>
              <div className="min-w-0 flex-1">
                <Link href={row.href} className="block truncate text-[14px] font-semibold text-foreground hover:underline">
                  {row.who} opened {row.number || "a proposal"}
                </Link>
                <p className="truncate text-[12.5px] text-muted-foreground">
                  {row.when}
                  {row.views > 1 ? ` · ${row.views} views` : ""}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                {row.phone ? (
                  <a href={`tel:${digitsOnly(row.phone)}`} className={cn(solidButton, "gap-1")}>
                    <Phone className="size-3.5" />
                    Call
                  </a>
                ) : null}
                {row.textHref ? (
                  <Link href={row.textHref} className={cn(ghostButton, "gap-1")}>
                    <MessageSquare className="size-3.5" />
                    Text
                  </Link>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}
    </WidgetFrame>
  );
}

/* ---------- Open leads ---------- */

function OpenLeadsWidget({ desk, menu }: { desk: HomeDeskModel; menu?: ReactNode }) {
  return (
    <WidgetFrame title="Open leads" controls={<HeaderLink href="/opportunities">Open leads</HeaderLink>} menu={menu}>
      <div className="px-5 pb-5">
        <p className="text-[2rem] leading-none font-semibold tracking-tight text-foreground tabular-nums">{desk.leads.count}</p>
        <p className="mt-1 text-[12.5px] text-muted-foreground">
          {desk.leads.value > 0 ? `${formatCurrencyFull(desk.leads.value)} estimated` : "No estimated value yet"}
        </p>
        {desk.leads.sources ? <p className="mt-3 text-[12.5px] text-muted-foreground">{desk.leads.sources}</p> : null}
      </div>
    </WidgetFrame>
  );
}

/* ---------- Jobs by stage ---------- */

function JobsByStageWidget({ desk, size, menu }: { desk: HomeDeskModel; size: HomeWidgetSize; menu?: ReactNode }) {
  const tiles = [
    { label: "Precon", value: desk.jobs.precon, tone: "" },
    { label: "In progress", value: desk.jobs.inProgress, tone: "bg-[#f4ecdf]" },
    { label: "Punch list", value: desk.jobs.punch, tone: "" },
  ];
  return (
    <WidgetFrame title="Jobs by stage" meta={`${desk.jobs.count} active`} controls={<HeaderLink href="/jobs">Open board</HeaderLink>} menu={menu}>
      <div className="px-5 pb-5">
        <div className={cn("grid gap-2 grid-cols-3", size === "M" && "sm:gap-3")}>
          {tiles.map((tile) => (
            <Link
              key={tile.label}
              href="/jobs"
              className={cn(
                "flex min-h-[4.5rem] flex-col justify-between rounded-xl px-3 py-2.5 no-underline shadow-[0_0_0_1px_rgba(0,0,0,0.06)] hover:brightness-95",
                tile.tone || "bg-[#fafaf9]",
              )}
            >
              <span className="text-[1.6rem] leading-none font-semibold tracking-tight text-foreground tabular-nums">{tile.value}</span>
              <span className="mt-2 text-[12px] text-muted-foreground">{tile.label}</span>
            </Link>
          ))}
        </div>
        <p className="mt-3 flex items-center gap-2 text-[12.5px]">
          {desk.jobs.missingContract > 0 ? (
            <>
              <span className="size-1.5 shrink-0 rounded-full bg-primary" />
              <span className="min-w-0 flex-1 truncate text-foreground/80">
                {desk.jobs.missingContract} job{desk.jobs.missingContract === 1 ? "" : "s"} missing a contract value
              </span>
              <Link href="/jobs" className="shrink-0 font-medium text-primary hover:underline">
                Fill in →
              </Link>
            </>
          ) : (
            <span className="text-muted-foreground">Contract values are linked</span>
          )}
        </p>
      </div>
    </WidgetFrame>
  );
}

/* ---------- Cassio brief ---------- */

function CassioBriefWidget({ desk, menu }: { desk: HomeDeskModel; menu?: ReactNode }) {
  const brief = cassioBrief(desk);
  return (
    <WidgetFrame
      title="Cassio brief"
      meta={
        <span className="inline-flex items-center gap-1">
          <Sparkles className="size-3 text-primary" />
          updated just now
        </span>
      }
      menu={menu}
    >
      <div className="px-5 pb-5">
        <p className="font-heading text-[1.25rem] leading-snug text-foreground">{brief.status}</p>
        <p className="mt-2 text-[13.5px] leading-relaxed text-muted-foreground">{brief.next}</p>
      </div>
    </WidgetFrame>
  );
}

/* ---------- Not built yet ---------- */

export function ComingSoonWidget({
  definition,
  menu,
  note,
}: {
  definition: HomeWidgetDefinition;
  menu?: ReactNode;
  note?: string;
}) {
  const link = WIDGET_HREF[definition.id];
  return (
    <WidgetFrame title={definition.label} meta="coming soon" menu={menu}>
      <div className="px-5 pb-5">
        <div className="flex gap-3 rounded-xl border border-dashed border-black/15 px-4 py-4">
          <CategoryGlyph category={definition.category} />
          <div className="min-w-0">
            <p className="text-[13.5px] text-foreground">{definition.description}.</p>
            <p className="mt-1 text-[12.5px] text-muted-foreground">
              {note ?? "This widget is not wired up yet. It keeps its spot on your layout."}
              {link ? (
                <>
                  {" "}
                  <Link href={link.href} className="font-medium text-primary hover:underline">
                    {link.label} →
                  </Link>
                </>
              ) : null}
            </p>
          </div>
        </div>
      </div>
    </WidgetFrame>
  );
}
