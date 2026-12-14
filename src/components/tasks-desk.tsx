"use client";

import Link from "next/link";
import { useMemo, useState, type FormEvent, type ReactNode } from "react";
import { AlertCircle, ArrowRight, ChevronDown, ChevronRight, MoreHorizontal, Plus } from "lucide-react";
import { toast } from "sonner";
import { CreateTaskDialog } from "@/components/create-task-dialog";
import { ErrorBanner, LoadingScreen } from "@/components/page-chrome";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { askCassio } from "@/lib/assistant/ask";
import { useCrm } from "@/lib/crm-store";
import { initials, localYmd, localYmdPlusDays } from "@/lib/format";
import {
  filterTasks,
  parseQuickTask,
  shortPersonName,
  sortTasks,
  TASK_DUE_BUCKET_LABELS,
  TASK_DUE_BUCKETS,
  taskAssignees,
  taskDueBucket,
  taskDueLabel,
  taskIsOverdue,
  taskNotes,
  taskRelatedHref,
  taskWorkload,
  type TaskDueBucket,
  type TaskFilter,
} from "@/lib/task-desk";
import type { Client, Job, Opportunity, Task } from "@/lib/types";
import { cn } from "@/lib/utils";

type DeskTab = Exclude<TaskFilter, "all">;
type GroupBy = "due" | "assignee" | "job";
type DeskView = "list" | "board";

const TABS: { id: DeskTab; label: string }[] = [
  { id: "mine", label: "Mine" },
  { id: "open", label: "All open" },
  { id: "overdue", label: "Overdue" },
  { id: "done", label: "Done" },
];

const GROUP_LABELS: Record<GroupBy, string> = { due: "Due date", assignee: "Assignee", job: "Job" };
const NO_OWNER = "__none__";
const NO_JOB = "__none__";

const AVATAR_COLORS = ["#2f5d8a", "#6b4f9e", "#2e7d4f", "#a3542b", "#7a2e5c", "#3c6e71", "#8a6d1f"];

function avatarColor(name: string) {
  let hash = 0;
  for (const char of name.toLowerCase()) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return AVATAR_COLORS[hash % AVATAR_COLORS.length];
}

function relatedLabel(task: Task, jobs: Job[], opportunities: Opportunity[], clients: Client[]) {
  if (!task.relatedId) return "";
  if (task.relatedType === "job") {
    const job = jobs.find((item) => item.id === task.relatedId);
    if (!job) return "Job";
    const name = job.name || job.code || "Job";
    return job.street && !name.toLowerCase().includes(job.street.toLowerCase()) ? `${name} · ${job.street}` : name;
  }
  if (task.relatedType === "opportunity") {
    const lead = opportunities.find((item) => item.id === task.relatedId);
    return `${lead?.name || "Lead"} (lead)`;
  }
  if (task.relatedType === "client") {
    return clients.find((item) => item.id === task.relatedId)?.name || "Contact";
  }
  return "";
}

function relatedKey(task: Task) {
  return task.relatedId ? `${task.relatedType}:${task.relatedId}` : NO_JOB;
}

