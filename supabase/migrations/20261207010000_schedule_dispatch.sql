-- Crew dispatch board, repair appointment type, customer reminders, timesheets,
-- and stronger Google Calendar sync fields on schedule events.

do $$ begin
  alter type public.event_kind add value if not exists 'repair';
exception
  when duplicate_object then null;
end $$;

alter table public.schedule_events
  add column if not exists team_id uuid references public.teams (id) on delete set null,
  add column if not exists assignee_staff_id uuid references public.team_members (id) on delete set null,
  add column if not exists reminder_hours_before integer not null default 24,
  add column if not exists customer_reminded_at timestamptz,
  add column if not exists sync_to_google boolean not null default false;

comment on column public.schedule_events.team_id is
  'Crew lane for the dispatch board.';
comment on column public.schedule_events.assignee_staff_id is
  'Seat assigned to the visit when known.';
comment on column public.schedule_events.reminder_hours_before is
  'Hours before starts_at to remind the customer. 0 disables.';
comment on column public.schedule_events.customer_reminded_at is
  'When the customer reminder was sent.';
comment on column public.schedule_events.sync_to_google is
  'Push this Truss event onto the organizer Google Calendar.';

create index if not exists schedule_events_company_team_starts_idx
  on public.schedule_events (company_id, team_id, starts_at);

create index if not exists schedule_events_company_assignee_staff_idx
  on public.schedule_events (company_id, assignee_staff_id, starts_at);

create index if not exists schedule_events_reminder_due_idx
  on public.schedule_events (company_id, customer_reminded_at, starts_at)
  where customer_reminded_at is null;

create table if not exists public.timesheet_entries (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  staff_id uuid not null references public.team_members (id) on delete cascade,
  job_id uuid references public.jobs (id) on delete set null,
  schedule_event_id uuid references public.schedule_events (id) on delete set null,
  clock_in_at timestamptz not null,
  clock_out_at timestamptz,
  notes text not null default '',
  created_at timestamptz not null default now(),
  constraint timesheet_entries_clock_order check (
    clock_out_at is null or clock_out_at > clock_in_at
  )
);

comment on table public.timesheet_entries is
  'Crew clock-in/out punches. Mobile may supply id (UUID) and upsert on conflict so retries do not duplicate.';
comment on column public.timesheet_entries.id is
  'Client-generated UUID is allowed. Default gen_random_uuid() only when omitted.';
comment on column public.timesheet_entries.staff_id is
  'Seat that is on the clock. Must match current_staff_id() for non-leader writes.';
comment on column public.timesheet_entries.clock_in_at is
  'When the punch started.';
comment on column public.timesheet_entries.clock_out_at is
  'Null while open. At most one open row per (company_id, staff_id).';

create index if not exists timesheet_entries_company_staff_idx
  on public.timesheet_entries (company_id, staff_id, clock_in_at desc);

create index if not exists timesheet_entries_company_job_idx
  on public.timesheet_entries (company_id, job_id, clock_in_at desc);

-- One open punch per seat. Closed rows are unrestricted.
drop index if exists public.timesheet_entries_open_idx;
create unique index if not exists timesheet_entries_one_open_per_staff_idx
  on public.timesheet_entries (company_id, staff_id)
  where clock_out_at is null;

alter table public.timesheet_entries enable row level security;

-- Company can read punches (dispatch / office). Writes are own-seat unless leader.
drop policy if exists "company isolation" on public.timesheet_entries;
drop policy if exists "read company timesheets" on public.timesheet_entries;
create policy "read company timesheets" on public.timesheet_entries
  for select to authenticated
  using (company_id = public.current_company_id());

drop policy if exists "insert own timesheets" on public.timesheet_entries;
create policy "insert own timesheets" on public.timesheet_entries
  for insert to authenticated
  with check (
    company_id = public.current_company_id()
    and (
      staff_id = public.current_staff_id()
      or public.current_is_company_leader()
    )
  );

drop policy if exists "update own timesheets" on public.timesheet_entries;
create policy "update own timesheets" on public.timesheet_entries
  for update to authenticated
  using (
    company_id = public.current_company_id()
    and (
      staff_id = public.current_staff_id()
      or public.current_is_company_leader()
    )
  )
  with check (
    company_id = public.current_company_id()
    and (
      staff_id = public.current_staff_id()
      or public.current_is_company_leader()
    )
  );

drop policy if exists "delete own timesheets" on public.timesheet_entries;
create policy "delete own timesheets" on public.timesheet_entries
  for delete to authenticated
  using (
    company_id = public.current_company_id()
    and (
      staff_id = public.current_staff_id()
      or public.current_is_company_leader()
    )
  );

grant select, insert, update, delete on public.timesheet_entries to authenticated;

do $$
begin
  begin
    execute 'alter publication supabase_realtime add table public.timesheet_entries';
  exception
    when duplicate_object then null;
  end;
end $$;
