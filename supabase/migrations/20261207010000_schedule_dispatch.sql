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

create index if not exists timesheet_entries_company_staff_idx
  on public.timesheet_entries (company_id, staff_id, clock_in_at desc);

create index if not exists timesheet_entries_company_job_idx
  on public.timesheet_entries (company_id, job_id, clock_in_at desc);

create index if not exists timesheet_entries_open_idx
  on public.timesheet_entries (company_id, staff_id)
  where clock_out_at is null;

alter table public.timesheet_entries enable row level security;

drop policy if exists "company isolation" on public.timesheet_entries;
create policy "company isolation" on public.timesheet_entries
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

do $$
begin
  begin
    execute 'alter publication supabase_realtime add table public.timesheet_entries';
  exception
    when duplicate_object then null;
  end;
end $$;