export function TasksDesk() {
  const crm = useCrm();
  const viewerName = crm.effectiveStaff?.name || crm.user.name || "";
  const team = crm.teamMembers.length ? crm.teamMembers : [crm.user.name].filter(Boolean);

  const mineCount = useMemo(() => filterTasks(crm.tasks, "mine", viewerName).length, [crm.tasks, viewerName]);
  const [tabChoice, setTabChoice] = useState<DeskTab | null>(null);
  const tab: DeskTab = tabChoice ?? (mineCount > 0 ? "mine" : "open");
  const [view, setView] = useState<DeskView>("list");
  const [groupBy, setGroupBy] = useState<GroupBy>("due");
  const [people, setPeople] = useState<Set<string>>(new Set());
  const [jobFilter, setJobFilter] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set(["completed-footer"]));
  const [editing, setEditing] = useState<Task | null>(null);
  const [createOpen, setCreateOpen] = useState(false);

  const label = (task: Task) => relatedLabel(task, crm.jobs, crm.opportunities, crm.clients);

  const counts = useMemo(() => {
    const open = crm.tasks.filter((task) => !task.completed);
    return {
      mine: mineCount,
      open: open.length,
      overdue: open.filter(taskIsOverdue).length,
      overdueNoOwner: open.filter((task) => taskIsOverdue(task) && taskAssignees(task).length === 0).length,
      week: open.filter((task) => {
        const bucket = taskDueBucket(task);
        return bucket === "today" || bucket === "week";
      }).length,
      done: crm.tasks.length - open.length,
    };
  }, [crm.tasks, mineCount]);

  const workload = useMemo(() => taskWorkload(crm.tasks), [crm.tasks]);

  const jobOptions = useMemo(() => {
    const seen = new Map<string, string>();
    for (const task of crm.tasks) {
      if (task.completed || !task.relatedId) continue;
      const key = relatedKey(task);
      if (!seen.has(key)) seen.set(key, label(task));
    }
    return [...seen.entries()].sort((left, right) => left[1].localeCompare(right[1]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [crm.tasks, crm.jobs, crm.opportunities, crm.clients]);

  const rows = useMemo(() => {
    const list = filterTasks(crm.tasks, tab, viewerName).filter((task) => {
      if (people.size) {
        const names = taskAssignees(task).map((name) => name.toLowerCase());
        const match = names.length ? names.some((name) => people.has(name)) : people.has(NO_OWNER);
        if (!match) return false;
      }
      if (jobFilter && relatedKey(task) !== jobFilter) return false;
      return true;
    });
    return sortTasks(list);
  }, [crm.tasks, tab, viewerName, people, jobFilter]);

  /** Completed tasks matching the filters, for the folded footer on open tabs. */
  const completedRows = useMemo(() => {
    if (tab === "done") return [];
    return crm.tasks
      .filter((task) => task.completed)
      .filter((task) => !jobFilter || relatedKey(task) === jobFilter)
      .filter((task) => {
        if (!people.size) return tab !== "mine" || taskAssignees(task).some((n) => n.toLowerCase() === viewerName.toLowerCase());
        const names = taskAssignees(task).map((name) => name.toLowerCase());
        return names.length ? names.some((name) => people.has(name)) : people.has(NO_OWNER);
      })
      .sort((left, right) => right.dueAt.localeCompare(left.dueAt));
  }, [crm.tasks, tab, people, jobFilter, viewerName]);

  type Group = { id: string; title: string; tone?: "late"; rows: Task[] };
  const groups = useMemo((): Group[] => {
    const out: Group[] = [];
    if (groupBy === "due") {
      for (const bucket of TASK_DUE_BUCKETS) {
        const list = rows.filter((task) => taskDueBucket(task) === bucket);
        if (list.length) out.push({ id: bucket, title: TASK_DUE_BUCKET_LABELS[bucket], tone: bucket === "overdue" ? "late" : undefined, rows: list });
      }
      return out;
    }
    const map = new Map<string, { title: string; rows: Task[] }>();
    for (const task of rows) {
      const keys =
        groupBy === "assignee"
          ? taskAssignees(task).length
            ? taskAssignees(task)
            : ["No owner"]
          : [task.relatedId ? label(task) : "No job"];
      for (const key of keys) {
        const entry = map.get(key) ?? { title: key, rows: [] };
        entry.rows.push(task);
        map.set(key, entry);
      }
    }
    return [...map.entries()]
      .sort(([left], [right]) => (left.startsWith("No ") ? 1 : right.startsWith("No ") ? -1 : left.localeCompare(right)))
      .map(([id, entry]) => ({ id: `${groupBy}:${id}`, title: entry.title, rows: entry.rows }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, groupBy, crm.jobs, crm.opportunities, crm.clients]);

  if (!crm.hydrated) return <LoadingScreen />;

  const toggleGroup = (id: string) =>
    setCollapsed((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const showFallbackBanner = tab === "open" && tabChoice === null && mineCount === 0 && counts.open > 0;
  const summary = [
    `${counts.open} open across the team`,
    counts.overdue ? `${counts.overdue} overdue` : null,
    `${counts.week} due this week`,
  ]
    .filter(Boolean)
    .join(" · ");

  const rowProps = {
    label,
    onToggle: (task: Task) => void crm.toggleTask(task.id),
    onOpen: (task: Task) => setEditing(task),
    onDelete: (task: Task) =>
      void crm
        .deleteTask(task.id)
        .then(() => toast.success("Task removed."))
        .catch(() => undefined),
  };

  return (
    <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
      <div className="min-w-0 space-y-5">
        {crm.hydrateError ? <ErrorBanner message={crm.hydrateError} onRetry={() => void crm.reload()} /> : null}

        <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">Work</p>
            <h1 className="mt-1 font-heading text-[2.5rem] leading-none font-medium tracking-tight text-foreground">
              Tasks
            </h1>
            <p className="mt-2 text-sm text-muted-foreground">{summary}</p>
          </div>
          <div className="inline-flex shrink-0 self-start rounded-md bg-[#ecebea] p-1 sm:self-auto">
            <ViewButton active={view === "list"} onClick={() => setView("list")}>
              List
            </ViewButton>
            <ViewButton active={view === "board"} onClick={() => setView("board")}>
              Board
            </ViewButton>
            <Link
              href="/calendar"
              className="rounded px-3 py-1 text-sm text-[#3e3e3c] transition-colors hover:text-foreground"
            >
              Calendar
            </Link>
          </div>
        </header>

        <QuickAdd team={team} viewerName={viewerName} />

        <div className="flex flex-col gap-3 border-b border-[#e5e5e5] lg:flex-row lg:items-end lg:justify-between">
          <div role="tablist" aria-label="Which tasks" className="-mb-px flex gap-1 overflow-x-auto">
            {TABS.map((item) => {
              const active = item.id === tab;
              const count = counts[item.id];
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setTabChoice(item.id)}
                  className={cn(
                    "flex shrink-0 items-center gap-2 border-b-2 px-3.5 pt-1 pb-2.5 text-sm transition-colors",
                    active
                      ? "border-primary font-semibold text-foreground"
                      : "border-transparent text-[#5c5c5a] hover:text-foreground",
                  )}
                >
                  {item.label}
                  <span
                    className={cn(
                      "min-w-5 rounded-full px-1.5 py-px text-center text-xs tabular-nums",
                      active
                        ? "bg-[#181818] font-semibold text-white"
                        : item.id === "overdue" && count > 0
                          ? "bg-primary/10 font-medium text-primary"
                          : "bg-[#efefee] text-[#706e6b]",
                    )}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>
          <div className="flex flex-wrap items-center gap-2 pb-2.5">
            <AssigneeFilter team={team} selected={people} onChange={setPeople} />
            <JobFilter options={jobOptions} value={jobFilter} onChange={setJobFilter} />
            <DropdownMenu>
              <DropdownMenuTrigger render={<FilterButton active={groupBy !== "due"} />}>
                Group: {GROUP_LABELS[groupBy]}
                <ChevronDown className="size-3.5 opacity-60" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="min-w-44">
                <DropdownMenuRadioGroup value={groupBy} onValueChange={(value) => setGroupBy(value as GroupBy)}>
                  {(Object.keys(GROUP_LABELS) as GroupBy[]).map((key) => (
                    <DropdownMenuRadioItem key={key} value={key}>
                      {GROUP_LABELS[key]}
                    </DropdownMenuRadioItem>
                  ))}
                </DropdownMenuRadioGroup>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>

        {showFallbackBanner ? (
          <div className="flex flex-col gap-3 rounded-lg border border-[#f3dcb8] bg-[#fdf6ec] px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between">
            <p className="flex items-start gap-3 text-sm text-[#3e3e3c]">
              <AlertCircle className="mt-0.5 size-4 shrink-0 text-[#a3542b]" />
              <span>
                Nothing is assigned to you, so you&apos;re seeing <strong className="font-semibold">all open tasks</strong>.
                {counts.overdue ? (
                  <>
                    {" "}
                    {counts.overdue} {counts.overdue === 1 ? "is" : "are"} overdue
                    {counts.overdueNoOwner ? ` — ${counts.overdueNoOwner} ${counts.overdueNoOwner === 1 ? "has" : "have"} no owner` : ""}.
                  </>
                ) : null}
              </span>
            </p>
            <button
              type="button"
              onClick={() =>
                askCassio(
                  "Triage the open tasks on the Tasks desk. Start with the overdue ones and anything with no owner: suggest who should own each one and a realistic new due date, then ask me before changing anything.",
                )
              }
              className="shrink-0 self-start rounded-md border border-[#e6d5bd] bg-white px-3.5 py-1.5 text-sm font-semibold text-primary shadow-sm hover:bg-[#fffaf3] sm:self-auto"
            >
              Have Cassio triage
            </button>
          </div>
        ) : null}

        {rows.length === 0 ? (
          <div className="rounded-lg border border-dashed border-[#d8d8d6] bg-white px-6 py-10">
            <h3 className="font-heading text-xl font-medium">
              {tab === "done" ? "Nothing finished yet" : tab === "mine" ? "Nothing on your plate" : "No tasks here"}
            </h3>
            <p className="mt-1.5 max-w-md text-sm leading-relaxed text-muted-foreground">
              {people.size || jobFilter
                ? "No tasks match these filters. Clear the assignee or job filter to see more."
                : "Type a task above, @mention who should do it, and give it a day. It shows on Home and emails each person when it is due."}
            </p>
          </div>
        ) : view === "board" ? (
          <TaskBoard rows={rows} {...rowProps} />
        ) : (
          <div className="space-y-5">
            {groups.map((group) => (
              <TaskGroup
                key={group.id}
                title={group.title}
                tone={group.tone}
                count={group.rows.length}
                collapsed={collapsed.has(group.id)}
                onToggleCollapsed={() => toggleGroup(group.id)}
              >
                <TaskTable rows={group.rows} {...rowProps} />
              </TaskGroup>
            ))}
          </div>
        )}

        {view === "list" && tab !== "done" && completedRows.length > 0 ? (
          <div>
            <button
              type="button"
              onClick={() => toggleGroup("completed-footer")}
              className="flex items-center gap-2 px-1 text-sm text-[#3e3e3c] hover:text-foreground"
            >
              {collapsed.has("completed-footer") ? <ChevronRight className="size-4" /> : <ChevronDown className="size-4" />}
              Completed · {completedRows.length}
            </button>
            {!collapsed.has("completed-footer") ? (
              <div className="mt-3">
                <TaskTable rows={completedRows.slice(0, 50)} {...rowProps} />
                {completedRows.length > 50 ? (
                  <button
                    type="button"
                    onClick={() => setTabChoice("done")}
                    className="mt-2 px-1 text-sm font-medium text-primary hover:underline"
                  >
                    See all {completedRows.length} on Done
                  </button>
                ) : null}
              </div>
            ) : null}
          </div>
        ) : null}
      </div>

      <aside className="space-y-4">
        <SideCard title="Team workload">
          {workload.people.length === 0 && workload.unassigned.open === 0 ? (
            <p className="text-sm text-muted-foreground">No open tasks.</p>
          ) : (
            <ul className="space-y-4">
              {workload.people.slice(0, 8).map((person) => {
                const max = Math.max(1, ...workload.people.map((row) => row.open), workload.unassigned.open);
                return (
                  <li key={person.name}>
                    <button
                      type="button"
                      onClick={() => {
                        setPeople(new Set([person.name.toLowerCase()]));
                        setTabChoice("open");
                      }}
                      className="block w-full text-left"
                      title={`Show ${person.name}'s tasks`}
                    >
                      <div className="flex items-baseline justify-between gap-2 text-sm">
                        <span className="truncate text-foreground">{shortPersonName(person.name)}</span>
                        <span className="shrink-0 text-[#5c5c5a]">
                          {person.open} open{person.late ? ` · ${person.late} late` : ""}
                        </span>
                      </div>
                      <WorkloadBar value={person.open / max} tone={person.late ? "late" : "ok"} />
                    </button>
                  </li>
                );
              })}
              {workload.unassigned.open ? (
                <li>
                  <button
                    type="button"
                    onClick={() => {
                      setPeople(new Set([NO_OWNER]));
                      setTabChoice("open");
                    }}
                    className="block w-full text-left"
                  >
                    <div className="flex items-baseline justify-between gap-2 text-sm">
                      <span className="text-[#3e3e3c]">Unassigned</span>
                      <span className={cn("shrink-0", workload.unassigned.late ? "font-semibold text-primary" : "text-[#5c5c5a]")}>
                        {workload.unassigned.late ? `${workload.unassigned.late} late` : `${workload.unassigned.open} open`}
                      </span>
                    </div>
                    <WorkloadBar
                      value={workload.unassigned.open / Math.max(1, ...workload.people.map((row) => row.open), workload.unassigned.open)}
                      tone="muted"
                    />
                  </button>
                </li>
              ) : null}
            </ul>
          )}
        </SideCard>

        <SideCard title="This week">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <p className="text-3xl font-semibold tabular-nums">{counts.week}</p>
              <p className="mt-1 text-sm text-muted-foreground">Due in 7 days</p>
            </div>
            <div>
              <p className={cn("text-3xl font-semibold tabular-nums", counts.overdue && "text-primary")}>{counts.overdue}</p>
              <p className="mt-1 text-sm text-muted-foreground">Overdue</p>
            </div>
          </div>
        </SideCard>

        <SideCard title="Reminders">
          <p className="text-sm leading-relaxed text-[#3e3e3c]">
            Each assignee gets one email when a task is due, and one more if it goes overdue.
          </p>
          <Link
            href="/settings/notifications"
            className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-primary hover:underline"
          >
            Notification settings <ArrowRight className="size-3.5" />
          </Link>
        </SideCard>
      </aside>

      <CreateTaskDialog open={createOpen} onOpenChange={setCreateOpen} />
      <CreateTaskDialog
        open={Boolean(editing)}
        onOpenChange={(open) => {
          if (!open) setEditing(null);
        }}
        task={editing}
      />
    </div>
  );
}

/* ------------------------------------------------------------------ */

function ViewButton({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "rounded px-3 py-1 text-sm transition-colors",
        active ? "bg-white font-semibold text-foreground shadow-sm" : "text-[#3e3e3c] hover:text-foreground",
      )}
    >
      {children}
    </button>
  );
}

function FilterButton({ active, className, ...props }: React.ComponentProps<"button"> & { active?: boolean }) {
  return (
    <button
      type="button"
      {...props}
      className={cn(
        "inline-flex h-8 items-center gap-1.5 rounded-md border bg-white px-3 text-sm shadow-sm transition-colors hover:bg-[#fafaf9]",
        active ? "border-primary/40 text-primary" : "border-[#dddbda] text-[#3e3e3c]",
        className,
      )}
    />
  );
}

function AssigneeFilter({
  team,
  selected,
  onChange,
}: {
  team: string[];
  selected: Set<string>;
  onChange: (next: Set<string>) => void;
}) {
  const toggle = (key: string) => {
    const next = new Set(selected);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    onChange(next);
  };
  const chosen = team.filter((name) => selected.has(name.toLowerCase()));
  const label =
    selected.size === 0
      ? "Assignee"
      : selected.size === 1
        ? selected.has(NO_OWNER)
          ? "No owner"
          : shortPersonName(chosen[0] ?? "")
        : `${selected.size} people`;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<FilterButton active={selected.size > 0} />}>
        {label}
        <ChevronDown className="size-3.5 opacity-60" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="max-h-80 min-w-52">
        <DropdownMenuGroup>
          <DropdownMenuLabel>Assigned to</DropdownMenuLabel>
          <DropdownMenuItem disabled={selected.size === 0} onClick={() => onChange(new Set())}>
            Everyone
          </DropdownMenuItem>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuCheckboxItem checked={selected.has(NO_OWNER)} closeOnClick={false} onCheckedChange={() => toggle(NO_OWNER)}>
          No owner
        </DropdownMenuCheckboxItem>
        {team.map((name) => (
          <DropdownMenuCheckboxItem
            key={name}
            checked={selected.has(name.toLowerCase())}
            closeOnClick={false}
            onCheckedChange={() => toggle(name.toLowerCase())}
          >
            {name}
          </DropdownMenuCheckboxItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function JobFilter({
  options,
  value,
  onChange,
}: {
  options: [string, string][];
  value: string | null;
  onChange: (next: string | null) => void;
}) {
  const current = options.find(([key]) => key === value)?.[1] ?? (value === NO_JOB ? "No job" : null);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<FilterButton active={Boolean(value)} className="max-w-56" />}>
        <span className="truncate">{current ?? "Job"}</span>
        <ChevronDown className="size-3.5 shrink-0 opacity-60" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="max-h-80 min-w-60">
        <DropdownMenuRadioGroup value={value ?? ""} onValueChange={(next) => onChange((next as string) || null)}>
          <DropdownMenuRadioItem value="">Any job</DropdownMenuRadioItem>
          <DropdownMenuRadioItem value={NO_JOB}>No job</DropdownMenuRadioItem>
          {options.length ? <DropdownMenuSeparator /> : null}
          {options.map(([key, text]) => (
            <DropdownMenuRadioItem key={key} value={key}>
              <span className="truncate">{text}</span>
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/* ------------------------------------------------------------------ */

function QuickAdd({ team, viewerName }: { team: string[]; viewerName: string }) {
  const { jobs, addTask } = useCrm();
  const [text, setText] = useState("");
  const [assignees, setAssignees] = useState<string[]>([]);
  const [dueAt, setDueAt] = useState<string | null>(null);
  const [jobId, setJobId] = useState<string | null>(null);
  const [jobQuery, setJobQuery] = useState("");
  const [pending, setPending] = useState(false);

  const parsed = parseQuickTask(text, team);
  const people = assignees.length ? assignees : parsed.assignees;
  const due = dueAt ?? parsed.dueAt;
  const job = jobs.find((item) => item.id === jobId) ?? null;
  const jobMatches = useMemo(() => {
    const needle = jobQuery.trim().toLowerCase();
    return jobs
      .filter((item) =>
        !needle ? true : [item.name, item.code, item.street].some((part) => part?.toLowerCase().includes(needle)),
      )
      .slice(0, 8);
  }, [jobs, jobQuery]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!parsed.title) {
      toast.error("Type what needs doing.");
      return;
    }
    const owners = people.length ? people : [viewerName].filter(Boolean);
    setPending(true);
    try {
      const created = await addTask({
        title: parsed.title,
        dueAt: due ?? localYmd(new Date()),
        assignee: owners[0] ?? "",
        assignees: owners,
        relatedType: job ? "job" : null,
        relatedId: job?.id ?? null,
        notes: "",
      });
      if (!created) return;
      toast.success("Task added.");
      setText("");
      setAssignees([]);
      setDueAt(null);
      setJobId(null);
    } catch {
      // Store already toasted.
    } finally {
      setPending(false);
    }
  }

  const dueText = due ? taskDueLabel({ completed: false, dueAt: due }) : "Due date";
  const assignText = people.length
    ? people.length === 1
      ? shortPersonName(people[0] ?? "")
      : `${shortPersonName(people[0] ?? "")} +${people.length - 1}`
    : "Assign";

  return (
    <form
      onSubmit={submit}
      className="flex flex-col gap-3 rounded-lg border border-[#e5e5e5] bg-white px-4 py-3 shadow-[0_1px_2px_rgba(0,0,0,0.04)] md:flex-row md:items-center"
    >
      <label className="flex min-w-0 flex-1 items-center gap-3">
        <Plus className="size-4 shrink-0 text-primary" />
        <span className="sr-only">New task</span>
        <input
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder="Add a task — e.g. “Order shingles for Hendricks job Fri @Mike”"
          className="min-w-0 flex-1 bg-transparent py-1.5 text-[15px] outline-none placeholder:text-[#8a8886]"
        />
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <DropdownMenu>
          <DropdownMenuTrigger render={<ChipButton active={people.length > 0} />}>{assignText}</DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="max-h-80 min-w-52">
            <DropdownMenuLabel>Assign to</DropdownMenuLabel>
            {team.map((name) => (
              <DropdownMenuCheckboxItem
                key={name}
                checked={people.includes(name)}
                closeOnClick={false}
                onCheckedChange={() =>
                  setAssignees(people.includes(name) ? people.filter((item) => item !== name) : [...people, name])
                }
              >
                {name}
              </DropdownMenuCheckboxItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>

        <Popover>
          <PopoverTrigger render={<ChipButton active={Boolean(due)} />}>{dueText}</PopoverTrigger>
          <PopoverContent align="end" className="w-60">
            <div className="grid grid-cols-2 gap-1.5">
              {[
                ["Today", 0],
                ["Tomorrow", 1],
                ["In 3 days", 3],
                ["Next week", 7],
              ].map(([text, days]) => (
                <button
                  key={text}
                  type="button"
                  onClick={() => setDueAt(localYmdPlusDays(days as number))}
                  className="rounded-md border border-[#e5e5e5] px-2 py-1.5 text-sm hover:bg-muted"
                >
                  {text}
                </button>
              ))}
            </div>
            <Input type="date" value={due ?? ""} onChange={(event) => setDueAt(event.target.value || null)} />
          </PopoverContent>
        </Popover>

        <Popover>
          <PopoverTrigger render={<ChipButton active={Boolean(job)} className="max-w-48" />}>
            <span className="truncate">{job ? job.name || job.code : "Link job"}</span>
          </PopoverTrigger>
          <PopoverContent align="end" className="w-72">
            <Input
              autoFocus
              value={jobQuery}
              onChange={(event) => setJobQuery(event.target.value)}
              placeholder="Search jobs"
            />
            <ul className="max-h-60 overflow-y-auto">
              {job ? (
                <li>
                  <button
                    type="button"
                    onClick={() => setJobId(null)}
                    className="w-full rounded px-2 py-1.5 text-left text-sm text-muted-foreground hover:bg-muted"
                  >
                    Remove link
                  </button>
                </li>
              ) : null}
              {jobMatches.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => setJobId(item.id)}
                    className={cn(
                      "w-full rounded px-2 py-1.5 text-left text-sm hover:bg-muted",
                      item.id === jobId && "bg-muted font-medium",
                    )}
                  >
                    <span className="block truncate">{item.name || item.code}</span>
                    {item.street ? <span className="block truncate text-xs text-muted-foreground">{item.street}</span> : null}
                  </button>
                </li>
              ))}
              {jobMatches.length === 0 ? <li className="px-2 py-1.5 text-sm text-muted-foreground">No jobs match.</li> : null}
            </ul>
          </PopoverContent>
        </Popover>

        <button
          type="submit"
          disabled={pending || !parsed.title}
          className="inline-flex h-9 items-center rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground shadow-sm transition-opacity hover:opacity-90 disabled:opacity-50"
        >
          Add task
        </button>
      </div>
    </form>
  );
}

function ChipButton({ active, className, ...props }: React.ComponentProps<"button"> & { active?: boolean }) {
  return (
    <button
      type="button"
      {...props}
      className={cn(
        "inline-flex h-9 items-center rounded-md border bg-white px-3 text-sm transition-colors hover:bg-[#fafaf9]",
        active ? "border-primary/40 text-primary" : "border-[#dddbda] text-[#3e3e3c]",
        className,
      )}
    />
  );
}

/* ------------------------------------------------------------------ */

function TaskGroup({
  title,
  tone,
  count,
  collapsed,
  onToggleCollapsed,
  children,
}: {
  title: string;
  tone?: "late";
  count: number;
  collapsed: boolean;
  onToggleCollapsed: () => void;
  children: ReactNode;
}) {
  return (
    <section>
      <button
        type="button"
        onClick={onToggleCollapsed}
        aria-expanded={!collapsed}
        className="mb-2.5 flex items-center gap-2 px-0.5 text-[15px]"
      >
        {collapsed ? <ChevronRight className="size-4" /> : <ChevronDown className="size-4" />}
        <span className={cn("font-semibold", tone === "late" ? "text-primary" : "text-foreground")}>{title}</span>
        <span className="text-[#706e6b] tabular-nums">{count}</span>
      </button>
      {collapsed ? null : children}
    </section>
  );
}

type RowHandlers = {
  label: (task: Task) => string;
  onToggle: (task: Task) => void;
  onOpen: (task: Task) => void;
  onDelete: (task: Task) => void;
};

function TaskTable({ rows, ...handlers }: { rows: Task[] } & RowHandlers) {
  return (
    <div className="overflow-x-auto rounded-lg border border-[#e5e5e5] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
      <table className="w-full min-w-[720px] text-sm">
        <thead>
          <tr className="border-b border-[#ececeb] bg-[#fbfbfa] text-left text-[11px] font-semibold tracking-[0.08em] text-[#3e3e3c] uppercase">
            <th className="w-14" aria-label="Done" />
            <th className="px-4 py-2.5 font-semibold">Task</th>
            <th className="w-[26%] px-4 py-2.5 font-semibold">Job</th>
            <th className="w-[15%] px-4 py-2.5 font-semibold">Assigned</th>
            <th className="w-[14%] px-4 py-2.5 font-semibold">Due</th>
            <th className="w-12" aria-label="Actions" />
          </tr>
        </thead>
        <tbody className="divide-y divide-[#ececeb]">
          {rows.map((task) => (
            <TaskTableRow key={task.id} task={task} {...handlers} />
          ))}
        </tbody>
      </table>
    </div>
  );
}

function TaskTableRow({ task, label, onToggle, onOpen, onDelete }: { task: Task } & RowHandlers) {
  const notes = taskNotes(task);
  const href = taskRelatedHref(task);
  const related = label(task);
  const late = taskIsOverdue(task);
  const names = taskAssignees(task);

  return (
    <tr className="group hover:bg-[#fcfcfb]">
      <td className="px-5 py-3.5 align-middle">
        <Checkbox
          checked={task.completed}
          onCheckedChange={() => onToggle(task)}
          className="size-5"
          aria-label={`${task.completed ? "Reopen" : "Complete"} ${task.title}`}
        />
      </td>
      <td className="px-4 py-3 align-middle">
        <button type="button" onClick={() => onOpen(task)} className="block w-full text-left">
          <span
            className={cn(
              "block text-[12.5px] font-semibold tracking-[0.06em] text-foreground uppercase",
              task.completed && "text-muted-foreground line-through",
            )}
          >
            {task.title}
          </span>
          {notes ? (
            <span className="mt-0.5 line-clamp-1 block text-[12.5px] tracking-[0.06em] text-[#5c5c5a] uppercase">
              {notes}
            </span>
          ) : null}
        </button>
      </td>
      <td className="px-4 py-3 align-middle">
        {related ? (
          href ? (
            <Link href={href} className="line-clamp-1 text-primary hover:underline">
              {related}
            </Link>
          ) : (
            <span className="line-clamp-1 text-primary">{related}</span>
          )
        ) : (
          <span className="text-[#a8a6a4]">—</span>
        )}
      </td>
      <td className="px-4 py-3 align-middle">
        {names.length ? <AvatarStack names={names} /> : <NoOwner />}
      </td>
      <td className="px-4 py-3 align-middle">
        <span className={cn("whitespace-nowrap", late ? "font-semibold text-primary" : "text-foreground", task.completed && "text-muted-foreground")}>
          {taskDueLabel(task)}
        </span>
      </td>
      <td className="pr-4 align-middle">
        <RowMenu task={task} onOpen={onOpen} onToggle={onToggle} onDelete={onDelete} />
      </td>
    </tr>
  );
}

function RowMenu({
  task,
  onOpen,
  onToggle,
  onDelete,
}: {
  task: Task;
  onOpen: (task: Task) => void;
  onToggle: (task: Task) => void;
  onDelete: (task: Task) => void;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <button
            type="button"
            aria-label={`More for ${task.title}`}
            className="grid size-8 place-items-center rounded-md text-[#706e6b] hover:bg-muted hover:text-foreground"
          />
        }
      >
        <MoreHorizontal className="size-4" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-40">
        <DropdownMenuItem onClick={() => onOpen(task)}>Edit</DropdownMenuItem>
        <DropdownMenuItem onClick={() => onToggle(task)}>{task.completed ? "Reopen" : "Mark done"}</DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive" onClick={() => onDelete(task)}>
          Delete
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function AvatarStack({ names }: { names: string[] }) {
  const shown = names.slice(0, 3);
  return (
    <div className="flex items-center" title={names.join(", ")}>
      {shown.map((name, index) => (
        <span
          key={name}
          className={cn(
            "grid size-8 place-items-center rounded-full text-[11px] font-semibold text-white ring-2 ring-white",
            index > 0 && "-ml-2",
          )}
          style={{ backgroundColor: avatarColor(name) }}
        >
          {initials(name) || "?"}
        </span>
      ))}
      {names.length > shown.length ? (
        <span className="-ml-2 grid size-8 place-items-center rounded-full bg-[#ecebea] text-[11px] font-semibold text-[#3e3e3c] ring-2 ring-white">
          +{names.length - shown.length}
        </span>
      ) : null}
    </div>
  );
}

function NoOwner() {
  return (
    <span className="inline-flex rounded-full border border-dashed border-[#c9c7c5] px-3 py-1 text-xs text-[#5c5c5a]">
      No owner
    </span>
  );
}

function TaskBoard({ rows, ...handlers }: { rows: Task[] } & RowHandlers) {
  const columns = TASK_DUE_BUCKETS.filter((bucket) => rows.some((task) => taskDueBucket(task) === bucket));
  return (
    <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-4">
      {columns.map((bucket: TaskDueBucket) => {
        const list = rows.filter((task) => taskDueBucket(task) === bucket);
        return (
          <section key={bucket} className="min-w-0 rounded-lg bg-[#f1f0ef] p-3">
            <h3 className={cn("mb-3 flex items-center gap-2 px-1 text-sm font-semibold", bucket === "overdue" && "text-primary")}>
              {TASK_DUE_BUCKET_LABELS[bucket]}
              <span className="font-normal text-[#706e6b]">{list.length}</span>
            </h3>
            <ul className="space-y-2">
              {list.map((task) => {
                const related = handlers.label(task);
                const names = taskAssignees(task);
                return (
                  <li key={task.id} className="rounded-md border border-[#e5e5e5] bg-white p-3 shadow-sm">
                    <div className="flex items-start gap-2.5">
                      <Checkbox
                        checked={task.completed}
                        onCheckedChange={() => handlers.onToggle(task)}
                        className="mt-0.5"
                        aria-label={`${task.completed ? "Reopen" : "Complete"} ${task.title}`}
                      />
                      <button type="button" onClick={() => handlers.onOpen(task)} className="min-w-0 flex-1 text-left">
                        <span className={cn("block text-sm font-medium", task.completed && "text-muted-foreground line-through")}>
                          {task.title}
                        </span>
                        {related ? <span className="mt-0.5 block truncate text-xs text-primary">{related}</span> : null}
                      </button>
                    </div>
                    <div className="mt-3 flex items-center justify-between gap-2">
                      {names.length ? <AvatarStack names={names} /> : <NoOwner />}
                      <span className={cn("text-xs", taskIsOverdue(task) ? "font-semibold text-primary" : "text-[#5c5c5a]")}>
                        {taskDueLabel(task)}
                      </span>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

/* ------------------------------------------------------------------ */

function SideCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="rounded-lg border border-[#e5e5e5] bg-white px-5 py-5 shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
      <h2 className="mb-4 text-[12px] font-semibold tracking-[0.1em] text-[#3e3e3c] uppercase">{title}</h2>
      {children}
    </section>
  );
}

function WorkloadBar({ value, tone }: { value: number; tone: "late" | "ok" | "muted" }) {
  return (
    <div className="mt-2 h-1 overflow-hidden rounded-full bg-[#ecebea]">
      <div
        className={cn("h-full rounded-full", tone === "late" ? "bg-primary" : tone === "ok" ? "bg-[#3e3e3c]" : "bg-[#8a8886]")}
        style={{ width: `${Math.max(4, Math.round(value * 100))}%` }}
      />
    </div>
  );
}
