-- Truss schema bootstrap. Paste this entire file into the Supabase SQL editor and run once.
-- Safe to re-run if objects already exist. Individual files remain in supabase/migrations/.

-- ========== 20260819170000_truss_crm.sql ==========
-- TheRoofingCRM: companies, profiles, pipeline, jobs, activity.
-- RLS isolates every row to the signed-in user's company.

create extension if not exists "pgcrypto";

do $$ begin
  create type public.pipeline_stage as enum (
  'pursuing',
  'estimating',
  'bid_submitted',
  'interview',
  'supplementing',
  'awarded',
  'lost',
  'unqualified'
);
exception
  when duplicate_object then null;
end $$;

alter type public.pipeline_stage add value if not exists 'supplementing';
alter type public.pipeline_stage add value if not exists 'unqualified';

do $$ begin
  create type public.job_status as enum (
  'precon',
  'in_progress',
  'punch',
  'complete',
  'on_hold'
);
exception
  when duplicate_object then null;
end $$;

do $$ begin
  create type public.project_type as enum (
  'commercial',
  'multifamily',
  'healthcare',
  'education',
  'industrial',
  'hospitality',
  'civic',
  'tenant_improvement'
);
exception
  when duplicate_object then null;
end $$;

do $$ begin
  create type public.delivery_method as enum (
  'design_bid_build',
  'cm_at_risk',
  'design_build',
  'gc_mp'
);
exception
  when duplicate_object then null;
end $$;

do $$ begin
  create type public.client_type as enum (
  'owner',
  'developer',
  'public',
  'healthcare_system',
  'architect'
);
exception
  when duplicate_object then null;
end $$;

do $$ begin
  create type public.activity_type as enum (
  'note',
  'call',
  'email',
  'meeting',
  'site_walk',
  'stage_change'
);
exception
  when duplicate_object then null;
end $$;

do $$ begin
  create type public.entity_kind as enum (
  'opportunity',
  'job',
  'client'
);
exception
  when duplicate_object then null;
end $$;

create table if not exists public.companies (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  company_id uuid not null references public.companies (id) on delete cascade,
  full_name text not null,
  title text not null default 'Team member',
  initials text not null,
  created_at timestamptz not null default now()
);

create index if not exists profiles_company_id_idx on public.profiles (company_id);

create table if not exists public.team_members (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  name text not null,
  title text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists team_members_company_id_idx on public.team_members (company_id);

create table if not exists public.clients (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  name text not null,
  type public.client_type not null,
  city text not null,
  state text not null,
  notes text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists clients_company_id_idx on public.clients (company_id);

create table if not exists public.contacts (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  client_id uuid not null references public.clients (id) on delete cascade,
  name text not null,
  title text not null default '',
  email text not null default '',
  phone text not null default ''
);

create index if not exists contacts_company_id_idx on public.contacts (company_id);
create index if not exists contacts_client_id_idx on public.contacts (client_id);

create table if not exists public.opportunities (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  name text not null,
  client_id uuid not null references public.clients (id) on delete restrict,
  primary_contact_id uuid references public.contacts (id) on delete set null,
  stage public.pipeline_stage not null default 'pursuing',
  value numeric(14, 2) not null default 0,
  bid_due_at date,
  pre_bid_walk_at date,
  location text not null default '',
  project_type public.project_type not null,
  delivery_method public.delivery_method not null,
  estimator text not null default '',
  win_probability integer not null default 15,
  next_step text not null default '',
  lost_reason text,
  created_at timestamptz not null default now()
);

create index if not exists opportunities_company_id_stage_idx on public.opportunities (company_id, stage);
create index if not exists opportunities_client_id_idx on public.opportunities (client_id);

create table if not exists public.jobs (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  opportunity_id uuid references public.opportunities (id) on delete set null,
  name text not null,
  client_id uuid not null references public.clients (id) on delete restrict,
  status public.job_status not null default 'precon',
  contract_value numeric(14, 2) not null default 0,
  start_date date not null default current_date,
  substantial_completion date,
  superintendent text not null default '',
  project_manager text not null default '',
  location text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists jobs_company_id_status_idx on public.jobs (company_id, status);
create index if not exists jobs_opportunity_id_idx on public.jobs (opportunity_id);

create table if not exists public.activities (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  entity_type public.entity_kind not null,
  entity_id uuid not null,
  type public.activity_type not null default 'note',
  body text not null,
  author text not null,
  created_at timestamptz not null default now()
);

create index if not exists activities_company_entity_idx
  on public.activities (company_id, entity_type, entity_id, created_at desc);

create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  title text not null,
  due_at date not null,
  completed boolean not null default false,
  related_type public.entity_kind,
  related_id uuid,
  assignee text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists tasks_company_open_due_idx
  on public.tasks (company_id, completed, due_at);

create or replace function public.current_company_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select company_id from public.profiles where id = auth.uid()
$$;

revoke all on function public.current_company_id() from public;
grant execute on function public.current_company_id() to authenticated;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  new_company_id uuid;
  full_name text;
  title text;
  company_name text;
begin
  full_name := coalesce(nullif(trim(new.raw_user_meta_data->>'full_name'), ''), split_part(new.email, '@', 1));
  title := coalesce(nullif(trim(new.raw_user_meta_data->>'title'), ''), 'VP, Preconstruction');
  company_name := coalesce(nullif(trim(new.raw_user_meta_data->>'company'), ''), 'Northline Construction');

  insert into public.companies (name)
  values (company_name)
  returning id into new_company_id;

  insert into public.profiles (id, company_id, full_name, title, initials)
  values (
    new.id,
    new_company_id,
    full_name,
    title,
    upper(left(regexp_replace(full_name, '\s+', ' ', 'g'), 1))
      || coalesce(upper(left(split_part(full_name, ' ', 2), 1)), '')
  );

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

alter table public.companies enable row level security;
alter table public.profiles enable row level security;
alter table public.team_members enable row level security;
alter table public.clients enable row level security;
alter table public.contacts enable row level security;
alter table public.opportunities enable row level security;
alter table public.jobs enable row level security;
alter table public.activities enable row level security;
alter table public.tasks enable row level security;

drop policy if exists "read own company" on public.companies;
create policy "read own company" on public.companies
  for select to authenticated
  using (id = public.current_company_id());

drop policy if exists "update own company" on public.companies;
create policy "update own company" on public.companies
  for update to authenticated
  using (id = public.current_company_id())
  with check (id = public.current_company_id());

drop policy if exists "read company profiles" on public.profiles;
create policy "read company profiles" on public.profiles
  for select to authenticated
  using (company_id = public.current_company_id());

drop policy if exists "update own profile" on public.profiles;
create policy "update own profile" on public.profiles
  for update to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

drop policy if exists "company isolation" on public.team_members;
create policy "company isolation" on public.team_members
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

drop policy if exists "company isolation" on public.clients;
create policy "company isolation" on public.clients
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

drop policy if exists "company isolation" on public.contacts;
create policy "company isolation" on public.contacts
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

drop policy if exists "company isolation" on public.opportunities;
create policy "company isolation" on public.opportunities
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

drop policy if exists "company isolation" on public.jobs;
create policy "company isolation" on public.jobs
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

drop policy if exists "company isolation" on public.activities;
create policy "company isolation" on public.activities
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

drop policy if exists "company isolation" on public.tasks;
create policy "company isolation" on public.tasks
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'companies',
    'profiles',
    'team_members',
    'clients',
    'contacts',
    'opportunities',
    'jobs',
    'activities',
    'tasks'
  ]
  loop
    begin
      execute format('alter publication supabase_realtime add table public.%I', tbl);
    exception
      when duplicate_object then null;
    end;
  end loop;
end $$;

-- ========== 20260819180000_estimates_invoices_schedule.sql ==========
-- Estimates, price book, invoices, payments, schedule, and job photos.

do $$ begin
  create type public.catalog_kind as enum ('labor', 'material', 'equipment', 'allowance', 'subcontract');
exception
  when duplicate_object then null;
end $$;
do $$ begin
  create type public.estimate_status as enum ('draft', 'sent', 'viewed', 'accepted', 'declined');
exception
  when duplicate_object then null;
end $$;
do $$ begin
  create type public.invoice_status as enum ('draft', 'sent', 'partial', 'paid', 'overdue', 'void');
exception
  when duplicate_object then null;
end $$;
do $$ begin
  create type public.event_kind as enum (
  'site_walk',
  'pre_bid',
  'inspection',
  'production',
  'meeting',
  'punch'
);
exception
  when duplicate_object then null;
end $$;
do $$ begin
  create type public.photo_category as enum ('before', 'progress', 'after', 'issue');
exception
  when duplicate_object then null;
end $$;

create table if not exists public.catalog_items (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  name text not null,
  kind public.catalog_kind not null,
  unit text not null default 'LS',
  unit_cost numeric(14, 2) not null default 0,
  cost_code text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists catalog_items_company_id_idx on public.catalog_items (company_id);

create table if not exists public.estimates (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  number text not null,
  name text not null,
  client_id uuid not null references public.clients (id) on delete restrict,
  opportunity_id uuid references public.opportunities (id) on delete set null,
  job_id uuid references public.jobs (id) on delete set null,
  status public.estimate_status not null default 'draft',
  notes text not null default '',
  valid_until date,
  sent_at timestamptz,
  accepted_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists estimates_company_status_idx on public.estimates (company_id, status);
create unique index if not exists estimates_company_number_idx on public.estimates (company_id, number);

create table if not exists public.estimate_lines (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  estimate_id uuid not null references public.estimates (id) on delete cascade,
  catalog_item_id uuid references public.catalog_items (id) on delete set null,
  description text not null,
  quantity numeric(14, 2) not null default 1,
  unit text not null default 'LS',
  unit_cost numeric(14, 2) not null default 0,
  sort_order integer not null default 0
);

create index if not exists estimate_lines_estimate_id_idx on public.estimate_lines (estimate_id);

create table if not exists public.invoices (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  number text not null,
  name text not null,
  client_id uuid not null references public.clients (id) on delete restrict,
  job_id uuid references public.jobs (id) on delete set null,
  estimate_id uuid references public.estimates (id) on delete set null,
  status public.invoice_status not null default 'draft',
  issued_at date not null default current_date,
  due_at date,
  notes text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists invoices_company_status_idx on public.invoices (company_id, status);
create unique index if not exists invoices_company_number_idx on public.invoices (company_id, number);

create table if not exists public.invoice_lines (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  invoice_id uuid not null references public.invoices (id) on delete cascade,
  description text not null,
  quantity numeric(14, 2) not null default 1,
  unit text not null default 'LS',
  unit_cost numeric(14, 2) not null default 0,
  sort_order integer not null default 0
);

create index if not exists invoice_lines_invoice_id_idx on public.invoice_lines (invoice_id);

create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  invoice_id uuid not null references public.invoices (id) on delete cascade,
  amount numeric(14, 2) not null,
  method text not null default 'check',
  paid_at date not null default current_date,
  reference text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists payments_invoice_id_idx on public.payments (invoice_id);

create table if not exists public.schedule_events (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  title text not null,
  kind public.event_kind not null default 'meeting',
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  location text not null default '',
  assignee text not null default '',
  opportunity_id uuid references public.opportunities (id) on delete set null,
  job_id uuid references public.jobs (id) on delete set null,
  client_id uuid references public.clients (id) on delete set null,
  notes text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists schedule_events_company_starts_idx on public.schedule_events (company_id, starts_at);

create table if not exists public.job_photos (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  job_id uuid not null references public.jobs (id) on delete cascade,
  caption text not null default '',
  category public.photo_category not null default 'progress',
  taken_at date not null default current_date,
  image_url text not null,
  storage_path text,
  created_at timestamptz not null default now()
);

create index if not exists job_photos_job_id_idx on public.job_photos (job_id);

alter table public.catalog_items enable row level security;
alter table public.estimates enable row level security;
alter table public.estimate_lines enable row level security;
alter table public.invoices enable row level security;
alter table public.invoice_lines enable row level security;
alter table public.payments enable row level security;
alter table public.schedule_events enable row level security;
alter table public.job_photos enable row level security;

drop policy if exists "company isolation" on public.catalog_items;
create policy "company isolation" on public.catalog_items
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

drop policy if exists "company isolation" on public.estimates;
create policy "company isolation" on public.estimates
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

drop policy if exists "company isolation" on public.estimate_lines;
create policy "company isolation" on public.estimate_lines
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

drop policy if exists "company isolation" on public.invoices;
create policy "company isolation" on public.invoices
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

drop policy if exists "company isolation" on public.invoice_lines;
create policy "company isolation" on public.invoice_lines
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

drop policy if exists "company isolation" on public.payments;
create policy "company isolation" on public.payments
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

drop policy if exists "company isolation" on public.schedule_events;
create policy "company isolation" on public.schedule_events
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

drop policy if exists "company isolation" on public.job_photos;
create policy "company isolation" on public.job_photos
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'catalog_items',
    'estimates',
    'estimate_lines',
    'invoices',
    'invoice_lines',
    'payments',
    'schedule_events',
    'job_photos'
  ]
  loop
    begin
      execute format('alter publication supabase_realtime add table public.%I', tbl);
    exception
      when duplicate_object then null;
    end;
  end loop;
end $$;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'job-photos',
  'job-photos',
  true,
  10485760,
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif']
)
on conflict (id) do nothing;

create policy "public read job photos"
on storage.objects for select
to public
using (bucket_id = 'job-photos');

create policy "company photo files"
on storage.objects for all to authenticated
using (
  bucket_id = 'job-photos'
  and (storage.foldername(name))[1] = public.current_company_id()::text
)
with check (
  bucket_id = 'job-photos'
  and (storage.foldername(name))[1] = public.current_company_id()::text
);

-- ========== 20260819190000_seats_contacts.sql ==========
-- Seats, teams, contact-book ownership, referral partners.

do $$ begin
  create type public.seat_role as enum (
  'company_admin',
  'business_development',
  'team_lead',
  'team_admin',
  'project_manager',
  'estimator',
  'superintendent'
);
exception
  when duplicate_object then null;
end $$;

alter table public.profiles
  add column if not exists role public.seat_role not null default 'project_manager';

create table if not exists public.teams (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  name text not null,
  lead_staff_id uuid,
  created_at timestamptz not null default now()
);

create index if not exists teams_company_id_idx on public.teams (company_id);

alter table public.team_members
  add column if not exists role public.seat_role not null default 'project_manager',
  add column if not exists team_id uuid references public.teams (id) on delete set null,
  add column if not exists initials text not null default '';

create index if not exists team_members_team_id_idx on public.team_members (team_id);

alter table public.teams
  drop constraint if exists teams_lead_staff_id_fkey;

alter table public.teams
  add constraint teams_lead_staff_id_fkey
  foreign key (lead_staff_id) references public.team_members (id) on delete set null;

alter table public.contacts
  add column if not exists owner_staff_id uuid references public.team_members (id) on delete set null,
  add column if not exists is_referral_partner boolean not null default false;

alter table public.opportunities
  add column if not exists owner_staff_id uuid references public.team_members (id) on delete set null;

alter table public.jobs
  add column if not exists owner_staff_id uuid references public.team_members (id) on delete set null;

create index if not exists contacts_owner_staff_id_idx on public.contacts (owner_staff_id);
create index if not exists jobs_owner_staff_id_idx on public.jobs (owner_staff_id);
create index if not exists opportunities_owner_staff_id_idx on public.opportunities (owner_staff_id);

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  new_company_id uuid;
  full_name text;
  title text;
  company_name text;
begin
  full_name := coalesce(nullif(trim(new.raw_user_meta_data->>'full_name'), ''), split_part(new.email, '@', 1));
  title := coalesce(nullif(trim(new.raw_user_meta_data->>'title'), ''), 'Company admin');
  company_name := coalesce(nullif(trim(new.raw_user_meta_data->>'company'), ''), 'Northline Construction');

  insert into public.companies (name)
  values (company_name)
  returning id into new_company_id;

  insert into public.profiles (id, company_id, full_name, title, initials, role)
  values (
    new.id,
    new_company_id,
    full_name,
    title,
    upper(left(regexp_replace(full_name, '\s+', ' ', 'g'), 1))
      || coalesce(upper(left(split_part(full_name, ' ', 2), 1)), ''),
    'company_admin'
  );

  return new;
end;
$$;

alter table public.teams enable row level security;

drop policy if exists "company isolation" on public.teams;
create policy "company isolation" on public.teams
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

do $$
begin
  execute 'alter publication supabase_realtime add table public.teams';
exception
  when duplicate_object then null;
end $$;

-- ========== 20260819200000_residential_homeowners.sql ==========
-- Homeowners do not need a company. Residential project types and claim/T&M delivery.

alter type public.project_type add value if not exists 'restoration';
alter type public.project_type add value if not exists 'remodel';
alter type public.project_type add value if not exists 'roofing';
alter type public.project_type add value if not exists 'exterior';
alter type public.project_type add value if not exists 'addition';

alter type public.delivery_method add value if not exists 'insurance_claim';
alter type public.delivery_method add value if not exists 'fixed_price';
alter type public.delivery_method add value if not exists 'time_and_materials';

alter type public.client_type add value if not exists 'insurance';
alter type public.client_type add value if not exists 'realtor';
alter type public.client_type add value if not exists 'trade_partner';

alter table public.contacts
  alter column client_id drop not null;

alter table public.contacts
  drop constraint if exists contacts_client_id_fkey;

alter table public.contacts
  add constraint contacts_client_id_fkey
  foreign key (client_id) references public.clients (id) on delete set null;

alter table public.opportunities
  alter column client_id drop not null;

alter table public.jobs
  alter column client_id drop not null;

alter table public.jobs
  add column if not exists primary_contact_id uuid references public.contacts (id) on delete set null;

create index if not exists jobs_primary_contact_id_idx on public.jobs (primary_contact_id);

alter table public.estimates
  alter column client_id drop not null;

alter table public.invoices
  alter column client_id drop not null;

-- ========== 20260819210000_company_settings.sql ==========
-- Company business profile: phone, email, address, license.
-- Used by Settings and shown on estimates / invoices.

alter table public.companies
  add column if not exists phone text not null default '',
  add column if not exists email text not null default '',
  add column if not exists website text not null default '',
  add column if not exists street text not null default '',
  add column if not exists city text not null default '',
  add column if not exists state text not null default '',
  add column if not exists postal_code text not null default '',
  add column if not exists license_number text not null default '',
  add column if not exists updated_at timestamptz not null default now();

drop policy if exists "update own company" on public.companies;
drop policy if exists "admins update company" on public.companies;

create policy "admins update company" on public.companies
  for update to authenticated
  using (
    id = public.current_company_id()
    and exists (
      select 1
      from public.profiles
      where id = auth.uid()
        and role = 'company_admin'
    )
  )
  with check (
    id = public.current_company_id()
    and exists (
      select 1
      from public.profiles
      where id = auth.uid()
        and role = 'company_admin'
    )
  );

-- ========== 20260819220000_job_codes.sql ==========
-- Job / pipeline record codes: BJ081926-A (creator initials + MMDDYY + daily letter).

alter table public.opportunities
  add column if not exists code text not null default '';

alter table public.jobs
  add column if not exists code text not null default '';

create index if not exists opportunities_company_code_idx
  on public.opportunities (company_id, code);

create index if not exists jobs_company_code_idx
  on public.jobs (company_id, code);

-- ========== 20260819230000_google_calendars.sql ==========
-- Per-user Google Calendar links, team sharing, and admin visibility.

create table if not exists public.calendar_accounts (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  staff_id uuid not null references public.team_members (id) on delete cascade,
  google_email text not null default '',
  google_calendar_id text not null default 'primary',
  linked boolean not null default false,
  linked_at timestamptz,
  share_with_team boolean not null default false,
  source text not null default 'demo' check (source in ('demo', 'google')),
  created_at timestamptz not null default now(),
  unique (company_id, staff_id)
);

create index if not exists calendar_accounts_company_idx on public.calendar_accounts (company_id);

create table if not exists public.calendar_tokens (
  account_id uuid primary key references public.calendar_accounts (id) on delete cascade,
  refresh_token text,
  access_token text,
  token_expires_at timestamptz
);

create table if not exists public.calendar_shares (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  owner_staff_id uuid not null references public.team_members (id) on delete cascade,
  viewer_staff_id uuid not null references public.team_members (id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (owner_staff_id, viewer_staff_id)
);

create index if not exists calendar_shares_company_idx on public.calendar_shares (company_id);

alter table public.calendar_accounts enable row level security;
alter table public.calendar_tokens enable row level security;
alter table public.calendar_shares enable row level security;

drop policy if exists "company isolation" on public.calendar_accounts;
create policy "company isolation" on public.calendar_accounts
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

drop policy if exists "company isolation" on public.calendar_shares;
create policy "company isolation" on public.calendar_shares
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

-- Tokens never leave through the Data API. Access is RPC-only.
revoke all on public.calendar_tokens from anon, authenticated, public;

create or replace function public.current_staff_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select tm.id
  from public.profiles p
  join public.team_members tm
    on tm.company_id = p.company_id
   and tm.name = p.full_name
  where p.id = auth.uid()
  limit 1
$$;

revoke all on function public.current_staff_id() from public;
grant execute on function public.current_staff_id() to authenticated;

create or replace function public.current_is_company_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select role = 'company_admin' from public.profiles where id = auth.uid()),
    false
  )
$$;

revoke all on function public.current_is_company_admin() from public;
grant execute on function public.current_is_company_admin() to authenticated;

create or replace function public.can_view_staff_calendar(target_staff_id uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  viewer uuid;
  viewer_team uuid;
  owner_team uuid;
  shared_team boolean;
begin
  viewer := public.current_staff_id();
  if viewer is not null and viewer = target_staff_id then
    return true;
  end if;
  if public.current_is_company_admin() then
    return true;
  end if;
  if viewer is null then
    return false;
  end if;

  select tm.team_id into viewer_team from public.team_members tm where tm.id = viewer;
  select tm.team_id into owner_team from public.team_members tm where tm.id = target_staff_id;
  select coalesce(ca.share_with_team, false) into shared_team
    from public.calendar_accounts ca
    where ca.staff_id = target_staff_id
      and ca.company_id = public.current_company_id();

  if shared_team and viewer_team is not null and viewer_team = owner_team then
    return true;
  end if;

  return exists (
    select 1
    from public.calendar_shares s
    where s.owner_staff_id = target_staff_id
      and s.viewer_staff_id = viewer
      and s.company_id = public.current_company_id()
  );
end;
$$;

revoke all on function public.can_view_staff_calendar(uuid) from public;
grant execute on function public.can_view_staff_calendar(uuid) to authenticated;

create or replace function public.save_google_calendar_tokens(
  p_staff_id uuid,
  p_google_email text,
  p_calendar_id text,
  p_refresh_token text,
  p_access_token text,
  p_token_expires_at timestamptz
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  account uuid;
  company uuid;
begin
  company := public.current_company_id();
  if company is null then
    raise exception 'Not signed in';
  end if;
  if public.current_staff_id() is distinct from p_staff_id and not public.current_is_company_admin() then
    raise exception 'You can only connect your own Google Calendar';
  end if;

  insert into public.calendar_accounts (
    company_id, staff_id, google_email, google_calendar_id, linked, linked_at, source
  )
  values (
    company, p_staff_id, p_google_email, coalesce(nullif(p_calendar_id, ''), 'primary'),
    true, now(), 'google'
  )
  on conflict (company_id, staff_id) do update
    set google_email = excluded.google_email,
        google_calendar_id = excluded.google_calendar_id,
        linked = true,
        linked_at = now(),
        source = 'google';

  select id into account
  from public.calendar_accounts
  where company_id = company and staff_id = p_staff_id;

  insert into public.calendar_tokens (account_id, refresh_token, access_token, token_expires_at)
  values (
    account,
    coalesce(nullif(p_refresh_token, ''), (select refresh_token from public.calendar_tokens where account_id = account)),
    p_access_token,
    p_token_expires_at
  )
  on conflict (account_id) do update
    set refresh_token = coalesce(nullif(excluded.refresh_token, ''), public.calendar_tokens.refresh_token),
        access_token = excluded.access_token,
        token_expires_at = excluded.token_expires_at;
end;
$$;

revoke all on function public.save_google_calendar_tokens(uuid, text, text, text, text, timestamptz) from public;
grant execute on function public.save_google_calendar_tokens(uuid, text, text, text, text, timestamptz) to authenticated;

create or replace function public.google_calendar_credentials(target_staff_id uuid)
returns table (
  refresh_token text,
  access_token text,
  token_expires_at timestamptz,
  google_email text,
  google_calendar_id text
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.can_view_staff_calendar(target_staff_id) then
    raise exception 'Not allowed to read that calendar';
  end if;
  return query
    select
      t.refresh_token,
      t.access_token,
      t.token_expires_at,
      a.google_email,
      a.google_calendar_id
    from public.calendar_accounts a
    join public.calendar_tokens t on t.account_id = a.id
    where a.staff_id = target_staff_id
      and a.company_id = public.current_company_id()
      and a.linked = true
      and a.source = 'google';
end;
$$;

revoke all on function public.google_calendar_credentials(uuid) from public;
grant execute on function public.google_calendar_credentials(uuid) to authenticated;

create or replace function public.disconnect_google_calendar(p_staff_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if public.current_staff_id() is distinct from p_staff_id and not public.current_is_company_admin() then
    raise exception 'You can only disconnect your own Google Calendar';
  end if;
  delete from public.calendar_tokens t
    using public.calendar_accounts a
    where t.account_id = a.id
      and a.staff_id = p_staff_id
      and a.company_id = public.current_company_id();
  update public.calendar_accounts
    set linked = false,
        google_email = '',
        linked_at = null,
        source = 'demo'
    where staff_id = p_staff_id
      and company_id = public.current_company_id();
end;
$$;

revoke all on function public.disconnect_google_calendar(uuid) from public;
grant execute on function public.disconnect_google_calendar(uuid) to authenticated;

-- ========== 20260819240000_training.sql ==========
-- Training progress per seat, plus company training bulletins.

create table if not exists public.training_progress (
  company_id uuid not null references public.companies (id) on delete cascade,
  staff_id uuid not null references public.team_members (id) on delete cascade,
  read jsonb not null default '{}'::jsonb,
  badges jsonb not null default '{}'::jsonb,
  attempts jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (company_id, staff_id)
);

create table if not exists public.training_bulletins (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  title text not null,
  body text not null default '',
  author text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists training_bulletins_company_idx on public.training_bulletins (company_id, created_at desc);

alter table public.training_progress enable row level security;
alter table public.training_bulletins enable row level security;

drop policy if exists "company isolation" on public.training_progress;
create policy "company isolation" on public.training_progress
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

drop policy if exists "company isolation" on public.training_bulletins;
create policy "company isolation" on public.training_bulletins
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

-- ========== 20260819250000_lead_intake.sql ==========
-- Lead intake: source, referred-by contact, and job-site address on pursuits.

alter table public.opportunities
  add column if not exists lead_source text not null default '',
  add column if not exists referral_contact_id uuid references public.contacts (id) on delete set null,
  add column if not exists street text not null default '',
  add column if not exists city text not null default '',
  add column if not exists state text not null default '',
  add column if not exists postal_code text not null default '',
  add column if not exists notes text not null default '';

create index if not exists opportunities_referral_contact_idx
  on public.opportunities (referral_contact_id)
  where referral_contact_id is not null;

-- ========== 20260819260000_profile_staff.sql ==========
-- Tie each signed-in profile to its own team_members seat so login never
-- falls back onto a sample company_admin (Jordan Hale).

alter table public.profiles
  add column if not exists staff_id uuid references public.team_members (id) on delete set null;

create index if not exists profiles_staff_id_idx on public.profiles (staff_id);

insert into public.team_members (company_id, name, title, role, initials)
select p.company_id, p.full_name, p.title, p.role, p.initials
from public.profiles p
where not exists (
  select 1
  from public.team_members tm
  where tm.company_id = p.company_id
    and lower(tm.name) = lower(p.full_name)
);

update public.profiles p
set staff_id = tm.id
from public.team_members tm
where p.staff_id is null
  and tm.company_id = p.company_id
  and lower(tm.name) = lower(p.full_name);

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  new_company_id uuid;
  new_staff_id uuid;
  full_name text;
  title text;
  company_name text;
  initials text;
begin
  full_name := coalesce(nullif(trim(new.raw_user_meta_data->>'full_name'), ''), split_part(new.email, '@', 1));
  title := coalesce(nullif(trim(new.raw_user_meta_data->>'title'), ''), 'Company admin');
  company_name := coalesce(nullif(trim(new.raw_user_meta_data->>'company'), ''), 'Northline Construction');
  initials := upper(left(regexp_replace(full_name, '\s+', ' ', 'g'), 1))
    || coalesce(upper(left(split_part(full_name, ' ', 2), 1)), '');

  insert into public.companies (name)
  values (company_name)
  returning id into new_company_id;

  insert into public.team_members (company_id, name, title, role, initials)
  values (new_company_id, full_name, title, 'company_admin', initials)
  returning id into new_staff_id;

  insert into public.profiles (id, company_id, full_name, title, initials, role, staff_id)
  values (
    new.id,
    new_company_id,
    full_name,
    title,
    initials,
    'company_admin',
    new_staff_id
  );

  return new;
end;
$$;

create or replace function public.current_staff_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (
      select p.staff_id
      from public.profiles p
      where p.id = auth.uid()
        and p.staff_id is not null
    ),
    (
      select tm.id
      from public.profiles p
      join public.team_members tm
        on tm.company_id = p.company_id
       and lower(tm.name) = lower(p.full_name)
      where p.id = auth.uid()
      limit 1
    )
  )
$$;

-- ========== 20260819270000_job_overview.sql ==========
-- Job overview: address, crew, tags, related people, and custom fields
-- so the job record can carry the field/production flow.

alter table public.jobs
  add column if not exists description text not null default '',
  add column if not exists tags text[] not null default '{}',
  add column if not exists street text not null default '',
  add column if not exists city text not null default '',
  add column if not exists state text not null default '',
  add column if not exists postal_code text not null default '',
  add column if not exists sales_rep text not null default '',
  add column if not exists assigned text[] not null default '{}',
  add column if not exists subcontractor_ids uuid[] not null default '{}',
  add column if not exists related_contact_ids uuid[] not null default '{}',
  add column if not exists custom_fields jsonb not null default '[]'::jsonb,
  add column if not exists project_type public.project_type,
  add column if not exists lead_source text not null default '';

-- ========== 20260819280000_nullable_company.sql ==========
-- Homeowners, trades, and DTC jobs do not need a company on file.
-- Repeats 20260819200000 so a project that never ran that file can still seed.

alter table public.contacts
  alter column client_id drop not null;

alter table public.contacts
  drop constraint if exists contacts_client_id_fkey;

alter table public.contacts
  add constraint contacts_client_id_fkey
  foreign key (client_id) references public.clients (id) on delete set null;

alter table public.opportunities
  alter column client_id drop not null;

alter table public.jobs
  alter column client_id drop not null;

alter table public.estimates
  alter column client_id drop not null;

alter table public.invoices
  alter column client_id drop not null;

-- ========== 20260819290000_estimate_writer.sql ==========
-- Joist-style estimate writing: tax, discount, deposit, terms, sections, optional lines.

alter table public.estimates
  add column if not exists contact_id uuid references public.contacts (id) on delete set null,
  add column if not exists tax_rate numeric(6, 3) not null default 0,
  add column if not exists discount_kind text not null default 'percent',
  add column if not exists discount_value numeric(14, 2) not null default 0,
  add column if not exists deposit_kind text not null default 'percent',
  add column if not exists deposit_value numeric(14, 2) not null default 0,
  add column if not exists intro text not null default '',
  add column if not exists terms text not null default '',
  add column if not exists street text not null default '',
  add column if not exists city text not null default '',
  add column if not exists state text not null default '',
  add column if not exists postal_code text not null default '';

alter table public.estimate_lines
  add column if not exists title text not null default '',
  add column if not exists group_name text not null default '',
  add column if not exists optional boolean not null default false,
  add column if not exists selected boolean not null default true,
  add column if not exists taxable boolean not null default true;

update public.estimate_lines
set title = description
where title = '' and description <> '';

-- ========== 20260819300000_share_tokens.sql ==========
-- Client share links for estimates and invoices.

alter table public.estimates
  add column if not exists share_token text not null default '';

alter table public.invoices
  add column if not exists share_token text not null default '';

update public.estimates
set share_token = replace(gen_random_uuid()::text, '-', '')
where share_token = '';

update public.invoices
set share_token = replace(gen_random_uuid()::text, '-', '')
where share_token = '';

create unique index if not exists estimates_share_token_idx
  on public.estimates (share_token)
  where share_token <> '';

create unique index if not exists invoices_share_token_idx
  on public.invoices (share_token)
  where share_token <> '';

create or replace function public.shared_estimate(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  est public.estimates%rowtype;
  company public.companies%rowtype;
  contact_name text;
begin
  if p_token is null or length(trim(p_token)) < 6 then
    return null;
  end if;
  select * into est
  from public.estimates
  where share_token = trim(p_token)
  limit 1;
  if not found then
    return null;
  end if;
  if est.status = 'sent' then
    update public.estimates set status = 'viewed' where id = est.id;
    est.status := 'viewed';
  end if;
  select * into company from public.companies where id = est.company_id;
  select name into contact_name from public.contacts where id = est.contact_id;
  return jsonb_build_object(
    'customer', coalesce(contact_name, 'Homeowner'),
    'company', jsonb_build_object(
      'name', coalesce(company.name, ''),
      'phone', coalesce(company.phone, ''),
      'email', coalesce(company.email, ''),
      'website', coalesce(company.website, ''),
      'street', coalesce(company.street, ''),
      'city', coalesce(company.city, ''),
      'state', coalesce(company.state, ''),
      'postalCode', coalesce(company.postal_code, ''),
      'licenseNumber', coalesce(company.license_number, '')
    ),
    'estimate', jsonb_build_object(
      'id', est.id,
      'number', est.number,
      'name', est.name,
      'clientId', est.client_id,
      'opportunityId', est.opportunity_id,
      'jobId', est.job_id,
      'contactId', est.contact_id,
      'status', est.status,
      'notes', '',
      'validUntil', est.valid_until,
      'sentAt', est.sent_at,
      'acceptedAt', est.accepted_at,
      'createdAt', est.created_at,
      'taxRate', est.tax_rate,
      'discountKind', est.discount_kind,
      'discountValue', est.discount_value,
      'depositKind', est.deposit_kind,
      'depositValue', est.deposit_value,
      'intro', est.intro,
      'terms', est.terms,
      'street', est.street,
      'city', est.city,
      'state', est.state,
      'postalCode', est.postal_code,
      'shareToken', est.share_token
    ),
    'lines', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', line.id,
        'estimateId', line.estimate_id,
        'catalogItemId', line.catalog_item_id,
        'title', line.title,
        'description', line.description,
        'quantity', line.quantity,
        'unit', line.unit,
        'unitCost', line.unit_cost,
        'sortOrder', line.sort_order,
        'groupName', line.group_name,
        'optional', line.optional,
        'selected', line.selected,
        'taxable', line.taxable
      ) order by line.sort_order)
      from public.estimate_lines line
      where line.estimate_id = est.id
    ), '[]'::jsonb)
  );
end;
$$;

create or replace function public.shared_invoice(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  inv public.invoices%rowtype;
  company public.companies%rowtype;
  contact_name text;
begin
  if p_token is null or length(trim(p_token)) < 6 then
    return null;
  end if;
  select * into inv
  from public.invoices
  where share_token = trim(p_token)
  limit 1;
  if not found then
    return null;
  end if;
  select * into company from public.companies where id = inv.company_id;
  select c.name into contact_name
  from public.jobs j
  join public.contacts c on c.id = j.primary_contact_id
  where j.id = inv.job_id;
  return jsonb_build_object(
    'customer', coalesce(contact_name, 'Homeowner'),
    'company', jsonb_build_object(
      'name', coalesce(company.name, ''),
      'phone', coalesce(company.phone, ''),
      'email', coalesce(company.email, ''),
      'website', coalesce(company.website, ''),
      'street', coalesce(company.street, ''),
      'city', coalesce(company.city, ''),
      'state', coalesce(company.state, ''),
      'postalCode', coalesce(company.postal_code, ''),
      'licenseNumber', coalesce(company.license_number, '')
    ),
    'invoice', jsonb_build_object(
      'id', inv.id,
      'number', inv.number,
      'name', inv.name,
      'clientId', inv.client_id,
      'jobId', inv.job_id,
      'estimateId', inv.estimate_id,
      'status', inv.status,
      'issuedAt', inv.issued_at,
      'dueAt', inv.due_at,
      'notes', '',
      'shareToken', inv.share_token
    ),
    'lines', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', line.id,
        'invoiceId', line.invoice_id,
        'description', line.description,
        'quantity', line.quantity,
        'unit', line.unit,
        'unitCost', line.unit_cost,
        'sortOrder', line.sort_order
      ) order by line.sort_order)
      from public.invoice_lines line
      where line.invoice_id = inv.id
    ), '[]'::jsonb),
    'payments', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', payment.id,
        'invoiceId', payment.invoice_id,
        'amount', payment.amount,
        'method', payment.method,
        'paidAt', payment.paid_at,
        'reference', payment.reference
      ) order by payment.paid_at)
      from public.payments payment
      where payment.invoice_id = inv.id
    ), '[]'::jsonb)
  );
end;
$$;

revoke all on function public.shared_estimate(text) from public;
revoke all on function public.shared_invoice(text) from public;
grant execute on function public.shared_estimate(text) to anon, authenticated;
grant execute on function public.shared_invoice(text) to anon, authenticated;

-- ========== 20260819310000_ensure_residential_enums.sql ==========
-- Ensure residential delivery, project, and client enum values exist.
-- Safe to re-run. The original 20260819200000 file already adds these; this
-- covers projects that applied later migrations without that one.

alter type public.project_type add value if not exists 'restoration';
alter type public.project_type add value if not exists 'remodel';
alter type public.project_type add value if not exists 'roofing';
alter type public.project_type add value if not exists 'exterior';
alter type public.project_type add value if not exists 'addition';

alter type public.delivery_method add value if not exists 'insurance_claim';
alter type public.delivery_method add value if not exists 'fixed_price';
alter type public.delivery_method add value if not exists 'time_and_materials';

alter type public.client_type add value if not exists 'insurance';
alter type public.client_type add value if not exists 'realtor';
alter type public.client_type add value if not exists 'trade_partner';

-- ========== 20260819320000_sign_shared_estimate.sql ==========
-- Homeowner can sign a shared estimate: accept it, move the lead to awarded (Job Sold),
-- and open a precon job. Mirrors the office "Mark signed" path.

create or replace function public.sign_shared_estimate(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  est public.estimates%rowtype;
  opp public.opportunities%rowtype;
  job_id uuid;
  v_total numeric(14, 2);
  v_subtotal numeric(14, 2);
  v_discount numeric(14, 2);
  v_taxable numeric(14, 2);
  v_code text;
begin
  if p_token is null or length(trim(p_token)) < 6 then
    return null;
  end if;

  select * into est
  from public.estimates
  where share_token = trim(p_token)
  limit 1;
  if not found then
    return null;
  end if;

  select coalesce(sum(line.quantity * line.unit_cost), 0) into v_subtotal
  from public.estimate_lines line
  where line.estimate_id = est.id
    and (coalesce(line.optional, false) = false or coalesce(line.selected, true) = true);

  if coalesce(est.discount_kind, 'percent') = 'percent' then
    v_discount := round(v_subtotal * coalesce(est.discount_value, 0) / 100, 2);
  else
    v_discount := least(v_subtotal, coalesce(est.discount_value, 0));
  end if;
  v_discount := coalesce(v_discount, 0);

  select coalesce(sum(line.quantity * line.unit_cost), 0) into v_taxable
  from public.estimate_lines line
  where line.estimate_id = est.id
    and coalesce(line.taxable, true) = true
    and (coalesce(line.optional, false) = false or coalesce(line.selected, true) = true);

  v_total := greatest(0, v_subtotal - v_discount);
  if v_subtotal > 0 then
    v_total := v_total + round(
      greatest(0, v_taxable - v_discount * (v_taxable / v_subtotal)) * coalesce(est.tax_rate, 0) / 100,
      2
    );
  end if;

  update public.estimates
  set status = 'accepted', accepted_at = coalesce(accepted_at, now())
  where id = est.id
  returning * into est;

  if est.opportunity_id is null then
    insert into public.opportunities (
      company_id,
      name,
      client_id,
      primary_contact_id,
      stage,
      value,
      location,
      project_type,
      delivery_method,
      estimator,
      win_probability,
      next_step,
      code
    ) values (
      est.company_id,
      est.name,
      est.client_id,
      est.contact_id,
      'awarded',
      v_total,
      trim(both ', ' from concat_ws(', ', nullif(est.street, ''), nullif(est.city, ''))),
      'restoration',
      'fixed_price',
      '',
      100,
      'Job sold. Start precon.',
      est.number
    )
    returning * into opp;

    update public.estimates
    set opportunity_id = opp.id
    where id = est.id
    returning * into est;
  else
    update public.opportunities
    set
      stage = 'awarded',
      win_probability = 100,
      value = v_total,
      next_step = 'Job sold. Start precon.'
    where id = est.opportunity_id
    returning * into opp;
  end if;

  select j.id into job_id
  from public.jobs j
  where j.opportunity_id = opp.id
  limit 1;

  if job_id is null then
    v_code := coalesce(nullif(opp.code, ''), est.number);
    insert into public.jobs (
      company_id,
      opportunity_id,
      name,
      client_id,
      primary_contact_id,
      status,
      contract_value,
      start_date,
      location,
      project_manager,
      superintendent,
      owner_staff_id,
      code
    ) values (
      est.company_id,
      opp.id,
      opp.name,
      opp.client_id,
      opp.primary_contact_id,
      'precon',
      v_total,
      current_date,
      opp.location,
      coalesce(opp.estimator, ''),
      '',
      opp.owner_staff_id,
      v_code
    )
    returning id into job_id;
  end if;

  if job_id is not null then
    update public.estimates set job_id = job_id where id = est.id;
  end if;

  return public.shared_estimate(trim(p_token));
end;
$$;

revoke all on function public.sign_shared_estimate(text) from public;
grant execute on function public.sign_shared_estimate(text) to anon, authenticated;

-- ========== 20260819340000_project_financials.sql ==========
-- Project financials: expenses with required receipts, QuickBooks entry queue, accounting seat.

alter type public.seat_role add value if not exists 'accountant';

alter table public.invoices
  add column if not exists qb_status text not null default 'not_in_qb';

alter table public.payments
  alter column invoice_id drop not null;

alter table public.payments
  add column if not exists job_id uuid references public.jobs (id) on delete set null,
  add column if not exists receipt_url text not null default '',
  add column if not exists receipt_storage_path text,
  add column if not exists qb_status text not null default 'not_in_qb',
  add column if not exists created_by text not null default '';

create index if not exists payments_job_id_idx on public.payments (job_id);

create table if not exists public.expenses (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  number text not null,
  job_id uuid references public.jobs (id) on delete set null,
  vendor text not null default '',
  account text not null default 'materials',
  amount numeric(14, 2) not null default 0,
  incurred_at date not null default current_date,
  method text not null default 'credit_card',
  memo text not null default '',
  receipt_url text not null,
  receipt_storage_path text,
  qb_status text not null default 'not_in_qb',
  extracted_by_ai boolean not null default false,
  created_at timestamptz not null default now(),
  created_by text not null default ''
);

create unique index if not exists expenses_company_number_idx on public.expenses (company_id, number);
create index if not exists expenses_job_id_idx on public.expenses (job_id);
create index if not exists expenses_qb_status_idx on public.expenses (company_id, qb_status);

alter table public.expenses enable row level security;

drop policy if exists "company isolation" on public.expenses;
create policy "company isolation" on public.expenses
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

do $$
begin
  begin
    execute 'alter publication supabase_realtime add table public.expenses';
  exception
    when duplicate_object then null;
  end;
end $$;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'receipts',
  'receipts',
  true,
  10485760,
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'application/pdf']
)
on conflict (id) do nothing;

drop policy if exists "public read receipts" on storage.objects;
create policy "public read receipts"
on storage.objects for select
to public
using (bucket_id = 'receipts');

drop policy if exists "company receipt files" on storage.objects;
create policy "company receipt files"
on storage.objects for all to authenticated
using (
  bucket_id = 'receipts'
  and (storage.foldername(name))[1] = public.current_company_id()::text
)
with check (
  bucket_id = 'receipts'
  and (storage.foldername(name))[1] = public.current_company_id()::text
);

-- ========== 20260819350000_estimate_second_signer.sql ==========
-- Optional second homeowner on an estimate. Both must sign before the
-- proposal is accepted, the lead is awarded, and a job is opened.

alter table public.estimates
  add column if not exists second_contact_id uuid references public.contacts (id) on delete set null;

alter table public.estimates
  add column if not exists second_accepted_at timestamptz;

alter table public.estimates
  drop constraint if exists estimates_second_contact_distinct;

alter table public.estimates
  add constraint estimates_second_contact_distinct
  check (second_contact_id is null or second_contact_id is distinct from contact_id);

create or replace function public.shared_estimate(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  est public.estimates%rowtype;
  company public.companies%rowtype;
  contact_name text;
  second_name text;
  customer_name text;
begin
  if p_token is null or length(trim(p_token)) < 6 then
    return null;
  end if;
  select * into est
  from public.estimates
  where share_token = trim(p_token)
  limit 1;
  if not found then
    return null;
  end if;
  if est.status = 'sent' then
    update public.estimates set status = 'viewed' where id = est.id;
    est.status := 'viewed';
  end if;
  select * into company from public.companies where id = est.company_id;
  select name into contact_name from public.contacts where id = est.contact_id;
  select name into second_name from public.contacts where id = est.second_contact_id;
  customer_name := coalesce(contact_name, 'Homeowner');
  if second_name is not null and second_name <> '' and second_name is distinct from contact_name then
    customer_name := customer_name || ' and ' || second_name;
  end if;
  return jsonb_build_object(
    'customer', customer_name,
    'primaryCustomer', coalesce(contact_name, 'Homeowner'),
    'secondCustomer', second_name,
    'company', jsonb_build_object(
      'name', coalesce(company.name, ''),
      'phone', coalesce(company.phone, ''),
      'email', coalesce(company.email, ''),
      'website', coalesce(company.website, ''),
      'street', coalesce(company.street, ''),
      'city', coalesce(company.city, ''),
      'state', coalesce(company.state, ''),
      'postalCode', coalesce(company.postal_code, ''),
      'licenseNumber', coalesce(company.license_number, '')
    ),
    'estimate', jsonb_build_object(
      'id', est.id,
      'number', est.number,
      'name', est.name,
      'clientId', est.client_id,
      'opportunityId', est.opportunity_id,
      'jobId', est.job_id,
      'contactId', est.contact_id,
      'secondContactId', est.second_contact_id,
      'status', est.status,
      'notes', '',
      'validUntil', est.valid_until,
      'sentAt', est.sent_at,
      'acceptedAt', est.accepted_at,
      'secondAcceptedAt', est.second_accepted_at,
      'createdAt', est.created_at,
      'taxRate', est.tax_rate,
      'discountKind', est.discount_kind,
      'discountValue', est.discount_value,
      'depositKind', est.deposit_kind,
      'depositValue', est.deposit_value,
      'intro', est.intro,
      'terms', est.terms,
      'street', est.street,
      'city', est.city,
      'state', est.state,
      'postalCode', est.postal_code,
      'shareToken', est.share_token
    ),
    'lines', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', line.id,
        'estimateId', line.estimate_id,
        'catalogItemId', line.catalog_item_id,
        'title', line.title,
        'description', line.description,
        'quantity', line.quantity,
        'unit', line.unit,
        'unitCost', line.unit_cost,
        'sortOrder', line.sort_order,
        'groupName', line.group_name,
        'optional', line.optional,
        'selected', line.selected,
        'taxable', line.taxable
      ) order by line.sort_order)
      from public.estimate_lines line
      where line.estimate_id = est.id
    ), '[]'::jsonb)
  );
end;
$$;

drop function if exists public.sign_shared_estimate(text);
drop function if exists public.sign_shared_estimate(text, text);

create function public.sign_shared_estimate(p_token text, p_signer text default 'primary')
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  est public.estimates%rowtype;
  opp public.opportunities%rowtype;
  job_id uuid;
  v_total numeric(14, 2);
  v_subtotal numeric(14, 2);
  v_discount numeric(14, 2);
  v_taxable numeric(14, 2);
  v_code text;
  v_signer text;
  v_needs_second boolean;
  v_fully_signed boolean;
begin
  if p_token is null or length(trim(p_token)) < 6 then
    return null;
  end if;

  v_signer := lower(coalesce(nullif(trim(p_signer), ''), 'primary'));
  if v_signer not in ('primary', 'second') then
    raise exception 'Invalid signer';
  end if;

  select * into est
  from public.estimates
  where share_token = trim(p_token)
  limit 1;
  if not found then
    return null;
  end if;

  if est.status = 'declined' then
    raise exception 'This proposal was declined.';
  end if;

  if est.status = 'accepted' then
    return public.shared_estimate(trim(p_token));
  end if;

  v_needs_second := est.second_contact_id is not null;

  if v_signer = 'second' and not v_needs_second then
    raise exception 'This proposal does not have a second homeowner.';
  end if;

  if v_signer = 'primary' then
    if est.accepted_at is null then
      update public.estimates
      set accepted_at = now()
      where id = est.id
      returning * into est;
    end if;
  else
    if est.second_accepted_at is null then
      update public.estimates
      set second_accepted_at = now()
      where id = est.id
      returning * into est;
    end if;
  end if;

  v_fully_signed := est.accepted_at is not null
    and (not v_needs_second or est.second_accepted_at is not null);

  if not v_fully_signed then
    return public.shared_estimate(trim(p_token));
  end if;

  select coalesce(sum(line.quantity * line.unit_cost), 0) into v_subtotal
  from public.estimate_lines line
  where line.estimate_id = est.id
    and (coalesce(line.optional, false) = false or coalesce(line.selected, true) = true);

  if coalesce(est.discount_kind, 'percent') = 'percent' then
    v_discount := round(v_subtotal * coalesce(est.discount_value, 0) / 100, 2);
  else
    v_discount := least(v_subtotal, coalesce(est.discount_value, 0));
  end if;
  v_discount := coalesce(v_discount, 0);

  select coalesce(sum(line.quantity * line.unit_cost), 0) into v_taxable
  from public.estimate_lines line
  where line.estimate_id = est.id
    and coalesce(line.taxable, true) = true
    and (coalesce(line.optional, false) = false or coalesce(line.selected, true) = true);

  v_total := greatest(0, v_subtotal - v_discount);
  if v_subtotal > 0 then
    v_total := v_total + round(
      greatest(0, v_taxable - v_discount * (v_taxable / v_subtotal)) * coalesce(est.tax_rate, 0) / 100,
      2
    );
  end if;

  update public.estimates
  set status = 'accepted', accepted_at = coalesce(accepted_at, now())
  where id = est.id
  returning * into est;

  if est.opportunity_id is null then
    insert into public.opportunities (
      company_id,
      name,
      client_id,
      primary_contact_id,
      stage,
      value,
      location,
      project_type,
      delivery_method,
      estimator,
      win_probability,
      next_step,
      code
    ) values (
      est.company_id,
      est.name,
      est.client_id,
      est.contact_id,
      'awarded',
      v_total,
      trim(both ', ' from concat_ws(', ', nullif(est.street, ''), nullif(est.city, ''))),
      'restoration',
      'fixed_price',
      '',
      100,
      'Job sold. Start precon.',
      est.number
    )
    returning * into opp;

    update public.estimates
    set opportunity_id = opp.id
    where id = est.id
    returning * into est;
  else
    update public.opportunities
    set
      stage = 'awarded',
      win_probability = 100,
      value = v_total,
      next_step = 'Job sold. Start precon.'
    where id = est.opportunity_id
    returning * into opp;
  end if;

  select j.id into job_id
  from public.jobs j
  where j.opportunity_id = opp.id
  limit 1;

  if job_id is null then
    v_code := coalesce(nullif(opp.code, ''), est.number);
    insert into public.jobs (
      company_id,
      opportunity_id,
      name,
      client_id,
      primary_contact_id,
      status,
      contract_value,
      start_date,
      location,
      project_manager,
      superintendent,
      owner_staff_id,
      code
    ) values (
      est.company_id,
      opp.id,
      opp.name,
      opp.client_id,
      opp.primary_contact_id,
      'precon',
      v_total,
      current_date,
      opp.location,
      coalesce(opp.estimator, ''),
      '',
      opp.owner_staff_id,
      v_code
    )
    returning id into job_id;
  end if;

  if job_id is not null then
    update public.estimates set job_id = job_id where id = est.id;
  end if;

  return public.shared_estimate(trim(p_token));
end;
$$;

revoke all on function public.sign_shared_estimate(text, text) from public;
grant execute on function public.sign_shared_estimate(text, text) to anon, authenticated;
grant execute on function public.shared_estimate(text) to anon, authenticated;

-- ========== 20260819360000_estimate_owner_signature.sql ==========
-- When a proposal is sent, the project owner's signature is applied so
-- the homeowner's signature makes a two-party agreement.

alter table public.estimates
  add column if not exists owner_signed_at timestamptz;

alter table public.estimates
  add column if not exists owner_signed_name text not null default '';

update public.estimates e
set
  owner_signed_at = coalesce(e.owner_signed_at, e.sent_at),
  owner_signed_name = coalesce(nullif(e.owner_signed_name, ''), (
    select tm.name
    from public.jobs j
    join public.team_members tm on tm.id = j.owner_staff_id
    where j.id = e.job_id
    limit 1
  ), (
    select tm.name
    from public.opportunities o
    join public.team_members tm on tm.id = o.owner_staff_id
    where o.id = e.opportunity_id
    limit 1
  ), (
    select c.name
    from public.companies c
    where c.id = e.company_id
  ), '')
where e.status in ('sent', 'viewed', 'accepted')
  and e.sent_at is not null;

create or replace function public.shared_estimate(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  est public.estimates%rowtype;
  company public.companies%rowtype;
  contact_name text;
  second_name text;
  customer_name text;
begin
  if p_token is null or length(trim(p_token)) < 6 then
    return null;
  end if;
  select * into est
  from public.estimates
  where share_token = trim(p_token)
  limit 1;
  if not found then
    return null;
  end if;
  if est.status = 'sent' then
    update public.estimates set status = 'viewed' where id = est.id;
    est.status := 'viewed';
  end if;
  select * into company from public.companies where id = est.company_id;
  select name into contact_name from public.contacts where id = est.contact_id;
  select name into second_name from public.contacts where id = est.second_contact_id;
  customer_name := coalesce(contact_name, 'Homeowner');
  if second_name is not null and second_name <> '' and second_name is distinct from contact_name then
    customer_name := customer_name || ' and ' || second_name;
  end if;
  return jsonb_build_object(
    'customer', customer_name,
    'primaryCustomer', coalesce(contact_name, 'Homeowner'),
    'secondCustomer', second_name,
    'company', jsonb_build_object(
      'name', coalesce(company.name, ''),
      'phone', coalesce(company.phone, ''),
      'email', coalesce(company.email, ''),
      'website', coalesce(company.website, ''),
      'street', coalesce(company.street, ''),
      'city', coalesce(company.city, ''),
      'state', coalesce(company.state, ''),
      'postalCode', coalesce(company.postal_code, ''),
      'licenseNumber', coalesce(company.license_number, '')
    ),
    'estimate', jsonb_build_object(
      'id', est.id,
      'number', est.number,
      'name', est.name,
      'clientId', est.client_id,
      'opportunityId', est.opportunity_id,
      'jobId', est.job_id,
      'contactId', est.contact_id,
      'secondContactId', est.second_contact_id,
      'status', est.status,
      'notes', '',
      'validUntil', est.valid_until,
      'sentAt', est.sent_at,
      'acceptedAt', est.accepted_at,
      'secondAcceptedAt', est.second_accepted_at,
      'ownerSignedAt', est.owner_signed_at,
      'ownerSignedName', est.owner_signed_name,
      'createdAt', est.created_at,
      'taxRate', est.tax_rate,
      'discountKind', est.discount_kind,
      'discountValue', est.discount_value,
      'depositKind', est.deposit_kind,
      'depositValue', est.deposit_value,
      'intro', est.intro,
      'terms', est.terms,
      'street', est.street,
      'city', est.city,
      'state', est.state,
      'postalCode', est.postal_code,
      'shareToken', est.share_token
    ),
    'lines', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', line.id,
        'estimateId', line.estimate_id,
        'catalogItemId', line.catalog_item_id,
        'title', line.title,
        'description', line.description,
        'quantity', line.quantity,
        'unit', line.unit,
        'unitCost', line.unit_cost,
        'sortOrder', line.sort_order,
        'groupName', line.group_name,
        'optional', line.optional,
        'selected', line.selected,
        'taxable', line.taxable
      ) order by line.sort_order)
      from public.estimate_lines line
      where line.estimate_id = est.id
    ), '[]'::jsonb)
  );
end;
$$;

grant execute on function public.shared_estimate(text) to anon, authenticated;

-- ========== 20260820120000_opportunity_originator.sql ==========
-- Who sourced the lead stays on the record when it is assigned to production.

alter table public.opportunities
  add column if not exists originator_staff_id uuid references public.team_members (id) on delete set null;

update public.opportunities
set originator_staff_id = owner_staff_id
where originator_staff_id is null
  and owner_staff_id is not null;

create index if not exists opportunities_originator_staff_id_idx
  on public.opportunities (originator_staff_id);

-- ========== 20260820200000_account_management.sql ==========
-- Account management: invite teammates into an existing company, lock, and restrict.
-- Safe to re-run after a failed attempt.

alter table public.team_members
  add column if not exists email text not null default '',
  add column if not exists locked boolean not null default false,
  add column if not exists restricted boolean not null default false,
  add column if not exists invite_expires_at timestamptz;

create unique index if not exists team_members_company_email_idx
  on public.team_members (company_id, lower(email))
  where email <> '';

create table if not exists public.account_invites (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  staff_id uuid not null references public.team_members (id) on delete cascade,
  email text not null,
  token text not null unique,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id) on delete set null,
  used_at timestamptz
);

create index if not exists account_invites_company_id_idx on public.account_invites (company_id);
create index if not exists account_invites_token_idx on public.account_invites (token);

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'account_invites_staff_id_key'
  ) then
    alter table public.account_invites
      add constraint account_invites_staff_id_key unique (staff_id);
  end if;
end $$;

alter table public.profiles
  add column if not exists staff_id uuid references public.team_members (id) on delete set null;

create or replace function public.current_is_company_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (
      select p.role = 'company_admin'
        and coalesce(tm.locked, false) = false
        and coalesce(tm.restricted, false) = false
      from public.profiles p
      left join public.team_members tm on tm.id = p.staff_id
      where p.id = auth.uid()
    ),
    false
  )
$$;

revoke all on function public.current_is_company_admin() from public;
grant execute on function public.current_is_company_admin() to authenticated;

alter table public.account_invites enable row level security;

drop policy if exists "admin manage invites" on public.account_invites;
create policy "admin manage invites" on public.account_invites
  for all to authenticated
  using (company_id = public.current_company_id() and public.current_is_company_admin())
  with check (company_id = public.current_company_id() and public.current_is_company_admin());

drop policy if exists "admin update company profiles" on public.profiles;
create policy "admin update company profiles" on public.profiles
  for update to authenticated
  using (company_id = public.current_company_id() and public.current_is_company_admin())
  with check (company_id = public.current_company_id() and public.current_is_company_admin());

drop policy if exists "admin delete company profiles" on public.profiles;
create policy "admin delete company profiles" on public.profiles
  for delete to authenticated
  using (
    company_id = public.current_company_id()
    and public.current_is_company_admin()
    and id is distinct from auth.uid()
  );

drop policy if exists "company isolation" on public.team_members;
drop policy if exists "read company seats" on public.team_members;
drop policy if exists "admin write seats" on public.team_members;
drop policy if exists "admin update seats" on public.team_members;
drop policy if exists "admin delete seats" on public.team_members;

drop policy if exists "read company seats" on public.team_members;
create policy "read company seats" on public.team_members
  for select to authenticated
  using (company_id = public.current_company_id());

drop policy if exists "admin write seats" on public.team_members;
create policy "admin write seats" on public.team_members
  for insert to authenticated
  with check (company_id = public.current_company_id() and public.current_is_company_admin());

drop policy if exists "admin update seats" on public.team_members;
create policy "admin update seats" on public.team_members
  for update to authenticated
  using (company_id = public.current_company_id() and public.current_is_company_admin())
  with check (company_id = public.current_company_id() and public.current_is_company_admin());

drop policy if exists "admin delete seats" on public.team_members;
create policy "admin delete seats" on public.team_members
  for delete to authenticated
  using (company_id = public.current_company_id() and public.current_is_company_admin());

drop function if exists public.invite_preview(text);

create or replace function public.invite_preview(p_token text)
returns table (
  company_id uuid,
  company_name text,
  seat_name text,
  seat_title text,
  seat_role public.seat_role,
  email text,
  expires_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  return query
  select
    c.id,
    c.name,
    tm.name,
    tm.title,
    tm.role,
    i.email,
    i.expires_at
  from public.account_invites i
  join public.team_members tm on tm.id = i.staff_id
  join public.companies c on c.id = i.company_id
  where i.token = p_token
    and i.used_at is null
    and i.expires_at > now()
    and tm.locked = false
  limit 1;
end;
$$;

revoke all on function public.invite_preview(text) from public;
grant execute on function public.invite_preview(text) to anon, authenticated;

create or replace function public.claim_invite(p_token text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  user_email text;
  invite_company uuid;
  invite_staff uuid;
  invite_email text;
  invite_role public.seat_role;
  seat_title text;
  full_name text;
  v_initials text;
begin
  if uid is null then
    raise exception 'Sign in to accept this invite.';
  end if;

  select u.email, coalesce(nullif(trim(u.raw_user_meta_data->>'full_name'), ''), split_part(u.email, '@', 1))
    into user_email, full_name
  from auth.users u
  where u.id = uid;

  update public.account_invites
  set used_at = now()
  where token = p_token
    and used_at is null
    and expires_at > now()
  returning company_id, staff_id, email
    into invite_company, invite_staff, invite_email;

  if invite_company is null then
    raise exception 'That invite is missing, already used, or expired.';
  end if;

  select tm.role, tm.title
    into invite_role, seat_title
  from public.team_members tm
  where tm.id = invite_staff
    and tm.locked = false;

  if invite_role is null then
    update public.account_invites
    set used_at = null
    where token = p_token and staff_id = invite_staff;
    raise exception 'That invite is missing, already used, or expired.';
  end if;

  if lower(invite_email) is distinct from lower(coalesce(user_email, '')) then
    update public.account_invites
    set used_at = null
    where token = p_token and staff_id = invite_staff;
    raise exception 'Sign in with the email this invite was sent to.';
  end if;

  v_initials := upper(left(regexp_replace(full_name, '\s+', ' ', 'g'), 1))
    || coalesce(upper(left(split_part(full_name, ' ', 2), 1)), '');

  insert into public.profiles (id, company_id, full_name, title, initials, role, staff_id)
  values (uid, invite_company, full_name, seat_title, v_initials, invite_role, invite_staff)
  on conflict (id) do update
    set company_id = excluded.company_id,
        full_name = excluded.full_name,
        title = excluded.title,
        initials = excluded.initials,
        role = excluded.role,
        staff_id = excluded.staff_id;

  update public.team_members
  set
    name = full_name,
    title = seat_title,
    initials = v_initials,
    email = coalesce(user_email, email),
    invite_expires_at = null,
    locked = false
  where id = invite_staff;

  delete from public.account_invites where staff_id = invite_staff;
  return invite_company;
end;
$$;

revoke all on function public.claim_invite(text) from public;
grant execute on function public.claim_invite(text) to authenticated;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  new_company_id uuid;
  new_staff_id uuid;
  full_name text;
  title text;
  company_name text;
  v_initials text;
  invite_token text;
  invite_company uuid;
  invite_staff uuid;
  invite_email text;
  invite_role public.seat_role;
begin
  -- Auth runs this as supabase_auth_admin. Turn off RLS so the invite row is visible.
  begin
    perform set_config('row_security', 'off', true);
  exception
    when others then null;
  end;

  full_name := coalesce(nullif(trim(new.raw_user_meta_data->>'full_name'), ''), split_part(coalesce(new.email, ''), '@', 1));
  title := coalesce(nullif(trim(new.raw_user_meta_data->>'title'), ''), 'Company admin');
  company_name := coalesce(nullif(trim(new.raw_user_meta_data->>'company'), ''), 'Truss');
  v_initials := upper(left(regexp_replace(full_name, '\s+', ' ', 'g'), 1))
    || coalesce(upper(left(split_part(full_name, ' ', 2), 1)), '');
  invite_token := nullif(trim(coalesce(
    new.raw_user_meta_data->>'invite_token',
    new.raw_user_meta_data->>'inviteToken',
    ''
  )), '');

  if invite_token is not null then
    select i.company_id, i.staff_id, i.email, tm.role
      into invite_company, invite_staff, invite_email, invite_role
    from public.account_invites i
    join public.team_members tm on tm.id = i.staff_id
    where i.token = invite_token
      and i.used_at is null
      and i.expires_at > now()
      and coalesce(tm.locked, false) = false;

    -- Do not RAISE here: GoTrue turns any exception into "Database error saving new user"
    -- and rolls back the Auth user. If the invite is missing or the email does not match,
    -- fall through and open a company; the signup page will call claim_invite next.
    if invite_company is not null
       and (
         nullif(trim(invite_email), '') is null
         or lower(trim(invite_email)) = lower(trim(coalesce(new.email, '')))
       ) then
    insert into public.profiles (id, company_id, full_name, title, initials, role, staff_id)
    values (
      new.id,
      invite_company,
      full_name,
      coalesce(nullif(trim(new.raw_user_meta_data->>'title'), ''), title),
      v_initials,
      invite_role,
      invite_staff
    )
    on conflict (id) do update
      set company_id = excluded.company_id,
          full_name = excluded.full_name,
          title = excluded.title,
          initials = excluded.initials,
          role = excluded.role,
          staff_id = excluded.staff_id;

    update public.team_members
    set
      name = full_name,
      title = coalesce(nullif(trim(new.raw_user_meta_data->>'title'), ''), title),
      initials = v_initials,
      email = coalesce(new.email, email),
      invite_expires_at = null,
      locked = false
    where id = invite_staff;

    delete from public.account_invites where staff_id = invite_staff;
    return new;
    end if;
  end if;

  insert into public.companies (name)
  values (company_name)
  returning id into new_company_id;

  insert into public.team_members (company_id, name, title, role, initials, email)
  values (new_company_id, full_name, title, 'company_admin', v_initials, coalesce(new.email, ''))
  returning id into new_staff_id;

  insert into public.profiles (id, company_id, full_name, title, initials, role, staff_id)
  values (
    new.id,
    new_company_id,
    full_name,
    title,
    v_initials,
    'company_admin',
    new_staff_id
  )
  on conflict (id) do update
    set company_id = excluded.company_id,
        full_name = excluded.full_name,
        title = excluded.title,
        initials = excluded.initials,
        role = excluded.role,
        staff_id = excluded.staff_id;

  return new;
exception
  when others then
    return new;
end;
$$;

alter function public.handle_new_user() owner to postgres;
alter function public.handle_new_user() reset row_security;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'supabase_auth_admin') then
    grant usage on schema public to supabase_auth_admin;
    grant select, insert, update, delete on public.companies, public.profiles, public.team_members to supabase_auth_admin;
    grant select, insert, update, delete on public.account_invites to supabase_auth_admin;
    grant execute on function public.handle_new_user() to supabase_auth_admin;
  end if;
exception
  when undefined_table then null;
end $$;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'supabase_auth_admin') then
    execute 'drop policy if exists "auth admin invites" on public.account_invites';
    execute $p$create policy "auth admin invites" on public.account_invites
      for all to supabase_auth_admin using (true) with check (true)$p$;
    execute 'drop policy if exists "auth admin profiles" on public.profiles';
    execute $p$create policy "auth admin profiles" on public.profiles
      for all to supabase_auth_admin using (true) with check (true)$p$;
    execute 'drop policy if exists "auth admin seats" on public.team_members';
    execute $p$create policy "auth admin seats" on public.team_members
      for all to supabase_auth_admin using (true) with check (true)$p$;
    execute 'drop policy if exists "auth admin companies" on public.companies';
    execute $p$create policy "auth admin companies" on public.companies
      for all to supabase_auth_admin using (true) with check (true)$p$;
  end if;
exception
  when undefined_table then null;
end $$;

do $$
begin
  execute 'alter publication supabase_realtime add table public.account_invites';
exception
  when duplicate_object then null;
end $$;

-- ========== 20260821010000_invite_signup.sql ==========
-- Safe to re-run. Unblocks invite signup ("Database error saving new user").
-- SET row_security = off on handle_new_user aborts Auth when the function is
-- still owned by supabase_auth_admin (CREATE OR REPLACE does not change owner).
-- Strip that setting and take ownership before recreating anything else.

do $$
begin
  if to_regprocedure('public.handle_new_user()') is not null then
    execute 'alter function public.handle_new_user() reset row_security';
    execute 'alter function public.handle_new_user() owner to postgres';
  end if;
  if to_regprocedure('public.provision_auth_user(uuid, text, jsonb)') is not null then
    execute 'alter function public.provision_auth_user(uuid, text, jsonb) reset row_security';
    execute 'alter function public.provision_auth_user(uuid, text, jsonb) owner to postgres';
  end if;
  if to_regprocedure('public.claim_invite(text)') is not null then
    execute 'alter function public.claim_invite(text) reset row_security';
    execute 'alter function public.claim_invite(text) owner to postgres';
  end if;
  if to_regprocedure('public.invite_preview(text)') is not null then
    execute 'alter function public.invite_preview(text) reset row_security';
    execute 'alter function public.invite_preview(text) owner to postgres';
  end if;
end $$;

create or replace function public.provision_auth_user(
  p_id uuid,
  p_email text,
  p_meta jsonb
)
returns void
language plpgsql
security definer
set search_path = public
as $$
#variable_conflict use_variable
declare
  new_company_id uuid;
  new_staff_id uuid;
  v_full_name text;
  v_title text;
  v_company_name text;
  v_initials text;
  invite_token text;
  invite_company uuid;
  invite_staff uuid;
  invite_email text;
  invite_role public.seat_role;
  old_company uuid;
begin
  begin
    perform set_config('row_security', 'off', true);
  exception
    when others then null;
  end;

  v_full_name := coalesce(
    nullif(trim(coalesce(p_meta->>'full_name', '')), ''),
    split_part(coalesce(p_email, ''), '@', 1),
    'Owner'
  );
  v_title := coalesce(nullif(trim(coalesce(p_meta->>'title', '')), ''), 'Company admin');
  v_company_name := coalesce(nullif(trim(coalesce(p_meta->>'company', '')), ''), 'Truss');
  v_initials := upper(left(regexp_replace(v_full_name, '\s+', ' ', 'g'), 1))
    || coalesce(upper(left(split_part(v_full_name, ' ', 2), 1)), '');
  invite_token := nullif(trim(coalesce(
    p_meta->>'invite_token',
    p_meta->>'inviteToken',
    ''
  )), '');

  if invite_token is not null then
    select i.company_id, i.staff_id, i.email, tm.role
      into invite_company, invite_staff, invite_email, invite_role
    from public.account_invites i
    join public.team_members tm on tm.id = i.staff_id
    where i.token = invite_token
      and i.used_at is null
      and i.expires_at > now()
      and coalesce(tm.locked, false) = false;

    if invite_company is not null
       and (
         nullif(trim(coalesce(invite_email, '')), '') is null
         or lower(trim(invite_email)) = lower(trim(coalesce(p_email, '')))
       ) then
      insert into public.profiles (id, company_id, full_name, title, initials, role, staff_id)
      values (
        p_id,
        invite_company,
        v_full_name,
        v_title,
        v_initials,
        invite_role,
        invite_staff
      )
      on conflict (id) do update
        set company_id = excluded.company_id,
            full_name = excluded.full_name,
            title = excluded.title,
            initials = excluded.initials,
            role = excluded.role,
            staff_id = excluded.staff_id;

      update public.team_members tm
      set
        name = v_full_name,
        title = v_title,
        initials = v_initials,
        email = coalesce(p_email, tm.email),
        invite_expires_at = null,
        locked = false
      where tm.id = invite_staff;

      delete from public.account_invites where staff_id = invite_staff;
      return;
    end if;
  end if;

  select company_id into old_company
  from public.profiles
  where id = p_id;

  if old_company is not null then
    return;
  end if;

  insert into public.companies (name)
  values (v_company_name)
  returning id into new_company_id;

  insert into public.team_members (company_id, name, title, role, initials, email)
  values (new_company_id, v_full_name, v_title, 'company_admin', v_initials, coalesce(p_email, ''))
  returning id into new_staff_id;

  insert into public.profiles (id, company_id, full_name, title, initials, role, staff_id)
  values (
    p_id,
    new_company_id,
    v_full_name,
    v_title,
    v_initials,
    'company_admin',
    new_staff_id
  )
  on conflict (id) do update
    set company_id = excluded.company_id,
        full_name = excluded.full_name,
        title = excluded.title,
        initials = excluded.initials,
        role = excluded.role,
        staff_id = excluded.staff_id;
end;
$$;

alter function public.provision_auth_user(uuid, text, jsonb) owner to postgres;
alter function public.provision_auth_user(uuid, text, jsonb) reset row_security;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  begin
    perform public.provision_auth_user(new.id, new.email, new.raw_user_meta_data);
  exception
    when others then null;
  end;
  return new;
end;
$$;

alter function public.handle_new_user() owner to postgres;
alter function public.handle_new_user() reset row_security;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.claim_invite(p_token text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
#variable_conflict use_variable
declare
  uid uuid := auth.uid();
  user_email text;
  invite_company uuid;
  invite_staff uuid;
  invite_email text;
  invite_role public.seat_role;
  seat_title text;
  v_full_name text;
  v_initials text;
  old_company uuid;
begin
  begin
    perform set_config('row_security', 'off', true);
  exception
    when others then null;
  end;

  if uid is null then
    raise exception 'Sign in to accept this invite.';
  end if;

  select u.email,
         coalesce(nullif(trim(u.raw_user_meta_data->>'full_name'), ''), split_part(u.email, '@', 1))
    into user_email, v_full_name
  from auth.users u
  where u.id = uid;

  update public.account_invites
  set used_at = now()
  where token = p_token
    and used_at is null
    and expires_at > now()
  returning company_id, staff_id, email
    into invite_company, invite_staff, invite_email;

  if invite_company is null then
    raise exception 'That invite is missing, already used, or expired.';
  end if;

  select tm.role, tm.title
    into invite_role, seat_title
  from public.team_members tm
  where tm.id = invite_staff
    and coalesce(tm.locked, false) = false;

  if invite_role is null then
    update public.account_invites
    set used_at = null
    where token = p_token and staff_id = invite_staff;
    raise exception 'That invite is missing, already used, or expired.';
  end if;

  if nullif(trim(coalesce(invite_email, '')), '') is not null
     and lower(trim(invite_email)) is distinct from lower(trim(coalesce(user_email, ''))) then
    update public.account_invites
    set used_at = null
    where token = p_token and staff_id = invite_staff;
    raise exception 'Sign in with the email this invite was sent to.';
  end if;

  select company_id into old_company
  from public.profiles
  where id = uid;

  v_initials := upper(left(regexp_replace(v_full_name, '\s+', ' ', 'g'), 1))
    || coalesce(upper(left(split_part(v_full_name, ' ', 2), 1)), '');

  insert into public.profiles (id, company_id, full_name, title, initials, role, staff_id)
  select uid, invite_company, v_full_name, seat_title, v_initials, invite_role, invite_staff
  on conflict (id) do update
    set company_id = excluded.company_id,
        full_name = excluded.full_name,
        title = excluded.title,
        initials = excluded.initials,
        role = excluded.role,
        staff_id = excluded.staff_id;

  update public.team_members tm
  set
    name = v_full_name,
    title = seat_title,
    initials = v_initials,
    email = coalesce(user_email, tm.email),
    invite_expires_at = null,
    locked = false
  where tm.id = invite_staff;

  delete from public.account_invites where staff_id = invite_staff;

  if old_company is not null
     and old_company is distinct from invite_company
     and not exists (select 1 from public.profiles p where p.company_id = old_company)
     and not exists (select 1 from public.jobs j where j.company_id = old_company)
     and not exists (select 1 from public.contacts c where c.company_id = old_company)
     and not exists (select 1 from public.opportunities o where o.company_id = old_company) then
    begin
      delete from public.team_members where company_id = old_company;
      delete from public.companies where id = old_company;
    exception
      when others then null;
    end;
  end if;

  return invite_company;
end;
$$;

alter function public.claim_invite(text) owner to postgres;
alter function public.claim_invite(text) reset row_security;

drop function if exists public.invite_preview(text);

create or replace function public.invite_preview(p_token text)
returns table (
  company_id uuid,
  company_name text,
  seat_name text,
  seat_title text,
  seat_role public.seat_role,
  email text,
  expires_at timestamptz
)
language sql
stable
security definer
set search_path = public
as $$
  select
    c.id as company_id,
    c.name as company_name,
    tm.name as seat_name,
    tm.title as seat_title,
    tm.role as seat_role,
    i.email,
    i.expires_at
  from public.account_invites i
  join public.team_members tm on tm.id = i.staff_id
  join public.companies c on c.id = i.company_id
  where i.token = p_token
    and i.used_at is null
    and i.expires_at > now()
    and coalesce(tm.locked, false) = false
  limit 1;
$$;

alter function public.invite_preview(text) owner to postgres;

revoke all on function public.provision_auth_user(uuid, text, jsonb) from public;
revoke all on function public.claim_invite(text) from public;
revoke all on function public.invite_preview(text) from public;

do $$
begin
  grant execute on function public.provision_auth_user(uuid, text, jsonb) to postgres;
  grant execute on function public.handle_new_user() to postgres;
  grant execute on function public.claim_invite(text) to authenticated;
  grant execute on function public.invite_preview(text) to anon, authenticated;
  if exists (select 1 from pg_roles where rolname = 'supabase_auth_admin') then
    grant usage on schema public to supabase_auth_admin;
    grant select, insert, update, delete on public.companies, public.profiles, public.team_members, public.account_invites to supabase_auth_admin;
    grant execute on function public.provision_auth_user(uuid, text, jsonb) to supabase_auth_admin;
    grant execute on function public.handle_new_user() to supabase_auth_admin;
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.provision_auth_user(uuid, text, jsonb) to service_role;
    grant execute on function public.handle_new_user() to service_role;
  end if;
end $$;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'supabase_auth_admin') then
    execute 'drop policy if exists "auth admin invites" on public.account_invites';
    execute $p$create policy "auth admin invites" on public.account_invites
      for all to supabase_auth_admin using (true) with check (true)$p$;
    execute 'drop policy if exists "auth admin profiles" on public.profiles';
    execute $p$create policy "auth admin profiles" on public.profiles
      for all to supabase_auth_admin using (true) with check (true)$p$;
    execute 'drop policy if exists "auth admin seats" on public.team_members';
    execute $p$create policy "auth admin seats" on public.team_members
      for all to supabase_auth_admin using (true) with check (true)$p$;
    execute 'drop policy if exists "auth admin companies" on public.companies';
    execute $p$create policy "auth admin companies" on public.companies
      for all to supabase_auth_admin using (true) with check (true)$p$;
  end if;
end $$;

-- ========== 20260821140000_photo_reports.sql ==========
-- Photo reports: cover, photo grid, and text pages stored as JSON on the job.

create table if not exists public.photo_reports (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  job_id uuid not null references public.jobs (id) on delete cascade,
  title text not null default '',
  pages jsonb not null default '[]'::jsonb,
  created_by text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists photo_reports_job_id_idx on public.photo_reports (job_id);
create index if not exists photo_reports_company_id_idx on public.photo_reports (company_id);

alter table public.photo_reports enable row level security;

drop policy if exists "company isolation" on public.photo_reports;
create policy "company isolation" on public.photo_reports
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

-- ========== 20260821160000_job_market.sql ==========
-- Residential vs commercial on leads and jobs. Residential estimates are not taxed.

alter table public.opportunities
  add column if not exists market text not null default 'residential';

alter table public.jobs
  add column if not exists market text not null default 'residential';

update public.opportunities
set market = 'commercial'
where project_type in (
  'commercial',
  'multifamily',
  'healthcare',
  'education',
  'industrial',
  'hospitality',
  'civic',
  'tenant_improvement'
);

update public.jobs j
set market = o.market
from public.opportunities o
where j.opportunity_id = o.id;

update public.jobs
set market = 'commercial'
where project_type in (
  'commercial',
  'multifamily',
  'healthcare',
  'education',
  'industrial',
  'hospitality',
  'civic',
  'tenant_improvement'
);

-- ========== 20260821170000_residential_share_tax.sql ==========
-- Residential estimates never collect tax, including anonymous share links.

update public.estimates e
set tax_rate = 0
where e.tax_rate <> 0
  and coalesce(
    (select j.market from public.jobs j where j.id = e.job_id),
    (select o.market from public.opportunities o where o.id = e.opportunity_id),
    'residential'
  ) <> 'commercial';

create or replace function public.shared_estimate(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  est public.estimates%rowtype;
  company public.companies%rowtype;
  contact_name text;
  work_market text;
begin
  if p_token is null or length(trim(p_token)) < 6 then
    return null;
  end if;
  select * into est
  from public.estimates
  where share_token = trim(p_token)
  limit 1;
  if not found then
    return null;
  end if;
  if est.status = 'sent' then
    update public.estimates set status = 'viewed' where id = est.id;
    est.status := 'viewed';
  end if;
  select * into company from public.companies where id = est.company_id;
  select name into contact_name from public.contacts where id = est.contact_id;
  select coalesce(
    (select nullif(j.market, '') from public.jobs j where j.id = est.job_id),
    (select nullif(o.market, '') from public.opportunities o where o.id = est.opportunity_id),
    'residential'
  ) into work_market;
  return jsonb_build_object(
    'customer', coalesce(contact_name, 'Homeowner'),
    'market', work_market,
    'company', jsonb_build_object(
      'name', coalesce(company.name, ''),
      'phone', coalesce(company.phone, ''),
      'email', coalesce(company.email, ''),
      'website', coalesce(company.website, ''),
      'street', coalesce(company.street, ''),
      'city', coalesce(company.city, ''),
      'state', coalesce(company.state, ''),
      'postalCode', coalesce(company.postal_code, ''),
      'licenseNumber', coalesce(company.license_number, '')
    ),
    'estimate', jsonb_build_object(
      'id', est.id,
      'number', est.number,
      'name', est.name,
      'clientId', est.client_id,
      'opportunityId', est.opportunity_id,
      'jobId', est.job_id,
      'contactId', est.contact_id,
      'status', est.status,
      'notes', '',
      'validUntil', est.valid_until,
      'sentAt', est.sent_at,
      'acceptedAt', est.accepted_at,
      'createdAt', est.created_at,
      'taxRate', case when work_market = 'commercial' then est.tax_rate else 0 end,
      'discountKind', est.discount_kind,
      'discountValue', est.discount_value,
      'depositKind', est.deposit_kind,
      'depositValue', est.deposit_value,
      'intro', est.intro,
      'terms', est.terms,
      'street', est.street,
      'city', est.city,
      'state', est.state,
      'postalCode', est.postal_code,
      'shareToken', est.share_token
    ),
    'lines', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', line.id,
        'estimateId', line.estimate_id,
        'catalogItemId', line.catalog_item_id,
        'title', line.title,
        'description', line.description,
        'quantity', line.quantity,
        'unit', line.unit,
        'unitCost', line.unit_cost,
        'sortOrder', line.sort_order,
        'groupName', line.group_name,
        'optional', line.optional,
        'selected', line.selected,
        'taxable', line.taxable
      ) order by line.sort_order)
      from public.estimate_lines line
      where line.estimate_id = est.id
    ), '[]'::jsonb)
  );
end;
$$;

-- ========== 20260821180000_company_logo.sql ==========
-- Company logo on estimates, invoices, photo reports, and client share links.

alter table public.companies
  add column if not exists logo_url text not null default '',
  add column if not exists logo_storage_path text not null default '';

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'company-assets',
  'company-assets',
  true,
  2097152,
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif']
)
on conflict (id) do nothing;

drop policy if exists "public read company assets" on storage.objects;
create policy "public read company assets"
on storage.objects for select
to public
using (bucket_id = 'company-assets');

drop policy if exists "company asset files" on storage.objects;
create policy "company asset files"
on storage.objects for all to authenticated
using (
  bucket_id = 'company-assets'
  and (storage.foldername(name))[1] = public.current_company_id()::text
)
with check (
  bucket_id = 'company-assets'
  and (storage.foldername(name))[1] = public.current_company_id()::text
);

create or replace function public.shared_estimate(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  est public.estimates%rowtype;
  company public.companies%rowtype;
  contact_name text;
  work_market text;
begin
  if p_token is null or length(trim(p_token)) < 6 then
    return null;
  end if;
  select * into est
  from public.estimates
  where share_token = trim(p_token)
  limit 1;
  if not found then
    return null;
  end if;
  if est.status = 'sent' then
    update public.estimates set status = 'viewed' where id = est.id;
    est.status := 'viewed';
  end if;
  select * into company from public.companies where id = est.company_id;
  select name into contact_name from public.contacts where id = est.contact_id;
  select coalesce(
    (select nullif(j.market, '') from public.jobs j where j.id = est.job_id),
    (select nullif(o.market, '') from public.opportunities o where o.id = est.opportunity_id),
    'residential'
  ) into work_market;
  return jsonb_build_object(
    'customer', coalesce(contact_name, 'Homeowner'),
    'market', work_market,
    'company', jsonb_build_object(
      'name', coalesce(company.name, ''),
      'phone', coalesce(company.phone, ''),
      'email', coalesce(company.email, ''),
      'website', coalesce(company.website, ''),
      'street', coalesce(company.street, ''),
      'city', coalesce(company.city, ''),
      'state', coalesce(company.state, ''),
      'postalCode', coalesce(company.postal_code, ''),
      'licenseNumber', coalesce(company.license_number, ''),
      'logoUrl', coalesce(company.logo_url, '')
    ),
    'estimate', jsonb_build_object(
      'id', est.id,
      'number', est.number,
      'name', est.name,
      'clientId', est.client_id,
      'opportunityId', est.opportunity_id,
      'jobId', est.job_id,
      'contactId', est.contact_id,
      'status', est.status,
      'notes', '',
      'validUntil', est.valid_until,
      'sentAt', est.sent_at,
      'acceptedAt', est.accepted_at,
      'createdAt', est.created_at,
      'taxRate', case when work_market = 'commercial' then est.tax_rate else 0 end,
      'discountKind', est.discount_kind,
      'discountValue', est.discount_value,
      'depositKind', est.deposit_kind,
      'depositValue', est.deposit_value,
      'intro', est.intro,
      'terms', est.terms,
      'street', est.street,
      'city', est.city,
      'state', est.state,
      'postalCode', est.postal_code,
      'shareToken', est.share_token
    ),
    'lines', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', line.id,
        'estimateId', line.estimate_id,
        'catalogItemId', line.catalog_item_id,
        'title', line.title,
        'description', line.description,
        'quantity', line.quantity,
        'unit', line.unit,
        'unitCost', line.unit_cost,
        'sortOrder', line.sort_order,
        'groupName', line.group_name,
        'optional', line.optional,
        'selected', line.selected,
        'taxable', line.taxable
      ) order by line.sort_order)
      from public.estimate_lines line
      where line.estimate_id = est.id
    ), '[]'::jsonb)
  );
end;
$$;

create or replace function public.shared_invoice(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  inv public.invoices%rowtype;
  company public.companies%rowtype;
  contact_name text;
begin
  if p_token is null or length(trim(p_token)) < 6 then
    return null;
  end if;
  select * into inv
  from public.invoices
  where share_token = trim(p_token)
  limit 1;
  if not found then
    return null;
  end if;
  select * into company from public.companies where id = inv.company_id;
  select c.name into contact_name
  from public.jobs j
  join public.contacts c on c.id = j.primary_contact_id
  where j.id = inv.job_id;
  return jsonb_build_object(
    'customer', coalesce(contact_name, 'Homeowner'),
    'company', jsonb_build_object(
      'name', coalesce(company.name, ''),
      'phone', coalesce(company.phone, ''),
      'email', coalesce(company.email, ''),
      'website', coalesce(company.website, ''),
      'street', coalesce(company.street, ''),
      'city', coalesce(company.city, ''),
      'state', coalesce(company.state, ''),
      'postalCode', coalesce(company.postal_code, ''),
      'licenseNumber', coalesce(company.license_number, ''),
      'logoUrl', coalesce(company.logo_url, '')
    ),
    'invoice', jsonb_build_object(
      'id', inv.id,
      'number', inv.number,
      'name', inv.name,
      'clientId', inv.client_id,
      'jobId', inv.job_id,
      'estimateId', inv.estimate_id,
      'status', inv.status,
      'issuedAt', inv.issued_at,
      'dueAt', inv.due_at,
      'notes', '',
      'shareToken', inv.share_token
    ),
    'lines', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', line.id,
        'invoiceId', line.invoice_id,
        'description', line.description,
        'quantity', line.quantity,
        'unit', line.unit,
        'unitCost', line.unit_cost,
        'sortOrder', line.sort_order
      ) order by line.sort_order)
      from public.invoice_lines line
      where line.invoice_id = inv.id
    ), '[]'::jsonb),
    'payments', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', payment.id,
        'invoiceId', payment.invoice_id,
        'amount', payment.amount,
        'method', payment.method,
        'paidAt', payment.paid_at,
        'reference', payment.reference
      ) order by payment.paid_at)
      from public.payments payment
      where payment.invoice_id = inv.id
    ), '[]'::jsonb)
  );
end;
$$;

-- ========== 20260821190000_estimate_templates.sql ==========
-- Company estimate templates: reusable sections, lines, terms, and tax.

create table if not exists public.estimate_templates (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  name text not null,
  description text not null default '',
  market text not null default 'residential',
  intro text not null default '',
  terms text not null default '',
  notes text not null default '',
  tax_rate numeric(6, 3) not null default 0,
  discount_kind text not null default 'percent',
  discount_value numeric(14, 2) not null default 0,
  deposit_kind text not null default 'percent',
  deposit_value numeric(14, 2) not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists estimate_templates_company_id_idx on public.estimate_templates (company_id);

create table if not exists public.estimate_template_lines (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  template_id uuid not null references public.estimate_templates (id) on delete cascade,
  catalog_item_id uuid references public.catalog_items (id) on delete set null,
  title text not null default '',
  description text not null default '',
  quantity numeric(14, 2) not null default 1,
  unit text not null default 'LS',
  unit_cost numeric(14, 2) not null default 0,
  sort_order integer not null default 0,
  group_name text not null default '',
  optional boolean not null default false,
  selected boolean not null default true,
  taxable boolean not null default true
);

create index if not exists estimate_template_lines_template_id_idx on public.estimate_template_lines (template_id);

alter table public.estimate_templates enable row level security;
alter table public.estimate_template_lines enable row level security;

drop policy if exists "company isolation" on public.estimate_templates;
create policy "company isolation" on public.estimate_templates
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

drop policy if exists "company isolation" on public.estimate_template_lines;
create policy "company isolation" on public.estimate_template_lines
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

do $$
declare
  tbl text;
begin
  foreach tbl in array array['estimate_templates', 'estimate_template_lines']
  loop
    begin
      execute format('alter publication supabase_realtime add table public.%I', tbl);
    exception
      when duplicate_object then null;
    end;
  end loop;
end $$;

-- ========== 20260821200000_estimate_signature.sql ==========
-- Homeowner signature on an accepted estimate. Drawn on the share link or in the office,
-- stored on the estimate, and printed on the proposal PDF.

alter table public.estimates
  add column if not exists signature_name text not null default '',
  add column if not exists signature_image text not null default '';

create or replace function public.shared_estimate(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  est public.estimates%rowtype;
  company public.companies%rowtype;
  contact_name text;
  work_market text;
begin
  if p_token is null or length(trim(p_token)) < 6 then
    return null;
  end if;
  select * into est
  from public.estimates
  where share_token = trim(p_token)
  limit 1;
  if not found then
    return null;
  end if;
  if est.status = 'sent' then
    update public.estimates set status = 'viewed' where id = est.id;
    est.status := 'viewed';
  end if;
  select * into company from public.companies where id = est.company_id;
  select name into contact_name from public.contacts where id = est.contact_id;
  select coalesce(
    (select nullif(j.market, '') from public.jobs j where j.id = est.job_id),
    (select nullif(o.market, '') from public.opportunities o where o.id = est.opportunity_id),
    'residential'
  ) into work_market;
  return jsonb_build_object(
    'customer', coalesce(contact_name, 'Homeowner'),
    'market', work_market,
    'company', jsonb_build_object(
      'name', coalesce(company.name, ''),
      'phone', coalesce(company.phone, ''),
      'email', coalesce(company.email, ''),
      'website', coalesce(company.website, ''),
      'street', coalesce(company.street, ''),
      'city', coalesce(company.city, ''),
      'state', coalesce(company.state, ''),
      'postalCode', coalesce(company.postal_code, ''),
      'licenseNumber', coalesce(company.license_number, ''),
      'logoUrl', coalesce(company.logo_url, '')
    ),
    'estimate', jsonb_build_object(
      'id', est.id,
      'number', est.number,
      'name', est.name,
      'clientId', est.client_id,
      'opportunityId', est.opportunity_id,
      'jobId', est.job_id,
      'contactId', est.contact_id,
      'status', est.status,
      'notes', '',
      'validUntil', est.valid_until,
      'sentAt', est.sent_at,
      'acceptedAt', est.accepted_at,
      'createdAt', est.created_at,
      'taxRate', case when work_market = 'commercial' then est.tax_rate else 0 end,
      'discountKind', est.discount_kind,
      'discountValue', est.discount_value,
      'depositKind', est.deposit_kind,
      'depositValue', est.deposit_value,
      'intro', est.intro,
      'terms', est.terms,
      'street', est.street,
      'city', est.city,
      'state', est.state,
      'postalCode', est.postal_code,
      'shareToken', est.share_token,
      'signatureName', coalesce(est.signature_name, ''),
      'signatureImage', coalesce(est.signature_image, '')
    ),
    'lines', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', line.id,
        'estimateId', line.estimate_id,
        'catalogItemId', line.catalog_item_id,
        'title', line.title,
        'description', line.description,
        'quantity', line.quantity,
        'unit', line.unit,
        'unitCost', line.unit_cost,
        'sortOrder', line.sort_order,
        'groupName', line.group_name,
        'optional', line.optional,
        'selected', line.selected,
        'taxable', line.taxable
      ) order by line.sort_order)
      from public.estimate_lines line
      where line.estimate_id = est.id
    ), '[]'::jsonb)
  );
end;
$$;

drop function if exists public.sign_shared_estimate(text);

create or replace function public.sign_shared_estimate(
  p_token text,
  p_signer_name text,
  p_signature text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  est public.estimates%rowtype;
  opp public.opportunities%rowtype;
  v_job_id uuid;
  v_total numeric(14, 2);
  v_subtotal numeric(14, 2);
  v_discount numeric(14, 2);
  v_taxable numeric(14, 2);
  v_code text;
  v_name text;
begin
  if p_token is null or length(trim(p_token)) < 6 then
    return null;
  end if;

  v_name := trim(coalesce(p_signer_name, ''));
  if length(v_name) < 2 then
    raise exception 'Signer name is required';
  end if;
  if p_signature is null
     or p_signature not like 'data:image/png;base64,%'
     or length(p_signature) < 100
     or length(p_signature) > 200000 then
    raise exception 'A drawn signature is required';
  end if;

  select * into est
  from public.estimates
  where share_token = trim(p_token)
  limit 1;
  if not found then
    return null;
  end if;
  if est.status = 'declined' then
    return null;
  end if;

  if est.status = 'accepted' and coalesce(est.signature_image, '') <> '' then
    return public.shared_estimate(trim(p_token));
  end if;

  select coalesce(sum(line.quantity * line.unit_cost), 0) into v_subtotal
  from public.estimate_lines line
  where line.estimate_id = est.id
    and (coalesce(line.optional, false) = false or coalesce(line.selected, true) = true);

  if coalesce(est.discount_kind, 'percent') = 'percent' then
    v_discount := round(v_subtotal * coalesce(est.discount_value, 0) / 100, 2);
  else
    v_discount := least(v_subtotal, coalesce(est.discount_value, 0));
  end if;
  v_discount := coalesce(v_discount, 0);

  select coalesce(sum(line.quantity * line.unit_cost), 0) into v_taxable
  from public.estimate_lines line
  where line.estimate_id = est.id
    and coalesce(line.taxable, true) = true
    and (coalesce(line.optional, false) = false or coalesce(line.selected, true) = true);

  v_total := greatest(0, v_subtotal - v_discount);
  if v_subtotal > 0 then
    v_total := v_total + round(
      greatest(0, v_taxable - v_discount * (v_taxable / v_subtotal)) * coalesce(est.tax_rate, 0) / 100,
      2
    );
  end if;

  update public.estimates
  set
    status = 'accepted',
    accepted_at = coalesce(accepted_at, now()),
    signature_name = v_name,
    signature_image = p_signature
  where id = est.id
  returning * into est;

  if est.opportunity_id is null then
    insert into public.opportunities (
      company_id,
      name,
      client_id,
      primary_contact_id,
      stage,
      value,
      location,
      project_type,
      delivery_method,
      estimator,
      win_probability,
      next_step,
      code
    ) values (
      est.company_id,
      est.name,
      est.client_id,
      est.contact_id,
      'awarded',
      v_total,
      trim(both ', ' from concat_ws(', ', nullif(est.street, ''), nullif(est.city, ''))),
      'restoration',
      'fixed_price',
      '',
      100,
      'Job sold. Start precon.',
      est.number
    )
    returning * into opp;

    update public.estimates
    set opportunity_id = opp.id
    where id = est.id
    returning * into est;
  else
    update public.opportunities
    set
      stage = 'awarded',
      win_probability = 100,
      value = v_total,
      next_step = 'Job sold. Start precon.'
    where id = est.opportunity_id
    returning * into opp;
  end if;

  select j.id into v_job_id
  from public.jobs j
  where j.opportunity_id = opp.id
  limit 1;

  if v_job_id is null then
    v_code := coalesce(nullif(opp.code, ''), est.number);
    insert into public.jobs (
      company_id,
      opportunity_id,
      name,
      client_id,
      primary_contact_id,
      status,
      contract_value,
      start_date,
      location,
      project_manager,
      superintendent,
      owner_staff_id,
      code
    ) values (
      est.company_id,
      opp.id,
      opp.name,
      opp.client_id,
      opp.primary_contact_id,
      'precon',
      v_total,
      current_date,
      opp.location,
      coalesce(opp.estimator, ''),
      '',
      opp.owner_staff_id,
      v_code
    )
    returning id into v_job_id;
  else
    update public.jobs
    set contract_value = v_total
    where id = v_job_id;
  end if;

  if v_job_id is not null then
    update public.estimates set job_id = v_job_id where id = est.id;
  end if;

  return public.shared_estimate(trim(p_token));
end;
$$;

revoke all on function public.sign_shared_estimate(text, text, text) from public;
grant execute on function public.sign_shared_estimate(text, text, text) to anon, authenticated;

-- ========== 20260821210000_one_job_per_lead.sql ==========
-- One costing job per lead. Opening a lead and the "fill missing jobs" pass
-- were racing and inserting two cards with the same code.

create temporary table if not exists truss_job_dupes (
  extra_id uuid primary key,
  keep_id uuid not null
);

delete from truss_job_dupes;

insert into truss_job_dupes (extra_id, keep_id)
select extra.id, keeper.keep_id
from public.jobs extra
join (
  select
    opportunity_id,
    (array_agg(id order by contract_value desc, created_at, id))[1] as keep_id
  from public.jobs
  where opportunity_id is not null
  group by opportunity_id
  having count(*) > 1
) keeper on keeper.opportunity_id = extra.opportunity_id
where extra.id <> keeper.keep_id;

update public.estimates e
set job_id = d.keep_id
from truss_job_dupes d
where e.job_id = d.extra_id;

update public.invoices i
set job_id = d.keep_id
from truss_job_dupes d
where i.job_id = d.extra_id;

update public.payments p
set job_id = d.keep_id
from truss_job_dupes d
where p.job_id = d.extra_id;

update public.expenses x
set job_id = d.keep_id
from truss_job_dupes d
where x.job_id = d.extra_id;

update public.schedule_events s
set job_id = d.keep_id
from truss_job_dupes d
where s.job_id = d.extra_id;

update public.job_photos p
set job_id = d.keep_id
from truss_job_dupes d
where p.job_id = d.extra_id;

update public.photo_reports r
set job_id = d.keep_id
from truss_job_dupes d
where r.job_id = d.extra_id;

update public.tasks t
set related_id = d.keep_id
from truss_job_dupes d
where t.related_type = 'job'
  and t.related_id = d.extra_id;

delete from public.jobs
where id in (select extra_id from truss_job_dupes);

drop table if exists truss_job_dupes;

create unique index if not exists jobs_one_per_opportunity_idx
  on public.jobs (opportunity_id)
  where opportunity_id is not null;

-- ========== 20260821220000_job_soft_delete.sql ==========
-- Company admins can move a job to Deleted with a required reason.
-- The row stays so it can be restored. Activity type "audit" is the trail.

alter table public.jobs
  add column if not exists deleted_at timestamptz,
  add column if not exists deleted_reason text not null default '',
  add column if not exists deleted_by text not null default '';

create index if not exists jobs_company_deleted_idx
  on public.jobs (company_id, deleted_at);

alter type public.activity_type add value if not exists 'audit';

-- ========== 20260821230000_job_photo_created_by.sql ==========
-- Who took a job photo, so the company Photos feed can show a name on each thumbnail.
-- Job access stays scoped; photos are visible to every seat in the company.

alter table public.job_photos
  add column if not exists created_by text not null default '';

-- ========== 20260821240000_page_share_tokens.sql ==========
-- Client share links for Pages (photo reports sent as job documents).

alter table public.photo_reports
  add column if not exists share_token text not null default '',
  add column if not exists template text not null default 'photos';

update public.photo_reports
set share_token = replace(gen_random_uuid()::text, '-', '')
where share_token = '';

create unique index if not exists photo_reports_share_token_idx
  on public.photo_reports (share_token)
  where share_token <> '';

create or replace function public.shared_page(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  report public.photo_reports%rowtype;
  job public.jobs%rowtype;
  company public.companies%rowtype;
  contact_name text;
begin
  if p_token is null or length(trim(p_token)) < 6 then
    return null;
  end if;
  select * into report
  from public.photo_reports
  where share_token = trim(p_token)
  limit 1;
  if not found then
    return null;
  end if;
  select * into job from public.jobs where id = report.job_id;
  if not found then
    return null;
  end if;
  select * into company from public.companies where id = report.company_id;
  select name into contact_name from public.contacts where id = job.primary_contact_id;
  return jsonb_build_object(
    'customer', coalesce(contact_name, 'Homeowner'),
    'company', jsonb_build_object(
      'name', coalesce(company.name, ''),
      'phone', coalesce(company.phone, ''),
      'email', coalesce(company.email, ''),
      'website', coalesce(company.website, ''),
      'street', coalesce(company.street, ''),
      'city', coalesce(company.city, ''),
      'state', coalesce(company.state, ''),
      'postalCode', coalesce(company.postal_code, ''),
      'licenseNumber', coalesce(company.license_number, ''),
      'logoUrl', coalesce(company.logo_url, '')
    ),
    'report', jsonb_build_object(
      'id', report.id,
      'jobId', report.job_id,
      'title', report.title,
      'pages', report.pages,
      'template', coalesce(nullif(report.template, ''), 'photos'),
      'shareToken', report.share_token,
      'createdAt', report.created_at,
      'updatedAt', report.updated_at,
      'createdBy', report.created_by
    ),
    'job', jsonb_build_object(
      'id', job.id,
      'code', job.code,
      'name', job.name,
      'clientId', job.client_id,
      'opportunityId', job.opportunity_id,
      'primaryContactId', job.primary_contact_id,
      'relatedContactIds', to_jsonb(coalesce(job.related_contact_ids, '{}'::uuid[])),
      'ownerStaffId', job.owner_staff_id,
      'projectManager', job.project_manager,
      'projectType', job.project_type,
      'street', job.street,
      'city', job.city,
      'state', job.state,
      'postalCode', job.postal_code,
      'location', job.location,
      'customFields', coalesce(job.custom_fields, '[]'::jsonb)
    ),
    'photos', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', photo.id,
        'jobId', photo.job_id,
        'caption', photo.caption,
        'category', photo.category,
        'takenAt', photo.taken_at,
        'imageUrl', photo.image_url,
        'storagePath', photo.storage_path,
        'createdBy', photo.created_by
      ) order by photo.taken_at)
      from public.job_photos photo
      where photo.job_id = job.id
    ), '[]'::jsonb),
    'contacts', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', c.id,
        'name', c.name,
        'title', c.title,
        'phone', c.phone
      ))
      from public.contacts c
      where c.id = job.primary_contact_id
         or c.id = any (coalesce(job.related_contact_ids, '{}'::uuid[]))
    ), '[]'::jsonb),
    'staff', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', m.id,
        'name', m.name,
        'title', m.title
      ))
      from public.team_members m
      where m.company_id = report.company_id
        and (
          m.name = report.created_by
          or m.id = job.owner_staff_id
        )
    ), '[]'::jsonb)
  );
end;
$$;

revoke all on function public.shared_page(text) from public;
grant execute on function public.shared_page(text) to anon, authenticated;

-- ========== 20260825010000_created_by_text.sql ==========
-- Live projects sometimes typed payments.created_by / expenses.created_by as uuid.
-- The app stores the recorder's display name (and retries with a uuid if Postgres still expects one).

do $$
begin
  if exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'payments'
      and column_name = 'created_by'
      and udt_name = 'uuid'
  ) then
    execute 'alter table public.payments alter column created_by drop default';
    execute 'alter table public.payments alter column created_by type text using coalesce(created_by::text, '''')';
    execute 'alter table public.payments alter column created_by set default ''''';
    execute 'alter table public.payments alter column created_by set not null';
  end if;

  if exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'expenses'
      and column_name = 'created_by'
      and udt_name = 'uuid'
  ) then
    execute 'alter table public.expenses alter column created_by drop default';
    execute 'alter table public.expenses alter column created_by type text using coalesce(created_by::text, '''')';
    execute 'alter table public.expenses alter column created_by set default ''''';
    execute 'alter table public.expenses alter column created_by set not null';
  end if;
end $$;

-- ========== 20260825120000_messages.sql ==========
-- Two-way texts logged on the related job as communication.
-- Safe to re-run. Adds activity_type 'text' and aligns older `messages`
-- tables (to_number / uuid created_by) with the app columns (phone, handle, job_id).
-- Do not assign the new enum value at CREATE FUNCTION time — Postgres rejects that
-- until COMMIT when ADD VALUE ran in the same script.

alter type public.activity_type add value if not exists 'text';

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  contact_id uuid references public.contacts (id) on delete set null,
  job_id uuid references public.jobs (id) on delete set null,
  opportunity_id uuid references public.opportunities (id) on delete set null,
  direction text not null default 'outbound',
  phone text not null default '',
  body text not null default '',
  handle text not null default '',
  status text not null default 'sent',
  media_url text not null default '',
  created_at timestamptz not null default now(),
  created_by text not null default '',
  constraint messages_direction_check check (direction in ('inbound', 'outbound'))
);

alter table public.messages add column if not exists contact_id uuid references public.contacts (id) on delete set null;
alter table public.messages add column if not exists job_id uuid references public.jobs (id) on delete set null;
alter table public.messages add column if not exists opportunity_id uuid references public.opportunities (id) on delete set null;
alter table public.messages add column if not exists phone text;
alter table public.messages add column if not exists handle text;
alter table public.messages add column if not exists media_url text;
alter table public.messages add column if not exists status text;
alter table public.messages add column if not exists direction text;
alter table public.messages add column if not exists body text;
alter table public.messages add column if not exists created_by text;
alter table public.messages add column if not exists created_at timestamptz;

do $$
declare
  created_by_type text;
  leftover text;
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'messages' and column_name = 'from_number'
  ) then
    execute $u$
      update public.messages
      set phone = case
        when direction = 'inbound' then coalesce(nullif(phone, ''), from_number, to_number, '')
        else coalesce(nullif(phone, ''), to_number, from_number, '')
      end
      where coalesce(phone, '') = ''
    $u$;
  end if;

  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'messages' and column_name = 'provider_message_id'
  ) then
    execute $u$
      update public.messages
      set handle = coalesce(nullif(handle, ''), provider_message_id, '')
      where coalesce(handle, '') = ''
    $u$;
  end if;

  foreach leftover in array array['to_number', 'from_number', 'provider', 'provider_message_id', 'error']
  loop
    if exists (
      select 1 from information_schema.columns
      where table_schema = 'public' and table_name = 'messages' and column_name = leftover
    ) then
      execute format('alter table public.messages alter column %I set default %L', leftover, '');
      execute format('update public.messages set %I = %L where %I is null', leftover, '', leftover);
    end if;
  end loop;

  select c.udt_name into created_by_type
  from information_schema.columns c
  where c.table_schema = 'public' and c.table_name = 'messages' and c.column_name = 'created_by';

  if created_by_type = 'uuid' then
    execute 'alter table public.messages drop constraint if exists messages_created_by_fkey';
    execute 'alter table public.messages alter column created_by drop default';
    execute 'alter table public.messages alter column created_by drop not null';
    execute 'alter table public.messages alter column created_by type text using coalesce(created_by::text, '''')';
  end if;

  update public.messages set phone = '' where phone is null;
  update public.messages set handle = '' where handle is null;
  update public.messages set body = '' where body is null;
  update public.messages set status = coalesce(nullif(status, ''), 'sent') where status is null or status = '';
  update public.messages set direction = coalesce(nullif(direction, ''), 'outbound') where direction is null or direction = '';
  update public.messages set media_url = '' where media_url is null;
  update public.messages set created_by = '' where created_by is null;
  update public.messages set created_at = now() where created_at is null;

  execute 'alter table public.messages alter column phone set default ''''';
  execute 'alter table public.messages alter column phone set not null';
  execute 'alter table public.messages alter column handle set default ''''';
  execute 'alter table public.messages alter column handle set not null';
  execute 'alter table public.messages alter column body set default ''''';
  execute 'alter table public.messages alter column body set not null';
  execute 'alter table public.messages alter column status set default ''sent''';
  execute 'alter table public.messages alter column status set not null';
  execute 'alter table public.messages alter column direction set default ''outbound''';
  execute 'alter table public.messages alter column direction set not null';
  execute 'alter table public.messages alter column media_url set default ''''';
  execute 'alter table public.messages alter column media_url set not null';
  execute 'alter table public.messages alter column created_by set default ''''';
  execute 'alter table public.messages alter column created_by set not null';
  execute 'alter table public.messages alter column created_at set default now()';
  execute 'alter table public.messages alter column created_at set not null';
end $$;

do $$
begin
  alter table public.messages
    add constraint messages_direction_check check (direction in ('inbound', 'outbound'));
exception
  when duplicate_object then null;
end $$;

create index if not exists messages_company_created_idx on public.messages (company_id, created_at desc);
create index if not exists messages_job_id_idx on public.messages (job_id);
create index if not exists messages_contact_id_idx on public.messages (contact_id);
create unique index if not exists messages_company_handle_idx
  on public.messages (company_id, handle)
  where handle <> '';

alter table public.messages enable row level security;
alter table public.messages replica identity full;

drop policy if exists "company isolation" on public.messages;
create policy "company isolation" on public.messages
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

do $$
begin
  begin
    execute 'alter publication supabase_realtime add table public.messages';
  exception
    when duplicate_object then null;
  end;
end $$;

create or replace function public.phone_last10(value text)
returns text
language sql
immutable
as $$
  select right(regexp_replace(coalesce(value, ''), '\D', '', 'g'), 10);
$$;

create or replace function public.ingest_inbound_text(
  p_from text,
  p_body text,
  p_handle text default '',
  p_media_url text default '',
  p_sent_at text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_digits text;
  v_contact public.contacts%rowtype;
  v_job public.jobs%rowtype;
  v_opp_id uuid;
  v_message public.messages%rowtype;
  v_author text;
  v_body text;
  v_created timestamptz;
  v_activity_type public.activity_type := 'call';
begin
  v_digits := public.phone_last10(p_from);
  if length(v_digits) < 10 then
    return jsonb_build_object('ok', true, 'skipped', true, 'reason', 'bad_phone');
  end if;

  v_body := trim(coalesce(p_body, ''));
  if v_body = '' and trim(coalesce(p_media_url, '')) <> '' then
    v_body := '(photo or attachment)';
  end if;
  if v_body = '' then
    return jsonb_build_object('ok', true, 'skipped', true, 'reason', 'empty');
  end if;

  v_created := now();
  begin
    if coalesce(trim(p_sent_at), '') <> '' then
      v_created := p_sent_at::timestamptz;
    end if;
  exception
    when others then
      v_created := now();
  end;

  select c.*
  into v_contact
  from public.contacts c
  where public.phone_last10(c.phone) = v_digits
  order by (
    select max(j.start_date)
    from public.jobs j
    where j.company_id = c.company_id
      and j.deleted_at is null
      and (
        j.primary_contact_id = c.id
        or c.id = any (coalesce(j.related_contact_ids, '{}'::uuid[]))
        or exists (
          select 1 from public.opportunities o
          where o.id = j.opportunity_id and o.primary_contact_id = c.id
        )
      )
  ) desc nulls last
  limit 1;

  if not found then
    return jsonb_build_object('ok', true, 'skipped', true, 'reason', 'no_contact');
  end if;

  if coalesce(p_handle, '') <> '' then
    select * into v_message
    from public.messages
    where company_id = v_contact.company_id and handle = p_handle
    limit 1;
    if found then
      return jsonb_build_object('ok', true, 'duplicate', true, 'id', v_message.id);
    end if;
  end if;

  select j.*
  into v_job
  from public.jobs j
  where j.company_id = v_contact.company_id
    and j.deleted_at is null
    and (
      j.primary_contact_id = v_contact.id
      or v_contact.id = any (coalesce(j.related_contact_ids, '{}'::uuid[]))
      or exists (
        select 1 from public.opportunities o
        where o.id = j.opportunity_id and o.primary_contact_id = v_contact.id
      )
    )
  order by
    case j.status
      when 'in_progress' then 0
      when 'punch' then 1
      when 'precon' then 2
      when 'on_hold' then 3
      else 4
    end,
    j.start_date desc nulls last
  limit 1;

  if v_job.id is null then
    select o.id
    into v_opp_id
    from public.opportunities o
    where o.company_id = v_contact.company_id
      and o.primary_contact_id = v_contact.id
      and o.stage not in ('lost', 'unqualified')
    order by o.created_at desc
    limit 1;
  else
    v_opp_id := v_job.opportunity_id;
  end if;

  insert into public.messages (
    company_id,
    contact_id,
    job_id,
    opportunity_id,
    direction,
    phone,
    body,
    handle,
    status,
    media_url,
    created_at,
    created_by
  ) values (
    v_contact.company_id,
    v_contact.id,
    v_job.id,
    v_opp_id,
    'inbound',
    coalesce(nullif(trim(p_from), ''), v_contact.phone),
    v_body,
    coalesce(p_handle, ''),
    'received',
    coalesce(p_media_url, ''),
    v_created,
    v_contact.name
  )
  returning * into v_message;

  v_author := coalesce(nullif(trim(v_contact.name), ''), 'Homeowner');
  begin
    execute 'select $1::public.activity_type' into v_activity_type using 'text';
  exception
    when others then
      v_activity_type := 'call';
  end;

  if v_job.id is not null then
    insert into public.activities (
      company_id,
      entity_type,
      entity_id,
      type,
      body,
      author,
      created_at
    ) values (
      v_contact.company_id,
      'job',
      v_job.id,
      v_activity_type,
      format('%s texted:%s%s', v_author, chr(10), v_body),
      v_author,
      v_created
    );
  elsif v_opp_id is not null then
    insert into public.activities (
      company_id,
      entity_type,
      entity_id,
      type,
      body,
      author,
      created_at
    ) values (
      v_contact.company_id,
      'opportunity',
      v_opp_id,
      v_activity_type,
      format('%s texted:%s%s', v_author, chr(10), v_body),
      v_author,
      v_created
    );
  end if;

  return jsonb_build_object(
    'ok', true,
    'id', v_message.id,
    'jobId', v_message.job_id,
    'contactId', v_message.contact_id
  );
end;
$$;

revoke all on public.messages from anon, public;
grant select, insert, update, delete on public.messages to authenticated;

revoke all on function public.ingest_inbound_text(text, text, text, text, text) from public;
grant execute on function public.ingest_inbound_text(text, text, text, text, text) to anon, authenticated;
grant execute on function public.phone_last10(text) to anon, authenticated;

notify pgrst, 'reload schema';

-- ========== 20260825130000_document_terms.sql ==========
-- Company default terms for new estimates and invoices, plus per-invoice terms.

alter table public.companies
  add column if not exists default_estimate_terms text,
  add column if not exists default_invoice_terms text;

alter table public.invoices
  add column if not exists terms text not null default '';

create or replace function public.shared_invoice(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  inv public.invoices%rowtype;
  company public.companies%rowtype;
  contact_name text;
begin
  if p_token is null or length(trim(p_token)) < 6 then
    return null;
  end if;
  select * into inv
  from public.invoices
  where share_token = trim(p_token)
  limit 1;
  if not found then
    return null;
  end if;
  select * into company from public.companies where id = inv.company_id;
  select c.name into contact_name
  from public.jobs j
  join public.contacts c on c.id = j.primary_contact_id
  where j.id = inv.job_id;
  return jsonb_build_object(
    'customer', coalesce(contact_name, 'Homeowner'),
    'company', jsonb_build_object(
      'name', coalesce(company.name, ''),
      'phone', coalesce(company.phone, ''),
      'email', coalesce(company.email, ''),
      'website', coalesce(company.website, ''),
      'street', coalesce(company.street, ''),
      'city', coalesce(company.city, ''),
      'state', coalesce(company.state, ''),
      'postalCode', coalesce(company.postal_code, ''),
      'licenseNumber', coalesce(company.license_number, ''),
      'logoUrl', coalesce(company.logo_url, '')
    ),
    'invoice', jsonb_build_object(
      'id', inv.id,
      'number', inv.number,
      'name', inv.name,
      'clientId', inv.client_id,
      'jobId', inv.job_id,
      'estimateId', inv.estimate_id,
      'status', inv.status,
      'issuedAt', inv.issued_at,
      'dueAt', inv.due_at,
      'notes', '',
      'terms', coalesce(inv.terms, ''),
      'shareToken', inv.share_token
    ),
    'lines', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', line.id,
        'invoiceId', line.invoice_id,
        'description', line.description,
        'quantity', line.quantity,
        'unit', line.unit,
        'unitCost', line.unit_cost,
        'sortOrder', line.sort_order
      ) order by line.sort_order)
      from public.invoice_lines line
      where line.invoice_id = inv.id
    ), '[]'::jsonb),
    'payments', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', payment.id,
        'invoiceId', payment.invoice_id,
        'amount', payment.amount,
        'method', payment.method,
        'paidAt', payment.paid_at,
        'reference', payment.reference
      ) order by payment.paid_at)
      from public.payments payment
      where payment.invoice_id = inv.id
    ), '[]'::jsonb)
  );
end;
$$;

-- ========== 20260825140000_document_project_manager.sql ==========
-- Job owner (project manager) contact on shared estimates and invoices.

create or replace function public.document_project_manager(
  p_company_id uuid,
  p_job_id uuid,
  p_opportunity_id uuid
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  job public.jobs%rowtype;
  opp public.opportunities%rowtype;
  pm public.team_members%rowtype;
  company_phone text;
  pm_name text;
begin
  if p_job_id is not null then
    select * into job from public.jobs where id = p_job_id;
  end if;
  if coalesce(p_opportunity_id, job.opportunity_id) is not null then
    select * into opp from public.opportunities where id = coalesce(p_opportunity_id, job.opportunity_id);
  end if;
  select phone into company_phone from public.companies where id = p_company_id;

  if coalesce(job.owner_staff_id, opp.owner_staff_id) is not null then
    select * into pm
    from public.team_members
    where id = coalesce(job.owner_staff_id, opp.owner_staff_id);
  end if;
  if pm.id is null then
    select * into pm
    from public.team_members
    where company_id = p_company_id
      and lower(name) = lower(coalesce(nullif(job.project_manager, ''), nullif(job.sales_rep, ''), nullif(opp.estimator, '')))
    limit 1;
  end if;

  pm_name := coalesce(
    nullif(pm.name, ''),
    nullif(job.project_manager, ''),
    nullif(job.sales_rep, ''),
    nullif(opp.estimator, '')
  );
  if pm_name is null or pm_name = '' then
    return null;
  end if;
  return jsonb_build_object(
    'name', pm_name,
    'title', coalesce(nullif(pm.title, ''), 'Project Manager'),
    'email', coalesce(pm.email, ''),
    'phone', coalesce(company_phone, '')
  );
end;
$$;

revoke all on function public.document_project_manager(uuid, uuid, uuid) from public;

create or replace function public.shared_estimate(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  est public.estimates%rowtype;
  company public.companies%rowtype;
  contact_name text;
  second_name text;
  customer_name text;
  work_market text;
begin
  if p_token is null or length(trim(p_token)) < 6 then
    return null;
  end if;
  select * into est
  from public.estimates
  where share_token = trim(p_token)
  limit 1;
  if not found then
    return null;
  end if;
  if est.status = 'sent' then
    update public.estimates set status = 'viewed' where id = est.id;
    est.status := 'viewed';
  end if;
  select * into company from public.companies where id = est.company_id;
  select name into contact_name from public.contacts where id = est.contact_id;
  select name into second_name from public.contacts where id = est.second_contact_id;
  customer_name := coalesce(contact_name, 'Homeowner');
  if second_name is not null and second_name <> '' and second_name is distinct from contact_name then
    customer_name := customer_name || ' and ' || second_name;
  end if;
  select coalesce(
    (select nullif(j.market, '') from public.jobs j where j.id = est.job_id),
    (select nullif(o.market, '') from public.opportunities o where o.id = est.opportunity_id),
    'residential'
  ) into work_market;
  return jsonb_build_object(
    'customer', customer_name,
    'primaryCustomer', coalesce(contact_name, 'Homeowner'),
    'secondCustomer', second_name,
    'market', work_market,
    'company', jsonb_build_object(
      'name', coalesce(company.name, ''),
      'phone', coalesce(company.phone, ''),
      'email', coalesce(company.email, ''),
      'website', coalesce(company.website, ''),
      'street', coalesce(company.street, ''),
      'city', coalesce(company.city, ''),
      'state', coalesce(company.state, ''),
      'postalCode', coalesce(company.postal_code, ''),
      'licenseNumber', coalesce(company.license_number, ''),
      'logoUrl', coalesce(company.logo_url, '')
    ),
    'projectManager', public.document_project_manager(est.company_id, est.job_id, est.opportunity_id),
    'estimate', jsonb_build_object(
      'id', est.id,
      'number', est.number,
      'name', est.name,
      'clientId', est.client_id,
      'opportunityId', est.opportunity_id,
      'jobId', est.job_id,
      'contactId', est.contact_id,
      'secondContactId', est.second_contact_id,
      'status', est.status,
      'notes', '',
      'validUntil', est.valid_until,
      'sentAt', est.sent_at,
      'acceptedAt', est.accepted_at,
      'secondAcceptedAt', est.second_accepted_at,
      'ownerSignedAt', est.owner_signed_at,
      'ownerSignedName', est.owner_signed_name,
      'createdAt', est.created_at,
      'taxRate', case when work_market = 'commercial' then est.tax_rate else 0 end,
      'discountKind', est.discount_kind,
      'discountValue', est.discount_value,
      'depositKind', est.deposit_kind,
      'depositValue', est.deposit_value,
      'intro', est.intro,
      'terms', est.terms,
      'street', est.street,
      'city', est.city,
      'state', est.state,
      'postalCode', est.postal_code,
      'shareToken', est.share_token,
      'signatureName', coalesce(est.signature_name, ''),
      'signatureImage', coalesce(est.signature_image, '')
    ),
    'lines', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', line.id,
        'estimateId', line.estimate_id,
        'catalogItemId', line.catalog_item_id,
        'title', line.title,
        'description', line.description,
        'quantity', line.quantity,
        'unit', line.unit,
        'unitCost', line.unit_cost,
        'sortOrder', line.sort_order,
        'groupName', line.group_name,
        'optional', line.optional,
        'selected', line.selected,
        'taxable', line.taxable
      ) order by line.sort_order)
      from public.estimate_lines line
      where line.estimate_id = est.id
    ), '[]'::jsonb)
  );
end;
$$;

create or replace function public.shared_invoice(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  inv public.invoices%rowtype;
  company public.companies%rowtype;
  contact_name text;
  estimate_opp uuid;
begin
  if p_token is null or length(trim(p_token)) < 6 then
    return null;
  end if;
  select * into inv
  from public.invoices
  where share_token = trim(p_token)
  limit 1;
  if not found then
    return null;
  end if;
  select * into company from public.companies where id = inv.company_id;
  select c.name into contact_name
  from public.jobs j
  join public.contacts c on c.id = j.primary_contact_id
  where j.id = inv.job_id;
  select e.opportunity_id into estimate_opp from public.estimates e where e.id = inv.estimate_id;
  return jsonb_build_object(
    'customer', coalesce(contact_name, 'Homeowner'),
    'company', jsonb_build_object(
      'name', coalesce(company.name, ''),
      'phone', coalesce(company.phone, ''),
      'email', coalesce(company.email, ''),
      'website', coalesce(company.website, ''),
      'street', coalesce(company.street, ''),
      'city', coalesce(company.city, ''),
      'state', coalesce(company.state, ''),
      'postalCode', coalesce(company.postal_code, ''),
      'licenseNumber', coalesce(company.license_number, ''),
      'logoUrl', coalesce(company.logo_url, '')
    ),
    'projectManager', public.document_project_manager(inv.company_id, inv.job_id, estimate_opp),
    'invoice', jsonb_build_object(
      'id', inv.id,
      'number', inv.number,
      'name', inv.name,
      'clientId', inv.client_id,
      'jobId', inv.job_id,
      'estimateId', inv.estimate_id,
      'status', inv.status,
      'issuedAt', inv.issued_at,
      'dueAt', inv.due_at,
      'notes', '',
      'terms', coalesce(inv.terms, ''),
      'shareToken', inv.share_token
    ),
    'lines', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', line.id,
        'invoiceId', line.invoice_id,
        'description', line.description,
        'quantity', line.quantity,
        'unit', line.unit,
        'unitCost', line.unit_cost,
        'sortOrder', line.sort_order
      ) order by line.sort_order)
      from public.invoice_lines line
      where line.invoice_id = inv.id
    ), '[]'::jsonb),
    'payments', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', payment.id,
        'invoiceId', payment.invoice_id,
        'amount', payment.amount,
        'method', payment.method,
        'paidAt', payment.paid_at,
        'reference', payment.reference
      ) order by payment.paid_at)
      from public.payments payment
      where payment.invoice_id = inv.id
    ), '[]'::jsonb)
  );
end;
$$;

-- ========== 20260825150000_fix_sign_shared_estimate_job_id.sql ==========
-- Signing a shared estimate failed with: column reference "job_id" is ambiguous.
-- The PL/pgSQL variable was named job_id, same as estimates.job_id, so
--   update public.estimates set job_id = job_id
-- could not tell the column from the variable.

create or replace function public.sign_shared_estimate(
  p_token text,
  p_signer_name text,
  p_signature text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  est public.estimates%rowtype;
  opp public.opportunities%rowtype;
  v_job_id uuid;
  v_total numeric(14, 2);
  v_subtotal numeric(14, 2);
  v_discount numeric(14, 2);
  v_taxable numeric(14, 2);
  v_code text;
  v_name text;
begin
  if p_token is null or length(trim(p_token)) < 6 then
    return null;
  end if;

  v_name := trim(coalesce(p_signer_name, ''));
  if length(v_name) < 2 then
    raise exception 'Signer name is required';
  end if;
  if p_signature is null
     or p_signature not like 'data:image/png;base64,%'
     or length(p_signature) < 100
     or length(p_signature) > 200000 then
    raise exception 'A drawn signature is required';
  end if;

  select * into est
  from public.estimates
  where share_token = trim(p_token)
  limit 1;
  if not found then
    return null;
  end if;
  if est.status = 'declined' then
    return null;
  end if;

  if est.status = 'accepted' and coalesce(est.signature_image, '') <> '' then
    return public.shared_estimate(trim(p_token));
  end if;

  select coalesce(sum(line.quantity * line.unit_cost), 0) into v_subtotal
  from public.estimate_lines line
  where line.estimate_id = est.id
    and (coalesce(line.optional, false) = false or coalesce(line.selected, true) = true);

  if coalesce(est.discount_kind, 'percent') = 'percent' then
    v_discount := round(v_subtotal * coalesce(est.discount_value, 0) / 100, 2);
  else
    v_discount := least(v_subtotal, coalesce(est.discount_value, 0));
  end if;
  v_discount := coalesce(v_discount, 0);

  select coalesce(sum(line.quantity * line.unit_cost), 0) into v_taxable
  from public.estimate_lines line
  where line.estimate_id = est.id
    and coalesce(line.taxable, true) = true
    and (coalesce(line.optional, false) = false or coalesce(line.selected, true) = true);

  v_total := greatest(0, v_subtotal - v_discount);
  if v_subtotal > 0 then
    v_total := v_total + round(
      greatest(0, v_taxable - v_discount * (v_taxable / v_subtotal)) * coalesce(est.tax_rate, 0) / 100,
      2
    );
  end if;

  update public.estimates
  set
    status = 'accepted',
    accepted_at = coalesce(accepted_at, now()),
    signature_name = v_name,
    signature_image = p_signature
  where id = est.id
  returning * into est;

  if est.opportunity_id is null then
    insert into public.opportunities (
      company_id,
      name,
      client_id,
      primary_contact_id,
      stage,
      value,
      location,
      project_type,
      delivery_method,
      estimator,
      win_probability,
      next_step,
      code
    ) values (
      est.company_id,
      est.name,
      est.client_id,
      est.contact_id,
      'awarded',
      v_total,
      trim(both ', ' from concat_ws(', ', nullif(est.street, ''), nullif(est.city, ''))),
      'restoration',
      'fixed_price',
      '',
      100,
      'Job sold. Start precon.',
      est.number
    )
    returning * into opp;

    update public.estimates
    set opportunity_id = opp.id
    where id = est.id
    returning * into est;
  else
    update public.opportunities
    set
      stage = 'awarded',
      win_probability = 100,
      value = v_total,
      next_step = 'Job sold. Start precon.'
    where id = est.opportunity_id
    returning * into opp;
  end if;

  select j.id into v_job_id
  from public.jobs j
  where j.opportunity_id = opp.id
  limit 1;

  if v_job_id is null then
    v_code := coalesce(nullif(opp.code, ''), est.number);
    insert into public.jobs (
      company_id,
      opportunity_id,
      name,
      client_id,
      primary_contact_id,
      status,
      contract_value,
      start_date,
      location,
      project_manager,
      superintendent,
      owner_staff_id,
      code
    ) values (
      est.company_id,
      opp.id,
      opp.name,
      opp.client_id,
      opp.primary_contact_id,
      'precon',
      v_total,
      current_date,
      opp.location,
      coalesce(opp.estimator, ''),
      '',
      opp.owner_staff_id,
      v_code
    )
    returning id into v_job_id;
  else
    update public.jobs
    set contract_value = v_total
    where id = v_job_id;
  end if;

  if v_job_id is not null then
    update public.estimates set job_id = v_job_id where id = est.id;
  end if;

  return public.shared_estimate(trim(p_token));
end;
$$;

revoke all on function public.sign_shared_estimate(text, text, text) from public;
grant execute on function public.sign_shared_estimate(text, text, text) to anon, authenticated;

-- ========== 20260825160000_staff_profile_phone.sql ==========
-- Per-seat profile phone so estimates and invoices can print a direct line.
-- Also lets a teammate update their own name, title, and phone.

alter table public.team_members
  add column if not exists phone text not null default '';

drop policy if exists "update own seat profile" on public.team_members;
create policy "update own seat profile" on public.team_members
  for update to authenticated
  using (id = public.current_staff_id() and company_id = public.current_company_id())
  with check (id = public.current_staff_id() and company_id = public.current_company_id());

create or replace function public.protect_team_member_admin_fields()
returns trigger
language plpgsql
as $$
begin
  if public.current_is_company_admin() then
    return new;
  end if;
  new.role := old.role;
  new.locked := old.locked;
  new.restricted := old.restricted;
  new.email := old.email;
  new.invite_expires_at := old.invite_expires_at;
  new.team_id := old.team_id;
  new.company_id := old.company_id;
  return new;
end;
$$;

drop trigger if exists protect_team_member_admin_fields on public.team_members;
create trigger protect_team_member_admin_fields
  before update on public.team_members
  for each row execute function public.protect_team_member_admin_fields();

create or replace function public.document_project_manager(
  p_company_id uuid,
  p_job_id uuid,
  p_opportunity_id uuid
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  job public.jobs%rowtype;
  opp public.opportunities%rowtype;
  pm public.team_members%rowtype;
  company_phone text;
  pm_name text;
begin
  if p_job_id is not null then
    select * into job from public.jobs where id = p_job_id;
  end if;
  if coalesce(p_opportunity_id, job.opportunity_id) is not null then
    select * into opp from public.opportunities where id = coalesce(p_opportunity_id, job.opportunity_id);
  end if;
  select phone into company_phone from public.companies where id = p_company_id;

  if coalesce(job.owner_staff_id, opp.owner_staff_id) is not null then
    select * into pm
    from public.team_members
    where id = coalesce(job.owner_staff_id, opp.owner_staff_id);
  end if;
  if pm.id is null then
    select * into pm
    from public.team_members
    where company_id = p_company_id
      and lower(name) = lower(coalesce(nullif(job.project_manager, ''), nullif(job.sales_rep, ''), nullif(opp.estimator, '')))
    limit 1;
  end if;

  pm_name := coalesce(
    nullif(pm.name, ''),
    nullif(job.project_manager, ''),
    nullif(job.sales_rep, ''),
    nullif(opp.estimator, '')
  );
  if pm_name is null or pm_name = '' then
    return null;
  end if;
  return jsonb_build_object(
    'name', pm_name,
    'title', coalesce(nullif(pm.title, ''), 'Project Manager'),
    'email', coalesce(pm.email, ''),
    'phone', coalesce(nullif(pm.phone, ''), company_phone, '')
  );
end;
$$;

revoke all on function public.document_project_manager(uuid, uuid, uuid) from public;

-- ========== 20260825170000_job_files.sql ==========
-- Attachments on a job: PDFs, insurance docs, and other files from the field.

create table if not exists public.job_files (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  job_id uuid not null references public.jobs (id) on delete cascade,
  name text not null,
  mime_type text not null default '',
  size_bytes bigint not null default 0,
  storage_path text not null,
  url text not null,
  created_by text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists job_files_job_id_idx on public.job_files (job_id);
create index if not exists job_files_company_id_idx on public.job_files (company_id);

alter table public.job_files enable row level security;

drop policy if exists "company isolation" on public.job_files;
create policy "company isolation" on public.job_files
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

grant select, insert, update, delete on table public.job_files to authenticated;

do $$
begin
  execute 'alter publication supabase_realtime add table public.job_files';
exception
  when duplicate_object then null;
end $$;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'job-files',
  'job-files',
  true,
  26214400,
  null
)
on conflict (id) do update
set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "public read job files" on storage.objects;
create policy "public read job files"
on storage.objects for select
to public
using (bucket_id = 'job-files');

drop policy if exists "company job files" on storage.objects;
create policy "company job files"
on storage.objects for all to authenticated
using (
  bucket_id = 'job-files'
  and (storage.foldername(name))[1] = public.current_company_id()::text
)
with check (
  bucket_id = 'job-files'
  and (storage.foldername(name))[1] = public.current_company_id()::text
);

-- ========== 20260825180000_estimate_signer_links.sql ==========
-- Unique signing links per homeowner, plus a second drawn signature.
-- Opening either link only lets that person sign their own line.
-- When a sent proposal is opened, the contractor is already marked signed.

alter table public.estimates
  add column if not exists second_share_token text not null default '';

alter table public.estimates
  add column if not exists second_signature_name text not null default '';

alter table public.estimates
  add column if not exists second_signature_image text not null default '';

update public.estimates
set second_share_token = replace(gen_random_uuid()::text, '-', '')
where second_contact_id is not null
  and coalesce(second_share_token, '') = '';

update public.estimates
set second_share_token = replace(gen_random_uuid()::text, '-', '')
where second_share_token <> ''
  and second_share_token = share_token;

create unique index if not exists estimates_second_share_token_idx
  on public.estimates (second_share_token)
  where second_share_token <> '';

create or replace function public.shared_estimate(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  est public.estimates%rowtype;
  company public.companies%rowtype;
  contact_name text;
  second_name text;
  customer_name text;
  work_market text;
  v_token text;
  v_role text;
  v_owner text;
begin
  if p_token is null or length(trim(p_token)) < 6 then
    return null;
  end if;
  v_token := trim(p_token);
  select * into est
  from public.estimates
  where share_token = v_token
     or (second_share_token <> '' and second_share_token = v_token)
  limit 1;
  if not found then
    return null;
  end if;

  if est.second_contact_id is not null
     and est.second_share_token <> ''
     and est.second_share_token = v_token
     and est.share_token is distinct from v_token then
    v_role := 'second';
  else
    v_role := 'primary';
  end if;

  if est.status = 'sent' then
    update public.estimates set status = 'viewed' where id = est.id;
    est.status := 'viewed';
  end if;

  if est.status in ('sent', 'viewed', 'accepted')
     and (est.owner_signed_at is null or coalesce(est.owner_signed_name, '') = '') then
    v_owner := coalesce(
      nullif(est.owner_signed_name, ''),
      (
        select tm.name
        from public.jobs j
        join public.team_members tm on tm.id = j.owner_staff_id
        where j.id = est.job_id
        limit 1
      ),
      (
        select tm.name
        from public.opportunities o
        join public.team_members tm on tm.id = o.owner_staff_id
        where o.id = est.opportunity_id
        limit 1
      ),
      (select c.name from public.companies c where c.id = est.company_id),
      'Contractor'
    );
    update public.estimates
    set
      owner_signed_at = coalesce(owner_signed_at, sent_at, now()),
      owner_signed_name = coalesce(nullif(owner_signed_name, ''), v_owner)
    where id = est.id
    returning * into est;
  end if;

  select * into company from public.companies where id = est.company_id;
  select name into contact_name from public.contacts where id = est.contact_id;
  select name into second_name from public.contacts where id = est.second_contact_id;
  customer_name := coalesce(contact_name, 'Homeowner');
  if second_name is not null and second_name <> '' and second_name is distinct from contact_name then
    customer_name := customer_name || ' and ' || second_name;
  end if;
  select coalesce(
    (select nullif(j.market, '') from public.jobs j where j.id = est.job_id),
    (select nullif(o.market, '') from public.opportunities o where o.id = est.opportunity_id),
    'residential'
  ) into work_market;
  return jsonb_build_object(
    'customer', customer_name,
    'primaryCustomer', coalesce(contact_name, 'Homeowner'),
    'secondCustomer', second_name,
    'viewerSigner', v_role,
    'market', work_market,
    'company', jsonb_build_object(
      'name', coalesce(company.name, ''),
      'phone', coalesce(company.phone, ''),
      'email', coalesce(company.email, ''),
      'website', coalesce(company.website, ''),
      'street', coalesce(company.street, ''),
      'city', coalesce(company.city, ''),
      'state', coalesce(company.state, ''),
      'postalCode', coalesce(company.postal_code, ''),
      'licenseNumber', coalesce(company.license_number, ''),
      'logoUrl', coalesce(company.logo_url, '')
    ),
    'projectManager', public.document_project_manager(est.company_id, est.job_id, est.opportunity_id),
    'estimate', jsonb_build_object(
      'id', est.id,
      'number', est.number,
      'name', est.name,
      'clientId', est.client_id,
      'opportunityId', est.opportunity_id,
      'jobId', est.job_id,
      'contactId', est.contact_id,
      'secondContactId', est.second_contact_id,
      'status', est.status,
      'notes', '',
      'validUntil', est.valid_until,
      'sentAt', est.sent_at,
      'acceptedAt', est.accepted_at,
      'secondAcceptedAt', est.second_accepted_at,
      'ownerSignedAt', est.owner_signed_at,
      'ownerSignedName', est.owner_signed_name,
      'createdAt', est.created_at,
      'taxRate', case when work_market = 'commercial' then est.tax_rate else 0 end,
      'discountKind', est.discount_kind,
      'discountValue', est.discount_value,
      'depositKind', est.deposit_kind,
      'depositValue', est.deposit_value,
      'intro', est.intro,
      'terms', est.terms,
      'street', est.street,
      'city', est.city,
      'state', est.state,
      'postalCode', est.postal_code,
      'shareToken', est.share_token,
      'secondShareToken', est.second_share_token,
      'signatureName', coalesce(est.signature_name, ''),
      'signatureImage', coalesce(est.signature_image, ''),
      'secondSignatureName', coalesce(est.second_signature_name, ''),
      'secondSignatureImage', coalesce(est.second_signature_image, '')
    ),
    'lines', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', line.id,
        'estimateId', line.estimate_id,
        'catalogItemId', line.catalog_item_id,
        'title', line.title,
        'description', line.description,
        'quantity', line.quantity,
        'unit', line.unit,
        'unitCost', line.unit_cost,
        'sortOrder', line.sort_order,
        'groupName', line.group_name,
        'optional', line.optional,
        'selected', line.selected,
        'taxable', line.taxable
      ) order by line.sort_order)
      from public.estimate_lines line
      where line.estimate_id = est.id
    ), '[]'::jsonb)
  );
end;
$$;

create or replace function public.sign_shared_estimate(
  p_token text,
  p_signer_name text,
  p_signature text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  est public.estimates%rowtype;
  opp public.opportunities%rowtype;
  v_job_id uuid;
  v_total numeric(14, 2);
  v_subtotal numeric(14, 2);
  v_discount numeric(14, 2);
  v_taxable numeric(14, 2);
  v_code text;
  v_name text;
  v_token text;
  v_role text;
  v_needs_second boolean;
  v_fully boolean;
begin
  if p_token is null or length(trim(p_token)) < 6 then
    return null;
  end if;
  v_token := trim(p_token);

  v_name := trim(coalesce(p_signer_name, ''));
  if length(v_name) < 2 then
    raise exception 'Signer name is required';
  end if;
  if p_signature is null
     or p_signature not like 'data:image/png;base64,%'
     or length(p_signature) < 100
     or length(p_signature) > 200000 then
    raise exception 'A drawn signature is required';
  end if;

  select * into est
  from public.estimates
  where share_token = v_token
     or (second_share_token <> '' and second_share_token = v_token)
  limit 1;
  if not found then
    return null;
  end if;
  if est.status = 'declined' then
    return null;
  end if;

  if est.second_contact_id is not null
     and est.second_share_token <> ''
     and est.second_share_token = v_token
     and est.share_token is distinct from v_token then
    v_role := 'second';
  else
    v_role := 'primary';
  end if;

  v_needs_second := est.second_contact_id is not null;

  if v_role = 'second' and not v_needs_second then
    raise exception 'This proposal does not need a second signature';
  end if;

  if v_role = 'primary' and coalesce(est.signature_image, '') <> '' then
    return public.shared_estimate(v_token);
  end if;
  if v_role = 'second' and coalesce(est.second_signature_image, '') <> '' then
    return public.shared_estimate(v_token);
  end if;

  select coalesce(sum(line.quantity * line.unit_cost), 0) into v_subtotal
  from public.estimate_lines line
  where line.estimate_id = est.id
    and (coalesce(line.optional, false) = false or coalesce(line.selected, true) = true);

  if coalesce(est.discount_kind, 'percent') = 'percent' then
    v_discount := round(v_subtotal * coalesce(est.discount_value, 0) / 100, 2);
  else
    v_discount := least(v_subtotal, coalesce(est.discount_value, 0));
  end if;
  v_discount := coalesce(v_discount, 0);

  select coalesce(sum(line.quantity * line.unit_cost), 0) into v_taxable
  from public.estimate_lines line
  where line.estimate_id = est.id
    and coalesce(line.taxable, true) = true
    and (coalesce(line.optional, false) = false or coalesce(line.selected, true) = true);

  v_total := greatest(0, v_subtotal - v_discount);
  if v_subtotal > 0 then
    v_total := v_total + round(
      greatest(0, v_taxable - v_discount * (v_taxable / v_subtotal)) * coalesce(est.tax_rate, 0) / 100,
      2
    );
  end if;

  if v_role = 'second' then
    update public.estimates
    set
      second_accepted_at = coalesce(second_accepted_at, now()),
      second_signature_name = v_name,
      second_signature_image = p_signature
    where id = est.id
    returning * into est;
  else
    update public.estimates
    set
      accepted_at = coalesce(accepted_at, now()),
      signature_name = v_name,
      signature_image = p_signature
    where id = est.id
    returning * into est;
  end if;

  v_fully := (coalesce(est.signature_image, '') <> '' or est.accepted_at is not null)
    and (
      not v_needs_second
      or coalesce(est.second_signature_image, '') <> ''
      or est.second_accepted_at is not null
    );

  if not v_fully then
    return public.shared_estimate(v_token);
  end if;

  update public.estimates
  set status = 'accepted'
  where id = est.id
  returning * into est;

  if est.opportunity_id is null then
    insert into public.opportunities (
      company_id,
      name,
      client_id,
      primary_contact_id,
      stage,
      value,
      location,
      project_type,
      delivery_method,
      estimator,
      win_probability,
      next_step,
      code
    ) values (
      est.company_id,
      est.name,
      est.client_id,
      est.contact_id,
      'awarded',
      v_total,
      trim(both ', ' from concat_ws(', ', nullif(est.street, ''), nullif(est.city, ''))),
      'restoration',
      'fixed_price',
      '',
      100,
      'Job sold. Start precon.',
      est.number
    )
    returning * into opp;

    update public.estimates
    set opportunity_id = opp.id
    where id = est.id
    returning * into est;
  else
    update public.opportunities
    set
      stage = 'awarded',
      win_probability = 100,
      value = v_total,
      next_step = 'Job sold. Start precon.'
    where id = est.opportunity_id
    returning * into opp;
  end if;

  select j.id into v_job_id
  from public.jobs j
  where j.opportunity_id = opp.id
  limit 1;

  if v_job_id is null then
    v_code := coalesce(nullif(opp.code, ''), est.number);
    insert into public.jobs (
      company_id,
      opportunity_id,
      name,
      client_id,
      primary_contact_id,
      status,
      contract_value,
      start_date,
      location,
      project_manager,
      superintendent,
      owner_staff_id,
      code
    ) values (
      est.company_id,
      opp.id,
      opp.name,
      opp.client_id,
      opp.primary_contact_id,
      'precon',
      v_total,
      current_date,
      opp.location,
      coalesce(opp.estimator, ''),
      '',
      opp.owner_staff_id,
      v_code
    )
    returning id into v_job_id;
  else
    update public.jobs
    set contract_value = v_total
    where id = v_job_id;
  end if;

  if v_job_id is not null then
    update public.estimates set job_id = v_job_id where id = est.id;
  end if;

  return public.shared_estimate(v_token);
end;
$$;

create or replace function public.select_shared_estimate_line(
  p_token text,
  p_line_id uuid,
  p_selected boolean
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  est public.estimates%rowtype;
  v_token text;
begin
  if p_token is null or length(trim(p_token)) < 6 then
    return null;
  end if;
  if p_line_id is null then
    raise exception 'Line is required';
  end if;
  v_token := trim(p_token);

  select * into est
  from public.estimates
  where share_token = v_token
     or (second_share_token <> '' and second_share_token = v_token)
  limit 1;
  if not found then
    return null;
  end if;
  if est.status not in ('draft', 'sent', 'viewed') then
    return public.shared_estimate(v_token);
  end if;

  update public.estimate_lines
  set selected = coalesce(p_selected, true)
  where id = p_line_id
    and estimate_id = est.id
    and coalesce(optional, false) = true;

  return public.shared_estimate(v_token);
end;
$$;

revoke all on function public.shared_estimate(text) from public;
grant execute on function public.shared_estimate(text) to anon, authenticated;
revoke all on function public.sign_shared_estimate(text, text, text) from public;
grant execute on function public.sign_shared_estimate(text, text, text) to anon, authenticated;
revoke all on function public.select_shared_estimate_line(text, uuid, boolean) from public;
grant execute on function public.select_shared_estimate_line(text, uuid, boolean) to anon, authenticated;

-- ========== 20260825181000_job_files_grants.sql ==========
-- Grants and the job-files bucket, in case the table already exists but uploads still fail.

grant select, insert, update, delete on table public.job_files to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'job-files',
  'job-files',
  true,
  26214400,
  null
)
on conflict (id) do update
set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "public read job files" on storage.objects;
create policy "public read job files"
on storage.objects for select
to public
using (bucket_id = 'job-files');

drop policy if exists "company job files" on storage.objects;
create policy "company job files"
on storage.objects for all to authenticated
using (
  bucket_id = 'job-files'
  and (storage.foldername(name))[1] = public.current_company_id()::text
)
with check (
  bucket_id = 'job-files'
  and (storage.foldername(name))[1] = public.current_company_id()::text
);

-- ========== 20260825190000_share_link_sender.sql ==========
-- When a homeowner opens an expired or broken share link, still name the
-- contractor who sent it and give them a phone and email to reach.
-- Also keep shared estimates from 404-ing if project-manager lookup fails.

create or replace function public.document_project_manager(
  p_company_id uuid,
  p_job_id uuid,
  p_opportunity_id uuid
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  job public.jobs%rowtype;
  opp public.opportunities%rowtype;
  pm public.team_members%rowtype;
  company_phone text;
  pm_name text;
begin
  if p_job_id is not null then
    select * into job from public.jobs where id = p_job_id;
  end if;
  if coalesce(p_opportunity_id, job.opportunity_id) is not null then
    select * into opp from public.opportunities where id = coalesce(p_opportunity_id, job.opportunity_id);
  end if;
  select phone into company_phone from public.companies where id = p_company_id;

  if coalesce(job.owner_staff_id, opp.owner_staff_id) is not null then
    select * into pm
    from public.team_members
    where id = coalesce(job.owner_staff_id, opp.owner_staff_id);
  end if;
  if pm.id is null then
    select * into pm
    from public.team_members
    where company_id = p_company_id
      and lower(name) = lower(coalesce(nullif(job.project_manager, ''), nullif(job.sales_rep, ''), nullif(opp.estimator, '')))
    limit 1;
  end if;

  pm_name := coalesce(
    nullif(pm.name, ''),
    nullif(job.project_manager, ''),
    nullif(job.sales_rep, ''),
    nullif(opp.estimator, '')
  );
  if pm_name is null or pm_name = '' then
    return null;
  end if;
  return jsonb_build_object(
    'name', pm_name,
    'title', coalesce(nullif(pm.title, ''), 'Project Manager'),
    'email', coalesce(pm.email, ''),
    'phone', coalesce(nullif(pm.phone, ''), company_phone, '')
  );
exception when others then
  return null;
end;
$$;

revoke all on function public.document_project_manager(uuid, uuid, uuid) from public;

create or replace function public.shared_link_sender(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_token text;
  v_company_id uuid;
  v_job_id uuid;
  v_opp_id uuid;
  company public.companies%rowtype;
  pm jsonb;
begin
  if p_token is null or length(trim(p_token)) < 6 then
    return null;
  end if;
  v_token := trim(p_token);

  select company_id, job_id, opportunity_id
    into v_company_id, v_job_id, v_opp_id
  from public.estimates
  where share_token = v_token
  limit 1;

  if v_company_id is null then
    begin
      execute $q$
        select company_id, job_id, opportunity_id
        from public.estimates
        where second_share_token <> '' and second_share_token = $1
        limit 1
      $q$ into v_company_id, v_job_id, v_opp_id using v_token;
    exception when undefined_column then
      null;
    end;
  end if;

  if v_company_id is null then
    select i.company_id, i.job_id, e.opportunity_id
      into v_company_id, v_job_id, v_opp_id
    from public.invoices i
    left join public.estimates e on e.id = i.estimate_id
    where i.share_token = v_token
    limit 1;
  end if;

  if v_company_id is null then
    begin
      select pr.company_id, pr.job_id, j.opportunity_id
        into v_company_id, v_job_id, v_opp_id
      from public.photo_reports pr
      left join public.jobs j on j.id = pr.job_id
      where pr.share_token = v_token
      limit 1;
    exception when undefined_table then
      null;
    end;
  end if;

  if v_company_id is null then
    return null;
  end if;

  select * into company from public.companies where id = v_company_id;
  if not found then
    return null;
  end if;

  begin
    pm := public.document_project_manager(v_company_id, v_job_id, v_opp_id);
  exception when others then
    pm := null;
  end;

  return jsonb_build_object(
    'company', jsonb_build_object(
      'name', coalesce(nullif(company.name, ''), 'Your contractor'),
      'phone', coalesce(company.phone, ''),
      'email', coalesce(company.email, ''),
      'website', coalesce(company.website, '')
    ),
    'projectManager', pm
  );
end;
$$;

revoke all on function public.shared_link_sender(text) from public;
grant execute on function public.shared_link_sender(text) to anon, authenticated;

-- ========== 20260825200000_estimate_line_photos.sql ==========
-- Attach job-gallery photos to estimate line items so they print on the
-- proposal, the client share link, and the PDF.

alter table public.estimate_lines
  add column if not exists photo_ids uuid[] not null default '{}';

create or replace function public.shared_estimate(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  est public.estimates%rowtype;
  company public.companies%rowtype;
  contact_name text;
  second_name text;
  customer_name text;
  work_market text;
  v_token text;
  v_role text;
  v_owner text;
begin
  if p_token is null or length(trim(p_token)) < 6 then
    return null;
  end if;
  v_token := trim(p_token);
  select * into est
  from public.estimates
  where share_token = v_token
     or (second_share_token <> '' and second_share_token = v_token)
  limit 1;
  if not found then
    return null;
  end if;

  if est.second_contact_id is not null
     and est.second_share_token <> ''
     and est.second_share_token = v_token
     and est.share_token is distinct from v_token then
    v_role := 'second';
  else
    v_role := 'primary';
  end if;

  if est.status = 'sent' then
    update public.estimates set status = 'viewed' where id = est.id;
    est.status := 'viewed';
  end if;

  if est.status in ('sent', 'viewed', 'accepted')
     and (est.owner_signed_at is null or coalesce(est.owner_signed_name, '') = '') then
    v_owner := coalesce(
      nullif(est.owner_signed_name, ''),
      (
        select tm.name
        from public.jobs j
        join public.team_members tm on tm.id = j.owner_staff_id
        where j.id = est.job_id
        limit 1
      ),
      (
        select tm.name
        from public.opportunities o
        join public.team_members tm on tm.id = o.owner_staff_id
        where o.id = est.opportunity_id
        limit 1
      ),
      (select c.name from public.companies c where c.id = est.company_id),
      'Contractor'
    );
    update public.estimates
    set
      owner_signed_at = coalesce(owner_signed_at, sent_at, now()),
      owner_signed_name = coalesce(nullif(owner_signed_name, ''), v_owner)
    where id = est.id
    returning * into est;
  end if;

  select * into company from public.companies where id = est.company_id;
  select name into contact_name from public.contacts where id = est.contact_id;
  select name into second_name from public.contacts where id = est.second_contact_id;
  customer_name := coalesce(contact_name, 'Homeowner');
  if second_name is not null and second_name <> '' and second_name is distinct from contact_name then
    customer_name := customer_name || ' and ' || second_name;
  end if;
  select coalesce(
    (select nullif(j.market, '') from public.jobs j where j.id = est.job_id),
    (select nullif(o.market, '') from public.opportunities o where o.id = est.opportunity_id),
    'residential'
  ) into work_market;
  return jsonb_build_object(
    'customer', customer_name,
    'primaryCustomer', coalesce(contact_name, 'Homeowner'),
    'secondCustomer', second_name,
    'viewerSigner', v_role,
    'market', work_market,
    'company', jsonb_build_object(
      'name', coalesce(company.name, ''),
      'phone', coalesce(company.phone, ''),
      'email', coalesce(company.email, ''),
      'website', coalesce(company.website, ''),
      'street', coalesce(company.street, ''),
      'city', coalesce(company.city, ''),
      'state', coalesce(company.state, ''),
      'postalCode', coalesce(company.postal_code, ''),
      'licenseNumber', coalesce(company.license_number, ''),
      'logoUrl', coalesce(company.logo_url, '')
    ),
    'projectManager', public.document_project_manager(est.company_id, est.job_id, est.opportunity_id),
    'estimate', jsonb_build_object(
      'id', est.id,
      'number', est.number,
      'name', est.name,
      'clientId', est.client_id,
      'opportunityId', est.opportunity_id,
      'jobId', est.job_id,
      'contactId', est.contact_id,
      'secondContactId', est.second_contact_id,
      'status', est.status,
      'notes', '',
      'validUntil', est.valid_until,
      'sentAt', est.sent_at,
      'acceptedAt', est.accepted_at,
      'secondAcceptedAt', est.second_accepted_at,
      'ownerSignedAt', est.owner_signed_at,
      'ownerSignedName', est.owner_signed_name,
      'createdAt', est.created_at,
      'taxRate', case when work_market = 'commercial' then est.tax_rate else 0 end,
      'discountKind', est.discount_kind,
      'discountValue', est.discount_value,
      'depositKind', est.deposit_kind,
      'depositValue', est.deposit_value,
      'intro', est.intro,
      'terms', est.terms,
      'street', est.street,
      'city', est.city,
      'state', est.state,
      'postalCode', est.postal_code,
      'shareToken', est.share_token,
      'secondShareToken', est.second_share_token,
      'signatureName', coalesce(est.signature_name, ''),
      'signatureImage', coalesce(est.signature_image, ''),
      'secondSignatureName', coalesce(est.second_signature_name, ''),
      'secondSignatureImage', coalesce(est.second_signature_image, '')
    ),
    'lines', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', line.id,
        'estimateId', line.estimate_id,
        'catalogItemId', line.catalog_item_id,
        'title', line.title,
        'description', line.description,
        'quantity', line.quantity,
        'unit', line.unit,
        'unitCost', line.unit_cost,
        'sortOrder', line.sort_order,
        'groupName', line.group_name,
        'optional', line.optional,
        'selected', line.selected,
        'taxable', line.taxable,
        'photoIds', coalesce(line.photo_ids, '{}'::uuid[]),
        'photos', (
          select coalesce(jsonb_agg(
            jsonb_build_object(
              'id', photo.id,
              'imageUrl', photo.image_url,
              'caption', coalesce(photo.caption, '')
            ) order by ord.ord
          ), '[]'::jsonb)
          from unnest(coalesce(line.photo_ids, '{}'::uuid[])) with ordinality as ord(id, ord)
          join public.job_photos photo on photo.id = ord.id
        )
      ) order by line.sort_order)
      from public.estimate_lines line
      where line.estimate_id = est.id
    ), '[]'::jsonb)
  );
end;
$$;

revoke all on function public.shared_estimate(text) from public;
grant execute on function public.shared_estimate(text) to anon, authenticated;

-- ========== 20260825210000_qbwc.sql ==========
-- QuickBooks Web Connector: push approved (non-draft) invoices with line items
-- onto Customer:Job in QuickBooks Desktop so accounting does not retype them.
-- pgcrypto (crypt/gen_salt) lives in the extensions schema on hosted Supabase.

create extension if not exists pgcrypto;

create table if not exists public.qbwc_connectors (
  company_id uuid primary key references public.companies (id) on delete cascade,
  username text not null unique,
  password_hash text not null,
  owner_id uuid not null default gen_random_uuid(),
  file_id uuid not null default gen_random_uuid(),
  default_item_name text not null default 'Contract work',
  enabled boolean not null default true,
  last_connected_at timestamptz,
  last_error text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.qbwc_sessions (
  ticket uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  invoice_id uuid references public.invoices (id) on delete set null,
  step text not null default 'customer_query',
  last_error text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists qbwc_sessions_company_idx on public.qbwc_sessions (company_id, created_at desc);

alter table public.invoices
  add column if not exists qb_txn_id text not null default '';

alter table public.qbwc_connectors enable row level security;
alter table public.qbwc_sessions enable row level security;

drop policy if exists "company isolation" on public.qbwc_connectors;
create policy "company isolation" on public.qbwc_connectors
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

drop policy if exists "no client access" on public.qbwc_sessions;
create policy "no client access" on public.qbwc_sessions
  for all to authenticated
  using (false)
  with check (false);

create or replace function public.qbwc_upsert_connector(p_password text, p_item_name text default 'Contract work')
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_company uuid;
  v_row public.qbwc_connectors%rowtype;
  v_item text;
begin
  v_company := public.current_company_id();
  if v_company is null then
    raise exception 'Not signed in';
  end if;
  v_item := coalesce(nullif(trim(p_item_name), ''), 'Contract work');
  select * into v_row from public.qbwc_connectors where company_id = v_company;
  if not found then
    if coalesce(p_password, '') = '' then
      raise exception 'Set a Web Connector password';
    end if;
    insert into public.qbwc_connectors (company_id, username, password_hash, default_item_name)
    values (
      v_company,
      'truss_' || substr(replace(v_company::text, '-', ''), 1, 12),
      crypt(p_password, gen_salt('bf'::text)),
      v_item
    )
    returning * into v_row;
  else
    update public.qbwc_connectors
    set
      password_hash = case
        when coalesce(p_password, '') = '' then password_hash
        else crypt(p_password, gen_salt('bf'::text))
      end,
      default_item_name = v_item,
      enabled = true,
      updated_at = now()
    where company_id = v_company
    returning * into v_row;
  end if;
  return jsonb_build_object(
    'username', v_row.username,
    'ownerId', v_row.owner_id,
    'fileId', v_row.file_id,
    'itemName', v_row.default_item_name,
    'enabled', v_row.enabled,
    'lastConnectedAt', v_row.last_connected_at,
    'lastError', v_row.last_error
  );
end;
$$;

create or replace function public.qbwc_authenticate(p_username text, p_password text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_row public.qbwc_connectors%rowtype;
  v_ticket uuid;
begin
  if coalesce(p_username, '') = '' or coalesce(p_password, '') = '' then
    return jsonb_build_object('ok', false, 'reason', 'nvu');
  end if;
  select * into v_row
  from public.qbwc_connectors
  where username = trim(p_username)
    and enabled
    and password_hash = crypt(p_password, password_hash)
  limit 1;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'nvu');
  end if;
  delete from public.qbwc_sessions where company_id = v_row.company_id;
  insert into public.qbwc_sessions (company_id)
  values (v_row.company_id)
  returning ticket into v_ticket;
  update public.qbwc_connectors
  set last_connected_at = now(), last_error = '', updated_at = now()
  where company_id = v_row.company_id;
  return jsonb_build_object('ok', true, 'ticket', v_ticket, 'companyId', v_row.company_id);
end;
$$;

create or replace function public.qbwc_pick_invoice(p_company uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  select inv.id into v_id
  from public.invoices inv
  where inv.company_id = p_company
    and inv.qb_status = 'queued'
    and inv.status not in ('draft', 'void')
    and inv.job_id is not null
    and exists (
      select 1 from public.invoice_lines line where line.invoice_id = inv.id
    )
  order by inv.issued_at, inv.number
  limit 1;
  return v_id;
end;
$$;

create or replace function public.qbwc_invoice_payload(p_invoice uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  inv public.invoices%rowtype;
  job public.jobs%rowtype;
  company public.companies%rowtype;
  v_customer text;
  v_phone text;
  v_item text;
begin
  select * into inv from public.invoices where id = p_invoice;
  if not found then
    return null;
  end if;
  select * into job from public.jobs where id = inv.job_id;
  select * into company from public.companies where id = inv.company_id;
  select default_item_name into v_item from public.qbwc_connectors where company_id = inv.company_id;
  v_item := coalesce(nullif(trim(v_item), ''), 'Contract work');

  v_customer := coalesce(
    (select name from public.clients where id = inv.client_id),
    (select name from public.contacts where id = job.primary_contact_id),
    (select c.name
       from public.opportunities o
       join public.contacts c on c.id = o.primary_contact_id
      where o.id = job.opportunity_id),
    'Homeowner'
  );
  v_phone := coalesce(
    (select phone from public.contacts where id = job.primary_contact_id),
    company.phone,
    ''
  );

  return jsonb_build_object(
    'invoiceId', inv.id,
    'number', inv.number,
    'name', inv.name,
    'issuedAt', inv.issued_at,
    'dueAt', inv.due_at,
    'notes', inv.notes,
    'customerName', v_customer,
    'jobCode', coalesce(job.code, ''),
    'jobName', coalesce(job.name, ''),
    'street', coalesce(job.street, ''),
    'city', coalesce(job.city, ''),
    'state', coalesce(job.state, ''),
    'postalCode', coalesce(job.postal_code, ''),
    'phone', coalesce(v_phone, ''),
    'itemName', v_item,
    'lines', (
      select coalesce(jsonb_agg(
        jsonb_build_object(
          'description', line.description,
          'quantity', line.quantity,
          'unit', line.unit,
          'unitCost', line.unit_cost
        ) order by line.sort_order
      ), '[]'::jsonb)
      from public.invoice_lines line
      where line.invoice_id = inv.id
    )
  );
end;
$$;

create or replace function public.qbwc_next_work(p_ticket uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  sess public.qbwc_sessions%rowtype;
  v_invoice uuid;
  v_payload jsonb;
begin
  select * into sess from public.qbwc_sessions where ticket = p_ticket;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'ticket');
  end if;
  if sess.invoice_id is null then
    v_invoice := public.qbwc_pick_invoice(sess.company_id);
    if v_invoice is null then
      return jsonb_build_object('ok', true, 'done', true);
    end if;
    update public.qbwc_sessions
    set invoice_id = v_invoice, step = 'customer_query', last_error = '', updated_at = now()
    where ticket = p_ticket
    returning * into sess;
  end if;
  v_payload := public.qbwc_invoice_payload(sess.invoice_id);
  if v_payload is null then
    update public.qbwc_sessions
    set invoice_id = null, step = 'customer_query', updated_at = now()
    where ticket = p_ticket;
    return jsonb_build_object('ok', true, 'done', true);
  end if;
  return jsonb_build_object(
    'ok', true,
    'done', false,
    'ticket', sess.ticket,
    'step', sess.step,
    'work', v_payload
  );
end;
$$;

create or replace function public.qbwc_apply_response(
  p_ticket uuid,
  p_action text,
  p_next_step text default '',
  p_txn_id text default '',
  p_error text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  sess public.qbwc_sessions%rowtype;
begin
  select * into sess from public.qbwc_sessions where ticket = p_ticket;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'ticket');
  end if;

  if p_action = 'next' and coalesce(p_next_step, '') <> '' then
    update public.qbwc_sessions
    set step = p_next_step, last_error = '', updated_at = now()
    where ticket = p_ticket;
    return jsonb_build_object('ok', true);
  end if;

  if p_action = 'complete' and sess.invoice_id is not null then
    update public.invoices
    set qb_status = 'entered', qb_txn_id = coalesce(p_txn_id, '')
    where id = sess.invoice_id;
    update public.qbwc_sessions
    set invoice_id = null, step = 'customer_query', last_error = '', updated_at = now()
    where ticket = p_ticket;
    update public.qbwc_connectors
    set last_error = '', updated_at = now()
    where company_id = sess.company_id;
    return jsonb_build_object('ok', true, 'entered', sess.invoice_id);
  end if;

  if p_action = 'fail' then
    if sess.invoice_id is not null then
      update public.invoices
      set qb_status = 'error'
      where id = sess.invoice_id;
    end if;
    update public.qbwc_sessions
    set last_error = coalesce(p_error, 'QuickBooks rejected the request'),
        invoice_id = null,
        step = 'customer_query',
        updated_at = now()
    where ticket = p_ticket;
    update public.qbwc_connectors
    set last_error = coalesce(p_error, 'QuickBooks rejected the request'), updated_at = now()
    where company_id = sess.company_id;
    return jsonb_build_object('ok', true, 'failed', sess.invoice_id);
  end if;

  return jsonb_build_object('ok', false, 'reason', 'action');
end;
$$;

create or replace function public.qbwc_get_last_error(p_ticket uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_error text;
begin
  select last_error into v_error from public.qbwc_sessions where ticket = p_ticket;
  if v_error is null then
    return 'That Web Connector session is no longer open. Run the application again.';
  end if;
  if v_error = '' then
    return '';
  end if;
  return v_error;
end;
$$;

create or replace function public.qbwc_close(p_ticket uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public.qbwc_sessions where ticket = p_ticket;
  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.qbwc_upsert_connector(text, text) from public;
grant execute on function public.qbwc_upsert_connector(text, text) to authenticated;

revoke all on function public.qbwc_authenticate(text, text) from public;
grant execute on function public.qbwc_authenticate(text, text) to anon, authenticated;

revoke all on function public.qbwc_pick_invoice(uuid) from public;

revoke all on function public.qbwc_invoice_payload(uuid) from public;

revoke all on function public.qbwc_next_work(uuid) from public;
grant execute on function public.qbwc_next_work(uuid) to anon, authenticated;

revoke all on function public.qbwc_apply_response(uuid, text, text, text, text) from public;
grant execute on function public.qbwc_apply_response(uuid, text, text, text, text) to anon, authenticated;

revoke all on function public.qbwc_get_last_error(uuid) from public;
grant execute on function public.qbwc_get_last_error(uuid) to anon, authenticated;

revoke all on function public.qbwc_close(uuid) from public;
grant execute on function public.qbwc_close(uuid) to anon, authenticated;

-- ========== 20260825220000_qbwc_pgcrypto.sql ==========
-- pgcrypto's crypt/gen_salt live in the extensions schema on hosted Supabase.
-- qbwc_upsert_connector used search_path = public only, so gen_salt(unknown)
-- did not exist when creating a Web Connector password.

create extension if not exists pgcrypto;

create or replace function public.qbwc_upsert_connector(p_password text, p_item_name text default 'Contract work')
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_company uuid;
  v_row public.qbwc_connectors%rowtype;
  v_item text;
begin
  v_company := public.current_company_id();
  if v_company is null then
    raise exception 'Not signed in';
  end if;
  v_item := coalesce(nullif(trim(p_item_name), ''), 'Contract work');
  select * into v_row from public.qbwc_connectors where company_id = v_company;
  if not found then
    if coalesce(p_password, '') = '' then
      raise exception 'Set a Web Connector password';
    end if;
    insert into public.qbwc_connectors (company_id, username, password_hash, default_item_name)
    values (
      v_company,
      'truss_' || substr(replace(v_company::text, '-', ''), 1, 12),
      crypt(p_password, gen_salt('bf'::text)),
      v_item
    )
    returning * into v_row;
  else
    update public.qbwc_connectors
    set
      password_hash = case
        when coalesce(p_password, '') = '' then password_hash
        else crypt(p_password, gen_salt('bf'::text))
      end,
      default_item_name = v_item,
      enabled = true,
      updated_at = now()
    where company_id = v_company
    returning * into v_row;
  end if;
  return jsonb_build_object(
    'username', v_row.username,
    'ownerId', v_row.owner_id,
    'fileId', v_row.file_id,
    'itemName', v_row.default_item_name,
    'enabled', v_row.enabled,
    'lastConnectedAt', v_row.last_connected_at,
    'lastError', v_row.last_error
  );
end;
$$;

create or replace function public.qbwc_authenticate(p_username text, p_password text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_row public.qbwc_connectors%rowtype;
  v_ticket uuid;
begin
  if coalesce(p_username, '') = '' or coalesce(p_password, '') = '' then
    return jsonb_build_object('ok', false, 'reason', 'nvu');
  end if;
  select * into v_row
  from public.qbwc_connectors
  where username = trim(p_username)
    and enabled
    and password_hash = crypt(p_password, password_hash)
  limit 1;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'nvu');
  end if;
  delete from public.qbwc_sessions where company_id = v_row.company_id;
  insert into public.qbwc_sessions (company_id)
  values (v_row.company_id)
  returning ticket into v_ticket;
  update public.qbwc_connectors
  set last_connected_at = now(), last_error = '', updated_at = now()
  where company_id = v_row.company_id;
  return jsonb_build_object('ok', true, 'ticket', v_ticket, 'companyId', v_row.company_id);
end;
$$;

revoke all on function public.qbwc_upsert_connector(text, text) from public;
grant execute on function public.qbwc_upsert_connector(text, text) to authenticated;

revoke all on function public.qbwc_authenticate(text, text) from public;
grant execute on function public.qbwc_authenticate(text, text) to anon, authenticated;

-- ========== 20260825230000_qbwc_queue.sql ==========
-- Web Connector only posts invoices that accounting pushed onto the queue.
-- qb_status = 'queued' (not every unentered invoice).

create or replace function public.qbwc_pick_invoice(p_company uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  select inv.id into v_id
  from public.invoices inv
  where inv.company_id = p_company
    and inv.qb_status = 'queued'
    and inv.status not in ('draft', 'void')
    and inv.job_id is not null
    and exists (
      select 1 from public.invoice_lines line where line.invoice_id = inv.id
    )
  order by inv.issued_at, inv.number
  limit 1;
  return v_id;
end;
$$;

-- ========== 20260825240000_qbwc_expenses_payments.sql ==========
-- Web Connector: queue expenses (check / credit card charge) and payments
-- (receive payment against the QuickBooks invoice TxnID).

alter table public.qbwc_connectors
  add column if not exists bank_account_name text not null default 'Checking';

alter table public.qbwc_connectors
  add column if not exists cc_account_name text not null default 'Credit Card';

alter table public.qbwc_sessions
  add column if not exists expense_id uuid references public.expenses (id) on delete set null;

alter table public.qbwc_sessions
  add column if not exists payment_id uuid references public.payments (id) on delete set null;

alter table public.expenses
  add column if not exists qb_txn_id text not null default '';

alter table public.payments
  add column if not exists qb_txn_id text not null default '';

create or replace function public.qbwc_pick_invoice(p_company uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  select inv.id into v_id
  from public.invoices inv
  where inv.company_id = p_company
    and inv.qb_status = 'queued'
    and inv.status not in ('draft', 'void')
    and inv.job_id is not null
    and exists (
      select 1 from public.invoice_lines line where line.invoice_id = inv.id
    )
  order by inv.issued_at, inv.number
  limit 1;
  return v_id;
end;
$$;

create or replace function public.qbwc_pick_expense(p_company uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  select exp.id into v_id
  from public.expenses exp
  where exp.company_id = p_company
    and exp.qb_status = 'queued'
    and exp.amount > 0
    and coalesce(trim(exp.vendor), '') <> ''
  order by exp.incurred_at, exp.number
  limit 1;
  return v_id;
end;
$$;

create or replace function public.qbwc_pick_payment(p_company uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  select pay.id into v_id
  from public.payments pay
  left join public.invoices inv on inv.id = pay.invoice_id
  where pay.company_id = p_company
    and pay.qb_status = 'queued'
    and pay.amount > 0
    and (
      (
        pay.invoice_id is not null
        and inv.qb_status = 'entered'
        and coalesce(inv.qb_txn_id, '') <> ''
      )
      or (pay.invoice_id is null and pay.job_id is not null)
    )
  order by pay.paid_at, pay.id
  limit 1;
  return v_id;
end;
$$;

create or replace function public.qbwc_invoice_payload(p_invoice uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  inv public.invoices%rowtype;
  job public.jobs%rowtype;
  company public.companies%rowtype;
  v_customer text;
  v_phone text;
  v_item text;
begin
  select * into inv from public.invoices where id = p_invoice;
  if not found then
    return null;
  end if;
  select * into job from public.jobs where id = inv.job_id;
  select * into company from public.companies where id = inv.company_id;
  select default_item_name into v_item from public.qbwc_connectors where company_id = inv.company_id;
  v_item := coalesce(nullif(trim(v_item), ''), 'Contract work');

  v_customer := coalesce(
    (select name from public.clients where id = inv.client_id),
    (select name from public.contacts where id = job.primary_contact_id),
    (select c.name
       from public.opportunities o
       join public.contacts c on c.id = o.primary_contact_id
      where o.id = job.opportunity_id),
    'Homeowner'
  );
  v_phone := coalesce(
    (select phone from public.contacts where id = job.primary_contact_id),
    company.phone,
    ''
  );

  return jsonb_build_object(
    'kind', 'invoice',
    'invoiceId', inv.id,
    'number', inv.number,
    'name', inv.name,
    'issuedAt', inv.issued_at,
    'dueAt', inv.due_at,
    'notes', inv.notes,
    'customerName', v_customer,
    'jobCode', coalesce(job.code, ''),
    'jobName', coalesce(job.name, ''),
    'street', coalesce(job.street, ''),
    'city', coalesce(job.city, ''),
    'state', coalesce(job.state, ''),
    'postalCode', coalesce(job.postal_code, ''),
    'phone', coalesce(v_phone, ''),
    'itemName', v_item,
    'lines', (
      select coalesce(jsonb_agg(
        jsonb_build_object(
          'description', line.description,
          'quantity', line.quantity,
          'unit', line.unit,
          'unitCost', line.unit_cost
        ) order by line.sort_order
      ), '[]'::jsonb)
      from public.invoice_lines line
      where line.invoice_id = inv.id
    )
  );
end;
$$;

create or replace function public.qbwc_expense_payload(p_expense uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  exp public.expenses%rowtype;
  job public.jobs%rowtype;
  company public.companies%rowtype;
  conn public.qbwc_connectors%rowtype;
  v_customer text;
  v_phone text;
  v_account text;
  v_pay text;
  v_pay_account text;
begin
  select * into exp from public.expenses where id = p_expense;
  if not found then
    return null;
  end if;
  select * into job from public.jobs where id = exp.job_id;
  select * into company from public.companies where id = exp.company_id;
  select * into conn from public.qbwc_connectors where company_id = exp.company_id;

  v_account := case exp.account
    when 'materials' then 'Job materials'
    when 'subcontractors' then 'Subcontractors'
    when 'equipment_rental' then 'Equipment rental'
    when 'dumpsters' then 'Dumpsters / disposal'
    when 'permits' then 'Permits & fees'
    when 'labor' then 'Direct labor'
    when 'fuel' then 'Fuel'
    when 'office' then 'Office / overhead'
    when 'insurance' then 'Insurance'
    else 'Other'
  end;
  v_pay := case when exp.method = 'credit_card' then 'credit_card' else 'check' end;
  v_pay_account := case
    when v_pay = 'credit_card' then coalesce(nullif(trim(conn.cc_account_name), ''), 'Credit Card')
    else coalesce(nullif(trim(conn.bank_account_name), ''), 'Checking')
  end;

  v_customer := coalesce(
    (select name from public.contacts where id = job.primary_contact_id),
    (select c.name
       from public.opportunities o
       join public.contacts c on c.id = o.primary_contact_id
      where o.id = job.opportunity_id),
    (select name from public.clients where id = (
      select client_id from public.opportunities where id = job.opportunity_id
    )),
    'Homeowner'
  );
  v_phone := coalesce(
    (select phone from public.contacts where id = job.primary_contact_id),
    company.phone,
    ''
  );

  return jsonb_build_object(
    'kind', 'expense',
    'expenseId', exp.id,
    'number', exp.number,
    'vendor', exp.vendor,
    'accountName', v_account,
    'amount', exp.amount,
    'payWith', v_pay,
    'txnDate', exp.incurred_at,
    'memo', coalesce(exp.memo, ''),
    'payAccount', v_pay_account,
    'customerName', v_customer,
    'jobCode', coalesce(job.code, ''),
    'jobName', coalesce(job.name, ''),
    'street', coalesce(job.street, ''),
    'city', coalesce(job.city, ''),
    'state', coalesce(job.state, ''),
    'postalCode', coalesce(job.postal_code, ''),
    'phone', coalesce(v_phone, ''),
    'hasJob', job.id is not null
  );
end;
$$;

create or replace function public.qbwc_payment_payload(p_payment uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  pay public.payments%rowtype;
  inv public.invoices%rowtype;
  job public.jobs%rowtype;
  conn public.qbwc_connectors%rowtype;
  v_customer text;
  v_job uuid;
begin
  select * into pay from public.payments where id = p_payment;
  if not found then
    return null;
  end if;
  if pay.invoice_id is not null then
    select * into inv from public.invoices where id = pay.invoice_id;
  end if;
  v_job := coalesce(pay.job_id, inv.job_id);
  select * into job from public.jobs where id = v_job;
  select * into conn from public.qbwc_connectors where company_id = pay.company_id;

  v_customer := coalesce(
    (select name from public.clients where id = inv.client_id),
    (select name from public.contacts where id = job.primary_contact_id),
    (select c.name
       from public.opportunities o
       join public.contacts c on c.id = o.primary_contact_id
      where o.id = job.opportunity_id),
    'Homeowner'
  );

  return jsonb_build_object(
    'kind', 'payment',
    'paymentId', pay.id,
    'amount', pay.amount,
    'txnDate', pay.paid_at,
    'reference', coalesce(pay.reference, ''),
    'memo', coalesce(inv.number, pay.reference, ''),
    'customerName', v_customer,
    'jobCode', coalesce(job.code, ''),
    'jobName', coalesce(job.name, ''),
    'invoiceNumber', coalesce(inv.number, ''),
    'invoiceTxnId', coalesce(inv.qb_txn_id, ''),
    'depositAccount', coalesce(nullif(trim(conn.bank_account_name), ''), 'Checking'),
    'hasJob', job.id is not null
  );
end;
$$;

create or replace function public.qbwc_next_work(p_ticket uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  sess public.qbwc_sessions%rowtype;
  v_invoice uuid;
  v_expense uuid;
  v_payment uuid;
  v_payload jsonb;
begin
  select * into sess from public.qbwc_sessions where ticket = p_ticket;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'ticket');
  end if;

  if sess.invoice_id is null and sess.expense_id is null and sess.payment_id is null then
    v_invoice := public.qbwc_pick_invoice(sess.company_id);
    if v_invoice is not null then
      update public.qbwc_sessions
      set invoice_id = v_invoice, expense_id = null, payment_id = null,
          step = 'customer_query', last_error = '', updated_at = now()
      where ticket = p_ticket
      returning * into sess;
    else
      v_expense := public.qbwc_pick_expense(sess.company_id);
      if v_expense is not null then
        update public.qbwc_sessions
        set expense_id = v_expense, invoice_id = null, payment_id = null,
            step = 'vendor_query', last_error = '', updated_at = now()
        where ticket = p_ticket
        returning * into sess;
      else
        v_payment := public.qbwc_pick_payment(sess.company_id);
        if v_payment is not null then
          update public.qbwc_sessions
          set payment_id = v_payment, invoice_id = null, expense_id = null,
              step = 'customer_query', last_error = '', updated_at = now()
          where ticket = p_ticket
          returning * into sess;
        else
          return jsonb_build_object('ok', true, 'done', true);
        end if;
      end if;
    end if;
  end if;

  if sess.invoice_id is not null then
    v_payload := public.qbwc_invoice_payload(sess.invoice_id);
  elsif sess.expense_id is not null then
    v_payload := public.qbwc_expense_payload(sess.expense_id);
  else
    v_payload := public.qbwc_payment_payload(sess.payment_id);
  end if;

  if v_payload is null then
    update public.qbwc_sessions
    set invoice_id = null, expense_id = null, payment_id = null,
        step = 'customer_query', updated_at = now()
    where ticket = p_ticket;
    return jsonb_build_object('ok', true, 'done', true);
  end if;

  return jsonb_build_object(
    'ok', true,
    'done', false,
    'ticket', sess.ticket,
    'step', sess.step,
    'work', v_payload
  );
end;
$$;

create or replace function public.qbwc_apply_response(
  p_ticket uuid,
  p_action text,
  p_next_step text default '',
  p_txn_id text default '',
  p_error text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  sess public.qbwc_sessions%rowtype;
begin
  select * into sess from public.qbwc_sessions where ticket = p_ticket;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'ticket');
  end if;

  if p_action = 'next' and coalesce(p_next_step, '') <> '' then
    update public.qbwc_sessions
    set step = p_next_step, last_error = '', updated_at = now()
    where ticket = p_ticket;
    return jsonb_build_object('ok', true);
  end if;

  if p_action = 'complete' then
    if sess.invoice_id is not null then
      update public.invoices
      set qb_status = 'entered', qb_txn_id = coalesce(p_txn_id, '')
      where id = sess.invoice_id;
    elsif sess.expense_id is not null then
      update public.expenses
      set qb_status = 'entered', qb_txn_id = coalesce(p_txn_id, '')
      where id = sess.expense_id;
    elsif sess.payment_id is not null then
      update public.payments
      set qb_status = 'entered', qb_txn_id = coalesce(p_txn_id, '')
      where id = sess.payment_id;
    else
      return jsonb_build_object('ok', false, 'reason', 'action');
    end if;
    update public.qbwc_sessions
    set invoice_id = null, expense_id = null, payment_id = null,
        step = 'customer_query', last_error = '', updated_at = now()
    where ticket = p_ticket;
    update public.qbwc_connectors
    set last_error = '', updated_at = now()
    where company_id = sess.company_id;
    return jsonb_build_object('ok', true);
  end if;

  if p_action = 'fail' then
    if sess.invoice_id is not null then
      update public.invoices set qb_status = 'error' where id = sess.invoice_id;
    end if;
    if sess.expense_id is not null then
      update public.expenses set qb_status = 'error' where id = sess.expense_id;
    end if;
    if sess.payment_id is not null then
      update public.payments set qb_status = 'error' where id = sess.payment_id;
    end if;
    update public.qbwc_sessions
    set last_error = coalesce(p_error, 'QuickBooks rejected the request'),
        invoice_id = null, expense_id = null, payment_id = null,
        step = 'customer_query',
        updated_at = now()
    where ticket = p_ticket;
    update public.qbwc_connectors
    set last_error = coalesce(p_error, 'QuickBooks rejected the request'), updated_at = now()
    where company_id = sess.company_id;
    return jsonb_build_object('ok', true);
  end if;

  return jsonb_build_object('ok', false, 'reason', 'action');
end;
$$;

revoke all on function public.qbwc_pick_expense(uuid) from public;
revoke all on function public.qbwc_pick_payment(uuid) from public;
revoke all on function public.qbwc_expense_payload(uuid) from public;
revoke all on function public.qbwc_payment_payload(uuid) from public;
revoke all on function public.qbwc_next_work(uuid) from public;
grant execute on function public.qbwc_next_work(uuid) to anon, authenticated;
revoke all on function public.qbwc_apply_response(uuid, text, text, text, text) from public;
grant execute on function public.qbwc_apply_response(uuid, text, text, text, text) to anon, authenticated;

-- ========== 20260825250000_qbwc_customer_alias.sql ==========
-- When the homeowner/client name already exists as a Vendor (or Other Name),
-- CustomerAdd cannot reuse it. Remember the customer ListID / an aliased
-- customer name on the session so the job hangs under a real Customer.

alter table public.qbwc_sessions
  add column if not exists resolved_customer text not null default '';

alter table public.qbwc_sessions
  add column if not exists resolved_customer_list_id text not null default '';

alter table public.qbwc_sessions
  add column if not exists resolved_job_list_id text not null default '';

create or replace function public.qbwc_next_work(p_ticket uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  sess public.qbwc_sessions%rowtype;
  v_invoice uuid;
  v_expense uuid;
  v_payment uuid;
  v_payload jsonb;
begin
  select * into sess from public.qbwc_sessions where ticket = p_ticket;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'ticket');
  end if;

  if sess.invoice_id is null and sess.expense_id is null and sess.payment_id is null then
    v_invoice := public.qbwc_pick_invoice(sess.company_id);
    if v_invoice is not null then
      update public.qbwc_sessions
      set invoice_id = v_invoice, expense_id = null, payment_id = null,
          step = 'customer_query', last_error = '',
          resolved_customer = '', resolved_customer_list_id = '', resolved_job_list_id = '',
          updated_at = now()
      where ticket = p_ticket
      returning * into sess;
    else
      v_expense := public.qbwc_pick_expense(sess.company_id);
      if v_expense is not null then
        update public.qbwc_sessions
        set expense_id = v_expense, invoice_id = null, payment_id = null,
            step = 'vendor_query', last_error = '',
            resolved_customer = '', resolved_customer_list_id = '', resolved_job_list_id = '',
            updated_at = now()
        where ticket = p_ticket
        returning * into sess;
      else
        v_payment := public.qbwc_pick_payment(sess.company_id);
        if v_payment is not null then
          update public.qbwc_sessions
          set payment_id = v_payment, invoice_id = null, expense_id = null,
              step = 'customer_query', last_error = '',
              resolved_customer = '', resolved_customer_list_id = '', resolved_job_list_id = '',
              updated_at = now()
          where ticket = p_ticket
          returning * into sess;
        else
          return jsonb_build_object('ok', true, 'done', true);
        end if;
      end if;
    end if;
  end if;

  if sess.invoice_id is not null then
    v_payload := public.qbwc_invoice_payload(sess.invoice_id);
  elsif sess.expense_id is not null then
    v_payload := public.qbwc_expense_payload(sess.expense_id);
  else
    v_payload := public.qbwc_payment_payload(sess.payment_id);
  end if;

  if v_payload is null then
    update public.qbwc_sessions
    set invoice_id = null, expense_id = null, payment_id = null,
        step = 'customer_query',
        resolved_customer = '', resolved_customer_list_id = '', resolved_job_list_id = '',
        updated_at = now()
    where ticket = p_ticket;
    return jsonb_build_object('ok', true, 'done', true);
  end if;

  if coalesce(sess.resolved_customer, '') <> '' then
    v_payload := jsonb_set(v_payload, '{customerName}', to_jsonb(sess.resolved_customer));
  end if;
  if coalesce(sess.resolved_customer_list_id, '') <> '' then
    v_payload := v_payload || jsonb_build_object('customerListId', sess.resolved_customer_list_id);
  end if;
  if coalesce(sess.resolved_job_list_id, '') <> '' then
    v_payload := v_payload || jsonb_build_object('jobListId', sess.resolved_job_list_id);
  end if;

  return jsonb_build_object(
    'ok', true,
    'done', false,
    'ticket', sess.ticket,
    'step', sess.step,
    'work', v_payload
  );
end;
$$;

drop function if exists public.qbwc_apply_response(uuid, text, text, text, text);

create or replace function public.qbwc_apply_response(
  p_ticket uuid,
  p_action text,
  p_next_step text default '',
  p_txn_id text default '',
  p_error text default '',
  p_customer_name text default '',
  p_customer_list_id text default '',
  p_job_list_id text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  sess public.qbwc_sessions%rowtype;
begin
  select * into sess from public.qbwc_sessions where ticket = p_ticket;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'ticket');
  end if;

  if p_action = 'next' and coalesce(p_next_step, '') <> '' then
    update public.qbwc_sessions
    set step = p_next_step,
        last_error = '',
        resolved_customer = case
          when coalesce(p_customer_name, '') <> '' then p_customer_name
          else resolved_customer
        end,
        resolved_customer_list_id = case
          when coalesce(p_customer_list_id, '') <> '' then p_customer_list_id
          else resolved_customer_list_id
        end,
        resolved_job_list_id = case
          when coalesce(p_job_list_id, '') <> '' then p_job_list_id
          else resolved_job_list_id
        end,
        updated_at = now()
    where ticket = p_ticket;
    return jsonb_build_object('ok', true);
  end if;

  if p_action = 'complete' then
    if sess.invoice_id is not null then
      update public.invoices
      set qb_status = 'entered', qb_txn_id = coalesce(p_txn_id, '')
      where id = sess.invoice_id;
    elsif sess.expense_id is not null then
      update public.expenses
      set qb_status = 'entered', qb_txn_id = coalesce(p_txn_id, '')
      where id = sess.expense_id;
    elsif sess.payment_id is not null then
      update public.payments
      set qb_status = 'entered', qb_txn_id = coalesce(p_txn_id, '')
      where id = sess.payment_id;
    else
      return jsonb_build_object('ok', false, 'reason', 'action');
    end if;
    update public.qbwc_sessions
    set invoice_id = null, expense_id = null, payment_id = null,
        step = 'customer_query', last_error = '',
        resolved_customer = '', resolved_customer_list_id = '', resolved_job_list_id = '',
        updated_at = now()
    where ticket = p_ticket;
    update public.qbwc_connectors
    set last_error = '', updated_at = now()
    where company_id = sess.company_id;
    return jsonb_build_object('ok', true);
  end if;

  if p_action = 'fail' then
    if sess.invoice_id is not null then
      update public.invoices set qb_status = 'error' where id = sess.invoice_id;
    end if;
    if sess.expense_id is not null then
      update public.expenses set qb_status = 'error' where id = sess.expense_id;
    end if;
    if sess.payment_id is not null then
      update public.payments set qb_status = 'error' where id = sess.payment_id;
    end if;
    update public.qbwc_sessions
    set last_error = coalesce(p_error, 'QuickBooks rejected the request'),
        invoice_id = null, expense_id = null, payment_id = null,
        step = 'customer_query',
        resolved_customer = '', resolved_customer_list_id = '', resolved_job_list_id = '',
        updated_at = now()
    where ticket = p_ticket;
    update public.qbwc_connectors
    set last_error = coalesce(p_error, 'QuickBooks rejected the request'), updated_at = now()
    where company_id = sess.company_id;
    return jsonb_build_object('ok', true);
  end if;

  return jsonb_build_object('ok', false, 'reason', 'action');
end;
$$;

revoke all on function public.qbwc_next_work(uuid) from public;
grant execute on function public.qbwc_next_work(uuid) to anon, authenticated;
revoke all on function public.qbwc_apply_response(uuid, text, text, text, text, text, text, text) from public;
grant execute on function public.qbwc_apply_response(uuid, text, text, text, text, text, text, text) to anon, authenticated;

-- ========== 20260825260000_qb_vendors.sql ==========
-- Pull QuickBooks Desktop vendors into Truss so expense payees are a dropdown
-- of names that already exist in the company file.

create table if not exists public.qb_vendors (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  list_id text not null default '',
  name text not null,
  is_active boolean not null default true,
  synced_at timestamptz not null default now(),
  company_name text not null default '',
  first_name text not null default '',
  last_name text not null default '',
  street text not null default '',
  street2 text not null default '',
  city text not null default '',
  state text not null default '',
  postal_code text not null default '',
  phone text not null default '',
  alt_phone text not null default '',
  fax text not null default '',
  email text not null default '',
  contact text not null default '',
  account_number text not null default '',
  vendor_type text not null default '',
  terms text not null default '',
  tax_id text not null default '',
  credit_limit text not null default '',
  balance text not null default '',
  notes text not null default ''
);

alter table public.qb_vendors
  add column if not exists company_name text not null default '',
  add column if not exists first_name text not null default '',
  add column if not exists last_name text not null default '',
  add column if not exists street text not null default '',
  add column if not exists street2 text not null default '',
  add column if not exists city text not null default '',
  add column if not exists state text not null default '',
  add column if not exists postal_code text not null default '',
  add column if not exists phone text not null default '',
  add column if not exists alt_phone text not null default '',
  add column if not exists fax text not null default '',
  add column if not exists email text not null default '',
  add column if not exists contact text not null default '',
  add column if not exists account_number text not null default '',
  add column if not exists vendor_type text not null default '',
  add column if not exists terms text not null default '',
  add column if not exists tax_id text not null default '',
  add column if not exists credit_limit text not null default '',
  add column if not exists balance text not null default '',
  add column if not exists notes text not null default '';

create unique index if not exists qb_vendors_company_list_id_idx
  on public.qb_vendors (company_id, list_id);

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'qb_vendors_company_list_id_key'
  ) then
    alter table public.qb_vendors
      add constraint qb_vendors_company_list_id_key unique using index qb_vendors_company_list_id_idx;
  end if;
end $$;

create index if not exists qb_vendors_company_name_idx
  on public.qb_vendors (company_id, lower(name));

alter table public.qb_vendors enable row level security;

drop policy if exists "company isolation" on public.qb_vendors;
create policy "company isolation" on public.qb_vendors
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

alter table public.qbwc_connectors
  add column if not exists vendor_sync_requested boolean not null default true;

alter table public.qbwc_connectors
  add column if not exists vendors_synced_at timestamptz;

alter table public.qbwc_sessions
  add column if not exists vendor_sync boolean not null default false;

alter table public.qbwc_sessions
  add column if not exists vendor_iterator_id text not null default '';

alter table public.qbwc_sessions
  add column if not exists vendor_sync_started_at timestamptz;

create or replace function public.qbwc_request_vendor_sync()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company uuid;
begin
  v_company := public.current_company_id();
  if v_company is null then
    raise exception 'Not signed in';
  end if;
  update public.qbwc_connectors
  set vendor_sync_requested = true, updated_at = now()
  where company_id = v_company;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'connector');
  end if;
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.qbwc_save_vendors(
  p_ticket uuid,
  p_vendors jsonb default '[]'::jsonb,
  p_iterator_id text default '',
  p_done boolean default false,
  p_abort boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  sess public.qbwc_sessions%rowtype;
  item jsonb;
  v_name text;
  v_list text;
  v_active boolean;
  v_started timestamptz;
begin
  select * into sess from public.qbwc_sessions where ticket = p_ticket;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'ticket');
  end if;

  if p_abort then
    update public.qbwc_sessions
    set vendor_sync = false, vendor_iterator_id = '', step = 'customer_query', updated_at = now()
    where ticket = p_ticket;
    return jsonb_build_object('ok', true, 'aborted', true);
  end if;

  for item in select value from jsonb_array_elements(coalesce(p_vendors, '[]'::jsonb))
  loop
    v_name := nullif(trim(coalesce(item->>'name', '')), '');
    if v_name is null then
      continue;
    end if;
    v_list := coalesce(nullif(trim(item->>'listId'), ''), '');
    v_active := coalesce((item->>'isActive')::boolean, true);
    if v_list = '' then
      continue;
    end if;
    insert into public.qb_vendors (
      company_id, list_id, name, is_active, synced_at,
      company_name, first_name, last_name, street, street2, city, state, postal_code,
      phone, alt_phone, fax, email, contact, account_number, vendor_type, terms,
      tax_id, credit_limit, balance, notes
    )
    values (
      sess.company_id, v_list, v_name, v_active, now(),
      coalesce(nullif(trim(item->>'companyName'), ''), ''),
      coalesce(nullif(trim(item->>'firstName'), ''), ''),
      coalesce(nullif(trim(item->>'lastName'), ''), ''),
      coalesce(nullif(trim(item->>'street'), ''), ''),
      coalesce(nullif(trim(item->>'street2'), ''), ''),
      coalesce(nullif(trim(item->>'city'), ''), ''),
      coalesce(nullif(trim(item->>'state'), ''), ''),
      coalesce(nullif(trim(item->>'postalCode'), ''), ''),
      coalesce(nullif(trim(item->>'phone'), ''), ''),
      coalesce(nullif(trim(item->>'altPhone'), ''), ''),
      coalesce(nullif(trim(item->>'fax'), ''), ''),
      coalesce(nullif(trim(item->>'email'), ''), ''),
      coalesce(nullif(trim(item->>'contact'), ''), ''),
      coalesce(nullif(trim(item->>'accountNumber'), ''), ''),
      coalesce(nullif(trim(item->>'vendorType'), ''), ''),
      coalesce(nullif(trim(item->>'terms'), ''), ''),
      coalesce(nullif(trim(item->>'taxId'), ''), ''),
      coalesce(nullif(trim(item->>'creditLimit'), ''), ''),
      coalesce(nullif(trim(item->>'balance'), ''), ''),
      coalesce(nullif(trim(item->>'notes'), ''), '')
    )
    on conflict (company_id, list_id)
    do update set
      name = excluded.name,
      is_active = excluded.is_active,
      synced_at = now(),
      company_name = excluded.company_name,
      first_name = excluded.first_name,
      last_name = excluded.last_name,
      street = excluded.street,
      street2 = excluded.street2,
      city = excluded.city,
      state = excluded.state,
      postal_code = excluded.postal_code,
      phone = excluded.phone,
      alt_phone = excluded.alt_phone,
      fax = excluded.fax,
      email = excluded.email,
      contact = excluded.contact,
      account_number = excluded.account_number,
      vendor_type = excluded.vendor_type,
      terms = excluded.terms,
      tax_id = excluded.tax_id,
      credit_limit = excluded.credit_limit,
      balance = excluded.balance,
      notes = excluded.notes;
  end loop;

  if p_done then
    v_started := coalesce(sess.vendor_sync_started_at, now() - interval '1 second');
    update public.qb_vendors
    set is_active = false
    where company_id = sess.company_id
      and synced_at < v_started;
    update public.qbwc_connectors
    set vendors_synced_at = now(), vendor_sync_requested = false, last_error = '', updated_at = now()
    where company_id = sess.company_id;
    update public.qbwc_sessions
    set vendor_sync = false, vendor_iterator_id = '', vendor_sync_started_at = null,
        step = 'customer_query', last_error = '', updated_at = now()
    where ticket = p_ticket;
  else
    update public.qbwc_sessions
    set vendor_iterator_id = coalesce(p_iterator_id, ''),
        step = 'vendor_list_query',
        last_error = '',
        updated_at = now()
    where ticket = p_ticket;
  end if;

  return jsonb_build_object('ok', true, 'done', p_done);
end;
$$;

create or replace function public.qbwc_next_work(p_ticket uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  sess public.qbwc_sessions%rowtype;
  conn public.qbwc_connectors%rowtype;
  v_invoice uuid;
  v_expense uuid;
  v_payment uuid;
  v_payload jsonb;
  v_stale boolean;
begin
  select * into sess from public.qbwc_sessions where ticket = p_ticket;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'ticket');
  end if;

  if sess.vendor_sync
     and sess.invoice_id is null
     and sess.expense_id is null
     and sess.payment_id is null then
    return jsonb_build_object(
      'ok', true,
      'done', false,
      'ticket', sess.ticket,
      'step', 'vendor_list_query',
      'work', jsonb_build_object(
        'kind', 'vendor_sync',
        'iteratorId', coalesce(sess.vendor_iterator_id, '')
      )
    );
  end if;

  if sess.invoice_id is null and sess.expense_id is null and sess.payment_id is null then
    select * into conn from public.qbwc_connectors where company_id = sess.company_id;
    v_stale := conn.company_id is not null and (
      coalesce(conn.vendor_sync_requested, true)
      or conn.vendors_synced_at is null
      or conn.vendors_synced_at < now() - interval '20 hours'
    );
    if v_stale then
      update public.qbwc_sessions
      set vendor_sync = true, vendor_iterator_id = '', vendor_sync_started_at = now(),
          step = 'vendor_list_query', last_error = '',
          resolved_customer = '', resolved_customer_list_id = '', resolved_job_list_id = '',
          updated_at = now()
      where ticket = p_ticket
      returning * into sess;
      return jsonb_build_object(
        'ok', true,
        'done', false,
        'ticket', sess.ticket,
        'step', 'vendor_list_query',
        'work', jsonb_build_object('kind', 'vendor_sync', 'iteratorId', '')
      );
    end if;

    v_invoice := public.qbwc_pick_invoice(sess.company_id);
    if v_invoice is not null then
      update public.qbwc_sessions
      set invoice_id = v_invoice, expense_id = null, payment_id = null,
          step = 'customer_query', last_error = '',
          resolved_customer = '', resolved_customer_list_id = '', resolved_job_list_id = '',
          updated_at = now()
      where ticket = p_ticket
      returning * into sess;
    else
      v_expense := public.qbwc_pick_expense(sess.company_id);
      if v_expense is not null then
        update public.qbwc_sessions
        set expense_id = v_expense, invoice_id = null, payment_id = null,
            step = 'vendor_query', last_error = '',
            resolved_customer = '', resolved_customer_list_id = '', resolved_job_list_id = '',
            updated_at = now()
        where ticket = p_ticket
        returning * into sess;
      else
        v_payment := public.qbwc_pick_payment(sess.company_id);
        if v_payment is not null then
          update public.qbwc_sessions
          set payment_id = v_payment, invoice_id = null, expense_id = null,
              step = 'customer_query', last_error = '',
              resolved_customer = '', resolved_customer_list_id = '', resolved_job_list_id = '',
              updated_at = now()
          where ticket = p_ticket
          returning * into sess;
        else
          return jsonb_build_object('ok', true, 'done', true);
        end if;
      end if;
    end if;
  end if;

  if sess.invoice_id is not null then
    v_payload := public.qbwc_invoice_payload(sess.invoice_id);
  elsif sess.expense_id is not null then
    v_payload := public.qbwc_expense_payload(sess.expense_id);
  else
    v_payload := public.qbwc_payment_payload(sess.payment_id);
  end if;

  if v_payload is null then
    update public.qbwc_sessions
    set invoice_id = null, expense_id = null, payment_id = null,
        step = 'customer_query',
        resolved_customer = '', resolved_customer_list_id = '', resolved_job_list_id = '',
        updated_at = now()
    where ticket = p_ticket;
    return jsonb_build_object('ok', true, 'done', true);
  end if;

  if coalesce(sess.resolved_customer, '') <> '' then
    v_payload := jsonb_set(v_payload, '{customerName}', to_jsonb(sess.resolved_customer));
  end if;
  if coalesce(sess.resolved_customer_list_id, '') <> '' then
    v_payload := v_payload || jsonb_build_object('customerListId', sess.resolved_customer_list_id);
  end if;
  if coalesce(sess.resolved_job_list_id, '') <> '' then
    v_payload := v_payload || jsonb_build_object('jobListId', sess.resolved_job_list_id);
  end if;

  return jsonb_build_object(
    'ok', true,
    'done', false,
    'ticket', sess.ticket,
    'step', sess.step,
    'work', v_payload
  );
end;
$$;

revoke all on function public.qbwc_request_vendor_sync() from public;
grant execute on function public.qbwc_request_vendor_sync() to authenticated;
revoke all on function public.qbwc_save_vendors(uuid, jsonb, text, boolean, boolean) from public;
grant execute on function public.qbwc_save_vendors(uuid, jsonb, text, boolean, boolean) to anon, authenticated;
revoke all on function public.qbwc_next_work(uuid) from public;
grant execute on function public.qbwc_next_work(uuid) to anon, authenticated;

-- ========== 20260825270000_qb_review.sql ==========
-- Review comments on invoices, expenses, and payments (Dropbox-style
-- notes). Accounting uses these when returning a record to the PM.
-- qb_status stays text; 'returned' means waiting on the project manager.

create table if not exists public.qb_review_comments (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  kind text not null check (kind in ('invoice', 'expense', 'payment')),
  record_id uuid not null,
  body text not null,
  intent text not null default 'comment'
    check (intent in ('comment', 'return', 'approve', 'resubmit')),
  author_staff_id text not null default '',
  author_name text not null default '',
  mentioned_staff_ids text[] not null default '{}',
  created_at timestamptz not null default now()
);

create index if not exists qb_review_comments_record_idx
  on public.qb_review_comments (company_id, kind, record_id, created_at);

alter table public.qb_review_comments enable row level security;

drop policy if exists "company isolation" on public.qb_review_comments;
create policy "company isolation" on public.qb_review_comments
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

-- ========== 20260827010000_qb_review_mentions.sql ==========
-- Who was @mentioned on an invoice / expense / payment review comment.
-- Accounting tags the project manager; they get a home notification and
-- reply on the file inside the job record.

alter table public.qb_review_comments
  add column if not exists mentioned_staff_ids text[] not null default '{}';

create index if not exists qb_review_comments_mentions_idx
  on public.qb_review_comments using gin (mentioned_staff_ids);

-- ========== 20260827020000_qbwc_expense_job.sql ==========
-- Job expenses must post onto Customer:Job, not the company overhead account.
-- Office / insurance may still post without a job.

create or replace function public.qbwc_pick_expense(p_company uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  select exp.id into v_id
  from public.expenses exp
  where exp.company_id = p_company
    and exp.qb_status = 'queued'
    and exp.amount > 0
    and coalesce(trim(exp.vendor), '') <> ''
    and (
      exp.job_id is not null
      or exp.account in ('office', 'insurance')
    )
  order by exp.incurred_at, exp.number
  limit 1;
  return v_id;
end;
$$;

create or replace function public.qbwc_expense_payload(p_expense uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  exp public.expenses%rowtype;
  job public.jobs%rowtype;
  company public.companies%rowtype;
  conn public.qbwc_connectors%rowtype;
  v_customer text;
  v_phone text;
  v_account text;
  v_pay text;
  v_pay_account text;
  v_has_job boolean;
  v_job_code text;
begin
  select * into exp from public.expenses where id = p_expense;
  if not found then
    return null;
  end if;
  select * into job from public.jobs where id = exp.job_id;
  select * into company from public.companies where id = exp.company_id;
  select * into conn from public.qbwc_connectors where company_id = exp.company_id;

  v_has_job := job.id is not null;
  v_job_code := case
    when not v_has_job then ''
    else coalesce(nullif(trim(job.code), ''), nullif(trim(job.name), ''), 'Job')
  end;

  v_account := case exp.account
    when 'materials' then 'Job materials'
    when 'subcontractors' then 'Subcontractors'
    when 'equipment_rental' then 'Equipment rental'
    when 'dumpsters' then 'Dumpsters / disposal'
    when 'permits' then 'Permits & fees'
    when 'labor' then 'Direct labor'
    when 'fuel' then 'Fuel'
    when 'office' then 'Office / overhead'
    when 'insurance' then 'Insurance'
    else 'Other'
  end;
  v_pay := case when exp.method = 'credit_card' then 'credit_card' else 'check' end;
  v_pay_account := case
    when v_pay = 'credit_card' then coalesce(nullif(trim(conn.cc_account_name), ''), 'Credit Card')
    else coalesce(nullif(trim(conn.bank_account_name), ''), 'Checking')
  end;

  if v_has_job then
    v_customer := coalesce(
      (select name from public.contacts where id = job.primary_contact_id),
      (select c.name
         from public.opportunities o
         join public.contacts c on c.id = o.primary_contact_id
        where o.id = job.opportunity_id),
      (select name from public.clients where id = (
        select client_id from public.opportunities where id = job.opportunity_id
      )),
      'Homeowner'
    );
  else
    v_customer := '';
  end if;
  v_phone := coalesce(
    (select phone from public.contacts where id = job.primary_contact_id),
    company.phone,
    ''
  );

  return jsonb_build_object(
    'kind', 'expense',
    'expenseId', exp.id,
    'number', exp.number,
    'vendor', exp.vendor,
    'accountName', v_account,
    'amount', exp.amount,
    'payWith', v_pay,
    'txnDate', exp.incurred_at,
    'memo', coalesce(exp.memo, ''),
    'payAccount', v_pay_account,
    'customerName', v_customer,
    'jobId', job.id,
    'jobCode', v_job_code,
    'jobName', coalesce(job.name, ''),
    'street', coalesce(job.street, ''),
    'city', coalesce(job.city, ''),
    'state', coalesce(job.state, ''),
    'postalCode', coalesce(job.postal_code, ''),
    'phone', coalesce(v_phone, ''),
    'hasJob', v_has_job
  );
end;
$$;

-- ========== 20260827180000_document_notes.sql ==========
-- Customer-facing notes on shared estimates and invoices. Prints after the
-- total on the proposal, the invoice, and the PDF.

create or replace function public.shared_estimate(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  est public.estimates%rowtype;
  company public.companies%rowtype;
  contact_name text;
  second_name text;
  customer_name text;
  work_market text;
  v_token text;
  v_role text;
  v_owner text;
begin
  if p_token is null or length(trim(p_token)) < 6 then
    return null;
  end if;
  v_token := trim(p_token);
  select * into est
  from public.estimates
  where share_token = v_token
     or (second_share_token <> '' and second_share_token = v_token)
  limit 1;
  if not found then
    return null;
  end if;

  if est.second_contact_id is not null
     and est.second_share_token <> ''
     and est.second_share_token = v_token
     and est.share_token is distinct from v_token then
    v_role := 'second';
  else
    v_role := 'primary';
  end if;

  if est.status = 'sent' then
    update public.estimates set status = 'viewed' where id = est.id;
    est.status := 'viewed';
  end if;

  if est.status in ('sent', 'viewed', 'accepted')
     and (est.owner_signed_at is null or coalesce(est.owner_signed_name, '') = '') then
    v_owner := coalesce(
      nullif(est.owner_signed_name, ''),
      (
        select tm.name
        from public.jobs j
        join public.team_members tm on tm.id = j.owner_staff_id
        where j.id = est.job_id
        limit 1
      ),
      (
        select tm.name
        from public.opportunities o
        join public.team_members tm on tm.id = o.owner_staff_id
        where o.id = est.opportunity_id
        limit 1
      ),
      (select c.name from public.companies c where c.id = est.company_id),
      'Contractor'
    );
    update public.estimates
    set
      owner_signed_at = coalesce(owner_signed_at, sent_at, now()),
      owner_signed_name = coalesce(nullif(owner_signed_name, ''), v_owner)
    where id = est.id
    returning * into est;
  end if;

  select * into company from public.companies where id = est.company_id;
  select name into contact_name from public.contacts where id = est.contact_id;
  select name into second_name from public.contacts where id = est.second_contact_id;
  customer_name := coalesce(contact_name, 'Homeowner');
  if second_name is not null and second_name <> '' and second_name is distinct from contact_name then
    customer_name := customer_name || ' and ' || second_name;
  end if;
  select coalesce(
    (select nullif(j.market, '') from public.jobs j where j.id = est.job_id),
    (select nullif(o.market, '') from public.opportunities o where o.id = est.opportunity_id),
    'residential'
  ) into work_market;
  return jsonb_build_object(
    'customer', customer_name,
    'primaryCustomer', coalesce(contact_name, 'Homeowner'),
    'secondCustomer', second_name,
    'viewerSigner', v_role,
    'market', work_market,
    'company', jsonb_build_object(
      'name', coalesce(company.name, ''),
      'phone', coalesce(company.phone, ''),
      'email', coalesce(company.email, ''),
      'website', coalesce(company.website, ''),
      'street', coalesce(company.street, ''),
      'city', coalesce(company.city, ''),
      'state', coalesce(company.state, ''),
      'postalCode', coalesce(company.postal_code, ''),
      'licenseNumber', coalesce(company.license_number, ''),
      'logoUrl', coalesce(company.logo_url, '')
    ),
    'projectManager', public.document_project_manager(est.company_id, est.job_id, est.opportunity_id),
    'estimate', jsonb_build_object(
      'id', est.id,
      'number', est.number,
      'name', est.name,
      'clientId', est.client_id,
      'opportunityId', est.opportunity_id,
      'jobId', est.job_id,
      'contactId', est.contact_id,
      'secondContactId', est.second_contact_id,
      'status', est.status,
      'notes', coalesce(est.notes, ''),
      'validUntil', est.valid_until,
      'sentAt', est.sent_at,
      'acceptedAt', est.accepted_at,
      'secondAcceptedAt', est.second_accepted_at,
      'ownerSignedAt', est.owner_signed_at,
      'ownerSignedName', est.owner_signed_name,
      'createdAt', est.created_at,
      'taxRate', case when work_market = 'commercial' then est.tax_rate else 0 end,
      'discountKind', est.discount_kind,
      'discountValue', est.discount_value,
      'depositKind', est.deposit_kind,
      'depositValue', est.deposit_value,
      'intro', est.intro,
      'terms', est.terms,
      'street', est.street,
      'city', est.city,
      'state', est.state,
      'postalCode', est.postal_code,
      'shareToken', est.share_token,
      'secondShareToken', est.second_share_token,
      'signatureName', coalesce(est.signature_name, ''),
      'signatureImage', coalesce(est.signature_image, ''),
      'secondSignatureName', coalesce(est.second_signature_name, ''),
      'secondSignatureImage', coalesce(est.second_signature_image, '')
    ),
    'lines', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', line.id,
        'estimateId', line.estimate_id,
        'catalogItemId', line.catalog_item_id,
        'title', line.title,
        'description', line.description,
        'quantity', line.quantity,
        'unit', line.unit,
        'unitCost', line.unit_cost,
        'sortOrder', line.sort_order,
        'groupName', line.group_name,
        'optional', line.optional,
        'selected', line.selected,
        'taxable', line.taxable,
        'photoIds', coalesce(line.photo_ids, '{}'::uuid[]),
        'photos', (
          select coalesce(jsonb_agg(
            jsonb_build_object(
              'id', photo.id,
              'imageUrl', photo.image_url,
              'caption', coalesce(photo.caption, '')
            ) order by ord.ord
          ), '[]'::jsonb)
          from unnest(coalesce(line.photo_ids, '{}'::uuid[])) with ordinality as ord(id, ord)
          join public.job_photos photo on photo.id = ord.id
        )
      ) order by line.sort_order)
      from public.estimate_lines line
      where line.estimate_id = est.id
    ), '[]'::jsonb)
  );
end;
$$;

revoke all on function public.shared_estimate(text) from public;
grant execute on function public.shared_estimate(text) to anon, authenticated;

create or replace function public.shared_invoice(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  inv public.invoices%rowtype;
  company public.companies%rowtype;
  contact_name text;
  estimate_opp uuid;
begin
  if p_token is null or length(trim(p_token)) < 6 then
    return null;
  end if;
  select * into inv
  from public.invoices
  where share_token = trim(p_token)
  limit 1;
  if not found then
    return null;
  end if;
  select * into company from public.companies where id = inv.company_id;
  select c.name into contact_name
  from public.jobs j
  join public.contacts c on c.id = j.primary_contact_id
  where j.id = inv.job_id;
  select e.opportunity_id into estimate_opp from public.estimates e where e.id = inv.estimate_id;
  return jsonb_build_object(
    'customer', coalesce(contact_name, 'Homeowner'),
    'company', jsonb_build_object(
      'name', coalesce(company.name, ''),
      'phone', coalesce(company.phone, ''),
      'email', coalesce(company.email, ''),
      'website', coalesce(company.website, ''),
      'street', coalesce(company.street, ''),
      'city', coalesce(company.city, ''),
      'state', coalesce(company.state, ''),
      'postalCode', coalesce(company.postal_code, ''),
      'licenseNumber', coalesce(company.license_number, ''),
      'logoUrl', coalesce(company.logo_url, '')
    ),
    'projectManager', public.document_project_manager(inv.company_id, inv.job_id, estimate_opp),
    'invoice', jsonb_build_object(
      'id', inv.id,
      'number', inv.number,
      'name', inv.name,
      'clientId', inv.client_id,
      'jobId', inv.job_id,
      'estimateId', inv.estimate_id,
      'status', inv.status,
      'issuedAt', inv.issued_at,
      'dueAt', inv.due_at,
      'notes', coalesce(inv.notes, ''),
      'terms', coalesce(inv.terms, ''),
      'shareToken', inv.share_token
    ),
    'lines', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', line.id,
        'invoiceId', line.invoice_id,
        'description', line.description,
        'quantity', line.quantity,
        'unit', line.unit,
        'unitCost', line.unit_cost,
        'sortOrder', line.sort_order
      ) order by line.sort_order)
      from public.invoice_lines line
      where line.invoice_id = inv.id
    ), '[]'::jsonb),
    'payments', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', payment.id,
        'invoiceId', payment.invoice_id,
        'amount', payment.amount,
        'method', payment.method,
        'paidAt', payment.paid_at,
        'reference', payment.reference
      ) order by payment.paid_at)
      from public.payments payment
      where payment.invoice_id = inv.id
    ), '[]'::jsonb)
  );
end;
$$;

revoke all on function public.shared_invoice(text) from public;
grant execute on function public.shared_invoice(text) to anon, authenticated;

-- ========== 20260828120000_material_orders.sql ==========
-- Job material orders. Built by hand from the price book (or custom lines),
-- independent of the estimate or invoice. Unit costs copy from catalog_items.

create table if not exists public.material_orders (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  number text not null,
  job_id uuid not null references public.jobs (id) on delete cascade,
  vendor text not null default '',
  notes text not null default '',
  needed_by date,
  created_by text not null default '',
  created_at timestamptz not null default now()
);

create unique index if not exists material_orders_company_number_idx
  on public.material_orders (company_id, number);
create index if not exists material_orders_job_id_idx on public.material_orders (job_id);
create index if not exists material_orders_company_id_idx on public.material_orders (company_id);

create table if not exists public.material_order_lines (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  material_order_id uuid not null references public.material_orders (id) on delete cascade,
  catalog_item_id uuid references public.catalog_items (id) on delete set null,
  name text not null,
  quantity numeric(14, 2) not null default 1,
  unit text not null default 'EA',
  unit_cost numeric(14, 2) not null default 0,
  sort_order integer not null default 0
);

create index if not exists material_order_lines_order_id_idx
  on public.material_order_lines (material_order_id);

alter table public.material_orders enable row level security;
alter table public.material_order_lines enable row level security;

drop policy if exists "company isolation" on public.material_orders;
create policy "company isolation" on public.material_orders
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

drop policy if exists "company isolation" on public.material_order_lines;
create policy "company isolation" on public.material_order_lines
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

grant select, insert, update, delete on table public.material_orders to authenticated;
grant select, insert, update, delete on table public.material_order_lines to authenticated;

do $$
begin
  execute 'alter publication supabase_realtime add table public.material_orders';
exception
  when duplicate_object then null;
end $$;

do $$
begin
  execute 'alter publication supabase_realtime add table public.material_order_lines';
exception
  when duplicate_object then null;
end $$;

-- ========== 20260828130000_material_order_templates.sql ==========
-- Company material-order templates: reusable supplier lists and quantities.
-- Independent of estimates. Unit costs copy from catalog_items when a line is added.

create table if not exists public.material_order_templates (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  name text not null,
  description text not null default '',
  vendor text not null default '',
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists material_order_templates_company_id_idx
  on public.material_order_templates (company_id);

create table if not exists public.material_order_template_lines (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  template_id uuid not null references public.material_order_templates (id) on delete cascade,
  catalog_item_id uuid references public.catalog_items (id) on delete set null,
  name text not null,
  quantity numeric(14, 2) not null default 1,
  unit text not null default 'EA',
  unit_cost numeric(14, 2) not null default 0,
  sort_order integer not null default 0
);

create index if not exists material_order_template_lines_template_id_idx
  on public.material_order_template_lines (template_id);

alter table public.material_order_templates enable row level security;
alter table public.material_order_template_lines enable row level security;

drop policy if exists "company isolation" on public.material_order_templates;
create policy "company isolation" on public.material_order_templates
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

drop policy if exists "company isolation" on public.material_order_template_lines;
create policy "company isolation" on public.material_order_template_lines
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

grant select, insert, update, delete on table public.material_order_templates to authenticated;
grant select, insert, update, delete on table public.material_order_template_lines to authenticated;

do $$
begin
  execute 'alter publication supabase_realtime add table public.material_order_templates';
exception
  when duplicate_object then null;
end $$;

do $$
begin
  execute 'alter publication supabase_realtime add table public.material_order_template_lines';
exception
  when duplicate_object then null;
end $$;

-- ========== 20260828140000_catalog_margin.sql ==========
-- Per-item catalog margin, plus a company floor applied when a catalog item
-- is dropped onto a proposal. Material orders still copy unit cost.

alter table public.companies
  add column if not exists minimum_margin_percent numeric(8, 2) not null default 0;

alter table public.catalog_items
  add column if not exists margin_percent numeric(8, 2) not null default 0;

-- ========== 20260915120000_catalog_item_description.sql ==========
alter table public.catalog_items
  add column if not exists description text not null default '';

-- ========== 20260828150000_price_lists.sql ==========
-- Dated price lists. A new list becomes current; the previous list is
-- outdated and kept for lookup. Catalog items belong to one list.
-- Do not set catalog_items.price_list_id NOT NULL so a missing column
-- still loads in this browser until this SQL runs.

create table if not exists public.price_lists (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  name text not null,
  effective_on date not null,
  outdated_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists price_lists_company_id_idx on public.price_lists (company_id);
create index if not exists price_lists_company_effective_idx
  on public.price_lists (company_id, effective_on desc);

alter table public.catalog_items
  add column if not exists price_list_id uuid references public.price_lists (id) on delete restrict;

create index if not exists catalog_items_price_list_id_idx on public.catalog_items (price_list_id);

alter table public.price_lists enable row level security;

drop policy if exists "company isolation" on public.price_lists;
create policy "company isolation" on public.price_lists
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

grant select, insert, update, delete on table public.price_lists to authenticated;

do $$
begin
  execute 'alter publication supabase_realtime add table public.price_lists';
exception
  when duplicate_object then null;
end $$;

insert into public.price_lists (company_id, name, effective_on)
select c.id, 'Price list', current_date
from public.companies c
where not exists (
  select 1 from public.price_lists p where p.company_id = c.id
);

update public.catalog_items ci
set price_list_id = (
  select p.id
  from public.price_lists p
  where p.company_id = ci.company_id
    and p.outdated_at is null
  order by p.effective_on desc, p.created_at desc
  limit 1
)
where ci.price_list_id is null;

-- ========== 20260828160000_share_estimate_owner_signed.sql ==========
-- Share links call shared_estimate, which reads owner_signed_* and line
-- photo_ids. Those columns were missing on some projects, so the RPC threw
-- and the share page painted "isn't available" before anything else loaded.

alter table public.estimates
  add column if not exists owner_signed_at timestamptz;

alter table public.estimates
  add column if not exists owner_signed_name text not null default '';

alter table public.estimate_lines
  add column if not exists photo_ids uuid[] not null default '{}';

update public.estimates e
set
  owner_signed_at = coalesce(e.owner_signed_at, e.sent_at),
  owner_signed_name = coalesce(nullif(e.owner_signed_name, ''), (
    select tm.name
    from public.jobs j
    join public.team_members tm on tm.id = j.owner_staff_id
    where j.id = e.job_id
    limit 1
  ), (
    select tm.name
    from public.opportunities o
    join public.team_members tm on tm.id = o.owner_staff_id
    where o.id = e.opportunity_id
    limit 1
  ), (
    select c.name
    from public.companies c
    where c.id = e.company_id
  ), '')
where e.status in ('sent', 'viewed', 'accepted')
  and e.sent_at is not null
  and (e.owner_signed_at is null or e.owner_signed_name = '');

create or replace function public.shared_estimate(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  est public.estimates%rowtype;
  company public.companies%rowtype;
  contact_name text;
  second_name text;
  customer_name text;
  work_market text;
  v_token text;
  v_role text;
  v_owner text;
begin
  if p_token is null or length(trim(p_token)) < 6 then
    return null;
  end if;
  v_token := trim(p_token);
  select * into est
  from public.estimates
  where share_token = v_token
     or (second_share_token <> '' and second_share_token = v_token)
  limit 1;
  if not found then
    return null;
  end if;

  if est.second_contact_id is not null
     and est.second_share_token <> ''
     and est.second_share_token = v_token
     and est.share_token is distinct from v_token then
    v_role := 'second';
  else
    v_role := 'primary';
  end if;

  if est.status = 'sent' then
    update public.estimates set status = 'viewed' where id = est.id;
    est.status := 'viewed';
  end if;

  if est.status in ('sent', 'viewed', 'accepted')
     and (est.owner_signed_at is null or coalesce(est.owner_signed_name, '') = '') then
    v_owner := coalesce(
      nullif(est.owner_signed_name, ''),
      (
        select tm.name
        from public.jobs j
        join public.team_members tm on tm.id = j.owner_staff_id
        where j.id = est.job_id
        limit 1
      ),
      (
        select tm.name
        from public.opportunities o
        join public.team_members tm on tm.id = o.owner_staff_id
        where o.id = est.opportunity_id
        limit 1
      ),
      (select c.name from public.companies c where c.id = est.company_id),
      'Contractor'
    );
    update public.estimates
    set
      owner_signed_at = coalesce(owner_signed_at, sent_at, now()),
      owner_signed_name = coalesce(nullif(owner_signed_name, ''), v_owner)
    where id = est.id
    returning * into est;
  end if;

  select * into company from public.companies where id = est.company_id;
  select name into contact_name from public.contacts where id = est.contact_id;
  select name into second_name from public.contacts where id = est.second_contact_id;
  customer_name := coalesce(contact_name, 'Homeowner');
  if second_name is not null and second_name <> '' and second_name is distinct from contact_name then
    customer_name := customer_name || ' and ' || second_name;
  end if;
  select coalesce(
    (select nullif(j.market, '') from public.jobs j where j.id = est.job_id),
    (select nullif(o.market, '') from public.opportunities o where o.id = est.opportunity_id),
    'residential'
  ) into work_market;
  return jsonb_build_object(
    'customer', customer_name,
    'primaryCustomer', coalesce(contact_name, 'Homeowner'),
    'secondCustomer', second_name,
    'viewerSigner', v_role,
    'market', work_market,
    'company', jsonb_build_object(
      'name', coalesce(company.name, ''),
      'phone', coalesce(company.phone, ''),
      'email', coalesce(company.email, ''),
      'website', coalesce(company.website, ''),
      'street', coalesce(company.street, ''),
      'city', coalesce(company.city, ''),
      'state', coalesce(company.state, ''),
      'postalCode', coalesce(company.postal_code, ''),
      'licenseNumber', coalesce(company.license_number, ''),
      'logoUrl', coalesce(company.logo_url, '')
    ),
    'projectManager', public.document_project_manager(est.company_id, est.job_id, est.opportunity_id),
    'estimate', jsonb_build_object(
      'id', est.id,
      'number', est.number,
      'name', est.name,
      'clientId', est.client_id,
      'opportunityId', est.opportunity_id,
      'jobId', est.job_id,
      'contactId', est.contact_id,
      'secondContactId', est.second_contact_id,
      'status', est.status,
      'notes', coalesce(est.notes, ''),
      'validUntil', est.valid_until,
      'sentAt', est.sent_at,
      'acceptedAt', est.accepted_at,
      'secondAcceptedAt', est.second_accepted_at,
      'ownerSignedAt', est.owner_signed_at,
      'ownerSignedName', est.owner_signed_name,
      'createdAt', est.created_at,
      'taxRate', case when work_market = 'commercial' then est.tax_rate else 0 end,
      'discountKind', est.discount_kind,
      'discountValue', est.discount_value,
      'depositKind', est.deposit_kind,
      'depositValue', est.deposit_value,
      'intro', est.intro,
      'terms', est.terms,
      'street', est.street,
      'city', est.city,
      'state', est.state,
      'postalCode', est.postal_code,
      'shareToken', est.share_token,
      'secondShareToken', est.second_share_token,
      'signatureName', coalesce(est.signature_name, ''),
      'signatureImage', coalesce(est.signature_image, ''),
      'secondSignatureName', coalesce(est.second_signature_name, ''),
      'secondSignatureImage', coalesce(est.second_signature_image, '')
    ),
    'lines', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', line.id,
        'estimateId', line.estimate_id,
        'catalogItemId', line.catalog_item_id,
        'title', line.title,
        'description', line.description,
        'quantity', line.quantity,
        'unit', line.unit,
        'unitCost', line.unit_cost,
        'sortOrder', line.sort_order,
        'groupName', line.group_name,
        'optional', line.optional,
        'selected', line.selected,
        'taxable', line.taxable,
        'photoIds', coalesce(line.photo_ids, '{}'::uuid[]),
        'photos', (
          select coalesce(jsonb_agg(
            jsonb_build_object(
              'id', photo.id,
              'imageUrl', photo.image_url,
              'caption', coalesce(photo.caption, '')
            ) order by ord.ord
          ), '[]'::jsonb)
          from unnest(coalesce(line.photo_ids, '{}'::uuid[])) with ordinality as ord(id, ord)
          join public.job_photos photo on photo.id = ord.id
        )
      ) order by line.sort_order)
      from public.estimate_lines line
      where line.estimate_id = est.id
    ), '[]'::jsonb)
  );
end;
$$;

revoke all on function public.shared_estimate(text) from public;
grant execute on function public.shared_estimate(text) to anon, authenticated;

-- ========== 20260828170000_live_refresh.sql ==========
-- Live refresh: the field app and this desk share one Postgres. Realtime only
-- emits tables in supabase_realtime, and UPDATE/DELETE need replica identity
-- FULL so RLS (and company filters) can see the old row. Skip connector
-- secrets and OAuth tokens — those are not the book of work.

do $$
declare
  r record;
begin
  for r in
    select c.relname as tbl
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relkind = 'r'
      and c.relname not in (
        'calendar_tokens',
        'qbwc_connectors',
        'qbwc_sessions'
      )
      and has_table_privilege('authenticated', format('public.%I', c.relname), 'select')
  loop
    execute format('alter table public.%I replica identity full', r.tbl);
    begin
      execute format('alter publication supabase_realtime add table public.%I', r.tbl);
    exception
      when duplicate_object then null;
    end;
  end loop;
end $$;

-- ========== 20260829120000_estimate_signature_audit.sql ==========
-- Append-only signature audit: who signed, which link, IP, user agent,
-- e-sign consent, and a hash of the proposal they approved.

create table if not exists public.estimate_signature_events (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  estimate_id uuid not null references public.estimates (id) on delete cascade,
  kind text not null,
  signer_role text not null default '',
  contact_id uuid references public.contacts (id) on delete set null,
  signer_name text not null default '',
  token_suffix text not null default '',
  token_sha256 text not null default '',
  ip_address text not null default '',
  forwarded_for text not null default '',
  user_agent text not null default '',
  accept_language text not null default '',
  time_zone text not null default '',
  delivery_channel text not null default '',
  delivery_to text not null default '',
  consent_text text not null default '',
  consent_version text not null default '',
  document_sha256 text not null default '',
  document_snapshot jsonb not null default '{}'::jsonb,
  captured_in_office boolean not null default false,
  staff_id uuid,
  created_at timestamptz not null default now(),
  constraint estimate_signature_events_kind_check
    check (kind in ('sent', 'opened', 'signed', 'declined')),
  constraint estimate_signature_events_role_check
    check (signer_role in ('', 'primary', 'second', 'contractor'))
);

create index if not exists estimate_signature_events_estimate_id_idx
  on public.estimate_signature_events (estimate_id, created_at);

create index if not exists estimate_signature_events_company_id_idx
  on public.estimate_signature_events (company_id, created_at desc);

alter table public.estimate_signature_events enable row level security;

drop policy if exists "company read" on public.estimate_signature_events;
create policy "company read" on public.estimate_signature_events
  for select to authenticated
  using (company_id = public.current_company_id());

drop policy if exists "company insert" on public.estimate_signature_events;
create policy "company insert" on public.estimate_signature_events
  for insert to authenticated
  with check (company_id = public.current_company_id());

grant select, insert on table public.estimate_signature_events to authenticated;

alter table public.estimate_signature_events replica identity full;

do $$
begin
  execute 'alter publication supabase_realtime add table public.estimate_signature_events';
exception
  when duplicate_object then null;
end $$;

create or replace function public.record_estimate_share_event(
  p_token text,
  p_kind text,
  p_signer_name text default '',
  p_consent_text text default '',
  p_consent_version text default '',
  p_document_sha256 text default '',
  p_document_snapshot jsonb default '{}'::jsonb,
  p_ip text default '',
  p_forwarded_for text default '',
  p_user_agent text default '',
  p_accept_language text default '',
  p_time_zone text default '',
  p_delivery_channel text default '',
  p_delivery_to text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  est public.estimates%rowtype;
  v_token text;
  v_kind text;
  v_role text;
  v_suffix text;
  v_hash text;
  v_contact uuid;
  inserted public.estimate_signature_events%rowtype;
begin
  v_token := trim(coalesce(p_token, ''));
  if length(v_token) < 6 then
    return null;
  end if;

  v_kind := lower(trim(coalesce(p_kind, '')));
  if v_kind not in ('sent', 'opened', 'signed', 'declined') then
    raise exception 'Unknown signature event';
  end if;

  if v_kind = 'signed' and length(trim(coalesce(p_consent_text, ''))) < 20 then
    raise exception 'Electronic signature consent is required';
  end if;

  select * into est
  from public.estimates
  where share_token = v_token
     or (second_share_token <> '' and second_share_token = v_token)
  limit 1;
  if not found then
    return null;
  end if;

  if est.second_contact_id is not null
     and est.second_share_token <> ''
     and est.second_share_token = v_token
     and est.share_token is distinct from v_token then
    v_role := 'second';
    v_contact := est.second_contact_id;
  else
    v_role := 'primary';
    v_contact := est.contact_id;
  end if;

  v_suffix := right(v_token, 8);
  v_hash := encode(extensions.digest(v_token, 'sha256'), 'hex');

  if v_kind = 'opened' then
    if exists (
      select 1
      from public.estimate_signature_events e
      where e.estimate_id = est.id
        and e.kind = 'opened'
        and e.token_sha256 = v_hash
        and e.created_at > now() - interval '15 minutes'
    ) then
      return null;
    end if;
  end if;

  insert into public.estimate_signature_events (
    company_id,
    estimate_id,
    kind,
    signer_role,
    contact_id,
    signer_name,
    token_suffix,
    token_sha256,
    ip_address,
    forwarded_for,
    user_agent,
    accept_language,
    time_zone,
    delivery_channel,
    delivery_to,
    consent_text,
    consent_version,
    document_sha256,
    document_snapshot
  ) values (
    est.company_id,
    est.id,
    v_kind,
    v_role,
    v_contact,
    trim(coalesce(p_signer_name, '')),
    v_suffix,
    v_hash,
    left(trim(coalesce(p_ip, '')), 80),
    left(trim(coalesce(p_forwarded_for, '')), 400),
    left(trim(coalesce(p_user_agent, '')), 500),
    left(trim(coalesce(p_accept_language, '')), 200),
    left(trim(coalesce(p_time_zone, '')), 80),
    left(trim(coalesce(p_delivery_channel, '')), 40),
    left(trim(coalesce(p_delivery_to, '')), 80),
    trim(coalesce(p_consent_text, '')),
    left(trim(coalesce(p_consent_version, '')), 40),
    left(trim(coalesce(p_document_sha256, '')), 64),
    coalesce(p_document_snapshot, '{}'::jsonb)
  )
  returning * into inserted;

  return jsonb_build_object(
    'id', inserted.id,
    'estimateId', inserted.estimate_id,
    'kind', inserted.kind,
    'signerRole', inserted.signer_role,
    'signerName', inserted.signer_name,
    'tokenSuffix', inserted.token_suffix,
    'ipAddress', inserted.ip_address,
    'userAgent', inserted.user_agent,
    'timeZone', inserted.time_zone,
    'consentText', inserted.consent_text,
    'documentSha256', inserted.document_sha256,
    'createdAt', inserted.created_at
  );
end;
$$;

create or replace function public.shared_estimate_audit(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  est public.estimates%rowtype;
  v_token text;
begin
  v_token := trim(coalesce(p_token, ''));
  if length(v_token) < 6 then
    return '[]'::jsonb;
  end if;

  select * into est
  from public.estimates
  where share_token = v_token
     or (second_share_token <> '' and second_share_token = v_token)
  limit 1;
  if not found then
    return '[]'::jsonb;
  end if;

  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', e.id,
      'estimateId', e.estimate_id,
      'kind', e.kind,
      'signerRole', e.signer_role,
      'signerName', e.signer_name,
      'tokenSuffix', e.token_suffix,
      'ipAddress', e.ip_address,
      'forwardedFor', e.forwarded_for,
      'userAgent', e.user_agent,
      'acceptLanguage', e.accept_language,
      'timeZone', e.time_zone,
      'deliveryChannel', e.delivery_channel,
      'deliveryTo', e.delivery_to,
      'consentText', e.consent_text,
      'consentVersion', e.consent_version,
      'documentSha256', e.document_sha256,
      'capturedInOffice', e.captured_in_office,
      'createdAt', e.created_at
    ) order by e.created_at)
    from public.estimate_signature_events e
    where e.estimate_id = est.id
  ), '[]'::jsonb);
end;
$$;

revoke all on function public.record_estimate_share_event(
  text, text, text, text, text, text, jsonb, text, text, text, text, text, text, text
) from public;
grant execute on function public.record_estimate_share_event(
  text, text, text, text, text, text, jsonb, text, text, text, text, text, text, text
) to anon, authenticated;

revoke all on function public.shared_estimate_audit(text) from public;
grant execute on function public.shared_estimate_audit(text) to anon, authenticated;

-- ========== 20260829121000_estimate_signature_audit_estimate_id.sql ==========
-- shared_estimate_audit must include estimateId so the client can parse rows.

create or replace function public.shared_estimate_audit(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  est public.estimates%rowtype;
  v_token text;
begin
  v_token := trim(coalesce(p_token, ''));
  if length(v_token) < 6 then
    return '[]'::jsonb;
  end if;

  select * into est
  from public.estimates
  where share_token = v_token
     or (second_share_token <> '' and second_share_token = v_token)
  limit 1;
  if not found then
    return '[]'::jsonb;
  end if;

  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', e.id,
      'estimateId', e.estimate_id,
      'kind', e.kind,
      'signerRole', e.signer_role,
      'signerName', e.signer_name,
      'tokenSuffix', e.token_suffix,
      'ipAddress', e.ip_address,
      'forwardedFor', e.forwarded_for,
      'userAgent', e.user_agent,
      'acceptLanguage', e.accept_language,
      'timeZone', e.time_zone,
      'deliveryChannel', e.delivery_channel,
      'deliveryTo', e.delivery_to,
      'consentText', e.consent_text,
      'consentVersion', e.consent_version,
      'documentSha256', e.document_sha256,
      'capturedInOffice', e.captured_in_office,
      'createdAt', e.created_at
    ) order by e.created_at)
    from public.estimate_signature_events e
    where e.estimate_id = est.id
  ), '[]'::jsonb);
end;
$$;

-- ========== 20260829140000_shared_invoice_notes.sql ==========
-- Guest invoice links were sending an empty notes field, so PDF notes
-- after the total never printed even when the invoice had them.

create or replace function public.shared_invoice(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  inv public.invoices%rowtype;
  company public.companies%rowtype;
  contact_name text;
  estimate_opp uuid;
begin
  if p_token is null or length(trim(p_token)) < 6 then
    return null;
  end if;
  select * into inv
  from public.invoices
  where share_token = trim(p_token)
  limit 1;
  if not found then
    return null;
  end if;
  select * into company from public.companies where id = inv.company_id;
  select c.name into contact_name
  from public.jobs j
  join public.contacts c on c.id = j.primary_contact_id
  where j.id = inv.job_id;
  select e.opportunity_id into estimate_opp from public.estimates e where e.id = inv.estimate_id;
  return jsonb_build_object(
    'customer', coalesce(contact_name, 'Homeowner'),
    'company', jsonb_build_object(
      'name', coalesce(company.name, ''),
      'phone', coalesce(company.phone, ''),
      'email', coalesce(company.email, ''),
      'website', coalesce(company.website, ''),
      'street', coalesce(company.street, ''),
      'city', coalesce(company.city, ''),
      'state', coalesce(company.state, ''),
      'postalCode', coalesce(company.postal_code, ''),
      'licenseNumber', coalesce(company.license_number, ''),
      'logoUrl', coalesce(company.logo_url, '')
    ),
    'projectManager', public.document_project_manager(inv.company_id, inv.job_id, estimate_opp),
    'invoice', jsonb_build_object(
      'id', inv.id,
      'number', inv.number,
      'name', inv.name,
      'clientId', inv.client_id,
      'jobId', inv.job_id,
      'estimateId', inv.estimate_id,
      'status', inv.status,
      'issuedAt', inv.issued_at,
      'dueAt', inv.due_at,
      'notes', coalesce(inv.notes, ''),
      'terms', coalesce(inv.terms, ''),
      'shareToken', inv.share_token
    ),
    'lines', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', line.id,
        'invoiceId', line.invoice_id,
        'description', line.description,
        'quantity', line.quantity,
        'unit', line.unit,
        'unitCost', line.unit_cost,
        'sortOrder', line.sort_order
      ) order by line.sort_order)
      from public.invoice_lines line
      where line.invoice_id = inv.id
    ), '[]'::jsonb),
    'payments', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', payment.id,
        'invoiceId', payment.invoice_id,
        'amount', payment.amount,
        'method', payment.method,
        'paidAt', payment.paid_at,
        'reference', payment.reference
      ) order by payment.paid_at)
      from public.payments payment
      where payment.invoice_id = inv.id
    ), '[]'::jsonb)
  );
end;
$$;

revoke all on function public.shared_invoice(text) from public;
grant execute on function public.shared_invoice(text) to anon, authenticated;

-- ========== 20260829150000_signature_audit_office_only.sql ==========
-- Signature audit (IP, device, hash) is office-only. Guests must not fetch it by share token.
revoke execute on function public.shared_estimate_audit(text) from anon;
grant execute on function public.shared_estimate_audit(text) to authenticated;

-- ========== 20260830120000_returning_client_leads.sql ==========
-- When a new lead’s phone matches a past client, office can route it back to
-- that project manager. If the person opening the lead keeps another assignee,
-- company admins get a Home notice and make the final call.

create table if not exists public.returning_client_leads (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  opportunity_id uuid not null references public.opportunities (id) on delete cascade,
  job_id uuid references public.jobs (id) on delete set null,
  contact_id uuid references public.contacts (id) on delete set null,
  previous_job_id uuid references public.jobs (id) on delete set null,
  previous_staff_id uuid,
  previous_staff_name text not null default '',
  previous_job_code text not null default '',
  completed_at date,
  opened_by_staff_id uuid,
  opened_by_name text not null default '',
  status text not null default 'pending',
  decided_by_staff_id uuid,
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  constraint returning_client_leads_status_check
    check (status in ('pending', 'reassigned', 'kept'))
);

create index if not exists returning_client_leads_company_status_idx
  on public.returning_client_leads (company_id, status, created_at desc);

alter table public.returning_client_leads enable row level security;
alter table public.returning_client_leads replica identity full;

drop policy if exists "company isolation" on public.returning_client_leads;
create policy "company isolation" on public.returning_client_leads
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

do $$
begin
  begin
    execute 'alter publication supabase_realtime add table public.returning_client_leads';
  exception
    when duplicate_object then null;
  end;
end $$;

revoke all on public.returning_client_leads from anon, public;
grant select, insert, update, delete on public.returning_client_leads to authenticated;

notify pgrst, 'reload schema';

-- ========== 20260830130000_returning_client_notice_flow.sql ==========
-- Ask the previous project manager first when a returning client calls.
-- Company admins decide only after that PM declines, or when the seat is locked.
--
-- assigned  — lead went to the previous PM (FYI, dismissible)
-- offered   — waiting on that PM to take or decline
-- pending   — waiting on a company admin
-- reassigned / kept / dismissed — closed

alter table public.returning_client_leads
  drop constraint if exists returning_client_leads_status_check;

alter table public.returning_client_leads
  add constraint returning_client_leads_status_check
    check (status in ('assigned', 'offered', 'pending', 'reassigned', 'kept', 'dismissed'));

notify pgrst, 'reload schema';

-- ========== 20260830140000_calendar_shares_staff_columns.sql ==========
-- Live calendar_shares was created as owner_id/viewer_id (profiles).
-- The app expects owner_staff_id/viewer_staff_id (team_members). The table is empty.

do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'calendar_shares' and column_name = 'owner_id'
  ) and not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'calendar_shares' and column_name = 'owner_staff_id'
  ) then
    alter table public.calendar_shares drop constraint if exists calendar_shares_not_self;
    alter table public.calendar_shares drop constraint if exists calendar_shares_owner_id_fkey;
    alter table public.calendar_shares drop constraint if exists calendar_shares_viewer_id_fkey;
    alter table public.calendar_shares drop constraint if exists calendar_shares_owner_viewer_uidx;
    alter table public.calendar_shares rename column owner_id to owner_staff_id;
    alter table public.calendar_shares rename column viewer_id to viewer_staff_id;
    alter table public.calendar_shares
      add constraint calendar_shares_owner_staff_id_fkey
        foreign key (owner_staff_id) references public.team_members (id) on delete cascade;
    alter table public.calendar_shares
      add constraint calendar_shares_viewer_staff_id_fkey
        foreign key (viewer_staff_id) references public.team_members (id) on delete cascade;
    alter table public.calendar_shares
      add constraint calendar_shares_owner_viewer_uidx unique (owner_staff_id, viewer_staff_id);
    alter table public.calendar_shares
      add constraint calendar_shares_not_self check (owner_staff_id <> viewer_staff_id);
  end if;
end $$;

notify pgrst, 'reload schema';

-- ========== 20260831120000_teams_authenticated_grants.sql ==========
-- Company admins create crews in Settings. Authenticated seats already
-- isolate rows by company_id; this grant is what the Data API needs to write.

revoke all on public.teams from anon, public;
grant select, insert, update, delete on public.teams to authenticated;

notify pgrst, 'reload schema';

-- ========== 20260831130000_business_cards.sql ==========
-- Public digital business cards at /{company}/card/{first.last}.
-- Company slug is unique across Truss. Person card_slug is unique per company
-- and stays put when they rename so NFC / QR keep working.

alter table public.companies
  add column if not exists slug text not null default '';

alter table public.team_members
  add column if not exists card_slug text not null default '';

create or replace function public.normalize_company_slug(p_raw text)
returns text
language plpgsql
immutable
as $$
declare
  s text;
begin
  s := lower(trim(coalesce(p_raw, '')));
  s := replace(s, '.', '-');
  s := regexp_replace(s, '[^a-z0-9]+', '-', 'g');
  s := regexp_replace(s, '^-+|-+$', '', 'g');
  s := left(s, 48);
  if s = '' then
    return 'company';
  end if;
  return s;
end;
$$;

create or replace function public.normalize_person_card_slug(p_raw text)
returns text
language plpgsql
immutable
as $$
declare
  s text;
begin
  s := lower(trim(coalesce(p_raw, '')));
  s := regexp_replace(s, '[^a-z0-9.]+', '-', 'g');
  s := regexp_replace(s, '[.]+', '.', 'g');
  s := regexp_replace(s, '[-]+', '-', 'g');
  s := regexp_replace(s, '^[.-]+|[.-]+$', '', 'g');
  s := left(s, 64);
  if s = '' then
    return 'card';
  end if;
  return s;
end;
$$;

create or replace function public.person_card_slug_from_name(p_name text)
returns text
language plpgsql
immutable
as $$
declare
  cleaned text;
  first_name text;
  last_name text;
  first_slug text;
  last_slug text;
begin
  cleaned := lower(trim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g')));
  first_name := split_part(cleaned, ' ', 1);
  last_name := regexp_replace(cleaned, '^.* ', '');
  first_slug := regexp_replace(first_name, '[^a-z0-9]+', '', 'g');
  last_slug := regexp_replace(last_name, '[^a-z0-9]+', '', 'g');
  if first_slug = '' and last_slug = '' then
    return 'card';
  end if;
  if last_slug = '' or last_slug = first_slug then
    return left(first_slug, 64);
  end if;
  return left(first_slug || '.' || last_slug, 64);
end;
$$;

create or replace function public.company_slug_is_reserved(p_slug text)
returns boolean
language sql
immutable
as $$
  select lower(trim(coalesce(p_slug, ''))) in (
    'accounting','admin','api','app','approve','auth','billing','calendar','card',
    'catalog','clients','contacts','documents','estimates','favicon.ico','help',
    'home','invoices','jobs','login','mail','material-orders','messages',
    'opportunities','people','photos','pipeline','price-book','profile','qbwc',
    'quickbooks','reports','robots','schedule','settings','share','signup',
    'sitemap','status','support','teams','training','webhook','webhooks','www',
    '_next'
  );
$$;

create or replace function public.next_company_slug(p_desired text, p_exclude uuid default null)
returns text
language plpgsql
stable
as $$
declare
  base text;
  candidate text;
  n integer := 2;
begin
  base := public.normalize_company_slug(p_desired);
  if public.company_slug_is_reserved(base) then
    base := left(base || '-co', 48);
  end if;
  if public.company_slug_is_reserved(base) then
    base := 'company';
  end if;
  candidate := base;
  loop
    if not exists (
      select 1
      from public.companies c
      where lower(c.slug) = candidate
        and (p_exclude is null or c.id is distinct from p_exclude)
    ) then
      return candidate;
    end if;
    candidate := left(base, 40) || '-' || n::text;
    n := n + 1;
  end loop;
end;
$$;

create or replace function public.next_person_card_slug(
  p_company uuid,
  p_desired text,
  p_exclude uuid default null
)
returns text
language plpgsql
stable
as $$
declare
  base text;
  candidate text;
  n integer := 2;
begin
  base := public.normalize_person_card_slug(p_desired);
  candidate := base;
  loop
    if not exists (
      select 1
      from public.team_members tm
      where tm.company_id = p_company
        and lower(tm.card_slug) = candidate
        and (p_exclude is null or tm.id is distinct from p_exclude)
    ) then
      return candidate;
    end if;
    candidate := left(base, 56) || '-' || n::text;
    n := n + 1;
  end loop;
end;
$$;

create or replace function public.companies_mint_slug()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  desired text;
begin
  desired := nullif(trim(coalesce(new.slug, '')), '');
  if desired is null then
    new.slug := public.next_company_slug(new.name, new.id);
    return new;
  end if;
  new.slug := public.normalize_company_slug(desired);
  if public.company_slug_is_reserved(new.slug) then
    raise exception 'Company slug is reserved'
      using errcode = '22023';
  end if;
  return new;
end;
$$;

drop trigger if exists companies_mint_slug on public.companies;
create trigger companies_mint_slug
  before insert or update on public.companies
  for each row execute function public.companies_mint_slug();

create or replace function public.team_members_mint_card_slug()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  desired text;
begin
  desired := nullif(trim(coalesce(new.card_slug, '')), '');
  if desired is null then
    new.card_slug := public.next_person_card_slug(
      new.company_id,
      public.person_card_slug_from_name(new.name),
      new.id
    );
    return new;
  end if;
  new.card_slug := public.normalize_person_card_slug(desired);
  return new;
end;
$$;

drop trigger if exists team_members_mint_card_slug on public.team_members;
create trigger team_members_mint_card_slug
  before insert or update on public.team_members
  for each row execute function public.team_members_mint_card_slug();

do $$
declare
  r record;
begin
  for r in
    select id, name
    from public.companies
    where nullif(trim(slug), '') is null
    order by created_at, id
  loop
    update public.companies
    set slug = public.next_company_slug(r.name, r.id)
    where id = r.id;
  end loop;

  for r in
    select id, company_id, name
    from public.team_members
    where nullif(trim(card_slug), '') is null
    order by created_at, id
  loop
    update public.team_members
    set card_slug = public.next_person_card_slug(
      r.company_id,
      public.person_card_slug_from_name(r.name),
      r.id
    )
    where id = r.id;
  end loop;
end $$;

create unique index if not exists companies_slug_uidx
  on public.companies (lower(slug))
  where slug <> '';

create unique index if not exists team_members_card_slug_uidx
  on public.team_members (company_id, lower(card_slug))
  where card_slug <> '';

create or replace function public.shared_card(p_company text, p_person text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_company public.companies%rowtype;
  v_staff public.team_members%rowtype;
  v_company_slug text;
  v_person_slug text;
begin
  v_company_slug := lower(trim(coalesce(p_company, '')));
  v_person_slug := lower(trim(coalesce(p_person, '')));
  if v_company_slug = '' or v_person_slug = '' then
    return null;
  end if;

  select * into v_company
  from public.companies
  where lower(slug) = v_company_slug
  limit 1;
  if not found then
    return null;
  end if;

  select * into v_staff
  from public.team_members
  where company_id = v_company.id
    and lower(card_slug) = v_person_slug
  limit 1;

  if not found or coalesce(v_staff.locked, false) then
    return jsonb_build_object(
      'available', false,
      'company', jsonb_build_object(
        'name', v_company.name,
        'phone', coalesce(v_company.phone, ''),
        'email', coalesce(v_company.email, ''),
        'website', coalesce(v_company.website, ''),
        'street', coalesce(v_company.street, ''),
        'city', coalesce(v_company.city, ''),
        'state', coalesce(v_company.state, ''),
        'postalCode', coalesce(v_company.postal_code, ''),
        'logoUrl', coalesce(v_company.logo_url, ''),
        'slug', v_company.slug
      ),
      'person', null
    );
  end if;

  return jsonb_build_object(
    'available', true,
    'company', jsonb_build_object(
      'name', v_company.name,
      'phone', coalesce(v_company.phone, ''),
      'email', coalesce(v_company.email, ''),
      'website', coalesce(v_company.website, ''),
      'street', coalesce(v_company.street, ''),
      'city', coalesce(v_company.city, ''),
      'state', coalesce(v_company.state, ''),
      'postalCode', coalesce(v_company.postal_code, ''),
      'logoUrl', coalesce(v_company.logo_url, ''),
      'slug', v_company.slug
    ),
    'person', jsonb_build_object(
      'name', v_staff.name,
      'title', coalesce(v_staff.title, ''),
      'initials', coalesce(
        nullif(v_staff.initials, ''),
        upper(left(v_staff.name, 2))
      ),
      'email', coalesce(v_staff.email, ''),
      'phone', coalesce(v_staff.phone, ''),
      'cardSlug', v_staff.card_slug
    )
  );
end;
$$;

alter function public.shared_card(text, text) owner to postgres;
revoke all on function public.shared_card(text, text) from public;
grant execute on function public.shared_card(text, text) to anon, authenticated;

revoke all on function public.normalize_company_slug(text) from public, anon, authenticated;
revoke all on function public.normalize_person_card_slug(text) from public, anon, authenticated;
revoke all on function public.person_card_slug_from_name(text) from public, anon, authenticated;
revoke all on function public.company_slug_is_reserved(text) from public, anon, authenticated;
revoke all on function public.next_company_slug(text, uuid) from public, anon, authenticated;
revoke all on function public.next_person_card_slug(uuid, text, uuid) from public, anon, authenticated;
revoke all on function public.companies_mint_slug() from public, anon, authenticated;
revoke all on function public.team_members_mint_card_slug() from public, anon, authenticated;

notify pgrst, 'reload schema';

-- ========== 20260831140000_estimate_packages.sql ==========
-- Good / Better / Best packages on estimates.
-- Packages replace items (3-tab vs architectural vs designer); they do not stack.
-- Shared work (tear-off, dumpster) stays on package = '' and is in every option.

alter table public.estimates
  add column if not exists package_mode text not null default '';

alter table public.estimates
  add column if not exists selected_package text not null default 'better';

alter table public.estimate_lines
  add column if not exists package text not null default '';

alter table public.estimates drop constraint if exists estimates_package_mode_check;
alter table public.estimates
  add constraint estimates_package_mode_check
  check (package_mode in ('', 'gbb'));

alter table public.estimates drop constraint if exists estimates_selected_package_check;
alter table public.estimates
  add constraint estimates_selected_package_check
  check (selected_package in ('good', 'better', 'best'));

alter table public.estimate_lines drop constraint if exists estimate_lines_package_check;
alter table public.estimate_lines
  add constraint estimate_lines_package_check
  check (package in ('', 'good', 'better', 'best'));

create or replace function public.shared_estimate(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  est public.estimates%rowtype;
  company public.companies%rowtype;
  contact_name text;
  second_name text;
  customer_name text;
  work_market text;
  v_token text;
  v_role text;
  v_owner text;
begin
  if p_token is null or length(trim(p_token)) < 6 then
    return null;
  end if;
  v_token := trim(p_token);
  select * into est
  from public.estimates
  where share_token = v_token
     or (second_share_token <> '' and second_share_token = v_token)
  limit 1;
  if not found then
    return null;
  end if;

  if est.second_contact_id is not null
     and est.second_share_token <> ''
     and est.second_share_token = v_token
     and est.share_token is distinct from v_token then
    v_role := 'second';
  else
    v_role := 'primary';
  end if;

  if est.status = 'sent' then
    update public.estimates set status = 'viewed' where id = est.id;
    est.status := 'viewed';
  end if;

  if est.status in ('sent', 'viewed', 'accepted')
     and (est.owner_signed_at is null or coalesce(est.owner_signed_name, '') = '') then
    v_owner := coalesce(
      nullif(est.owner_signed_name, ''),
      (
        select tm.name
        from public.jobs j
        join public.team_members tm on tm.id = j.owner_staff_id
        where j.id = est.job_id
        limit 1
      ),
      (
        select tm.name
        from public.opportunities o
        join public.team_members tm on tm.id = o.owner_staff_id
        where o.id = est.opportunity_id
        limit 1
      ),
      (select c.name from public.companies c where c.id = est.company_id),
      'Contractor'
    );
    update public.estimates
    set
      owner_signed_at = coalesce(owner_signed_at, sent_at, now()),
      owner_signed_name = coalesce(nullif(owner_signed_name, ''), v_owner)
    where id = est.id
    returning * into est;
  end if;

  select * into company from public.companies where id = est.company_id;
  select name into contact_name from public.contacts where id = est.contact_id;
  select name into second_name from public.contacts where id = est.second_contact_id;
  customer_name := coalesce(contact_name, 'Homeowner');
  if second_name is not null and second_name <> '' and second_name is distinct from contact_name then
    customer_name := customer_name || ' and ' || second_name;
  end if;
  select coalesce(
    (select nullif(j.market, '') from public.jobs j where j.id = est.job_id),
    (select nullif(o.market, '') from public.opportunities o where o.id = est.opportunity_id),
    'residential'
  ) into work_market;
  return jsonb_build_object(
    'customer', customer_name,
    'primaryCustomer', coalesce(contact_name, 'Homeowner'),
    'secondCustomer', second_name,
    'viewerSigner', v_role,
    'market', work_market,
    'company', jsonb_build_object(
      'name', coalesce(company.name, ''),
      'phone', coalesce(company.phone, ''),
      'email', coalesce(company.email, ''),
      'website', coalesce(company.website, ''),
      'street', coalesce(company.street, ''),
      'city', coalesce(company.city, ''),
      'state', coalesce(company.state, ''),
      'postalCode', coalesce(company.postal_code, ''),
      'licenseNumber', coalesce(company.license_number, ''),
      'logoUrl', coalesce(company.logo_url, '')
    ),
    'projectManager', public.document_project_manager(est.company_id, est.job_id, est.opportunity_id),
    'estimate', jsonb_build_object(
      'id', est.id,
      'number', est.number,
      'name', est.name,
      'clientId', est.client_id,
      'opportunityId', est.opportunity_id,
      'jobId', est.job_id,
      'contactId', est.contact_id,
      'secondContactId', est.second_contact_id,
      'status', est.status,
      'notes', coalesce(est.notes, ''),
      'validUntil', est.valid_until,
      'sentAt', est.sent_at,
      'acceptedAt', est.accepted_at,
      'secondAcceptedAt', est.second_accepted_at,
      'ownerSignedAt', est.owner_signed_at,
      'ownerSignedName', est.owner_signed_name,
      'createdAt', est.created_at,
      'taxRate', case when work_market = 'commercial' then est.tax_rate else 0 end,
      'discountKind', est.discount_kind,
      'discountValue', est.discount_value,
      'depositKind', est.deposit_kind,
      'depositValue', est.deposit_value,
      'intro', est.intro,
      'terms', est.terms,
      'street', est.street,
      'city', est.city,
      'state', est.state,
      'postalCode', est.postal_code,
      'shareToken', est.share_token,
      'secondShareToken', est.second_share_token,
      'signatureName', coalesce(est.signature_name, ''),
      'signatureImage', coalesce(est.signature_image, ''),
      'secondSignatureName', coalesce(est.second_signature_name, ''),
      'secondSignatureImage', coalesce(est.second_signature_image, ''),
      'packageMode', coalesce(est.package_mode, ''),
      'selectedPackage', coalesce(est.selected_package, 'better')
    ),
    'lines', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', line.id,
        'estimateId', line.estimate_id,
        'catalogItemId', line.catalog_item_id,
        'title', line.title,
        'description', line.description,
        'quantity', line.quantity,
        'unit', line.unit,
        'unitCost', line.unit_cost,
        'sortOrder', line.sort_order,
        'groupName', line.group_name,
        'optional', line.optional,
        'selected', line.selected,
        'taxable', line.taxable,
        'package', coalesce(line.package, ''),
        'photoIds', coalesce(line.photo_ids, '{}'::uuid[]),
        'photos', (
          select coalesce(jsonb_agg(
            jsonb_build_object(
              'id', photo.id,
              'imageUrl', photo.image_url,
              'caption', coalesce(photo.caption, '')
            ) order by ord.ord
          ), '[]'::jsonb)
          from unnest(coalesce(line.photo_ids, '{}'::uuid[])) with ordinality as ord(id, ord)
          join public.job_photos photo on photo.id = ord.id
        )
      ) order by line.sort_order)
      from public.estimate_lines line
      where line.estimate_id = est.id
    ), '[]'::jsonb)
  );
end;
$$;

create or replace function public.select_shared_estimate_package(
  p_token text,
  p_package text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  est public.estimates%rowtype;
  v_token text;
  v_package text;
begin
  if p_token is null or length(trim(p_token)) < 6 then
    return null;
  end if;
  v_package := lower(trim(coalesce(p_package, '')));
  if v_package not in ('good', 'better', 'best') then
    raise exception 'Package must be good, better, or best';
  end if;
  v_token := trim(p_token);

  select * into est
  from public.estimates
  where share_token = v_token
     or (second_share_token <> '' and second_share_token = v_token)
  limit 1;
  if not found then
    return null;
  end if;
  if est.status not in ('draft', 'sent', 'viewed') then
    return public.shared_estimate(v_token);
  end if;
  if coalesce(est.package_mode, '') <> 'gbb' then
    return public.shared_estimate(v_token);
  end if;

  update public.estimates
  set selected_package = v_package
  where id = est.id;

  return public.shared_estimate(v_token);
end;
$$;

revoke all on function public.shared_estimate(text) from public;
grant execute on function public.shared_estimate(text) to anon, authenticated;
revoke all on function public.select_shared_estimate_package(text, text) from public;
grant execute on function public.select_shared_estimate_package(text, text) to anon, authenticated;

notify pgrst, 'reload schema';

-- ========== 20260831150000_card_slug_trigger_rights.sql ==========
-- Seat inserts (People → Add, signup) fire team_members_mint_card_slug as the
-- current role. The helpers were revoked from authenticated so the trigger
-- could not mint a card URL: permission denied for function normalize_person_card_slug.
-- Run the mint triggers as postgres and grant the helpers to auth admin.

alter function public.companies_mint_slug() security definer;
alter function public.companies_mint_slug() set search_path = public;
alter function public.team_members_mint_card_slug() security definer;
alter function public.team_members_mint_card_slug() set search_path = public;

alter function public.next_company_slug(text, uuid) security definer;
alter function public.next_company_slug(text, uuid) set search_path = public;
alter function public.next_person_card_slug(uuid, text, uuid) security definer;
alter function public.next_person_card_slug(uuid, text, uuid) set search_path = public;

alter function public.companies_mint_slug() owner to postgres;
alter function public.team_members_mint_card_slug() owner to postgres;
alter function public.next_company_slug(text, uuid) owner to postgres;
alter function public.next_person_card_slug(uuid, text, uuid) owner to postgres;

grant execute on function public.normalize_company_slug(text) to postgres, authenticated;
grant execute on function public.normalize_person_card_slug(text) to postgres, authenticated;
grant execute on function public.person_card_slug_from_name(text) to postgres, authenticated;
grant execute on function public.company_slug_is_reserved(text) to postgres, authenticated;
grant execute on function public.next_company_slug(text, uuid) to postgres, authenticated;
grant execute on function public.next_person_card_slug(uuid, text, uuid) to postgres, authenticated;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'supabase_auth_admin') then
    grant execute on function public.normalize_company_slug(text) to supabase_auth_admin;
    grant execute on function public.normalize_person_card_slug(text) to supabase_auth_admin;
    grant execute on function public.person_card_slug_from_name(text) to supabase_auth_admin;
    grant execute on function public.company_slug_is_reserved(text) to supabase_auth_admin;
    grant execute on function public.next_company_slug(text, uuid) to supabase_auth_admin;
    grant execute on function public.next_person_card_slug(uuid, text, uuid) to supabase_auth_admin;
    grant execute on function public.companies_mint_slug() to supabase_auth_admin;
    grant execute on function public.team_members_mint_card_slug() to supabase_auth_admin;
  end if;
end $$;

notify pgrst, 'reload schema';

-- ========== 20260901120000_gmail.sql ==========
-- Per-seat Gmail links. Tokens stay RPC-only. Messages can be tagged to a job.
-- Safe to re-run.

create table if not exists public.gmail_accounts (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  staff_id uuid not null references public.team_members (id) on delete cascade,
  google_email text not null default '',
  linked boolean not null default false,
  linked_at timestamptz,
  source text not null default 'demo' check (source in ('demo', 'google')),
  created_at timestamptz not null default now(),
  unique (company_id, staff_id)
);

alter table public.gmail_accounts add column if not exists google_email text;
alter table public.gmail_accounts add column if not exists linked boolean;
alter table public.gmail_accounts add column if not exists linked_at timestamptz;
alter table public.gmail_accounts add column if not exists source text;
alter table public.gmail_accounts add column if not exists created_at timestamptz;

update public.gmail_accounts set google_email = coalesce(google_email, '') where google_email is null;
update public.gmail_accounts set linked = coalesce(linked, false) where linked is null;
update public.gmail_accounts set source = coalesce(nullif(source, ''), 'demo') where source is null or source = '';
update public.gmail_accounts set created_at = coalesce(created_at, now()) where created_at is null;

alter table public.gmail_accounts alter column google_email set default '';
alter table public.gmail_accounts alter column google_email set not null;
alter table public.gmail_accounts alter column linked set default false;
alter table public.gmail_accounts alter column linked set not null;
alter table public.gmail_accounts alter column source set default 'demo';
alter table public.gmail_accounts alter column source set not null;
alter table public.gmail_accounts alter column created_at set default now();
alter table public.gmail_accounts alter column created_at set not null;

do $$
begin
  alter table public.gmail_accounts
    add constraint gmail_accounts_source_check check (source in ('demo', 'google'));
exception
  when duplicate_object then null;
end $$;

create index if not exists gmail_accounts_company_idx on public.gmail_accounts (company_id);
create index if not exists gmail_accounts_staff_idx on public.gmail_accounts (staff_id);

create table if not exists public.gmail_tokens (
  account_id uuid primary key references public.gmail_accounts (id) on delete cascade,
  refresh_token text,
  access_token text,
  token_expires_at timestamptz
);

create table if not exists public.gmail_messages (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  account_id uuid not null references public.gmail_accounts (id) on delete cascade,
  gmail_id text not null default '',
  thread_id text not null default '',
  from_name text not null default '',
  from_email text not null default '',
  to_email text not null default '',
  subject text not null default '',
  snippet text not null default '',
  body_text text not null default '',
  received_at timestamptz not null default now(),
  direction text not null default 'inbound',
  job_id uuid references public.jobs (id) on delete set null,
  contact_id uuid references public.contacts (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (account_id, gmail_id)
);

alter table public.gmail_messages add column if not exists gmail_id text;
alter table public.gmail_messages add column if not exists thread_id text;
alter table public.gmail_messages add column if not exists from_name text;
alter table public.gmail_messages add column if not exists from_email text;
alter table public.gmail_messages add column if not exists to_email text;
alter table public.gmail_messages add column if not exists subject text;
alter table public.gmail_messages add column if not exists snippet text;
alter table public.gmail_messages add column if not exists body_text text;
alter table public.gmail_messages add column if not exists received_at timestamptz;
alter table public.gmail_messages add column if not exists direction text;
alter table public.gmail_messages add column if not exists job_id uuid;
alter table public.gmail_messages add column if not exists contact_id uuid;
alter table public.gmail_messages add column if not exists created_at timestamptz;
alter table public.gmail_messages add column if not exists account_id uuid;
alter table public.gmail_messages add column if not exists company_id uuid;

update public.gmail_messages set gmail_id = coalesce(gmail_id, '') where gmail_id is null;
update public.gmail_messages set thread_id = coalesce(thread_id, '') where thread_id is null;
update public.gmail_messages set from_name = coalesce(from_name, '') where from_name is null;
update public.gmail_messages set from_email = coalesce(from_email, '') where from_email is null;
update public.gmail_messages set to_email = coalesce(to_email, '') where to_email is null;
update public.gmail_messages set subject = coalesce(subject, '') where subject is null;
update public.gmail_messages set snippet = coalesce(snippet, '') where snippet is null;
update public.gmail_messages set body_text = coalesce(body_text, '') where body_text is null;
update public.gmail_messages set direction = coalesce(nullif(direction, ''), 'inbound') where direction is null or direction = '';
update public.gmail_messages set received_at = coalesce(received_at, now()) where received_at is null;
update public.gmail_messages set created_at = coalesce(created_at, now()) where created_at is null;

alter table public.gmail_messages alter column gmail_id set default '';
alter table public.gmail_messages alter column gmail_id set not null;
alter table public.gmail_messages alter column thread_id set default '';
alter table public.gmail_messages alter column thread_id set not null;
alter table public.gmail_messages alter column from_name set default '';
alter table public.gmail_messages alter column from_name set not null;
alter table public.gmail_messages alter column from_email set default '';
alter table public.gmail_messages alter column from_email set not null;
alter table public.gmail_messages alter column to_email set default '';
alter table public.gmail_messages alter column to_email set not null;
alter table public.gmail_messages alter column subject set default '';
alter table public.gmail_messages alter column subject set not null;
alter table public.gmail_messages alter column snippet set default '';
alter table public.gmail_messages alter column snippet set not null;
alter table public.gmail_messages alter column body_text set default '';
alter table public.gmail_messages alter column body_text set not null;
alter table public.gmail_messages alter column received_at set default now();
alter table public.gmail_messages alter column received_at set not null;
alter table public.gmail_messages alter column direction set default 'inbound';
alter table public.gmail_messages alter column direction set not null;
alter table public.gmail_messages alter column created_at set default now();
alter table public.gmail_messages alter column created_at set not null;

do $$
begin
  alter table public.gmail_messages
    add constraint gmail_messages_direction_check check (direction in ('inbound', 'outbound'));
exception
  when duplicate_object then null;
end $$;

create index if not exists gmail_messages_company_received_idx on public.gmail_messages (company_id, received_at desc);
create index if not exists gmail_messages_job_id_idx on public.gmail_messages (job_id);
create index if not exists gmail_messages_contact_id_idx on public.gmail_messages (contact_id);
create index if not exists gmail_messages_account_idx on public.gmail_messages (account_id);
create unique index if not exists gmail_messages_account_gmail_id_idx
  on public.gmail_messages (account_id, gmail_id);

alter table public.gmail_accounts enable row level security;
alter table public.gmail_tokens enable row level security;
alter table public.gmail_messages enable row level security;
alter table public.gmail_accounts replica identity full;
alter table public.gmail_messages replica identity full;

drop policy if exists "company isolation" on public.gmail_accounts;
create policy "company isolation" on public.gmail_accounts
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

drop policy if exists "company isolation" on public.gmail_messages;
create policy "company isolation" on public.gmail_messages
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

-- Tokens never leave through the Data API. Access is RPC-only.
revoke all on public.gmail_tokens from anon, authenticated, public;

grant select, insert, update, delete on public.gmail_accounts to authenticated;
grant select, insert, update, delete on public.gmail_messages to authenticated;

do $$
begin
  begin
    execute 'alter publication supabase_realtime add table public.gmail_accounts';
  exception
    when duplicate_object then null;
  end;
  begin
    execute 'alter publication supabase_realtime add table public.gmail_messages';
  exception
    when duplicate_object then null;
  end;
end $$;

create or replace function public.save_gmail_tokens(
  p_staff_id uuid,
  p_google_email text,
  p_refresh_token text,
  p_access_token text,
  p_token_expires_at timestamptz
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  account uuid;
  company uuid;
begin
  company := public.current_company_id();
  if company is null then
    raise exception 'Not signed in';
  end if;
  if public.current_staff_id() is distinct from p_staff_id and not public.current_is_company_admin() then
    raise exception 'You can only connect your own Gmail';
  end if;

  insert into public.gmail_accounts (
    company_id, staff_id, google_email, linked, linked_at, source
  )
  values (
    company, p_staff_id, coalesce(p_google_email, ''),
    true, now(), 'google'
  )
  on conflict (company_id, staff_id) do update
    set google_email = excluded.google_email,
        linked = true,
        linked_at = now(),
        source = 'google';

  select id into account
  from public.gmail_accounts
  where company_id = company and staff_id = p_staff_id;

  insert into public.gmail_tokens (account_id, refresh_token, access_token, token_expires_at)
  values (
    account,
    coalesce(nullif(p_refresh_token, ''), (select refresh_token from public.gmail_tokens where account_id = account)),
    p_access_token,
    p_token_expires_at
  )
  on conflict (account_id) do update
    set refresh_token = coalesce(nullif(excluded.refresh_token, ''), public.gmail_tokens.refresh_token),
        access_token = excluded.access_token,
        token_expires_at = excluded.token_expires_at;

  return account;
end;
$$;

revoke all on function public.save_gmail_tokens(uuid, text, text, text, timestamptz) from public;
grant execute on function public.save_gmail_tokens(uuid, text, text, text, timestamptz) to authenticated;

create or replace function public.gmail_credentials(target_staff_id uuid)
returns table (
  account_id uuid,
  refresh_token text,
  access_token text,
  token_expires_at timestamptz,
  google_email text
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if public.current_staff_id() is distinct from target_staff_id and not public.current_is_company_admin() then
    raise exception 'Not allowed to read that Gmail account';
  end if;
  return query
    select
      a.id,
      t.refresh_token,
      t.access_token,
      t.token_expires_at,
      a.google_email
    from public.gmail_accounts a
    join public.gmail_tokens t on t.account_id = a.id
    where a.staff_id = target_staff_id
      and a.company_id = public.current_company_id()
      and a.linked = true
      and a.source = 'google';
end;
$$;

revoke all on function public.gmail_credentials(uuid) from public;
grant execute on function public.gmail_credentials(uuid) to authenticated;

create or replace function public.disconnect_gmail(p_staff_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if public.current_staff_id() is distinct from p_staff_id and not public.current_is_company_admin() then
    raise exception 'You can only disconnect your own Gmail';
  end if;
  delete from public.gmail_tokens t
    using public.gmail_accounts a
    where t.account_id = a.id
      and a.staff_id = p_staff_id
      and a.company_id = public.current_company_id();
  update public.gmail_accounts
    set linked = false,
        google_email = '',
        linked_at = null,
        source = 'demo'
    where staff_id = p_staff_id
      and company_id = public.current_company_id();
end;
$$;

revoke all on function public.disconnect_gmail(uuid) from public;
grant execute on function public.disconnect_gmail(uuid) to authenticated;

notify pgrst, 'reload schema';

-- ========== 20260901140000_gmail_send.sql ==========
-- CC addresses and extra people on a Gmail thread (homeowner + referral partner).
-- Safe to re-run.

alter table public.gmail_messages add column if not exists cc_email text;
alter table public.gmail_messages add column if not exists related_contact_ids uuid[];

update public.gmail_messages set cc_email = coalesce(cc_email, '') where cc_email is null;
update public.gmail_messages set related_contact_ids = coalesce(related_contact_ids, '{}') where related_contact_ids is null;

alter table public.gmail_messages alter column cc_email set default '';
alter table public.gmail_messages alter column cc_email set not null;
alter table public.gmail_messages alter column related_contact_ids set default '{}';
alter table public.gmail_messages alter column related_contact_ids set not null;

notify pgrst, 'reload schema';

-- ========== 20260901150000_email_signatures.sql ==========
-- Company default email signature plus a per-seat override.
-- Safe to re-run.

alter table public.companies
  add column if not exists default_email_signature text not null default '';

alter table public.companies
  add column if not exists email_templates jsonb not null default '{}'::jsonb;

comment on column public.companies.email_templates is
  'Per-email subject, headline, message, and button overrides. Empty fields use the built-in wording.';

create or replace function public.company_email_templates(p_company_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(email_templates, '{}'::jsonb)
  from public.companies
  where id = p_company_id;
$$;

revoke all on function public.company_email_templates(uuid) from public;
grant execute on function public.company_email_templates(uuid) to anon, authenticated;

alter table public.team_members
  add column if not exists email_signature text not null default '';

notify pgrst, 'reload schema';

-- ========== 20260903150000_card_photos.sql ==========
-- Seat profile photos plus a separate wide logo for the top of a digital card.
-- The document logo (estimates, invoices, Pages) stays on logo_url.
-- Safe to re-run.

alter table public.companies
  add column if not exists card_logo_url text not null default '',
  add column if not exists card_logo_storage_path text not null default '';

alter table public.team_members
  add column if not exists photo_url text not null default '',
  add column if not exists photo_storage_path text not null default '';

create or replace function public.shared_card(p_company text, p_person text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_company public.companies%rowtype;
  v_staff public.team_members%rowtype;
  v_company_slug text;
  v_person_slug text;
  v_company_json jsonb;
begin
  v_company_slug := lower(trim(coalesce(p_company, '')));
  v_person_slug := lower(trim(coalesce(p_person, '')));
  if v_company_slug = '' or v_person_slug = '' then
    return null;
  end if;

  select * into v_company
  from public.companies
  where lower(slug) = v_company_slug
  limit 1;
  if not found then
    return null;
  end if;

  v_company_json := jsonb_build_object(
    'name', v_company.name,
    'phone', coalesce(v_company.phone, ''),
    'email', coalesce(v_company.email, ''),
    'website', coalesce(v_company.website, ''),
    'street', coalesce(v_company.street, ''),
    'city', coalesce(v_company.city, ''),
    'state', coalesce(v_company.state, ''),
    'postalCode', coalesce(v_company.postal_code, ''),
    'logoUrl', coalesce(v_company.logo_url, ''),
    'cardLogoUrl', coalesce(v_company.card_logo_url, ''),
    'slug', v_company.slug
  );

  select * into v_staff
  from public.team_members
  where company_id = v_company.id
    and lower(card_slug) = v_person_slug
  limit 1;

  if not found or coalesce(v_staff.locked, false) then
    return jsonb_build_object(
      'available', false,
      'company', v_company_json,
      'person', null
    );
  end if;

  return jsonb_build_object(
    'available', true,
    'company', v_company_json,
    'person', jsonb_build_object(
      'name', v_staff.name,
      'title', coalesce(v_staff.title, ''),
      'initials', coalesce(
        nullif(v_staff.initials, ''),
        upper(left(v_staff.name, 2))
      ),
      'email', coalesce(v_staff.email, ''),
      'phone', coalesce(v_staff.phone, ''),
      'photoUrl', coalesce(v_staff.photo_url, ''),
      'cardSlug', v_staff.card_slug
    )
  );
end;
$$;

alter function public.shared_card(text, text) owner to postgres;
revoke all on function public.shared_card(text, text) from public;
grant execute on function public.shared_card(text, text) to anon, authenticated;

notify pgrst, 'reload schema';

-- ========== 20260903170000_payments_reviews.sql ==========
-- Ways to get paid plus a Google review link on the digital card.
-- The review link is per company, and each seat can point at their own office.
-- Safe to re-run.

alter table public.companies
  add column if not exists payment_venmo text not null default '',
  add column if not exists payment_zelle text not null default '',
  add column if not exists payment_cashapp text not null default '',
  add column if not exists payment_paypal text not null default '',
  add column if not exists payment_note text not null default '',
  add column if not exists google_review_url text not null default '';

alter table public.team_members
  add column if not exists google_review_url text not null default '';

create or replace function public.shared_card(p_company text, p_person text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_company public.companies%rowtype;
  v_staff public.team_members%rowtype;
  v_company_slug text;
  v_person_slug text;
  v_company_json jsonb;
begin
  v_company_slug := lower(trim(coalesce(p_company, '')));
  v_person_slug := lower(trim(coalesce(p_person, '')));
  if v_company_slug = '' or v_person_slug = '' then
    return null;
  end if;

  select * into v_company
  from public.companies
  where lower(slug) = v_company_slug
  limit 1;
  if not found then
    return null;
  end if;

  v_company_json := jsonb_build_object(
    'name', v_company.name,
    'phone', coalesce(v_company.phone, ''),
    'email', coalesce(v_company.email, ''),
    'website', coalesce(v_company.website, ''),
    'street', coalesce(v_company.street, ''),
    'city', coalesce(v_company.city, ''),
    'state', coalesce(v_company.state, ''),
    'postalCode', coalesce(v_company.postal_code, ''),
    'logoUrl', coalesce(v_company.logo_url, ''),
    'cardLogoUrl', coalesce(v_company.card_logo_url, ''),
    'googleReviewUrl', coalesce(v_company.google_review_url, ''),
    'paymentVenmo', coalesce(v_company.payment_venmo, ''),
    'paymentZelle', coalesce(v_company.payment_zelle, ''),
    'paymentCashapp', coalesce(v_company.payment_cashapp, ''),
    'paymentPaypal', coalesce(v_company.payment_paypal, ''),
    'paymentNote', coalesce(v_company.payment_note, ''),
    'slug', v_company.slug
  );

  select * into v_staff
  from public.team_members
  where company_id = v_company.id
    and lower(card_slug) = v_person_slug
  limit 1;

  if not found or coalesce(v_staff.locked, false) then
    return jsonb_build_object(
      'available', false,
      'company', v_company_json,
      'person', null
    );
  end if;

  return jsonb_build_object(
    'available', true,
    'company', v_company_json,
    'person', jsonb_build_object(
      'name', v_staff.name,
      'title', coalesce(v_staff.title, ''),
      'initials', coalesce(
        nullif(v_staff.initials, ''),
        upper(left(v_staff.name, 2))
      ),
      'email', coalesce(v_staff.email, ''),
      'phone', coalesce(v_staff.phone, ''),
      'photoUrl', coalesce(v_staff.photo_url, ''),
      'googleReviewUrl', coalesce(v_staff.google_review_url, ''),
      'cardSlug', v_staff.card_slug
    )
  );
end;
$$;

alter function public.shared_card(text, text) owner to postgres;
revoke all on function public.shared_card(text, text) from public;
grant execute on function public.shared_card(text, text) to anon, authenticated;

notify pgrst, 'reload schema';

-- ========== 20260903190000_google_locations.sql ==========
-- Google review listings as named offices. A company creates a location once,
-- then each seat is pointed at the office their reviews should land on.
-- Replaces the free-text review link that lived on companies and team_members.
-- Safe to re-run.

create table if not exists public.google_locations (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  name text not null,
  review_url text not null default '',
  is_default boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists google_locations_company_id_idx
  on public.google_locations (company_id);

alter table public.google_locations enable row level security;

drop policy if exists "company isolation" on public.google_locations;
create policy "company isolation" on public.google_locations
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

alter table public.team_members
  add column if not exists google_location_id uuid
    references public.google_locations (id) on delete set null;

create index if not exists team_members_google_location_id_idx
  on public.team_members (google_location_id);

-- Carry the old links over so nobody loses a listing. The company link becomes
-- the default office; any seat link that differs becomes its own office and
-- keeps that seat pointed at it. Names are generic on purpose — rename them.
do $$
declare
  c record;
  s record;
  v_location uuid;
  v_seq integer;
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'companies' and column_name = 'google_review_url'
  ) then
    return;
  end if;

  for c in select id, name, coalesce(google_review_url, '') as url from public.companies loop
    v_location := null;

    if nullif(trim(c.url), '') is not null then
      select id into v_location
      from public.google_locations
      where company_id = c.id and review_url = trim(c.url)
      limit 1;

      if v_location is null then
        insert into public.google_locations (company_id, name, review_url, is_default)
        values (c.id, 'Main office', trim(c.url), true)
        returning id into v_location;
      end if;
    end if;

    for s in
      select id, coalesce(google_review_url, '') as url
      from public.team_members
      where company_id = c.id
        and nullif(trim(coalesce(google_review_url, '')), '') is not null
        and google_location_id is null
    loop
      declare
        v_seat_location uuid;
      begin
        select id into v_seat_location
        from public.google_locations
        where company_id = c.id and review_url = trim(s.url)
        limit 1;

        if v_seat_location is null then
          select count(*) into v_seq from public.google_locations where company_id = c.id;
          insert into public.google_locations (company_id, name, review_url, is_default)
          values (
            c.id,
            case when v_seq = 0 then 'Main office' else 'Office ' || (v_seq + 1)::text end,
            trim(s.url),
            v_seq = 0
          )
          returning id into v_seat_location;
        end if;

        update public.team_members
        set google_location_id = v_seat_location
        where id = s.id;
      end;
    end loop;
  end loop;
end $$;

-- A company with exactly one listing should have it as the default.
update public.google_locations l
set is_default = true
where not l.is_default
  and not exists (
    select 1 from public.google_locations d
    where d.company_id = l.company_id and d.is_default
  )
  and l.id = (
    select x.id from public.google_locations x
    where x.company_id = l.company_id
    order by x.created_at, x.id
    limit 1
  );

-- Exactly one default per company.
create unique index if not exists google_locations_one_default_uidx
  on public.google_locations (company_id)
  where is_default;

alter table public.google_locations replica identity full;
do $$
begin
  alter publication supabase_realtime add table public.google_locations;
exception
  when duplicate_object then null;
end $$;

create or replace function public.shared_card(p_company text, p_person text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_company public.companies%rowtype;
  v_staff public.team_members%rowtype;
  v_company_slug text;
  v_person_slug text;
  v_company_json jsonb;
  v_default_review text := '';
  v_review text := '';
begin
  v_company_slug := lower(trim(coalesce(p_company, '')));
  v_person_slug := lower(trim(coalesce(p_person, '')));
  if v_company_slug = '' or v_person_slug = '' then
    return null;
  end if;

  select * into v_company
  from public.companies
  where lower(slug) = v_company_slug
  limit 1;
  if not found then
    return null;
  end if;

  select coalesce(review_url, '') into v_default_review
  from public.google_locations
  where company_id = v_company.id and is_default
  limit 1;
  v_default_review := coalesce(v_default_review, '');

  v_company_json := jsonb_build_object(
    'name', v_company.name,
    'phone', coalesce(v_company.phone, ''),
    'email', coalesce(v_company.email, ''),
    'website', coalesce(v_company.website, ''),
    'street', coalesce(v_company.street, ''),
    'city', coalesce(v_company.city, ''),
    'state', coalesce(v_company.state, ''),
    'postalCode', coalesce(v_company.postal_code, ''),
    'logoUrl', coalesce(v_company.logo_url, ''),
    'cardLogoUrl', coalesce(v_company.card_logo_url, ''),
    'googleReviewUrl', v_default_review,
    'paymentVenmo', coalesce(v_company.payment_venmo, ''),
    'paymentZelle', coalesce(v_company.payment_zelle, ''),
    'paymentCashapp', coalesce(v_company.payment_cashapp, ''),
    'paymentPaypal', coalesce(v_company.payment_paypal, ''),
    'paymentNote', coalesce(v_company.payment_note, ''),
    'slug', v_company.slug
  );

  select * into v_staff
  from public.team_members
  where company_id = v_company.id
    and lower(card_slug) = v_person_slug
  limit 1;

  if not found or coalesce(v_staff.locked, false) then
    return jsonb_build_object(
      'available', false,
      'company', v_company_json,
      'person', null
    );
  end if;

  if v_staff.google_location_id is not null then
    select coalesce(review_url, '') into v_review
    from public.google_locations
    where id = v_staff.google_location_id
    limit 1;
  end if;
  v_review := coalesce(nullif(trim(coalesce(v_review, '')), ''), v_default_review);

  return jsonb_build_object(
    'available', true,
    'company', v_company_json,
    'person', jsonb_build_object(
      'name', v_staff.name,
      'title', coalesce(v_staff.title, ''),
      'initials', coalesce(
        nullif(v_staff.initials, ''),
        upper(left(v_staff.name, 2))
      ),
      'email', coalesce(v_staff.email, ''),
      'phone', coalesce(v_staff.phone, ''),
      'photoUrl', coalesce(v_staff.photo_url, ''),
      'googleReviewUrl', v_review,
      'cardSlug', v_staff.card_slug
    )
  );
end;
$$;

alter function public.shared_card(text, text) owner to postgres;
revoke all on function public.shared_card(text, text) from public;
grant execute on function public.shared_card(text, text) to anon, authenticated;

notify pgrst, 'reload schema';

-- ========== 20260903200000_social_links.sql ==========
-- Social pages on the digital business card. The website already lives on
-- companies.website; these are the profiles a homeowner might follow.
-- Safe to re-run.

alter table public.companies
  add column if not exists social_facebook text not null default '',
  add column if not exists social_instagram text not null default '',
  add column if not exists social_youtube text not null default '',
  add column if not exists social_linkedin text not null default '',
  add column if not exists social_tiktok text not null default '';

create or replace function public.shared_card(p_company text, p_person text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_company public.companies%rowtype;
  v_staff public.team_members%rowtype;
  v_company_slug text;
  v_person_slug text;
  v_company_json jsonb;
  v_default_review text := '';
  v_review text := '';
begin
  v_company_slug := lower(trim(coalesce(p_company, '')));
  v_person_slug := lower(trim(coalesce(p_person, '')));
  if v_company_slug = '' or v_person_slug = '' then
    return null;
  end if;

  select * into v_company
  from public.companies
  where lower(slug) = v_company_slug
  limit 1;
  if not found then
    return null;
  end if;

  select coalesce(review_url, '') into v_default_review
  from public.google_locations
  where company_id = v_company.id and is_default
  limit 1;
  v_default_review := coalesce(v_default_review, '');

  v_company_json := jsonb_build_object(
    'name', v_company.name,
    'phone', coalesce(v_company.phone, ''),
    'email', coalesce(v_company.email, ''),
    'website', coalesce(v_company.website, ''),
    'street', coalesce(v_company.street, ''),
    'city', coalesce(v_company.city, ''),
    'state', coalesce(v_company.state, ''),
    'postalCode', coalesce(v_company.postal_code, ''),
    'logoUrl', coalesce(v_company.logo_url, ''),
    'cardLogoUrl', coalesce(v_company.card_logo_url, ''),
    'googleReviewUrl', v_default_review,
    'paymentVenmo', coalesce(v_company.payment_venmo, ''),
    'paymentZelle', coalesce(v_company.payment_zelle, ''),
    'paymentCashapp', coalesce(v_company.payment_cashapp, ''),
    'paymentPaypal', coalesce(v_company.payment_paypal, ''),
    'paymentNote', coalesce(v_company.payment_note, ''),
    'socialFacebook', coalesce(v_company.social_facebook, ''),
    'socialInstagram', coalesce(v_company.social_instagram, ''),
    'socialYoutube', coalesce(v_company.social_youtube, ''),
    'socialLinkedin', coalesce(v_company.social_linkedin, ''),
    'socialTiktok', coalesce(v_company.social_tiktok, ''),
    'slug', v_company.slug
  );

  select * into v_staff
  from public.team_members
  where company_id = v_company.id
    and lower(card_slug) = v_person_slug
  limit 1;

  if not found or coalesce(v_staff.locked, false) then
    return jsonb_build_object(
      'available', false,
      'company', v_company_json,
      'person', null
    );
  end if;

  if v_staff.google_location_id is not null then
    select coalesce(review_url, '') into v_review
    from public.google_locations
    where id = v_staff.google_location_id
    limit 1;
  end if;
  v_review := coalesce(nullif(trim(coalesce(v_review, '')), ''), v_default_review);

  return jsonb_build_object(
    'available', true,
    'company', v_company_json,
    'person', jsonb_build_object(
      'name', v_staff.name,
      'title', coalesce(v_staff.title, ''),
      'initials', coalesce(
        nullif(v_staff.initials, ''),
        upper(left(v_staff.name, 2))
      ),
      'email', coalesce(v_staff.email, ''),
      'phone', coalesce(v_staff.phone, ''),
      'photoUrl', coalesce(v_staff.photo_url, ''),
      'googleReviewUrl', v_review,
      'cardSlug', v_staff.card_slug
    )
  );
end;
$$;

alter function public.shared_card(text, text) owner to postgres;
revoke all on function public.shared_card(text, text) from public;
grant execute on function public.shared_card(text, text) to anon, authenticated;

notify pgrst, 'reload schema';

-- ========== 20260903210000_card_analytics.sql ==========
-- Digital business card analytics: opens plus every tap on the card.
-- Guests are anonymous, so writes go through one security-definer function that
-- resolves the company and seat from the public slugs. Reads are company-scoped.
-- Safe to re-run.

create table if not exists public.card_events (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  staff_id uuid not null references public.team_members (id) on delete cascade,
  kind text not null,
  detail text not null default '',
  ip_address text not null default '',
  user_agent text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists card_events_company_created_idx
  on public.card_events (company_id, created_at desc);
create index if not exists card_events_staff_kind_idx
  on public.card_events (staff_id, kind);

alter table public.card_events enable row level security;

drop policy if exists "company read" on public.card_events;
create policy "company read" on public.card_events
  for select to authenticated
  using (company_id = public.current_company_id());

grant select on table public.card_events to authenticated;

create or replace function public.record_card_event(
  p_company text,
  p_person text,
  p_kind text,
  p_detail text default '',
  p_ip text default '',
  p_user_agent text default ''
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company_id uuid;
  v_staff_id uuid;
  v_kind text;
begin
  v_kind := lower(trim(coalesce(p_kind, '')));
  if v_kind not in (
    'view', 'save_contact', 'review', 'call', 'text', 'email', 'website', 'social', 'payment'
  ) then
    return;
  end if;

  select id into v_company_id
  from public.companies
  where lower(slug) = lower(trim(coalesce(p_company, '')))
  limit 1;
  if v_company_id is null then
    return;
  end if;

  select id into v_staff_id
  from public.team_members
  where company_id = v_company_id
    and lower(card_slug) = lower(trim(coalesce(p_person, '')))
    and coalesce(locked, false) = false
  limit 1;
  if v_staff_id is null then
    return;
  end if;

  insert into public.card_events (
    company_id, staff_id, kind, detail, ip_address, user_agent
  )
  values (
    v_company_id,
    v_staff_id,
    v_kind,
    left(coalesce(p_detail, ''), 60),
    left(coalesce(p_ip, ''), 80),
    left(coalesce(p_user_agent, ''), 500)
  );
end;
$$;

alter function public.record_card_event(text, text, text, text, text, text) owner to postgres;
revoke all on function public.record_card_event(text, text, text, text, text, text) from public;
grant execute on function public.record_card_event(text, text, text, text, text, text)
  to anon, authenticated;

-- Totals per seat. Runs as the caller so RLS keeps it to their own company.
create or replace function public.card_event_totals(p_since timestamptz default null)
returns table (staff_id uuid, kind text, total bigint)
language sql
stable
as $$
  select e.staff_id, e.kind, count(*)::bigint as total
  from public.card_events e
  where e.company_id = public.current_company_id()
    and (p_since is null or e.created_at >= p_since)
  group by e.staff_id, e.kind;
$$;

revoke all on function public.card_event_totals(timestamptz) from public, anon;
grant execute on function public.card_event_totals(timestamptz) to authenticated;

notify pgrst, 'reload schema';

-- ========== 20260903220000_eagleview.sql ==========
-- EagleView Measurement Orders: company connector + per-job orders.
-- Safe to re-run.

create table if not exists public.eagleview_connections (
  company_id uuid primary key references public.companies (id) on delete cascade,
  client_id text not null default '',
  client_secret text not null default '',
  sandbox boolean not null default true,
  default_product text not null default 'premium_residential',
  webhook_token text not null default '',
  linked boolean not null default false,
  linked_at timestamptz,
  access_token text not null default '',
  token_expires_at timestamptz,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

alter table public.eagleview_connections add column if not exists client_id text;
alter table public.eagleview_connections add column if not exists client_secret text;
alter table public.eagleview_connections add column if not exists sandbox boolean;
alter table public.eagleview_connections add column if not exists default_product text;
alter table public.eagleview_connections add column if not exists webhook_token text;
alter table public.eagleview_connections add column if not exists linked boolean;
alter table public.eagleview_connections add column if not exists linked_at timestamptz;
alter table public.eagleview_connections add column if not exists access_token text;
alter table public.eagleview_connections add column if not exists token_expires_at timestamptz;
alter table public.eagleview_connections add column if not exists updated_at timestamptz;
alter table public.eagleview_connections add column if not exists created_at timestamptz;

update public.eagleview_connections set client_id = coalesce(client_id, '') where client_id is null;
update public.eagleview_connections set client_secret = coalesce(client_secret, '') where client_secret is null;
update public.eagleview_connections set sandbox = coalesce(sandbox, true) where sandbox is null;
update public.eagleview_connections set default_product = coalesce(nullif(default_product, ''), 'premium_residential') where default_product is null or default_product = '';
update public.eagleview_connections set webhook_token = coalesce(webhook_token, '') where webhook_token is null;
update public.eagleview_connections set linked = coalesce(linked, false) where linked is null;
update public.eagleview_connections set access_token = coalesce(access_token, '') where access_token is null;
update public.eagleview_connections set updated_at = coalesce(updated_at, now()) where updated_at is null;
update public.eagleview_connections set created_at = coalesce(created_at, now()) where created_at is null;

alter table public.eagleview_connections alter column client_id set default '';
alter table public.eagleview_connections alter column client_id set not null;
alter table public.eagleview_connections alter column client_secret set default '';
alter table public.eagleview_connections alter column client_secret set not null;
alter table public.eagleview_connections alter column sandbox set default true;
alter table public.eagleview_connections alter column sandbox set not null;
alter table public.eagleview_connections alter column default_product set default 'premium_residential';
alter table public.eagleview_connections alter column default_product set not null;
alter table public.eagleview_connections alter column webhook_token set default '';
alter table public.eagleview_connections alter column webhook_token set not null;
alter table public.eagleview_connections alter column linked set default false;
alter table public.eagleview_connections alter column linked set not null;
alter table public.eagleview_connections alter column access_token set default '';
alter table public.eagleview_connections alter column access_token set not null;
alter table public.eagleview_connections alter column updated_at set default now();
alter table public.eagleview_connections alter column updated_at set not null;
alter table public.eagleview_connections alter column created_at set default now();
alter table public.eagleview_connections alter column created_at set not null;

alter table public.eagleview_connections enable row level security;

drop policy if exists "company isolation" on public.eagleview_connections;
create policy "company isolation" on public.eagleview_connections
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

grant select, insert, update, delete on table public.eagleview_connections to authenticated;

create table if not exists public.eagleview_orders (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  job_id uuid not null references public.jobs (id) on delete cascade,
  estimate_id uuid references public.estimates (id) on delete set null,
  reference_id text not null default '',
  eagleview_order_id text not null default '',
  eagleview_report_id text not null default '',
  product text not null default 'premium_residential',
  status text not null default 'queued'
    check (status in ('queued', 'in_progress', 'ready', 'failed', 'cancelled')),
  status_detail text not null default '',
  address_line text not null default '',
  city text not null default '',
  state text not null default '',
  postal_code text not null default '',
  claim_number text not null default '',
  total_squares numeric,
  waste_percent numeric,
  pitch_summary text not null default '',
  measurements jsonb not null default '{}'::jsonb,
  report_file_id uuid references public.job_files (id) on delete set null,
  report_url text not null default '',
  applied_estimate_id uuid references public.estimates (id) on delete set null,
  applied_at timestamptz,
  mocked boolean not null default false,
  ordered_by text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.eagleview_orders add column if not exists estimate_id uuid;
alter table public.eagleview_orders add column if not exists reference_id text;
alter table public.eagleview_orders add column if not exists eagleview_order_id text;
alter table public.eagleview_orders add column if not exists eagleview_report_id text;
alter table public.eagleview_orders add column if not exists product text;
alter table public.eagleview_orders add column if not exists status text;
alter table public.eagleview_orders add column if not exists status_detail text;
alter table public.eagleview_orders add column if not exists address_line text;
alter table public.eagleview_orders add column if not exists city text;
alter table public.eagleview_orders add column if not exists state text;
alter table public.eagleview_orders add column if not exists postal_code text;
alter table public.eagleview_orders add column if not exists claim_number text;
alter table public.eagleview_orders add column if not exists total_squares numeric;
alter table public.eagleview_orders add column if not exists waste_percent numeric;
alter table public.eagleview_orders add column if not exists pitch_summary text;
alter table public.eagleview_orders add column if not exists measurements jsonb;
alter table public.eagleview_orders add column if not exists report_file_id uuid;
alter table public.eagleview_orders add column if not exists report_url text;
alter table public.eagleview_orders add column if not exists applied_estimate_id uuid;
alter table public.eagleview_orders add column if not exists applied_at timestamptz;
alter table public.eagleview_orders add column if not exists mocked boolean;
alter table public.eagleview_orders add column if not exists ordered_by text;
alter table public.eagleview_orders add column if not exists created_at timestamptz;
alter table public.eagleview_orders add column if not exists updated_at timestamptz;

update public.eagleview_orders set reference_id = coalesce(reference_id, '') where reference_id is null;
update public.eagleview_orders set eagleview_order_id = coalesce(eagleview_order_id, '') where eagleview_order_id is null;
update public.eagleview_orders set eagleview_report_id = coalesce(eagleview_report_id, '') where eagleview_report_id is null;
update public.eagleview_orders set product = coalesce(nullif(product, ''), 'premium_residential') where product is null or product = '';
update public.eagleview_orders set status = coalesce(nullif(status, ''), 'queued') where status is null or status = '';
update public.eagleview_orders set status_detail = coalesce(status_detail, '') where status_detail is null;
update public.eagleview_orders set address_line = coalesce(address_line, '') where address_line is null;
update public.eagleview_orders set city = coalesce(city, '') where city is null;
update public.eagleview_orders set state = coalesce(state, '') where state is null;
update public.eagleview_orders set postal_code = coalesce(postal_code, '') where postal_code is null;
update public.eagleview_orders set claim_number = coalesce(claim_number, '') where claim_number is null;
update public.eagleview_orders set pitch_summary = coalesce(pitch_summary, '') where pitch_summary is null;
update public.eagleview_orders set measurements = coalesce(measurements, '{}'::jsonb) where measurements is null;
update public.eagleview_orders set report_url = coalesce(report_url, '') where report_url is null;
update public.eagleview_orders set mocked = coalesce(mocked, false) where mocked is null;
update public.eagleview_orders set ordered_by = coalesce(ordered_by, '') where ordered_by is null;
update public.eagleview_orders set created_at = coalesce(created_at, now()) where created_at is null;
update public.eagleview_orders set updated_at = coalesce(updated_at, now()) where updated_at is null;

alter table public.eagleview_orders alter column reference_id set default '';
alter table public.eagleview_orders alter column reference_id set not null;
alter table public.eagleview_orders alter column eagleview_order_id set default '';
alter table public.eagleview_orders alter column eagleview_order_id set not null;
alter table public.eagleview_orders alter column eagleview_report_id set default '';
alter table public.eagleview_orders alter column eagleview_report_id set not null;
alter table public.eagleview_orders alter column product set default 'premium_residential';
alter table public.eagleview_orders alter column product set not null;
alter table public.eagleview_orders alter column status set default 'queued';
alter table public.eagleview_orders alter column status set not null;
alter table public.eagleview_orders alter column status_detail set default '';
alter table public.eagleview_orders alter column status_detail set not null;
alter table public.eagleview_orders alter column address_line set default '';
alter table public.eagleview_orders alter column address_line set not null;
alter table public.eagleview_orders alter column city set default '';
alter table public.eagleview_orders alter column city set not null;
alter table public.eagleview_orders alter column state set default '';
alter table public.eagleview_orders alter column state set not null;
alter table public.eagleview_orders alter column postal_code set default '';
alter table public.eagleview_orders alter column postal_code set not null;
alter table public.eagleview_orders alter column claim_number set default '';
alter table public.eagleview_orders alter column claim_number set not null;
alter table public.eagleview_orders alter column pitch_summary set default '';
alter table public.eagleview_orders alter column pitch_summary set not null;
alter table public.eagleview_orders alter column measurements set default '{}'::jsonb;
alter table public.eagleview_orders alter column measurements set not null;
alter table public.eagleview_orders alter column report_url set default '';
alter table public.eagleview_orders alter column report_url set not null;
alter table public.eagleview_orders alter column mocked set default false;
alter table public.eagleview_orders alter column mocked set not null;
alter table public.eagleview_orders alter column ordered_by set default '';
alter table public.eagleview_orders alter column ordered_by set not null;
alter table public.eagleview_orders alter column created_at set default now();
alter table public.eagleview_orders alter column created_at set not null;
alter table public.eagleview_orders alter column updated_at set default now();
alter table public.eagleview_orders alter column updated_at set not null;

create index if not exists eagleview_orders_company_idx on public.eagleview_orders (company_id);
create index if not exists eagleview_orders_job_idx on public.eagleview_orders (job_id);
create index if not exists eagleview_orders_reference_idx on public.eagleview_orders (reference_id);
create index if not exists eagleview_orders_report_idx on public.eagleview_orders (eagleview_report_id);

alter table public.eagleview_orders enable row level security;

drop policy if exists "company isolation" on public.eagleview_orders;
create policy "company isolation" on public.eagleview_orders
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

grant select, insert, update, delete on table public.eagleview_orders to authenticated;

do $$
begin
  execute 'alter publication supabase_realtime add table public.eagleview_orders';
exception
  when duplicate_object then null;
end $$;

-- Public webhook ingest (token-gated). EagleView often hits GET with query params.
create or replace function public.eagleview_ingest_webhook(
  p_token text,
  p_reference_id text default '',
  p_report_id text default '',
  p_order_id text default '',
  p_status_id integer default null,
  p_status_detail text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_conn public.eagleview_connections%rowtype;
  v_order public.eagleview_orders%rowtype;
  v_status text;
  v_detail text;
begin
  if coalesce(trim(p_token), '') = '' then
    return jsonb_build_object('ok', false, 'error', 'missing_token');
  end if;

  select * into v_conn
  from public.eagleview_connections
  where webhook_token = trim(p_token)
  limit 1;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'invalid_token');
  end if;

  select * into v_order
  from public.eagleview_orders
  where company_id = v_conn.company_id
    and (
      (coalesce(trim(p_reference_id), '') <> '' and reference_id = trim(p_reference_id))
      or (coalesce(trim(p_report_id), '') <> '' and eagleview_report_id = trim(p_report_id))
      or (coalesce(trim(p_order_id), '') <> '' and eagleview_order_id = trim(p_order_id))
    )
  order by created_at desc
  limit 1;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'order_not_found');
  end if;

  v_status := v_order.status;
  if p_status_id = 5 then
    v_status := 'ready';
  elsif p_status_id = 6 then
    v_status := 'failed';
  elsif p_status_id is not null then
    v_status := 'in_progress';
  end if;

  v_detail := coalesce(nullif(trim(p_status_detail), ''), v_order.status_detail);
  if p_status_id is not null and coalesce(nullif(trim(p_status_detail), ''), '') = '' then
    v_detail := 'EagleView status ' || p_status_id::text;
  end if;

  update public.eagleview_orders
  set
    status = v_status,
    status_detail = v_detail,
    eagleview_report_id = case
      when coalesce(trim(p_report_id), '') <> '' then trim(p_report_id)
      else eagleview_report_id
    end,
    eagleview_order_id = case
      when coalesce(trim(p_order_id), '') <> '' then trim(p_order_id)
      else eagleview_order_id
    end,
    updated_at = now()
  where id = v_order.id
  returning * into v_order;

  return jsonb_build_object(
    'ok', true,
    'orderId', v_order.id,
    'status', v_order.status,
    'reportId', v_order.eagleview_report_id
  );
end;
$$;

revoke all on function public.eagleview_ingest_webhook(text, text, text, text, integer, text) from public;
grant execute on function public.eagleview_ingest_webhook(text, text, text, text, integer, text) to anon, authenticated, service_role;

-- ========== 20260904160000_job_file_share_tokens.sql ==========
-- Private job files: optional public share links (unguessable token).
-- Signed-in company members read via /api/storage/object; anon needs a token.

alter table public.job_files
  add column if not exists share_token text;

alter table public.job_files
  add column if not exists share_token_created_at timestamptz;

update public.job_files
set share_token = null
where share_token is not null and btrim(share_token) = '';

create unique index if not exists job_files_share_token_idx
  on public.job_files (share_token)
  where share_token is not null and share_token <> '';

-- Metadata for a file opened via /share/f/{token}.
create or replace function public.shared_job_file(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  token text := trim(coalesce(p_token, ''));
  payload jsonb;
begin
  if length(token) < 16 then
    return null;
  end if;

  select jsonb_build_object(
    'id', f.id,
    'companyId', f.company_id,
    'jobId', f.job_id,
    'name', f.name,
    'mimeType', coalesce(
      nullif(trim(coalesce(to_jsonb(f)->>'content_type', '')), ''),
      nullif(trim(coalesce(to_jsonb(f)->>'mime_type', '')), ''),
      'application/octet-stream'
    ),
    'sizeBytes', f.size_bytes,
    'storagePath', f.storage_path,
    'shareToken', f.share_token
  )
  into payload
  from public.job_files f
  where f.share_token = token
  limit 1;

  return payload;
end;
$$;

revoke all on function public.shared_job_file(text) from public;
grant execute on function public.shared_job_file(text) to anon, authenticated;

-- True when a share token (file, estimate, invoice, or page) may read this object key.
create or replace function public.storage_share_access(p_token text, p_path text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  token text := trim(coalesce(p_token, ''));
  path text := trim(both '/' from coalesce(p_path, ''));
  parts text[];
  company_id uuid;
  kind text;
  job_id uuid;
  path_job text;
  ok boolean := false;
begin
  if length(token) < 6 or path = '' or position('..' in path) > 0 then
    return false;
  end if;

  parts := string_to_array(path, '/');
  if array_length(parts, 1) < 3 then
    return false;
  end if;

  -- Canonical: {companyId}/{kind}/…
  if parts[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' then
    company_id := parts[1]::uuid;
    kind := parts[2];
    path_job := parts[3];
  -- Legacy: {kind}/{companyId}/…
  elsif parts[2] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' then
    kind := parts[1];
    company_id := parts[2]::uuid;
    path_job := parts[3];
  else
    return false;
  end if;

  if kind = 'company-assets' then
    return true;
  end if;

  if kind not in ('job-files', 'job-photos') then
    return false;
  end if;

  -- Explicit file share: exact storage path.
  select true into ok
  from public.job_files f
  where f.share_token = token
    and f.storage_path = path
  limit 1;
  if coalesce(ok, false) then
    return true;
  end if;

  -- Document share: estimate / invoice / page token unlocks that job's photos & files.
  select e.job_id into job_id
  from public.estimates e
  where e.company_id = company_id
    and (
      e.share_token = token
      or coalesce(e.second_share_token, '') = token
    )
  limit 1;

  if job_id is null then
    select i.job_id into job_id
    from public.invoices i
    where i.company_id = company_id
      and i.share_token = token
    limit 1;
  end if;

  if job_id is null then
    select r.job_id into job_id
    from public.photo_reports r
    where r.company_id = company_id
      and r.share_token = token
    limit 1;
  end if;

  if job_id is null then
    return false;
  end if;

  return path_job = job_id::text;
end;
$$;

revoke all on function public.storage_share_access(text, text) from public;
grant execute on function public.storage_share_access(text, text) to anon, authenticated;

-- ========== 20260904170000_company_files.sql ==========
-- Company file directory: warranties, product sheets, and other office templates.
-- Copies attach onto jobs as normal job_files (independent blobs).

create table if not exists public.company_files (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  name text not null,
  category text not null default 'other',
  content_type text not null default 'application/octet-stream',
  size_bytes bigint not null default 0,
  storage_path text not null,
  url text not null,
  notes text not null default '',
  uploaded_by uuid null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists company_files_company_id_idx
  on public.company_files (company_id, created_at desc);

alter table public.company_files enable row level security;

drop policy if exists "company isolation" on public.company_files;
create policy "company isolation" on public.company_files
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

grant select, insert, update, delete on table public.company_files to authenticated;

do $$
begin
  execute 'alter publication supabase_realtime add table public.company_files';
exception
  when duplicate_object then null;
end $$;

-- ========== 20260904180000_shared_card_photo_paths.sql ==========
-- Return storage paths from shared_card so guests can resolve private B2
-- friendly URLs into the public /api/storage/object proxy for company-assets.
-- Safe to re-run.

create or replace function public.shared_card(p_company text, p_person text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_company public.companies%rowtype;
  v_staff public.team_members%rowtype;
  v_company_slug text;
  v_person_slug text;
  v_company_json jsonb;
  v_default_review text := '';
  v_review text := '';
begin
  v_company_slug := lower(trim(coalesce(p_company, '')));
  v_person_slug := lower(trim(coalesce(p_person, '')));
  if v_company_slug = '' or v_person_slug = '' then
    return null;
  end if;

  select * into v_company
  from public.companies
  where lower(slug) = v_company_slug
  limit 1;
  if not found then
    return null;
  end if;

  select coalesce(review_url, '') into v_default_review
  from public.google_locations
  where company_id = v_company.id and is_default
  limit 1;
  v_default_review := coalesce(v_default_review, '');

  v_company_json := jsonb_build_object(
    'name', v_company.name,
    'phone', coalesce(v_company.phone, ''),
    'email', coalesce(v_company.email, ''),
    'website', coalesce(v_company.website, ''),
    'street', coalesce(v_company.street, ''),
    'city', coalesce(v_company.city, ''),
    'state', coalesce(v_company.state, ''),
    'postalCode', coalesce(v_company.postal_code, ''),
    'logoUrl', coalesce(v_company.logo_url, ''),
    'logoStoragePath', coalesce(v_company.logo_storage_path, ''),
    'cardLogoUrl', coalesce(v_company.card_logo_url, ''),
    'cardLogoStoragePath', coalesce(v_company.card_logo_storage_path, ''),
    'googleReviewUrl', v_default_review,
    'paymentVenmo', coalesce(v_company.payment_venmo, ''),
    'paymentZelle', coalesce(v_company.payment_zelle, ''),
    'paymentCashapp', coalesce(v_company.payment_cashapp, ''),
    'paymentPaypal', coalesce(v_company.payment_paypal, ''),
    'paymentNote', coalesce(v_company.payment_note, ''),
    'socialFacebook', coalesce(v_company.social_facebook, ''),
    'socialInstagram', coalesce(v_company.social_instagram, ''),
    'socialYoutube', coalesce(v_company.social_youtube, ''),
    'socialLinkedin', coalesce(v_company.social_linkedin, ''),
    'socialTiktok', coalesce(v_company.social_tiktok, ''),
    'slug', v_company.slug
  );

  select * into v_staff
  from public.team_members
  where company_id = v_company.id
    and lower(card_slug) = v_person_slug
  limit 1;

  if not found or coalesce(v_staff.locked, false) then
    return jsonb_build_object(
      'available', false,
      'company', v_company_json,
      'person', null
    );
  end if;

  if v_staff.google_location_id is not null then
    select coalesce(review_url, '') into v_review
    from public.google_locations
    where id = v_staff.google_location_id
    limit 1;
  end if;
  v_review := coalesce(nullif(trim(coalesce(v_review, '')), ''), v_default_review);

  return jsonb_build_object(
    'available', true,
    'company', v_company_json,
    'person', jsonb_build_object(
      'name', v_staff.name,
      'title', coalesce(v_staff.title, ''),
      'initials', coalesce(
        nullif(v_staff.initials, ''),
        upper(left(v_staff.name, 2))
      ),
      'email', coalesce(v_staff.email, ''),
      'phone', coalesce(v_staff.phone, ''),
      'photoUrl', coalesce(v_staff.photo_url, ''),
      'photoStoragePath', coalesce(v_staff.photo_storage_path, ''),
      'googleReviewUrl', v_review,
      'cardSlug', v_staff.card_slug
    )
  );
end;
$$;

alter function public.shared_card(text, text) owner to postgres;
revoke all on function public.shared_card(text, text) from public;
grant execute on function public.shared_card(text, text) to anon, authenticated;

notify pgrst, 'reload schema';

-- ========== 20260904190000_photo_trashcan.sql ==========
-- Project photo trashcan: soft-delete only. Never remove B2 objects from the app.
-- Safe to re-run.

alter table public.job_photos
  add column if not exists deleted_at timestamptz null,
  add column if not exists deleted_by text not null default '';

create index if not exists job_photos_job_deleted_idx
  on public.job_photos (job_id, deleted_at);

create index if not exists job_photos_company_deleted_idx
  on public.job_photos (company_id, deleted_at);

-- Structured audit trail for every trash / restore (and future purge if ever added).
create table if not exists public.photo_audit_events (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  job_id uuid null references public.jobs (id) on delete set null,
  photo_id uuid not null,
  action text not null,
  actor text not null default '',
  actor_staff_id uuid null,
  caption text not null default '',
  category text not null default '',
  image_url text not null default '',
  storage_path text not null default '',
  detail text not null default '',
  created_at timestamptz not null default now(),
  constraint photo_audit_events_action_check
    check (action in ('deleted', 'restored'))
);

create index if not exists photo_audit_events_job_created_idx
  on public.photo_audit_events (job_id, created_at desc);

create index if not exists photo_audit_events_photo_created_idx
  on public.photo_audit_events (photo_id, created_at desc);

create index if not exists photo_audit_events_company_created_idx
  on public.photo_audit_events (company_id, created_at desc);

alter table public.photo_audit_events enable row level security;

drop policy if exists "company isolation" on public.photo_audit_events;
create policy "company isolation" on public.photo_audit_events
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

grant select, insert on table public.photo_audit_events to authenticated;
-- No update/delete grants: audit rows are append-only from the app.

do $$
begin
  execute 'alter publication supabase_realtime add table public.photo_audit_events';
exception
  when duplicate_object then null;
end $$;

notify pgrst, 'reload schema';

-- ========== 20260904200000_company_audit_events.sql ==========
-- Company-wide audit trail with before/after snapshots and revert markers.
-- Append-only history; revert marks the original row and inserts a compensating event.
-- Safe to re-run.

create table if not exists public.company_audit_events (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  entity_type text not null,
  entity_id uuid not null,
  action text not null,
  actor text not null default '',
  actor_staff_id uuid null,
  summary text not null default '',
  before_state jsonb not null default '{}'::jsonb,
  after_state jsonb not null default '{}'::jsonb,
  changed_fields text[] not null default '{}'::text[],
  related_job_id uuid null,
  related_opportunity_id uuid null,
  reverted_at timestamptz null,
  reverted_by text not null default '',
  revert_of_event_id uuid null references public.company_audit_events (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint company_audit_events_action_check
    check (action in (
      'created',
      'updated',
      'deleted',
      'restored',
      'status_changed',
      'reverted'
    )),
  constraint company_audit_events_entity_type_check
    check (entity_type in (
      'job',
      'contact',
      'opportunity',
      'photo',
      'job_file',
      'estimate',
      'invoice',
      'company_file'
    ))
);

create index if not exists company_audit_events_company_created_idx
  on public.company_audit_events (company_id, created_at desc);

create index if not exists company_audit_events_entity_created_idx
  on public.company_audit_events (entity_type, entity_id, created_at desc);

create index if not exists company_audit_events_job_created_idx
  on public.company_audit_events (related_job_id, created_at desc);

alter table public.company_audit_events enable row level security;

drop policy if exists "company isolation" on public.company_audit_events;
create policy "company isolation" on public.company_audit_events
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

grant select, insert, update on table public.company_audit_events to authenticated;

do $$
begin
  execute 'alter publication supabase_realtime add table public.company_audit_events';
exception
  when duplicate_object then null;
end $$;

notify pgrst, 'reload schema';

-- ========== 20260904210000_company_audit_full_trail.sql ==========
-- Widen company audit trail to cover views, opens, moves, uploads, shares, auth, and more entities.
-- Safe to re-run.

alter table public.company_audit_events
  drop constraint if exists company_audit_events_action_check;

alter table public.company_audit_events
  drop constraint if exists company_audit_events_entity_type_check;

alter table public.company_audit_events
  add constraint company_audit_events_action_check
  check (action in (
    'created',
    'updated',
    'deleted',
    'restored',
    'status_changed',
    'reverted',
    'moved',
    'viewed',
    'opened',
    'uploaded',
    'downloaded',
    'shared',
    'assigned',
    'login',
    'logout',
    'seat_switched',
    'impersonated'
  ));

alter table public.company_audit_events
  add constraint company_audit_events_entity_type_check
  check (entity_type in (
    'job',
    'contact',
    'opportunity',
    'photo',
    'job_file',
    'estimate',
    'invoice',
    'company_file',
    'payment',
    'expense',
    'task',
    'schedule_event',
    'message',
    'company_settings',
    'staff',
    'team',
    'session',
    'photo_report'
  ));

notify pgrst, 'reload schema';

-- ========== 20260905220000_estimate_files.sql ==========
-- Attachments on an estimate: specs, insurance docs, sketches, and other files for the proposal.

create table if not exists public.estimate_files (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  estimate_id uuid not null references public.estimates (id) on delete cascade,
  name text not null,
  mime_type text not null default '',
  size_bytes bigint not null default 0,
  storage_path text not null,
  url text not null,
  created_by text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists estimate_files_estimate_id_idx on public.estimate_files (estimate_id);
create index if not exists estimate_files_company_id_idx on public.estimate_files (company_id);

alter table public.estimate_files enable row level security;

drop policy if exists "company isolation" on public.estimate_files;
create policy "company isolation" on public.estimate_files
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

grant select, insert, update, delete on table public.estimate_files to authenticated;

do $$
begin
  execute 'alter publication supabase_realtime add table public.estimate_files';
exception
  when duplicate_object then null;
end $$;

-- Allow estimate_file rows in the company audit trail.
alter table public.company_audit_events
  drop constraint if exists company_audit_events_entity_type_check;

alter table public.company_audit_events
  add constraint company_audit_events_entity_type_check
  check (entity_type in (
    'job',
    'contact',
    'opportunity',
    'photo',
    'job_file',
    'estimate',
    'estimate_file',
    'invoice',
    'company_file',
    'payment',
    'expense',
    'task',
    'schedule_event',
    'message',
    'company_settings',
    'staff',
    'team',
    'session',
    'photo_report'
  ));

notify pgrst, 'reload schema';

-- ========== 20260906010000_estimate_lump_sum_pricing.sql ==========
-- Lump-sum customer subtotal + hide per-line prices on customer-facing proposals.
-- Internal line costs stay for bidding; override drives contract subtotal before discount/tax.

alter table public.estimates
  add column if not exists subtotal_override numeric(14, 2);

alter table public.estimates
  add column if not exists hide_line_prices boolean not null default false;

alter table public.estimates drop constraint if exists estimates_subtotal_override_check;
alter table public.estimates
  add constraint estimates_subtotal_override_check
  check (subtotal_override is null or subtotal_override >= 0);


create or replace function public.shared_estimate(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  est public.estimates%rowtype;
  company public.companies%rowtype;
  contact_name text;
  second_name text;
  customer_name text;
  work_market text;
  v_token text;
  v_role text;
  v_owner text;
begin
  if p_token is null or length(trim(p_token)) < 6 then
    return null;
  end if;
  v_token := trim(p_token);
  select * into est
  from public.estimates
  where share_token = v_token
     or (second_share_token <> '' and second_share_token = v_token)
  limit 1;
  if not found then
    return null;
  end if;

  if est.second_contact_id is not null
     and est.second_share_token <> ''
     and est.second_share_token = v_token
     and est.share_token is distinct from v_token then
    v_role := 'second';
  else
    v_role := 'primary';
  end if;

  if est.status = 'sent' then
    update public.estimates set status = 'viewed' where id = est.id;
    est.status := 'viewed';
  end if;

  if est.status in ('sent', 'viewed', 'accepted')
     and (est.owner_signed_at is null or coalesce(est.owner_signed_name, '') = '') then
    v_owner := coalesce(
      nullif(est.owner_signed_name, ''),
      (
        select tm.name
        from public.jobs j
        join public.team_members tm on tm.id = j.owner_staff_id
        where j.id = est.job_id
        limit 1
      ),
      (
        select tm.name
        from public.opportunities o
        join public.team_members tm on tm.id = o.owner_staff_id
        where o.id = est.opportunity_id
        limit 1
      ),
      (select c.name from public.companies c where c.id = est.company_id),
      'Contractor'
    );
    update public.estimates
    set
      owner_signed_at = coalesce(owner_signed_at, sent_at, now()),
      owner_signed_name = coalesce(nullif(owner_signed_name, ''), v_owner)
    where id = est.id
    returning * into est;
  end if;

  select * into company from public.companies where id = est.company_id;
  select name into contact_name from public.contacts where id = est.contact_id;
  select name into second_name from public.contacts where id = est.second_contact_id;
  customer_name := coalesce(contact_name, 'Homeowner');
  if second_name is not null and second_name <> '' and second_name is distinct from contact_name then
    customer_name := customer_name || ' and ' || second_name;
  end if;
  select coalesce(
    (select nullif(j.market, '') from public.jobs j where j.id = est.job_id),
    (select nullif(o.market, '') from public.opportunities o where o.id = est.opportunity_id),
    'residential'
  ) into work_market;
  return jsonb_build_object(
    'customer', customer_name,
    'primaryCustomer', coalesce(contact_name, 'Homeowner'),
    'secondCustomer', second_name,
    'viewerSigner', v_role,
    'market', work_market,
    'company', jsonb_build_object(
      'name', coalesce(company.name, ''),
      'phone', coalesce(company.phone, ''),
      'email', coalesce(company.email, ''),
      'website', coalesce(company.website, ''),
      'street', coalesce(company.street, ''),
      'city', coalesce(company.city, ''),
      'state', coalesce(company.state, ''),
      'postalCode', coalesce(company.postal_code, ''),
      'licenseNumber', coalesce(company.license_number, ''),
      'logoUrl', coalesce(company.logo_url, '')
    ),
    'projectManager', public.document_project_manager(est.company_id, est.job_id, est.opportunity_id),
    'estimate', jsonb_build_object(
      'id', est.id,
      'number', est.number,
      'name', est.name,
      'clientId', est.client_id,
      'opportunityId', est.opportunity_id,
      'jobId', est.job_id,
      'contactId', est.contact_id,
      'secondContactId', est.second_contact_id,
      'status', est.status,
      'notes', coalesce(est.notes, ''),
      'validUntil', est.valid_until,
      'sentAt', est.sent_at,
      'acceptedAt', est.accepted_at,
      'secondAcceptedAt', est.second_accepted_at,
      'ownerSignedAt', est.owner_signed_at,
      'ownerSignedName', est.owner_signed_name,
      'createdAt', est.created_at,
      'taxRate', case when work_market = 'commercial' then est.tax_rate else 0 end,
      'discountKind', est.discount_kind,
      'discountValue', est.discount_value,
      'depositKind', est.deposit_kind,
      'depositValue', est.deposit_value,
      'intro', est.intro,
      'terms', est.terms,
      'street', est.street,
      'city', est.city,
      'state', est.state,
      'postalCode', est.postal_code,
      'shareToken', est.share_token,
      'secondShareToken', est.second_share_token,
      'signatureName', coalesce(est.signature_name, ''),
      'signatureImage', coalesce(est.signature_image, ''),
      'secondSignatureName', coalesce(est.second_signature_name, ''),
      'secondSignatureImage', coalesce(est.second_signature_image, ''),
      'subtotalOverride', est.subtotal_override,
      'hideLinePrices', coalesce(est.hide_line_prices, false),
      'packageMode', coalesce(est.package_mode, ''),
      'selectedPackage', coalesce(est.selected_package, 'better')
    ),
    'lines', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', line.id,
        'estimateId', line.estimate_id,
        'catalogItemId', line.catalog_item_id,
        'title', line.title,
        'description', line.description,
        'quantity', line.quantity,
        'unit', line.unit,
        'unitCost', line.unit_cost,
        'sortOrder', line.sort_order,
        'groupName', line.group_name,
        'optional', line.optional,
        'selected', line.selected,
        'taxable', line.taxable,
        'package', coalesce(line.package, ''),
        'photoIds', coalesce(line.photo_ids, '{}'::uuid[]),
        'photos', (
          select coalesce(jsonb_agg(
            jsonb_build_object(
              'id', photo.id,
              'imageUrl', photo.image_url,
              'caption', coalesce(photo.caption, '')
            ) order by ord.ord
          ), '[]'::jsonb)
          from unnest(coalesce(line.photo_ids, '{}'::uuid[])) with ordinality as ord(id, ord)
          join public.job_photos photo on photo.id = ord.id
        )
      ) order by line.sort_order)
      from public.estimate_lines line
      where line.estimate_id = est.id
    ), '[]'::jsonb)
  );
end;
$$;

create or replace function public.sign_shared_estimate(
  p_token text,
  p_signer_name text,
  p_signature text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  est public.estimates%rowtype;
  opp public.opportunities%rowtype;
  v_job_id uuid;
  v_total numeric(14, 2);
  v_subtotal numeric(14, 2);
  v_line_subtotal numeric(14, 2);
  v_discount numeric(14, 2);
  v_taxable numeric(14, 2);
  v_code text;
  v_name text;
  v_token text;
  v_role text;
  v_needs_second boolean;
  v_fully boolean;
begin
  if p_token is null or length(trim(p_token)) < 6 then
    return null;
  end if;
  v_token := trim(p_token);

  v_name := trim(coalesce(p_signer_name, ''));
  if length(v_name) < 2 then
    raise exception 'Signer name is required';
  end if;
  if p_signature is null
     or p_signature not like 'data:image/png;base64,%'
     or length(p_signature) < 100
     or length(p_signature) > 200000 then
    raise exception 'A drawn signature is required';
  end if;

  select * into est
  from public.estimates
  where share_token = v_token
     or (second_share_token <> '' and second_share_token = v_token)
  limit 1;
  if not found then
    return null;
  end if;
  if est.status = 'declined' then
    return null;
  end if;

  if est.second_contact_id is not null
     and est.second_share_token <> ''
     and est.second_share_token = v_token
     and est.share_token is distinct from v_token then
    v_role := 'second';
  else
    v_role := 'primary';
  end if;

  v_needs_second := est.second_contact_id is not null;

  if v_role = 'second' and not v_needs_second then
    raise exception 'This proposal does not need a second signature';
  end if;

  if v_role = 'primary' and coalesce(est.signature_image, '') <> '' then
    return public.shared_estimate(v_token);
  end if;
  if v_role = 'second' and coalesce(est.second_signature_image, '') <> '' then
    return public.shared_estimate(v_token);
  end if;

  select coalesce(sum(line.quantity * line.unit_cost), 0) into v_line_subtotal
  from public.estimate_lines line
  where line.estimate_id = est.id
    and (coalesce(line.optional, false) = false or coalesce(line.selected, true) = true)
    and (
      coalesce(est.package_mode, '') <> 'gbb'
      or coalesce(line.package, '') = ''
      or line.package = coalesce(est.selected_package, 'better')
    );

  if est.subtotal_override is not null then
    v_subtotal := round(est.subtotal_override::numeric, 2);
  else
    v_subtotal := v_line_subtotal;
  end if;

  if coalesce(est.discount_kind, 'percent') = 'percent' then
    v_discount := round(v_subtotal * coalesce(est.discount_value, 0) / 100, 2);
  else
    v_discount := least(v_subtotal, coalesce(est.discount_value, 0));
  end if;
  v_discount := coalesce(v_discount, 0);

  select coalesce(sum(line.quantity * line.unit_cost), 0) into v_taxable
  from public.estimate_lines line
  where line.estimate_id = est.id
    and coalesce(line.taxable, true) = true
    and (coalesce(line.optional, false) = false or coalesce(line.selected, true) = true)
    and (
      coalesce(est.package_mode, '') <> 'gbb'
      or coalesce(line.package, '') = ''
      or line.package = coalesce(est.selected_package, 'better')
    );

  if v_line_subtotal > 0 and est.subtotal_override is not null then
    v_taxable := round(v_subtotal * (v_taxable / v_line_subtotal), 2);
  elsif est.subtotal_override is not null and v_line_subtotal = 0 then
    v_taxable := v_subtotal;
  end if;

  v_total := greatest(0, v_subtotal - v_discount);
  if v_subtotal > 0 then
    v_total := v_total + round(
      greatest(0, v_taxable - v_discount * (v_taxable / v_subtotal)) * coalesce(est.tax_rate, 0) / 100,
      2
    );
  end if;

  if v_role = 'second' then
    update public.estimates
    set
      second_accepted_at = coalesce(second_accepted_at, now()),
      second_signature_name = v_name,
      second_signature_image = p_signature
    where id = est.id
    returning * into est;
  else
    update public.estimates
    set
      accepted_at = coalesce(accepted_at, now()),
      signature_name = v_name,
      signature_image = p_signature
    where id = est.id
    returning * into est;
  end if;

  v_fully := (coalesce(est.signature_image, '') <> '' or est.accepted_at is not null)
    and (
      not v_needs_second
      or coalesce(est.second_signature_image, '') <> ''
      or est.second_accepted_at is not null
    );

  if not v_fully then
    return public.shared_estimate(v_token);
  end if;

  update public.estimates
  set status = 'accepted'
  where id = est.id
  returning * into est;

  if est.opportunity_id is null then
    insert into public.opportunities (
      company_id,
      name,
      client_id,
      primary_contact_id,
      stage,
      value,
      location,
      project_type,
      delivery_method,
      estimator,
      win_probability,
      next_step,
      code
    ) values (
      est.company_id,
      est.name,
      est.client_id,
      est.contact_id,
      'awarded',
      v_total,
      trim(both ', ' from concat_ws(', ', nullif(est.street, ''), nullif(est.city, ''))),
      'restoration',
      'fixed_price',
      '',
      100,
      'Job sold. Start precon.',
      est.number
    )
    returning * into opp;

    update public.estimates
    set opportunity_id = opp.id
    where id = est.id
    returning * into est;
  else
    update public.opportunities
    set
      stage = 'awarded',
      win_probability = 100,
      value = v_total,
      next_step = 'Job sold. Start precon.'
    where id = est.opportunity_id
    returning * into opp;
  end if;

  select j.id into v_job_id
  from public.jobs j
  where j.opportunity_id = opp.id
  limit 1;

  if v_job_id is null then
    v_code := coalesce(nullif(opp.code, ''), est.number);
    insert into public.jobs (
      company_id,
      opportunity_id,
      name,
      client_id,
      primary_contact_id,
      status,
      contract_value,
      start_date,
      location,
      project_manager,
      superintendent,
      owner_staff_id,
      code
    ) values (
      est.company_id,
      opp.id,
      opp.name,
      opp.client_id,
      opp.primary_contact_id,
      'precon',
      v_total,
      current_date,
      opp.location,
      coalesce(opp.estimator, ''),
      '',
      opp.owner_staff_id,
      v_code
    )
    returning id into v_job_id;
  else
    update public.jobs
    set contract_value = v_total
    where id = v_job_id;
  end if;

  if v_job_id is not null then
    update public.estimates set job_id = v_job_id where id = est.id;
  end if;

  return public.shared_estimate(v_token);
end;
$$;

revoke all on function public.shared_estimate(text) from public;
grant execute on function public.shared_estimate(text) to anon, authenticated;
revoke all on function public.sign_shared_estimate(text, text, text) from public;
grant execute on function public.sign_shared_estimate(text, text, text) to anon, authenticated;

-- ========== 20260906020000_client_portal.sql ==========
-- Client portal: invite homeowners to see schedule, trades, estimates, invoices,
-- and submit referrals for a future rewards program.

create table if not exists public.portal_invites (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  contact_id uuid not null references public.contacts (id) on delete cascade,
  job_id uuid references public.jobs (id) on delete set null,
  token text not null,
  expires_at timestamptz not null,
  created_by uuid,
  created_at timestamptz not null default now(),
  last_opened_at timestamptz,
  revoked_at timestamptz
);

create unique index if not exists portal_invites_token_key on public.portal_invites (token);
create index if not exists portal_invites_company_contact_idx
  on public.portal_invites (company_id, contact_id)
  where revoked_at is null;
create index if not exists portal_invites_job_idx on public.portal_invites (job_id);

alter table public.portal_invites enable row level security;

drop policy if exists "company isolation" on public.portal_invites;
create policy "company isolation" on public.portal_invites
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

-- Referral submissions. Points / rewards catalog comes later; we store the ask now.
create table if not exists public.portal_referrals (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  portal_invite_id uuid references public.portal_invites (id) on delete set null,
  contact_id uuid not null references public.contacts (id) on delete cascade,
  job_id uuid references public.jobs (id) on delete set null,
  referred_name text not null default '',
  referred_phone text not null default '',
  referred_email text not null default '',
  notes text not null default '',
  status text not null default 'submitted'
    check (status in ('submitted', 'reviewed', 'qualified', 'declined')),
  points_awarded integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists portal_referrals_company_idx on public.portal_referrals (company_id, created_at desc);
create index if not exists portal_referrals_contact_idx on public.portal_referrals (contact_id);

alter table public.portal_referrals enable row level security;

drop policy if exists "company isolation" on public.portal_referrals;
create policy "company isolation" on public.portal_referrals
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

create or replace function public.portal_invite_is_active(inv public.portal_invites)
returns boolean
language sql
stable
as $$
  select inv.revoked_at is null and inv.expires_at > now();
$$;

create or replace function public.portal_jobs_for_contact(p_company_id uuid, p_contact_id uuid)
returns uuid[]
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(array_agg(j.id order by j.start_date desc nulls last, j.created_at desc), '{}'::uuid[])
  from public.jobs j
  where j.company_id = p_company_id
    and j.deleted_at is null
    and (
      j.primary_contact_id = p_contact_id
      or p_contact_id = any (coalesce(j.related_contact_ids, '{}'::uuid[]))
      or exists (
        select 1 from public.contacts c
        where c.id = p_contact_id
          and c.client_id is not null
          and c.client_id = j.client_id
      )
    );
$$;

create or replace function public.shared_portal(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  inv public.portal_invites%rowtype;
  company public.companies%rowtype;
  contact public.contacts%rowtype;
  v_token text;
  v_job_ids uuid[];
begin
  if p_token is null or length(trim(p_token)) < 6 then
    return null;
  end if;
  v_token := trim(p_token);

  select * into inv
  from public.portal_invites
  where token = v_token
  limit 1;
  if not found then
    return null;
  end if;
  if not public.portal_invite_is_active(inv) then
    return null;
  end if;

  update public.portal_invites
  set last_opened_at = now()
  where id = inv.id;

  select * into company from public.companies where id = inv.company_id;
  select * into contact from public.contacts where id = inv.contact_id;
  if company.id is null or contact.id is null then
    return null;
  end if;

  v_job_ids := public.portal_jobs_for_contact(inv.company_id, inv.contact_id);
  if inv.job_id is not null and not (inv.job_id = any (v_job_ids)) then
    v_job_ids := array_prepend(inv.job_id, v_job_ids);
  end if;

  return jsonb_build_object(
    'token', inv.token,
    'expiresAt', inv.expires_at,
    'company', jsonb_build_object(
      'name', coalesce(company.name, ''),
      'phone', coalesce(company.phone, ''),
      'email', coalesce(company.email, ''),
      'website', coalesce(company.website, ''),
      'logoUrl', coalesce(company.logo_url, '')
    ),
    'contact', jsonb_build_object(
      'id', contact.id,
      'name', coalesce(contact.name, 'Homeowner'),
      'email', coalesce(contact.email, ''),
      'phone', coalesce(contact.phone, '')
    ),
    'jobs', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', j.id,
        'code', j.code,
        'name', j.name,
        'status', j.status,
        'location', coalesce(nullif(trim(both ', ' from concat_ws(', ',
          nullif(j.street, ''), nullif(j.city, ''), nullif(j.state, '')
        )), ''), j.location),
        'startDate', j.start_date,
        'projectManager', coalesce(j.project_manager, ''),
        'superintendent', coalesce(j.superintendent, ''),
        'salesRep', coalesce(j.sales_rep, ''),
        'assigned', to_jsonb(coalesce(j.assigned, '{}'::text[])),
        'trades', coalesce((
          select jsonb_agg(jsonb_build_object(
            'id', t.id,
            'name', t.name,
            'title', coalesce(t.title, ''),
            'phone', coalesce(t.phone, ''),
            'email', coalesce(t.email, '')
          ) order by t.name)
          from public.contacts t
          where t.id = any (coalesce(j.subcontractor_ids, '{}'::uuid[]))
        ), '[]'::jsonb),
        'schedule', coalesce((
          select jsonb_agg(jsonb_build_object(
            'id', e.id,
            'title', e.title,
            'kind', e.kind,
            'startsAt', e.starts_at,
            'endsAt', e.ends_at,
            'location', coalesce(e.location, ''),
            'assignee', coalesce(e.assignee, ''),
            'notes', coalesce(e.notes, '')
          ) order by e.starts_at)
          from public.schedule_events e
          where e.job_id = j.id
            and e.company_id = inv.company_id
            and e.starts_at >= (now() - interval '14 days')
        ), '[]'::jsonb)
      ) order by j.start_date desc nulls last, j.created_at desc)
      from public.jobs j
      where j.id = any (v_job_ids)
        and j.company_id = inv.company_id
        and j.deleted_at is null
    ), '[]'::jsonb),
    'estimates', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', est.id,
        'number', est.number,
        'name', est.name,
        'status', est.status,
        'jobId', est.job_id,
        'validUntil', est.valid_until,
        'shareToken', coalesce(est.share_token, ''),
        'sharePath', case
          when coalesce(est.share_token, '') <> '' then '/share/e/' || est.share_token
          else null
        end
      ) order by est.created_at desc)
      from public.estimates est
      where est.company_id = inv.company_id
        and est.status in ('sent', 'viewed', 'accepted')
        and (
          est.contact_id = inv.contact_id
          or est.second_contact_id = inv.contact_id
          or est.job_id = any (v_job_ids)
        )
    ), '[]'::jsonb),
    'invoices', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', invc.id,
        'number', invc.number,
        'name', invc.name,
        'status', invc.status,
        'jobId', invc.job_id,
        'issuedAt', invc.issued_at,
        'dueAt', invc.due_at,
        'shareToken', coalesce(invc.share_token, ''),
        'sharePath', case
          when coalesce(invc.share_token, '') <> '' then '/share/i/' || invc.share_token
          else null
        end
      ) order by invc.issued_at desc)
      from public.invoices invc
      where invc.company_id = inv.company_id
        and invc.status in ('sent', 'partial', 'paid', 'overdue')
        and invc.job_id = any (v_job_ids)
    ), '[]'::jsonb),
    'referrals', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', r.id,
        'referredName', r.referred_name,
        'status', r.status,
        'pointsAwarded', r.points_awarded,
        'createdAt', r.created_at
      ) order by r.created_at desc)
      from public.portal_referrals r
      where r.contact_id = inv.contact_id
        and r.company_id = inv.company_id
    ), '[]'::jsonb),
    'rewards', jsonb_build_object(
      'enabled', false,
      'pointsBalance', coalesce((
        select sum(r.points_awarded)::int
        from public.portal_referrals r
        where r.contact_id = inv.contact_id
          and r.company_id = inv.company_id
      ), 0),
      'comingSoon', jsonb_build_array(
        'Roof maintenance visit',
        'Complimentary home soft wash',
        'Gift card'
      )
    )
  );
end;
$$;

create or replace function public.submit_portal_referral(
  p_token text,
  p_referred_name text,
  p_referred_phone text default '',
  p_referred_email text default '',
  p_notes text default '',
  p_job_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  inv public.portal_invites%rowtype;
  v_token text;
  v_name text;
  v_job_id uuid;
  v_job_ids uuid[];
  v_contact_name text;
begin
  if p_token is null or length(trim(p_token)) < 6 then
    return null;
  end if;
  v_token := trim(p_token);
  v_name := trim(coalesce(p_referred_name, ''));
  if length(v_name) < 2 then
    raise exception 'Referral name is required';
  end if;

  select * into inv
  from public.portal_invites
  where token = v_token
  limit 1;
  if not found or not public.portal_invite_is_active(inv) then
    return null;
  end if;

  v_job_ids := public.portal_jobs_for_contact(inv.company_id, inv.contact_id);
  v_job_id := coalesce(p_job_id, inv.job_id);
  if v_job_id is not null
     and not (v_job_id = any (v_job_ids))
     and (inv.job_id is distinct from v_job_id) then
    v_job_id := inv.job_id;
  end if;

  insert into public.portal_referrals (
    company_id,
    portal_invite_id,
    contact_id,
    job_id,
    referred_name,
    referred_phone,
    referred_email,
    notes
  ) values (
    inv.company_id,
    inv.id,
    inv.contact_id,
    v_job_id,
    v_name,
    trim(coalesce(p_referred_phone, '')),
    trim(coalesce(p_referred_email, '')),
    trim(coalesce(p_notes, ''))
  );

  select coalesce(name, 'Homeowner') into v_contact_name
  from public.contacts
  where id = inv.contact_id;

  if v_job_id is not null then
    insert into public.activities (
      company_id,
      entity_type,
      entity_id,
      type,
      body,
      author
    ) values (
      inv.company_id,
      'job',
      v_job_id,
      'note',
      format(
        'Client portal referral from %s: %s%s%s',
        v_contact_name,
        v_name,
        case when trim(coalesce(p_referred_phone, '')) <> '' then ' · ' || trim(p_referred_phone) else '' end,
        case when trim(coalesce(p_notes, '')) <> '' then ' — ' || trim(p_notes) else '' end
      ),
      'Client portal'
    );
  end if;

  return public.shared_portal(v_token);
end;
$$;

revoke all on function public.portal_invite_is_active(public.portal_invites) from public;
revoke all on function public.portal_jobs_for_contact(uuid, uuid) from public;
revoke all on function public.shared_portal(text) from public;
grant execute on function public.shared_portal(text) to anon, authenticated;
revoke all on function public.submit_portal_referral(text, text, text, text, text, uuid) from public;
grant execute on function public.submit_portal_referral(text, text, text, text, text, uuid) to anon, authenticated;

-- ========== 20260906030000_realtor_portal.sql ==========
-- Realtor portal: invite referral partners to see jobs they sent, schedules,
-- and listings we track for their pipeline. Daily browse finds new listings
-- and notifies the staff owner (project manager) who owns that realtor.

alter table public.contacts
  add column if not exists listing_watch_url text not null default '',
  add column if not exists listing_watch_enabled boolean not null default false;

create table if not exists public.realtor_portal_invites (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  contact_id uuid not null references public.contacts (id) on delete cascade,
  token text not null,
  expires_at timestamptz not null,
  created_by uuid,
  created_at timestamptz not null default now(),
  last_opened_at timestamptz,
  revoked_at timestamptz
);

create unique index if not exists realtor_portal_invites_token_key
  on public.realtor_portal_invites (token);
create index if not exists realtor_portal_invites_company_contact_idx
  on public.realtor_portal_invites (company_id, contact_id)
  where revoked_at is null;

alter table public.realtor_portal_invites enable row level security;

drop policy if exists "company isolation" on public.realtor_portal_invites;
create policy "company isolation" on public.realtor_portal_invites
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

create table if not exists public.realtor_listings (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  contact_id uuid not null references public.contacts (id) on delete cascade,
  external_key text not null default '',
  title text not null default '',
  address text not null default '',
  city text not null default '',
  state text not null default '',
  postal_code text not null default '',
  price numeric,
  status text not null default 'active'
    check (status in ('active', 'pending', 'sold', 'off_market', 'unknown')),
  beds numeric,
  baths numeric,
  sqft integer,
  listed_at date,
  source text not null default 'browse',
  source_url text not null default '',
  summary text not null default '',
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  notified_at timestamptz,
  created_at timestamptz not null default now()
);

create unique index if not exists realtor_listings_company_contact_key
  on public.realtor_listings (company_id, contact_id, external_key);
create index if not exists realtor_listings_contact_idx
  on public.realtor_listings (contact_id, last_seen_at desc);
create index if not exists realtor_listings_notify_idx
  on public.realtor_listings (company_id, notified_at)
  where notified_at is null;

alter table public.realtor_listings enable row level security;

drop policy if exists "company isolation" on public.realtor_listings;
create policy "company isolation" on public.realtor_listings
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

create table if not exists public.realtor_listing_browse_runs (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  contact_id uuid not null references public.contacts (id) on delete cascade,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  status text not null default 'running'
    check (status in ('running', 'ok', 'error', 'skipped')),
  listings_found integer not null default 0,
  new_listings integer not null default 0,
  error text not null default '',
  source_url text not null default ''
);

create index if not exists realtor_listing_browse_runs_contact_idx
  on public.realtor_listing_browse_runs (contact_id, started_at desc);

alter table public.realtor_listing_browse_runs enable row level security;

drop policy if exists "company isolation" on public.realtor_listing_browse_runs;
create policy "company isolation" on public.realtor_listing_browse_runs
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

create or replace function public.realtor_portal_invite_is_active(inv public.realtor_portal_invites)
returns boolean
language sql
stable
as $$
  select inv.revoked_at is null and inv.expires_at > now();
$$;

create or replace function public.realtor_jobs_for_contact(p_company_id uuid, p_contact_id uuid)
returns uuid[]
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (
      select array_agg(x.id order by x.start_date desc nulls last, x.created_at desc)
      from (
        select distinct j.id, j.start_date, j.created_at
        from public.jobs j
        where j.company_id = p_company_id
          and j.deleted_at is null
          and (
            p_contact_id = any (coalesce(j.related_contact_ids, '{}'::uuid[]))
            or exists (
              select 1
              from public.opportunities o
              where o.company_id = p_company_id
                and o.referral_contact_id = p_contact_id
                and (
                  o.id = j.opportunity_id
                  or (j.opportunity_id is null and o.primary_contact_id = j.primary_contact_id)
                )
            )
          )
      ) x
    ),
    '{}'::uuid[]
  );
$$;

create or replace function public.shared_realtor_portal(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  inv public.realtor_portal_invites%rowtype;
  company public.companies%rowtype;
  contact public.contacts%rowtype;
  v_token text;
  v_job_ids uuid[];
  v_owner_name text := '';
begin
  if p_token is null or length(trim(p_token)) < 6 then
    return null;
  end if;
  v_token := trim(p_token);

  select * into inv
  from public.realtor_portal_invites
  where token = v_token
  limit 1;
  if not found then
    return null;
  end if;
  if not public.realtor_portal_invite_is_active(inv) then
    return null;
  end if;

  update public.realtor_portal_invites
  set last_opened_at = now()
  where id = inv.id;

  select * into company from public.companies where id = inv.company_id;
  select * into contact from public.contacts where id = inv.contact_id;
  if company.id is null or contact.id is null then
    return null;
  end if;
  if not coalesce(contact.is_referral_partner, false) then
    return null;
  end if;

  select coalesce(s.name, '') into v_owner_name
  from public.team_members s
  where s.id = contact.owner_staff_id
  limit 1;

  v_job_ids := public.realtor_jobs_for_contact(inv.company_id, inv.contact_id);

  return jsonb_build_object(
    'token', inv.token,
    'expiresAt', inv.expires_at,
    'company', jsonb_build_object(
      'name', coalesce(company.name, ''),
      'phone', coalesce(company.phone, ''),
      'email', coalesce(company.email, ''),
      'website', coalesce(company.website, ''),
      'logoUrl', coalesce(company.logo_url, '')
    ),
    'contact', jsonb_build_object(
      'id', contact.id,
      'name', coalesce(contact.name, 'Partner'),
      'email', coalesce(contact.email, ''),
      'phone', coalesce(contact.phone, ''),
      'title', coalesce(contact.title, ''),
      'ownerName', v_owner_name,
      'listingWatchUrl', coalesce(contact.listing_watch_url, ''),
      'listingWatchEnabled', coalesce(contact.listing_watch_enabled, false)
    ),
    'referrals', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', o.id,
        'code', coalesce(o.code, ''),
        'name', coalesce(o.name, 'Referral'),
        'stage', coalesce(o.stage::text, ''),
        'value', coalesce(o.value, 0),
        'leadSource', coalesce(o.lead_source, ''),
        'createdAt', o.created_at,
        'location', coalesce(nullif(trim(both ', ' from concat_ws(', ',
          nullif(o.street, ''), nullif(o.city, ''), nullif(o.state, '')
        )), ''), coalesce(o.location, '')),
        'jobId', (
          select j.id
          from public.jobs j
          where j.company_id = inv.company_id
            and j.deleted_at is null
            and j.opportunity_id = o.id
          order by j.created_at desc
          limit 1
        )
      ) order by o.created_at desc)
      from public.opportunities o
      where o.company_id = inv.company_id
        and o.referral_contact_id = inv.contact_id
    ), '[]'::jsonb),
    'jobs', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', j.id,
        'code', j.code,
        'name', j.name,
        'status', j.status,
        'location', coalesce(nullif(trim(both ', ' from concat_ws(', ',
          nullif(j.street, ''), nullif(j.city, ''), nullif(j.state, '')
        )), ''), j.location),
        'startDate', j.start_date,
        'projectManager', coalesce(j.project_manager, ''),
        'superintendent', coalesce(j.superintendent, ''),
        'salesRep', coalesce(j.sales_rep, ''),
        'assigned', to_jsonb(coalesce(j.assigned, '{}'::text[])),
        'schedule', coalesce((
          select jsonb_agg(jsonb_build_object(
            'id', e.id,
            'title', e.title,
            'kind', e.kind,
            'startsAt', e.starts_at,
            'endsAt', e.ends_at,
            'location', coalesce(e.location, ''),
            'assignee', coalesce(e.assignee, ''),
            'notes', coalesce(e.notes, '')
          ) order by e.starts_at)
          from public.schedule_events e
          where e.job_id = j.id
            and e.company_id = inv.company_id
            and e.starts_at >= (now() - interval '14 days')
        ), '[]'::jsonb)
      ) order by j.start_date desc nulls last, j.created_at desc)
      from public.jobs j
      where j.id = any (v_job_ids)
        and j.company_id = inv.company_id
        and j.deleted_at is null
    ), '[]'::jsonb),
    'listings', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', l.id,
        'title', l.title,
        'address', l.address,
        'city', l.city,
        'state', l.state,
        'postalCode', l.postal_code,
        'price', l.price,
        'status', l.status,
        'beds', l.beds,
        'baths', l.baths,
        'sqft', l.sqft,
        'listedAt', l.listed_at,
        'source', l.source,
        'sourceUrl', l.source_url,
        'summary', l.summary,
        'firstSeenAt', l.first_seen_at,
        'lastSeenAt', l.last_seen_at
      ) order by l.last_seen_at desc)
      from public.realtor_listings l
      where l.company_id = inv.company_id
        and l.contact_id = inv.contact_id
    ), '[]'::jsonb),
    'pipeline', jsonb_build_object(
      'watchEnabled', coalesce(contact.listing_watch_enabled, false),
      'watchUrl', coalesce(contact.listing_watch_url, ''),
      'activeListings', coalesce((
        select count(*)::int
        from public.realtor_listings l
        where l.contact_id = inv.contact_id
          and l.company_id = inv.company_id
          and l.status in ('active', 'pending', 'unknown')
      ), 0),
      'openReferrals', coalesce((
        select count(*)::int
        from public.opportunities o
        where o.referral_contact_id = inv.contact_id
          and o.company_id = inv.company_id
          and o.stage::text not in ('lost', 'unqualified', 'awarded')
      ), 0)
    )
  );
end;
$$;

revoke all on function public.realtor_portal_invite_is_active(public.realtor_portal_invites) from public;
revoke all on function public.realtor_jobs_for_contact(uuid, uuid) from public;
revoke all on function public.shared_realtor_portal(text) from public;
grant execute on function public.shared_realtor_portal(text) to anon, authenticated;

-- Daily listing browse helpers (security definer; cron route authorizes with CRON_SECRET).

create or replace function public.realtor_listing_watches()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((
    select jsonb_agg(jsonb_build_object(
      'companyId', c.company_id,
      'contactId', c.id,
      'contactName', coalesce(c.name, 'Partner'),
      'watchUrl', coalesce(c.listing_watch_url, ''),
      'ownerStaffId', c.owner_staff_id,
      'ownerName', coalesce(s.name, ''),
      'ownerPhone', coalesce(s.phone, '')
    ) order by c.name)
    from public.contacts c
    left join public.team_members s on s.id = c.owner_staff_id
    where coalesce(c.is_referral_partner, false)
      and coalesce(c.listing_watch_enabled, false)
      and length(trim(coalesce(c.listing_watch_url, ''))) > 8
  ), '[]'::jsonb);
$$;

-- ingest_realtor_listing_browse is managed in the database; keep grant surface here.
revoke all on function public.realtor_listing_watches() from public;
grant execute on function public.realtor_listing_watches() to anon, authenticated;


-- ===== marketing suite =====
-- Marketing Suite: templates stay in app code; materials/campaigns/assets/events persist per company.
-- Material ids are text to match client-generated ids (mat_…).

create table if not exists public.marketing_materials (
  id text primary key,
  company_id uuid not null references public.companies (id) on delete cascade,
  template_id text not null,
  kind text not null,
  name text not null default '',
  status text not null default 'ready',
  headline text not null default '',
  subhead text not null default '',
  body text not null default '',
  cta text not null default '',
  badge text not null default '',
  accent text not null default '#b45309',
  job_id text,
  contact_id text,
  partner_contact_id text,
  photo_urls jsonb not null default '[]'::jsonb,
  share_token text not null,
  created_by_staff_id text,
  created_by_name text not null default '',
  vanity_slug text not null default '',
  views integer not null default 0,
  downloads integer not null default 0,
  shares integer not null default 0,
  ctas integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists marketing_materials_share_token_key
  on public.marketing_materials (share_token);
create unique index if not exists marketing_materials_company_slug_key
  on public.marketing_materials (company_id, vanity_slug)
  where vanity_slug <> '';
create index if not exists marketing_materials_company_idx
  on public.marketing_materials (company_id, created_at desc);

alter table public.marketing_materials enable row level security;

drop policy if exists "company isolation" on public.marketing_materials;
create policy "company isolation" on public.marketing_materials
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

create table if not exists public.marketing_events (
  id uuid primary key default gen_random_uuid(),
  company_id uuid references public.companies (id) on delete cascade,
  material_id text not null references public.marketing_materials (id) on delete cascade,
  kind text not null,
  created_at timestamptz not null default now()
);

create index if not exists marketing_events_material_idx
  on public.marketing_events (material_id, created_at desc);

alter table public.marketing_events enable row level security;

drop policy if exists "company isolation" on public.marketing_events;
create policy "company isolation" on public.marketing_events
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

create table if not exists public.marketing_campaigns (
  id text primary key,
  company_id uuid not null references public.companies (id) on delete cascade,
  name text not null,
  kind text not null default 'custom',
  summary text not null default '',
  neighborhood text not null default '',
  radius_miles numeric not null default 1,
  storm_name text not null default '',
  status text not null default 'draft',
  material_ids jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists marketing_campaigns_company_idx
  on public.marketing_campaigns (company_id, created_at desc);

alter table public.marketing_campaigns enable row level security;

drop policy if exists "company isolation" on public.marketing_campaigns;
create policy "company isolation" on public.marketing_campaigns
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

create table if not exists public.marketing_assets (
  id text primary key,
  company_id uuid not null references public.companies (id) on delete cascade,
  name text not null,
  source text not null,
  url text not null,
  notes text not null default '',
  job_id text,
  company_file_id text,
  approved boolean not null default true,
  created_at timestamptz not null default now()
);

create index if not exists marketing_assets_company_idx
  on public.marketing_assets (company_id, created_at desc);

alter table public.marketing_assets enable row level security;

drop policy if exists "company isolation" on public.marketing_assets;
create policy "company isolation" on public.marketing_assets
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

-- Public read of a shared material by token (no auth).
create or replace function public.shared_marketing_material(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  row public.marketing_materials%rowtype;
  company_name text;
begin
  select * into row
  from public.marketing_materials
  where share_token = p_token
  limit 1;
  if not found then
    return null;
  end if;
  select name into company_name from public.companies where id = row.company_id;
  return jsonb_build_object(
    'id', row.id,
    'name', row.name,
    'kind', row.kind,
    'headline', row.headline,
    'subhead', row.subhead,
    'body', row.body,
    'cta', row.cta,
    'badge', row.badge,
    'accent', row.accent,
    'photoUrls', coalesce(row.photo_urls, '[]'::jsonb),
    'companyName', coalesce(company_name, ''),
    'shareToken', row.share_token
  );
end;
$$;

revoke all on function public.shared_marketing_material(text) from public;
grant execute on function public.shared_marketing_material(text) to anon, authenticated;

create or replace function public.record_marketing_event(p_token text, p_kind text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  mat public.marketing_materials%rowtype;
begin
  if p_kind not in ('view', 'download', 'share', 'cta') then
    return;
  end if;
  select * into mat from public.marketing_materials where share_token = p_token limit 1;
  if not found then
    return;
  end if;
  insert into public.marketing_events (company_id, material_id, kind)
  values (mat.company_id, mat.id, p_kind);
  if p_kind = 'view' then
    update public.marketing_materials set views = views + 1, status = case when status = 'ready' then 'shared' else status end where id = mat.id;
  elsif p_kind = 'download' then
    update public.marketing_materials set downloads = downloads + 1 where id = mat.id;
  elsif p_kind = 'share' then
    update public.marketing_materials set shares = shares + 1, status = 'shared' where id = mat.id;
  else
    update public.marketing_materials set ctas = ctas + 1 where id = mat.id;
  end if;
end;
$$;

revoke all on function public.record_marketing_event(text, text) from public;
grant execute on function public.record_marketing_event(text, text) to anon, authenticated;

-- ========== 20260906180000_estimate_margin_percent.sql ==========
-- Whole-estimate margin markup on the included line sum before discount/tax.

alter table public.estimates
  add column if not exists margin_percent numeric(8, 3) not null default 0;

alter table public.estimates drop constraint if exists estimates_margin_percent_check;
alter table public.estimates
  add constraint estimates_margin_percent_check
  check (margin_percent >= 0);

create or replace function public.shared_estimate(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  est public.estimates%rowtype;
  company public.companies%rowtype;
  contact_name text;
  second_name text;
  customer_name text;
  work_market text;
  v_token text;
  v_role text;
  v_owner text;
begin
  if p_token is null or length(trim(p_token)) < 6 then
    return null;
  end if;
  v_token := trim(p_token);
  select * into est
  from public.estimates
  where share_token = v_token
     or (second_share_token <> '' and second_share_token = v_token)
  limit 1;
  if not found then
    return null;
  end if;

  if est.second_contact_id is not null
     and est.second_share_token <> ''
     and est.second_share_token = v_token
     and est.share_token is distinct from v_token then
    v_role := 'second';
  else
    v_role := 'primary';
  end if;

  if est.status = 'sent' then
    update public.estimates set status = 'viewed' where id = est.id;
    est.status := 'viewed';
  end if;

  if est.status in ('sent', 'viewed', 'accepted')
     and (est.owner_signed_at is null or coalesce(est.owner_signed_name, '') = '') then
    v_owner := coalesce(
      nullif(est.owner_signed_name, ''),
      (
        select tm.name
        from public.jobs j
        join public.team_members tm on tm.id = j.owner_staff_id
        where j.id = est.job_id
        limit 1
      ),
      (
        select tm.name
        from public.opportunities o
        join public.team_members tm on tm.id = o.owner_staff_id
        where o.id = est.opportunity_id
        limit 1
      ),
      (select c.name from public.companies c where c.id = est.company_id),
      'Contractor'
    );
    update public.estimates
    set
      owner_signed_at = coalesce(owner_signed_at, sent_at, now()),
      owner_signed_name = coalesce(nullif(owner_signed_name, ''), v_owner)
    where id = est.id
    returning * into est;
  end if;

  select * into company from public.companies where id = est.company_id;
  select name into contact_name from public.contacts where id = est.contact_id;
  select name into second_name from public.contacts where id = est.second_contact_id;
  customer_name := coalesce(contact_name, 'Homeowner');
  if second_name is not null and second_name <> '' and second_name is distinct from contact_name then
    customer_name := customer_name || ' and ' || second_name;
  end if;
  select coalesce(
    (select nullif(j.market, '') from public.jobs j where j.id = est.job_id),
    (select nullif(o.market, '') from public.opportunities o where o.id = est.opportunity_id),
    'residential'
  ) into work_market;
  return jsonb_build_object(
    'customer', customer_name,
    'primaryCustomer', coalesce(contact_name, 'Homeowner'),
    'secondCustomer', second_name,
    'viewerSigner', v_role,
    'market', work_market,
    'company', jsonb_build_object(
      'name', coalesce(company.name, ''),
      'phone', coalesce(company.phone, ''),
      'email', coalesce(company.email, ''),
      'website', coalesce(company.website, ''),
      'street', coalesce(company.street, ''),
      'city', coalesce(company.city, ''),
      'state', coalesce(company.state, ''),
      'postalCode', coalesce(company.postal_code, ''),
      'licenseNumber', coalesce(company.license_number, ''),
      'logoUrl', coalesce(company.logo_url, '')
    ),
    'projectManager', public.document_project_manager(est.company_id, est.job_id, est.opportunity_id),
    'estimate', jsonb_build_object(
      'id', est.id,
      'number', est.number,
      'name', est.name,
      'clientId', est.client_id,
      'opportunityId', est.opportunity_id,
      'jobId', est.job_id,
      'contactId', est.contact_id,
      'secondContactId', est.second_contact_id,
      'status', est.status,
      'notes', coalesce(est.notes, ''),
      'validUntil', est.valid_until,
      'sentAt', est.sent_at,
      'acceptedAt', est.accepted_at,
      'secondAcceptedAt', est.second_accepted_at,
      'ownerSignedAt', est.owner_signed_at,
      'ownerSignedName', est.owner_signed_name,
      'createdAt', est.created_at,
      'taxRate', case when work_market = 'commercial' then est.tax_rate else 0 end,
      'discountKind', est.discount_kind,
      'discountValue', est.discount_value,
      'depositKind', est.deposit_kind,
      'depositValue', est.deposit_value,
      'marginPercent', coalesce(est.margin_percent, 0),
      'intro', est.intro,
      'terms', est.terms,
      'street', est.street,
      'city', est.city,
      'state', est.state,
      'postalCode', est.postal_code,
      'shareToken', est.share_token,
      'secondShareToken', est.second_share_token,
      'signatureName', coalesce(est.signature_name, ''),
      'signatureImage', coalesce(est.signature_image, ''),
      'secondSignatureName', coalesce(est.second_signature_name, ''),
      'secondSignatureImage', coalesce(est.second_signature_image, ''),
      'subtotalOverride', est.subtotal_override,
      'hideLinePrices', coalesce(est.hide_line_prices, false),
      'packageMode', coalesce(est.package_mode, ''),
      'selectedPackage', coalesce(est.selected_package, 'better')
    ),
    'lines', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', line.id,
        'estimateId', line.estimate_id,
        'catalogItemId', line.catalog_item_id,
        'title', line.title,
        'description', line.description,
        'quantity', line.quantity,
        'unit', line.unit,
        'unitCost', line.unit_cost,
        'sortOrder', line.sort_order,
        'groupName', line.group_name,
        'optional', line.optional,
        'selected', line.selected,
        'taxable', line.taxable,
        'package', coalesce(line.package, ''),
        'photoIds', coalesce(line.photo_ids, '{}'::uuid[]),
        'photos', (
          select coalesce(jsonb_agg(
            jsonb_build_object(
              'id', photo.id,
              'imageUrl', photo.image_url,
              'caption', coalesce(photo.caption, '')
            ) order by ord.ord
          ), '[]'::jsonb)
          from unnest(coalesce(line.photo_ids, '{}'::uuid[])) with ordinality as ord(id, ord)
          join public.job_photos photo on photo.id = ord.id
        )
      ) order by line.sort_order)
      from public.estimate_lines line
      where line.estimate_id = est.id
    ), '[]'::jsonb)
  );
end;
$$;

create or replace function public.sign_shared_estimate(
  p_token text,
  p_signer_name text,
  p_signature text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  est public.estimates%rowtype;
  opp public.opportunities%rowtype;
  v_job_id uuid;
  v_total numeric(14, 2);
  v_subtotal numeric(14, 2);
  v_line_subtotal numeric(14, 2);
  v_discount numeric(14, 2);
  v_taxable numeric(14, 2);
  v_code text;
  v_name text;
  v_token text;
  v_role text;
  v_needs_second boolean;
  v_fully boolean;
begin
  if p_token is null or length(trim(p_token)) < 6 then
    return null;
  end if;
  v_token := trim(p_token);

  v_name := trim(coalesce(p_signer_name, ''));
  if length(v_name) < 2 then
    raise exception 'Signer name is required';
  end if;
  if p_signature is null
     or p_signature not like 'data:image/png;base64,%'
     or length(p_signature) < 100
     or length(p_signature) > 200000 then
    raise exception 'A drawn signature is required';
  end if;

  select * into est
  from public.estimates
  where share_token = v_token
     or (second_share_token <> '' and second_share_token = v_token)
  limit 1;
  if not found then
    return null;
  end if;
  if est.status = 'declined' then
    return null;
  end if;

  if est.second_contact_id is not null
     and est.second_share_token <> ''
     and est.second_share_token = v_token
     and est.share_token is distinct from v_token then
    v_role := 'second';
  else
    v_role := 'primary';
  end if;

  v_needs_second := est.second_contact_id is not null;

  if v_role = 'second' and not v_needs_second then
    raise exception 'This proposal does not need a second signature';
  end if;

  if v_role = 'primary' and coalesce(est.signature_image, '') <> '' then
    return public.shared_estimate(v_token);
  end if;
  if v_role = 'second' and coalesce(est.second_signature_image, '') <> '' then
    return public.shared_estimate(v_token);
  end if;

  select coalesce(sum(line.quantity * line.unit_cost), 0) into v_line_subtotal
  from public.estimate_lines line
  where line.estimate_id = est.id
    and (coalesce(line.optional, false) = false or coalesce(line.selected, true) = true)
    and (
      coalesce(est.package_mode, '') <> 'gbb'
      or coalesce(line.package, '') = ''
      or line.package = coalesce(est.selected_package, 'better')
    );

  if est.subtotal_override is not null then
    v_subtotal := round(est.subtotal_override::numeric, 2);
  else
    v_subtotal := round(v_line_subtotal * (1 + greatest(coalesce(est.margin_percent, 0), 0) / 100.0), 2);
  end if;

  if coalesce(est.discount_kind, 'percent') = 'percent' then
    v_discount := round(v_subtotal * coalesce(est.discount_value, 0) / 100, 2);
  else
    v_discount := least(v_subtotal, coalesce(est.discount_value, 0));
  end if;
  v_discount := coalesce(v_discount, 0);

  select coalesce(sum(line.quantity * line.unit_cost), 0) into v_taxable
  from public.estimate_lines line
  where line.estimate_id = est.id
    and coalesce(line.taxable, true) = true
    and (coalesce(line.optional, false) = false or coalesce(line.selected, true) = true)
    and (
      coalesce(est.package_mode, '') <> 'gbb'
      or coalesce(line.package, '') = ''
      or line.package = coalesce(est.selected_package, 'better')
    );

  if v_line_subtotal > 0 and (est.subtotal_override is not null or coalesce(est.margin_percent, 0) > 0) then
    v_taxable := round(v_subtotal * (v_taxable / v_line_subtotal), 2);
  elsif (est.subtotal_override is not null or coalesce(est.margin_percent, 0) > 0) and v_line_subtotal = 0 then
    v_taxable := v_subtotal;
  end if;

  v_total := greatest(0, v_subtotal - v_discount);
  if v_subtotal > 0 then
    v_total := v_total + round(
      greatest(0, v_taxable - v_discount * (v_taxable / v_subtotal)) * coalesce(est.tax_rate, 0) / 100,
      2
    );
  end if;

  if v_role = 'second' then
    update public.estimates
    set
      second_accepted_at = coalesce(second_accepted_at, now()),
      second_signature_name = v_name,
      second_signature_image = p_signature
    where id = est.id
    returning * into est;
  else
    update public.estimates
    set
      accepted_at = coalesce(accepted_at, now()),
      signature_name = v_name,
      signature_image = p_signature
    where id = est.id
    returning * into est;
  end if;

  v_fully := (coalesce(est.signature_image, '') <> '' or est.accepted_at is not null)
    and (
      not v_needs_second
      or coalesce(est.second_signature_image, '') <> ''
      or est.second_accepted_at is not null
    );

  if not v_fully then
    return public.shared_estimate(v_token);
  end if;

  update public.estimates
  set status = 'accepted'
  where id = est.id
  returning * into est;

  if est.opportunity_id is null then
    insert into public.opportunities (
      company_id,
      name,
      client_id,
      primary_contact_id,
      stage,
      value,
      location,
      project_type,
      delivery_method,
      estimator,
      win_probability,
      next_step,
      code
    ) values (
      est.company_id,
      est.name,
      est.client_id,
      est.contact_id,
      'awarded',
      v_total,
      trim(both ', ' from concat_ws(', ', nullif(est.street, ''), nullif(est.city, ''))),
      'restoration',
      'fixed_price',
      '',
      100,
      'Job sold. Start precon.',
      est.number
    )
    returning * into opp;

    update public.estimates
    set opportunity_id = opp.id
    where id = est.id
    returning * into est;
  else
    update public.opportunities
    set
      stage = 'awarded',
      win_probability = 100,
      value = v_total,
      next_step = 'Job sold. Start precon.'
    where id = est.opportunity_id
    returning * into opp;
  end if;

  select j.id into v_job_id
  from public.jobs j
  where j.opportunity_id = opp.id
  limit 1;

  if v_job_id is null then
    v_code := coalesce(nullif(opp.code, ''), est.number);
    insert into public.jobs (
      company_id,
      opportunity_id,
      name,
      client_id,
      primary_contact_id,
      status,
      contract_value,
      start_date,
      location,
      project_manager,
      superintendent,
      owner_staff_id,
      code
    ) values (
      est.company_id,
      opp.id,
      opp.name,
      opp.client_id,
      opp.primary_contact_id,
      'precon',
      v_total,
      current_date,
      opp.location,
      coalesce(opp.estimator, ''),
      '',
      opp.owner_staff_id,
      v_code
    )
    returning id into v_job_id;
  else
    update public.jobs
    set contract_value = v_total
    where id = v_job_id;
  end if;

  if v_job_id is not null then
    update public.estimates set job_id = v_job_id where id = est.id;
  end if;

  return public.shared_estimate(v_token);
end;
$$;

revoke all on function public.shared_estimate(text) from public;
grant execute on function public.shared_estimate(text) to anon, authenticated;
revoke all on function public.sign_shared_estimate(text, text, text) from public;
grant execute on function public.sign_shared_estimate(text, text, text) to anon, authenticated;


-- Email campaigns (20260914180000_email_campaigns.sql)
-- Email campaigns: lists from the book, Resend sends, and an unsubscribe list.
-- Separate from marketing_campaigns (print/neighborhood stubs).

create table if not exists public.email_campaigns (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  name text not null default '',
  audience_kind text not null,
  audience_city text not null default '',
  audience_zip text not null default '',
  include_punch boolean not null default false,
  subject text not null,
  body_text text not null,
  status text not null default 'draft',
  created_by_staff_id text,
  created_by_name text not null default '',
  sent_count integer not null default 0,
  failed_count integer not null default 0,
  skipped_count integer not null default 0,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);

create index if not exists email_campaigns_company_idx
  on public.email_campaigns (company_id, created_at desc);

alter table public.email_campaigns enable row level security;

drop policy if exists "company isolation" on public.email_campaigns;
create policy "company isolation" on public.email_campaigns
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

create table if not exists public.email_campaign_sends (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  campaign_id uuid not null references public.email_campaigns (id) on delete cascade,
  contact_id text,
  job_id text,
  email text not null,
  recipient_name text not null default '',
  subject text not null default '',
  status text not null,
  error text not null default '',
  resend_id text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists email_campaign_sends_campaign_idx
  on public.email_campaign_sends (campaign_id, created_at desc);
create index if not exists email_campaign_sends_company_idx
  on public.email_campaign_sends (company_id, created_at desc);

alter table public.email_campaign_sends enable row level security;

drop policy if exists "company isolation" on public.email_campaign_sends;
create policy "company isolation" on public.email_campaign_sends
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

create table if not exists public.email_unsubscribes (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  email text not null,
  token text not null unique,
  unsubscribed_at timestamptz,
  created_at timestamptz not null default now(),
  unique (company_id, email)
);

create index if not exists email_unsubscribes_token_idx
  on public.email_unsubscribes (token);
create index if not exists email_unsubscribes_company_email_idx
  on public.email_unsubscribes (company_id, email);

alter table public.email_unsubscribes enable row level security;

drop policy if exists "company isolation" on public.email_unsubscribes;
create policy "company isolation" on public.email_unsubscribes
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

create or replace function public.email_unsubscribe_info(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  row public.email_unsubscribes%rowtype;
  company_name text;
begin
  if p_token is null or length(trim(p_token)) < 8 then
    return null;
  end if;
  select * into row
  from public.email_unsubscribes
  where token = trim(p_token)
  limit 1;
  if not found then
    return null;
  end if;
  select name into company_name from public.companies where id = row.company_id;
  return jsonb_build_object(
    'email', row.email,
    'companyName', coalesce(company_name, ''),
    'unsubscribed', row.unsubscribed_at is not null
  );
end;
$$;

create or replace function public.unsubscribe_email_campaign(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  row public.email_unsubscribes%rowtype;
  company_name text;
begin
  if p_token is null or length(trim(p_token)) < 8 then
    return null;
  end if;
  update public.email_unsubscribes
  set unsubscribed_at = coalesce(unsubscribed_at, now())
  where token = trim(p_token)
  returning * into row;
  if not found then
    return null;
  end if;
  select name into company_name from public.companies where id = row.company_id;
  return jsonb_build_object(
    'ok', true,
    'email', row.email,
    'companyName', coalesce(company_name, ''),
    'unsubscribed', true
  );
end;
$$;

revoke all on function public.email_unsubscribe_info(text) from public;
grant execute on function public.email_unsubscribe_info(text) to anon, authenticated;
revoke all on function public.unsubscribe_email_campaign(text) from public;
grant execute on function public.unsubscribe_email_campaign(text) to anon, authenticated;

-- ========== 20260915160000_estimate_options.sql ==========
-- Named estimate options (not only Good / Better / Best).

alter table public.estimates drop constraint if exists estimates_selected_package_check;
alter table public.estimate_lines drop constraint if exists estimate_lines_package_check;

-- ========== 20260921120000_estimate_template_packages.sql ==========
-- Good / Better / Best packages on company estimate templates.

alter table public.estimate_templates
  add column if not exists package_mode text not null default '';

alter table public.estimate_templates
  add column if not exists selected_package text not null default 'better';

alter table public.estimate_template_lines
  add column if not exists package text not null default '';

alter table public.estimate_templates drop constraint if exists estimate_templates_package_mode_check;
alter table public.estimate_templates
  add constraint estimate_templates_package_mode_check
  check (package_mode in ('', 'gbb'));

-- ========== 20260922190000_voice_agents.sql ==========
-- Per-PM ElevenLabs voice agents. Missed-call intake writes leads, call
-- activity, and staff tasks. Tool calls authenticate with webhook_token.

create table if not exists public.voice_agents (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  staff_id uuid not null references public.team_members (id) on delete cascade,
  elevenlabs_agent_id text not null default '',
  inbound_number text not null default '',
  webhook_token text not null,
  enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists voice_agents_staff_key
  on public.voice_agents (staff_id);
create unique index if not exists voice_agents_token_key
  on public.voice_agents (webhook_token);
create unique index if not exists voice_agents_elevenlabs_key
  on public.voice_agents (company_id, elevenlabs_agent_id)
  where elevenlabs_agent_id <> '';
create index if not exists voice_agents_company_idx
  on public.voice_agents (company_id);

alter table public.voice_agents enable row level security;

drop policy if exists "company isolation" on public.voice_agents;
create policy "company isolation" on public.voice_agents
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

create or replace function public.voice_phone_key(value text)
returns text
language sql
immutable
as $$
  select right(regexp_replace(coalesce(value, ''), '\D', '', 'g'), 10);
$$;

create or replace function public.voice_next_job_code(p_company uuid, p_owner_name text)
returns text
language plpgsql
as $$
declare
  initials text;
  stamp text;
  prefix text;
  suffix text;
  n integer := 0;
  candidate text;
begin
  initials := upper(regexp_replace(coalesce(nullif(trim(p_owner_name), ''), 'XX'), '[^A-Za-z ]', '', 'g'));
  initials := left(regexp_replace(initials, '\s+', ' ', 'g'), 1)
    || coalesce(nullif(left(split_part(regexp_replace(initials, '\s+', ' ', 'g'), ' ', 2), 1), ''), 'X');
  stamp := to_char(timezone('America/Chicago', now()), 'MMDDYY');
  prefix := initials || stamp || '-';
  loop
    suffix := chr(65 + n);
    candidate := prefix || suffix;
    exit when not exists (
      select 1 from public.jobs where company_id = p_company and code = candidate
    ) and not exists (
      select 1 from public.opportunities where company_id = p_company and code = candidate
    );
    n := n + 1;
    if n > 25 then
      candidate := prefix || n::text;
      exit;
    end if;
  end loop;
  return candidate;
end;
$$;

create or replace function public.voice_agent_intake(
  p_token text,
  p_phone text,
  p_first_name text default '',
  p_last_name text default '',
  p_email text default '',
  p_street text default '',
  p_city text default '',
  p_state text default 'TX',
  p_postal_code text default '',
  p_notes text default '',
  p_transcript text default '',
  p_duration_seconds integer default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  agent public.voice_agents%rowtype;
  called public.team_members%rowtype;
  owner_row public.team_members%rowtype;
  phone_key text;
  contact_row public.contacts%rowtype;
  job_row public.jobs%rowtype;
  opp_row public.opportunities%rowtype;
  past_job public.jobs%rowtype;
  past_owner public.team_members%rowtype;
  action text;
  match_kind text;
  owner_id uuid;
  originator_id uuid;
  full_name text;
  site text;
  lead_name text;
  job_code text;
  activity_body text;
  notify_sms text;
  author_name text;
  duration_note text := '';
  notes_note text := '';
  transcript_note text := '';
begin
  if coalesce(nullif(trim(p_token), ''), '') = '' then
    return jsonb_build_object('ok', false, 'error', 'Missing agent token.');
  end if;

  select * into agent
  from public.voice_agents
  where webhook_token = trim(p_token)
  limit 1;
  if not found or not agent.enabled then
    return jsonb_build_object('ok', false, 'error', 'Unknown or disabled voice agent.');
  end if;

  select * into called
  from public.team_members
  where id = agent.staff_id
  limit 1;
  if not found or called.locked then
    return jsonb_build_object('ok', false, 'error', 'That project manager seat is locked.');
  end if;

  phone_key := public.voice_phone_key(p_phone);
  if length(phone_key) < 7 then
    return jsonb_build_object('ok', false, 'error', 'Need a phone number to match or open a lead.');
  end if;

  select c.* into contact_row
  from public.contacts c
  where c.company_id = agent.company_id
    and length(public.voice_phone_key(c.phone)) >= 7
    and (
      public.voice_phone_key(c.phone) = phone_key
      or (
        length(phone_key) >= 10
        and public.voice_phone_key(c.phone) = phone_key
      )
    )
  order by case when public.voice_phone_key(c.phone) = phone_key then 0 else 1 end
  limit 1;

  if contact_row.id is not null then
    select j.* into job_row
    from public.jobs j
    left join public.opportunities o on o.id = j.opportunity_id
    where j.company_id = agent.company_id
      and j.deleted_at is null
      and j.status <> 'complete'
      and (
        j.primary_contact_id = contact_row.id
        or contact_row.id = any (coalesce(j.related_contact_ids, '{}'))
        or o.primary_contact_id = contact_row.id
      )
    order by j.created_at desc
    limit 1;

    if job_row.id is null then
      select o.* into opp_row
      from public.opportunities o
      where o.company_id = agent.company_id
        and o.stage not in ('lost', 'unqualified')
        and o.primary_contact_id = contact_row.id
      order by o.created_at desc
      limit 1;
    end if;
  end if;

  originator_id := called.id;

  if job_row.id is not null then
    action := 'attach';
    match_kind := 'open_job';
    owner_id := coalesce(job_row.owner_staff_id, called.id);
    opp_row := null;
    select * into opp_row from public.opportunities where id = job_row.opportunity_id;
  elsif opp_row.id is not null then
    action := 'attach';
    match_kind := 'open_job';
    owner_id := coalesce(opp_row.owner_staff_id, called.id);
  else
    action := 'create';
    match_kind := 'unknown';
    owner_id := called.id;
    if contact_row.id is not null then
      select j.* into past_job
      from public.jobs j
      left join public.opportunities o on o.id = j.opportunity_id
      where j.company_id = agent.company_id
        and (
          j.primary_contact_id = contact_row.id
          or contact_row.id = any (coalesce(j.related_contact_ids, '{}'))
          or o.primary_contact_id = contact_row.id
        )
      order by coalesce(j.substantial_completion, j.start_date, j.created_at::text) desc
      limit 1;
      if past_job.owner_staff_id is not null then
        select * into past_owner
        from public.team_members
        where id = past_job.owner_staff_id
        limit 1;
      elsif contact_row.owner_staff_id is not null then
        select * into past_owner
        from public.team_members
        where id = contact_row.owner_staff_id
        limit 1;
      end if;
      if past_owner.id is not null and not past_owner.locked then
        owner_id := past_owner.id;
        match_kind := 'past_client';
      end if;
    end if;
  end if;

  select * into owner_row from public.team_members where id = owner_id;
  if owner_row.id is null then
    owner_row := called;
    owner_id := called.id;
  end if;

  full_name := trim(both ' ' from coalesce(nullif(trim(p_first_name), ''), '') || ' ' || coalesce(nullif(trim(p_last_name), ''), ''));
  if full_name = '' then
    full_name := coalesce(nullif(trim(contact_row.name), ''), 'Homeowner');
  end if;
  site := trim(both ' ' from concat_ws(', ',
    nullif(trim(p_street), ''),
    nullif(trim(concat_ws(' ', nullif(trim(p_city), ''), nullif(trim(coalesce(p_state, 'TX')), ''))), ''),
    nullif(trim(p_postal_code), '')
  ));
  lead_name := case
    when site <> '' then coalesce(nullif(trim(p_last_name), ''), full_name) || ' — ' || site
    else full_name
  end;

  if action = 'create' then
    if contact_row.id is null then
      insert into public.contacts (
        company_id, client_id, name, title, email, phone, owner_staff_id, is_referral_partner
      ) values (
        agent.company_id, null, full_name, 'Homeowner', coalesce(p_email, ''), coalesce(p_phone, ''),
        owner_id, false
      )
      returning * into contact_row;
    else
      update public.contacts
      set
        phone = case when coalesce(nullif(trim(p_phone), ''), '') <> '' then p_phone else phone end,
        email = case when coalesce(nullif(trim(p_email), ''), '') <> '' then p_email else email end,
        owner_staff_id = owner_id
      where id = contact_row.id
      returning * into contact_row;
    end if;

    job_code := public.voice_next_job_code(agent.company_id, owner_row.name);

    insert into public.opportunities (
      company_id, name, client_id, primary_contact_id, stage, value, location,
      project_type, market, delivery_method, estimator, owner_staff_id, originator_staff_id,
      win_probability, next_step, code, lead_source, street, city, state, postal_code, notes
    ) values (
      agent.company_id,
      lead_name,
      null,
      contact_row.id,
      'pursuing',
      0,
      coalesce(nullif(site, ''), 'Address TBD'),
      'roofing',
      'residential',
      'fixed_price',
      owner_row.name,
      owner_id,
      originator_id,
      20,
      'Call back within 5 minutes.',
      job_code,
      'phone',
      coalesce(p_street, ''),
      coalesce(p_city, ''),
      coalesce(nullif(trim(p_state), ''), 'TX'),
      coalesce(p_postal_code, ''),
      coalesce(p_notes, '')
    )
    returning * into opp_row;

    insert into public.jobs (
      company_id, opportunity_id, name, primary_contact_id, status, contract_value,
      start_date, project_manager, location, owner_staff_id, code, description,
      street, city, state, postal_code, project_type, market, lead_source
    ) values (
      agent.company_id,
      opp_row.id,
      lead_name,
      contact_row.id,
      'precon',
      0,
      current_date,
      owner_row.name,
      coalesce(nullif(site, ''), 'Address TBD'),
      owner_id,
      job_code,
      coalesce(p_notes, ''),
      coalesce(p_street, ''),
      coalesce(p_city, ''),
      coalesce(nullif(trim(p_state), ''), 'TX'),
      coalesce(p_postal_code, ''),
      'roofing',
      'residential',
      'phone'
    )
    returning * into job_row;
  else
    job_code := coalesce(job_row.code, opp_row.code, '');
    if contact_row.id is not null and coalesce(nullif(trim(p_phone), ''), '') <> '' then
      update public.contacts
      set phone = case when coalesce(nullif(trim(phone), ''), '') = '' then p_phone else phone end
      where id = contact_row.id;
    end if;
  end if;

  author_name := 'Voice · ' || called.name;
  if p_duration_seconds is not null and p_duration_seconds > 0 then
    duration_note := ' Duration ' || p_duration_seconds::text || 's.';
  end if;
  if coalesce(nullif(trim(p_notes), ''), '') <> '' then
    notes_note := ' ' || trim(p_notes);
  end if;
  if coalesce(nullif(trim(p_transcript), ''), '') <> '' then
    transcript_note := ' Transcript: ' || trim(p_transcript);
  end if;

  if action = 'attach' then
    activity_body := 'Missed call on ' || called.name || '''s line. Logged on this job; '
      || owner_row.name || ' was notified. No new card.'
      || duration_note || notes_note || transcript_note;
    notify_sms := coalesce(nullif(full_name, ''), 'A homeowner')
      || ' called ' || called.name || '''s line about '
      || coalesce(nullif(job_code, ''), 'your job')
      || '.' || notes_note || ' Logged on the job — no new card.';
  else
    activity_body := 'Missed call on ' || called.name || '''s line. Opened this lead for '
      || owner_row.name || '.'
      || duration_note || notes_note || transcript_note;
    if match_kind = 'past_client' then
      notify_sms := coalesce(nullif(full_name, ''), 'A homeowner')
        || ' called ' || called.name || '''s line. New lead '
        || job_code || ' is on your book.' || notes_note;
    else
      notify_sms := coalesce(nullif(full_name, ''), 'A homeowner')
        || ' called your line. New lead ' || job_code || ' is on your book.' || notes_note;
    end if;
  end if;

  if job_row.id is not null then
    insert into public.activities (company_id, entity_type, entity_id, type, body, author)
    values (agent.company_id, 'job', job_row.id, 'call', activity_body, author_name);
  elsif opp_row.id is not null then
    insert into public.activities (company_id, entity_type, entity_id, type, body, author)
    values (agent.company_id, 'opportunity', opp_row.id, 'call', activity_body, author_name);
  end if;

  insert into public.tasks (company_id, title, due_at, related_type, related_id, assignee, notes)
  values (
    agent.company_id,
    case
      when action = 'attach' then 'Missed call on ' || coalesce(nullif(job_code, ''), 'your job')
      else 'Call ' || full_name || ' back'
    end,
    current_date,
    case when job_row.id is not null then 'job' else 'opportunity' end,
    coalesce(job_row.id, opp_row.id),
    owner_row.name,
    notify_sms
  );

  return jsonb_build_object(
    'ok', true,
    'action', action,
    'matchKind', match_kind,
    'jobId', job_row.id,
    'opportunityId', opp_row.id,
    'contactId', contact_row.id,
    'jobCode', job_code,
    'ownerStaffId', owner_id,
    'ownerName', owner_row.name,
    'originatorStaffId', originator_id,
    'originatorName', called.name,
    'notifyStaffId', owner_id,
    'notifyName', owner_row.name,
    'notifyPhone', owner_row.phone,
    'notifySms', notify_sms,
    'author', author_name,
    'said', case
      when action = 'attach' then
        'I logged this on ' || owner_row.name || '''s job ' || coalesce(job_code, '') || '. They will follow up.'
      else
        'I opened a lead for ' || owner_row.name || ' — ' || coalesce(job_code, '') || '. They will call you back.'
    end
  );
end;
$$;

create or replace function public.voice_agent_lookup(p_token text, p_phone text, p_email text default '')
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  agent public.voice_agents%rowtype;
  called public.team_members%rowtype;
  contact_row public.contacts%rowtype;
  job_row public.jobs%rowtype;
  owner_row public.team_members%rowtype;
  phone_key text;
begin
  select * into agent from public.voice_agents where webhook_token = trim(p_token) and enabled limit 1;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'Unknown or disabled voice agent.');
  end if;
  select * into called from public.team_members where id = agent.staff_id;
  phone_key := public.voice_phone_key(p_phone);
  if length(phone_key) < 7 and coalesce(nullif(trim(p_email), ''), '') = '' then
    return jsonb_build_object('ok', true, 'found', false, 'kind', 'unknown', 'said', 'I do not have that number on file yet.');
  end if;

  select c.* into contact_row
  from public.contacts c
  where c.company_id = agent.company_id
    and (
      (length(phone_key) >= 7 and public.voice_phone_key(c.phone) = phone_key)
      or (coalesce(nullif(lower(trim(p_email)), ''), '') <> '' and lower(trim(c.email)) = lower(trim(p_email)))
    )
  limit 1;

  if contact_row.id is null then
    return jsonb_build_object(
      'ok', true,
      'found', false,
      'kind', 'unknown',
      'calledStaffName', called.name,
      'said', 'I do not have that number on file yet. I can open a new lead.'
    );
  end if;

  select j.* into job_row
  from public.jobs j
  left join public.opportunities o on o.id = j.opportunity_id
  where j.company_id = agent.company_id
    and j.deleted_at is null
    and (
      j.primary_contact_id = contact_row.id
      or contact_row.id = any (coalesce(j.related_contact_ids, '{}'))
      or o.primary_contact_id = contact_row.id
    )
  order by case when j.status <> 'complete' then 0 else 1 end, j.created_at desc
  limit 1;

  if job_row.owner_staff_id is not null then
    select * into owner_row from public.team_members where id = job_row.owner_staff_id;
  end if;

  return jsonb_build_object(
    'ok', true,
    'found', true,
    'kind', case when job_row.id is not null and job_row.status <> 'complete' then 'open_job' else 'past_client' end,
    'contactId', contact_row.id,
    'contactName', contact_row.name,
    'jobId', job_row.id,
    'jobCode', job_row.code,
    'opportunityId', job_row.opportunity_id,
    'ownerName', coalesce(owner_row.name, called.name),
    'calledStaffName', called.name,
    'said', case
      when job_row.id is not null and job_row.status <> 'complete' then
        'I see an open job ' || coalesce(job_row.code, '') || ' with ' || coalesce(owner_row.name, called.name) || '.'
      else
        'I see ' || contact_row.name || ' on file with ' || coalesce(owner_row.name, called.name) || '.'
    end
  );
end;
$$;

create or replace function public.voice_agent_book(
  p_token text,
  p_title text,
  p_starts_at timestamptz,
  p_ends_at timestamptz default null,
  p_job_id uuid default null,
  p_opportunity_id uuid default null,
  p_kind text default 'site_walk',
  p_notes text default '',
  p_location text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  agent public.voice_agents%rowtype;
  called public.team_members%rowtype;
  job_row public.jobs%rowtype;
  event_id uuid;
  ends timestamptz;
  kind_value text;
  activity_body text;
begin
  select * into agent from public.voice_agents where webhook_token = trim(p_token) and enabled limit 1;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'Unknown or disabled voice agent.');
  end if;
  select * into called from public.team_members where id = agent.staff_id;
  if called.locked then
    return jsonb_build_object('ok', false, 'error', 'That project manager seat is locked.');
  end if;
  if coalesce(nullif(trim(p_title), ''), '') = '' or p_starts_at is null then
    return jsonb_build_object('ok', false, 'error', 'Title and start time are required.');
  end if;
  ends := coalesce(p_ends_at, p_starts_at + interval '1 hour');
  kind_value := case
    when p_kind in ('site_walk', 'pre_bid', 'inspection', 'production', 'meeting', 'punch') then p_kind
    else 'site_walk'
  end;
  if p_job_id is not null then
    select * into job_row from public.jobs where id = p_job_id and company_id = agent.company_id;
  end if;

  insert into public.schedule_events (
    company_id, title, kind, starts_at, ends_at, location, assignee,
    opportunity_id, job_id, client_id, notes
  ) values (
    agent.company_id,
    trim(p_title),
    kind_value::public.event_kind,
    p_starts_at,
    ends,
    coalesce(nullif(trim(p_location), ''), coalesce(job_row.location, '')),
    called.name,
    coalesce(p_opportunity_id, job_row.opportunity_id),
    coalesce(p_job_id, job_row.id),
    job_row.client_id,
    coalesce(p_notes, '')
  )
  returning id into event_id;

  activity_body := 'Booked ' || trim(p_title) || ' for ' || called.name || ' at ' || p_starts_at::text || '.';
  if job_row.id is not null then
    insert into public.activities (company_id, entity_type, entity_id, type, body, author)
    values (agent.company_id, 'job', job_row.id, 'meeting', activity_body, 'Voice · ' || called.name);
  elsif p_opportunity_id is not null then
    insert into public.activities (company_id, entity_type, entity_id, type, body, author)
    values (agent.company_id, 'opportunity', p_opportunity_id, 'meeting', activity_body, 'Voice · ' || called.name);
  end if;

  return jsonb_build_object(
    'ok', true,
    'eventId', event_id,
    'title', trim(p_title),
    'startsAt', p_starts_at,
    'endsAt', ends,
    'assignee', called.name,
    'jobId', coalesce(p_job_id, job_row.id),
    'said', 'Booked ' || trim(p_title) || ' with ' || called.name || '.'
  );
end;
$$;

create or replace function public.voice_agent_log(
  p_token text,
  p_body text,
  p_job_id uuid default null,
  p_opportunity_id uuid default null,
  p_type text default 'call'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  agent public.voice_agents%rowtype;
  called public.team_members%rowtype;
  type_value text;
  entity_type text;
  entity_id uuid;
begin
  select * into agent from public.voice_agents where webhook_token = trim(p_token) and enabled limit 1;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'Unknown or disabled voice agent.');
  end if;
  select * into called from public.team_members where id = agent.staff_id;
  if coalesce(nullif(trim(p_body), ''), '') = '' then
    return jsonb_build_object('ok', false, 'error', 'Nothing to log.');
  end if;
  type_value := case when p_type in ('note', 'call', 'email', 'meeting', 'site_walk', 'text') then p_type else 'call' end;
  if p_job_id is not null then
    entity_type := 'job';
    entity_id := p_job_id;
  elsif p_opportunity_id is not null then
    entity_type := 'opportunity';
    entity_id := p_opportunity_id;
  else
    return jsonb_build_object('ok', false, 'error', 'Need a job or opportunity to log on.');
  end if;

  insert into public.activities (company_id, entity_type, entity_id, type, body, author)
  values (
    agent.company_id,
    entity_type::public.entity_kind,
    entity_id,
    type_value::public.activity_type,
    trim(p_body),
    'Voice · ' || called.name
  );

  return jsonb_build_object('ok', true, 'entityType', entity_type, 'entityId', entity_id);
end;
$$;

revoke all on function public.voice_phone_key(text) from public;
revoke all on function public.voice_next_job_code(uuid, text) from public;
revoke all on function public.voice_agent_intake(text, text, text, text, text, text, text, text, text, text, text, integer) from public;
revoke all on function public.voice_agent_lookup(text, text, text) from public;
revoke all on function public.voice_agent_book(text, text, timestamptz, timestamptz, uuid, uuid, text, text, text) from public;
revoke all on function public.voice_agent_log(text, text, uuid, uuid, text) from public;

grant execute on function public.voice_agent_intake(text, text, text, text, text, text, text, text, text, text, text, integer) to anon, authenticated;
grant execute on function public.voice_agent_lookup(text, text, text) to anon, authenticated;
grant execute on function public.voice_agent_book(text, text, timestamptz, timestamptz, uuid, uuid, text, text, text) to anon, authenticated;
grant execute on function public.voice_agent_log(text, text, uuid, uuid, text) to anon, authenticated;

-- Storm / field map: geocoded job sites plus live phone locations from
-- signed-in mobile seats (the same pings storm mode already collects).

alter table public.jobs
  add column if not exists lat double precision,
  add column if not exists lng double precision,
  add column if not exists geocoded_at timestamptz,
  add column if not exists geocode_query text not null default '';

create index if not exists jobs_company_coords_idx
  on public.jobs (company_id)
  where lat is not null and lng is not null and deleted_at is null;

comment on column public.jobs.lat is
  'Geocoded job-site latitude. Null until the address has been looked up.';
comment on column public.jobs.lng is
  'Geocoded job-site longitude. Null until the address has been looked up.';
comment on column public.jobs.geocode_query is
  'Address string that produced lat/lng. When the site changes, this no longer matches and the desk remaps.';

create table if not exists public.staff_device_locations (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  staff_id uuid not null references public.team_members (id) on delete cascade,
  lat double precision not null,
  lng double precision not null,
  accuracy double precision,
  heading double precision,
  updated_at timestamptz not null default now()
);

create unique index if not exists staff_device_locations_staff_key
  on public.staff_device_locations (company_id, staff_id);
create index if not exists staff_device_locations_company_fresh_idx
  on public.staff_device_locations (company_id, updated_at desc);

alter table public.staff_device_locations enable row level security;

drop policy if exists "company isolation" on public.staff_device_locations;
create policy "company isolation" on public.staff_device_locations
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

grant select, insert, update, delete on public.staff_device_locations to authenticated;

comment on table public.staff_device_locations is
  'Latest GPS ping per seat from the mobile app (storm mode) or the desk map.';

alter table public.companies
  add column if not exists subscription_active boolean not null default true;
alter table public.companies
  alter column subscription_active set default false;

create or replace function public.keep_company_subscription()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'UPDATE' and current_user in ('authenticated', 'anon') then
    new.subscription_active := old.subscription_active;
  end if;
  return new;
end;
$$;

drop trigger if exists keep_company_subscription on public.companies;
create trigger keep_company_subscription
  before update on public.companies
  for each row execute function public.keep_company_subscription();

create or replace function public.company_subscription_active()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (
      select c.subscription_active
      from public.profiles p
      join public.companies c on c.id = p.company_id
      where p.id = auth.uid()
      limit 1
    ),
    false
  );
$$;

revoke all on function public.company_subscription_active() from public;
grant execute on function public.company_subscription_active() to authenticated;

comment on column public.companies.subscription_active is
  'Host-managed. False until the company has an active TheRoofingCRM subscription.';

create or replace function public.voice_lead_assign_context(
  p_token text,
  p_opportunity_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  agent public.voice_agents%rowtype;
  opp public.opportunities%rowtype;
  contact_row public.contacts%rowtype;
  company_row public.companies%rowtype;
  owner_row public.team_members%rowtype;
  site text;
begin
  if coalesce(nullif(trim(p_token), ''), '') = '' or p_opportunity_id is null then
    return jsonb_build_object('ok', false, 'error', 'Missing lead.');
  end if;

  select * into agent
  from public.voice_agents
  where webhook_token = trim(p_token)
  limit 1;
  if not found or not agent.enabled then
    return jsonb_build_object('ok', false, 'error', 'Unknown or disabled voice agent.');
  end if;

  select * into opp
  from public.opportunities
  where id = p_opportunity_id
    and company_id = agent.company_id
  limit 1;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'That lead is gone.');
  end if;

  select * into company_row from public.companies where id = agent.company_id;
  if opp.owner_staff_id is not null then
    select * into owner_row from public.team_members where id = opp.owner_staff_id;
  end if;
  if opp.primary_contact_id is not null then
    select * into contact_row from public.contacts where id = opp.primary_contact_id;
  end if;

  site := trim(both ' ' from concat_ws(', ',
    nullif(trim(coalesce(opp.street, '')), ''),
    nullif(trim(concat_ws(' ', nullif(trim(coalesce(opp.city, '')), ''), nullif(trim(coalesce(opp.state, '')), ''))), ''),
    nullif(trim(coalesce(opp.postal_code, '')), '')
  ));

  return jsonb_build_object(
    'ok', true,
    'companyName', coalesce(company_row.name, ''),
    'companyEmail', coalesce(company_row.email, ''),
    'companyId', agent.company_id,
    'ownerStaffId', owner_row.id,
    'assignedToName', coalesce(nullif(trim(owner_row.name), ''), opp.estimator, ''),
    'homeownerName', coalesce(contact_row.name, ''),
    'homeownerPhone', coalesce(contact_row.phone, ''),
    'homeownerEmail', coalesce(contact_row.email, ''),
    'propertyAddress', coalesce(nullif(site, ''), nullif(trim(opp.location), ''), 'Address TBD'),
    'notes', coalesce(opp.notes, ''),
    'staff', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', tm.id,
        'name', tm.name,
        'email', tm.email,
        'teamId', tm.team_id,
        'role', tm.role,
        'locked', tm.locked
      ))
      from public.team_members tm
      where tm.company_id = agent.company_id
    ), '[]'::jsonb),
    'teams', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', t.id,
        'leadStaffId', coalesce(t.lead_staff_id::text, '')
      ))
      from public.teams t
      where t.company_id = agent.company_id
    ), '[]'::jsonb)
  );
end;
$$;

revoke all on function public.voice_lead_assign_context(text, uuid) from public;
grant execute on function public.voice_lead_assign_context(text, uuid) to anon, authenticated;

create table if not exists public.vendor_profiles (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  name text not null,
  name_key text not null,
  notes text not null default '',
  updated_by text not null default '',
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create unique index if not exists vendor_profiles_company_name_key_idx
  on public.vendor_profiles (company_id, name_key);

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'vendor_profiles_company_name_key'
  ) then
    alter table public.vendor_profiles
      add constraint vendor_profiles_company_name_key unique using index vendor_profiles_company_name_key_idx;
  end if;
end $$;
create index if not exists vendor_profiles_company_id_idx
  on public.vendor_profiles (company_id);

create table if not exists public.vendor_feedback (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  profile_id uuid not null references public.vendor_profiles (id) on delete cascade,
  body text not null,
  created_by text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists vendor_feedback_profile_id_idx
  on public.vendor_feedback (profile_id, created_at desc);
create index if not exists vendor_feedback_company_id_idx
  on public.vendor_feedback (company_id);

create table if not exists public.vendor_prices (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  profile_id uuid not null references public.vendor_profiles (id) on delete cascade,
  name text not null,
  unit text not null default 'EA',
  unit_cost numeric(14, 2) not null default 0,
  notes text not null default '',
  sort_order integer not null default 0
);

create index if not exists vendor_prices_profile_id_idx
  on public.vendor_prices (profile_id, sort_order);
create index if not exists vendor_prices_company_id_idx
  on public.vendor_prices (company_id);

alter table public.vendor_profiles enable row level security;
alter table public.vendor_feedback enable row level security;
alter table public.vendor_prices enable row level security;

drop policy if exists "company isolation" on public.vendor_profiles;
create policy "company isolation" on public.vendor_profiles
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

drop policy if exists "company isolation" on public.vendor_feedback;
create policy "company isolation" on public.vendor_feedback
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

drop policy if exists "company isolation" on public.vendor_prices;
create policy "company isolation" on public.vendor_prices
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

grant select, insert, update, delete on table public.vendor_profiles to authenticated;
grant select, insert, update, delete on table public.vendor_feedback to authenticated;
grant select, insert, update, delete on table public.vendor_prices to authenticated;

alter table public.staff_device_locations replica identity full;
do $$
begin
  execute 'alter publication supabase_realtime add table public.staff_device_locations';
exception
  when duplicate_object then null;
  when undefined_object then null;
end $$;

-- ========== 20260923150000_pipeline_supplementing.sql ==========
-- Add Supplementing as a pipeline stage between Follow-up and Job Sold.
alter type public.pipeline_stage add value if not exists 'supplementing';

-- ========== 20260923200000_invoice_files.sql ==========
-- Attachments on an invoice: specs, insurance docs, and files copied from the company directory.

create table if not exists public.invoice_files (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  invoice_id uuid not null references public.invoices (id) on delete cascade,
  name text not null,
  mime_type text not null default '',
  size_bytes bigint not null default 0,
  storage_path text not null,
  url text not null,
  created_by text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists invoice_files_invoice_id_idx on public.invoice_files (invoice_id);
create index if not exists invoice_files_company_id_idx on public.invoice_files (company_id);

alter table public.invoice_files enable row level security;

drop policy if exists "company isolation" on public.invoice_files;
create policy "company isolation" on public.invoice_files
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

grant select, insert, update, delete on table public.invoice_files to authenticated;

do $$
begin
  execute 'alter publication supabase_realtime add table public.invoice_files';
exception
  when duplicate_object then null;
end $$;

alter table public.company_audit_events
  drop constraint if exists company_audit_events_entity_type_check;

alter table public.company_audit_events
  add constraint company_audit_events_entity_type_check
  check (entity_type in (
    'job',
    'contact',
    'opportunity',
    'photo',
    'job_file',
    'estimate',
    'estimate_file',
    'invoice',
    'invoice_file',
    'company_file',
    'payment',
    'expense',
    'task',
    'schedule_event',
    'message',
    'company_settings',
    'staff',
    'team',
    'session',
    'photo_report'
  ));

-- ========== 20260928120000_combine_estimating_supplementing.sql ==========
-- Estimating and Supplementing are one pipeline column, named Supplementing.
-- The enum value stays so existing rows can be rewritten in place.

update public.opportunities
set stage = 'supplementing'
where stage = 'estimating';

-- ========== 20260928130000_companycam.sql ==========
-- CompanyCam at the company level: each office stores its own access token,
-- links a job to one CompanyCam project, and copies photo URLs onto the job.
-- Safe to re-run.

create table if not exists public.companycam_connections (
  company_id uuid primary key references public.companies (id) on delete cascade,
  access_token text not null default '',
  token_hint text not null default '',
  companycam_company_id text not null default '',
  companycam_company_name text not null default '',
  webhook_id text not null default '',
  webhook_token text not null default '',
  linked boolean not null default false,
  linked_at timestamptz,
  linked_by text not null default '',
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

alter table public.companycam_connections add column if not exists access_token text;
alter table public.companycam_connections add column if not exists token_hint text;
alter table public.companycam_connections add column if not exists companycam_company_id text;
alter table public.companycam_connections add column if not exists companycam_company_name text;
alter table public.companycam_connections add column if not exists webhook_id text;
alter table public.companycam_connections add column if not exists webhook_token text;
alter table public.companycam_connections add column if not exists linked boolean;
alter table public.companycam_connections add column if not exists linked_at timestamptz;
alter table public.companycam_connections add column if not exists linked_by text;
alter table public.companycam_connections add column if not exists updated_at timestamptz;
alter table public.companycam_connections add column if not exists created_at timestamptz;

update public.companycam_connections set access_token = coalesce(access_token, '') where access_token is null;
update public.companycam_connections set token_hint = coalesce(token_hint, '') where token_hint is null;
update public.companycam_connections set companycam_company_id = coalesce(companycam_company_id, '') where companycam_company_id is null;
update public.companycam_connections set companycam_company_name = coalesce(companycam_company_name, '') where companycam_company_name is null;
update public.companycam_connections set webhook_id = coalesce(webhook_id, '') where webhook_id is null;
update public.companycam_connections set webhook_token = coalesce(webhook_token, '') where webhook_token is null;
update public.companycam_connections set linked = coalesce(linked, false) where linked is null;
update public.companycam_connections set linked_by = coalesce(linked_by, '') where linked_by is null;
update public.companycam_connections set updated_at = coalesce(updated_at, now()) where updated_at is null;
update public.companycam_connections set created_at = coalesce(created_at, now()) where created_at is null;

alter table public.companycam_connections alter column access_token set default '';
alter table public.companycam_connections alter column access_token set not null;
alter table public.companycam_connections alter column token_hint set default '';
alter table public.companycam_connections alter column token_hint set not null;
alter table public.companycam_connections alter column companycam_company_id set default '';
alter table public.companycam_connections alter column companycam_company_id set not null;
alter table public.companycam_connections alter column companycam_company_name set default '';
alter table public.companycam_connections alter column companycam_company_name set not null;
alter table public.companycam_connections alter column webhook_id set default '';
alter table public.companycam_connections alter column webhook_id set not null;
alter table public.companycam_connections alter column webhook_token set default '';
alter table public.companycam_connections alter column webhook_token set not null;
alter table public.companycam_connections alter column linked set default false;
alter table public.companycam_connections alter column linked set not null;
alter table public.companycam_connections alter column linked_by set default '';
alter table public.companycam_connections alter column linked_by set not null;
alter table public.companycam_connections alter column updated_at set default now();
alter table public.companycam_connections alter column updated_at set not null;
alter table public.companycam_connections alter column created_at set default now();
alter table public.companycam_connections alter column created_at set not null;

create unique index if not exists companycam_connections_webhook_token_idx
  on public.companycam_connections (webhook_token)
  where webhook_token <> '';

alter table public.companycam_connections enable row level security;

drop policy if exists "company isolation" on public.companycam_connections;
create policy "company isolation" on public.companycam_connections
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

grant select, insert, update, delete on table public.companycam_connections to authenticated;

create table if not exists public.companycam_job_links (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  job_id uuid not null references public.jobs (id) on delete cascade,
  companycam_project_id text not null,
  project_name text not null default '',
  project_url text not null default '',
  address_line text not null default '',
  last_synced_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.companycam_job_links add column if not exists companycam_project_id text;
alter table public.companycam_job_links add column if not exists project_name text;
alter table public.companycam_job_links add column if not exists project_url text;
alter table public.companycam_job_links add column if not exists address_line text;
alter table public.companycam_job_links add column if not exists last_synced_at timestamptz;
alter table public.companycam_job_links add column if not exists created_at timestamptz;
alter table public.companycam_job_links add column if not exists updated_at timestamptz;

update public.companycam_job_links set companycam_project_id = coalesce(companycam_project_id, '') where companycam_project_id is null;
update public.companycam_job_links set project_name = coalesce(project_name, '') where project_name is null;
update public.companycam_job_links set project_url = coalesce(project_url, '') where project_url is null;
update public.companycam_job_links set address_line = coalesce(address_line, '') where address_line is null;
update public.companycam_job_links set created_at = coalesce(created_at, now()) where created_at is null;
update public.companycam_job_links set updated_at = coalesce(updated_at, now()) where updated_at is null;

alter table public.companycam_job_links alter column companycam_project_id set default '';
alter table public.companycam_job_links alter column companycam_project_id set not null;
alter table public.companycam_job_links alter column project_name set default '';
alter table public.companycam_job_links alter column project_name set not null;
alter table public.companycam_job_links alter column project_url set default '';
alter table public.companycam_job_links alter column project_url set not null;
alter table public.companycam_job_links alter column address_line set default '';
alter table public.companycam_job_links alter column address_line set not null;
alter table public.companycam_job_links alter column created_at set default now();
alter table public.companycam_job_links alter column created_at set not null;
alter table public.companycam_job_links alter column updated_at set default now();
alter table public.companycam_job_links alter column updated_at set not null;

create unique index if not exists companycam_job_links_job_idx
  on public.companycam_job_links (company_id, job_id);
create unique index if not exists companycam_job_links_project_idx
  on public.companycam_job_links (company_id, companycam_project_id);

alter table public.companycam_job_links enable row level security;

drop policy if exists "company isolation" on public.companycam_job_links;
create policy "company isolation" on public.companycam_job_links
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

grant select, insert, update, delete on table public.companycam_job_links to authenticated;

alter table public.job_photos
  add column if not exists companycam_photo_id text not null default '';

create unique index if not exists job_photos_companycam_photo_idx
  on public.job_photos (company_id, companycam_photo_id)
  where companycam_photo_id <> '';

-- Token-gated photo ingest. The webhook URL carries an unguessable token.
-- The function never returns the CompanyCam access token.
create or replace function public.companycam_ingest_photo(
  p_token text,
  p_project_id text,
  p_photo_id text,
  p_image_url text,
  p_caption text default '',
  p_taken_on date default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_conn public.companycam_connections%rowtype;
  v_link public.companycam_job_links%rowtype;
  v_photo public.job_photos%rowtype;
  v_caption text;
  v_taken date;
begin
  if coalesce(trim(p_token), '') = '' then
    return jsonb_build_object('ok', false, 'error', 'missing_token');
  end if;
  if coalesce(trim(p_project_id), '') = '' or coalesce(trim(p_photo_id), '') = '' then
    return jsonb_build_object('ok', false, 'error', 'missing_photo');
  end if;
  if coalesce(p_image_url, '') !~ '^https://' or position('companycam' in lower(p_image_url)) = 0 then
    return jsonb_build_object('ok', false, 'error', 'invalid_image_url');
  end if;

  select * into v_conn
  from public.companycam_connections
  where webhook_token = trim(p_token)
    and linked = true
  limit 1;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'invalid_token');
  end if;

  select * into v_link
  from public.companycam_job_links
  where company_id = v_conn.company_id
    and companycam_project_id = trim(p_project_id)
  limit 1;

  if not found then
    return jsonb_build_object('ok', true, 'skipped', true, 'reason', 'project_not_linked');
  end if;

  v_caption := left(coalesce(trim(p_caption), ''), 500);
  v_taken := coalesce(p_taken_on, current_date);

  select * into v_photo
  from public.job_photos
  where company_id = v_conn.company_id
    and companycam_photo_id = trim(p_photo_id)
  limit 1;

  if found then
    if v_photo.deleted_at is null then
      update public.job_photos
      set
        image_url = p_image_url,
        caption = case when v_caption <> '' then v_caption else caption end,
        taken_at = v_taken
      where id = v_photo.id;
    end if;
    update public.companycam_job_links
    set last_synced_at = now(), updated_at = now()
    where id = v_link.id;
    return jsonb_build_object(
      'ok', true,
      'updated', v_photo.deleted_at is null,
      'skipped', v_photo.deleted_at is not null,
      'photoId', v_photo.id
    );
  end if;

  insert into public.job_photos (
    company_id,
    job_id,
    caption,
    category,
    taken_at,
    image_url,
    storage_path,
    created_by,
    companycam_photo_id
  )
  values (
    v_conn.company_id,
    v_link.job_id,
    coalesce(nullif(v_caption, ''), 'CompanyCam'),
    'progress',
    v_taken,
    p_image_url,
    null,
    'CompanyCam',
    trim(p_photo_id)
  )
  returning * into v_photo;

  update public.companycam_job_links
  set last_synced_at = now(), updated_at = now()
  where id = v_link.id;

  return jsonb_build_object('ok', true, 'inserted', true, 'photoId', v_photo.id);
exception
  when unique_violation then
    return jsonb_build_object('ok', true, 'skipped', true, 'reason', 'duplicate');
end;
$$;

revoke all on function public.companycam_ingest_photo(text, text, text, text, text, date) from public;
grant execute on function public.companycam_ingest_photo(text, text, text, text, text, date) to anon, authenticated, service_role;

-- ========== 20261130180000_companycam_azure_photos.sql ==========
-- CompanyCam photos are copied into Azure. The webhook looks up the linked job,
-- then records the stored object. It no longer saves a CompanyCam image URL.

create or replace function public.companycam_photo_target(
  p_token text,
  p_project_id text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_conn public.companycam_connections%rowtype;
  v_link public.companycam_job_links%rowtype;
begin
  if coalesce(trim(p_token), '') = '' then
    return jsonb_build_object('ok', false, 'error', 'missing_token');
  end if;
  if coalesce(trim(p_project_id), '') = '' then
    return jsonb_build_object('ok', false, 'error', 'missing_photo');
  end if;

  select * into v_conn
  from public.companycam_connections
  where webhook_token = trim(p_token)
    and linked = true
  limit 1;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'invalid_token');
  end if;

  select * into v_link
  from public.companycam_job_links
  where company_id = v_conn.company_id
    and companycam_project_id = trim(p_project_id)
  limit 1;

  if not found then
    return jsonb_build_object('ok', true, 'skipped', true, 'reason', 'project_not_linked');
  end if;

  return jsonb_build_object(
    'ok', true,
    'companyId', v_conn.company_id,
    'jobId', v_link.job_id
  );
end;
$$;

create or replace function public.companycam_store_photo(
  p_token text,
  p_project_id text,
  p_photo_id text,
  p_image_url text,
  p_storage_path text,
  p_caption text default '',
  p_taken_on date default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_conn public.companycam_connections%rowtype;
  v_link public.companycam_job_links%rowtype;
  v_photo public.job_photos%rowtype;
  v_caption text;
  v_taken date;
  v_path text;
  v_url text;
begin
  if coalesce(trim(p_token), '') = '' then
    return jsonb_build_object('ok', false, 'error', 'missing_token');
  end if;
  if coalesce(trim(p_project_id), '') = '' or coalesce(trim(p_photo_id), '') = '' then
    return jsonb_build_object('ok', false, 'error', 'missing_photo');
  end if;

  v_path := coalesce(trim(p_storage_path), '');
  v_url := coalesce(trim(p_image_url), '');
  if v_path = '' or v_path ~* '^https?://' or position('..' in v_path) > 0 then
    return jsonb_build_object('ok', false, 'error', 'invalid_storage_path');
  end if;
  if v_url !~ '^/api/storage/object\?' then
    return jsonb_build_object('ok', false, 'error', 'invalid_image_url');
  end if;

  select * into v_conn
  from public.companycam_connections
  where webhook_token = trim(p_token)
    and linked = true
  limit 1;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'invalid_token');
  end if;

  if split_part(v_path, '/', 1) <> v_conn.company_id::text
     or split_part(v_path, '/', 2) <> 'job-photos'
     or position(replace(v_path, '/', '%2F') in v_url) = 0 then
    return jsonb_build_object('ok', false, 'error', 'invalid_storage_path');
  end if;

  select * into v_link
  from public.companycam_job_links
  where company_id = v_conn.company_id
    and companycam_project_id = trim(p_project_id)
  limit 1;

  if not found then
    return jsonb_build_object('ok', true, 'skipped', true, 'reason', 'project_not_linked');
  end if;

  v_caption := left(coalesce(trim(p_caption), ''), 500);
  v_taken := coalesce(p_taken_on, current_date);

  select * into v_photo
  from public.job_photos
  where company_id = v_conn.company_id
    and companycam_photo_id = trim(p_photo_id)
  limit 1;

  if found then
    if v_photo.deleted_at is null then
      update public.job_photos
      set
        image_url = v_url,
        storage_path = v_path,
        caption = case when v_caption <> '' then v_caption else caption end
      where id = v_photo.id;
    end if;
    update public.companycam_job_links
    set last_synced_at = now(), updated_at = now()
    where id = v_link.id;
    return jsonb_build_object(
      'ok', true,
      'updated', v_photo.deleted_at is null,
      'skipped', v_photo.deleted_at is not null,
      'photoId', v_photo.id
    );
  end if;

  insert into public.job_photos (
    company_id,
    job_id,
    caption,
    category,
    taken_at,
    image_url,
    storage_path,
    created_by,
    companycam_photo_id
  )
  values (
    v_conn.company_id,
    v_link.job_id,
    coalesce(nullif(v_caption, ''), 'CompanyCam'),
    'progress',
    v_taken,
    v_url,
    v_path,
    'CompanyCam',
    trim(p_photo_id)
  )
  returning * into v_photo;

  update public.companycam_job_links
  set last_synced_at = now(), updated_at = now()
  where id = v_link.id;

  return jsonb_build_object('ok', true, 'inserted', true, 'photoId', v_photo.id);
exception
  when unique_violation then
    return jsonb_build_object('ok', true, 'skipped', true, 'reason', 'duplicate');
end;
$$;

revoke all on function public.companycam_photo_target(text, text) from public;
grant execute on function public.companycam_photo_target(text, text) to anon, authenticated, service_role;

revoke all on function public.companycam_store_photo(text, text, text, text, text, text, date) from public;
grant execute on function public.companycam_store_photo(text, text, text, text, text, text, date) to anon, authenticated, service_role;

notify pgrst, 'reload schema';

-- ========== 20260928220000_returning_client_notified.sql ==========
-- Opening a job from another project manager's book notifies company admins.
-- It does not ask that project manager to take or decline.
--
-- notified — company admins were told; dismissible

alter table public.returning_client_leads
  drop constraint if exists returning_client_leads_status_check;

alter table public.returning_client_leads
  add constraint returning_client_leads_status_check
    check (status in ('assigned', 'offered', 'pending', 'notified', 'reassigned', 'kept', 'dismissed'));

notify pgrst, 'reload schema';

-- ========== 20260928230000_expense_invoice_number.sql ==========
-- Vendor invoice / receipt number on an expense. QuickBooks uses it as the
-- bill or credit-card charge reference. The CRM number (EXP-…) stays separate.

alter table public.expenses
  add column if not exists invoice_number text not null default '';

create or replace function public.qbwc_expense_payload(p_expense uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  exp public.expenses%rowtype;
  job public.jobs%rowtype;
  company public.companies%rowtype;
  conn public.qbwc_connectors%rowtype;
  v_customer text;
  v_phone text;
  v_account text;
  v_pay text;
  v_pay_account text;
  v_has_job boolean;
  v_job_code text;
  v_replace text;
  v_replace_kind text;
begin
  select * into exp from public.expenses where id = p_expense;
  if not found then
    return null;
  end if;
  select * into job from public.jobs where id = exp.job_id;
  select * into company from public.companies where id = exp.company_id;
  select * into conn from public.qbwc_connectors where company_id = exp.company_id;

  v_has_job := job.id is not null;
  v_job_code := case
    when not v_has_job then ''
    else coalesce(nullif(trim(job.code), ''), nullif(trim(job.name), ''), 'Job')
  end;

  v_account := case exp.account
    when 'materials' then 'Job materials'
    when 'subcontractors' then 'Subcontractors'
    when 'equipment_rental' then 'Equipment rental'
    when 'dumpsters' then 'Dumpsters / disposal'
    when 'permits' then 'Permits & fees'
    when 'labor' then 'Direct labor'
    when 'fuel' then 'Fuel'
    when 'office' then 'Office / overhead'
    when 'insurance' then 'Insurance'
    else 'Other'
  end;
  v_pay := case when exp.method = 'credit_card' then 'credit_card' else 'bill' end;
  v_pay_account := case
    when v_pay = 'credit_card' then coalesce(nullif(trim(conn.cc_account_name), ''), 'Credit Card')
    else 'Accounts Payable'
  end;
  v_replace := case
    when v_pay = 'bill' and coalesce(exp.qb_txn_id, '') <> ''
      and coalesce(exp.qb_txn_kind, '') in ('', 'check', 'bill')
    then exp.qb_txn_id
    else ''
  end;
  v_replace_kind := case
    when v_replace = '' then ''
    when exp.qb_txn_kind = 'bill' then 'bill'
    else 'check'
  end;

  if v_has_job then
    v_customer := coalesce(
      (select name from public.clients where id = (
        select client_id from public.invoices where job_id = job.id and client_id is not null limit 1
      )),
      (select name from public.contacts where id = job.primary_contact_id),
      (select c.name
         from public.opportunities o
         join public.contacts c on c.id = o.primary_contact_id
        where o.id = job.opportunity_id),
      (select name from public.clients where id = (
        select client_id from public.opportunities where id = job.opportunity_id
      )),
      'Homeowner'
    );
  else
    v_customer := '';
  end if;
  v_phone := coalesce(
    (select phone from public.contacts where id = job.primary_contact_id),
    company.phone,
    ''
  );

  return jsonb_build_object(
    'kind', 'expense',
    'expenseId', exp.id,
    'number', exp.number,
    'invoiceNumber', coalesce(exp.invoice_number, ''),
    'vendor', exp.vendor,
    'accountName', v_account,
    'amount', exp.amount,
    'payWith', v_pay,
    'txnDate', exp.incurred_at,
    'memo', coalesce(exp.memo, ''),
    'payAccount', v_pay_account,
    'customerName', v_customer,
    'jobId', job.id,
    'jobCode', v_job_code,
    'jobName', coalesce(job.name, ''),
    'street', coalesce(job.street, ''),
    'city', coalesce(job.city, ''),
    'state', coalesce(job.state, ''),
    'postalCode', coalesce(job.postal_code, ''),
    'phone', coalesce(v_phone, ''),
    'hasJob', v_has_job,
    'replaceTxnId', v_replace,
    'replaceTxnKind', v_replace_kind
  );
end;
$$;

-- ========== 20260928240000_forecasted_expenses.sql ==========
-- Forecasted expenses: expected job costs that are not receipts and do not post to QuickBooks.
-- They show on the job financials under Forecasted expenses and roll into the projected column.

create table if not exists public.forecasted_expenses (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  number text not null,
  job_id uuid references public.jobs (id) on delete set null,
  vendor text not null default '',
  account text not null default 'materials',
  amount numeric(14, 2) not null default 0,
  expected_at date not null default current_date,
  memo text not null default '',
  created_at timestamptz not null default now(),
  created_by text not null default ''
);

create unique index if not exists forecasted_expenses_company_number_idx
  on public.forecasted_expenses (company_id, number);
create index if not exists forecasted_expenses_job_id_idx
  on public.forecasted_expenses (job_id);

alter table public.forecasted_expenses enable row level security;

drop policy if exists "company isolation" on public.forecasted_expenses;
create policy "company isolation" on public.forecasted_expenses
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

grant select, insert, update, delete on table public.forecasted_expenses to authenticated;

do $$
begin
  execute 'alter publication supabase_realtime add table public.forecasted_expenses';
exception
  when duplicate_object then null;
  when undefined_object then null;
end $$;

alter table public.company_audit_events
  drop constraint if exists company_audit_events_entity_type_check;

alter table public.company_audit_events
  add constraint company_audit_events_entity_type_check
  check (entity_type in (
    'job',
    'contact',
    'opportunity',
    'photo',
    'job_file',
    'estimate',
    'estimate_file',
    'invoice',
    'invoice_file',
    'company_file',
    'payment',
    'expense',
    'forecasted_expense',
    'task',
    'schedule_event',
    'message',
    'company_settings',
    'staff',
    'team',
    'session',
    'photo_report'
  ));

notify pgrst, 'reload schema';
-- ========== 20260929140000_automation_proposal_actions.sql ==========
-- Proposal automations can set a job's value, move its stage, and leave a note.
-- Delayed runs and homeowner signing use these security-definer helpers.

create or replace function public.automation_apply_job(
  p_job_id uuid,
  p_set_value boolean,
  p_value numeric,
  p_stage text,
  p_note text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company uuid;
  v_opp uuid;
  v_status public.job_status;
  v_stage public.pipeline_stage;
  v_set_stage boolean := false;
begin
  select company_id, opportunity_id into v_company, v_opp
  from public.jobs
  where id = p_job_id;
  if v_company is null then
    return jsonb_build_object('ok', false, 'error', 'That job is gone.');
  end if;

  if p_set_value then
    update public.jobs
    set contract_value = coalesce(p_value, 0)
    where id = p_job_id;
    if v_opp is not null then
      update public.opportunities
      set value = coalesce(p_value, 0)
      where id = v_opp;
    end if;
  end if;

  if coalesce(p_stage, '') <> '' then
    if p_stage = 'lead' then
      v_status := 'precon'; v_stage := 'pursuing'; v_set_stage := true;
    elsif p_stage = 'proposal_sent' then
      v_status := 'precon'; v_stage := 'bid_submitted'; v_set_stage := true;
    elsif p_stage = 'supplementing' or p_stage = 'estimating' then
      v_status := 'precon'; v_stage := 'supplementing'; v_set_stage := true;
    elsif p_stage = 'in_progress' then
      v_status := 'in_progress'; v_stage := 'awarded'; v_set_stage := true;
    elsif p_stage = 'punch' then
      v_status := 'punch'; v_stage := 'awarded'; v_set_stage := true;
    elsif p_stage = 'complete' then
      v_status := 'complete'; v_stage := 'awarded'; v_set_stage := true;
    elsif p_stage = 'on_hold' then
      v_status := 'on_hold'; v_set_stage := false;
    elsif p_stage = 'lost' then
      v_status := 'on_hold'; v_stage := 'lost'; v_set_stage := true;
    elsif p_stage = 'unqualified' then
      v_status := 'on_hold'; v_stage := 'unqualified'; v_set_stage := true;
    else
      return jsonb_build_object('ok', false, 'error', 'Pick a stage.');
    end if;
    update public.jobs set status = v_status where id = p_job_id;
    if v_set_stage and v_opp is not null then
      update public.opportunities set stage = v_stage where id = v_opp;
    end if;
  end if;

  if coalesce(trim(p_note), '') <> '' then
    insert into public.activities (company_id, entity_type, entity_id, type, body, author)
    values (v_company, 'job', p_job_id, 'note', trim(p_note), 'Automation');
  end if;

  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.automation_apply_job(uuid, boolean, numeric, text, text) from public;
grant execute on function public.automation_apply_job(uuid, boolean, numeric, text, text) to anon, authenticated;

create or replace function public.automation_estimate_bundle(p_estimate_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'estimate', to_jsonb(e),
    'lines', coalesce((
      select jsonb_agg(to_jsonb(l) order by l.sort_order)
      from public.estimate_lines l
      where l.estimate_id = e.id
    ), '[]'::jsonb),
    'job_market', coalesce(j.market, ''),
    'opportunity_market', coalesce(o.market, '')
  )
  from public.estimates e
  left join public.jobs j on j.id = e.job_id
  left join public.opportunities o on o.id = e.opportunity_id
  where e.id = p_estimate_id;
$$;

revoke all on function public.automation_estimate_bundle(uuid) from public;
grant execute on function public.automation_estimate_bundle(uuid) to anon, authenticated;

create or replace function public.automation_due_runs()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (
      select jsonb_agg(to_jsonb(r) || jsonb_build_object(
        'automation', to_jsonb(a),
        'contact_phone', coalesce(c.phone, ''),
        'contact_email', coalesce(c.email, ''),
        'contact_name', coalesce(c.name, ''),
        'owner_phone', coalesce(tm.phone, ''),
        'owner_email', coalesce(tm.email, ''),
        'owner_name', coalesce(tm.name, ''),
        'owner_staff_id', coalesce(j.owner_staff_id::text, ''),
        'job_name', coalesce(j.name, ''),
        'job_code', coalesce(j.code, ''),
        'job_city', coalesce(j.city, ''),
        'job_street', coalesce(j.street, ''),
        'job_state', coalesce(j.state, ''),
        'job_postal', coalesce(j.postal_code, ''),
        'job_status', coalesce(j.status::text, ''),
        'contract_value', coalesce(j.contract_value, 0),
        'opportunity_id', coalesce(j.opportunity_id::text, ''),
        'opportunity_stage', coalesce(o.stage::text, ''),
        'company_name', coalesce(co.name, ''),
        'company_phone', coalesce(co.phone, ''),
        'review_url', coalesce(gl.review_url, ''),
        'staff', coalesce((
          select jsonb_agg(jsonb_build_object(
            'id', s.id,
            'name', s.name,
            'phone', coalesce(s.phone, ''),
            'email', coalesce(s.email, '')
          ))
          from public.team_members s
          where s.company_id = r.company_id
        ), '[]'::jsonb)
      ))
      from public.automation_runs r
      join public.automations a on a.id = r.automation_id
      left join public.jobs j on j.id = r.job_id
      left join public.opportunities o on o.id = j.opportunity_id
      left join public.contacts c on c.id = j.primary_contact_id
      left join public.team_members tm on tm.id = j.owner_staff_id
      left join public.companies co on co.id = r.company_id
      left join lateral (
        select review_url
        from public.google_locations
        where company_id = r.company_id
        order by is_default desc, created_at
        limit 1
      ) gl on true
      where r.status = 'scheduled'
        and r.dry_run = false
        and r.scheduled_for is not null
        and r.scheduled_for <= now()
        and a.enabled = true
      limit 50
    ),
    '[]'::jsonb
  );
$$;

revoke all on function public.automation_due_runs() from public;
grant execute on function public.automation_due_runs() to anon, authenticated;

create or replace function public.automation_share_context(p_token text)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'company_id', e.company_id,
    'estimate_id', e.id,
    'job_id', e.job_id,
    'opportunity_id', coalesce(e.opportunity_id, j.opportunity_id),
    'contact_id', j.primary_contact_id,
    'owner_staff_id', j.owner_staff_id,
    'company_name', coalesce(co.name, ''),
    'company_phone', coalesce(co.phone, ''),
    'contact_name', coalesce(c.name, ''),
    'contact_phone', coalesce(c.phone, ''),
    'contact_email', coalesce(c.email, ''),
    'job_name', coalesce(j.name, ''),
    'job_code', coalesce(j.code, ''),
    'job_city', coalesce(j.city, ''),
    'job_street', coalesce(j.street, ''),
    'job_state', coalesce(j.state, ''),
    'job_postal', coalesce(j.postal_code, ''),
    'job_status', coalesce(j.status::text, ''),
    'contract_value', coalesce(j.contract_value, 0),
    'opportunity_stage', coalesce(o.stage::text, ''),
    'review_url', coalesce(gl.review_url, ''),
    'automations', coalesce((
      select jsonb_agg(to_jsonb(a))
      from public.automations a
      where a.company_id = e.company_id
        and a.enabled = true
    ), '[]'::jsonb),
    'staff', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', s.id,
        'name', s.name,
        'phone', coalesce(s.phone, ''),
        'email', coalesce(s.email, '')
      ))
      from public.team_members s
      where s.company_id = e.company_id
    ), '[]'::jsonb),
    'runs', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', r.id,
        'automation_id', r.automation_id,
        'job_id', r.job_id,
        'status', r.status,
        'dry_run', r.dry_run
      ))
      from public.automation_runs r
      where r.company_id = e.company_id
        and j.id is not null
        and r.job_id = j.id
      limit 200
    ), '[]'::jsonb)
  )
  from public.estimates e
  left join public.jobs j on j.id = e.job_id
  left join public.opportunities o on o.id = coalesce(e.opportunity_id, j.opportunity_id)
  left join public.contacts c on c.id = j.primary_contact_id
  left join public.companies co on co.id = e.company_id
  left join lateral (
    select review_url
    from public.google_locations
    where company_id = e.company_id
    order by is_default desc, created_at
    limit 1
  ) gl on true
  where e.share_token = p_token
     or e.second_share_token = p_token
  limit 1;
$$;

revoke all on function public.automation_share_context(text) from public;
grant execute on function public.automation_share_context(text) to anon, authenticated;

insert into public.automation_templates (
  slug, name, description, trigger_kind, trigger_config, conditions, actions,
  requires_confirmation, once_per_job, sort_order
) values
(
  'proposal-sent-value',
  'When a proposal is sent, update the job',
  'Set the job value to the proposal total and move the card to Proposal sent.',
  'estimate_sent',
  '{}'::jsonb,
  '[]'::jsonb,
  '[{"id":"t1","kind":"set_job_value","valueMode":"estimate"},{"id":"t2","kind":"set_job_stage","stage":"proposal_sent"}]'::jsonb,
  false,
  false,
  60
),
(
  'proposal-won-value',
  'When a proposal is won, update the job',
  'Set the job value to the signed total and move the card to In progress.',
  'estimate_won',
  '{}'::jsonb,
  '[]'::jsonb,
  '[{"id":"t1","kind":"set_job_value","valueMode":"estimate"},{"id":"t2","kind":"set_job_stage","stage":"in_progress"}]'::jsonb,
  false,
  true,
  70
),
(
  'proposal-lost-value',
  'When a proposal is lost, clear the job',
  'Set the job value to $0 and move the card to Lost.',
  'estimate_lost',
  '{}'::jsonb,
  '[]'::jsonb,
  '[{"id":"t1","kind":"set_job_value","valueMode":"zero"},{"id":"t2","kind":"set_job_stage","stage":"lost"}]'::jsonb,
  false,
  true,
  80
),
(
  'proposal-sent-text-owner',
  'Text the owner when a proposal is sent',
  'The job owner gets a text as soon as the proposal goes out.',
  'estimate_sent',
  '{}'::jsonb,
  '[]'::jsonb,
  '[{"id":"t1","kind":"send_sms","to":"rep","body":"{{jobCode}} proposal sent to {{contactName}} for {{estimateTotal}}."}]'::jsonb,
  false,
  false,
  90
)
on conflict (slug) do update set
  name = excluded.name,
  description = excluded.description,
  trigger_kind = excluded.trigger_kind,
  trigger_config = excluded.trigger_config,
  conditions = excluded.conditions,
  actions = excluded.actions,
  requires_confirmation = excluded.requires_confirmation,
  once_per_job = excluded.once_per_job,
  sort_order = excluded.sort_order;

notify pgrst, 'reload schema';

-- ========== 20260929180000_job_insurance.sql ==========
-- Job insurance: carrier, claim money, supplements, and insurance checks.
-- One row per job. Supplements and checks live in jsonb so a round trip saves the whole claim.

create table if not exists public.job_insurance (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  job_id uuid not null references public.jobs (id) on delete cascade,
  carrier text not null default '',
  claim_number text not null default '',
  policy_number text not null default '',
  date_of_loss date,
  peril text not null default '',
  status text not null default 'intake',
  deductible numeric(14, 2) not null default 0,
  rcv numeric(14, 2) not null default 0,
  acv numeric(14, 2) not null default 0,
  depreciation numeric(14, 2) not null default 0,
  recoverable boolean not null default true,
  overhead_profit numeric(14, 2) not null default 0,
  mortgage_company text not null default '',
  loan_number text not null default '',
  adjuster_contact_id uuid references public.contacts (id) on delete set null,
  notes text not null default '',
  supplements jsonb not null default '[]'::jsonb,
  checks jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now(),
  constraint job_insurance_job_id_key unique (job_id),
  constraint job_insurance_status_check check (
    status in (
      'intake',
      'inspected',
      'estimate_sent',
      'supplementing',
      'approved',
      'depreciation',
      'closed',
      'denied'
    )
  )
);

create index if not exists job_insurance_company_id_idx on public.job_insurance (company_id);
create index if not exists job_insurance_status_idx on public.job_insurance (company_id, status);

alter table public.job_insurance enable row level security;

drop policy if exists "company isolation" on public.job_insurance;
create policy "company isolation" on public.job_insurance
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

grant select, insert, update, delete on table public.job_insurance to authenticated;

do $$
begin
  execute 'alter publication supabase_realtime add table public.job_insurance';
exception
  when duplicate_object then null;
  when undefined_object then null;
end $$;

notify pgrst, 'reload schema';

-- ========== 20260929181000_estimate_prepared_for_contact.sql ==========
-- Include the client's phone and email on shared proposals so Prepared for
-- matches the office copy.
create or replace function public.shared_estimate(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  est public.estimates%rowtype;
  company public.companies%rowtype;
  contact_name text;
  contact_phone text;
  contact_email text;
  second_name text;
  second_phone text;
  second_email text;
  customer_name text;
  work_market text;
  v_token text;
  v_role text;
  v_owner text;
begin
  if p_token is null or length(trim(p_token)) < 6 then
    return null;
  end if;
  v_token := trim(p_token);
  select * into est
  from public.estimates
  where share_token = v_token
     or (second_share_token <> '' and second_share_token = v_token)
  limit 1;
  if not found then
    return null;
  end if;

  if est.second_contact_id is not null
     and est.second_share_token <> ''
     and est.second_share_token = v_token
     and est.share_token is distinct from v_token then
    v_role := 'second';
  else
    v_role := 'primary';
  end if;

  if est.status = 'sent' then
    update public.estimates set status = 'viewed' where id = est.id;
    est.status := 'viewed';
  end if;

  if est.status in ('sent', 'viewed', 'accepted')
     and (est.owner_signed_at is null or coalesce(est.owner_signed_name, '') = '') then
    v_owner := coalesce(
      nullif(est.owner_signed_name, ''),
      (
        select tm.name
        from public.jobs j
        join public.team_members tm on tm.id = j.owner_staff_id
        where j.id = est.job_id
        limit 1
      ),
      (
        select tm.name
        from public.opportunities o
        join public.team_members tm on tm.id = o.owner_staff_id
        where o.id = est.opportunity_id
        limit 1
      ),
      (select c.name from public.companies c where c.id = est.company_id),
      'Contractor'
    );
    update public.estimates
    set
      owner_signed_at = coalesce(owner_signed_at, sent_at, now()),
      owner_signed_name = coalesce(nullif(owner_signed_name, ''), v_owner)
    where id = est.id
    returning * into est;
  end if;

  select * into company from public.companies where id = est.company_id;
  select c.name, c.phone, c.email
    into contact_name, contact_phone, contact_email
  from public.contacts c
  where c.id = coalesce(
    est.contact_id,
    (select j.primary_contact_id from public.jobs j where j.id = est.job_id),
    (select o.primary_contact_id from public.opportunities o where o.id = est.opportunity_id)
  );
  select c.name, c.phone, c.email
    into second_name, second_phone, second_email
  from public.contacts c
  where c.id = est.second_contact_id;
  customer_name := coalesce(contact_name, 'Homeowner');
  if second_name is not null and second_name <> '' and second_name is distinct from contact_name then
    customer_name := customer_name || ' and ' || second_name;
  end if;
  select coalesce(
    (select nullif(j.market, '') from public.jobs j where j.id = est.job_id),
    (select nullif(o.market, '') from public.opportunities o where o.id = est.opportunity_id),
    'residential'
  ) into work_market;
  return jsonb_build_object(
    'customer', customer_name,
    'customerPhone', coalesce(contact_phone, ''),
    'customerEmail', coalesce(contact_email, ''),
    'primaryCustomer', coalesce(contact_name, 'Homeowner'),
    'secondCustomer', second_name,
    'secondCustomerPhone', coalesce(second_phone, ''),
    'secondCustomerEmail', coalesce(second_email, ''),
    'viewerSigner', v_role,
    'market', work_market,
    'company', jsonb_build_object(
      'name', coalesce(company.name, ''),
      'slug', coalesce(company.slug, ''),
      'phone', coalesce(company.phone, ''),
      'email', coalesce(company.email, ''),
      'website', coalesce(company.website, ''),
      'street', coalesce(company.street, ''),
      'city', coalesce(company.city, ''),
      'state', coalesce(company.state, ''),
      'postalCode', coalesce(company.postal_code, ''),
      'licenseNumber', coalesce(company.license_number, ''),
      'logoUrl', coalesce(company.logo_url, ''),
      'paymentVenmo', coalesce(company.payment_venmo, ''),
      'paymentZelle', coalesce(company.payment_zelle, ''),
      'paymentCashapp', coalesce(company.payment_cashapp, ''),
      'paymentPaypal', coalesce(company.payment_paypal, ''),
      'paymentNote', coalesce(company.payment_note, '')
    ),
    'projectManager', public.document_project_manager(est.company_id, est.job_id, est.opportunity_id),
    'estimate', jsonb_build_object(
      'id', est.id,
      'number', est.number,
      'name', est.name,
      'clientId', est.client_id,
      'opportunityId', est.opportunity_id,
      'jobId', est.job_id,
      'contactId', est.contact_id,
      'secondContactId', est.second_contact_id,
      'status', est.status,
      'notes', coalesce(est.notes, ''),
      'validUntil', est.valid_until,
      'sentAt', est.sent_at,
      'acceptedAt', est.accepted_at,
      'secondAcceptedAt', est.second_accepted_at,
      'ownerSignedAt', est.owner_signed_at,
      'ownerSignedName', est.owner_signed_name,
      'createdAt', est.created_at,
      'taxRate', case when work_market = 'commercial' then est.tax_rate else 0 end,
      'discountKind', est.discount_kind,
      'discountValue', est.discount_value,
      'depositKind', est.deposit_kind,
      'depositValue', est.deposit_value,
      'marginPercent', coalesce(est.margin_percent, 0),
      'intro', est.intro,
      'terms', est.terms,
      'street', est.street,
      'city', est.city,
      'state', est.state,
      'postalCode', est.postal_code,
      'shareToken', est.share_token,
      'secondShareToken', est.second_share_token,
      'signatureName', coalesce(est.signature_name, ''),
      'signatureImage', coalesce(est.signature_image, ''),
      'secondSignatureName', coalesce(est.second_signature_name, ''),
      'secondSignatureImage', coalesce(est.second_signature_image, ''),
      'subtotalOverride', est.subtotal_override,
      'hideLinePrices', coalesce(est.hide_line_prices, false),
      'packageMode', coalesce(est.package_mode, ''),
      'selectedPackage', coalesce(est.selected_package, 'better')
    ),
    'lines', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', line.id,
        'estimateId', line.estimate_id,
        'catalogItemId', line.catalog_item_id,
        'title', line.title,
        'description', line.description,
        'quantity', line.quantity,
        'unit', line.unit,
        'unitCost', line.unit_cost,
        'sortOrder', line.sort_order,
        'groupName', line.group_name,
        'optional', line.optional,
        'selected', line.selected,
        'taxable', line.taxable,
        'package', coalesce(line.package, ''),
        'photoIds', coalesce(line.photo_ids, '{}'::uuid[]),
        'photos', (
          select coalesce(jsonb_agg(
            jsonb_build_object(
              'id', photo.id,
              'imageUrl', photo.image_url,
              'caption', coalesce(photo.caption, '')
            ) order by ord.ord
          ), '[]'::jsonb)
          from unnest(coalesce(line.photo_ids, '{}'::uuid[])) with ordinality as ord(id, ord)
          join public.job_photos photo on photo.id = ord.id
        )
      ) order by line.sort_order)
      from public.estimate_lines line
      where line.estimate_id = est.id
    ), '[]'::jsonb),
    'payments', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', payment.id,
        'invoiceId', payment.invoice_id,
        'jobId', payment.job_id,
        'estimateId', payment.estimate_id,
        'amount', payment.amount,
        'method', payment.method,
        'paidAt', payment.paid_at,
        'reference', payment.reference,
        'postingStatus', payment.posting_status
      ) order by payment.paid_at)
      from public.payments payment
      where payment.estimate_id = est.id
        and payment.posting_status in ('pending', 'posted')
    ), '[]'::jsonb)
  );
end;
$$;

revoke all on function public.shared_estimate(text) from public;
grant execute on function public.shared_estimate(text) to anon, authenticated;

-- ========== 20260929182000_job_insurance_adjuster.sql ==========
-- The adjuster is typed onto the claim: name, email, and phone.
-- They are not a contact. Copy any adjuster already linked, then drop the contact.

alter table public.job_insurance
  add column if not exists adjuster_name text not null default '',
  add column if not exists adjuster_email text not null default '',
  add column if not exists adjuster_phone text not null default '';

do $$
begin
  if exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'job_insurance'
      and column_name = 'adjuster_contact_id'
  ) then
    update public.job_insurance as claim
    set
      adjuster_name = coalesce(contact.name, ''),
      adjuster_email = coalesce(contact.email, ''),
      adjuster_phone = coalesce(contact.phone, '')
    from public.contacts as contact
    where claim.adjuster_contact_id = contact.id
      and claim.adjuster_name = '';

    alter table public.job_insurance drop column adjuster_contact_id;
  end if;
end $$;

notify pgrst, 'reload schema';

-- ========== 20260929190000_schedule_guest_invites.sql ==========
-- Guest emails on a schedule event, plus the Google Calendar event that
-- emails people outside the company.

alter table public.schedule_events
  add column if not exists guest_emails text[] not null default '{}',
  add column if not exists google_event_id text not null default '',
  add column if not exists google_organizer_staff_id uuid references public.team_members (id) on delete set null;

comment on column public.schedule_events.guest_emails is
  'Emails invited to this event. People outside the company are emailed a Google Calendar invite.';
comment on column public.schedule_events.google_event_id is
  'Google Calendar event id for the invite sent to people outside the company. Blank when none was sent.';
comment on column public.schedule_events.google_organizer_staff_id is
  'Seat whose linked Google Calendar owns the invite.';

-- ========== 20260929200000_estimate_opened_notify.sql ==========
-- When a homeowner opens a shared proposal, write a job activity and
-- return the project manager so the app can text and email them.

create or replace function public.log_estimate_opened(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  est public.estimates%rowtype;
  v_job public.jobs%rowtype;
  v_opp public.opportunities%rowtype;
  v_pm public.team_members%rowtype;
  v_company public.companies%rowtype;
  v_contact_name text;
  v_label text;
  v_body text;
  v_author text;
  v_address text;
  v_entity_type public.entity_kind;
  v_entity_id uuid;
  v_activity_id uuid;
begin
  if length(trim(coalesce(p_token, ''))) < 6 then
    return null;
  end if;

  select * into est
  from public.estimates
  where share_token = trim(p_token)
     or (second_share_token <> '' and second_share_token = trim(p_token))
  limit 1;
  if not found then
    return null;
  end if;

  if est.job_id is not null then
    select * into v_job from public.jobs where id = est.job_id;
  elsif est.opportunity_id is not null then
    select * into v_job
    from public.jobs
    where opportunity_id = est.opportunity_id
    order by created_at desc
    limit 1;
  end if;

  if est.opportunity_id is not null then
    select * into v_opp from public.opportunities where id = est.opportunity_id;
  end if;

  select * into v_company from public.companies where id = est.company_id;

  if v_job.owner_staff_id is not null then
    select * into v_pm from public.team_members where id = v_job.owner_staff_id;
  end if;
  if v_pm.id is null and coalesce(trim(v_job.project_manager), '') <> '' then
    select * into v_pm
    from public.team_members
    where company_id = est.company_id
      and lower(trim(name)) = lower(trim(v_job.project_manager))
    limit 1;
  end if;
  if v_pm.id is null and coalesce(trim(v_job.sales_rep), '') <> '' then
    select * into v_pm
    from public.team_members
    where company_id = est.company_id
      and lower(trim(name)) = lower(trim(v_job.sales_rep))
    limit 1;
  end if;
  if v_pm.id is null and v_opp.owner_staff_id is not null then
    select * into v_pm from public.team_members where id = v_opp.owner_staff_id;
  end if;
  if v_pm.id is null and coalesce(trim(v_opp.estimator), '') <> '' then
    select * into v_pm
    from public.team_members
    where company_id = est.company_id
      and lower(trim(name)) = lower(trim(v_opp.estimator))
    limit 1;
  end if;

  select name into v_contact_name
  from public.contacts
  where id = coalesce(
    case
      when est.second_contact_id is not null
           and est.second_share_token <> ''
           and est.second_share_token = trim(p_token)
           and est.share_token is distinct from trim(p_token)
      then est.second_contact_id
      else est.contact_id
    end,
    est.contact_id
  );

  v_label := coalesce(nullif(trim(est.number), ''), nullif(trim(est.name), ''), 'the proposal');
  v_author := coalesce(nullif(trim(v_contact_name), ''), 'Homeowner');
  v_body := v_author || ' opened proposal ' || v_label || '.';

  v_address := trim(both ' ' from concat_ws(', ',
    nullif(trim(coalesce(est.street, v_job.street, v_opp.street, '')), ''),
    nullif(trim(concat_ws(' ',
      nullif(trim(coalesce(est.city, v_job.city, v_opp.city, '')), ''),
      nullif(trim(coalesce(est.state, v_job.state, v_opp.state, '')), '')
    )), ''),
    nullif(trim(coalesce(est.postal_code, v_job.postal_code, v_opp.postal_code, '')), '')
  ));

  if v_job.id is not null then
    v_entity_type := 'job';
    v_entity_id := v_job.id;
  elsif est.opportunity_id is not null then
    v_entity_type := 'opportunity';
    v_entity_id := est.opportunity_id;
  end if;

  if v_entity_id is not null then
    if not exists (
      select 1
      from public.activities a
      where a.company_id = est.company_id
        and a.entity_type = v_entity_type
        and a.entity_id = v_entity_id
        and a.body = v_body
        and a.created_at > now() - interval '15 minutes'
    ) then
      insert into public.activities (company_id, entity_type, entity_id, type, body, author)
      values (est.company_id, v_entity_type, v_entity_id, 'note', v_body, v_author)
      returning id into v_activity_id;
    end if;
  end if;

  return jsonb_build_object(
    'ok', true,
    'activityId', v_activity_id,
    'notify', jsonb_build_object(
      'staffId', v_pm.id,
      'name', coalesce(v_pm.name, ''),
      'phone', coalesce(v_pm.phone, ''),
      'email', coalesce(v_pm.email, ''),
      'estimateNumber', coalesce(est.number, ''),
      'estimateName', coalesce(est.name, ''),
      'jobCode', coalesce(v_job.code, ''),
      'address', coalesce(v_address, ''),
      'contactName', coalesce(v_contact_name, ''),
      'companyName', coalesce(v_company.name, ''),
      'companyEmail', coalesce(v_company.email, ''),
      'companyId', est.company_id
    )
  );
end;
$$;

revoke all on function public.log_estimate_opened(text) from public;
grant execute on function public.log_estimate_opened(text) to anon, authenticated;

notify pgrst, 'reload schema';

-- ========== 20260930120000_photon_connections.sql ==========
-- Per-office Photon Spectrum project. Run this file in the Supabase SQL editor.
-- It is SQL. A chat transcript that starts with "New Chat" is not, and Postgres
-- rejects it with 42601 (syntax error at or near "New").
-- Safe to re-run.

create table if not exists public.photon_connections (
  company_id uuid primary key references public.companies (id) on delete cascade,
  project_id text not null default '',
  project_secret text not null default '',
  project_name text not null default '',
  secret_hint text not null default '',
  linked boolean not null default false,
  linked_at timestamptz,
  linked_by text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.photon_connections add column if not exists project_id text;
alter table public.photon_connections add column if not exists project_secret text;
alter table public.photon_connections add column if not exists project_name text;
alter table public.photon_connections add column if not exists secret_hint text;
alter table public.photon_connections add column if not exists linked boolean;
alter table public.photon_connections add column if not exists linked_at timestamptz;
alter table public.photon_connections add column if not exists linked_by text;
alter table public.photon_connections add column if not exists created_at timestamptz;
alter table public.photon_connections add column if not exists updated_at timestamptz;

update public.photon_connections set project_id = coalesce(project_id, '') where project_id is null;
update public.photon_connections set project_secret = coalesce(project_secret, '') where project_secret is null;
update public.photon_connections set project_name = coalesce(project_name, '') where project_name is null;
update public.photon_connections set secret_hint = coalesce(secret_hint, '') where secret_hint is null;
update public.photon_connections set linked = coalesce(linked, false) where linked is null;
update public.photon_connections set linked_by = coalesce(linked_by, '') where linked_by is null;
update public.photon_connections set created_at = coalesce(created_at, now()) where created_at is null;
update public.photon_connections set updated_at = coalesce(updated_at, now()) where updated_at is null;

alter table public.photon_connections alter column project_id set default '';
alter table public.photon_connections alter column project_id set not null;
alter table public.photon_connections alter column project_secret set default '';
alter table public.photon_connections alter column project_secret set not null;
alter table public.photon_connections alter column project_name set default '';
alter table public.photon_connections alter column project_name set not null;
alter table public.photon_connections alter column secret_hint set default '';
alter table public.photon_connections alter column secret_hint set not null;
alter table public.photon_connections alter column linked set default false;
alter table public.photon_connections alter column linked set not null;
alter table public.photon_connections alter column linked_by set default '';
alter table public.photon_connections alter column linked_by set not null;
alter table public.photon_connections alter column created_at set default now();
alter table public.photon_connections alter column created_at set not null;
alter table public.photon_connections alter column updated_at set default now();
alter table public.photon_connections alter column updated_at set not null;

alter table public.photon_connections enable row level security;

revoke all on table public.photon_connections from public, anon, authenticated;

create or replace function public.photon_admin_company_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select profile.company_id
  from public.profiles profile
  where profile.id = auth.uid()
    and profile.role = 'company_admin'
  limit 1;
$$;

create or replace function public.photon_company_status()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_company uuid;
  v_name text;
  conn public.photon_connections%rowtype;
  v_found boolean := false;
begin
  v_company := public.photon_admin_company_id();
  if v_company is null then
    return jsonb_build_object('ok', false, 'error', 'Only a company admin can view Photon settings.');
  end if;
  select companies.name into v_name from public.companies where id = v_company;
  select * into conn from public.photon_connections where company_id = v_company;
  v_found := found;
  return jsonb_build_object(
    'ok', true,
    'linked', case when v_found then conn.linked and conn.project_id <> '' and conn.project_secret <> '' else false end,
    'companyName', coalesce(v_name, ''),
    'projectId', case when v_found then conn.project_id else '' end,
    'projectName', case when v_found then conn.project_name else '' end,
    'secretHint', case when v_found then conn.secret_hint else '' end,
    'linkedAt', case when v_found then conn.linked_at else null end
  );
end;
$$;

create or replace function public.photon_company_save(
  p_project_id text,
  p_project_secret text,
  p_project_name text,
  p_secret_hint text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company uuid;
  v_name text;
  existing public.photon_connections%rowtype;
  v_found boolean := false;
  v_project_id text;
  v_secret text;
  v_hint text;
  v_project_name text;
  v_linked_at timestamptz;
begin
  v_company := public.photon_admin_company_id();
  if v_company is null then
    return jsonb_build_object('ok', false, 'error', 'Only a company admin can connect Photon.');
  end if;

  v_project_id := trim(coalesce(p_project_id, ''));
  if v_project_id !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' then
    return jsonb_build_object('ok', false, 'error', 'Paste the Photon project id from that project''s settings.');
  end if;

  select * into existing from public.photon_connections where company_id = v_company;
  v_found := found;
  v_secret := trim(coalesce(p_project_secret, ''));
  if v_secret = '' then
    if v_found
      and existing.project_id = v_project_id
      and existing.project_secret <> '' then
      v_secret := existing.project_secret;
    else
      return jsonb_build_object('ok', false, 'error', 'Paste the Photon project secret from that project''s settings.');
    end if;
  end if;

  v_hint := trim(coalesce(p_secret_hint, ''));
  if v_hint = '' and v_found and trim(coalesce(p_project_secret, '')) = '' and existing.secret_hint <> '' then
    v_hint := existing.secret_hint;
  elsif v_hint = '' then
    v_hint := right(v_secret, 4);
  end if;
  v_project_name := trim(coalesce(p_project_name, ''));
  if v_project_name = '' and v_found and existing.project_id = v_project_id and existing.project_name <> '' then
    v_project_name := existing.project_name;
  end if;
  v_linked_at := case when v_found then coalesce(existing.linked_at, now()) else now() end;
  select companies.name into v_name from public.companies where id = v_company;

  insert into public.photon_connections (
    company_id, project_id, project_secret, project_name, secret_hint,
    linked, linked_at, linked_by, updated_at
  ) values (
    v_company, v_project_id, v_secret, v_project_name, v_hint,
    true, v_linked_at, '', now()
  )
  on conflict (company_id) do update
  set
    project_id = excluded.project_id,
    project_secret = excluded.project_secret,
    project_name = excluded.project_name,
    secret_hint = excluded.secret_hint,
    linked = true,
    linked_at = coalesce(public.photon_connections.linked_at, now()),
    updated_at = now();

  return jsonb_build_object(
    'ok', true,
    'linked', true,
    'companyName', coalesce(v_name, ''),
    'projectId', v_project_id,
    'projectName', v_project_name,
    'secretHint', v_hint
  );
end;
$$;

create or replace function public.photon_company_disconnect()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company uuid;
  v_name text;
begin
  v_company := public.photon_admin_company_id();
  if v_company is null then
    return jsonb_build_object('ok', false, 'error', 'Only a company admin can disconnect Photon.');
  end if;
  select companies.name into v_name from public.companies where id = v_company;
  insert into public.photon_connections (
    company_id, project_id, project_secret, project_name, secret_hint, linked, linked_at, linked_by, updated_at
  ) values (
    v_company, '', '', '', '', false, null, '', now()
  )
  on conflict (company_id) do update
  set
    project_id = '',
    project_secret = '',
    project_name = '',
    secret_hint = '',
    linked = false,
    linked_at = null,
    linked_by = '',
    updated_at = now();
  return jsonb_build_object('ok', true, 'linked', false, 'companyName', coalesce(v_name, ''));
end;
$$;

-- Signed-in teammate's office. The secret stays on the server send path.
create or replace function public.photon_outbound_config()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_company uuid;
  conn public.photon_connections%rowtype;
begin
  if auth.uid() is null then
    return jsonb_build_object('ok', true, 'configured', false, 'missing', true);
  end if;
  select profile.company_id into v_company
  from public.profiles profile
  where profile.id = auth.uid()
  limit 1;
  if v_company is null then
    return jsonb_build_object('ok', false, 'configured', false, 'error', 'Missing company.');
  end if;
  select * into conn
  from public.photon_connections
  where company_id = v_company
    and linked
    and project_id <> ''
    and project_secret <> '';
  if not found then
    return jsonb_build_object('ok', true, 'configured', false, 'missing', false);
  end if;
  return jsonb_build_object(
    'ok', true,
    'configured', true,
    'projectId', conn.project_id,
    'projectSecret', conn.project_secret,
    'projectName', coalesce(conn.project_name, '')
  );
end;
$$;

create or replace function public.photon_outbound_for_voice(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_company uuid;
  conn public.photon_connections%rowtype;
begin
  select agent.company_id into v_company
  from public.voice_agents agent
  where agent.webhook_token = trim(coalesce(p_token, ''))
    and agent.enabled
  limit 1;
  if v_company is null then
    return jsonb_build_object('ok', false, 'configured', false, 'error', 'Unknown voice agent.');
  end if;
  select * into conn
  from public.photon_connections
  where company_id = v_company
    and linked
    and project_id <> ''
    and project_secret <> '';
  if not found then
    return jsonb_build_object('ok', true, 'configured', false, 'missing', false);
  end if;
  return jsonb_build_object(
    'ok', true,
    'configured', true,
    'projectId', conn.project_id,
    'projectSecret', conn.project_secret,
    'projectName', coalesce(conn.project_name, '')
  );
end;
$$;

revoke all on function public.photon_admin_company_id() from public;
revoke all on function public.photon_company_status() from public;
revoke all on function public.photon_company_save(text, text, text, text) from public;
revoke all on function public.photon_company_disconnect() from public;
revoke all on function public.photon_outbound_config() from public;
revoke all on function public.photon_outbound_for_voice(text) from public;

grant execute on function public.photon_company_status() to authenticated;
grant execute on function public.photon_company_save(text, text, text, text) to authenticated;
grant execute on function public.photon_company_disconnect() to authenticated;
grant execute on function public.photon_outbound_config() to authenticated;
grant execute on function public.photon_outbound_for_voice(text) to anon, authenticated;

notify pgrst, 'reload schema';

-- ========== 20260930140000_website_chats.sql ==========
-- Website chat box. Visitors on a computer talk here; the thread shows in Inbox.
-- A phone opens Messages to the company main number instead. That number is companies.phone.

create table if not exists public.website_chats (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  visitor_token text not null unique,
  visitor_label text not null default 'Website visitor',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists website_chats_company_updated_idx
  on public.website_chats (company_id, updated_at desc);

create table if not exists public.website_chat_messages (
  id uuid primary key default gen_random_uuid(),
  chat_id uuid not null references public.website_chats (id) on delete cascade,
  company_id uuid not null references public.companies (id) on delete cascade,
  direction text not null check (direction in ('inbound', 'outbound')),
  body text not null,
  created_at timestamptz not null default now()
);

create index if not exists website_chat_messages_chat_idx
  on public.website_chat_messages (chat_id, created_at);

alter table public.website_chats enable row level security;
alter table public.website_chat_messages enable row level security;
revoke all on public.website_chats from public, anon, authenticated;
revoke all on public.website_chat_messages from public, anon, authenticated;

create or replace function public.website_chat_member_company()
returns uuid
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_company uuid;
begin
  if auth.uid() is null then
    return null;
  end if;
  select p.company_id into v_company from public.profiles p where p.id = auth.uid();
  return v_company;
end;
$$;

revoke all on function public.website_chat_member_company() from public, anon, authenticated;

create or replace function public.website_chat_lookup(p_slug text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company public.companies%rowtype;
begin
  select * into v_company
  from public.companies
  where lower(slug) = lower(trim(coalesce(p_slug, '')))
  limit 1;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'That office was not found.');
  end if;

  return jsonb_build_object(
    'ok', true,
    'companyName', v_company.name,
    'phone', coalesce(v_company.phone, '')
  );
end;
$$;

create or replace function public.website_chat_start(p_slug text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company public.companies%rowtype;
  v_token text;
  v_id uuid;
begin
  select * into v_company
  from public.companies
  where lower(slug) = lower(trim(coalesce(p_slug, '')))
  limit 1;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'That office was not found.');
  end if;

  v_token := encode(extensions.gen_random_bytes(24), 'hex');
  insert into public.website_chats (company_id, visitor_token)
  values (v_company.id, v_token)
  returning id into v_id;

  return jsonb_build_object(
    'ok', true,
    'token', v_token,
    'chatId', v_id,
    'companyName', v_company.name,
    'phone', coalesce(v_company.phone, '')
  );
end;
$$;

create or replace function public.website_chat_post(p_token text, p_body text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_chat public.website_chats%rowtype;
  v_body text;
  v_count integer;
  v_id uuid;
  v_at timestamptz;
begin
  v_body := trim(coalesce(p_body, ''));
  if v_body = '' then
    return jsonb_build_object('ok', false, 'error', 'Write a message first.');
  end if;
  if char_length(v_body) > 2000 then
    return jsonb_build_object('ok', false, 'error', 'That message is too long.');
  end if;

  select * into v_chat from public.website_chats where visitor_token = trim(coalesce(p_token, ''));
  if not found then
    return jsonb_build_object('ok', false, 'error', 'Start the chat again.');
  end if;

  select count(*) into v_count from public.website_chat_messages where chat_id = v_chat.id;
  if v_count >= 200 then
    return jsonb_build_object('ok', false, 'error', 'This chat is full. Start a new one.');
  end if;

  insert into public.website_chat_messages (chat_id, company_id, direction, body)
  values (v_chat.id, v_chat.company_id, 'inbound', v_body)
  returning id, created_at into v_id, v_at;

  update public.website_chats set updated_at = v_at where id = v_chat.id;

  return jsonb_build_object(
    'ok', true,
    'message', jsonb_build_object('id', v_id, 'direction', 'inbound', 'body', v_body, 'createdAt', v_at)
  );
end;
$$;

create or replace function public.website_chat_read(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_chat public.website_chats%rowtype;
  v_company_name text;
  v_phone text;
begin
  select * into v_chat from public.website_chats where visitor_token = trim(coalesce(p_token, ''));
  if not found then
    return jsonb_build_object('ok', false, 'error', 'Start the chat again.');
  end if;

  select c.name, coalesce(c.phone, '') into v_company_name, v_phone
  from public.companies c
  where c.id = v_chat.company_id;

  return jsonb_build_object(
    'ok', true,
    'companyName', coalesce(v_company_name, ''),
    'phone', coalesce(v_phone, ''),
    'messages', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', m.id,
          'direction', m.direction,
          'body', m.body,
          'createdAt', m.created_at
        )
        order by m.created_at
      )
      from public.website_chat_messages m
      where m.chat_id = v_chat.id
    ), '[]'::jsonb)
  );
end;
$$;

create or replace function public.website_chat_office_list()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company uuid;
begin
  v_company := public.website_chat_member_company();
  if v_company is null then
    return jsonb_build_object('ok', false, 'error', 'Sign in to see website chats.');
  end if;

  return jsonb_build_object(
    'ok', true,
    'chats', coalesce((
      select jsonb_agg(item order by (item->>'updatedAt') desc)
      from (
        select jsonb_build_object(
          'id', c.id,
          'label', c.visitor_label,
          'updatedAt', c.updated_at,
          'preview', coalesce((
            select left(regexp_replace(m.body, '\s+', ' ', 'g'), 72)
            from public.website_chat_messages m
            where m.chat_id = c.id
            order by m.created_at desc
            limit 1
          ), ''),
          'messages', coalesce((
            select jsonb_agg(
              jsonb_build_object(
                'id', m.id,
                'direction', m.direction,
                'body', m.body,
                'createdAt', m.created_at
              )
              order by m.created_at
            )
            from public.website_chat_messages m
            where m.chat_id = c.id
          ), '[]'::jsonb)
        ) as item
        from public.website_chats c
        where c.company_id = v_company
        order by c.updated_at desc
        limit 40
      ) listed
    ), '[]'::jsonb)
  );
end;
$$;

create or replace function public.website_chat_office_reply(p_chat_id uuid, p_body text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company uuid;
  v_chat public.website_chats%rowtype;
  v_body text;
  v_id uuid;
  v_at timestamptz;
begin
  v_company := public.website_chat_member_company();
  if v_company is null then
    return jsonb_build_object('ok', false, 'error', 'Sign in to reply.');
  end if;

  v_body := trim(coalesce(p_body, ''));
  if v_body = '' then
    return jsonb_build_object('ok', false, 'error', 'Write a reply first.');
  end if;
  if char_length(v_body) > 2000 then
    return jsonb_build_object('ok', false, 'error', 'That reply is too long.');
  end if;

  select * into v_chat from public.website_chats where id = p_chat_id and company_id = v_company;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'That chat is not in this office.');
  end if;

  insert into public.website_chat_messages (chat_id, company_id, direction, body)
  values (v_chat.id, v_chat.company_id, 'outbound', v_body)
  returning id, created_at into v_id, v_at;

  update public.website_chats set updated_at = v_at where id = v_chat.id;

  return jsonb_build_object(
    'ok', true,
    'message', jsonb_build_object('id', v_id, 'direction', 'outbound', 'body', v_body, 'createdAt', v_at)
  );
end;
$$;

revoke all on function public.website_chat_lookup(text) from public;
revoke all on function public.website_chat_start(text) from public;
revoke all on function public.website_chat_post(text, text) from public;
revoke all on function public.website_chat_read(text) from public;
revoke all on function public.website_chat_office_list() from public;
revoke all on function public.website_chat_office_reply(uuid, text) from public;

grant execute on function public.website_chat_lookup(text) to anon, authenticated;
grant execute on function public.website_chat_start(text) to anon, authenticated;
grant execute on function public.website_chat_post(text, text) to anon, authenticated;
grant execute on function public.website_chat_read(text) to anon, authenticated;
grant execute on function public.website_chat_office_list() to authenticated;
grant execute on function public.website_chat_office_reply(uuid, text) to authenticated;

notify pgrst, 'reload schema';

-- ========== 20260930140100_website_chat_token.sql ==========
-- Visitor tokens use pgcrypto in the extensions schema. search_path is public only.

create or replace function public.website_chat_start(p_slug text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company public.companies%rowtype;
  v_token text;
  v_id uuid;
begin
  select * into v_company
  from public.companies
  where lower(slug) = lower(trim(coalesce(p_slug, '')))
  limit 1;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'That office was not found.');
  end if;

  v_token := encode(extensions.gen_random_bytes(24), 'hex');
  insert into public.website_chats (company_id, visitor_token)
  values (v_company.id, v_token)
  returning id into v_id;

  return jsonb_build_object(
    'ok', true,
    'token', v_token,
    'chatId', v_id,
    'companyName', v_company.name,
    'phone', coalesce(v_company.phone, '')
  );
end;
$$;

revoke all on function public.website_chat_start(text) from public;
grant execute on function public.website_chat_start(text) to anon, authenticated;

-- ========== 20260930150000_website_chat_leads.sql ==========
-- A website chat collects a name, phone, and street, then opens an unassigned lead.
-- Company admins get a task. Assigning the lead later notifies that project manager.

alter table public.website_chats
  add column if not exists visitor_name text not null default '',
  add column if not exists visitor_phone text not null default '',
  add column if not exists visitor_street text not null default '',
  add column if not exists channel text not null default '',
  add column if not exists contact_id uuid,
  add column if not exists opportunity_id uuid,
  add column if not exists job_id uuid;

alter table public.website_chats drop constraint if exists website_chats_channel_check;
alter table public.website_chats
  add constraint website_chats_channel_check check (channel in ('', 'chat', 'text'));

create or replace function public.website_chat_read(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_chat public.website_chats%rowtype;
  v_company_name text;
  v_phone text;
begin
  select * into v_chat from public.website_chats where visitor_token = trim(coalesce(p_token, ''));
  if not found then
    return jsonb_build_object('ok', false, 'error', 'Start the chat again.');
  end if;

  select c.name, coalesce(c.phone, '') into v_company_name, v_phone
  from public.companies c
  where c.id = v_chat.company_id;

  return jsonb_build_object(
    'ok', true,
    'companyName', coalesce(v_company_name, ''),
    'phone', coalesce(v_phone, ''),
    'visitorName', v_chat.visitor_name,
    'visitorPhone', v_chat.visitor_phone,
    'visitorStreet', v_chat.visitor_street,
    'channel', v_chat.channel,
    'jobId', v_chat.job_id,
    'ready', v_chat.job_id is not null,
    'messages', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', m.id,
          'direction', m.direction,
          'body', m.body,
          'createdAt', m.created_at
        )
        order by m.created_at
      )
      from public.website_chat_messages m
      where m.chat_id = v_chat.id
    ), '[]'::jsonb)
  );
end;
$$;

create or replace function public.website_chat_office_list()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company uuid;
begin
  v_company := public.website_chat_member_company();
  if v_company is null then
    return jsonb_build_object('ok', false, 'error', 'Sign in to see website chats.');
  end if;

  return jsonb_build_object(
    'ok', true,
    'chats', coalesce((
      select jsonb_agg(item order by (item->>'updatedAt') desc)
      from (
        select jsonb_build_object(
          'id', c.id,
          'label', c.visitor_label,
          'updatedAt', c.updated_at,
          'preview', coalesce((
            select left(regexp_replace(m.body, '\s+', ' ', 'g'), 72)
            from public.website_chat_messages m
            where m.chat_id = c.id
            order by m.created_at desc
            limit 1
          ), ''),
          'jobId', c.job_id,
          'channel', c.channel,
          'messages', coalesce((
            select jsonb_agg(
              jsonb_build_object(
                'id', m.id,
                'direction', m.direction,
                'body', m.body,
                'createdAt', m.created_at
              )
              order by m.created_at
            )
            from public.website_chat_messages m
            where m.chat_id = c.id
          ), '[]'::jsonb)
        ) as item
        from public.website_chats c
        where c.company_id = v_company
        order by c.updated_at desc
        limit 40
      ) listed
    ), '[]'::jsonb)
  );
end;
$$;

create or replace function public.website_chat_intake(
  p_token text,
  p_name text,
  p_phone text,
  p_street text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_chat public.website_chats%rowtype;
  v_company public.companies%rowtype;
  v_name text;
  v_phone text;
  v_street text;
  v_phone_key text;
  v_contact public.contacts%rowtype;
  v_created_contact boolean := false;
  v_state text;
  v_code text;
  v_lead_name text;
  v_opp_id uuid;
  v_job_id uuid;
  v_at timestamptz;
  v_note text;
begin
  select * into v_chat from public.website_chats where visitor_token = trim(coalesce(p_token, ''));
  if not found then
    return jsonb_build_object('ok', false, 'error', 'Start the chat again.');
  end if;

  if v_chat.job_id is not null then
    return jsonb_build_object(
      'ok', true,
      'already', true,
      'jobId', v_chat.job_id,
      'opportunityId', v_chat.opportunity_id,
      'contactId', v_chat.contact_id,
      'channel', v_chat.channel,
      'visitorName', v_chat.visitor_name,
      'visitorPhone', v_chat.visitor_phone,
      'visitorStreet', v_chat.visitor_street
    );
  end if;

  v_name := regexp_replace(trim(coalesce(p_name, '')), '\s+', ' ', 'g');
  v_phone := trim(coalesce(p_phone, ''));
  v_street := regexp_replace(trim(coalesce(p_street, '')), '\s+', ' ', 'g');
  v_phone_key := public.voice_phone_key(v_phone);

  if char_length(v_name) < 2 or char_length(v_name) > 80 or v_name !~ '[A-Za-z]' then
    return jsonb_build_object('ok', false, 'error', 'Enter your name.');
  end if;
  if length(v_phone_key) < 10 then
    return jsonb_build_object('ok', false, 'error', 'Enter a phone number.');
  end if;
  if char_length(v_street) < 5 or char_length(v_street) > 160 then
    return jsonb_build_object('ok', false, 'error', 'Enter the street address.');
  end if;

  select * into v_company from public.companies where id = v_chat.company_id;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'That office was not found.');
  end if;

  select * into v_contact
  from public.contacts c
  where c.company_id = v_chat.company_id
    and public.voice_phone_key(c.phone) = v_phone_key
  limit 1;

  if not found then
    insert into public.contacts (
      company_id, name, title, email, phone, is_referral_partner
    ) values (
      v_chat.company_id, v_name, 'Homeowner', '', v_phone, false
    )
    returning * into v_contact;
    v_created_contact := true;
  end if;

  v_state := coalesce(nullif(trim(v_company.state), ''), 'TX');
  v_code := public.voice_next_job_code(v_chat.company_id, 'Website Chat');
  v_lead_name := v_name || ' — ' || v_street;
  v_note := 'Started in the website chat. ' || v_name || ', ' || v_phone || ', ' || v_street || '.';

  insert into public.opportunities (
    company_id, name, primary_contact_id, stage, value, location,
    project_type, market, delivery_method, estimator, owner_staff_id, originator_staff_id,
    win_probability, next_step, code, lead_source, source, street, city, state, postal_code, notes,
    workflow_status
  ) values (
    v_chat.company_id,
    v_lead_name,
    v_contact.id,
    'pursuing',
    0,
    v_street,
    'roofing',
    'residential',
    'fixed_price',
    '',
    null,
    null,
    20,
    'Assign this website lead.',
    v_code,
    'website',
    'website',
    v_street,
    '',
    v_state,
    '',
    v_note,
    'new_lead'
  )
  returning id into v_opp_id;

  insert into public.jobs (
    company_id, opportunity_id, name, primary_contact_id, status, contract_value,
    start_date, project_manager, location, owner_staff_id, code, description,
    street, city, state, postal_code, project_type, market, lead_source
  ) values (
    v_chat.company_id,
    v_opp_id,
    v_lead_name,
    v_contact.id,
    'precon',
    0,
    current_date,
    '',
    v_street,
    null,
    v_code,
    v_note,
    v_street,
    '',
    v_state,
    '',
    'roofing',
    'residential',
    'website'
  )
  returning id into v_job_id;

  update public.website_chats
  set
    visitor_name = v_name,
    visitor_phone = v_phone,
    visitor_street = v_street,
    visitor_label = v_name,
    contact_id = v_contact.id,
    opportunity_id = v_opp_id,
    job_id = v_job_id,
    updated_at = clock_timestamp()
  where id = v_chat.id;

  v_at := clock_timestamp();
  insert into public.website_chat_messages (chat_id, company_id, direction, body, created_at)
  values
    (v_chat.id, v_chat.company_id, 'outbound', 'What''s your name?', v_at),
    (v_chat.id, v_chat.company_id, 'inbound', v_name, v_at + interval '1 millisecond'),
    (v_chat.id, v_chat.company_id, 'outbound', 'What''s the best phone number to reach you?', v_at + interval '2 milliseconds'),
    (v_chat.id, v_chat.company_id, 'inbound', v_phone, v_at + interval '3 milliseconds'),
    (v_chat.id, v_chat.company_id, 'outbound', 'What''s the street address?', v_at + interval '4 milliseconds'),
    (v_chat.id, v_chat.company_id, 'inbound', v_street, v_at + interval '5 milliseconds'),
    (v_chat.id, v_chat.company_id, 'outbound', 'Thanks. You can keep talking here, or move this over to a text.', v_at + interval '6 milliseconds');

  insert into public.activities (company_id, entity_type, entity_id, type, body, author)
  values (
    v_chat.company_id,
    'job',
    v_job_id,
    'note',
    v_note || ' Waiting for a company admin to assign it.',
    'Website chat'
  );

  insert into public.tasks (company_id, title, due_at, related_type, related_id, assignee, notes)
  select
    v_chat.company_id,
    'New website conversation: ' || v_name,
    current_date,
    'job',
    v_job_id,
    m.name,
    v_name || ' · ' || v_phone || ' · ' || v_street || '. Assign this lead when you are ready.'
  from public.team_members m
  where m.company_id = v_chat.company_id
    and m.role = 'company_admin'
    and not m.locked
    and (
      not m.restricted
      or not exists (
        select 1
        from public.team_members open_admin
        where open_admin.company_id = v_chat.company_id
          and open_admin.role = 'company_admin'
          and not open_admin.locked
          and not open_admin.restricted
      )
    );

  return jsonb_build_object(
    'ok', true,
    'already', false,
    'jobId', v_job_id,
    'opportunityId', v_opp_id,
    'contactId', v_contact.id,
    'jobCode', v_code,
    'createdContact', v_created_contact,
    'visitorName', v_name,
    'visitorPhone', v_phone,
    'visitorStreet', v_street,
    'companyName', v_company.name,
    'companyEmail', coalesce(v_company.email, ''),
    'companyPhone', coalesce(v_company.phone, ''),
    'admins', coalesce((
      select jsonb_agg(jsonb_build_object('name', m.name, 'email', m.email))
      from public.team_members m
      where m.company_id = v_chat.company_id
        and m.role = 'company_admin'
        and not m.locked
        and (
          not m.restricted
          or not exists (
            select 1
            from public.team_members open_admin
            where open_admin.company_id = v_chat.company_id
              and open_admin.role = 'company_admin'
              and not open_admin.locked
              and not open_admin.restricted
          )
        )
    ), '[]'::jsonb)
  );
end;
$$;

create or replace function public.website_chat_choose(p_token text, p_channel text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_chat public.website_chats%rowtype;
  v_channel text;
  v_phone text;
  v_body text;
begin
  v_channel := lower(trim(coalesce(p_channel, '')));
  if v_channel not in ('chat', 'text') then
    return jsonb_build_object('ok', false, 'error', 'Pick chat or text.');
  end if;

  select * into v_chat from public.website_chats where visitor_token = trim(coalesce(p_token, ''));
  if not found then
    return jsonb_build_object('ok', false, 'error', 'Start the chat again.');
  end if;
  if v_chat.job_id is null then
    return jsonb_build_object('ok', false, 'error', 'Tell us your name, phone, and street first.');
  end if;

  if v_chat.channel = '' then
    v_body := case
      when v_channel = 'text' then 'Text me instead.'
      else 'I''ll keep talking here.'
    end;
    insert into public.website_chat_messages (chat_id, company_id, direction, body)
    values (v_chat.id, v_chat.company_id, 'inbound', v_body);
  end if;

  update public.website_chats
  set channel = v_channel, updated_at = clock_timestamp()
  where id = v_chat.id;

  select coalesce(phone, '') into v_phone from public.companies where id = v_chat.company_id;

  return jsonb_build_object(
    'ok', true,
    'channel', v_channel,
    'phone', coalesce(v_phone, ''),
    'visitorName', v_chat.visitor_name,
    'visitorStreet', v_chat.visitor_street
  );
end;
$$;

revoke all on function public.website_chat_read(text) from public;
revoke all on function public.website_chat_office_list() from public;
revoke all on function public.website_chat_intake(text, text, text, text) from public;
revoke all on function public.website_chat_choose(text, text) from public;

grant execute on function public.website_chat_read(text) to anon, authenticated;
grant execute on function public.website_chat_office_list() to authenticated;
grant execute on function public.website_chat_intake(text, text, text, text) to anon, authenticated;
grant execute on function public.website_chat_choose(text, text) to anon, authenticated;

notify pgrst, 'reload schema';

-- ========== 20261001140000_photon_company_webhooks.sql ==========
-- Each office gets its own inbound text webhook. The token in the URL
-- picks the company. A phone match cannot cross into another office.
-- Safe to re-run.

alter table public.photon_connections add column if not exists webhook_token text;
update public.photon_connections set webhook_token = coalesce(webhook_token, '') where webhook_token is null;
alter table public.photon_connections alter column webhook_token set default '';
alter table public.photon_connections alter column webhook_token set not null;

create unique index if not exists photon_connections_webhook_token_idx
  on public.photon_connections (webhook_token)
  where webhook_token <> '';

create or replace function public.photon_mint_webhook_token(p_company uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_token text;
begin
  if p_company is null then
    return '';
  end if;
  select webhook_token into v_token
  from public.photon_connections
  where company_id = p_company;
  if found and coalesce(v_token, '') <> '' then
    return v_token;
  end if;
  v_token := encode(extensions.gen_random_bytes(24), 'hex');
  insert into public.photon_connections (company_id, webhook_token)
  values (p_company, v_token)
  on conflict (company_id) do update
  set
    webhook_token = case
      when public.photon_connections.webhook_token <> '' then public.photon_connections.webhook_token
      else excluded.webhook_token
    end,
    updated_at = now()
  returning webhook_token into v_token;
  return coalesce(v_token, '');
end;
$$;

create or replace function public.photon_company_status()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company uuid;
  v_name text;
  conn public.photon_connections%rowtype;
  v_found boolean := false;
  v_token text;
begin
  v_company := public.photon_admin_company_id();
  if v_company is null then
    return jsonb_build_object('ok', false, 'error', 'Only a company admin can view Photon settings.');
  end if;
  select companies.name into v_name from public.companies where id = v_company;
  v_token := public.photon_mint_webhook_token(v_company);
  select * into conn from public.photon_connections where company_id = v_company;
  v_found := found;
  return jsonb_build_object(
    'ok', true,
    'linked', case when v_found then conn.linked and conn.project_id <> '' and conn.project_secret <> '' else false end,
    'companyName', coalesce(v_name, ''),
    'projectId', case when v_found then conn.project_id else '' end,
    'projectName', case when v_found then conn.project_name else '' end,
    'secretHint', case when v_found then conn.secret_hint else '' end,
    'linkedAt', case when v_found then conn.linked_at else null end,
    'webhookToken', coalesce(v_token, '')
  );
end;
$$;

create or replace function public.photon_inbound_company(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  conn public.photon_connections%rowtype;
begin
  if length(trim(coalesce(p_token, ''))) < 24 then
    return jsonb_build_object('ok', false, 'error', 'Unknown webhook.');
  end if;
  select * into conn
  from public.photon_connections
  where webhook_token = trim(p_token);
  if not found then
    return jsonb_build_object('ok', false, 'error', 'Unknown webhook.');
  end if;
  if not (conn.linked and conn.project_id <> '' and conn.project_secret <> '') then
    return jsonb_build_object('ok', false, 'error', 'Photon is not connected for this company.');
  end if;
  return jsonb_build_object('ok', true, 'companyId', conn.company_id);
end;
$$;

drop function if exists public.ingest_inbound_text(text, text, text, text, text);

create or replace function public.ingest_inbound_text(
  p_from text,
  p_body text,
  p_handle text default '',
  p_media_url text default '',
  p_sent_at text default null,
  p_company_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_digits text;
  v_contact public.contacts%rowtype;
  v_job public.jobs%rowtype;
  v_opp_id uuid;
  v_message public.messages%rowtype;
  v_author text;
  v_body text;
  v_created timestamptz;
  v_activity_type public.activity_type := 'call';
begin
  if p_company_id is null then
    return jsonb_build_object('ok', true, 'skipped', true, 'reason', 'missing_company');
  end if;

  v_digits := public.phone_last10(p_from);
  if length(v_digits) < 10 then
    return jsonb_build_object('ok', true, 'skipped', true, 'reason', 'bad_phone');
  end if;

  v_body := trim(coalesce(p_body, ''));
  if v_body = '' and trim(coalesce(p_media_url, '')) <> '' then
    v_body := '(photo or attachment)';
  end if;
  if v_body = '' then
    return jsonb_build_object('ok', true, 'skipped', true, 'reason', 'empty');
  end if;

  v_created := now();
  begin
    if coalesce(trim(p_sent_at), '') <> '' then
      v_created := p_sent_at::timestamptz;
    end if;
  exception
    when others then
      v_created := now();
  end;

  select c.*
  into v_contact
  from public.contacts c
  where c.company_id = p_company_id
    and public.phone_last10(c.phone) = v_digits
  order by (
    select max(j.start_date)
    from public.jobs j
    where j.company_id = c.company_id
      and j.deleted_at is null
      and (
        j.primary_contact_id = c.id
        or c.id = any (coalesce(j.related_contact_ids, '{}'::uuid[]))
        or exists (
          select 1 from public.opportunities o
          where o.id = j.opportunity_id and o.primary_contact_id = c.id
        )
      )
  ) desc nulls last
  limit 1;

  if not found then
    return jsonb_build_object('ok', true, 'skipped', true, 'reason', 'no_contact');
  end if;

  if coalesce(p_handle, '') <> '' then
    select * into v_message
    from public.messages
    where company_id = v_contact.company_id and handle = p_handle
    limit 1;
    if found then
      return jsonb_build_object('ok', true, 'duplicate', true, 'id', v_message.id);
    end if;
  end if;

  select j.*
  into v_job
  from public.jobs j
  where j.company_id = v_contact.company_id
    and j.deleted_at is null
    and (
      j.primary_contact_id = v_contact.id
      or v_contact.id = any (coalesce(j.related_contact_ids, '{}'::uuid[]))
      or exists (
        select 1 from public.opportunities o
        where o.id = j.opportunity_id and o.primary_contact_id = v_contact.id
      )
    )
  order by
    case j.status
      when 'in_progress' then 0
      when 'punch' then 1
      when 'precon' then 2
      when 'on_hold' then 3
      else 4
    end,
    j.start_date desc nulls last
  limit 1;

  if v_job.id is null then
    select o.id
    into v_opp_id
    from public.opportunities o
    where o.company_id = v_contact.company_id
      and o.primary_contact_id = v_contact.id
      and o.stage not in ('lost', 'unqualified')
    order by o.created_at desc
    limit 1;
  else
    v_opp_id := v_job.opportunity_id;
  end if;

  insert into public.messages (
    company_id,
    contact_id,
    job_id,
    opportunity_id,
    direction,
    phone,
    body,
    handle,
    status,
    media_url,
    created_at,
    created_by
  ) values (
    v_contact.company_id,
    v_contact.id,
    v_job.id,
    v_opp_id,
    'inbound',
    coalesce(nullif(trim(p_from), ''), v_contact.phone),
    v_body,
    coalesce(p_handle, ''),
    'received',
    coalesce(p_media_url, ''),
    v_created,
    v_contact.name
  )
  returning * into v_message;

  v_author := coalesce(nullif(trim(v_contact.name), ''), 'Homeowner');
  begin
    execute 'select $1::public.activity_type' into v_activity_type using 'text';
  exception
    when others then
      v_activity_type := 'call';
  end;

  if v_job.id is not null then
    insert into public.activities (
      company_id,
      entity_type,
      entity_id,
      type,
      body,
      author,
      created_at
    ) values (
      v_contact.company_id,
      'job',
      v_job.id,
      v_activity_type,
      format('%s texted:%s%s', v_author, chr(10), v_body),
      v_author,
      v_created
    );
  elsif v_opp_id is not null then
    insert into public.activities (
      company_id,
      entity_type,
      entity_id,
      type,
      body,
      author,
      created_at
    ) values (
      v_contact.company_id,
      'opportunity',
      v_opp_id,
      v_activity_type,
      format('%s texted:%s%s', v_author, chr(10), v_body),
      v_author,
      v_created
    );
  end if;

  return jsonb_build_object(
    'ok', true,
    'id', v_message.id,
    'jobId', v_message.job_id,
    'contactId', v_message.contact_id
  );
end;
$$;

revoke all on function public.photon_mint_webhook_token(uuid) from public;
revoke all on function public.photon_company_status() from public;
revoke all on function public.photon_inbound_company(text) from public;
revoke all on function public.ingest_inbound_text(text, text, text, text, text, uuid) from public;

grant execute on function public.photon_company_status() to authenticated;
grant execute on function public.photon_inbound_company(text) to anon, authenticated, service_role;
grant execute on function public.ingest_inbound_text(text, text, text, text, text, uuid) to anon, authenticated, service_role;

notify pgrst, 'reload schema';

-- ========== 20261001150000_imessage_addons.sql ==========
-- iMessage add-ons: keep the kind (effect, reaction, edit, unsend, poll, …)
-- beside the words, and rewrite the original row when Photon sends an edit or unsend.
-- Safe to re-run.

alter table public.messages add column if not exists imessage_kind text;
alter table public.messages add column if not exists imessage_detail text;
update public.messages set imessage_kind = coalesce(imessage_kind, '') where imessage_kind is null;
update public.messages set imessage_detail = coalesce(imessage_detail, '') where imessage_detail is null;
alter table public.messages alter column imessage_kind set default '';
alter table public.messages alter column imessage_detail set default '';
alter table public.messages alter column imessage_kind set not null;
alter table public.messages alter column imessage_detail set not null;

drop function if exists public.ingest_inbound_text(text, text, text, text, text, uuid);

create or replace function public.ingest_inbound_text(
  p_from text,
  p_body text,
  p_handle text default '',
  p_media_url text default '',
  p_sent_at text default null,
  p_company_id uuid default null,
  p_kind text default '',
  p_detail text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_digits text;
  v_contact public.contacts%rowtype;
  v_job public.jobs%rowtype;
  v_opp_id uuid;
  v_message public.messages%rowtype;
  v_author text;
  v_body text;
  v_created timestamptz;
  v_activity_type public.activity_type := 'call';
begin
  if p_company_id is null then
    return jsonb_build_object('ok', true, 'skipped', true, 'reason', 'missing_company');
  end if;

  v_digits := public.phone_last10(p_from);
  if length(v_digits) < 10 then
    return jsonb_build_object('ok', true, 'skipped', true, 'reason', 'bad_phone');
  end if;

  v_body := trim(coalesce(p_body, ''));
  if v_body = '' and trim(coalesce(p_media_url, '')) <> '' then
    v_body := '(photo or attachment)';
  end if;
  if v_body = '' then
    return jsonb_build_object('ok', true, 'skipped', true, 'reason', 'empty');
  end if;

  v_created := now();
  begin
    if coalesce(trim(p_sent_at), '') <> '' then
      v_created := p_sent_at::timestamptz;
    end if;
  exception
    when others then
      v_created := now();
  end;

  select c.*
  into v_contact
  from public.contacts c
  where c.company_id = p_company_id
    and public.phone_last10(c.phone) = v_digits
  order by (
    select max(j.start_date)
    from public.jobs j
    where j.company_id = c.company_id
      and j.deleted_at is null
      and (
        j.primary_contact_id = c.id
        or c.id = any (coalesce(j.related_contact_ids, '{}'::uuid[]))
        or exists (
          select 1 from public.opportunities o
          where o.id = j.opportunity_id and o.primary_contact_id = c.id
        )
      )
  ) desc nulls last
  limit 1;

  if not found then
    return jsonb_build_object('ok', true, 'skipped', true, 'reason', 'no_contact');
  end if;

  if coalesce(p_handle, '') <> '' then
    select * into v_message
    from public.messages
    where company_id = v_contact.company_id and handle = p_handle
    limit 1;
    if found then
      return jsonb_build_object('ok', true, 'duplicate', true, 'id', v_message.id);
    end if;
  end if;

  select j.*
  into v_job
  from public.jobs j
  where j.company_id = v_contact.company_id
    and j.deleted_at is null
    and (
      j.primary_contact_id = v_contact.id
      or v_contact.id = any (coalesce(j.related_contact_ids, '{}'::uuid[]))
      or exists (
        select 1 from public.opportunities o
        where o.id = j.opportunity_id and o.primary_contact_id = v_contact.id
      )
    )
  order by
    case j.status
      when 'in_progress' then 0
      when 'punch' then 1
      when 'precon' then 2
      when 'on_hold' then 3
      else 4
    end,
    j.start_date desc nulls last
  limit 1;

  if v_job.id is null then
    select o.id
    into v_opp_id
    from public.opportunities o
    where o.company_id = v_contact.company_id
      and o.primary_contact_id = v_contact.id
      and o.stage not in ('lost', 'unqualified')
    order by o.created_at desc
    limit 1;
  else
    v_opp_id := v_job.opportunity_id;
  end if;

  begin
    insert into public.messages (
      company_id,
      contact_id,
      job_id,
      opportunity_id,
      direction,
      phone,
      body,
      handle,
      status,
      media_url,
      imessage_kind,
      imessage_detail,
      created_at,
      created_by
    ) values (
      v_contact.company_id,
      v_contact.id,
      v_job.id,
      v_opp_id,
      'inbound',
      coalesce(nullif(trim(p_from), ''), v_contact.phone),
      v_body,
      coalesce(p_handle, ''),
      'received',
      coalesce(p_media_url, ''),
      coalesce(p_kind, ''),
      coalesce(p_detail, ''),
      v_created,
      v_contact.name
    )
    returning * into v_message;
  exception
    when unique_violation then
      select * into v_message
      from public.messages
      where company_id = v_contact.company_id
        and handle = coalesce(p_handle, '')
      limit 1;
      if found then
        return jsonb_build_object('ok', true, 'duplicate', true, 'id', v_message.id);
      end if;
      raise;
  end;

  v_author := coalesce(nullif(trim(v_contact.name), ''), 'Homeowner');
  begin
    execute 'select $1::public.activity_type' into v_activity_type using 'text';
  exception
    when others then
      v_activity_type := 'call';
  end;

  if v_job.id is not null then
    insert into public.activities (
      company_id,
      entity_type,
      entity_id,
      type,
      body,
      author,
      created_at
    ) values (
      v_contact.company_id,
      'job',
      v_job.id,
      v_activity_type,
      format('%s texted:%s%s', v_author, chr(10), v_body),
      v_author,
      v_created
    );
  elsif v_opp_id is not null then
    insert into public.activities (
      company_id,
      entity_type,
      entity_id,
      type,
      body,
      author,
      created_at
    ) values (
      v_contact.company_id,
      'opportunity',
      v_opp_id,
      v_activity_type,
      format('%s texted:%s%s', v_author, chr(10), v_body),
      v_author,
      v_created
    );
  end if;

  return jsonb_build_object(
    'ok', true,
    'id', v_message.id,
    'jobId', v_message.job_id,
    'contactId', v_message.contact_id
  );
end;
$$;

create or replace function public.apply_imessage_revision(
  p_company_id uuid,
  p_handle text,
  p_body text,
  p_kind text default '',
  p_detail text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_message public.messages%rowtype;
  v_body text;
  v_kind text;
begin
  if p_company_id is null or coalesce(trim(p_handle), '') = '' then
    return jsonb_build_object('ok', true, 'skipped', true, 'reason', 'not_found');
  end if;

  v_kind := coalesce(trim(p_kind), '');
  v_body := trim(coalesce(p_body, ''));
  if v_body = '' and v_kind = 'unsend' then
    v_body := 'Message unsent';
  end if;
  if v_body = '' then
    return jsonb_build_object('ok', true, 'skipped', true, 'reason', 'empty');
  end if;

  update public.messages
  set
    body = v_body,
    imessage_kind = case when v_kind <> '' then v_kind else imessage_kind end,
    imessage_detail = case when coalesce(trim(p_detail), '') <> '' then trim(p_detail) else imessage_detail end,
    status = case when v_kind = 'unsend' then 'unsent' else status end
  where company_id = p_company_id
    and handle = trim(p_handle)
  returning * into v_message;

  if not found then
    return jsonb_build_object('ok', true, 'skipped', true, 'reason', 'not_found');
  end if;

  return jsonb_build_object('ok', true, 'revised', true, 'id', v_message.id);
end;
$$;

revoke all on function public.ingest_inbound_text(text, text, text, text, text, uuid, text, text) from public;
revoke all on function public.apply_imessage_revision(uuid, text, text, text, text) from public;

grant execute on function public.ingest_inbound_text(text, text, text, text, text, uuid, text, text) to anon, authenticated, service_role;
grant execute on function public.apply_imessage_revision(uuid, text, text, text, text) to anon, authenticated, service_role;

notify pgrst, 'reload schema';

-- ========== 20261001160000_website_chat_owner.sql ==========
-- A person's website chat assigns the lead to that seat.
-- The office chat, with no person, stays unassigned.
-- Safe to re-run.

alter table public.website_chats add column if not exists owner_staff_id uuid;
alter table public.website_chats drop constraint if exists website_chats_owner_staff_id_fkey;
alter table public.website_chats
  add constraint website_chats_owner_staff_id_fkey
  foreign key (owner_staff_id) references public.team_members (id) on delete set null;

drop function if exists public.website_chat_start(text);

create or replace function public.website_chat_start(p_slug text, p_owner text default '')
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company public.companies%rowtype;
  v_token text;
  v_id uuid;
  v_owner uuid;
  v_owner_raw text;
begin
  select * into v_company
  from public.companies
  where lower(slug) = lower(trim(coalesce(p_slug, '')))
  limit 1;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'That office was not found.');
  end if;

  v_owner_raw := trim(coalesce(p_owner, ''));
  if v_owner_raw <> '' then
    if v_owner_raw !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      return jsonb_build_object('ok', false, 'error', 'That person is not on this office.');
    end if;
    select m.id into v_owner
    from public.team_members m
    where m.id = v_owner_raw::uuid
      and m.company_id = v_company.id
      and not m.locked;
    if v_owner is null then
      return jsonb_build_object('ok', false, 'error', 'That person is not on this office.');
    end if;
  end if;

  v_token := encode(extensions.gen_random_bytes(24), 'hex');
  insert into public.website_chats (company_id, visitor_token, owner_staff_id)
  values (v_company.id, v_token, v_owner)
  returning id into v_id;

  return jsonb_build_object(
    'ok', true,
    'token', v_token,
    'chatId', v_id,
    'companyName', v_company.name,
    'phone', coalesce(v_company.phone, '')
  );
end;
$$;

create or replace function public.website_chat_intake(
  p_token text,
  p_name text,
  p_phone text,
  p_street text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_chat public.website_chats%rowtype;
  v_company public.companies%rowtype;
  v_name text;
  v_phone text;
  v_street text;
  v_phone_key text;
  v_contact public.contacts%rowtype;
  v_created_contact boolean := false;
  v_state text;
  v_code text;
  v_lead_name text;
  v_opp_id uuid;
  v_job_id uuid;
  v_at timestamptz;
  v_note text;
  v_owner public.team_members%rowtype;
  v_assigned boolean := false;
begin
  select * into v_chat from public.website_chats where visitor_token = trim(coalesce(p_token, ''));
  if not found then
    return jsonb_build_object('ok', false, 'error', 'Start the chat again.');
  end if;

  if v_chat.job_id is not null then
    return jsonb_build_object(
      'ok', true,
      'already', true,
      'jobId', v_chat.job_id,
      'opportunityId', v_chat.opportunity_id,
      'contactId', v_chat.contact_id,
      'channel', v_chat.channel,
      'visitorName', v_chat.visitor_name,
      'visitorPhone', v_chat.visitor_phone,
      'visitorStreet', v_chat.visitor_street
    );
  end if;

  v_name := regexp_replace(trim(coalesce(p_name, '')), '\s+', ' ', 'g');
  v_phone := trim(coalesce(p_phone, ''));
  v_street := regexp_replace(trim(coalesce(p_street, '')), '\s+', ' ', 'g');
  v_phone_key := public.voice_phone_key(v_phone);

  if char_length(v_name) < 2 or char_length(v_name) > 80 or v_name !~ '[A-Za-z]' then
    return jsonb_build_object('ok', false, 'error', 'Enter your name.');
  end if;
  if length(v_phone_key) < 10 then
    return jsonb_build_object('ok', false, 'error', 'Enter a phone number.');
  end if;
  if char_length(v_street) < 5 or char_length(v_street) > 160 then
    return jsonb_build_object('ok', false, 'error', 'Enter the street address.');
  end if;

  select * into v_company from public.companies where id = v_chat.company_id;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'That office was not found.');
  end if;

  if v_chat.owner_staff_id is not null then
    select * into v_owner
    from public.team_members
    where id = v_chat.owner_staff_id
      and company_id = v_chat.company_id
      and not locked;
    v_assigned := found;
  end if;

  select * into v_contact
  from public.contacts c
  where c.company_id = v_chat.company_id
    and public.voice_phone_key(c.phone) = v_phone_key
  limit 1;

  if not found then
    insert into public.contacts (
      company_id, name, title, email, phone, is_referral_partner
    ) values (
      v_chat.company_id, v_name, 'Homeowner', '', v_phone, false
    )
    returning * into v_contact;
    v_created_contact := true;
  end if;

  v_state := coalesce(nullif(trim(v_company.state), ''), 'TX');
  v_code := public.voice_next_job_code(v_chat.company_id, 'Website Chat');
  v_lead_name := v_name || ' — ' || v_street;
  v_note := 'Started in the website chat. ' || v_name || ', ' || v_phone || ', ' || v_street || '.';
  if v_assigned then
    v_note := v_note || ' Assigned to ' || v_owner.name || '.';
  end if;

  insert into public.opportunities (
    company_id, name, primary_contact_id, stage, value, location,
    project_type, market, delivery_method, estimator, owner_staff_id, originator_staff_id,
    win_probability, next_step, code, lead_source, source, street, city, state, postal_code, notes,
    workflow_status
  ) values (
    v_chat.company_id,
    v_lead_name,
    v_contact.id,
    'pursuing',
    0,
    v_street,
    'roofing',
    'residential',
    'fixed_price',
    '',
    case when v_assigned then v_owner.id else null end,
    case when v_assigned then v_owner.id else null end,
    20,
    case when v_assigned then 'Call this website lead.' else 'Assign this website lead.' end,
    v_code,
    'website',
    'website',
    v_street,
    '',
    v_state,
    '',
    v_note,
    'new_lead'
  )
  returning id into v_opp_id;

  insert into public.jobs (
    company_id, opportunity_id, name, primary_contact_id, status, contract_value,
    start_date, project_manager, location, owner_staff_id, code, description,
    street, city, state, postal_code, project_type, market, lead_source
  ) values (
    v_chat.company_id,
    v_opp_id,
    v_lead_name,
    v_contact.id,
    'precon',
    0,
    current_date,
    case when v_assigned then v_owner.name else '' end,
    v_street,
    case when v_assigned then v_owner.id else null end,
    v_code,
    v_note,
    v_street,
    '',
    v_state,
    '',
    'roofing',
    'residential',
    'website'
  )
  returning id into v_job_id;

  update public.website_chats
  set
    visitor_name = v_name,
    visitor_phone = v_phone,
    visitor_street = v_street,
    visitor_label = v_name,
    contact_id = v_contact.id,
    opportunity_id = v_opp_id,
    job_id = v_job_id,
    updated_at = clock_timestamp()
  where id = v_chat.id;

  v_at := clock_timestamp();
  insert into public.website_chat_messages (chat_id, company_id, direction, body, created_at)
  values
    (v_chat.id, v_chat.company_id, 'outbound', 'What''s your name?', v_at),
    (v_chat.id, v_chat.company_id, 'inbound', v_name, v_at + interval '1 millisecond'),
    (v_chat.id, v_chat.company_id, 'outbound', 'What''s the best phone number to reach you?', v_at + interval '2 milliseconds'),
    (v_chat.id, v_chat.company_id, 'inbound', v_phone, v_at + interval '3 milliseconds'),
    (v_chat.id, v_chat.company_id, 'outbound', 'What''s the street address?', v_at + interval '4 milliseconds'),
    (v_chat.id, v_chat.company_id, 'inbound', v_street, v_at + interval '5 milliseconds'),
    (v_chat.id, v_chat.company_id, 'outbound', 'Thanks. You can keep talking here, or move this over to a text.', v_at + interval '6 milliseconds');

  insert into public.activities (company_id, entity_type, entity_id, type, body, author)
  values (
    v_chat.company_id,
    'job',
    v_job_id,
    'note',
    v_note || case when v_assigned then '' else ' Waiting for a company admin to assign it.' end,
    'Website chat'
  );

  if v_assigned then
    insert into public.tasks (company_id, title, due_at, related_type, related_id, assignee, notes)
    values (
      v_chat.company_id,
      'New website conversation: ' || v_name,
      current_date,
      'job',
      v_job_id,
      v_owner.name,
      v_name || ' · ' || v_phone || ' · ' || v_street || '. This lead is in your pipeline.'
    );
  else
    insert into public.tasks (company_id, title, due_at, related_type, related_id, assignee, notes)
    select
      v_chat.company_id,
      'New website conversation: ' || v_name,
      current_date,
      'job',
      v_job_id,
      m.name,
      v_name || ' · ' || v_phone || ' · ' || v_street || '. Assign this lead when you are ready.'
    from public.team_members m
    where m.company_id = v_chat.company_id
      and m.role = 'company_admin'
      and not m.locked
      and (
        not m.restricted
        or not exists (
          select 1
          from public.team_members open_admin
          where open_admin.company_id = v_chat.company_id
            and open_admin.role = 'company_admin'
            and not open_admin.locked
            and not open_admin.restricted
        )
      );
  end if;

  return jsonb_build_object(
    'ok', true,
    'already', false,
    'jobId', v_job_id,
    'opportunityId', v_opp_id,
    'contactId', v_contact.id,
    'jobCode', v_code,
    'createdContact', v_created_contact,
    'visitorName', v_name,
    'visitorPhone', v_phone,
    'visitorStreet', v_street,
    'companyName', v_company.name,
    'companyEmail', coalesce(v_company.email, ''),
    'companyPhone', coalesce(v_company.phone, ''),
    'ownerName', case when v_assigned then v_owner.name else '' end,
    'admins', case
      when v_assigned then jsonb_build_array(jsonb_build_object('name', v_owner.name, 'email', coalesce(v_owner.email, '')))
      else coalesce((
        select jsonb_agg(jsonb_build_object('name', m.name, 'email', m.email))
        from public.team_members m
        where m.company_id = v_chat.company_id
          and m.role = 'company_admin'
          and not m.locked
          and (
            not m.restricted
            or not exists (
              select 1
              from public.team_members open_admin
              where open_admin.company_id = v_chat.company_id
                and open_admin.role = 'company_admin'
                and not open_admin.locked
                and not open_admin.restricted
            )
          )
      ), '[]'::jsonb)
    end
  );
end;
$$;


revoke all on function public.website_chat_start(text, text) from public;
grant execute on function public.website_chat_start(text, text) to anon, authenticated;

notify pgrst, 'reload schema';

-- ========== 20261001170000_website_chat_owner_inbox.sql ==========
-- A personal website chat stays in that person's inbox.
-- The office chat, with no person, stays visible to the company.
-- Safe to re-run.

create or replace function public.website_chat_office_list()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company uuid;
  v_staff uuid;
begin
  v_company := public.website_chat_member_company();
  if v_company is null then
    return jsonb_build_object('ok', false, 'error', 'Sign in to see website chats.');
  end if;
  v_staff := public.current_staff_id();

  return jsonb_build_object(
    'ok', true,
    'chats', coalesce((
      select jsonb_agg(item order by (item->>'updatedAt') desc)
      from (
        select jsonb_build_object(
          'id', c.id,
          'label', c.visitor_label,
          'updatedAt', c.updated_at,
          'preview', coalesce((
            select left(regexp_replace(m.body, '\s+', ' ', 'g'), 72)
            from public.website_chat_messages m
            where m.chat_id = c.id
            order by m.created_at desc
            limit 1
          ), ''),
          'jobId', c.job_id,
          'channel', c.channel,
          'messages', coalesce((
            select jsonb_agg(
              jsonb_build_object(
                'id', m.id,
                'direction', m.direction,
                'body', m.body,
                'createdAt', m.created_at
              )
              order by m.created_at
            )
            from public.website_chat_messages m
            where m.chat_id = c.id
          ), '[]'::jsonb)
        ) as item
        from public.website_chats c
        where c.company_id = v_company
          and (c.owner_staff_id is null or c.owner_staff_id = v_staff)
        order by c.updated_at desc
        limit 40
      ) listed
    ), '[]'::jsonb)
  );
end;
$$;

create or replace function public.website_chat_office_reply(p_chat_id uuid, p_body text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company uuid;
  v_staff uuid;
  v_chat public.website_chats%rowtype;
  v_body text;
  v_id uuid;
  v_at timestamptz;
begin
  v_company := public.website_chat_member_company();
  if v_company is null then
    return jsonb_build_object('ok', false, 'error', 'Sign in to reply.');
  end if;
  v_staff := public.current_staff_id();

  v_body := trim(coalesce(p_body, ''));
  if v_body = '' then
    return jsonb_build_object('ok', false, 'error', 'Write a reply first.');
  end if;
  if char_length(v_body) > 2000 then
    return jsonb_build_object('ok', false, 'error', 'That reply is too long.');
  end if;

  select * into v_chat from public.website_chats where id = p_chat_id and company_id = v_company;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'That chat is not in this office.');
  end if;
  if v_chat.owner_staff_id is not null and v_chat.owner_staff_id is distinct from v_staff then
    return jsonb_build_object('ok', false, 'error', 'That chat belongs to someone else.');
  end if;

  insert into public.website_chat_messages (chat_id, company_id, direction, body)
  values (v_chat.id, v_chat.company_id, 'outbound', v_body)
  returning id, created_at into v_id, v_at;

  update public.website_chats set updated_at = v_at where id = v_chat.id;

  return jsonb_build_object(
    'ok', true,
    'message', jsonb_build_object('id', v_id, 'direction', 'outbound', 'body', v_body, 'createdAt', v_at)
  );
end;
$$;

revoke all on function public.website_chat_office_list() from public;
revoke all on function public.website_chat_office_reply(uuid, text) from public;
grant execute on function public.website_chat_office_list() to authenticated;
grant execute on function public.website_chat_office_reply(uuid, text) to authenticated;

notify pgrst, 'reload schema';

-- ========== 20260925120000_shared_estimate_files.sql ==========
-- Show estimate attachments on the homeowner share link.
-- The proposal payload includes file name, size, and storage location.
-- The estimate share token (or the second homeowner's token) can read those objects only.

create or replace function public.shared_estimate(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  est public.estimates%rowtype;
  company public.companies%rowtype;
  contact_name text;
  second_name text;
  customer_name text;
  work_market text;
  v_token text;
  v_role text;
  v_owner text;
begin
  if p_token is null or length(trim(p_token)) < 6 then
    return null;
  end if;
  v_token := trim(p_token);
  select * into est
  from public.estimates
  where share_token = v_token
     or (second_share_token <> '' and second_share_token = v_token)
  limit 1;
  if not found then
    return null;
  end if;

  if est.second_contact_id is not null
     and est.second_share_token <> ''
     and est.second_share_token = v_token
     and est.share_token is distinct from v_token then
    v_role := 'second';
  else
    v_role := 'primary';
  end if;

  if est.status = 'sent' then
    update public.estimates set status = 'viewed' where id = est.id;
    est.status := 'viewed';
  end if;

  if est.status in ('sent', 'viewed', 'accepted')
     and (est.owner_signed_at is null or coalesce(est.owner_signed_name, '') = '') then
    v_owner := coalesce(
      nullif(est.owner_signed_name, ''),
      (
        select tm.name
        from public.jobs j
        join public.team_members tm on tm.id = j.owner_staff_id
        where j.id = est.job_id
        limit 1
      ),
      (
        select tm.name
        from public.opportunities o
        join public.team_members tm on tm.id = o.owner_staff_id
        where o.id = est.opportunity_id
        limit 1
      ),
      (select c.name from public.companies c where c.id = est.company_id),
      'Contractor'
    );
    update public.estimates
    set
      owner_signed_at = coalesce(owner_signed_at, sent_at, now()),
      owner_signed_name = coalesce(nullif(owner_signed_name, ''), v_owner)
    where id = est.id
    returning * into est;
  end if;

  select * into company from public.companies where id = est.company_id;
  select name into contact_name from public.contacts where id = est.contact_id;
  select name into second_name from public.contacts where id = est.second_contact_id;
  customer_name := coalesce(contact_name, 'Homeowner');
  if second_name is not null and second_name <> '' and second_name is distinct from contact_name then
    customer_name := customer_name || ' and ' || second_name;
  end if;
  select coalesce(
    (select nullif(j.market, '') from public.jobs j where j.id = est.job_id),
    (select nullif(o.market, '') from public.opportunities o where o.id = est.opportunity_id),
    'residential'
  ) into work_market;
  return jsonb_build_object(
    'customer', customer_name,
    'primaryCustomer', coalesce(contact_name, 'Homeowner'),
    'secondCustomer', second_name,
    'viewerSigner', v_role,
    'market', work_market,
    'company', jsonb_build_object(
      'name', coalesce(company.name, ''),
      'slug', coalesce(company.slug, ''),
      'phone', coalesce(company.phone, ''),
      'email', coalesce(company.email, ''),
      'website', coalesce(company.website, ''),
      'street', coalesce(company.street, ''),
      'city', coalesce(company.city, ''),
      'state', coalesce(company.state, ''),
      'postalCode', coalesce(company.postal_code, ''),
      'licenseNumber', coalesce(company.license_number, ''),
      'logoUrl', coalesce(company.logo_url, ''),
      'paymentVenmo', coalesce(company.payment_venmo, ''),
      'paymentZelle', coalesce(company.payment_zelle, ''),
      'paymentCashapp', coalesce(company.payment_cashapp, ''),
      'paymentPaypal', coalesce(company.payment_paypal, ''),
      'paymentNote', coalesce(company.payment_note, '')
    ),
    'projectManager', public.document_project_manager(est.company_id, est.job_id, est.opportunity_id),
    'estimate', jsonb_build_object(
      'id', est.id,
      'number', est.number,
      'name', est.name,
      'clientId', est.client_id,
      'opportunityId', est.opportunity_id,
      'jobId', est.job_id,
      'contactId', est.contact_id,
      'secondContactId', est.second_contact_id,
      'status', est.status,
      'notes', coalesce(est.notes, ''),
      'validUntil', est.valid_until,
      'sentAt', est.sent_at,
      'acceptedAt', est.accepted_at,
      'secondAcceptedAt', est.second_accepted_at,
      'ownerSignedAt', est.owner_signed_at,
      'ownerSignedName', est.owner_signed_name,
      'createdAt', est.created_at,
      'taxRate', case when work_market = 'commercial' then est.tax_rate else 0 end,
      'discountKind', est.discount_kind,
      'discountValue', est.discount_value,
      'depositKind', est.deposit_kind,
      'depositValue', est.deposit_value,
      'marginPercent', coalesce(est.margin_percent, 0),
      'intro', est.intro,
      'terms', est.terms,
      'street', est.street,
      'city', est.city,
      'state', est.state,
      'postalCode', est.postal_code,
      'shareToken', est.share_token,
      'secondShareToken', est.second_share_token,
      'signatureName', coalesce(est.signature_name, ''),
      'signatureImage', coalesce(est.signature_image, ''),
      'secondSignatureName', coalesce(est.second_signature_name, ''),
      'secondSignatureImage', coalesce(est.second_signature_image, ''),
      'subtotalOverride', est.subtotal_override,
      'hideLinePrices', coalesce(est.hide_line_prices, false),
      'packageMode', coalesce(est.package_mode, ''),
      'selectedPackage', coalesce(est.selected_package, 'better')
    ),
    'lines', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', line.id,
        'estimateId', line.estimate_id,
        'catalogItemId', line.catalog_item_id,
        'title', line.title,
        'description', line.description,
        'quantity', line.quantity,
        'unit', line.unit,
        'unitCost', line.unit_cost,
        'sortOrder', line.sort_order,
        'groupName', line.group_name,
        'optional', line.optional,
        'selected', line.selected,
        'taxable', line.taxable,
        'package', coalesce(line.package, ''),
        'photoIds', coalesce(line.photo_ids, '{}'::uuid[]),
        'photos', (
          select coalesce(jsonb_agg(
            jsonb_build_object(
              'id', photo.id,
              'imageUrl', photo.image_url,
              'caption', coalesce(photo.caption, '')
            ) order by ord.ord
          ), '[]'::jsonb)
          from unnest(coalesce(line.photo_ids, '{}'::uuid[])) with ordinality as ord(id, ord)
          join public.job_photos photo on photo.id = ord.id
        )
      ) order by line.sort_order)
      from public.estimate_lines line
      where line.estimate_id = est.id
    ), '[]'::jsonb),
    'payments', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', payment.id,
        'invoiceId', payment.invoice_id,
        'jobId', payment.job_id,
        'estimateId', payment.estimate_id,
        'amount', payment.amount,
        'method', payment.method,
        'paidAt', payment.paid_at,
        'reference', payment.reference,
        'postingStatus', payment.posting_status
      ) order by payment.paid_at)
      from public.payments payment
      where payment.estimate_id = est.id
        and payment.posting_status in ('pending', 'posted')
    ), '[]'::jsonb),
    'files', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', attachment.id,
        'name', attachment.name,
        'mimeType', coalesce(attachment.mime_type, ''),
        'sizeBytes', coalesce(attachment.size_bytes, 0),
        'url', coalesce(attachment.url, ''),
        'storagePath', coalesce(attachment.storage_path, ''),
        'createdAt', attachment.created_at
      ) order by attachment.created_at)
      from public.estimate_files attachment
      where attachment.estimate_id = est.id
        and attachment.company_id = est.company_id
    ), '[]'::jsonb)
  );
end;
$$;


revoke all on function public.shared_estimate(text) from public;
grant execute on function public.shared_estimate(text) to anon, authenticated;

create or replace function public.storage_share_access(p_token text, p_path text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  token text := trim(coalesce(p_token, ''));
  path text := trim(both '/' from coalesce(p_path, ''));
  parts text[];
  company_id uuid;
  kind text;
  job_id uuid;
  path_job text;
  file_name text;
  kindless text;
  ok boolean := false;
begin
  if length(token) < 6 or path = '' or position('..' in path) > 0 then
    return false;
  end if;

  parts := string_to_array(path, '/');
  if array_length(parts, 1) < 3 then
    return false;
  end if;

  -- Canonical: {companyId}/{kind}/…
  if parts[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' then
    company_id := parts[1]::uuid;
    kind := parts[2];
    path_job := parts[3];
  -- Legacy: {kind}/{companyId}/…
  elsif parts[2] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' then
    kind := parts[1];
    company_id := parts[2]::uuid;
    path_job := parts[3];
  else
    return false;
  end if;

  if kind = 'company-assets' then
    return true;
  end if;

  -- Estimate share (including the second homeowner link) unlocks that estimate's attachments only.
  if kind = 'estimate-files' then
    if array_length(parts, 1) < 4 then
      return false;
    end if;
    if parts[3] !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' then
      return false;
    end if;
    file_name := parts[array_length(parts, 1)];
    if file_name is null or file_name = '' then
      return false;
    end if;
    kindless := company_id::text || '/' || array_to_string(parts[3:array_length(parts, 1)], '/');
    select true into ok
    from public.estimate_files attachment
    join public.estimates estimate on estimate.id = attachment.estimate_id
    where estimate.company_id = company_id
      and estimate.id = parts[3]::uuid
      and (
        estimate.share_token = token
        or coalesce(estimate.second_share_token, '') = token
      )
      and (
        trim(both '/' from coalesce(attachment.storage_path, '')) = path
        or trim(both '/' from coalesce(attachment.storage_path, '')) = kindless
        or right(
          trim(both '/' from coalesce(attachment.storage_path, '')),
          length(parts[3] || '/' || file_name)
        ) = parts[3] || '/' || file_name
      )
    limit 1;
    return coalesce(ok, false);
  end if;

  if kind not in ('job-files', 'job-photos') then
    return false;
  end if;

  -- Explicit file share: exact storage path.
  select true into ok
  from public.job_files f
  where f.share_token = token
    and f.storage_path = path
  limit 1;
  if coalesce(ok, false) then
    return true;
  end if;

  -- Document share: estimate / invoice / page token unlocks that job's photos & files.
  select e.job_id into job_id
  from public.estimates e
  where e.company_id = company_id
    and (
      e.share_token = token
      or coalesce(e.second_share_token, '') = token
    )
  limit 1;

  if job_id is null then
    select i.job_id into job_id
    from public.invoices i
    where i.company_id = company_id
      and i.share_token = token
    limit 1;
  end if;

  if job_id is null then
    select r.job_id into job_id
    from public.photo_reports r
    where r.company_id = company_id
      and r.share_token = token
    limit 1;
  end if;

  if job_id is null then
    return false;
  end if;

  if path_job = job_id::text then
    return true;
  end if;

  if kind = 'job-photos' then
    file_name := parts[array_length(parts, 1)];
    kindless := company_id::text || '/' || array_to_string(parts[3:array_length(parts, 1)], '/');
    select true into ok
    from public.job_photos p
    where p.job_id = job_id
      and p.deleted_at is null
      and (
        coalesce(p.storage_path, '') = path
        or coalesce(p.storage_path, '') = kindless
        or coalesce(p.image_url, '') ilike '%' || file_name || '%'
      )
    limit 1;
    return coalesce(ok, false);
  end if;

  return false;
end;
$$;

revoke all on function public.storage_share_access(text, text) from public;
grant execute on function public.storage_share_access(text, text) to anon, authenticated;

-- ========== 20260930120000_qbwc_job_bill_chart_accounts.sql ==========
-- Job expenses are vendor bills on Customer:Job, posted to the numbered chart
-- accounts (Construction Materials Costs, Subcontractors Expense, …). They must
-- not land on stray expense accounts such as "Job materials" or "Subcontractors".
--
-- Account names stay in sync with src/lib/qbwc/accounts.ts.

alter table public.qbwc_sessions
  add column if not exists resolved_account_list_id text not null default '';

create or replace function public.qbwc_expense_payload(p_expense uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  exp public.expenses%rowtype;
  job public.jobs%rowtype;
  company public.companies%rowtype;
  conn public.qbwc_connectors%rowtype;
  v_customer text;
  v_phone text;
  v_account text;
  v_account_number text;
  v_pay text;
  v_pay_account text;
  v_has_job boolean;
  v_job_code text;
  v_replace text;
  v_replace_kind text;
begin
  select * into exp from public.expenses where id = p_expense;
  if not found then
    return null;
  end if;
  select * into job from public.jobs where id = exp.job_id;
  select * into company from public.companies where id = exp.company_id;
  select * into conn from public.qbwc_connectors where company_id = exp.company_id;

  v_has_job := job.id is not null;
  v_job_code := case
    when not v_has_job then ''
    else coalesce(nullif(trim(job.code), ''), nullif(trim(job.name), ''), 'Job')
  end;

  v_account := case exp.account
    when 'materials' then 'Construction Materials Costs'
    when 'subcontractors' then 'Subcontractors Expense'
    when 'equipment_rental' then 'Equipment Rental for Jobs'
    when 'dumpsters' then 'Other Construction Costs'
    when 'permits' then 'Business Licenses and Permits'
    when 'labor' then 'Payroll Expenses'
    when 'fuel' then 'Auto and Truck Expenses'
    when 'office' then 'Office Supplies'
    when 'insurance' then 'Insurance Expense'
    else 'Other Construction Costs'
  end;
  v_account_number := case exp.account
    when 'materials' then '50400'
    when 'subcontractors' then '53600'
    when 'equipment_rental' then '50800'
    when 'dumpsters' then '51900'
    when 'permits' then '61000'
    when 'labor' then '66000'
    when 'fuel' then '60100'
    when 'office' then '64900'
    when 'insurance' then '63300'
    else '51900'
  end;
  v_pay := case when exp.method = 'credit_card' then 'credit_card' else 'bill' end;
  v_pay_account := case
    when v_pay = 'credit_card' then coalesce(nullif(trim(conn.cc_account_name), ''), 'Credit Card')
    else 'Accounts Payable'
  end;
  v_replace := case
    when v_pay = 'bill' and coalesce(exp.qb_txn_id, '') <> ''
      and coalesce(exp.qb_txn_kind, '') in ('', 'check', 'bill')
    then exp.qb_txn_id
    else ''
  end;
  v_replace_kind := case
    when v_replace = '' then ''
    when exp.qb_txn_kind = 'bill' then 'bill'
    else 'check'
  end;

  if v_has_job then
    v_customer := coalesce(
      (select name from public.clients where id = (
        select client_id from public.invoices where job_id = job.id and client_id is not null limit 1
      )),
      (select name from public.contacts where id = job.primary_contact_id),
      (select c.name
         from public.opportunities o
         join public.contacts c on c.id = o.primary_contact_id
        where o.id = job.opportunity_id),
      (select name from public.clients where id = (
        select client_id from public.opportunities where id = job.opportunity_id
      )),
      'Homeowner'
    );
  else
    v_customer := '';
  end if;
  v_phone := coalesce(
    (select phone from public.contacts where id = job.primary_contact_id),
    company.phone,
    ''
  );

  return jsonb_build_object(
    'kind', 'expense',
    'expenseId', exp.id,
    'number', exp.number,
    'invoiceNumber', coalesce(exp.invoice_number, ''),
    'vendor', exp.vendor,
    'accountName', v_account,
    'accountNumber', v_account_number,
    'amount', exp.amount,
    'payWith', v_pay,
    'txnDate', exp.incurred_at,
    'memo', coalesce(exp.memo, ''),
    'payAccount', v_pay_account,
    'customerName', v_customer,
    'jobId', job.id,
    'jobCode', v_job_code,
    'jobName', coalesce(job.name, ''),
    'street', coalesce(job.street, ''),
    'city', coalesce(job.city, ''),
    'state', coalesce(job.state, ''),
    'postalCode', coalesce(job.postal_code, ''),
    'phone', coalesce(v_phone, ''),
    'hasJob', v_has_job,
    'replaceTxnId', v_replace,
    'replaceTxnKind', v_replace_kind
  );
end;
$$;

create or replace function public.qbwc_next_work(p_ticket uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  sess public.qbwc_sessions%rowtype;
  conn public.qbwc_connectors%rowtype;
  v_invoice uuid;
  v_expense uuid;
  v_payment uuid;
  v_payload jsonb;
  v_stale boolean;
begin
  select * into sess from public.qbwc_sessions where ticket = p_ticket;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'ticket');
  end if;

  if sess.vendor_sync
     and sess.invoice_id is null
     and sess.expense_id is null
     and sess.payment_id is null then
    return jsonb_build_object(
      'ok', true,
      'done', false,
      'ticket', sess.ticket,
      'step', 'vendor_list_query',
      'work', jsonb_build_object(
        'kind', 'vendor_sync',
        'iteratorId', coalesce(sess.vendor_iterator_id, '')
      )
    );
  end if;

  if sess.invoice_id is null and sess.expense_id is null and sess.payment_id is null then
    select * into conn from public.qbwc_connectors where company_id = sess.company_id;
    v_stale := conn.company_id is not null and (
      coalesce(conn.vendor_sync_requested, true)
      or conn.vendors_synced_at is null
      or conn.vendors_synced_at < now() - interval '20 hours'
    );
    if v_stale then
      update public.qbwc_sessions
      set vendor_sync = true, vendor_iterator_id = '', vendor_sync_started_at = now(),
          step = 'vendor_list_query', last_error = '',
          resolved_customer = '', resolved_customer_list_id = '', resolved_job_list_id = '',
          resolved_account_list_id = '',
          updated_at = now()
      where ticket = p_ticket
      returning * into sess;
      return jsonb_build_object(
        'ok', true,
        'done', false,
        'ticket', sess.ticket,
        'step', 'vendor_list_query',
        'work', jsonb_build_object('kind', 'vendor_sync', 'iteratorId', '')
      );
    end if;

    v_invoice := public.qbwc_pick_invoice(sess.company_id);
    if v_invoice is not null then
      update public.qbwc_sessions
      set invoice_id = v_invoice, expense_id = null, payment_id = null,
          step = 'customer_query', last_error = '',
          resolved_customer = '', resolved_customer_list_id = '', resolved_job_list_id = '',
          resolved_account_list_id = '',
          updated_at = now()
      where ticket = p_ticket
      returning * into sess;
    else
      v_expense := public.qbwc_pick_expense(sess.company_id);
      if v_expense is not null then
        update public.qbwc_sessions
        set expense_id = v_expense, invoice_id = null, payment_id = null,
            step = 'vendor_query', last_error = '',
            resolved_customer = '', resolved_customer_list_id = '', resolved_job_list_id = '',
            resolved_account_list_id = '',
            updated_at = now()
        where ticket = p_ticket
        returning * into sess;
      else
        v_payment := public.qbwc_pick_payment(sess.company_id);
        if v_payment is not null then
          update public.qbwc_sessions
          set payment_id = v_payment, invoice_id = null, expense_id = null,
              step = 'customer_query', last_error = '',
              resolved_customer = '', resolved_customer_list_id = '', resolved_job_list_id = '',
              resolved_account_list_id = '',
              updated_at = now()
          where ticket = p_ticket
          returning * into sess;
        else
          return jsonb_build_object('ok', true, 'done', true);
        end if;
      end if;
    end if;
  end if;

  if sess.invoice_id is not null then
    v_payload := public.qbwc_invoice_payload(sess.invoice_id);
  elsif sess.expense_id is not null then
    v_payload := public.qbwc_expense_payload(sess.expense_id);
  else
    v_payload := public.qbwc_payment_payload(sess.payment_id);
  end if;

  if v_payload is null then
    update public.qbwc_sessions
    set invoice_id = null, expense_id = null, payment_id = null,
        step = 'customer_query',
        resolved_customer = '', resolved_customer_list_id = '', resolved_job_list_id = '',
        resolved_account_list_id = '',
        updated_at = now()
    where ticket = p_ticket;
    return jsonb_build_object('ok', true, 'done', true);
  end if;

  if coalesce(sess.resolved_customer, '') <> '' then
    v_payload := jsonb_set(v_payload, '{customerName}', to_jsonb(sess.resolved_customer));
  end if;
  if coalesce(sess.resolved_customer_list_id, '') <> '' then
    v_payload := v_payload || jsonb_build_object('customerListId', sess.resolved_customer_list_id);
  end if;
  if coalesce(sess.resolved_job_list_id, '') <> '' then
    v_payload := v_payload || jsonb_build_object('jobListId', sess.resolved_job_list_id);
  end if;
  if coalesce(sess.resolved_account_list_id, '') <> '' then
    v_payload := v_payload || jsonb_build_object('accountListId', sess.resolved_account_list_id);
  end if;

  return jsonb_build_object(
    'ok', true,
    'done', false,
    'ticket', sess.ticket,
    'step', sess.step,
    'work', v_payload
  );
end;
$$;

drop function if exists public.qbwc_apply_response(uuid, text, text, text, text);
drop function if exists public.qbwc_apply_response(uuid, text, text, text, text, text, text, text);

create or replace function public.qbwc_apply_response(
  p_ticket uuid,
  p_action text,
  p_next_step text default '',
  p_txn_id text default '',
  p_error text default '',
  p_customer_name text default '',
  p_customer_list_id text default '',
  p_job_list_id text default '',
  p_account_list_id text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  sess public.qbwc_sessions%rowtype;
begin
  select * into sess from public.qbwc_sessions where ticket = p_ticket;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'ticket');
  end if;

  if p_action = 'next' and coalesce(p_next_step, '') <> '' then
    update public.qbwc_sessions
    set step = p_next_step,
        last_error = '',
        resolved_customer = case
          when coalesce(p_customer_name, '') <> '' then p_customer_name
          else resolved_customer
        end,
        resolved_customer_list_id = case
          when coalesce(p_customer_list_id, '') <> '' then p_customer_list_id
          else resolved_customer_list_id
        end,
        resolved_job_list_id = case
          when coalesce(p_job_list_id, '') <> '' then p_job_list_id
          else resolved_job_list_id
        end,
        resolved_account_list_id = case
          when coalesce(p_account_list_id, '') <> '' then p_account_list_id
          else resolved_account_list_id
        end,
        updated_at = now()
    where ticket = p_ticket;
    return jsonb_build_object('ok', true);
  end if;

  if p_action = 'complete' then
    if sess.invoice_id is not null then
      update public.invoices
      set qb_status = 'entered', qb_txn_id = coalesce(p_txn_id, '')
      where id = sess.invoice_id;
    elsif sess.expense_id is not null then
      update public.expenses
      set qb_status = 'entered',
          qb_txn_id = coalesce(p_txn_id, ''),
          qb_txn_kind = case
            when method = 'credit_card' then 'credit_card'
            else 'bill'
          end
      where id = sess.expense_id;
    elsif sess.payment_id is not null then
      update public.payments
      set qb_status = 'entered', qb_txn_id = coalesce(p_txn_id, '')
      where id = sess.payment_id;
    else
      return jsonb_build_object('ok', false, 'reason', 'action');
    end if;
    update public.qbwc_sessions
    set invoice_id = null, expense_id = null, payment_id = null,
        step = 'customer_query', last_error = '',
        resolved_customer = '', resolved_customer_list_id = '', resolved_job_list_id = '',
        resolved_account_list_id = '',
        updated_at = now()
    where ticket = p_ticket;
    update public.qbwc_connectors
    set last_error = '', updated_at = now()
    where company_id = sess.company_id;
    return jsonb_build_object('ok', true);
  end if;

  if p_action = 'fail' then
    if sess.invoice_id is not null then
      update public.invoices set qb_status = 'error' where id = sess.invoice_id;
    end if;
    if sess.expense_id is not null then
      update public.expenses
      set qb_status = case
            when coalesce(p_txn_id, '') <> '' then 'queued'
            else 'error'
          end,
          qb_txn_id = case
            when coalesce(p_txn_id, '') <> '' then p_txn_id
            else qb_txn_id
          end,
          qb_txn_kind = case
            when coalesce(p_txn_id, '') <> '' then
              case when method = 'credit_card' then 'credit_card' else 'bill' end
            else qb_txn_kind
          end
      where id = sess.expense_id;
    end if;
    if sess.payment_id is not null then
      update public.payments set qb_status = 'error' where id = sess.payment_id;
    end if;
    update public.qbwc_sessions
    set last_error = coalesce(p_error, 'QuickBooks rejected the request'),
        invoice_id = null, expense_id = null, payment_id = null,
        step = 'customer_query',
        resolved_customer = '', resolved_customer_list_id = '', resolved_job_list_id = '',
        resolved_account_list_id = '',
        updated_at = now()
    where ticket = p_ticket;
    update public.qbwc_connectors
    set last_error = coalesce(p_error, 'QuickBooks rejected the request'), updated_at = now()
    where company_id = sess.company_id;
    return jsonb_build_object('ok', true);
  end if;

  return jsonb_build_object('ok', false, 'reason', 'action');
end;
$$;

revoke all on function public.qbwc_apply_response(uuid, text, text, text, text, text, text, text, text) from public;
grant execute on function public.qbwc_apply_response(uuid, text, text, text, text, text, text, text, text) to anon, authenticated;

-- Job bills already in A/P were filed on a chart account without Customer:Job.
-- Queue them so the connector voids the bill and posts it on the job.
update public.expenses
set qb_status = 'queued'
where job_id is not null
  and method is distinct from 'credit_card'
  and qb_status = 'entered'
  and coalesce(qb_txn_id, '') <> '';

-- ========== 20260930160000_job_projected_margin.sql ==========
-- Optional average margin on a job. When set, projected profit is this percent of
-- projected income instead of estimate line costs and forecasted expenses.

alter table public.jobs
  add column if not exists projected_margin_percent numeric(8, 2);

alter table public.jobs drop constraint if exists jobs_projected_margin_percent_check;
alter table public.jobs
  add constraint jobs_projected_margin_percent_check
  check (
    projected_margin_percent is null
    or (projected_margin_percent >= -100 and projected_margin_percent <= 100)
  );

comment on column public.jobs.projected_margin_percent is
  'When set, job projected profit uses this net margin percent of projected income.';

-- ========== 20261001140000_job_trades.sql ==========
-- Trades involved on a job: fencing, roofing, gutters, siding, flooring, other.

alter table public.jobs
  add column if not exists trades text[] not null default '{}';

notify pgrst, 'reload schema';

-- ========== 20261001120000_automation_lead_triggers.sql ==========
-- New lead, assignment, and appointment automations.
-- Office actions queue immediately. Website chat, missed calls, and other
-- server-side leads are picked up by the hourly automations cron.

insert into public.automation_templates (
  slug, name, description, trigger_kind, trigger_config, conditions, actions,
  requires_confirmation, once_per_job, sort_order
) values
(
  'call-new-lead',
  'Call a new lead',
  'When a lead is opened — in the office, from the website, or from a missed call — add a call task.',
  'lead_created',
  '{}'::jsonb,
  '[]'::jsonb,
  '[{"id":"t1","kind":"create_task","title":"Call {{contactName}} about {{jobCode}}","dueInDays":0}]'::jsonb,
  false,
  true,
  60
),
(
  'lead-assigned',
  'Text the owner when a lead is assigned',
  'When a lead moves to someone, text that job owner.',
  'lead_assigned',
  '{}'::jsonb,
  '[]'::jsonb,
  '[{"id":"t1","kind":"notify_staff","to":"rep","body":"{{jobCode}} {{contactName}} is on your book. {{jobCity}}"}]'::jsonb,
  false,
  true,
  70
),
(
  'appointment-booked',
  'Confirm when an appointment is booked',
  'When a visit is put on the calendar, text the customer that it is set.',
  'appointment_scheduled',
  '{}'::jsonb,
  '[]'::jsonb,
  '[{"id":"t1","kind":"send_sms","to":"customer","body":"Hi {{contactName}}, this is {{staffName}} with {{companyName}}. You are on the calendar for {{jobName}}. Text us if you need to move it."}]'::jsonb,
  true,
  false,
  80
),
(
  'lead-next-day',
  'Follow up the day after a new lead',
  'One day after a lead is opened, text the customer and add a call task.',
  'lead_created_after_days',
  '{"days":1}'::jsonb,
  '[]'::jsonb,
  '[{"id":"t1","kind":"send_sms","to":"customer","body":"Hi {{contactName}}, this is {{staffName}} with {{companyName}}. Wanted to make sure we got you the info on {{jobName}}. Call or text {{companyPhone}}."},{"id":"t2","kind":"create_task","title":"Follow up with {{contactName}} on {{jobCode}}","dueInDays":0}]'::jsonb,
  true,
  true,
  90
)
on conflict (slug) do update set
  name = excluded.name,
  description = excluded.description,
  trigger_kind = excluded.trigger_kind,
  trigger_config = excluded.trigger_config,
  conditions = excluded.conditions,
  actions = excluded.actions,
  requires_confirmation = excluded.requires_confirmation,
  once_per_job = excluded.once_per_job,
  sort_order = excluded.sort_order;

create or replace function public.automation_inbound_matches()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (
      select jsonb_agg(item)
      from (
        select jsonb_build_object(
          'automation', to_jsonb(a),
          'company_id', o.company_id,
          'job_id', j.id,
          'event_id', '',
          'due_at', case
            when a.trigger_kind = 'lead_created_after_days'
              then o.created_at + make_interval(days => greatest(coalesce((a.trigger_config->>'days')::int, 1), 1))
            else now()
          end,
          'opportunity_id', o.id,
          'opportunity_stage', coalesce(o.stage::text, ''),
          'opportunity_lead_source', coalesce(o.lead_source, ''),
          'contact_phone', coalesce(c.phone, ''),
          'contact_email', coalesce(c.email, ''),
          'contact_name', coalesce(c.name, ''),
          'owner_phone', coalesce(tm.phone, ''),
          'owner_email', coalesce(tm.email, ''),
          'owner_name', coalesce(tm.name, ''),
          'owner_staff_id', coalesce(j.owner_staff_id::text, o.owner_staff_id::text, ''),
          'job_name', coalesce(j.name, o.name, ''),
          'job_code', coalesce(j.code, ''),
          'job_city', coalesce(nullif(j.city, ''), o.city, ''),
          'job_state', coalesce(nullif(j.state, ''), o.state, ''),
          'job_status', coalesce(j.status::text, ''),
          'job_project_type', coalesce(j.project_type::text, o.project_type::text, ''),
          'job_market', coalesce(nullif(j.market, ''), o.market, ''),
          'job_lead_source', coalesce(nullif(j.lead_source, ''), o.lead_source, ''),
          'company_name', coalesce(co.name, ''),
          'company_phone', coalesce(co.phone, '')
        ) as item
        from public.automations a
        join public.opportunities o on o.company_id = a.company_id
        join lateral (
          select *
          from public.jobs j
          where j.opportunity_id = o.id
            and j.deleted_at is null
          order by j.created_at
          limit 1
        ) j on true
        left join public.contacts c on c.id = coalesce(j.primary_contact_id, o.primary_contact_id)
        left join public.team_members tm on tm.id = coalesce(j.owner_staff_id, o.owner_staff_id)
        left join public.companies co on co.id = a.company_id
        where a.enabled = true
          and (
            (
              a.trigger_kind = 'lead_created'
              and o.created_at > now() - interval '6 hours'
            )
            or (
              a.trigger_kind = 'lead_created_after_days'
              and o.created_at + make_interval(days => greatest(coalesce((a.trigger_config->>'days')::int, 1), 1)) <= now()
              and o.created_at + make_interval(days => greatest(coalesce((a.trigger_config->>'days')::int, 1), 1))
                > now() - interval '6 hours'
            )
          )
          and not exists (
            select 1
            from public.automation_runs r
            where r.automation_id = a.id
              and r.job_id = j.id
              and r.dry_run = false
              and r.status not in ('skipped', 'failed')
          )

        union all

        select jsonb_build_object(
          'automation', to_jsonb(a),
          'company_id', e.company_id,
          'job_id', j.id,
          'event_id', e.id,
          'due_at', now(),
          'event_title', coalesce(e.title, ''),
          'opportunity_id', coalesce(e.opportunity_id, j.opportunity_id),
          'opportunity_stage', coalesce(o.stage::text, ''),
          'opportunity_lead_source', coalesce(o.lead_source, ''),
          'contact_phone', coalesce(c.phone, ''),
          'contact_email', coalesce(c.email, ''),
          'contact_name', coalesce(c.name, ''),
          'owner_phone', coalesce(tm.phone, ''),
          'owner_email', coalesce(tm.email, ''),
          'owner_name', coalesce(tm.name, ''),
          'owner_staff_id', coalesce(j.owner_staff_id::text, ''),
          'job_name', coalesce(j.name, e.title, ''),
          'job_code', coalesce(j.code, ''),
          'job_city', coalesce(j.city, ''),
          'job_state', coalesce(j.state, ''),
          'job_status', coalesce(j.status::text, ''),
          'job_project_type', coalesce(j.project_type::text, ''),
          'job_market', coalesce(j.market, ''),
          'job_lead_source', coalesce(j.lead_source, ''),
          'company_name', coalesce(co.name, ''),
          'company_phone', coalesce(co.phone, '')
        ) as item
        from public.automations a
        join public.schedule_events e on e.company_id = a.company_id
        join lateral (
          select *
          from public.jobs j
          where j.deleted_at is null
            and (
              j.id = e.job_id
              or (
                e.job_id is null
                and e.opportunity_id is not null
                and j.opportunity_id = e.opportunity_id
              )
            )
          order by case when j.id = e.job_id then 0 else 1 end, j.created_at
          limit 1
        ) j on true
        left join public.opportunities o on o.id = coalesce(e.opportunity_id, j.opportunity_id)
        left join public.contacts c on c.id = j.primary_contact_id
        left join public.team_members tm on tm.id = j.owner_staff_id
        left join public.companies co on co.id = a.company_id
        where a.enabled = true
          and a.trigger_kind = 'appointment_scheduled'
          and e.created_at > now() - interval '6 hours'
          and not exists (
            select 1
            from public.automation_runs r
            where r.automation_id = a.id
              and r.dry_run = false
              and r.status not in ('skipped', 'failed')
              and (
                r.event_id = e.id
                or (a.once_per_job and r.job_id = j.id)
              )
          )
        limit 50
      ) matches
    ),
    '[]'::jsonb
  );
$$;

revoke all on function public.automation_inbound_matches() from public;
grant execute on function public.automation_inbound_matches() to anon, authenticated;

notify pgrst, 'reload schema';

-- ========== 20261001180000_website_chat_photon_line.sql ==========
-- Website texts open this office's Photon line, not the company main phone.
-- Safe to re-run.

alter table public.photon_connections add column if not exists line_phone text;
update public.photon_connections set line_phone = coalesce(line_phone, '') where line_phone is null;
alter table public.photon_connections alter column line_phone set default '';
alter table public.photon_connections alter column line_phone set not null;

create or replace function public.website_chat_text_phone(p_company uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((
    select nullif(trim(conn.line_phone), '')
    from public.photon_connections conn
    where conn.company_id = p_company
      and conn.linked
      and conn.project_id <> ''
      and conn.project_secret <> ''
    limit 1
  ), '');
$$;

create or replace function public.photon_company_set_line(p_phone text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company uuid;
  v_phone text;
begin
  v_company := public.photon_admin_company_id();
  if v_company is null then
    return jsonb_build_object('ok', false, 'error', 'Only a company admin can change Photon.');
  end if;
  v_phone := trim(coalesce(p_phone, ''));
  update public.photon_connections
  set line_phone = v_phone, updated_at = now()
  where company_id = v_company
    and linked;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'Connect Photon before saving a line.');
  end if;
  return jsonb_build_object('ok', true, 'phone', v_phone);
end;
$$;

create or replace function public.photon_company_disconnect()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company uuid;
  v_name text;
begin
  v_company := public.photon_admin_company_id();
  if v_company is null then
    return jsonb_build_object('ok', false, 'error', 'Only a company admin can disconnect Photon.');
  end if;
  select companies.name into v_name from public.companies where id = v_company;
  insert into public.photon_connections (
    company_id, project_id, project_secret, project_name, secret_hint, linked, linked_at, linked_by, line_phone, updated_at
  ) values (
    v_company, '', '', '', '', false, null, '', '', now()
  )
  on conflict (company_id) do update
  set
    project_id = '',
    project_secret = '',
    project_name = '',
    secret_hint = '',
    linked = false,
    linked_at = null,
    linked_by = '',
    line_phone = '',
    updated_at = now();
  return jsonb_build_object('ok', true, 'linked', false, 'companyName', coalesce(v_name, ''));
end;
$$;

create or replace function public.website_chat_lookup(p_slug text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company public.companies%rowtype;
begin
  select * into v_company
  from public.companies
  where lower(slug) = lower(trim(coalesce(p_slug, '')))
  limit 1;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'That office was not found.');
  end if;

  return jsonb_build_object(
    'ok', true,
    'companyName', v_company.name,
    'phone', public.website_chat_text_phone(v_company.id)
  );
end;
$$;


create or replace function public.website_chat_read(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_chat public.website_chats%rowtype;
  v_company_name text;
  v_phone text;
begin
  select * into v_chat from public.website_chats where visitor_token = trim(coalesce(p_token, ''));
  if not found then
    return jsonb_build_object('ok', false, 'error', 'Start the chat again.');
  end if;

  select c.name into v_company_name
  from public.companies c
  where c.id = v_chat.company_id;
  v_phone := public.website_chat_text_phone(v_chat.company_id);

  return jsonb_build_object(
    'ok', true,
    'companyName', coalesce(v_company_name, ''),
    'phone', coalesce(v_phone, ''),
    'visitorName', v_chat.visitor_name,
    'visitorPhone', v_chat.visitor_phone,
    'visitorStreet', v_chat.visitor_street,
    'channel', v_chat.channel,
    'jobId', v_chat.job_id,
    'ready', v_chat.job_id is not null,
    'messages', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', m.id,
          'direction', m.direction,
          'body', m.body,
          'createdAt', m.created_at
        )
        order by m.created_at
      )
      from public.website_chat_messages m
      where m.chat_id = v_chat.id
    ), '[]'::jsonb)
  );
end;
$$;

create or replace function public.website_chat_choose(p_token text, p_channel text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_chat public.website_chats%rowtype;
  v_channel text;
  v_phone text;
  v_body text;
begin
  v_channel := lower(trim(coalesce(p_channel, '')));
  if v_channel not in ('chat', 'text') then
    return jsonb_build_object('ok', false, 'error', 'Pick chat or text.');
  end if;

  select * into v_chat from public.website_chats where visitor_token = trim(coalesce(p_token, ''));
  if not found then
    return jsonb_build_object('ok', false, 'error', 'Start the chat again.');
  end if;
  if v_chat.job_id is null then
    return jsonb_build_object('ok', false, 'error', 'Tell us your name, phone, and street first.');
  end if;

  if v_chat.channel = '' then
    v_body := case
      when v_channel = 'text' then 'Text me instead.'
      else 'I''ll keep talking here.'
    end;
    insert into public.website_chat_messages (chat_id, company_id, direction, body)
    values (v_chat.id, v_chat.company_id, 'inbound', v_body);
  end if;

  update public.website_chats
  set channel = v_channel, updated_at = clock_timestamp()
  where id = v_chat.id;

  v_phone := public.website_chat_text_phone(v_chat.company_id);

  return jsonb_build_object(
    'ok', true,
    'channel', v_channel,
    'phone', coalesce(v_phone, ''),
    'visitorName', v_chat.visitor_name,
    'visitorStreet', v_chat.visitor_street
  );
end;
$$;

create or replace function public.website_chat_start(p_slug text, p_owner text default '')
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company public.companies%rowtype;
  v_token text;
  v_id uuid;
  v_owner uuid;
  v_owner_raw text;
begin
  select * into v_company
  from public.companies
  where lower(slug) = lower(trim(coalesce(p_slug, '')))
  limit 1;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'That office was not found.');
  end if;

  v_owner_raw := trim(coalesce(p_owner, ''));
  if v_owner_raw <> '' then
    if v_owner_raw !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      return jsonb_build_object('ok', false, 'error', 'That person is not on this office.');
    end if;
    select m.id into v_owner
    from public.team_members m
    where m.id = v_owner_raw::uuid
      and m.company_id = v_company.id
      and not m.locked;
    if v_owner is null then
      return jsonb_build_object('ok', false, 'error', 'That person is not on this office.');
    end if;
  end if;

  v_token := encode(extensions.gen_random_bytes(24), 'hex');
  insert into public.website_chats (company_id, visitor_token, owner_staff_id)
  values (v_company.id, v_token, v_owner)
  returning id into v_id;

  return jsonb_build_object(
    'ok', true,
    'token', v_token,
    'chatId', v_id,
    'companyName', v_company.name,
    'phone', public.website_chat_text_phone(v_company.id)
  );
end;
$$;

create or replace function public.website_chat_intake(
  p_token text,
  p_name text,
  p_phone text,
  p_street text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_chat public.website_chats%rowtype;
  v_company public.companies%rowtype;
  v_name text;
  v_phone text;
  v_street text;
  v_phone_key text;
  v_contact public.contacts%rowtype;
  v_created_contact boolean := false;
  v_state text;
  v_code text;
  v_lead_name text;
  v_opp_id uuid;
  v_job_id uuid;
  v_at timestamptz;
  v_note text;
  v_owner public.team_members%rowtype;
  v_assigned boolean := false;
begin
  select * into v_chat from public.website_chats where visitor_token = trim(coalesce(p_token, ''));
  if not found then
    return jsonb_build_object('ok', false, 'error', 'Start the chat again.');
  end if;

  if v_chat.job_id is not null then
    return jsonb_build_object(
      'ok', true,
      'already', true,
      'jobId', v_chat.job_id,
      'opportunityId', v_chat.opportunity_id,
      'contactId', v_chat.contact_id,
      'channel', v_chat.channel,
      'visitorName', v_chat.visitor_name,
      'visitorPhone', v_chat.visitor_phone,
      'visitorStreet', v_chat.visitor_street
    );
  end if;

  v_name := regexp_replace(trim(coalesce(p_name, '')), '\s+', ' ', 'g');
  v_phone := trim(coalesce(p_phone, ''));
  v_street := regexp_replace(trim(coalesce(p_street, '')), '\s+', ' ', 'g');
  v_phone_key := public.voice_phone_key(v_phone);

  if char_length(v_name) < 2 or char_length(v_name) > 80 or v_name !~ '[A-Za-z]' then
    return jsonb_build_object('ok', false, 'error', 'Enter your name.');
  end if;
  if length(v_phone_key) < 10 then
    return jsonb_build_object('ok', false, 'error', 'Enter a phone number.');
  end if;
  if char_length(v_street) < 5 or char_length(v_street) > 160 then
    return jsonb_build_object('ok', false, 'error', 'Enter the street address.');
  end if;

  select * into v_company from public.companies where id = v_chat.company_id;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'That office was not found.');
  end if;

  if v_chat.owner_staff_id is not null then
    select * into v_owner
    from public.team_members
    where id = v_chat.owner_staff_id
      and company_id = v_chat.company_id
      and not locked;
    v_assigned := found;
  end if;

  select * into v_contact
  from public.contacts c
  where c.company_id = v_chat.company_id
    and public.voice_phone_key(c.phone) = v_phone_key
  limit 1;

  if not found then
    insert into public.contacts (
      company_id, name, title, email, phone, is_referral_partner
    ) values (
      v_chat.company_id, v_name, 'Homeowner', '', v_phone, false
    )
    returning * into v_contact;
    v_created_contact := true;
  end if;

  v_state := coalesce(nullif(trim(v_company.state), ''), 'TX');
  v_code := public.voice_next_job_code(v_chat.company_id, 'Website Chat');
  v_lead_name := v_name || ' — ' || v_street;
  v_note := 'Started in the website chat. ' || v_name || ', ' || v_phone || ', ' || v_street || '.';
  if v_assigned then
    v_note := v_note || ' Assigned to ' || v_owner.name || '.';
  end if;

  insert into public.opportunities (
    company_id, name, primary_contact_id, stage, value, location,
    project_type, market, delivery_method, estimator, owner_staff_id, originator_staff_id,
    win_probability, next_step, code, lead_source, source, street, city, state, postal_code, notes,
    workflow_status
  ) values (
    v_chat.company_id,
    v_lead_name,
    v_contact.id,
    'pursuing',
    0,
    v_street,
    'roofing',
    'residential',
    'fixed_price',
    '',
    case when v_assigned then v_owner.id else null end,
    case when v_assigned then v_owner.id else null end,
    20,
    case when v_assigned then 'Call this website lead.' else 'Assign this website lead.' end,
    v_code,
    'website',
    'website',
    v_street,
    '',
    v_state,
    '',
    v_note,
    'new_lead'
  )
  returning id into v_opp_id;

  insert into public.jobs (
    company_id, opportunity_id, name, primary_contact_id, status, contract_value,
    start_date, project_manager, location, owner_staff_id, code, description,
    street, city, state, postal_code, project_type, market, lead_source
  ) values (
    v_chat.company_id,
    v_opp_id,
    v_lead_name,
    v_contact.id,
    'precon',
    0,
    current_date,
    case when v_assigned then v_owner.name else '' end,
    v_street,
    case when v_assigned then v_owner.id else null end,
    v_code,
    v_note,
    v_street,
    '',
    v_state,
    '',
    'roofing',
    'residential',
    'website'
  )
  returning id into v_job_id;

  update public.website_chats
  set
    visitor_name = v_name,
    visitor_phone = v_phone,
    visitor_street = v_street,
    visitor_label = v_name,
    contact_id = v_contact.id,
    opportunity_id = v_opp_id,
    job_id = v_job_id,
    updated_at = clock_timestamp()
  where id = v_chat.id;

  v_at := clock_timestamp();
  insert into public.website_chat_messages (chat_id, company_id, direction, body, created_at)
  values
    (v_chat.id, v_chat.company_id, 'outbound', 'What''s your name?', v_at),
    (v_chat.id, v_chat.company_id, 'inbound', v_name, v_at + interval '1 millisecond'),
    (v_chat.id, v_chat.company_id, 'outbound', 'What''s the best phone number to reach you?', v_at + interval '2 milliseconds'),
    (v_chat.id, v_chat.company_id, 'inbound', v_phone, v_at + interval '3 milliseconds'),
    (v_chat.id, v_chat.company_id, 'outbound', 'What''s the street address?', v_at + interval '4 milliseconds'),
    (v_chat.id, v_chat.company_id, 'inbound', v_street, v_at + interval '5 milliseconds'),
    (v_chat.id, v_chat.company_id, 'outbound', 'Thanks. You can keep talking here, or move this over to a text.', v_at + interval '6 milliseconds');

  insert into public.activities (company_id, entity_type, entity_id, type, body, author)
  values (
    v_chat.company_id,
    'job',
    v_job_id,
    'note',
    v_note || case when v_assigned then '' else ' Waiting for a company admin to assign it.' end,
    'Website chat'
  );

  if v_assigned then
    insert into public.tasks (company_id, title, due_at, related_type, related_id, assignee, notes)
    values (
      v_chat.company_id,
      'New website conversation: ' || v_name,
      current_date,
      'job',
      v_job_id,
      v_owner.name,
      v_name || ' · ' || v_phone || ' · ' || v_street || '. This lead is in your pipeline.'
    );
  else
    insert into public.tasks (company_id, title, due_at, related_type, related_id, assignee, notes)
    select
      v_chat.company_id,
      'New website conversation: ' || v_name,
      current_date,
      'job',
      v_job_id,
      m.name,
      v_name || ' · ' || v_phone || ' · ' || v_street || '. Assign this lead when you are ready.'
    from public.team_members m
    where m.company_id = v_chat.company_id
      and m.role = 'company_admin'
      and not m.locked
      and (
        not m.restricted
        or not exists (
          select 1
          from public.team_members open_admin
          where open_admin.company_id = v_chat.company_id
            and open_admin.role = 'company_admin'
            and not open_admin.locked
            and not open_admin.restricted
        )
      );
  end if;

  return jsonb_build_object(
    'ok', true,
    'already', false,
    'jobId', v_job_id,
    'opportunityId', v_opp_id,
    'contactId', v_contact.id,
    'jobCode', v_code,
    'createdContact', v_created_contact,
    'visitorName', v_name,
    'visitorPhone', v_phone,
    'visitorStreet', v_street,
    'companyName', v_company.name,
    'companyEmail', coalesce(v_company.email, ''),
    'companyPhone', public.website_chat_text_phone(v_chat.company_id),
    'ownerName', case when v_assigned then v_owner.name else '' end,
    'admins', case
      when v_assigned then jsonb_build_array(jsonb_build_object('name', v_owner.name, 'email', coalesce(v_owner.email, '')))
      else coalesce((
        select jsonb_agg(jsonb_build_object('name', m.name, 'email', m.email))
        from public.team_members m
        where m.company_id = v_chat.company_id
          and m.role = 'company_admin'
          and not m.locked
          and (
            not m.restricted
            or not exists (
              select 1
              from public.team_members open_admin
              where open_admin.company_id = v_chat.company_id
                and open_admin.role = 'company_admin'
                and not open_admin.locked
                and not open_admin.restricted
            )
          )
      ), '[]'::jsonb)
    end
  );
end;
$$;

revoke all on function public.website_chat_text_phone(uuid) from public, anon, authenticated;
revoke all on function public.photon_company_set_line(text) from public;
grant execute on function public.photon_company_set_line(text) to authenticated;

revoke all on function public.website_chat_lookup(text) from public;
revoke all on function public.website_chat_read(text) from public;
revoke all on function public.website_chat_choose(text, text) from public;
grant execute on function public.website_chat_lookup(text) to anon, authenticated;
grant execute on function public.website_chat_read(text) to anon, authenticated;
grant execute on function public.website_chat_choose(text, text) to anon, authenticated;

notify pgrst, 'reload schema';

-- ========== 20261001190000_gen_random_bytes_schema.sql ==========
-- pgcrypto lives in the extensions schema on hosted Supabase.
-- API roles use search_path = public, so unqualified gen_random_bytes(integer)
-- does not exist. Schema-qualify every remaining call.

do $outer$
declare
  rec record;
  def text;
begin
  for rec in
    select p.oid
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and position('gen_random_bytes(' in p.prosrc) > 0
      and position('extensions.gen_random_bytes(' in p.prosrc) = 0
  loop
    def := replace(pg_get_functiondef(rec.oid), 'gen_random_bytes(', 'extensions.gen_random_bytes(');
    execute def;
  end loop;

  if to_regprocedure('public.calling_mint_webhook_token()') is not null then
    execute 'alter function public.calling_mint_webhook_token() set search_path = public';
  end if;
end
$outer$;

notify pgrst, 'reload schema';

-- ========== 20261001210000_calling_policy_lock_order.sql ==========
-- The dialer script's DROP POLICY takes AccessExclusiveLock on calling_settings
-- and also waits for AccessExclusiveLock on storage.buckets. Supabase's
-- public-bucket advisor reads storage.buckets first, then scans public tables.
-- Those two lock orders deadlock. Lock buckets first so the sessions queue.

do $outer$
begin
  if to_regclass('storage.buckets') is not null then
    lock table storage.buckets in access exclusive mode;
  end if;

  if to_regclass('public.calling_settings') is not null then
    execute 'drop policy if exists "company isolation" on public.calling_settings';
    execute $p$
      create policy "company isolation" on public.calling_settings
        for all to authenticated
        using (company_id = public.current_company_id())
        with check (company_id = public.current_company_id())
    $p$;
  end if;

  if to_regclass('public.call_endpoints') is not null then
    execute 'drop policy if exists "company isolation" on public.call_endpoints';
    execute $p$
      create policy "company isolation" on public.call_endpoints
        for all to authenticated
        using (company_id = public.current_company_id())
        with check (company_id = public.current_company_id())
    $p$;
  end if;

  if to_regclass('public.call_queues') is not null then
    execute 'drop policy if exists "company isolation" on public.call_queues';
    execute $p$
      create policy "company isolation" on public.call_queues
        for all to authenticated
        using (company_id = public.current_company_id())
        with check (company_id = public.current_company_id())
    $p$;
  end if;

  if to_regclass('public.call_queue_members') is not null then
    execute 'drop policy if exists "company isolation" on public.call_queue_members';
    execute $p$
      create policy "company isolation" on public.call_queue_members
        for all to authenticated
        using (company_id = public.current_company_id())
        with check (company_id = public.current_company_id())
    $p$;
  end if;

  if to_regclass('public.call_routes') is not null then
    execute 'drop policy if exists "company isolation" on public.call_routes';
    execute $p$
      create policy "company isolation" on public.call_routes
        for all to authenticated
        using (company_id = public.current_company_id())
        with check (company_id = public.current_company_id())
    $p$;
  end if;

  if to_regclass('public.call_sessions') is not null then
    execute 'drop policy if exists "company isolation" on public.call_sessions';
    execute $p$
      create policy "company isolation" on public.call_sessions
        for all to authenticated
        using (company_id = public.current_company_id())
        with check (company_id = public.current_company_id())
    $p$;
  end if;

  if to_regclass('public.call_legs') is not null then
    execute 'drop policy if exists "company isolation" on public.call_legs';
    execute $p$
      create policy "company isolation" on public.call_legs
        for all to authenticated
        using (company_id = public.current_company_id())
        with check (company_id = public.current_company_id())
    $p$;
  end if;

  if to_regprocedure('public.calling_mint_webhook_token()') is not null then
    execute $fn$
      create or replace function public.calling_mint_webhook_token()
      returns text
      language plpgsql
      set search_path = public
      as $body$
      begin
        return encode(extensions.gen_random_bytes(24), 'hex');
      end;
      $body$
    $fn$;
  end if;
end
$outer$;

notify pgrst, 'reload schema';

-- ========== 20261001220000_website_chat_qualify_owner.sql ==========
-- Website chat asks the same qualifying questions as a new lead, and still
-- assigns a personal header code to that person. Texts use the Photon line.

drop function if exists public.website_chat_intake(text, text, text, text);
drop function if exists public.website_chat_intake(text, text, text, text, text, text, text, text, text, text, text, text);

create or replace function public.website_chat_intake(
  p_token text,
  p_name text,
  p_phone text,
  p_street text,
  p_email text default '',
  p_city text default '',
  p_state text default '',
  p_postal text default '',
  p_market text default 'residential',
  p_trades text default '',
  p_first text default '',
  p_last text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_chat public.website_chats%rowtype;
  v_company public.companies%rowtype;
  v_name text;
  v_first text;
  v_last text;
  v_phone text;
  v_email text;
  v_street text;
  v_city text;
  v_state text;
  v_postal text;
  v_market text;
  v_trades text;
  v_project public.project_type;
  v_tags text[];
  v_phone_key text;
  v_contact public.contacts%rowtype;
  v_created_contact boolean := false;
  v_code text;
  v_site text;
  v_lead_name text;
  v_opp_id uuid;
  v_job_id uuid;
  v_at timestamptz;
  v_note text;
  v_trade text;
  v_owner public.team_members%rowtype;
  v_assigned boolean := false;
begin
  select * into v_chat from public.website_chats where visitor_token = trim(coalesce(p_token, ''));
  if not found then
    return jsonb_build_object('ok', false, 'error', 'Start the chat again.');
  end if;

  if v_chat.job_id is not null then
    return jsonb_build_object(
      'ok', true,
      'already', true,
      'jobId', v_chat.job_id,
      'opportunityId', v_chat.opportunity_id,
      'contactId', v_chat.contact_id,
      'channel', v_chat.channel,
      'visitorName', v_chat.visitor_name,
      'visitorPhone', v_chat.visitor_phone,
      'visitorStreet', v_chat.visitor_street
    );
  end if;

  v_first := regexp_replace(trim(coalesce(p_first, '')), '\s+', ' ', 'g');
  v_last := regexp_replace(trim(coalesce(p_last, '')), '\s+', ' ', 'g');
  if v_first = '' or v_last = '' then
    v_name := regexp_replace(trim(coalesce(p_name, '')), '\s+', ' ', 'g');
  else
    v_name := v_first || ' ' || v_last;
  end if;
  v_phone := trim(coalesce(p_phone, ''));
  v_email := lower(trim(coalesce(p_email, '')));
  v_street := regexp_replace(trim(coalesce(p_street, '')), '\s+', ' ', 'g');
  v_city := regexp_replace(trim(coalesce(p_city, '')), '\s+', ' ', 'g');
  v_state := upper(trim(coalesce(p_state, '')));
  v_postal := trim(coalesce(p_postal, ''));
  v_market := lower(trim(coalesce(p_market, 'residential')));
  v_phone_key := public.voice_phone_key(v_phone);

  if char_length(v_name) < 2 or char_length(v_name) > 120 or v_name !~ '[A-Za-z]' then
    return jsonb_build_object('ok', false, 'error', 'Enter your name.');
  end if;
  if length(v_phone_key) < 10 then
    return jsonb_build_object('ok', false, 'error', 'Enter a phone number.');
  end if;
  if v_email <> '' and v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
    return jsonb_build_object('ok', false, 'error', 'Enter an email address.');
  end if;
  if char_length(v_street) < 5 or char_length(v_street) > 160 then
    return jsonb_build_object('ok', false, 'error', 'Enter the street address.');
  end if;
  if char_length(v_city) < 2 or char_length(v_city) > 80 then
    return jsonb_build_object('ok', false, 'error', 'Enter the city.');
  end if;
  if v_state !~ '^[A-Z]{2}$' then
    return jsonb_build_object('ok', false, 'error', 'Enter the state.');
  end if;
  if v_postal !~ '^[0-9]{5}(-[0-9]{4})?$' then
    return jsonb_build_object('ok', false, 'error', 'Enter the ZIP code.');
  end if;
  if v_market not in ('residential', 'commercial') then
    return jsonb_build_object('ok', false, 'error', 'Choose residential or commercial.');
  end if;

  v_tags := array[]::text[];
  v_trades := '';
  for v_trade in
    select trim(part)
    from unnest(string_to_array(coalesce(p_trades, ''), ',')) as part
    where trim(part) <> ''
  loop
    if v_trade not in ('Fencing', 'Roofing', 'Gutters', 'Siding', 'Flooring', 'Other') then
      return jsonb_build_object('ok', false, 'error', 'Pick the trades involved.');
    end if;
    if not (v_trade = any(v_tags)) then
      v_tags := array_append(v_tags, v_trade);
    end if;
  end loop;
  if cardinality(v_tags) = 0 then
    return jsonb_build_object('ok', false, 'error', 'Pick the trades involved.');
  end if;
  v_trades := array_to_string(v_tags, ', ');

  v_project := case
    when v_market = 'commercial' then 'commercial'::public.project_type
    when v_trades = 'Roofing' then 'roofing'::public.project_type
    when v_trades = 'Flooring' then 'remodel'::public.project_type
    when v_trades <> '' and v_trades !~ 'Roofing|Flooring|Other' then 'exterior'::public.project_type
    else 'restoration'::public.project_type
  end;

  select * into v_company from public.companies where id = v_chat.company_id;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'That office was not found.');
  end if;

  if v_chat.owner_staff_id is not null then
    select * into v_owner
    from public.team_members
    where id = v_chat.owner_staff_id
      and company_id = v_chat.company_id
      and not locked;
    v_assigned := found;
  end if;

  select * into v_contact
  from public.contacts c
  where c.company_id = v_chat.company_id
    and public.voice_phone_key(c.phone) = v_phone_key
  limit 1;

  if not found then
    insert into public.contacts (
      company_id, name, title, email, phone, is_referral_partner
    ) values (
      v_chat.company_id, v_name, 'Homeowner', v_email, v_phone, false
    )
    returning * into v_contact;
    v_created_contact := true;
  elsif v_email <> '' and coalesce(v_contact.email, '') = '' then
    update public.contacts set email = v_email where id = v_contact.id;
  end if;

  v_site := v_street || ', ' || v_city || ', ' || v_state || ' ' || v_postal;
  v_code := public.voice_next_job_code(v_chat.company_id, 'Website Chat');
  v_lead_name := coalesce(nullif(v_last, ''), v_name) || ' — ' || v_site;
  v_note := 'Started in the website chat. '
    || case when v_market = 'commercial' then 'Commercial' else 'Residential' end
    || '. Trades: ' || v_trades || '. '
    || v_name || ', ' || v_phone
    || case when v_email <> '' then ', ' || v_email else '' end
    || ', ' || v_site || '.';
  if v_assigned then
    v_note := v_note || ' Assigned to ' || v_owner.name || '.';
  end if;

  insert into public.opportunities (
    company_id, name, primary_contact_id, stage, value, location,
    project_type, market, delivery_method, estimator, owner_staff_id, originator_staff_id,
    win_probability, next_step, code, lead_source, source, street, city, state, postal_code, notes,
    workflow_status
  ) values (
    v_chat.company_id,
    v_lead_name,
    v_contact.id,
    'pursuing',
    0,
    v_site,
    v_project,
    v_market,
    'fixed_price',
    '',
    case when v_assigned then v_owner.id else null end,
    case when v_assigned then v_owner.id else null end,
    20,
    case when v_assigned then 'Call this website lead.' else 'Assign this website lead.' end,
    v_code,
    'website',
    'website',
    v_street,
    v_city,
    v_state,
    v_postal,
    v_note,
    'new_lead'
  )
  returning id into v_opp_id;

  insert into public.jobs (
    company_id, opportunity_id, name, primary_contact_id, status, contract_value,
    start_date, project_manager, location, owner_staff_id, code, description,
    street, city, state, postal_code, project_type, market, lead_source, trades
  ) values (
    v_chat.company_id,
    v_opp_id,
    v_lead_name,
    v_contact.id,
    'precon',
    0,
    current_date,
    case when v_assigned then v_owner.name else '' end,
    v_site,
    case when v_assigned then v_owner.id else null end,
    v_code,
    v_note,
    v_street,
    v_city,
    v_state,
    v_postal,
    v_project,
    v_market,
    'website',
    v_tags
  )
  returning id into v_job_id;

  update public.website_chats
  set
    visitor_name = v_name,
    visitor_phone = v_phone,
    visitor_street = v_street,
    visitor_label = v_name,
    contact_id = v_contact.id,
    opportunity_id = v_opp_id,
    job_id = v_job_id,
    updated_at = clock_timestamp()
  where id = v_chat.id;

  v_at := clock_timestamp();
  insert into public.website_chat_messages (chat_id, company_id, direction, body, created_at)
  values
    (v_chat.id, v_chat.company_id, 'outbound', 'Is this residential or commercial?', v_at),
    (v_chat.id, v_chat.company_id, 'inbound', case when v_market = 'commercial' then 'Commercial' else 'Residential' end, v_at + interval '1 millisecond'),
    (v_chat.id, v_chat.company_id, 'outbound', 'Which trades are involved?', v_at + interval '2 milliseconds'),
    (v_chat.id, v_chat.company_id, 'inbound', v_trades, v_at + interval '3 milliseconds'),
    (v_chat.id, v_chat.company_id, 'outbound', 'What''s your first name?', v_at + interval '4 milliseconds'),
    (v_chat.id, v_chat.company_id, 'inbound', coalesce(nullif(v_first, ''), v_name), v_at + interval '5 milliseconds'),
    (v_chat.id, v_chat.company_id, 'outbound', 'What''s your last name?', v_at + interval '6 milliseconds'),
    (v_chat.id, v_chat.company_id, 'inbound', coalesce(nullif(v_last, ''), v_name), v_at + interval '7 milliseconds'),
    (v_chat.id, v_chat.company_id, 'outbound', 'What''s the best phone number to reach you?', v_at + interval '8 milliseconds'),
    (v_chat.id, v_chat.company_id, 'inbound', v_phone, v_at + interval '9 milliseconds'),
    (v_chat.id, v_chat.company_id, 'outbound', 'What''s your email?', v_at + interval '10 milliseconds'),
    (v_chat.id, v_chat.company_id, 'inbound', case when v_email <> '' then v_email else 'No email' end, v_at + interval '11 milliseconds'),
    (v_chat.id, v_chat.company_id, 'outbound', 'What''s the street address?', v_at + interval '12 milliseconds'),
    (v_chat.id, v_chat.company_id, 'inbound', v_street, v_at + interval '13 milliseconds'),
    (v_chat.id, v_chat.company_id, 'outbound', 'What city?', v_at + interval '14 milliseconds'),
    (v_chat.id, v_chat.company_id, 'inbound', v_city, v_at + interval '15 milliseconds'),
    (v_chat.id, v_chat.company_id, 'outbound', 'What state?', v_at + interval '16 milliseconds'),
    (v_chat.id, v_chat.company_id, 'inbound', v_state, v_at + interval '17 milliseconds'),
    (v_chat.id, v_chat.company_id, 'outbound', 'What''s the ZIP code?', v_at + interval '18 milliseconds'),
    (v_chat.id, v_chat.company_id, 'inbound', v_postal, v_at + interval '19 milliseconds'),
    (v_chat.id, v_chat.company_id, 'outbound', 'Thanks. You can keep talking here, or move this over to a text.', v_at + interval '20 milliseconds');

  insert into public.activities (company_id, entity_type, entity_id, type, body, author)
  values (
    v_chat.company_id,
    'job',
    v_job_id,
    'note',
    v_note || case when v_assigned then '' else ' Waiting for a company admin to assign it.' end,
    'Website chat'
  );

  if v_assigned then
    insert into public.tasks (company_id, title, due_at, related_type, related_id, assignee, notes)
    values (
      v_chat.company_id,
      'New website conversation: ' || v_name,
      current_date,
      'job',
      v_job_id,
      v_owner.name,
      v_note || ' This lead is in your pipeline.'
    );
  else
    insert into public.tasks (company_id, title, due_at, related_type, related_id, assignee, notes)
    select
      v_chat.company_id,
      'New website conversation: ' || v_name,
      current_date,
      'job',
      v_job_id,
      m.name,
      v_note || ' Assign this lead when you are ready.'
    from public.team_members m
    where m.company_id = v_chat.company_id
      and m.role = 'company_admin'
      and not m.locked
      and (
        not m.restricted
        or not exists (
          select 1
          from public.team_members open_admin
          where open_admin.company_id = v_chat.company_id
            and open_admin.role = 'company_admin'
            and not open_admin.locked
            and not open_admin.restricted
        )
      );
  end if;

  return jsonb_build_object(
    'ok', true,
    'already', false,
    'jobId', v_job_id,
    'opportunityId', v_opp_id,
    'contactId', v_contact.id,
    'jobCode', v_code,
    'createdContact', v_created_contact,
    'visitorName', v_name,
    'visitorPhone', v_phone,
    'visitorStreet', v_street,
    'visitorEmail', v_email,
    'visitorCity', v_city,
    'visitorState', v_state,
    'visitorPostal', v_postal,
    'market', v_market,
    'trades', v_trades,
    'companyName', v_company.name,
    'companyEmail', coalesce(v_company.email, ''),
    'companyPhone', public.website_chat_text_phone(v_chat.company_id),
    'ownerName', case when v_assigned then v_owner.name else '' end,
    'admins', case
      when v_assigned then jsonb_build_array(jsonb_build_object('name', v_owner.name, 'email', coalesce(v_owner.email, '')))
      else coalesce((
        select jsonb_agg(jsonb_build_object('name', m.name, 'email', m.email))
        from public.team_members m
        where m.company_id = v_chat.company_id
          and m.role = 'company_admin'
          and not m.locked
          and (
            not m.restricted
            or not exists (
              select 1
              from public.team_members open_admin
              where open_admin.company_id = v_chat.company_id
                and open_admin.role = 'company_admin'
                and not open_admin.locked
                and not open_admin.restricted
            )
          )
      ), '[]'::jsonb)
    end
  );
end;
$$;

revoke all on function public.website_chat_intake(text, text, text, text, text, text, text, text, text, text, text, text) from public;
grant execute on function public.website_chat_intake(text, text, text, text, text, text, text, text, text, text, text, text) to anon, authenticated;

notify pgrst, 'reload schema';

-- ========== 20261001160000_automation_reply_workflow.sql ==========
-- Reply maps live in automations.trigger_config.workflow.
-- After the opening actions, a run waits for yes, no, or silence.
-- Inbound texts claim the newest wait for that phone. The hourly cron
-- claims waits whose deadline has passed and runs the no-reply branch.

drop function if exists public.automation_mark_run(uuid, text, text, text, text);

create or replace function public.automation_mark_run(
  p_id uuid,
  p_status text,
  p_delivery text default '',
  p_error text default '',
  p_preview text default '',
  p_scheduled text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.automation_runs
  set status = p_status,
      delivery_status = coalesce(p_delivery, ''),
      error_text = coalesce(p_error, ''),
      rendered_preview = case when coalesce(p_preview, '') <> '' then p_preview else rendered_preview end,
      scheduled_for = case
        when coalesce(p_scheduled, '') <> '' then p_scheduled::timestamptz
        else scheduled_for
      end,
      updated_at = now()
  where id = p_id;
  if p_status in ('sent', 'failed', 'waiting_reply') then
    update public.automations
    set last_fired_at = now(), updated_at = now()
    where id = (select automation_id from public.automation_runs where id = p_id);
  end if;
  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.automation_mark_run(uuid, text, text, text, text, text) from public;
grant execute on function public.automation_mark_run(uuid, text, text, text, text, text) to anon, authenticated;

create or replace function public.automation_due_runs()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (
      select jsonb_agg(to_jsonb(r) || jsonb_build_object(
        'automation', to_jsonb(a),
        'contact_phone', coalesce(c.phone, ''),
        'contact_email', coalesce(c.email, ''),
        'contact_name', coalesce(c.name, ''),
        'owner_phone', coalesce(tm.phone, ''),
        'owner_email', coalesce(tm.email, ''),
        'owner_name', coalesce(tm.name, ''),
        'owner_staff_id', coalesce(j.owner_staff_id::text, ''),
        'job_name', coalesce(j.name, ''),
        'job_code', coalesce(j.code, ''),
        'job_city', coalesce(j.city, ''),
        'job_street', coalesce(j.street, ''),
        'job_state', coalesce(j.state, ''),
        'job_postal', coalesce(j.postal_code, ''),
        'job_status', coalesce(j.status::text, ''),
        'contract_value', coalesce(j.contract_value, 0),
        'opportunity_id', coalesce(j.opportunity_id::text, ''),
        'opportunity_stage', coalesce(o.stage::text, ''),
        'company_name', coalesce(co.name, ''),
        'company_phone', coalesce(co.phone, ''),
        'review_url', coalesce(gl.review_url, ''),
        'staff', coalesce((
          select jsonb_agg(jsonb_build_object(
            'id', s.id,
            'name', s.name,
            'phone', coalesce(s.phone, ''),
            'email', coalesce(s.email, '')
          ))
          from public.team_members s
          where s.company_id = r.company_id
        ), '[]'::jsonb)
      ))
      from public.automation_runs r
      join public.automations a on a.id = r.automation_id
      left join public.jobs j on j.id = r.job_id
      left join public.opportunities o on o.id = j.opportunity_id
      left join public.contacts c on c.id = j.primary_contact_id
      left join public.team_members tm on tm.id = j.owner_staff_id
      left join public.companies co on co.id = r.company_id
      left join lateral (
        select review_url
        from public.google_locations
        where company_id = r.company_id
        order by is_default desc, created_at
        limit 1
      ) gl on true
      where r.status in ('scheduled', 'waiting_reply')
        and r.dry_run = false
        and r.scheduled_for is not null
        and r.scheduled_for <= now()
        and a.enabled = true
      limit 50
    ),
    '[]'::jsonb
  );
$$;

revoke all on function public.automation_due_runs() from public;
grant execute on function public.automation_due_runs() to anon, authenticated;

create or replace function public.automation_claim_wait(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  updated_id uuid;
begin
  update public.automation_runs
  set status = 'running', updated_at = now()
  where id = p_id
    and status = 'waiting_reply'
    and dry_run = false
  returning id into updated_id;
  if updated_id is null then
    return jsonb_build_object('ok', false);
  end if;
  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.automation_claim_wait(uuid) from public;
grant execute on function public.automation_claim_wait(uuid) to anon, authenticated;

create or replace function public.automation_waiting_replies(p_company_id uuid, p_phone text)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select case
    when length(right(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g'), 10)) < 10 then '[]'::jsonb
    else coalesce(
      (
        select jsonb_agg(item)
        from (
          select to_jsonb(r) || jsonb_build_object(
            'automation', to_jsonb(a),
            'contact_phone', coalesce(c.phone, ''),
            'contact_email', coalesce(c.email, ''),
            'contact_name', coalesce(c.name, ''),
            'owner_phone', coalesce(tm.phone, ''),
            'owner_email', coalesce(tm.email, ''),
            'owner_name', coalesce(tm.name, ''),
            'owner_staff_id', coalesce(j.owner_staff_id::text, ''),
            'job_name', coalesce(j.name, ''),
            'job_code', coalesce(j.code, ''),
            'job_city', coalesce(j.city, ''),
            'job_street', coalesce(j.street, ''),
            'job_state', coalesce(j.state, ''),
            'job_postal', coalesce(j.postal_code, ''),
            'job_status', coalesce(j.status::text, ''),
            'contract_value', coalesce(j.contract_value, 0),
            'opportunity_id', coalesce(j.opportunity_id::text, ''),
            'opportunity_stage', coalesce(o.stage::text, ''),
            'company_name', coalesce(co.name, ''),
            'company_phone', coalesce(co.phone, ''),
            'review_url', coalesce(gl.review_url, ''),
            'staff', coalesce((
              select jsonb_agg(jsonb_build_object(
                'id', s.id,
                'name', s.name,
                'phone', coalesce(s.phone, ''),
                'email', coalesce(s.email, '')
              ))
              from public.team_members s
              where s.company_id = r.company_id
            ), '[]'::jsonb)
          ) as item
          from public.automation_runs r
          join public.automations a on a.id = r.automation_id
          left join public.jobs j on j.id = r.job_id
          left join public.opportunities o on o.id = j.opportunity_id
          left join public.contacts c on c.id = j.primary_contact_id
          left join public.team_members tm on tm.id = j.owner_staff_id
          left join public.companies co on co.id = r.company_id
          left join lateral (
            select review_url
            from public.google_locations
            where company_id = r.company_id
            order by is_default desc, created_at
            limit 1
          ) gl on true
          where r.company_id = p_company_id
            and r.status = 'waiting_reply'
            and r.dry_run = false
            and a.enabled = true
            and right(regexp_replace(coalesce(c.phone, ''), '\D', '', 'g'), 10)
              = right(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g'), 10)
          order by r.created_at desc
          limit 1
        ) newest
      ),
      '[]'::jsonb
    )
  end;
$$;

revoke all on function public.automation_waiting_replies(uuid, text) from public;
grant execute on function public.automation_waiting_replies(uuid, text) to anon, authenticated;

insert into public.automation_templates (
  slug, name, description, trigger_kind, trigger_config, conditions, actions,
  requires_confirmation, once_per_job, sort_order
) values
(
  'yes-no-new-lead',
  'Ask a new lead yes or no',
  'Text a new lead. Yes creates a call task, no adds a note, and silence after a day creates a follow-up.',
  'lead_created',
  '{"workflow":{"enabled":true,"timeoutHours":24,"yes":[{"id":"y1","kind":"create_task","title":"They said yes — call {{contactName}}","dueInDays":0}],"no":[{"id":"n1","kind":"add_note","body":"{{contactName}} said no."}],"timeout":[{"id":"w1","kind":"create_task","title":"No reply from {{contactName}} — follow up","dueInDays":0}]}}'::jsonb,
  '[]'::jsonb,
  '[{"id":"t1","kind":"send_sms","to":"customer","body":"Hi {{contactName}}, this is {{companyName}}. Are you looking for a roof estimate? Reply YES or NO."}]'::jsonb,
  true,
  true,
  100
)
on conflict (slug) do update set
  name = excluded.name,
  description = excluded.description,
  trigger_kind = excluded.trigger_kind,
  trigger_config = excluded.trigger_config,
  conditions = excluded.conditions,
  actions = excluded.actions,
  requires_confirmation = excluded.requires_confirmation,
  once_per_job = excluded.once_per_job,
  sort_order = excluded.sort_order;

notify pgrst, 'reload schema';

-- ========== 20261001170000_automation_flow_waits.sql ==========
-- Waits between workflow steps. The run stores where it should resume.
-- automation_mark_run can set that cursor and the next deadline.

alter table public.automation_runs
  add column if not exists workflow_cursor jsonb;

drop function if exists public.automation_mark_run(uuid, text, text, text, text);
drop function if exists public.automation_mark_run(uuid, text, text, text, text, text);

create or replace function public.automation_mark_run(
  p_id uuid,
  p_status text,
  p_delivery text default '',
  p_error text default '',
  p_preview text default '',
  p_scheduled text default '',
  p_cursor text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.automation_runs
  set status = p_status,
      delivery_status = coalesce(p_delivery, ''),
      error_text = coalesce(p_error, ''),
      rendered_preview = case when coalesce(p_preview, '') <> '' then p_preview else rendered_preview end,
      scheduled_for = case
        when coalesce(p_scheduled, '') <> '' then p_scheduled::timestamptz
        else scheduled_for
      end,
      workflow_cursor = case
        when p_cursor is null then workflow_cursor
        when btrim(p_cursor) = '' then null
        else p_cursor::jsonb
      end,
      updated_at = now()
  where id = p_id;
  if p_status in ('sent', 'failed', 'waiting_reply', 'scheduled') then
    update public.automations
    set last_fired_at = now(), updated_at = now()
    where id = (select automation_id from public.automation_runs where id = p_id);
  end if;
  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.automation_mark_run(uuid, text, text, text, text, text, text) from public;
grant execute on function public.automation_mark_run(uuid, text, text, text, text, text, text) to anon, authenticated;

update public.automation_templates
set trigger_config = '{"workflow":{"enabled":true,"steps":[{"id":"t1","kind":"action","action":{"id":"t1","kind":"send_sms","to":"customer","body":"Hi {{contactName}}, this is {{companyName}}. Are you looking for a roof estimate? Reply YES or NO."}}],"reply":{"amount":24,"unit":"hours","yes":[{"id":"y1","kind":"action","action":{"id":"y1","kind":"create_task","title":"They said yes — call {{contactName}}","dueInDays":0}}],"no":[{"id":"n1","kind":"action","action":{"id":"n1","kind":"add_note","body":"{{contactName}} said no."}}],"timeout":[{"id":"w1","kind":"action","action":{"id":"w1","kind":"create_task","title":"No reply from {{contactName}} — follow up","dueInDays":0}}]}}}'::jsonb
where slug = 'yes-no-new-lead';

notify pgrst, 'reload schema';

-- ========== 20261001180000_automation_group_phones.sql ==========
-- Phones for an automation group message: homeowners on the job.
-- A reply from any of those numbers can also resume a waiting workflow.

create or replace function public.automation_job_phones(p_job_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (
      select jsonb_agg(phone)
      from (
        select distinct trim(c.phone) as phone
        from public.jobs j
        join public.contacts c
          on c.company_id = j.company_id
         and (
           c.id = j.primary_contact_id
           or c.id = any (coalesce(j.related_contact_ids, '{}'::uuid[]))
         )
        where j.id = p_job_id
          and not (c.id = any (coalesce(j.subcontractor_ids, '{}'::uuid[])))
          and coalesce(c.is_referral_partner, false) = false
          and coalesce(c.title, '') not ilike '%adjuster%'
          and coalesce(trim(c.phone), '') <> ''
      ) people
    ),
    '[]'::jsonb
  );
$$;

revoke all on function public.automation_job_phones(uuid) from public;
grant execute on function public.automation_job_phones(uuid) to anon, authenticated;

create or replace function public.automation_waiting_replies(p_company_id uuid, p_phone text)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select case
    when length(right(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g'), 10)) < 10 then '[]'::jsonb
    else coalesce(
      (
        select jsonb_agg(item)
        from (
          select to_jsonb(r) || jsonb_build_object(
            'automation', to_jsonb(a),
            'contact_phone', coalesce(c.phone, ''),
            'contact_email', coalesce(c.email, ''),
            'contact_name', coalesce(c.name, ''),
            'owner_phone', coalesce(tm.phone, ''),
            'owner_email', coalesce(tm.email, ''),
            'owner_name', coalesce(tm.name, ''),
            'owner_staff_id', coalesce(j.owner_staff_id::text, ''),
            'job_name', coalesce(j.name, ''),
            'job_code', coalesce(j.code, ''),
            'job_city', coalesce(j.city, ''),
            'job_street', coalesce(j.street, ''),
            'job_state', coalesce(j.state, ''),
            'job_postal', coalesce(j.postal_code, ''),
            'job_status', coalesce(j.status::text, ''),
            'contract_value', coalesce(j.contract_value, 0),
            'opportunity_id', coalesce(j.opportunity_id::text, ''),
            'opportunity_stage', coalesce(o.stage::text, ''),
            'company_name', coalesce(co.name, ''),
            'company_phone', coalesce(co.phone, ''),
            'review_url', coalesce(gl.review_url, ''),
            'staff', coalesce((
              select jsonb_agg(jsonb_build_object(
                'id', s.id,
                'name', s.name,
                'phone', coalesce(s.phone, ''),
                'email', coalesce(s.email, '')
              ))
              from public.team_members s
              where s.company_id = r.company_id
            ), '[]'::jsonb)
          ) as item
          from public.automation_runs r
          join public.automations a on a.id = r.automation_id
          left join public.jobs j on j.id = r.job_id
          left join public.opportunities o on o.id = j.opportunity_id
          left join public.contacts c on c.id = j.primary_contact_id
          left join public.team_members tm on tm.id = j.owner_staff_id
          left join public.companies co on co.id = r.company_id
          left join lateral (
            select review_url
            from public.google_locations
            where company_id = r.company_id
            order by is_default desc, created_at
            limit 1
          ) gl on true
          where r.company_id = p_company_id
            and r.status = 'waiting_reply'
            and r.dry_run = false
            and a.enabled = true
            and (
              right(regexp_replace(coalesce(c.phone, ''), '\D', '', 'g'), 10)
                = right(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g'), 10)
              or exists (
                select 1
                from public.contacts member
                where member.company_id = j.company_id
                  and member.id = any (coalesce(j.related_contact_ids, '{}'::uuid[]))
                  and right(regexp_replace(coalesce(member.phone, ''), '\D', '', 'g'), 10)
                    = right(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g'), 10)
              )
            )
          order by r.created_at desc
          limit 1
        ) newest
      ),
      '[]'::jsonb
    )
  end;
$$;

revoke all on function public.automation_waiting_replies(uuid, text) from public;
grant execute on function public.automation_waiting_replies(uuid, text) to anon, authenticated;

notify pgrst, 'reload schema';

-- ========== 20261001180000_calling.sql ==========
-- Photon Spectrum Voice + LiveKit Cloud dialer.
-- Company-scoped endpoints, queues, routes, sessions, and legs.

create table if not exists public.calling_settings (
  company_id uuid primary key references public.companies (id) on delete cascade,
  enabled boolean not null default false,
  office_line text not null default '',
  livekit_outbound_trunk_id text not null default '',
  livekit_inbound_trunk_id text not null default '',
  livekit_dispatch_rule_id text not null default '',
  webhook_token text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists calling_settings_webhook_token_key
  on public.calling_settings (webhook_token)
  where webhook_token <> '';

create table if not exists public.call_endpoints (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  staff_id uuid not null references public.team_members (id) on delete cascade,
  kind text not null check (kind in ('softphone', 'cell', 'app')),
  phone text not null default '',
  enabled boolean not null default true,
  priority integer not null default 100,
  ring_timeout_seconds integer not null default 25
    check (ring_timeout_seconds >= 5 and ring_timeout_seconds <= 120),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (staff_id, kind)
);

create index if not exists call_endpoints_company_idx
  on public.call_endpoints (company_id);
create index if not exists call_endpoints_staff_idx
  on public.call_endpoints (staff_id);

create table if not exists public.call_queues (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  name text not null,
  strategy text not null default 'simultaneous'
    check (strategy in ('simultaneous')),
  fallback text not null default 'missed_log'
    check (fallback in ('none', 'missed_log', 'voice_agent')),
  fallback_voice_agent_staff_id uuid references public.team_members (id) on delete set null,
  ring_timeout_seconds integer not null default 25
    check (ring_timeout_seconds >= 5 and ring_timeout_seconds <= 120),
  enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists call_queues_company_idx
  on public.call_queues (company_id);

create table if not exists public.call_queue_members (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  queue_id uuid not null references public.call_queues (id) on delete cascade,
  staff_id uuid not null references public.team_members (id) on delete cascade,
  use_softphone boolean not null default true,
  use_cell boolean not null default true,
  use_app boolean not null default true,
  created_at timestamptz not null default now(),
  unique (queue_id, staff_id)
);

create index if not exists call_queue_members_company_idx
  on public.call_queue_members (company_id);
create index if not exists call_queue_members_queue_idx
  on public.call_queue_members (queue_id);

create table if not exists public.call_routes (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  match_number text not null default '',
  target_type text not null check (target_type in ('queue', 'staff')),
  target_queue_id uuid references public.call_queues (id) on delete cascade,
  target_staff_id uuid references public.team_members (id) on delete cascade,
  priority integer not null default 100,
  enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (
    (target_type = 'queue' and target_queue_id is not null and target_staff_id is null)
    or (target_type = 'staff' and target_staff_id is not null and target_queue_id is null)
  )
);

create index if not exists call_routes_company_idx
  on public.call_routes (company_id);

create table if not exists public.call_sessions (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  direction text not null check (direction in ('inbound', 'outbound')),
  room_name text not null,
  from_number text not null default '',
  to_number text not null default '',
  status text not null default 'ringing'
    check (status in ('ringing', 'active', 'ended', 'missed', 'failed', 'transferred')),
  queue_id uuid references public.call_queues (id) on delete set null,
  answered_staff_id uuid references public.team_members (id) on delete set null,
  contact_id uuid references public.contacts (id) on delete set null,
  job_id uuid references public.jobs (id) on delete set null,
  opportunity_id uuid references public.opportunities (id) on delete set null,
  caller_participant_identity text not null default '',
  livekit_sip_call_id text not null default '',
  disposition text not null default '',
  duration_seconds integer,
  metadata jsonb not null default '{}'::jsonb,
  started_at timestamptz not null default now(),
  answered_at timestamptz,
  ended_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists call_sessions_room_name_key
  on public.call_sessions (room_name);
create index if not exists call_sessions_company_started_idx
  on public.call_sessions (company_id, started_at desc);
create index if not exists call_sessions_status_idx
  on public.call_sessions (company_id, status);

create table if not exists public.call_legs (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  session_id uuid not null references public.call_sessions (id) on delete cascade,
  staff_id uuid references public.team_members (id) on delete set null,
  kind text not null check (kind in ('softphone', 'cell', 'app', 'pstn', 'transfer')),
  phone text not null default '',
  participant_identity text not null default '',
  status text not null default 'ringing'
    check (status in ('ringing', 'answered', 'cancelled', 'missed', 'failed', 'ended')),
  started_at timestamptz not null default now(),
  answered_at timestamptz,
  ended_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists call_legs_session_idx on public.call_legs (session_id);
create index if not exists call_legs_staff_status_idx
  on public.call_legs (staff_id, status)
  where staff_id is not null;
create index if not exists call_legs_company_idx on public.call_legs (company_id);

alter table public.calling_settings enable row level security;
alter table public.call_endpoints enable row level security;
alter table public.call_queues enable row level security;
alter table public.call_queue_members enable row level security;
alter table public.call_routes enable row level security;
alter table public.call_sessions enable row level security;
alter table public.call_legs enable row level security;

drop policy if exists "company isolation" on public.calling_settings;
create policy "company isolation" on public.calling_settings
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

drop policy if exists "company isolation" on public.call_endpoints;
create policy "company isolation" on public.call_endpoints
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

drop policy if exists "company isolation" on public.call_queues;
create policy "company isolation" on public.call_queues
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

drop policy if exists "company isolation" on public.call_queue_members;
create policy "company isolation" on public.call_queue_members
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

drop policy if exists "company isolation" on public.call_routes;
create policy "company isolation" on public.call_routes
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

drop policy if exists "company isolation" on public.call_sessions;
create policy "company isolation" on public.call_sessions
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

drop policy if exists "company isolation" on public.call_legs;
create policy "company isolation" on public.call_legs
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

create or replace function public.calling_phone_key(value text)
returns text
language sql
immutable
as $$
  select right(regexp_replace(coalesce(value, ''), '\D', '', 'g'), 10);
$$;

create or replace function public.calling_admin_company_id()
returns uuid
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_company uuid;
  v_role text;
begin
  if auth.uid() is null then
    return null;
  end if;
  select profile.company_id, profile.role::text
    into v_company, v_role
  from public.profiles profile
  where profile.id = auth.uid()
  limit 1;
  if v_company is null then
    return null;
  end if;
  if v_role is distinct from 'company_admin' then
    return null;
  end if;
  return v_company;
end;
$$;

create or replace function public.calling_mint_webhook_token()
returns text
language plpgsql
as $$
begin
  return encode(gen_random_bytes(24), 'hex');
end;
$$;

create or replace function public.calling_company_status()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_company uuid;
  v_name text;
  settings public.calling_settings%rowtype;
begin
  v_company := public.calling_admin_company_id();
  if v_company is null then
    return jsonb_build_object('ok', false, 'error', 'Only a company admin can view calling settings.');
  end if;
  select companies.name into v_name from public.companies where id = v_company;
  select * into settings from public.calling_settings where company_id = v_company;
  if not found then
    return jsonb_build_object(
      'ok', true,
      'enabled', false,
      'companyName', coalesce(v_name, ''),
      'officeLine', '',
      'livekitOutboundTrunkId', '',
      'livekitInboundTrunkId', '',
      'livekitDispatchRuleId', '',
      'webhookToken', '',
      'configured', false
    );
  end if;
  return jsonb_build_object(
    'ok', true,
    'enabled', settings.enabled,
    'companyName', coalesce(v_name, ''),
    'officeLine', coalesce(settings.office_line, ''),
    'livekitOutboundTrunkId', coalesce(settings.livekit_outbound_trunk_id, ''),
    'livekitInboundTrunkId', coalesce(settings.livekit_inbound_trunk_id, ''),
    'livekitDispatchRuleId', coalesce(settings.livekit_dispatch_rule_id, ''),
    'webhookToken', coalesce(settings.webhook_token, ''),
    'configured', settings.enabled
      and settings.office_line <> ''
      and settings.livekit_outbound_trunk_id <> ''
  );
end;
$$;

create or replace function public.calling_company_save(
  p_enabled boolean,
  p_office_line text,
  p_livekit_outbound_trunk_id text default '',
  p_livekit_inbound_trunk_id text default '',
  p_livekit_dispatch_rule_id text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company uuid;
  settings public.calling_settings%rowtype;
  v_token text;
begin
  v_company := public.calling_admin_company_id();
  if v_company is null then
    return jsonb_build_object('ok', false, 'error', 'Only a company admin can change calling settings.');
  end if;

  select * into settings from public.calling_settings where company_id = v_company;
  if found and settings.webhook_token <> '' then
    v_token := settings.webhook_token;
  else
    v_token := public.calling_mint_webhook_token();
  end if;

  insert into public.calling_settings (
    company_id,
    enabled,
    office_line,
    livekit_outbound_trunk_id,
    livekit_inbound_trunk_id,
    livekit_dispatch_rule_id,
    webhook_token,
    updated_at
  ) values (
    v_company,
    coalesce(p_enabled, false),
    coalesce(trim(p_office_line), ''),
    coalesce(trim(p_livekit_outbound_trunk_id), ''),
    coalesce(trim(p_livekit_inbound_trunk_id), ''),
    coalesce(trim(p_livekit_dispatch_rule_id), ''),
    v_token,
    now()
  )
  on conflict (company_id) do update
  set
    enabled = excluded.enabled,
    office_line = excluded.office_line,
    livekit_outbound_trunk_id = excluded.livekit_outbound_trunk_id,
    livekit_inbound_trunk_id = excluded.livekit_inbound_trunk_id,
    livekit_dispatch_rule_id = excluded.livekit_dispatch_rule_id,
    webhook_token = case
      when calling_settings.webhook_token <> '' then calling_settings.webhook_token
      else excluded.webhook_token
    end,
    updated_at = now();

  return public.calling_company_status();
end;
$$;

create or replace function public.calling_inbound_company(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  settings public.calling_settings%rowtype;
begin
  if trim(coalesce(p_token, '')) = '' then
    return jsonb_build_object('ok', false, 'error', 'Missing webhook token.');
  end if;
  select * into settings
  from public.calling_settings
  where webhook_token = trim(p_token)
  limit 1;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'Unknown webhook.');
  end if;
  return jsonb_build_object(
    'ok', true,
    'companyId', settings.company_id,
    'enabled', settings.enabled,
    'officeLine', settings.office_line,
    'livekitOutboundTrunkId', settings.livekit_outbound_trunk_id,
    'livekitInboundTrunkId', settings.livekit_inbound_trunk_id,
    'livekitDispatchRuleId', settings.livekit_dispatch_rule_id
  );
end;
$$;

create or replace function public.calling_settings_for_company(p_company uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  settings public.calling_settings%rowtype;
begin
  select * into settings from public.calling_settings where company_id = p_company;
  if not found then
    return jsonb_build_object('ok', true, 'configured', false, 'enabled', false);
  end if;
  return jsonb_build_object(
    'ok', true,
    'configured', settings.enabled
      and settings.office_line <> ''
      and settings.livekit_outbound_trunk_id <> '',
    'enabled', settings.enabled,
    'officeLine', settings.office_line,
    'livekitOutboundTrunkId', settings.livekit_outbound_trunk_id,
    'livekitInboundTrunkId', settings.livekit_inbound_trunk_id,
    'livekitDispatchRuleId', settings.livekit_dispatch_rule_id,
    'webhookToken', settings.webhook_token
  );
end;
$$;

create or replace function public.calling_match_contact(p_company uuid, p_phone text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  phone_key text := public.calling_phone_key(p_phone);
  contact_row public.contacts%rowtype;
  job_id uuid;
  opp_id uuid;
begin
  if phone_key = '' or length(phone_key) < 7 then
    return jsonb_build_object('ok', true, 'matched', false);
  end if;

  select * into contact_row
  from public.contacts
  where company_id = p_company
    and public.calling_phone_key(phone) = phone_key
  order by name asc
  limit 1;

  if not found then
    return jsonb_build_object('ok', true, 'matched', false);
  end if;

  select j.id into job_id
  from public.jobs j
  where j.company_id = p_company
    and (
      j.primary_contact_id = contact_row.id
      or contact_row.id = any (coalesce(j.related_contact_ids, '{}'::uuid[]))
    )
    and j.status::text is distinct from 'lost'
  order by j.created_at desc
  limit 1;

  if job_id is null then
    select o.id into opp_id
    from public.opportunities o
    where o.company_id = p_company
      and o.primary_contact_id = contact_row.id
      and o.stage::text not in ('lost', 'unqualified')
    order by o.created_at desc
    limit 1;
  end if;

  return jsonb_build_object(
    'ok', true,
    'matched', true,
    'contactId', contact_row.id,
    'contactName', contact_row.name,
    'jobId', job_id,
    'opportunityId', opp_id
  );
end;
$$;

create or replace function public.calling_resolve_route(p_company uuid, p_to_number text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  route public.call_routes%rowtype;
  phone_key text := public.calling_phone_key(p_to_number);
  settings public.calling_settings%rowtype;
begin
  select * into settings from public.calling_settings where company_id = p_company;
  if not found or not settings.enabled then
    return jsonb_build_object('ok', false, 'error', 'Calling is not enabled for this office.');
  end if;

  select * into route
  from public.call_routes
  where company_id = p_company
    and enabled
    and (
      public.calling_phone_key(match_number) = phone_key
      or trim(match_number) = ''
      or trim(match_number) = '*'
    )
  order by
    case
      when public.calling_phone_key(match_number) = phone_key and phone_key <> '' then 0
      else 1
    end,
    priority asc,
    created_at asc
  limit 1;

  if not found then
    return jsonb_build_object(
      'ok', true,
      'targetType', 'office',
      'officeLine', settings.office_line,
      'queueId', null,
      'staffId', null
    );
  end if;

  return jsonb_build_object(
    'ok', true,
    'targetType', route.target_type,
    'queueId', route.target_queue_id,
    'staffId', route.target_staff_id,
    'routeId', route.id,
    'officeLine', settings.office_line
  );
end;
$$;

create or replace function public.calling_ring_targets(p_company uuid, p_queue_id uuid, p_staff_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  targets jsonb := '[]'::jsonb;
  member record;
  endpoint record;
  staff_phone text;
begin
  if p_queue_id is not null then
    for member in
      select m.*, tm.phone as staff_phone, tm.locked, tm.name as staff_name
      from public.call_queue_members m
      join public.team_members tm on tm.id = m.staff_id
      where m.company_id = p_company
        and m.queue_id = p_queue_id
        and tm.locked is distinct from true
    loop
      if member.use_softphone then
        select * into endpoint
        from public.call_endpoints
        where company_id = p_company
          and staff_id = member.staff_id
          and kind = 'softphone'
        limit 1;
        if not found or endpoint.enabled then
          targets := targets || jsonb_build_array(jsonb_build_object(
            'staffId', member.staff_id,
            'staffName', member.staff_name,
            'kind', 'softphone',
            'phone', '',
            'ringTimeoutSeconds', coalesce(endpoint.ring_timeout_seconds, 25)
          ));
        end if;
      end if;

      if member.use_app then
        select * into endpoint
        from public.call_endpoints
        where company_id = p_company
          and staff_id = member.staff_id
          and kind = 'app'
          and enabled
        limit 1;
        if found then
          targets := targets || jsonb_build_array(jsonb_build_object(
            'staffId', member.staff_id,
            'staffName', member.staff_name,
            'kind', 'app',
            'phone', '',
            'ringTimeoutSeconds', coalesce(endpoint.ring_timeout_seconds, 25)
          ));
        end if;
      end if;

      if member.use_cell then
        select * into endpoint
        from public.call_endpoints
        where company_id = p_company
          and staff_id = member.staff_id
          and kind = 'cell'
          and enabled
        limit 1;
        staff_phone := coalesce(nullif(trim(endpoint.phone), ''), nullif(trim(member.staff_phone), ''), '');
        if staff_phone <> '' then
          targets := targets || jsonb_build_array(jsonb_build_object(
            'staffId', member.staff_id,
            'staffName', member.staff_name,
            'kind', 'cell',
            'phone', staff_phone,
            'ringTimeoutSeconds', coalesce(endpoint.ring_timeout_seconds, 25)
          ));
        end if;
      end if;
    end loop;
  elsif p_staff_id is not null then
    select tm.phone into staff_phone
    from public.team_members tm
    where tm.id = p_staff_id
      and tm.company_id = p_company
      and tm.locked is distinct from true
    limit 1;

    if found then
      for endpoint in
        select *
        from public.call_endpoints
        where company_id = p_company
          and staff_id = p_staff_id
          and enabled
        order by priority asc, kind
      loop
        targets := targets || jsonb_build_array(jsonb_build_object(
          'staffId', p_staff_id,
          'kind', endpoint.kind,
          'phone', case
            when endpoint.kind = 'cell' then coalesce(nullif(trim(endpoint.phone), ''), nullif(trim(staff_phone), ''), '')
            else ''
          end,
          'ringTimeoutSeconds', endpoint.ring_timeout_seconds
        ));
      end loop;

      if targets = '[]'::jsonb then
        targets := jsonb_build_array(
          jsonb_build_object('staffId', p_staff_id, 'kind', 'softphone', 'phone', '', 'ringTimeoutSeconds', 25)
        );
        if coalesce(staff_phone, '') <> '' then
          targets := targets || jsonb_build_array(jsonb_build_object(
            'staffId', p_staff_id,
            'kind', 'cell',
            'phone', staff_phone,
            'ringTimeoutSeconds', 25
          ));
        end if;
      end if;
    end if;
  end if;

  return jsonb_build_object('ok', true, 'targets', targets);
end;
$$;

create or replace function public.calling_start_session(
  p_company uuid,
  p_direction text,
  p_room_name text,
  p_from_number text,
  p_to_number text,
  p_queue_id uuid default null,
  p_caller_participant_identity text default '',
  p_livekit_sip_call_id text default '',
  p_metadata jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  match jsonb;
  session_id uuid;
begin
  if p_company is null or trim(coalesce(p_room_name, '')) = '' then
    return jsonb_build_object('ok', false, 'error', 'Missing company or room.');
  end if;

  match := public.calling_match_contact(p_company, case when p_direction = 'inbound' then p_from_number else p_to_number end);

  insert into public.call_sessions (
    company_id,
    direction,
    room_name,
    from_number,
    to_number,
    status,
    queue_id,
    contact_id,
    job_id,
    opportunity_id,
    caller_participant_identity,
    livekit_sip_call_id,
    metadata
  ) values (
    p_company,
    p_direction,
    trim(p_room_name),
    coalesce(trim(p_from_number), ''),
    coalesce(trim(p_to_number), ''),
    'ringing',
    p_queue_id,
    nullif(match->>'contactId', '')::uuid,
    nullif(match->>'jobId', '')::uuid,
    nullif(match->>'opportunityId', '')::uuid,
    coalesce(trim(p_caller_participant_identity), ''),
    coalesce(trim(p_livekit_sip_call_id), ''),
    coalesce(p_metadata, '{}'::jsonb)
  )
  returning id into session_id;

  return jsonb_build_object(
    'ok', true,
    'sessionId', session_id,
    'contactId', match->>'contactId',
    'contactName', match->>'contactName',
    'jobId', match->>'jobId',
    'opportunityId', match->>'opportunityId'
  );
end;
$$;

create or replace function public.calling_add_leg(
  p_session_id uuid,
  p_staff_id uuid,
  p_kind text,
  p_phone text default '',
  p_participant_identity text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  session public.call_sessions%rowtype;
  leg_id uuid;
begin
  select * into session from public.call_sessions where id = p_session_id;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'Unknown call session.');
  end if;

  insert into public.call_legs (
    company_id, session_id, staff_id, kind, phone, participant_identity, status
  ) values (
    session.company_id,
    p_session_id,
    p_staff_id,
    p_kind,
    coalesce(trim(p_phone), ''),
    coalesce(trim(p_participant_identity), ''),
    'ringing'
  )
  returning id into leg_id;

  return jsonb_build_object('ok', true, 'legId', leg_id);
end;
$$;

create or replace function public.calling_answer_leg(
  p_leg_id uuid,
  p_participant_identity text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  leg public.call_legs%rowtype;
  session public.call_sessions%rowtype;
  cancelled uuid[];
begin
  select * into leg from public.call_legs where id = p_leg_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'Unknown call leg.');
  end if;

  select * into session from public.call_sessions where id = leg.session_id for update;
  if session.status in ('ended', 'missed', 'failed', 'transferred') then
    return jsonb_build_object('ok', false, 'error', 'Call already ended.', 'sessionStatus', session.status);
  end if;
  if session.status = 'active' and session.answered_staff_id is distinct from leg.staff_id then
    update public.call_legs
    set status = 'cancelled', ended_at = now(), updated_at = now()
    where id = leg.id and status = 'ringing';
    return jsonb_build_object('ok', false, 'error', 'Another endpoint already answered.', 'winner', false);
  end if;

  update public.call_legs
  set
    status = 'answered',
    answered_at = coalesce(answered_at, now()),
    participant_identity = case
      when trim(coalesce(p_participant_identity, '')) <> '' then trim(p_participant_identity)
      else participant_identity
    end,
    updated_at = now()
  where id = leg.id;

  update public.call_sessions
  set
    status = 'active',
    answered_staff_id = leg.staff_id,
    answered_at = coalesce(answered_at, now()),
    updated_at = now()
  where id = session.id;

  with cancelled_rows as (
    update public.call_legs
    set status = 'cancelled', ended_at = now(), updated_at = now()
    where session_id = session.id
      and id <> leg.id
      and status = 'ringing'
    returning id
  )
  select coalesce(array_agg(id), '{}') into cancelled from cancelled_rows;

  return jsonb_build_object(
    'ok', true,
    'winner', true,
    'sessionId', session.id,
    'legId', leg.id,
    'staffId', leg.staff_id,
    'cancelledLegIds', to_jsonb(cancelled),
    'roomName', session.room_name,
    'callerParticipantIdentity', session.caller_participant_identity
  );
end;
$$;

create or replace function public.calling_end_session(
  p_session_id uuid,
  p_status text default 'ended',
  p_disposition text default '',
  p_duration_seconds integer default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  session public.call_sessions%rowtype;
  final_status text := coalesce(nullif(trim(p_status), ''), 'ended');
begin
  select * into session from public.call_sessions where id = p_session_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'Unknown call session.');
  end if;

  if session.status = 'ringing' and final_status = 'ended' then
    final_status := 'missed';
  end if;

  update public.call_sessions
  set
    status = final_status,
    disposition = coalesce(trim(p_disposition), disposition),
    duration_seconds = coalesce(p_duration_seconds, duration_seconds),
    ended_at = coalesce(ended_at, now()),
    updated_at = now()
  where id = session.id;

  update public.call_legs
  set
    status = case
      when status = 'answered' then 'ended'
      when status = 'ringing' then 'missed'
      else status
    end,
    ended_at = coalesce(ended_at, now()),
    updated_at = now()
  where session_id = session.id
    and status in ('ringing', 'answered');

  return jsonb_build_object('ok', true, 'sessionId', session.id, 'status', final_status);
end;
$$;

create or replace function public.calling_log_activity(p_session_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  session public.call_sessions%rowtype;
  body text;
  author_name text := 'Phone';
  entity_type text;
  entity_id uuid;
begin
  select * into session from public.call_sessions where id = p_session_id;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'Unknown call session.');
  end if;

  if session.answered_staff_id is not null then
    select name into author_name from public.team_members where id = session.answered_staff_id;
  end if;

  body := case session.direction
    when 'inbound' then 'Inbound call'
    else 'Outbound call'
  end;
  body := body || ' ' || case session.status
    when 'missed' then 'missed'
    when 'failed' then 'failed'
    when 'transferred' then 'transferred'
    else 'completed'
  end;
  if session.from_number <> '' then
    body := body || ' from ' || session.from_number;
  end if;
  if session.to_number <> '' then
    body := body || ' to ' || session.to_number;
  end if;
  if session.duration_seconds is not null then
    body := body || ' (' || session.duration_seconds::text || 's)';
  end if;
  if session.disposition <> '' then
    body := body || '. ' || session.disposition;
  end if;

  if session.job_id is not null then
    entity_type := 'job';
    entity_id := session.job_id;
  elsif session.opportunity_id is not null then
    entity_type := 'opportunity';
    entity_id := session.opportunity_id;
  elsif session.contact_id is not null then
    entity_type := 'contact';
    entity_id := session.contact_id;
  else
    return jsonb_build_object('ok', true, 'logged', false);
  end if;

  insert into public.activities (company_id, entity_type, entity_id, type, body, author)
  values (
    session.company_id,
    entity_type,
    entity_id,
    'call',
    body,
    coalesce(nullif(trim(author_name), ''), 'Phone')
  );

  return jsonb_build_object('ok', true, 'logged', true, 'entityType', entity_type, 'entityId', entity_id);
end;
$$;

create or replace function public.calling_ensure_default_endpoints(p_staff_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  member public.team_members%rowtype;
begin
  select * into member from public.team_members where id = p_staff_id;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'Unknown seat.');
  end if;

  insert into public.call_endpoints (company_id, staff_id, kind, phone, enabled)
  values
    (member.company_id, member.id, 'softphone', '', true),
    (member.company_id, member.id, 'cell', coalesce(member.phone, ''), true),
    (member.company_id, member.id, 'app', '', false)
  on conflict (staff_id, kind) do nothing;

  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.calling_get_session(p_session_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  session public.call_sessions%rowtype;
begin
  select * into session from public.call_sessions where id = p_session_id;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'Unknown call session.');
  end if;
  return jsonb_build_object(
    'ok', true,
    'id', session.id,
    'companyId', session.company_id,
    'direction', session.direction,
    'roomName', session.room_name,
    'fromNumber', session.from_number,
    'toNumber', session.to_number,
    'status', session.status,
    'queueId', session.queue_id,
    'answeredStaffId', session.answered_staff_id,
    'contactId', session.contact_id,
    'jobId', session.job_id,
    'opportunityId', session.opportunity_id,
    'callerParticipantIdentity', session.caller_participant_identity,
    'disposition', session.disposition,
    'durationSeconds', session.duration_seconds,
    'startedAt', session.started_at,
    'answeredAt', session.answered_at,
    'endedAt', session.ended_at
  );
end;
$$;

create or replace function public.calling_get_leg(p_leg_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  leg public.call_legs%rowtype;
begin
  select * into leg from public.call_legs where id = p_leg_id;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'Unknown call leg.');
  end if;
  return jsonb_build_object(
    'ok', true,
    'id', leg.id,
    'companyId', leg.company_id,
    'sessionId', leg.session_id,
    'staffId', leg.staff_id,
    'kind', leg.kind,
    'phone', leg.phone,
    'participantIdentity', leg.participant_identity,
    'status', leg.status
  );
end;
$$;

create or replace function public.calling_set_leg_identity(p_leg_id uuid, p_identity text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.call_legs
  set participant_identity = coalesce(trim(p_identity), ''), updated_at = now()
  where id = p_leg_id;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'Unknown call leg.');
  end if;
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.calling_fail_leg(p_leg_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.call_legs
  set status = 'failed', ended_at = coalesce(ended_at, now()), updated_at = now()
  where id = p_leg_id and status = 'ringing';
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.calling_queue_fallback(p_queue_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  queue public.call_queues%rowtype;
begin
  if p_queue_id is null then
    return jsonb_build_object('ok', true, 'fallback', 'missed_log', 'voiceStaffId', null);
  end if;
  select * into queue from public.call_queues where id = p_queue_id;
  if not found then
    return jsonb_build_object('ok', true, 'fallback', 'missed_log', 'voiceStaffId', null);
  end if;
  return jsonb_build_object(
    'ok', true,
    'fallback', queue.fallback,
    'voiceStaffId', queue.fallback_voice_agent_staff_id
  );
end;
$$;

create or replace function public.calling_voice_agent_number(p_company uuid, p_staff_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  agent public.voice_agents%rowtype;
begin
  select * into agent
  from public.voice_agents
  where company_id = p_company
    and staff_id = p_staff_id
    and enabled
  limit 1;
  if not found then
    return jsonb_build_object('ok', true, 'number', '');
  end if;
  return jsonb_build_object('ok', true, 'number', coalesce(agent.inbound_number, ''));
end;
$$;

create or replace function public.calling_find_session_by_room(p_room_name text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  session public.call_sessions%rowtype;
begin
  select * into session
  from public.call_sessions
  where room_name = trim(p_room_name)
  order by started_at desc
  limit 1;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'Unknown room.');
  end if;
  return public.calling_get_session(session.id);
end;
$$;

create or replace function public.calling_incoming_for_staff(p_staff_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_company uuid;
  payload jsonb := '[]'::jsonb;
  row record;
begin
  if auth.uid() is null then
    return jsonb_build_object('ok', false, 'error', 'Sign in.');
  end if;
  select company_id into v_company from public.profiles where id = auth.uid();
  if v_company is null then
    return jsonb_build_object('ok', false, 'error', 'Missing company.');
  end if;

  for row in
    select
      leg.id as leg_id,
      leg.session_id,
      leg.kind,
      session.room_name,
      session.from_number,
      session.to_number,
      session.started_at,
      contact.name as contact_name
    from public.call_legs leg
    join public.call_sessions session on session.id = leg.session_id
    left join public.contacts contact on contact.id = session.contact_id
    where leg.company_id = v_company
      and leg.staff_id = p_staff_id
      and leg.status = 'ringing'
      and session.status = 'ringing'
      and leg.kind in ('softphone', 'app')
    order by leg.started_at desc
    limit 20
  loop
    payload := payload || jsonb_build_array(jsonb_build_object(
      'legId', row.leg_id,
      'sessionId', row.session_id,
      'kind', row.kind,
      'roomName', row.room_name,
      'fromNumber', row.from_number,
      'toNumber', row.to_number,
      'contactName', row.contact_name,
      'startedAt', row.started_at
    ));
  end loop;

  return jsonb_build_object('ok', true, 'incoming', payload);
end;
$$;

grant execute on function public.calling_company_status() to authenticated;
grant execute on function public.calling_company_save(boolean, text, text, text, text) to authenticated;
grant execute on function public.calling_inbound_company(text) to anon, authenticated, service_role;
grant execute on function public.calling_settings_for_company(uuid) to anon, authenticated, service_role;
grant execute on function public.calling_match_contact(uuid, text) to anon, authenticated, service_role;
grant execute on function public.calling_resolve_route(uuid, text) to anon, authenticated, service_role;
grant execute on function public.calling_ring_targets(uuid, uuid, uuid) to anon, authenticated, service_role;
grant execute on function public.calling_start_session(uuid, text, text, text, text, uuid, text, text, jsonb) to anon, authenticated, service_role;
grant execute on function public.calling_add_leg(uuid, uuid, text, text, text) to anon, authenticated, service_role;
grant execute on function public.calling_answer_leg(uuid, text) to anon, authenticated, service_role;
grant execute on function public.calling_end_session(uuid, text, text, integer) to anon, authenticated, service_role;
grant execute on function public.calling_log_activity(uuid) to anon, authenticated, service_role;
grant execute on function public.calling_ensure_default_endpoints(uuid) to authenticated;
grant execute on function public.calling_get_session(uuid) to anon, authenticated, service_role;
grant execute on function public.calling_get_leg(uuid) to anon, authenticated, service_role;
grant execute on function public.calling_set_leg_identity(uuid, text) to anon, authenticated, service_role;
grant execute on function public.calling_fail_leg(uuid) to anon, authenticated, service_role;
grant execute on function public.calling_queue_fallback(uuid) to anon, authenticated, service_role;
grant execute on function public.calling_voice_agent_number(uuid, uuid) to anon, authenticated, service_role;
grant execute on function public.calling_find_session_by_room(text) to anon, authenticated, service_role;
grant execute on function public.calling_incoming_for_staff(uuid) to authenticated;

-- ========== 20261010170000_pipeline_unqualified.sql ==========
-- Unqualified is a pipeline outcome, separate from Lost and from Deleted.
-- Existing databases skip CREATE TYPE, so this ALTER is required.
-- The new value is committed in this migration before later functions use it.

alter type public.pipeline_stage add value if not exists 'unqualified';

-- ========== 20261010170100_unqualified_stage_behavior.sql ==========
-- Use unqualified once the enum value from 20261010170000 is committed.
-- Unqualified parks a job the same way Lost does, and open-pursuit matching skips it.
-- Close rate stays won versus lost; this stage is not a loss.

create or replace function public.automation_apply_job(
  p_job_id uuid,
  p_set_value boolean,
  p_value numeric,
  p_stage text,
  p_note text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company uuid;
  v_opp uuid;
  v_status public.job_status;
  v_stage public.pipeline_stage;
  v_set_stage boolean := false;
begin
  select company_id, opportunity_id into v_company, v_opp
  from public.jobs
  where id = p_job_id;
  if v_company is null then
    return jsonb_build_object('ok', false, 'error', 'That job is gone.');
  end if;

  if p_set_value then
    update public.jobs
    set contract_value = coalesce(p_value, 0)
    where id = p_job_id;
    if v_opp is not null then
      update public.opportunities
      set value = coalesce(p_value, 0)
      where id = v_opp;
    end if;
  end if;

  if coalesce(p_stage, '') <> '' then
    if p_stage = 'lead' then
      v_status := 'precon'; v_stage := 'pursuing'; v_set_stage := true;
    elsif p_stage = 'proposal_sent' then
      v_status := 'precon'; v_stage := 'bid_submitted'; v_set_stage := true;
    elsif p_stage = 'supplementing' or p_stage = 'estimating' then
      v_status := 'precon'; v_stage := 'supplementing'; v_set_stage := true;
    elsif p_stage = 'in_progress' then
      v_status := 'in_progress'; v_stage := 'awarded'; v_set_stage := true;
    elsif p_stage = 'punch' then
      v_status := 'punch'; v_stage := 'awarded'; v_set_stage := true;
    elsif p_stage = 'complete' then
      v_status := 'complete'; v_stage := 'awarded'; v_set_stage := true;
    elsif p_stage = 'on_hold' then
      v_status := 'on_hold'; v_set_stage := false;
    elsif p_stage = 'lost' then
      v_status := 'on_hold'; v_stage := 'lost'; v_set_stage := true;
    elsif p_stage = 'unqualified' then
      v_status := 'on_hold'; v_stage := 'unqualified'; v_set_stage := true;
    else
      return jsonb_build_object('ok', false, 'error', 'Pick a stage.');
    end if;
    update public.jobs set status = v_status where id = p_job_id;
    if v_set_stage and v_opp is not null then
      update public.opportunities set stage = v_stage where id = v_opp;
    end if;
  end if;

  if coalesce(trim(p_note), '') <> '' then
    insert into public.activities (company_id, entity_type, entity_id, type, body, author)
    values (v_company, 'job', p_job_id, 'note', trim(p_note), 'Automation');
  end if;

  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.voice_agent_intake(
  p_token text,
  p_phone text,
  p_first_name text default '',
  p_last_name text default '',
  p_email text default '',
  p_street text default '',
  p_city text default '',
  p_state text default 'TX',
  p_postal_code text default '',
  p_notes text default '',
  p_transcript text default '',
  p_duration_seconds integer default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  agent public.voice_agents%rowtype;
  called public.team_members%rowtype;
  owner_row public.team_members%rowtype;
  phone_key text;
  contact_row public.contacts%rowtype;
  job_row public.jobs%rowtype;
  opp_row public.opportunities%rowtype;
  past_job public.jobs%rowtype;
  past_owner public.team_members%rowtype;
  action text;
  match_kind text;
  owner_id uuid;
  originator_id uuid;
  full_name text;
  site text;
  lead_name text;
  job_code text;
  activity_body text;
  notify_sms text;
  author_name text;
  duration_note text := '';
  notes_note text := '';
  transcript_note text := '';
begin
  if coalesce(nullif(trim(p_token), ''), '') = '' then
    return jsonb_build_object('ok', false, 'error', 'Missing agent token.');
  end if;

  select * into agent
  from public.voice_agents
  where webhook_token = trim(p_token)
  limit 1;
  if not found or not agent.enabled then
    return jsonb_build_object('ok', false, 'error', 'Unknown or disabled voice agent.');
  end if;

  select * into called
  from public.team_members
  where id = agent.staff_id
  limit 1;
  if not found or called.locked then
    return jsonb_build_object('ok', false, 'error', 'That project manager seat is locked.');
  end if;

  phone_key := public.voice_phone_key(p_phone);
  if length(phone_key) < 7 then
    return jsonb_build_object('ok', false, 'error', 'Need a phone number to match or open a lead.');
  end if;

  select c.* into contact_row
  from public.contacts c
  where c.company_id = agent.company_id
    and length(public.voice_phone_key(c.phone)) >= 7
    and (
      public.voice_phone_key(c.phone) = phone_key
      or (
        length(phone_key) >= 10
        and public.voice_phone_key(c.phone) = phone_key
      )
    )
  order by case when public.voice_phone_key(c.phone) = phone_key then 0 else 1 end
  limit 1;

  if contact_row.id is not null then
    select j.* into job_row
    from public.jobs j
    left join public.opportunities o on o.id = j.opportunity_id
    where j.company_id = agent.company_id
      and j.deleted_at is null
      and j.status <> 'complete'
      and (
        j.primary_contact_id = contact_row.id
        or contact_row.id = any (coalesce(j.related_contact_ids, '{}'))
        or o.primary_contact_id = contact_row.id
      )
    order by j.created_at desc
    limit 1;

    if job_row.id is null then
      select o.* into opp_row
      from public.opportunities o
      where o.company_id = agent.company_id
        and o.stage not in ('lost', 'unqualified')
        and o.primary_contact_id = contact_row.id
      order by o.created_at desc
      limit 1;
    end if;
  end if;

  originator_id := called.id;

  if job_row.id is not null then
    action := 'attach';
    match_kind := 'open_job';
    owner_id := coalesce(job_row.owner_staff_id, called.id);
    opp_row := null;
    select * into opp_row from public.opportunities where id = job_row.opportunity_id;
  elsif opp_row.id is not null then
    action := 'attach';
    match_kind := 'open_job';
    owner_id := coalesce(opp_row.owner_staff_id, called.id);
  else
    action := 'create';
    match_kind := 'unknown';
    owner_id := called.id;
    if contact_row.id is not null then
      select j.* into past_job
      from public.jobs j
      left join public.opportunities o on o.id = j.opportunity_id
      where j.company_id = agent.company_id
        and (
          j.primary_contact_id = contact_row.id
          or contact_row.id = any (coalesce(j.related_contact_ids, '{}'))
          or o.primary_contact_id = contact_row.id
        )
      order by coalesce(j.substantial_completion, j.start_date, j.created_at::text) desc
      limit 1;
      if past_job.owner_staff_id is not null then
        select * into past_owner
        from public.team_members
        where id = past_job.owner_staff_id
        limit 1;
      elsif contact_row.owner_staff_id is not null then
        select * into past_owner
        from public.team_members
        where id = contact_row.owner_staff_id
        limit 1;
      end if;
      if past_owner.id is not null and not past_owner.locked then
        owner_id := past_owner.id;
        match_kind := 'past_client';
      end if;
    end if;
  end if;

  select * into owner_row from public.team_members where id = owner_id;
  if owner_row.id is null then
    owner_row := called;
    owner_id := called.id;
  end if;

  full_name := trim(both ' ' from coalesce(nullif(trim(p_first_name), ''), '') || ' ' || coalesce(nullif(trim(p_last_name), ''), ''));
  if full_name = '' then
    full_name := coalesce(nullif(trim(contact_row.name), ''), 'Homeowner');
  end if;
  site := trim(both ' ' from concat_ws(', ',
    nullif(trim(p_street), ''),
    nullif(trim(concat_ws(' ', nullif(trim(p_city), ''), nullif(trim(coalesce(p_state, 'TX')), ''))), ''),
    nullif(trim(p_postal_code), '')
  ));
  lead_name := case
    when site <> '' then coalesce(nullif(trim(p_last_name), ''), full_name) || ' — ' || site
    else full_name
  end;

  if action = 'create' then
    if contact_row.id is null then
      insert into public.contacts (
        company_id, client_id, name, title, email, phone, owner_staff_id, is_referral_partner
      ) values (
        agent.company_id, null, full_name, 'Homeowner', coalesce(p_email, ''), coalesce(p_phone, ''),
        owner_id, false
      )
      returning * into contact_row;
    else
      update public.contacts
      set
        phone = case when coalesce(nullif(trim(p_phone), ''), '') <> '' then p_phone else phone end,
        email = case when coalesce(nullif(trim(p_email), ''), '') <> '' then p_email else email end,
        owner_staff_id = owner_id
      where id = contact_row.id
      returning * into contact_row;
    end if;

    job_code := public.voice_next_job_code(agent.company_id, owner_row.name);

    insert into public.opportunities (
      company_id, name, client_id, primary_contact_id, stage, value, location,
      project_type, market, delivery_method, estimator, owner_staff_id, originator_staff_id,
      win_probability, next_step, code, lead_source, street, city, state, postal_code, notes
    ) values (
      agent.company_id,
      lead_name,
      null,
      contact_row.id,
      'pursuing',
      0,
      coalesce(nullif(site, ''), 'Address TBD'),
      'roofing',
      'residential',
      'fixed_price',
      owner_row.name,
      owner_id,
      originator_id,
      20,
      'Call back within 5 minutes.',
      job_code,
      'phone',
      coalesce(p_street, ''),
      coalesce(p_city, ''),
      coalesce(nullif(trim(p_state), ''), 'TX'),
      coalesce(p_postal_code, ''),
      coalesce(p_notes, '')
    )
    returning * into opp_row;

    insert into public.jobs (
      company_id, opportunity_id, name, primary_contact_id, status, contract_value,
      start_date, project_manager, location, owner_staff_id, code, description,
      street, city, state, postal_code, project_type, market, lead_source
    ) values (
      agent.company_id,
      opp_row.id,
      lead_name,
      contact_row.id,
      'precon',
      0,
      current_date,
      owner_row.name,
      coalesce(nullif(site, ''), 'Address TBD'),
      owner_id,
      job_code,
      coalesce(p_notes, ''),
      coalesce(p_street, ''),
      coalesce(p_city, ''),
      coalesce(nullif(trim(p_state), ''), 'TX'),
      coalesce(p_postal_code, ''),
      'roofing',
      'residential',
      'phone'
    )
    returning * into job_row;
  else
    job_code := coalesce(job_row.code, opp_row.code, '');
    if contact_row.id is not null and coalesce(nullif(trim(p_phone), ''), '') <> '' then
      update public.contacts
      set phone = case when coalesce(nullif(trim(phone), ''), '') = '' then p_phone else phone end
      where id = contact_row.id;
    end if;
  end if;

  author_name := 'Voice · ' || called.name;
  if p_duration_seconds is not null and p_duration_seconds > 0 then
    duration_note := ' Duration ' || p_duration_seconds::text || 's.';
  end if;
  if coalesce(nullif(trim(p_notes), ''), '') <> '' then
    notes_note := ' ' || trim(p_notes);
  end if;
  if coalesce(nullif(trim(p_transcript), ''), '') <> '' then
    transcript_note := ' Transcript: ' || trim(p_transcript);
  end if;

  if action = 'attach' then
    activity_body := 'Missed call on ' || called.name || '''s line. Logged on this job; '
      || owner_row.name || ' was notified. No new card.'
      || duration_note || notes_note || transcript_note;
    notify_sms := coalesce(nullif(full_name, ''), 'A homeowner')
      || ' called ' || called.name || '''s line about '
      || coalesce(nullif(job_code, ''), 'your job')
      || '.' || notes_note || ' Logged on the job — no new card.';
  else
    activity_body := 'Missed call on ' || called.name || '''s line. Opened this lead for '
      || owner_row.name || '.'
      || duration_note || notes_note || transcript_note;
    if match_kind = 'past_client' then
      notify_sms := coalesce(nullif(full_name, ''), 'A homeowner')
        || ' called ' || called.name || '''s line. New lead '
        || job_code || ' is on your book.' || notes_note;
    else
      notify_sms := coalesce(nullif(full_name, ''), 'A homeowner')
        || ' called your line. New lead ' || job_code || ' is on your book.' || notes_note;
    end if;
  end if;

  if job_row.id is not null then
    insert into public.activities (company_id, entity_type, entity_id, type, body, author)
    values (agent.company_id, 'job', job_row.id, 'call', activity_body, author_name);
  elsif opp_row.id is not null then
    insert into public.activities (company_id, entity_type, entity_id, type, body, author)
    values (agent.company_id, 'opportunity', opp_row.id, 'call', activity_body, author_name);
  end if;

  insert into public.tasks (company_id, title, due_at, related_type, related_id, assignee, notes)
  values (
    agent.company_id,
    case
      when action = 'attach' then 'Missed call on ' || coalesce(nullif(job_code, ''), 'your job')
      else 'Call ' || full_name || ' back'
    end,
    current_date,
    case when job_row.id is not null then 'job' else 'opportunity' end,
    coalesce(job_row.id, opp_row.id),
    owner_row.name,
    notify_sms
  );

  return jsonb_build_object(
    'ok', true,
    'action', action,
    'matchKind', match_kind,
    'jobId', job_row.id,
    'opportunityId', opp_row.id,
    'contactId', contact_row.id,
    'jobCode', job_code,
    'ownerStaffId', owner_id,
    'ownerName', owner_row.name,
    'originatorStaffId', originator_id,
    'originatorName', called.name,
    'notifyStaffId', owner_id,
    'notifyName', owner_row.name,
    'notifyPhone', owner_row.phone,
    'notifySms', notify_sms,
    'author', author_name,
    'said', case
      when action = 'attach' then
        'I logged this on ' || owner_row.name || '''s job ' || coalesce(job_code, '') || '. They will follow up.'
      else
        'I opened a lead for ' || owner_row.name || ' — ' || coalesce(job_code, '') || '. They will call you back.'
    end
  );
end;
$$;

create or replace function public.ingest_inbound_text(
  p_from text,
  p_body text,
  p_handle text default '',
  p_media_url text default '',
  p_sent_at text default null,
  p_company_id uuid default null,
  p_kind text default '',
  p_detail text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_digits text;
  v_contact public.contacts%rowtype;
  v_job public.jobs%rowtype;
  v_opp_id uuid;
  v_message public.messages%rowtype;
  v_author text;
  v_body text;
  v_created timestamptz;
  v_activity_type public.activity_type := 'call';
begin
  if p_company_id is null then
    return jsonb_build_object('ok', true, 'skipped', true, 'reason', 'missing_company');
  end if;

  v_digits := public.phone_last10(p_from);
  if length(v_digits) < 10 then
    return jsonb_build_object('ok', true, 'skipped', true, 'reason', 'bad_phone');
  end if;

  v_body := trim(coalesce(p_body, ''));
  if v_body = '' and trim(coalesce(p_media_url, '')) <> '' then
    v_body := '(photo or attachment)';
  end if;
  if v_body = '' then
    return jsonb_build_object('ok', true, 'skipped', true, 'reason', 'empty');
  end if;

  v_created := now();
  begin
    if coalesce(trim(p_sent_at), '') <> '' then
      v_created := p_sent_at::timestamptz;
    end if;
  exception
    when others then
      v_created := now();
  end;

  select c.*
  into v_contact
  from public.contacts c
  where c.company_id = p_company_id
    and public.phone_last10(c.phone) = v_digits
  order by (
    select max(j.start_date)
    from public.jobs j
    where j.company_id = c.company_id
      and j.deleted_at is null
      and (
        j.primary_contact_id = c.id
        or c.id = any (coalesce(j.related_contact_ids, '{}'::uuid[]))
        or exists (
          select 1 from public.opportunities o
          where o.id = j.opportunity_id and o.primary_contact_id = c.id
        )
      )
  ) desc nulls last
  limit 1;

  if not found then
    return jsonb_build_object('ok', true, 'skipped', true, 'reason', 'no_contact');
  end if;

  if coalesce(p_handle, '') <> '' then
    select * into v_message
    from public.messages
    where company_id = v_contact.company_id and handle = p_handle
    limit 1;
    if found then
      return jsonb_build_object('ok', true, 'duplicate', true, 'id', v_message.id);
    end if;
  end if;

  select j.*
  into v_job
  from public.jobs j
  where j.company_id = v_contact.company_id
    and j.deleted_at is null
    and (
      j.primary_contact_id = v_contact.id
      or v_contact.id = any (coalesce(j.related_contact_ids, '{}'::uuid[]))
      or exists (
        select 1 from public.opportunities o
        where o.id = j.opportunity_id and o.primary_contact_id = v_contact.id
      )
    )
  order by
    case j.status
      when 'in_progress' then 0
      when 'punch' then 1
      when 'precon' then 2
      when 'on_hold' then 3
      else 4
    end,
    j.start_date desc nulls last
  limit 1;

  if v_job.id is null then
    select o.id
    into v_opp_id
    from public.opportunities o
    where o.company_id = v_contact.company_id
      and o.primary_contact_id = v_contact.id
      and o.stage not in ('lost', 'unqualified')
    order by o.created_at desc
    limit 1;
  else
    v_opp_id := v_job.opportunity_id;
  end if;

  begin
    insert into public.messages (
      company_id,
      contact_id,
      job_id,
      opportunity_id,
      direction,
      phone,
      body,
      handle,
      status,
      media_url,
      imessage_kind,
      imessage_detail,
      created_at,
      created_by
    ) values (
      v_contact.company_id,
      v_contact.id,
      v_job.id,
      v_opp_id,
      'inbound',
      coalesce(nullif(trim(p_from), ''), v_contact.phone),
      v_body,
      coalesce(p_handle, ''),
      'received',
      coalesce(p_media_url, ''),
      coalesce(p_kind, ''),
      coalesce(p_detail, ''),
      v_created,
      v_contact.name
    )
    returning * into v_message;
  exception
    when unique_violation then
      select * into v_message
      from public.messages
      where company_id = v_contact.company_id
        and handle = coalesce(p_handle, '')
      limit 1;
      if found then
        return jsonb_build_object('ok', true, 'duplicate', true, 'id', v_message.id);
      end if;
      raise;
  end;

  v_author := coalesce(nullif(trim(v_contact.name), ''), 'Homeowner');
  begin
    execute 'select $1::public.activity_type' into v_activity_type using 'text';
  exception
    when others then
      v_activity_type := 'call';
  end;

  if v_job.id is not null then
    insert into public.activities (
      company_id,
      entity_type,
      entity_id,
      type,
      body,
      author,
      created_at
    ) values (
      v_contact.company_id,
      'job',
      v_job.id,
      v_activity_type,
      format('%s texted:%s%s', v_author, chr(10), v_body),
      v_author,
      v_created
    );
  elsif v_opp_id is not null then
    insert into public.activities (
      company_id,
      entity_type,
      entity_id,
      type,
      body,
      author,
      created_at
    ) values (
      v_contact.company_id,
      'opportunity',
      v_opp_id,
      v_activity_type,
      format('%s texted:%s%s', v_author, chr(10), v_body),
      v_author,
      v_created
    );
  end if;

  return jsonb_build_object(
    'ok', true,
    'id', v_message.id,
    'jobId', v_message.job_id,
    'contactId', v_message.contact_id
  );
end;
$$;

create or replace function public.calling_match_contact(p_company uuid, p_phone text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  phone_key text := public.calling_phone_key(p_phone);
  contact_row public.contacts%rowtype;
  job_id uuid;
  opp_id uuid;
begin
  if phone_key = '' or length(phone_key) < 7 then
    return jsonb_build_object('ok', true, 'matched', false);
  end if;

  select * into contact_row
  from public.contacts
  where company_id = p_company
    and public.calling_phone_key(phone) = phone_key
  order by name asc
  limit 1;

  if not found then
    return jsonb_build_object('ok', true, 'matched', false);
  end if;

  select j.id into job_id
  from public.jobs j
  where j.company_id = p_company
    and (
      j.primary_contact_id = contact_row.id
      or contact_row.id = any (coalesce(j.related_contact_ids, '{}'::uuid[]))
    )
    and j.status::text is distinct from 'lost'
  order by j.created_at desc
  limit 1;

  if job_id is null then
    select o.id into opp_id
    from public.opportunities o
    where o.company_id = p_company
      and o.primary_contact_id = contact_row.id
      and o.stage::text not in ('lost', 'unqualified')
    order by o.created_at desc
    limit 1;
  end if;

  return jsonb_build_object(
    'ok', true,
    'matched', true,
    'contactId', contact_row.id,
    'contactName', contact_row.name,
    'jobId', job_id,
    'opportunityId', opp_id
  );
end;
$$;

create or replace function public.shared_realtor_portal(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  inv public.realtor_portal_invites%rowtype;
  company public.companies%rowtype;
  contact public.contacts%rowtype;
  v_token text;
  v_job_ids uuid[];
  v_owner_name text := '';
begin
  if p_token is null or length(trim(p_token)) < 6 then
    return null;
  end if;
  v_token := trim(p_token);

  select * into inv
  from public.realtor_portal_invites
  where token = v_token
  limit 1;
  if not found then
    return null;
  end if;
  if not public.realtor_portal_invite_is_active(inv) then
    return null;
  end if;

  update public.realtor_portal_invites
  set last_opened_at = now()
  where id = inv.id;

  select * into company from public.companies where id = inv.company_id;
  select * into contact from public.contacts where id = inv.contact_id;
  if company.id is null or contact.id is null then
    return null;
  end if;
  if not coalesce(contact.is_referral_partner, false) then
    return null;
  end if;

  select coalesce(s.name, '') into v_owner_name
  from public.team_members s
  where s.id = contact.owner_staff_id
  limit 1;

  v_job_ids := public.realtor_jobs_for_contact(inv.company_id, inv.contact_id);

  return jsonb_build_object(
    'token', inv.token,
    'expiresAt', inv.expires_at,
    'company', jsonb_build_object(
      'name', coalesce(company.name, ''),
      'phone', coalesce(company.phone, ''),
      'email', coalesce(company.email, ''),
      'website', coalesce(company.website, ''),
      'logoUrl', coalesce(company.logo_url, '')
    ),
    'contact', jsonb_build_object(
      'id', contact.id,
      'name', coalesce(contact.name, 'Partner'),
      'email', coalesce(contact.email, ''),
      'phone', coalesce(contact.phone, ''),
      'title', coalesce(contact.title, ''),
      'ownerName', v_owner_name,
      'listingWatchUrl', coalesce(contact.listing_watch_url, ''),
      'listingWatchEnabled', coalesce(contact.listing_watch_enabled, false)
    ),
    'referrals', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', o.id,
        'code', coalesce(o.code, ''),
        'name', coalesce(o.name, 'Referral'),
        'stage', coalesce(o.stage::text, ''),
        'value', coalesce(o.value, 0),
        'leadSource', coalesce(o.lead_source, ''),
        'createdAt', o.created_at,
        'location', coalesce(nullif(trim(both ', ' from concat_ws(', ',
          nullif(o.street, ''), nullif(o.city, ''), nullif(o.state, '')
        )), ''), coalesce(o.location, '')),
        'jobId', (
          select j.id
          from public.jobs j
          where j.company_id = inv.company_id
            and j.deleted_at is null
            and j.opportunity_id = o.id
          order by j.created_at desc
          limit 1
        )
      ) order by o.created_at desc)
      from public.opportunities o
      where o.company_id = inv.company_id
        and o.referral_contact_id = inv.contact_id
    ), '[]'::jsonb),
    'jobs', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', j.id,
        'code', j.code,
        'name', j.name,
        'status', j.status,
        'location', coalesce(nullif(trim(both ', ' from concat_ws(', ',
          nullif(j.street, ''), nullif(j.city, ''), nullif(j.state, '')
        )), ''), j.location),
        'startDate', j.start_date,
        'projectManager', coalesce(j.project_manager, ''),
        'superintendent', coalesce(j.superintendent, ''),
        'salesRep', coalesce(j.sales_rep, ''),
        'assigned', to_jsonb(coalesce(j.assigned, '{}'::text[])),
        'schedule', coalesce((
          select jsonb_agg(jsonb_build_object(
            'id', e.id,
            'title', e.title,
            'kind', e.kind,
            'startsAt', e.starts_at,
            'endsAt', e.ends_at,
            'location', coalesce(e.location, ''),
            'assignee', coalesce(e.assignee, ''),
            'notes', coalesce(e.notes, '')
          ) order by e.starts_at)
          from public.schedule_events e
          where e.job_id = j.id
            and e.company_id = inv.company_id
            and e.starts_at >= (now() - interval '14 days')
        ), '[]'::jsonb)
      ) order by j.start_date desc nulls last, j.created_at desc)
      from public.jobs j
      where j.id = any (v_job_ids)
        and j.company_id = inv.company_id
        and j.deleted_at is null
    ), '[]'::jsonb),
    'listings', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', l.id,
        'title', l.title,
        'address', l.address,
        'city', l.city,
        'state', l.state,
        'postalCode', l.postal_code,
        'price', l.price,
        'status', l.status,
        'beds', l.beds,
        'baths', l.baths,
        'sqft', l.sqft,
        'listedAt', l.listed_at,
        'source', l.source,
        'sourceUrl', l.source_url,
        'summary', l.summary,
        'firstSeenAt', l.first_seen_at,
        'lastSeenAt', l.last_seen_at
      ) order by l.last_seen_at desc)
      from public.realtor_listings l
      where l.company_id = inv.company_id
        and l.contact_id = inv.contact_id
    ), '[]'::jsonb),
    'pipeline', jsonb_build_object(
      'watchEnabled', coalesce(contact.listing_watch_enabled, false),
      'watchUrl', coalesce(contact.listing_watch_url, ''),
      'activeListings', coalesce((
        select count(*)::int
        from public.realtor_listings l
        where l.contact_id = inv.contact_id
          and l.company_id = inv.company_id
          and l.status in ('active', 'pending', 'unknown')
      ), 0),
      'openReferrals', coalesce((
        select count(*)::int
        from public.opportunities o
        where o.referral_contact_id = inv.contact_id
          and o.company_id = inv.company_id
          and o.stage::text not in ('lost', 'unqualified', 'awarded')
      ), 0)
    )
  );
end;
$$;

-- Homeowners who open the office estimate address (no CRM login) are sent to
-- the public proposal. Drafts stay on the office URL.
create or replace function public.estimate_guest_share_path(p_id uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select '/share/e/' || e.share_token
  from public.estimates e
  where e.id = p_id
    and e.status <> 'draft'
    and length(coalesce(e.share_token, '')) >= 6
    and e.share_token ~ '^[A-Za-z0-9_-]+$'
  limit 1;
$$;

revoke all on function public.estimate_guest_share_path(uuid) from public;
grant execute on function public.estimate_guest_share_path(uuid) to anon, authenticated;

-- ========== 20261012120000_commission_closeouts.sql ==========
-- Commission closeout: a project manager submits the job, accounting reviews the
-- commission sheet against QuickBooks, then releases it for payout.

create table if not exists public.commission_closeouts (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  job_id uuid not null references public.jobs (id) on delete cascade,
  status text not null default 'submitted',
  submitted_by text not null default '',
  submitted_by_name text not null default '',
  submitted_at timestamptz not null default now(),
  accounting_note text not null default '',
  reviewed_by text not null default '',
  reviewed_by_name text not null default '',
  reviewed_at timestamptz,
  released_to_staff_id text not null default '',
  released_to_name text not null default '',
  payout_marked_by text not null default '',
  payout_marked_by_name text not null default '',
  payout_marked_at timestamptz,
  qb_lines jsonb not null default '[]'::jsonb,
  splits jsonb not null default '[]'::jsonb,
  variance_ack boolean not null default false,
  notes text not null default '',
  updated_at timestamptz not null default now(),
  constraint commission_closeouts_job_id_key unique (job_id),
  constraint commission_closeouts_status_check check (
    status in ('submitted', 'returned', 'released', 'payout')
  )
);

create index if not exists commission_closeouts_company_status_idx
  on public.commission_closeouts (company_id, status);

alter table public.commission_closeouts enable row level security;

drop policy if exists "company isolation" on public.commission_closeouts;
create policy "company isolation" on public.commission_closeouts
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

grant select, insert, update, delete on table public.commission_closeouts to authenticated;

do $$
begin
  execute 'alter publication supabase_realtime add table public.commission_closeouts';
exception
  when duplicate_object then null;
  when undefined_object then null;
end $$;

notify pgrst, 'reload schema';

-- In-house roof measurement. One drawing per job. Facets, edges, and vertices
-- live on the row so the editor saves in one write. EagleView orders stay separate.

create table if not exists public.roof_reports (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  job_id uuid not null references public.jobs (id) on delete cascade,
  status text not null default 'draft' check (status in ('draft', 'ready')),
  image_path text not null default '',
  image_width integer not null default 0,
  image_height integer not null default 0,
  feet_per_pixel numeric,
  waste_percent numeric not null default 15,
  points jsonb not null default '[]'::jsonb,
  edges jsonb not null default '[]'::jsonb,
  facets jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  constraint roof_reports_job_id_key unique (job_id)
);

create index if not exists roof_reports_company_id_idx on public.roof_reports (company_id);

alter table public.roof_reports enable row level security;

drop policy if exists "company isolation" on public.roof_reports;
create policy "company isolation" on public.roof_reports
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

grant select, insert, update, delete on table public.roof_reports to authenticated;

do $$
begin
  execute 'alter publication supabase_realtime add table public.roof_reports';
exception
  when duplicate_object then null;
  when undefined_object then null;
end $$;

notify pgrst, 'reload schema';

-- ========== 20261014203000_clerk_profile_bridge.sql ==========
-- Clerk can carry the existing profile id without replacing Supabase Auth yet.
-- A Clerk session token needs:
--   { "role": "authenticated", "profile_id": "<profiles.id uuid>" }
-- Supabase sessions keep working: current_profile_id() falls back to auth.uid().
-- profiles.id stays the person. clerk_user_id is filled when that person is imported.

alter table public.profiles
  add column if not exists clerk_user_id text;

create unique index if not exists profiles_clerk_user_id_key
  on public.profiles (clerk_user_id)
  where clerk_user_id is not null and clerk_user_id <> '';

create or replace function public.current_profile_id()
returns uuid
language sql
stable
set search_path = public
as $$
  select case
    when coalesce(auth.jwt() ->> 'profile_id', '') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      then (auth.jwt() ->> 'profile_id')::uuid
    else auth.uid()
  end
$$;

revoke all on function public.current_profile_id() from public;
grant execute on function public.current_profile_id() to authenticated;

-- Point every public function and policy that identified the caller with auth.uid()
-- at current_profile_id(), except current_profile_id itself (it still reads auth.uid()).
do $$
declare
  fn record;
  src text;
  rewritten text;
  pol record;
  new_using text;
  new_check text;
begin
  for fn in
    select p.proname, pg_get_functiondef(p.oid) as def
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.prokind = 'f'
      and p.proname <> 'current_profile_id'
      and pg_get_functiondef(p.oid) like '%auth.uid()%'
  loop
    src := fn.def;
    rewritten := replace(src, 'auth.uid()', 'public.current_profile_id()');
    rewritten := replace(rewritten, '"auth"."uid"()', 'public.current_profile_id()');
    if rewritten <> src then
      execute rewritten;
    end if;
  end loop;

  for pol in
    select schemaname, tablename, policyname, qual, with_check
    from pg_policies
    where schemaname = 'public'
      and (
        coalesce(qual, '') like '%auth.uid()%'
        or coalesce(with_check, '') like '%auth.uid()%'
      )
  loop
    if coalesce(pol.qual, '') like '%auth.uid()%' then
      new_using := replace(pol.qual, 'auth.uid()', 'public.current_profile_id()');
      execute format(
        'alter policy %I on %I.%I using (%s)',
        pol.policyname,
        pol.schemaname,
        pol.tablename,
        new_using
      );
    end if;
    if coalesce(pol.with_check, '') like '%auth.uid()%' then
      new_check := replace(pol.with_check, 'auth.uid()', 'public.current_profile_id()');
      execute format(
        'alter policy %I on %I.%I with check (%s)',
        pol.policyname,
        pol.schemaname,
        pol.tablename,
        new_check
      );
    end if;
  end loop;
end $$;

notify pgrst, 'reload schema';

-- ========== 20261014224500_clerk_profile_lookup.sql ==========
-- A Clerk user id is not a uuid, so current_profile_id() cannot fall through to auth.uid().
-- profile_id on the session token still wins. Otherwise match profiles.clerk_user_id.

create or replace function public.profile_id_for_clerk(clerk_sub text)
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select id
  from public.profiles
  where clerk_sub is not null
    and clerk_sub <> ''
    and clerk_user_id = clerk_sub
  limit 1
$$;

revoke all on function public.profile_id_for_clerk(text) from public;

create or replace function public.current_profile_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    case
      when coalesce(auth.jwt() ->> 'profile_id', '') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        then (auth.jwt() ->> 'profile_id')::uuid
    end,
    case
      when coalesce(auth.jwt() ->> 'sub', '') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        then (auth.jwt() ->> 'sub')::uuid
    end,
    public.profile_id_for_clerk(auth.jwt() ->> 'sub')
  )
$$;

revoke all on function public.current_profile_id() from public;
grant execute on function public.current_profile_id() to authenticated;

notify pgrst, 'reload schema';

-- ========== 20261022160000_expense_category_accounts.sql ==========

-- Expense categories map to a QuickBooks chart account. Accounting can add a
-- category or point an existing one at a different account. Posting reads the
-- map; the case below is only the fallback when a row is missing.
--
-- Keep the seed in sync with CATEGORY_SEED in src/lib/expense-categories.ts.

create table if not exists public.qb_chart_accounts (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  account_number text not null,
  name text not null,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint qb_chart_accounts_number_check check (btrim(account_number) <> ''),
  constraint qb_chart_accounts_name_check check (btrim(name) <> '')
);

create unique index if not exists qb_chart_accounts_company_number_key
  on public.qb_chart_accounts (company_id, account_number);

create index if not exists qb_chart_accounts_company_name_idx
  on public.qb_chart_accounts (company_id, lower(name));

alter table public.qb_chart_accounts enable row level security;

drop policy if exists "company isolation" on public.qb_chart_accounts;
create policy "company isolation" on public.qb_chart_accounts
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

grant select, insert, update, delete on table public.qb_chart_accounts to authenticated;

create table if not exists public.expense_categories (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  key text not null,
  label text not null,
  chart_account_id uuid references public.qb_chart_accounts (id) on delete set null,
  qb_account_number text not null default '',
  qb_account_name text not null default '',
  section text not null default 'cost_of_sales',
  requires_job boolean not null default true,
  sort_order integer not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint expense_categories_key_check check (key ~ '^[a-z][a-z0-9_]{0,63}$'),
  constraint expense_categories_label_check check (btrim(label) <> ''),
  constraint expense_categories_section_check check (section in ('cost_of_sales', 'operating', 'other'))
);

create unique index if not exists expense_categories_company_key_key
  on public.expense_categories (company_id, key);

create index if not exists expense_categories_chart_account_idx
  on public.expense_categories (chart_account_id);

alter table public.expense_categories enable row level security;

drop policy if exists "company isolation" on public.expense_categories;
create policy "company isolation" on public.expense_categories
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

grant select, insert, update, delete on table public.expense_categories to authenticated;

create or replace function public.seed_expense_category_accounts(p_company uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_company is null then
    return;
  end if;

  insert into public.qb_chart_accounts (company_id, account_number, name)
  select p_company, v.account_number, v.name
  from (
    values
      ('50400'::text, 'Construction Materials Costs'::text),
      ('53600'::text, 'Subcontractors Expense'::text),
      ('50800'::text, 'Equipment Rental for Jobs'::text),
      ('51900'::text, 'Other Construction Costs'::text),
      ('61000'::text, 'Business Licenses and Permits'::text),
      ('66000'::text, 'Payroll Expenses'::text),
      ('60100'::text, 'Auto and Truck Expenses'::text),
      ('64900'::text, 'Office Supplies'::text),
      ('63300'::text, 'Insurance Expense'::text)
  ) as v(account_number, name)
  on conflict (company_id, account_number) do nothing;

  insert into public.expense_categories (
    company_id,
    key,
    label,
    chart_account_id,
    qb_account_number,
    qb_account_name,
    section,
    requires_job,
    sort_order
  )
  select
    p_company,
    v.key,
    v.label,
    a.id,
    v.account_number,
    v.account_name,
    v.section,
    v.requires_job,
    v.sort_order
  from (
    values
      ('materials'::text, 'Job materials'::text, '50400'::text, 'Construction Materials Costs'::text, 'cost_of_sales'::text, true, 10),
      ('subcontractors'::text, 'Subcontractors'::text, '53600'::text, 'Subcontractors Expense'::text, 'cost_of_sales'::text, true, 20),
      ('equipment_rental'::text, 'Equipment rental'::text, '50800'::text, 'Equipment Rental for Jobs'::text, 'cost_of_sales'::text, true, 30),
      ('dumpsters'::text, 'Dumpsters / disposal'::text, '51900'::text, 'Other Construction Costs'::text, 'cost_of_sales'::text, true, 40),
      ('permits'::text, 'Permits & fees'::text, '61000'::text, 'Business Licenses and Permits'::text, 'cost_of_sales'::text, true, 50),
      ('labor'::text, 'Direct labor'::text, '66000'::text, 'Payroll Expenses'::text, 'cost_of_sales'::text, true, 60),
      ('fuel'::text, 'Fuel'::text, '60100'::text, 'Auto and Truck Expenses'::text, 'operating'::text, true, 70),
      ('office'::text, 'Office / overhead'::text, '64900'::text, 'Office Supplies'::text, 'operating'::text, false, 80),
      ('insurance'::text, 'Insurance'::text, '63300'::text, 'Insurance Expense'::text, 'operating'::text, false, 90),
      ('other'::text, 'Other'::text, '51900'::text, 'Other Construction Costs'::text, 'other'::text, true, 100)
  ) as v(key, label, account_number, account_name, section, requires_job, sort_order)
  join public.qb_chart_accounts a
    on a.company_id = p_company
   and a.account_number = v.account_number
  on conflict (company_id, key) do nothing;
end;
$$;

revoke all on function public.seed_expense_category_accounts(uuid) from public, anon, authenticated;

do $$
declare
  company record;
begin
  for company in select id from public.companies loop
    perform public.seed_expense_category_accounts(company.id);
  end loop;
end $$;

create or replace function public.seed_expense_categories_on_company()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.seed_expense_category_accounts(new.id);
  return new;
end;
$$;

drop trigger if exists seed_expense_categories on public.companies;
create trigger seed_expense_categories
  after insert on public.companies
  for each row execute function public.seed_expense_categories_on_company();

do $$
begin
  execute 'alter publication supabase_realtime add table public.qb_chart_accounts';
exception
  when duplicate_object then null;
  when undefined_object then null;
end $$;

do $$
begin
  execute 'alter publication supabase_realtime add table public.expense_categories';
exception
  when duplicate_object then null;
  when undefined_object then null;
end $$;

create or replace function public.qbwc_expense_payload(p_expense uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  exp public.expenses%rowtype;
  job public.jobs%rowtype;
  company public.companies%rowtype;
  conn public.qbwc_connectors%rowtype;
  v_customer text;
  v_phone text;
  v_account text;
  v_account_number text;
  v_pay text;
  v_pay_account text;
  v_has_job boolean;
  v_job_code text;
  v_replace text;
  v_replace_kind text;
begin
  select * into exp from public.expenses where id = p_expense;
  if not found then
    return null;
  end if;
  select * into job from public.jobs where id = exp.job_id;
  select * into company from public.companies where id = exp.company_id;
  select * into conn from public.qbwc_connectors where company_id = exp.company_id;

  v_has_job := job.id is not null;
  v_job_code := case
    when not v_has_job then ''
    else coalesce(nullif(trim(job.code), ''), nullif(trim(job.name), ''), 'Job')
  end;

  select cat.qb_account_name, cat.qb_account_number
    into v_account, v_account_number
  from public.expense_categories cat
  where cat.company_id = exp.company_id
    and cat.key = exp.account
  limit 1;

  if coalesce(btrim(v_account), '') = '' or coalesce(btrim(v_account_number), '') = '' then
    v_account := case exp.account
      when 'materials' then 'Construction Materials Costs'
      when 'subcontractors' then 'Subcontractors Expense'
      when 'equipment_rental' then 'Equipment Rental for Jobs'
      when 'dumpsters' then 'Other Construction Costs'
      when 'permits' then 'Business Licenses and Permits'
      when 'labor' then 'Payroll Expenses'
      when 'fuel' then 'Auto and Truck Expenses'
      when 'office' then 'Office Supplies'
      when 'insurance' then 'Insurance Expense'
      else 'Other Construction Costs'
    end;
    v_account_number := case exp.account
      when 'materials' then '50400'
      when 'subcontractors' then '53600'
      when 'equipment_rental' then '50800'
      when 'dumpsters' then '51900'
      when 'permits' then '61000'
      when 'labor' then '66000'
      when 'fuel' then '60100'
      when 'office' then '64900'
      when 'insurance' then '63300'
      else '51900'
    end;
  end if;
  v_pay := case when exp.method = 'credit_card' then 'credit_card' else 'bill' end;
  v_pay_account := case
    when v_pay = 'credit_card' then coalesce(nullif(trim(conn.cc_account_name), ''), 'Credit Card')
    else 'Accounts Payable'
  end;
  v_replace := case
    when v_pay = 'bill' and coalesce(exp.qb_txn_id, '') <> ''
      and coalesce(exp.qb_txn_kind, '') in ('', 'check', 'bill')
    then exp.qb_txn_id
    else ''
  end;
  v_replace_kind := case
    when v_replace = '' then ''
    when exp.qb_txn_kind = 'bill' then 'bill'
    else 'check'
  end;

  if v_has_job then
    v_customer := coalesce(
      (select name from public.clients where id = (
        select client_id from public.invoices where job_id = job.id and client_id is not null limit 1
      )),
      (select name from public.contacts where id = job.primary_contact_id),
      (select c.name
         from public.opportunities o
         join public.contacts c on c.id = o.primary_contact_id
        where o.id = job.opportunity_id),
      (select name from public.clients where id = (
        select client_id from public.opportunities where id = job.opportunity_id
      )),
      'Homeowner'
    );
  else
    v_customer := '';
  end if;
  v_phone := coalesce(
    (select phone from public.contacts where id = job.primary_contact_id),
    company.phone,
    ''
  );

  return jsonb_build_object(
    'kind', 'expense',
    'expenseId', exp.id,
    'number', exp.number,
    'invoiceNumber', coalesce(exp.invoice_number, ''),
    'vendor', exp.vendor,
    'accountName', v_account,
    'accountNumber', v_account_number,
    'amount', exp.amount,
    'payWith', v_pay,
    'txnDate', exp.incurred_at,
    'memo', coalesce(exp.memo, ''),
    'payAccount', v_pay_account,
    'customerName', v_customer,
    'jobId', job.id,
    'jobCode', v_job_code,
    'jobName', coalesce(job.name, ''),
    'street', coalesce(job.street, ''),
    'city', coalesce(job.city, ''),
    'state', coalesce(job.state, ''),
    'postalCode', coalesce(job.postal_code, ''),
    'phone', coalesce(v_phone, ''),
    'hasJob', v_has_job,
    'replaceTxnId', v_replace,
    'replaceTxnKind', v_replace_kind
  );
end;
$$;


notify pgrst, 'reload schema';

-- ========== 20261029120000_crm_import.sql ==========

-- HubSpot (and other CRM) imports.
--
-- Imported leads and jobs keep their original create date, remember where they
-- came from (external_source + external_id) so a second upload updates instead
-- of duplicating, and carry imported_at so the automations cron never treats
-- them as fresh leads: no call tasks, no next-day texts, no owner pings.

alter table public.opportunities
  add column if not exists imported_at timestamptz,
  add column if not exists external_source text,
  add column if not exists external_id text;

alter table public.jobs
  add column if not exists imported_at timestamptz,
  add column if not exists external_source text,
  add column if not exists external_id text;

alter table public.contacts
  add column if not exists imported_at timestamptz,
  add column if not exists external_source text;

create unique index if not exists opportunities_external_id_key
  on public.opportunities (company_id, external_source, external_id)
  where external_source is not null and external_id is not null;

create unique index if not exists jobs_external_id_key
  on public.jobs (company_id, external_source, external_id)
  where external_source is not null and external_id is not null;

create index if not exists opportunities_imported_at_idx
  on public.opportunities (company_id, imported_at)
  where imported_at is not null;

-- Same function as 20261001120000_automation_lead_triggers.sql, plus the
-- imported_at guard on the lead_created / lead_created_after_days branch.
create or replace function public.automation_inbound_matches()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (
      select jsonb_agg(item)
      from (
        select jsonb_build_object(
          'automation', to_jsonb(a),
          'company_id', o.company_id,
          'job_id', j.id,
          'event_id', '',
          'due_at', case
            when a.trigger_kind = 'lead_created_after_days'
              then o.created_at + make_interval(days => greatest(coalesce((a.trigger_config->>'days')::int, 1), 1))
            else now()
          end,
          'opportunity_id', o.id,
          'opportunity_stage', coalesce(o.stage::text, ''),
          'opportunity_lead_source', coalesce(o.lead_source, ''),
          'contact_phone', coalesce(c.phone, ''),
          'contact_email', coalesce(c.email, ''),
          'contact_name', coalesce(c.name, ''),
          'owner_phone', coalesce(tm.phone, ''),
          'owner_email', coalesce(tm.email, ''),
          'owner_name', coalesce(tm.name, ''),
          'owner_staff_id', coalesce(j.owner_staff_id::text, o.owner_staff_id::text, ''),
          'job_name', coalesce(j.name, o.name, ''),
          'job_code', coalesce(j.code, ''),
          'job_city', coalesce(nullif(j.city, ''), o.city, ''),
          'job_state', coalesce(nullif(j.state, ''), o.state, ''),
          'job_status', coalesce(j.status::text, ''),
          'job_project_type', coalesce(j.project_type::text, o.project_type::text, ''),
          'job_market', coalesce(nullif(j.market, ''), o.market, ''),
          'job_lead_source', coalesce(nullif(j.lead_source, ''), o.lead_source, ''),
          'company_name', coalesce(co.name, ''),
          'company_phone', coalesce(co.phone, '')
        ) as item
        from public.automations a
        join public.opportunities o on o.company_id = a.company_id
        join lateral (
          select *
          from public.jobs j
          where j.opportunity_id = o.id
            and j.deleted_at is null
          order by j.created_at
          limit 1
        ) j on true
        left join public.contacts c on c.id = coalesce(j.primary_contact_id, o.primary_contact_id)
        left join public.team_members tm on tm.id = coalesce(j.owner_staff_id, o.owner_staff_id)
        left join public.companies co on co.id = a.company_id
        where a.enabled = true
          -- Deals brought over from another CRM are history, not new leads.
          and o.imported_at is null
          and (
            (
              a.trigger_kind = 'lead_created'
              and o.created_at > now() - interval '6 hours'
            )
            or (
              a.trigger_kind = 'lead_created_after_days'
              and o.created_at + make_interval(days => greatest(coalesce((a.trigger_config->>'days')::int, 1), 1)) <= now()
              and o.created_at + make_interval(days => greatest(coalesce((a.trigger_config->>'days')::int, 1), 1))
                > now() - interval '6 hours'
            )
          )
          and not exists (
            select 1
            from public.automation_runs r
            where r.automation_id = a.id
              and r.job_id = j.id
              and r.dry_run = false
              and r.status not in ('skipped', 'failed')
          )

        union all

        select jsonb_build_object(
          'automation', to_jsonb(a),
          'company_id', e.company_id,
          'job_id', j.id,
          'event_id', e.id,
          'due_at', now(),
          'event_title', coalesce(e.title, ''),
          'opportunity_id', coalesce(e.opportunity_id, j.opportunity_id),
          'opportunity_stage', coalesce(o.stage::text, ''),
          'opportunity_lead_source', coalesce(o.lead_source, ''),
          'contact_phone', coalesce(c.phone, ''),
          'contact_email', coalesce(c.email, ''),
          'contact_name', coalesce(c.name, ''),
          'owner_phone', coalesce(tm.phone, ''),
          'owner_email', coalesce(tm.email, ''),
          'owner_name', coalesce(tm.name, ''),
          'owner_staff_id', coalesce(j.owner_staff_id::text, ''),
          'job_name', coalesce(j.name, e.title, ''),
          'job_code', coalesce(j.code, ''),
          'job_city', coalesce(j.city, ''),
          'job_state', coalesce(j.state, ''),
          'job_status', coalesce(j.status::text, ''),
          'job_project_type', coalesce(j.project_type::text, ''),
          'job_market', coalesce(j.market, ''),
          'job_lead_source', coalesce(j.lead_source, ''),
          'company_name', coalesce(co.name, ''),
          'company_phone', coalesce(co.phone, '')
        ) as item
        from public.automations a
        join public.schedule_events e on e.company_id = a.company_id
        join lateral (
          select *
          from public.jobs j
          where j.deleted_at is null
            and (
              j.id = e.job_id
              or (
                e.job_id is null
                and e.opportunity_id is not null
                and j.opportunity_id = e.opportunity_id
              )
            )
          order by case when j.id = e.job_id then 0 else 1 end, j.created_at
          limit 1
        ) j on true
        left join public.opportunities o on o.id = coalesce(e.opportunity_id, j.opportunity_id)
        left join public.contacts c on c.id = j.primary_contact_id
        left join public.team_members tm on tm.id = j.owner_staff_id
        left join public.companies co on co.id = a.company_id
        where a.enabled = true
          and a.trigger_kind = 'appointment_scheduled'
          and e.created_at > now() - interval '6 hours'
          and not exists (
            select 1
            from public.automation_runs r
            where r.automation_id = a.id
              and r.dry_run = false
              and r.status not in ('skipped', 'failed')
              and (
                r.event_id = e.id
                or (a.once_per_job and r.job_id = j.id)
              )
          )
        limit 50
      ) matches
    ),
    '[]'::jsonb
  );
$$;

revoke all on function public.automation_inbound_matches() from public;
grant execute on function public.automation_inbound_matches() to anon, authenticated;

notify pgrst, 'reload schema';

-- ========== 20261029150000_contact_import_ids.sql ==========

-- HubSpot contacts import.
--
-- 20261029120000_crm_import.sql gave contacts imported_at and external_source.
-- Importing a HubSpot Contacts export also needs the other CRM's Record ID on
-- the contact, so uploading the same export twice updates each person instead
-- of adding them again.

alter table public.contacts
  add column if not exists external_id text;

create unique index if not exists contacts_external_id_key
  on public.contacts (company_id, external_source, external_id)
  where external_source is not null and external_id is not null;

notify pgrst, 'reload schema';

-- ========== 20261029180000_client_parent.sql ==========

-- Parent companies.
--
-- A company on file can roll up under a parent brand: "Keller Williams Realty"
-- and "Keller Williams Dallas" both sit under "Keller Williams", every eXp
-- office sits under "eXp Realty", and so on. The parent is itself a row in
-- clients, so it has its own page, and the HubSpot contacts import can create
-- it while mapping Associated Company. Referred leads, pipeline, and jobs from
-- every office then read together on the parent, so ROI can be tracked for
-- the whole business rather than one office at a time.

alter table public.clients
  add column if not exists parent_client_id uuid references public.clients (id) on delete set null;

create index if not exists clients_parent_client_id_idx
  on public.clients (company_id, parent_client_id)
  where parent_client_id is not null;

notify pgrst, 'reload schema';

-- ========== 20261102180000_weather_alerts.sql ==========

-- Storm desk: remember which warning was already texted so a 5-minute poll
-- does not page the crew again.

create table if not exists public.weather_notices (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  source_id text not null,
  channel text not null default 'sms',
  headline text not null default '',
  body text not null default '',
  created_at timestamptz not null default now(),
  unique (company_id, source_id, channel)
);

create index if not exists weather_notices_company_idx
  on public.weather_notices (company_id, created_at desc);

create table if not exists public.weather_receipts (
  notice_id uuid not null references public.weather_notices (id) on delete cascade,
  company_id uuid not null references public.companies (id) on delete cascade,
  staff_id uuid not null references public.team_members (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (notice_id, staff_id)
);

alter table public.weather_notices enable row level security;
alter table public.weather_receipts enable row level security;

drop policy if exists "company isolation" on public.weather_notices;
create policy "company isolation" on public.weather_notices
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

drop policy if exists "company isolation" on public.weather_receipts;
create policy "company isolation" on public.weather_receipts
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

grant select, insert, update, delete on public.weather_notices to authenticated;
grant select, insert, update, delete on public.weather_receipts to authenticated;

comment on table public.weather_notices is
  'One row per NWS alert, lightning bucket, or morning outlook that the storm desk has handled.';
comment on table public.weather_receipts is
  'Who already received that storm text. The cron uses this so a warning is not sent twice.';

notify pgrst, 'reload schema';

-- ========== 20261102210000_hail_swaths.sql ==========
-- Hail swaths for the storm map.
-- One storm, one track, and one polygon per size band. Weather rows are shared.
-- Job counts inside hail_at_point stay on the caller's company.

create schema if not exists extensions;
create extension if not exists postgis with schema extensions;

create table if not exists public.hail_storms (
  id uuid primary key default gen_random_uuid(),
  storm_date date not null,
  started_at timestamptz not null,
  ended_at timestamptz not null,
  radar_site text not null default '',
  storm_max_in numeric(4, 2) not null,
  source text not null default 'mesh',
  track extensions.geometry(LineString, 4326) not null
);

create table if not exists public.hail_swath_bands (
  id uuid primary key default gen_random_uuid(),
  storm_id uuid not null references public.hail_storms (id) on delete cascade,
  band_size_in numeric(4, 2) not null,
  geom extensions.geometry(MultiPolygon, 4326) not null,
  unique (storm_id, band_size_in)
);

create table if not exists public.hail_storm_reports (
  id uuid primary key default gen_random_uuid(),
  storm_id uuid not null references public.hail_storms (id) on delete cascade,
  size_in numeric(4, 2) not null,
  place text not null default '',
  reported_at timestamptz not null,
  lat double precision not null,
  lng double precision not null
);

create index if not exists hail_storms_date_idx on public.hail_storms (storm_date desc);
create index if not exists hail_storms_track_idx on public.hail_storms using gist (track);
create index if not exists hail_swath_bands_geom_idx on public.hail_swath_bands using gist (geom);
create index if not exists hail_swath_bands_storm_idx on public.hail_swath_bands (storm_id);
create index if not exists hail_storm_reports_storm_idx on public.hail_storm_reports (storm_id);

alter table public.hail_storms enable row level security;
alter table public.hail_swath_bands enable row level security;
alter table public.hail_storm_reports enable row level security;

drop policy if exists "read hail storms" on public.hail_storms;
create policy "read hail storms" on public.hail_storms
  for select to authenticated
  using (true);

drop policy if exists "read hail swaths" on public.hail_swath_bands;
create policy "read hail swaths" on public.hail_swath_bands
  for select to authenticated
  using (true);

drop policy if exists "read hail reports" on public.hail_storm_reports;
create policy "read hail reports" on public.hail_storm_reports
  for select to authenticated
  using (true);

revoke all on public.hail_storms from public, anon;
revoke all on public.hail_swath_bands from public, anon;
revoke all on public.hail_storm_reports from public, anon;
grant select on public.hail_storms to authenticated;
grant select on public.hail_swath_bands to authenticated;
grant select on public.hail_storm_reports to authenticated;

-- hail_at_point(p_lat double precision, p_lng double precision, p_since_days integer default 90)
-- One row per storm whose swath contains the point:
--   max band at the point, distance to the track, passage time interpolated
--   along the track, nearest NWS LSR, and this company's jobs inside the
--   outermost band.
create or replace function public.hail_at_point(
  p_lat double precision,
  p_lng double precision,
  p_since_days integer default 90
)
returns table (
  storm_id uuid,
  storm_date date,
  started_at timestamptz,
  ended_at timestamptz,
  radar_site text,
  storm_max_in double precision,
  max_band_in double precision,
  distance_to_core_mi double precision,
  passed_over_start timestamptz,
  passed_over_end timestamptz,
  estimated_passage_at timestamptz,
  lsr_size_in double precision,
  lsr_place text,
  lsr_reported_at timestamptz,
  jobs_in_swath integer
)
language sql
stable
security invoker
set search_path = public, extensions
as $$
  with point as (
    select ST_SetSRID(ST_MakePoint(p_lng, p_lat), 4326) as geom
  ),
  hits as (
    select
      s.id,
      s.storm_date,
      s.started_at,
      s.ended_at,
      s.radar_site,
      s.storm_max_in::double precision as storm_max_in,
      s.track,
      max(b.band_size_in)::double precision as max_band_in
    from public.hail_storms s
    join public.hail_swath_bands b on b.storm_id = s.id
    cross join point p
    where s.storm_date >= (timezone('America/Chicago', now()))::date - least(greatest(coalesce(p_since_days, 90), 1), 3650)
      and ST_Intersects(b.geom, p.geom)
    group by s.id
  )
  select
    h.id as storm_id,
    h.storm_date,
    h.started_at,
    h.ended_at,
    h.radar_site,
    h.storm_max_in,
    h.max_band_in,
    ST_Distance(h.track::geography, p.geom::geography) / 1609.344 as distance_to_core_mi,
    h.started_at
      + ((h.ended_at - h.started_at) * ST_LineLocatePoint(h.track, p.geom))
      - interval '4.5 minutes' as passed_over_start,
    h.started_at
      + ((h.ended_at - h.started_at) * ST_LineLocatePoint(h.track, p.geom))
      + interval '4.5 minutes' as passed_over_end,
    h.started_at
      + ((h.ended_at - h.started_at) * ST_LineLocatePoint(h.track, p.geom)) as estimated_passage_at,
    lsr.size_in::double precision as lsr_size_in,
    lsr.place as lsr_place,
    lsr.reported_at as lsr_reported_at,
    (
      select count(*)::integer
      from public.jobs j
      join public.hail_swath_bands outer_band
        on outer_band.storm_id = h.id
       and outer_band.band_size_in = (
         select min(band_size_in) from public.hail_swath_bands where storm_id = h.id
       )
      where j.company_id = public.current_company_id()
        and j.deleted_at is null
        and j.lat is not null
        and j.lng is not null
        and ST_Intersects(outer_band.geom, ST_SetSRID(ST_MakePoint(j.lng, j.lat), 4326))
    ) as jobs_in_swath
  from hits h
  cross join point p
  left join lateral (
    select r.size_in, r.place, r.reported_at
    from public.hail_storm_reports r
    where r.storm_id = h.id
    order by ST_Distance(
      ST_SetSRID(ST_MakePoint(r.lng, r.lat), 4326)::geography,
      p.geom::geography
    )
    limit 1
  ) lsr on true;
$$;

revoke all on function public.hail_at_point(double precision, double precision, integer) from public, anon;
grant execute on function public.hail_at_point(double precision, double precision, integer) to authenticated;

comment on table public.hail_storms is
  'Shared hail storms. Not tenant data. Job counts in hail_at_point use current_company_id().';
comment on function public.hail_at_point(double precision, double precision, integer) is
  'Storms whose swath contains a point, plus this company''s jobs inside the outer band.';

-- North Texas sample storms, same polygons the map draws before this SQL runs.

insert into public.hail_storms (id, storm_date, started_at, ended_at, radar_site, storm_max_in, source, track)
values (
  'a11a0001-2026-4027-8000-000000000027',
  '2026-10-27',
  '2026-10-27T19:50:00.000Z',
  '2026-10-27T22:20:00.000Z',
  'KFWS',
  1.75,
  'sample',
  extensions.ST_SetSRID(extensions.ST_GeomFromGeoJSON($json${"type":"LineString","coordinates":[[-97.62,32.68],[-97.42,32.84],[-97.2473,32.9754],[-97.05,33.14]]}$json$), 4326)
)
on conflict (id) do update set
  storm_date = excluded.storm_date,
  started_at = excluded.started_at,
  ended_at = excluded.ended_at,
  radar_site = excluded.radar_site,
  storm_max_in = excluded.storm_max_in,
  source = excluded.source,
  track = excluded.track;

insert into public.hail_swath_bands (storm_id, band_size_in, geom)
values (
  'a11a0001-2026-4027-8000-000000000027',
  0.75,
  extensions.ST_Multi(extensions.ST_ForcePolygonCCW(extensions.ST_SetSRID(extensions.ST_GeomFromGeoJSON($json${"type":"MultiPolygon","coordinates":[[[[-97.62,32.859662234998204],[-97.5383155315339,32.845986261680075],[-97.4690667829202,32.80704038469036],[-97.42279624839388,32.7487537607555],[-97.40654819739314,32.68],[-97.42279624839388,32.6112462392445],[-97.4690667829202,32.55295961530964],[-97.5383155315339,32.514013738319925],[-97.62,32.500337765001795],[-97.70168446846611,32.514013738319925],[-97.77093321707981,32.55295961530964],[-97.81720375160613,32.6112462392445],[-97.83345180260687,32.68],[-97.81720375160613,32.7487537607555],[-97.77093321707981,32.80704038469036],[-97.70168446846611,32.845986261680075],[-97.62,32.859662234998204]]],[[[-97.42,33.01966223499821],[-97.33816862040302,33.00598626168008],[-97.26879532654638,32.967040384690364],[-97.22244157354926,32.9087537607555],[-97.20616430010769,32.84],[-97.22244157354926,32.771246239244505],[-97.26879532654638,32.71295961530964],[-97.33816862040302,32.67401373831993],[-97.42,32.6603377650018],[-97.50183137959698,32.67401373831993],[-97.57120467345362,32.71295961530964],[-97.61755842645074,32.771246239244505],[-97.63383569989232,32.84],[-97.61755842645074,32.9087537607555],[-97.57120467345362,32.967040384690364],[-97.50183137959698,33.00598626168008],[-97.42,33.01966223499821]]],[[[-97.2473,33.155062234998205],[-97.16534338333102,33.141386261680076],[-97.09586391861133,33.10244038469036],[-97.04943922451156,33.0441537607555],[-97.0331370398675,32.9754],[-97.04943922451156,32.9066462392445],[-97.09586391861133,32.84835961530964],[-97.16534338333102,32.809413738319925],[-97.2473,32.795737765001796],[-97.32925661666897,32.809413738319925],[-97.39873608138866,32.84835961530964],[-97.44516077548843,32.9066462392445],[-97.4614629601325,32.9754],[-97.44516077548843,33.0441537607555],[-97.39873608138866,33.10244038469036],[-97.32925661666897,33.141386261680076],[-97.2473,33.155062234998205]]],[[[-97.05,33.319662234998205],[-96.9678900021248,33.305986261680076],[-96.89828050709711,33.26704038469036],[-96.85176892952326,33.2087537607555],[-96.83543623546036,33.14],[-96.85176892952326,33.0712462392445],[-96.89828050709711,33.01295961530964],[-96.9678900021248,32.974013738319925],[-97.05,32.960337765001796],[-97.13210999787519,32.974013738319925],[-97.20171949290288,33.01295961530964],[-97.24823107047673,33.0712462392445],[-97.26456376453963,33.14],[-97.24823107047673,33.2087537607555],[-97.20171949290288,33.26704038469036],[-97.13210999787519,33.305986261680076],[-97.05,33.319662234998205]]],[[[-97.76712136467141,32.81016976054157],[-97.56738596535332,32.97016976054157],[-97.27261403464668,32.709830239458434],[-97.4728786353286,32.54983023945843],[-97.76712136467141,32.81016976054157]]],[[[-97.5659479149925,32.97130857711411],[-97.3934712778348,33.106708577114105],[-97.10112872216519,32.844091422885896],[-97.2740520850075,32.7086914228859],[-97.5659479149925,32.97130857711411]]],[[[-97.39838623219224,33.102733198234105],[-97.20136898896625,33.267333198234105],[-96.89863101103374,33.012666801765896],[-97.09621376780775,32.848066801765896],[-97.39838623219224,33.102733198234105]]]]}$json$), 4326)))
)
on conflict (storm_id, band_size_in) do update set geom = excluded.geom;

insert into public.hail_swath_bands (storm_id, band_size_in, geom)
values (
  'a11a0001-2026-4027-8000-000000000027',
  1,
  extensions.ST_Multi(extensions.ST_ForcePolygonCCW(extensions.ST_SetSRID(extensions.ST_GeomFromGeoJSON($json${"type":"MultiPolygon","coordinates":[[[[-97.62,32.78779734099892],[-97.57098931892034,32.77959175700804],[-97.52944006975211,32.75622423081422],[-97.50167774903633,32.7212522564533],[-97.49192891843587,32.68],[-97.50167774903633,32.6387477435467],[-97.52944006975211,32.60377576918578],[-97.57098931892034,32.58040824299196],[-97.62,32.57220265900108],[-97.66901068107967,32.58040824299196],[-97.7105599302479,32.60377576918578],[-97.73832225096368,32.6387477435467],[-97.74807108156413,32.68],[-97.73832225096368,32.7212522564533],[-97.7105599302479,32.75622423081422],[-97.66901068107967,32.77959175700804],[-97.62,32.78779734099892]]],[[[-97.42,32.947797340998925],[-97.37090117224182,32.939591757008046],[-97.32927719592783,32.91622423081422],[-97.30146494412956,32.8812522564533],[-97.29169858006462,32.84],[-97.30146494412956,32.798747743546706],[-97.32927719592783,32.763775769185784],[-97.37090117224182,32.74040824299196],[-97.42,32.73220265900108],[-97.46909882775819,32.74040824299196],[-97.51072280407217,32.763775769185784],[-97.53853505587044,32.798747743546706],[-97.54830141993538,32.84],[-97.53853505587044,32.8812522564533],[-97.51072280407217,32.91622423081422],[-97.46909882775819,32.939591757008046],[-97.42,32.947797340998925]]],[[[-97.2473,33.08319734099892],[-97.19812602999862,33.07499175700804],[-97.1564383511668,33.05162423081422],[-97.12858353470693,33.0166522564533],[-97.1188022239205,32.9754],[-97.12858353470693,32.9341477435467],[-97.1564383511668,32.89917576918578],[-97.19812602999862,32.87580824299196],[-97.2473,32.86760265900108],[-97.29647397000137,32.87580824299196],[-97.33816164883319,32.89917576918578],[-97.36601646529306,32.9341477435467],[-97.3757977760795,32.9754],[-97.36601646529306,33.0166522564533],[-97.33816164883319,33.05162423081422],[-97.29647397000137,33.07499175700804],[-97.2473,33.08319734099892]]],[[[-97.05,33.24779734099892],[-97.00073400127488,33.23959175700804],[-96.95896830425826,33.21622423081422],[-96.93106135771396,33.1812522564533],[-96.92126174127623,33.14],[-96.93106135771396,33.0987477435467],[-96.95896830425826,33.06377576918578],[-97.00073400127488,33.04040824299196],[-97.05,33.03220265900108],[-97.09926599872512,33.04040824299196],[-97.14103169574173,33.06377576918578],[-97.16893864228604,33.0987477435467],[-97.17873825872377,33.14],[-97.16893864228604,33.1812522564533],[-97.14103169574173,33.21622423081422],[-97.09926599872512,33.23959175700804],[-97.05,33.24779734099892]]],[[[-97.70827281880284,32.75810185632494],[-97.508431579212,32.918101856324945],[-97.331568420788,32.76189814367506],[-97.53172718119717,32.60189814367506],[-97.70827281880284,32.75810185632494]]],[[[-97.5075687489955,32.91878514626847],[-97.33500276670088,33.054185146268466],[-97.15959723329911,32.896614853731535],[-97.33243125100451,32.76121485373154],[-97.5075687489955,32.91878514626847]]],[[[-97.33795173931534,33.05179991894047],[-97.14082139337975,33.21639991894047],[-96.95917860662024,33.06360008105953],[-97.15664826068465,32.89900008105953],[-97.33795173931534,33.05179991894047]]]]}$json$), 4326)))
)
on conflict (storm_id, band_size_in) do update set geom = excluded.geom;

insert into public.hail_swath_bands (storm_id, band_size_in, geom)
values (
  'a11a0001-2026-4027-8000-000000000027',
  1.25,
  extensions.ST_Multi(extensions.ST_ForcePolygonCCW(extensions.ST_SetSRID(extensions.ST_GeomFromGeoJSON($json${"type":"MultiPolygon","coordinates":[[[[-97.62,32.74288178224937],[-97.59141043603687,32.73809519158802],[-97.56717337402208,32.72446413464163],[-97.55097868693785,32.70406381626442],[-97.54529186908759,32.68],[-97.55097868693785,32.65593618373558],[-97.56717337402208,32.63553586535837],[-97.59141043603687,32.621904808411976],[-97.62,32.61711821775063],[-97.64858956396314,32.621904808411976],[-97.67282662597793,32.63553586535837],[-97.68902131306216,32.65593618373558],[-97.69470813091242,32.68],[-97.68902131306216,32.70406381626442],[-97.67282662597793,32.72446413464163],[-97.64858956396314,32.73809519158802],[-97.62,32.74288178224937]]],[[[-97.42,32.90288178224937],[-97.39135901714106,32.89809519158803],[-97.36707836429123,32.88446413464163],[-97.35085455074224,32.86406381626443],[-97.34515750503769,32.84],[-97.35085455074224,32.81593618373558],[-97.36707836429123,32.795535865358374],[-97.39135901714106,32.78190480841198],[-97.42,32.77711821775063],[-97.44864098285895,32.78190480841198],[-97.47292163570877,32.795535865358374],[-97.48914544925776,32.81593618373558],[-97.49484249496231,32.84],[-97.48914544925776,32.86406381626443],[-97.47292163570877,32.88446413464163],[-97.44864098285895,32.89809519158803],[-97.42,32.90288178224937]]],[[[-97.2473,33.03828178224937],[-97.21861518416586,33.033495191588024],[-97.19429737151395,33.01986413464163],[-97.17804872857904,32.999463816264424],[-97.17234296395362,32.9754],[-97.17804872857904,32.95133618373558],[-97.19429737151395,32.93093586535837],[-97.21861518416586,32.91730480841198],[-97.2473,32.91251821775063],[-97.27598481583414,32.91730480841198],[-97.30030262848604,32.93093586535837],[-97.31655127142095,32.95133618373558],[-97.32225703604637,32.9754],[-97.31655127142095,32.999463816264424],[-97.30030262848604,33.01986413464163],[-97.27598481583414,33.033495191588024],[-97.2473,33.03828178224937]]],[[[-97.05,33.20288178224937],[-97.02126150074368,33.198095191588024],[-96.99689817748398,33.18446413464163],[-96.98061912533313,33.164063816264424],[-96.97490268241113,33.14],[-96.98061912533313,33.11593618373558],[-96.99689817748398,33.09553586535837],[-97.02126150074368,33.08190480841198],[-97.05,33.07711821775063],[-97.07873849925632,33.08190480841198],[-97.10310182251601,33.09553586535837],[-97.11938087466686,33.11593618373558],[-97.12509731758887,33.14],[-97.11938087466686,33.164063816264424],[-97.10310182251601,33.18446413464163],[-97.07873849925632,33.198095191588024],[-97.05,33.20288178224937]]],[[[-97.671492477635,32.72555941618955],[-97.47158508787366,32.88555941618955],[-97.36841491212634,32.794440583810456],[-97.56850752236501,32.63444058381045],[-97.671492477635,32.72555941618955]]],[[[-97.47108177024738,32.88595800198994],[-97.29845994724218,33.02135800198994],[-97.19614005275781,32.92944199801006],[-97.36891822975262,32.794041998010066],[-97.47108177024738,32.88595800198994]]],[[[-97.30018018126728,33.01996661938194],[-97.10297914613818,33.18456661938194],[-96.99702085386181,33.09543338061806],[-97.19441981873271,32.93083338061806],[-97.30018018126728,33.01996661938194]]]]}$json$), 4326)))
)
on conflict (storm_id, band_size_in) do update set geom = excluded.geom;

insert into public.hail_swath_bands (storm_id, band_size_in, geom)
values (
  'a11a0001-2026-4027-8000-000000000027',
  1.5,
  extensions.ST_Multi(extensions.ST_ForcePolygonCCW(extensions.ST_SetSRID(extensions.ST_GeomFromGeoJSON($json${"type":"MultiPolygon","coordinates":[[[[-97.62,32.70874595759971],[-97.60693048504542,32.70655780186881],[-97.59585068526724,32.70032646155046],[-97.58844739974302,32.69100060172088],[-97.5858477115829,32.68],[-97.58844739974302,32.66899939827912],[-97.59585068526724,32.65967353844954],[-97.60693048504542,32.65344219813119],[-97.62,32.65125404240029],[-97.63306951495458,32.65344219813119],[-97.64414931473277,32.65967353844954],[-97.65155260025699,32.66899939827912],[-97.65415228841711,32.68],[-97.65155260025699,32.69100060172088],[-97.64414931473277,32.70032646155046],[-97.63306951495458,32.70655780186881],[-97.62,32.70874595759971]]],[[[-97.42,32.868745957599714],[-97.40690697926449,32.866557801868815],[-97.39580725224742,32.860326461550464],[-97.38839065176788,32.851000601720884],[-97.38578628801723,32.84],[-97.38839065176788,32.82899939827912],[-97.39580725224742,32.81967353844954],[-97.40690697926449,32.81344219813119],[-97.42,32.81125404240029],[-97.43309302073551,32.81344219813119],[-97.44419274775258,32.81967353844954],[-97.45160934823213,32.82899939827912],[-97.45421371198277,32.84],[-97.45160934823213,32.851000601720884],[-97.44419274775258,32.860326461550464],[-97.43309302073551,32.866557801868815],[-97.42,32.868745957599714]]],[[[-97.2473,33.00414595759971],[-97.23418694133296,33.00195780186881],[-97.22307022697781,32.99572646155046],[-97.21564227592185,32.98640060172088],[-97.2130339263788,32.9754],[-97.21564227592185,32.96439939827912],[-97.22307022697781,32.95507353844954],[-97.23418694133296,32.94884219813119],[-97.2473,32.94665404240029],[-97.26041305866703,32.94884219813119],[-97.27152977302218,32.95507353844954],[-97.27895772407814,32.96439939827912],[-97.28156607362119,32.9754],[-97.27895772407814,32.98640060172088],[-97.27152977302218,32.99572646155046],[-97.26041305866703,33.00195780186881],[-97.2473,33.00414595759971]]],[[[-97.05,33.16874595759971],[-97.03686240033997,33.16655780186881],[-97.02572488113553,33.16032646155046],[-97.01828302872372,33.15100060172088],[-97.01566979767365,33.14],[-97.01828302872372,33.12899939827912],[-97.02572488113553,33.11967353844954],[-97.03686240033997,33.11344219813119],[-97.05,33.11125404240029],[-97.06313759966002,33.11344219813119],[-97.07427511886446,33.11967353844954],[-97.08171697127628,33.12899939827912],[-97.08433020232634,33.14],[-97.08171697127628,33.15100060172088],[-97.07427511886446,33.16032646155046],[-97.06313759966002,33.16655780186881],[-97.05,33.16874595759971]]],[[[-97.64353941834743,32.700827161686654],[-97.44358175445653,32.86082716168666],[-97.39641824554347,32.81917283831335],[-97.59646058165258,32.659172838313346],[-97.64353941834743,32.700827161686654]]],[[[-97.4433516663988,32.86100937233826],[-97.27068740445357,32.996409372338256],[-97.22391259554642,32.954390627661745],[-97.3966483336012,32.81899062766175],[-97.4433516663988,32.86100937233826]]],[[[-97.27147379715075,32.99577331171746],[-97.0742190382346,33.16037331171746],[-97.02578096176539,33.119626688282544],[-97.22312620284924,32.955026688282544],[-97.27147379715075,32.99577331171746]]]]}$json$), 4326)))
)
on conflict (storm_id, band_size_in) do update set geom = excluded.geom;

insert into public.hail_swath_bands (storm_id, band_size_in, geom)
values (
  'a11a0001-2026-4027-8000-000000000027',
  1.75,
  extensions.ST_Multi(extensions.ST_ForcePolygonCCW(extensions.ST_SetSRID(extensions.ST_GeomFromGeoJSON($json${"type":"MultiPolygon","coordinates":[[[[-97.268,32.96828817822494],[-97.26513195352665,32.967809519158806],[-97.26270054112996,32.96644641346417],[-97.26107592330652,32.964406381626446],[-97.26050543339275,32.962],[-97.26107592330652,32.95959361837356],[-97.26270054112996,32.95755358653584],[-97.26513195352665,32.9561904808412],[-97.268,32.95571182177507],[-97.27086804647335,32.9561904808412],[-97.27329945887004,32.95755358653584],[-97.27492407669348,32.95959361837356],[-97.27549456660725,32.962],[-97.27492407669348,32.964406381626446],[-97.27329945887004,32.96644641346417],[-97.27086804647335,32.967809519158806],[-97.268,32.96828817822494]]],[[[-97.2473,32.981688178224935],[-97.24443151841658,32.9812095191588],[-97.24199973715139,32.979846413464166],[-97.2403748728579,32.97780638162644],[-97.23980429639536,32.9754],[-97.2403748728579,32.97299361837356],[-97.24199973715139,32.970953586535835],[-97.24443151841658,32.9695904808412],[-97.2473,32.969111821775066],[-97.25016848158342,32.9695904808412],[-97.2526002628486,32.970953586535835],[-97.25422512714209,32.97299361837356],[-97.25479570360463,32.9754],[-97.25422512714209,32.97780638162644],[-97.2526002628486,32.979846413464166],[-97.25016848158342,32.9812095191588],[-97.2473,32.981688178224935]]],[[[-97.22,32.99828817822493],[-97.21713097899888,32.9978095191588],[-97.21469874043744,32.99644641346416],[-97.21307357058836,32.99440638162644],[-97.21250288682897,32.992],[-97.21307357058836,32.989593618373554],[-97.21469874043744,32.98755358653583],[-97.21713097899888,32.986190480841195],[-97.22,32.98571182177506],[-97.22286902100112,32.986190480841195],[-97.22530125956256,32.98755358653583],[-97.22692642941163,32.989593618373554],[-97.22749711317103,32.992],[-97.22692642941163,32.99440638162644],[-97.22530125956256,32.99644641346416],[-97.22286902100112,32.9978095191588],[-97.22,32.99828817822493]]],[[[-97.27257832403531,32.9669784686289],[-97.25187901861082,32.9803784686289],[-97.24272098138917,32.9704215313711],[-97.2634216759647,32.957021531371105],[-97.27257832403531,32.9669784686289]]],[[[-97.25169930876982,32.98049123394152],[-97.22440013605944,32.99709123394152],[-97.21559986394055,32.98690876605848],[-97.24290069123018,32.97030876605848],[-97.25169930876982,32.98049123394152]]]]}$json$), 4326)))
)
on conflict (storm_id, band_size_in) do update set geom = excluded.geom;

insert into public.hail_storm_reports (id, storm_id, size_in, place, reported_at, lat, lng)
values (
  'a11a0002-2026-4027-8000-000000000027',
  'a11a0001-2026-4027-8000-000000000027',
  1.75,
  $txt$2 NW Flower Mound$txt$,
  '2026-10-27T21:31:00.000Z',
  33.002,
  -97.255
)
on conflict (id) do update set
  size_in = excluded.size_in,
  place = excluded.place,
  reported_at = excluded.reported_at,
  lat = excluded.lat,
  lng = excluded.lng;

insert into public.hail_storms (id, storm_date, started_at, ended_at, radar_site, storm_max_in, source, track)
values (
  'a11a0001-2026-4014-8000-000000000014',
  '2026-10-14',
  '2026-10-14T19:10:00.000Z',
  '2026-10-14T21:20:00.000Z',
  'KFWS',
  1.25,
  'sample',
  extensions.ST_SetSRID(extensions.ST_GeomFromGeoJSON($json${"type":"LineString","coordinates":[[-97.4,32.4],[-97.18,32.52],[-96.92,32.66]]}$json$), 4326)
)
on conflict (id) do update set
  storm_date = excluded.storm_date,
  started_at = excluded.started_at,
  ended_at = excluded.ended_at,
  radar_site = excluded.radar_site,
  storm_max_in = excluded.storm_max_in,
  source = excluded.source,
  track = excluded.track;

insert into public.hail_swath_bands (storm_id, band_size_in, geom)
values (
  'a11a0001-2026-4014-8000-000000000014',
  0.75,
  extensions.ST_Multi(extensions.ST_ForcePolygonCCW(extensions.ST_SetSRID(extensions.ST_GeomFromGeoJSON($json${"type":"MultiPolygon","coordinates":[[[[-97.4,32.54372978799856],[-97.3348558694518,32.53278900934406],[-97.27962934224655,32.50163230775229],[-97.24272815652154,32.45500300860439],[-97.2297701832933,32.4],[-97.24272815652154,32.344996991395604],[-97.27962934224655,32.29836769224771],[-97.3348558694518,32.26721099065594],[-97.4,32.25627021200144],[-97.46514413054821,32.26721099065594],[-97.52037065775346,32.29836769224771],[-97.55727184347847,32.344996991395604],[-97.57022981670671,32.4],[-97.55727184347847,32.45500300860439],[-97.52037065775346,32.50163230775229],[-97.46514413054821,32.53278900934406],[-97.4,32.54372978799856]]],[[[-97.18,32.66372978799856],[-97.11476902511826,32.65278900934406],[-97.05946887484201,32.62163230775229],[-97.0225184957537,32.5750030086044],[-97.00954324811349,32.52],[-97.0225184957537,32.46499699139561],[-97.05946887484201,32.41836769224771],[-97.11476902511826,32.387210990655944],[-97.18,32.376270212001444],[-97.24523097488175,32.387210990655944],[-97.300531125158,32.41836769224771],[-97.33748150424631,32.46499699139561],[-97.35045675188653,32.52],[-97.33748150424631,32.5750030086044],[-97.300531125158,32.62163230775229],[-97.24523097488175,32.65278900934406],[-97.18,32.66372978799856]]],[[[-96.92,32.803729787998556],[-96.85466705087916,32.792789009344055],[-96.7992804510173,32.761632307752286],[-96.76227230816262,32.71500300860439],[-96.74927677658509,32.66],[-96.76227230816262,32.6049969913956],[-96.7992804510173,32.55836769224771],[-96.85466705087916,32.52721099065594],[-96.92,32.51627021200144],[-96.98533294912085,32.52721099065594],[-97.04071954898271,32.55836769224771],[-97.07772769183738,32.6049969913956],[-97.09072322341491,32.66],[-97.07772769183738,32.71500300860439],[-97.04071954898271,32.761632307752286],[-96.98533294912085,32.792789009344055],[-96.92,32.803729787998556]]],[[[-97.492416420427,32.520704630415395],[-97.27253962174034,32.6407046304154],[-97.08746037825968,32.39929536958461],[-97.307583579573,32.2792953695846],[-97.492416420427,32.520704630415395]]],[[[-97.27179242356021,32.641109597708855],[-97.0119359207648,32.78110959770885],[-96.8280640792352,32.538890402291145],[-97.0882075764398,32.39889040229115],[-97.27179242356021,32.641109597708855]]]]}$json$), 4326)))
)
on conflict (storm_id, band_size_in) do update set geom = excluded.geom;

insert into public.hail_swath_bands (storm_id, band_size_in, geom)
values (
  'a11a0001-2026-4014-8000-000000000014',
  1,
  extensions.ST_Multi(extensions.ST_ForcePolygonCCW(extensions.ST_SetSRID(extensions.ST_GeomFromGeoJSON($json${"type":"MultiPolygon","coordinates":[[[[-97.4,32.48084800574919],[-97.36335642656664,32.474693817756034],[-97.33229150501369,32.45716817311066],[-97.31153458804336,32.43093919233997],[-97.30424572810249,32.4],[-97.31153458804336,32.36906080766003],[-97.33229150501369,32.34283182688934],[-97.36335642656664,32.32530618224396],[-97.4,32.31915199425081],[-97.43664357343337,32.32530618224396],[-97.46770849498633,32.34283182688934],[-97.48846541195665,32.36906080766003],[-97.49575427189752,32.4],[-97.48846541195665,32.43093919233997],[-97.46770849498633,32.45716817311066],[-97.43664357343337,32.474693817756034],[-97.4,32.48084800574919]]],[[[-97.18,32.60084800574919],[-97.14330757662903,32.59469381775604],[-97.11220124209864,32.577168173110664],[-97.09141665386146,32.550939192339975],[-97.08411807706383,32.52],[-97.09141665386146,32.48906080766003],[-97.11220124209864,32.46283182688934],[-97.14330757662903,32.44530618224397],[-97.18,32.439151994250814],[-97.21669242337099,32.44530618224397],[-97.24779875790138,32.46283182688934],[-97.26858334613856,32.48906080766003],[-97.27588192293618,32.52],[-97.26858334613856,32.550939192339975],[-97.24779875790138,32.577168173110664],[-97.21669242337099,32.59469381775604],[-97.18,32.60084800574919]]],[[[-96.92,32.740848005749186],[-96.88325021611952,32.73469381775603],[-96.85209525369723,32.71716817311066],[-96.83127817334147,32.69093919233997],[-96.82396818682912,32.66],[-96.83127817334147,32.629060807660025],[-96.85209525369723,32.602831826889336],[-96.88325021611952,32.58530618224396],[-96.92,32.57915199425081],[-96.95674978388048,32.58530618224396],[-96.98790474630277,32.602831826889336],[-97.00872182665853,32.629060807660025],[-97.01603181317088,32.66],[-97.00872182665853,32.69093919233997],[-96.98790474630277,32.71716817311066],[-96.95674978388048,32.73469381775603],[-96.92,32.740848005749186]]],[[[-97.45198423649019,32.46789635460866],[-97.23205353722895,32.58789635460867],[-97.12794646277106,32.45210364539134],[-97.34801576350982,32.332103645391335],[-97.45198423649019,32.46789635460866]]],[[[-97.23163323825263,32.58812414871123],[-96.9717139554302,32.728124148711224],[-96.8682860445698,32.59187585128877],[-97.12836676174739,32.451875851288776],[-97.23163323825263,32.58812414871123]]]]}$json$), 4326)))
)
on conflict (storm_id, band_size_in) do update set geom = excluded.geom;

insert into public.hail_swath_bands (storm_id, band_size_in, geom)
values (
  'a11a0001-2026-4014-8000-000000000014',
  1.25,
  extensions.ST_Multi(extensions.ST_ForcePolygonCCW(extensions.ST_SetSRID(extensions.ST_GeomFromGeoJSON($json${"type":"MultiPolygon","coordinates":[[[[-97.28,32.49144089112469],[-97.26574023698952,32.48904759579401],[-97.25365139363231,32.482232067320815],[-97.24557388674387,32.472031908132216],[-97.24273744352519,32.46],[-97.24557388674387,32.447968091867786],[-97.25365139363231,32.437767932679186],[-97.26574023698952,32.43095240420599],[-97.28,32.42855910887531],[-97.29425976301049,32.43095240420599],[-97.30634860636769,32.437767932679186],[-97.31442611325613,32.447968091867786],[-97.31726255647482,32.46],[-97.31442611325613,32.472031908132216],[-97.30634860636769,32.482232067320815],[-97.29425976301049,32.48904759579401],[-97.28,32.49144089112469]]],[[[-97.1,32.59144089112469],[-97.08572436665871,32.589047595794014],[-97.0736220690847,32.58223206732082],[-97.06553557237602,32.57203190813222],[-97.06269597235226,32.56],[-97.06553557237602,32.54796809186779],[-97.0736220690847,32.53776793267919],[-97.08572436665871,32.53095240420599],[-97.1,32.528559108875314],[-97.11427563334128,32.53095240420599],[-97.12637793091528,32.53776793267919],[-97.13446442762397,32.54796809186779],[-97.13730402764773,32.56],[-97.13446442762397,32.57203190813222],[-97.12637793091528,32.58223206732082],[-97.11427563334128,32.589047595794014],[-97.1,32.59144089112469]]],[[[-97.30049954149315,32.4862554668802],[-97.1205223563537,32.5862554668802],[-97.07947764364629,32.5337445331198],[-97.25950045850685,32.4337445331198],[-97.30049954149315,32.4862554668802]]]]}$json$), 4326)))
)
on conflict (storm_id, band_size_in) do update set geom = excluded.geom;

insert into public.hail_storms (id, storm_date, started_at, ended_at, radar_site, storm_max_in, source, track)
values (
  'a11a0001-2026-4022-8000-000000000922',
  '2026-09-22',
  '2026-09-22T21:00:00.000Z',
  '2026-09-22T23:40:00.000Z',
  'KFWS',
  2,
  'sample',
  extensions.ST_SetSRID(extensions.ST_GeomFromGeoJSON($json${"type":"LineString","coordinates":[[-96.85,32.62],[-96.5,32.86],[-96.15,33.08]]}$json$), 4326)
)
on conflict (id) do update set
  storm_date = excluded.storm_date,
  started_at = excluded.started_at,
  ended_at = excluded.ended_at,
  radar_site = excluded.radar_site,
  storm_max_in = excluded.storm_max_in,
  source = excluded.source,
  track = excluded.track;

insert into public.hail_swath_bands (storm_id, band_size_in, geom)
values (
  'a11a0001-2026-4022-8000-000000000922',
  0.75,
  extensions.ST_Multi(extensions.ST_ForcePolygonCCW(extensions.ST_SetSRID(extensions.ST_GeomFromGeoJSON($json${"type":"MultiPolygon","coordinates":[[[[-96.85,32.78169601149838],[-96.7765332910254,32.76938763551206],[-96.71425122251482,32.73433634622132],[-96.6726356748106,32.68187838467994],[-96.65802223780489,32.62],[-96.6726356748106,32.558121615320054],[-96.71425122251482,32.505663653778676],[-96.7765332910254,32.470612364487934],[-96.85,32.45830398850161],[-96.92346670897459,32.470612364487934],[-96.98574877748517,32.505663653778676],[-97.02736432518938,32.558121615320054],[-97.0419777621951,32.62],[-97.02736432518938,32.68187838467994],[-96.98574877748517,32.73433634622132],[-96.92346670897459,32.76938763551206],[-96.85,32.78169601149838]]],[[[-96.5,33.021696011498385],[-96.42633515699073,33.00938763551206],[-96.36388511855617,32.97433634622132],[-96.32215733693695,32.92187838467994],[-96.30750448862133,32.86],[-96.32215733693695,32.798121615320056],[-96.36388511855617,32.74566365377868],[-96.42633515699073,32.710612364487936],[-96.5,32.698303988501614],[-96.57366484300927,32.710612364487936],[-96.63611488144383,32.74566365377868],[-96.67784266306305,32.798121615320056],[-96.69249551137867,32.86],[-96.67784266306305,32.92187838467994],[-96.63611488144383,32.97433634622132],[-96.57366484300927,33.00938763551206],[-96.5,33.021696011498385]]],[[[-96.15,33.241696011498384],[-96.07615145179159,33.22938763551206],[-96.01354567560914,33.19433634622132],[-95.97171383335368,33.14187838467994],[-95.95702444380198,33.08],[-95.97171383335368,33.018121615320055],[-96.01354567560914,32.96566365377868],[-96.07615145179159,32.930612364487935],[-96.15,32.91830398850161],[-96.22384854820842,32.930612364487935],[-96.28645432439087,32.96566365377868],[-96.32828616664634,33.018121615320055],[-96.34297555619803,33.08],[-96.32828616664634,33.14187838467994],[-96.28645432439087,33.19433634622132],[-96.22384854820842,33.22938763551206],[-96.15,33.241696011498384]]],[[[-96.97130397476359,32.745327132894666],[-96.62163112220597,32.98532713289467],[-96.37836887779403,32.73467286710533],[-96.7286960252364,32.49467286710533],[-96.97130397476359,32.745327132894666]]],[[[-96.61542145827526,32.989404569214855],[-96.26570929601596,33.209404569214854],[-96.03429070398406,32.95059543078514],[-96.38457854172474,32.730595430785144],[-96.61542145827526,32.989404569214855]]]]}$json$), 4326)))
)
on conflict (storm_id, band_size_in) do update set geom = excluded.geom;

insert into public.hail_swath_bands (storm_id, band_size_in, geom)
values (
  'a11a0001-2026-4022-8000-000000000922',
  1.25,
  extensions.ST_Multi(extensions.ST_ForcePolygonCCW(extensions.ST_SetSRID(extensions.ST_GeomFromGeoJSON($json${"type":"MultiPolygon","coordinates":[[[[-96.85,32.70084800574919],[-96.8132666455127,32.69469381775603],[-96.7821256112574,32.67716817311066],[-96.7613178374053,32.65093919233997],[-96.75401111890244,32.62],[-96.7613178374053,32.589060807660026],[-96.7821256112574,32.56283182688934],[-96.8132666455127,32.54530618224396],[-96.85,32.53915199425081],[-96.88673335448729,32.54530618224396],[-96.91787438874259,32.56283182688934],[-96.93868216259469,32.589060807660026],[-96.94598888109755,32.62],[-96.93868216259469,32.65093919233997],[-96.91787438874259,32.67716817311066],[-96.88673335448729,32.69469381775603],[-96.85,32.70084800574919]]],[[[-96.5,32.94084800574919],[-96.46316757849537,32.934693817756035],[-96.43194255927808,32.91716817311066],[-96.41107866846848,32.89093919233997],[-96.40375224431067,32.86],[-96.41107866846848,32.82906080766003],[-96.43194255927808,32.80283182688934],[-96.46316757849537,32.785306182243964],[-96.5,32.77915199425081],[-96.53683242150463,32.785306182243964],[-96.56805744072192,32.80283182688934],[-96.58892133153152,32.82906080766003],[-96.59624775568933,32.86],[-96.58892133153152,32.89093919233997],[-96.56805744072192,32.91716817311066],[-96.53683242150463,32.934693817756035],[-96.5,32.94084800574919]]],[[[-96.15,33.16084800574919],[-96.1130757258958,33.15469381775603],[-96.08177283780458,33.13716817311066],[-96.06085691667684,33.11093919233997],[-96.053512221901,33.08],[-96.06085691667684,33.04906080766003],[-96.08177283780458,33.02283182688934],[-96.1130757258958,33.00530618224396],[-96.15,32.99915199425081],[-96.18692427410421,33.00530618224396],[-96.21822716219543,33.02283182688934],[-96.23914308332317,33.04906080766003],[-96.24648777809901,33.08],[-96.23914308332317,33.11093919233997],[-96.21822716219543,33.13716817311066],[-96.18692427410421,33.15469381775603],[-96.15,33.16084800574919]]],[[[-96.91065198738178,32.68266356644733],[-96.56081556110298,32.92266356644733],[-96.43918443889702,32.797336433552665],[-96.7893480126182,32.55733643355266],[-96.91065198738178,32.68266356644733]]],[[[-96.55771072913764,32.92470228460743],[-96.20785464800798,33.144702284607426],[-96.09214535199203,33.01529771539257],[-96.44228927086236,32.79529771539257],[-96.55771072913764,32.92470228460743]]]]}$json$), 4326)))
)
on conflict (storm_id, band_size_in) do update set geom = excluded.geom;

insert into public.hail_swath_bands (storm_id, band_size_in, geom)
values (
  'a11a0001-2026-4022-8000-000000000922',
  1.75,
  extensions.ST_Multi(extensions.ST_ForcePolygonCCW(extensions.ST_SetSRID(extensions.ST_GeomFromGeoJSON($json${"type":"MultiPolygon","coordinates":[[[[-96.6,32.81593244699964],[-96.58364476974101,32.81319725233602],[-96.56977947502843,32.80540807693807],[-96.56051498129303,32.7937507521511],[-96.55726172372317,32.78],[-96.56051498129303,32.766249247848904],[-96.56977947502843,32.75459192306193],[-96.58364476974101,32.746802747663985],[-96.6,32.74406755300036],[-96.61635523025897,32.746802747663985],[-96.63022052497156,32.75459192306193],[-96.63948501870696,32.766249247848904],[-96.64273827627682,32.78],[-96.63948501870696,32.7937507521511],[-96.63022052497156,32.80540807693807],[-96.61635523025897,32.81319725233602],[-96.6,32.81593244699964]]],[[[-96.4,32.975932446999636],[-96.38361524148695,32.973197252336014],[-96.36972491392929,32.96540807693807],[-96.36044369378158,32.953750752151095],[-96.35718456267679,32.94],[-96.36044369378158,32.9262492478489],[-96.36972491392929,32.91459192306193],[-96.38361524148695,32.90680274766398],[-96.4,32.90406755300036],[-96.41638475851306,32.90680274766398],[-96.43027508607072,32.91459192306193],[-96.43955630621844,32.9262492478489],[-96.44281543732322,32.94],[-96.43955630621844,32.953750752151095],[-96.43027508607072,32.96540807693807],[-96.41638475851306,32.973197252336014],[-96.4,32.975932446999636]]],[[[-96.6294746941377,32.80602003113764],[-96.42952790869009,32.96602003113764],[-96.37047209130992,32.91397996886236],[-96.57052530586229,32.75397996886236],[-96.6294746941377,32.80602003113764]]]]}$json$), 4326)))
)
on conflict (storm_id, band_size_in) do update set geom = excluded.geom;

insert into public.hail_swath_bands (storm_id, band_size_in, geom)
values (
  'a11a0001-2026-4022-8000-000000000922',
  2,
  extensions.ST_Multi(extensions.ST_ForcePolygonCCW(extensions.ST_SetSRID(extensions.ST_GeomFromGeoJSON($json${"type":"MultiPolygon","coordinates":[[[[-96.52,32.850779734099895],[-96.51509011722418,32.84995917570081],[-96.51092771959277,32.847622423081425],[-96.50814649441296,32.844125225645335],[-96.50716985800646,32.84],[-96.50814649441296,32.83587477435467],[-96.51092771959277,32.83237757691858],[-96.51509011722418,32.830040824299196],[-96.52,32.82922026590011],[-96.52490988277582,32.830040824299196],[-96.52907228040722,32.83237757691858],[-96.53185350558704,32.83587477435467],[-96.53283014199353,32.84],[-96.53185350558704,32.844125225645335],[-96.52907228040722,32.847622423081425],[-96.52490988277582,32.84995917570081],[-96.52,32.850779734099895]]],[[[-96.46,32.91077973409989],[-96.45508679365558,32.909959175700806],[-96.45092157843877,32.90762242308142],[-96.44813847060857,32.90412522564533],[-96.44716117310317,32.9],[-96.44813847060857,32.89587477435467],[-96.45092157843877,32.89237757691858],[-96.45508679365558,32.89004082429919],[-96.46,32.88922026590011],[-96.4649132063444,32.89004082429919],[-96.46907842156122,32.89237757691858],[-96.47186152939142,32.89587477435467],[-96.47283882689682,32.9],[-96.47186152939142,32.90412522564533],[-96.46907842156122,32.90762242308142],[-96.4649132063444,32.909959175700806],[-96.46,32.91077973409989]]],[[[-96.52982456587641,32.84693297580041],[-96.46983121626302,32.9069329758004],[-96.45016878373697,32.893067024199595],[-96.51017543412358,32.8330670241996],[-96.52982456587641,32.84693297580041]]]]}$json$), 4326)))
)
on conflict (storm_id, band_size_in) do update set geom = excluded.geom;

insert into public.hail_storm_reports (id, storm_id, size_in, place, reported_at, lat, lng)
values (
  'a11a0002-2026-4022-8000-000000000922',
  'a11a0001-2026-4022-8000-000000000922',
  2,
  $txt$1 E Greenville$txt$,
  '2026-09-22T22:12:00.000Z',
  33.128,
  -96.09
)
on conflict (id) do update set
  size_in = excluded.size_in,
  place = excluded.place,
  reported_at = excluded.reported_at,
  lat = excluded.lat,
  lng = excluded.lng;

insert into public.hail_storms (id, storm_date, started_at, ended_at, radar_site, storm_max_in, source, track)
values (
  'a11a0001-2026-4030-8000-000000000830',
  '2026-08-30',
  '2026-08-30T22:15:00.000Z',
  '2026-08-31T00:20:00.000Z',
  'KFWS',
  1,
  'sample',
  extensions.ST_SetSRID(extensions.ST_GeomFromGeoJSON($json${"type":"LineString","coordinates":[[-98.1,32.5],[-97.9,32.68],[-97.68,32.86]]}$json$), 4326)
)
on conflict (id) do update set
  storm_date = excluded.storm_date,
  started_at = excluded.started_at,
  ended_at = excluded.ended_at,
  radar_site = excluded.radar_site,
  storm_max_in = excluded.storm_max_in,
  source = excluded.source,
  track = excluded.track;

insert into public.hail_swath_bands (storm_id, band_size_in, geom)
values (
  'a11a0001-2026-4030-8000-000000000830',
  0.75,
  extensions.ST_Multi(extensions.ST_ForcePolygonCCW(extensions.ST_SetSRID(extensions.ST_GeomFromGeoJSON($json${"type":"MultiPolygon","coordinates":[[[[-98.1,32.62576356449874],[-98.0429355932316,32.616190383176054],[-97.99455872510357,32.58892826928325],[-97.96223433525097,32.548127632528846],[-97.95088351900756,32.5],[-97.96223433525097,32.451872367471154],[-97.99455872510357,32.41107173071675],[-98.0429355932316,32.383809616823946],[-98.1,32.37423643550126],[-98.15706440676838,32.383809616823946],[-98.20544127489642,32.41107173071675],[-98.23776566474902,32.451872367471154],[-98.24911648099243,32.5],[-98.23776566474902,32.548127632528846],[-98.20544127489642,32.58892826928325],[-98.15706440676838,32.616190383176054],[-98.1,32.62576356449874]]],[[[-97.9,32.80576356449874],[-97.84282087207373,32.796190383176054],[-97.79434674804413,32.76892826928325],[-97.76195737387572,32.728127632528846],[-97.7505837381752,32.68],[-97.76195737387572,32.63187236747115],[-97.79434674804413,32.59107173071675],[-97.84282087207373,32.563809616823946],[-97.9,32.55423643550126],[-97.95717912792628,32.563809616823946],[-98.00565325195588,32.59107173071675],[-98.0380426261243,32.63187236747115],[-98.04941626182482,32.68],[-98.0380426261243,32.728127632528846],[-98.00565325195588,32.76892826928325],[-97.95717912792628,32.796190383176054],[-97.9,32.80576356449874]]],[[[-97.68,32.98576356449874],[-97.62270512210391,32.97619038317605],[-97.57413286998813,32.94892826928325],[-97.54167792872875,32.908127632528846],[-97.53028126892771,32.86],[-97.54167792872875,32.81187236747115],[-97.57413286998813,32.77107173071675],[-97.62270512210391,32.743809616823945],[-97.68,32.73423643550126],[-97.7372948778961,32.743809616823945],[-97.78586713001188,32.77107173071675],[-97.81832207127127,32.81187236747115],[-97.8297187310723,32.86],[-97.81832207127127,32.908127632528846],[-97.78586713001188,32.94892826928325],[-97.7372948778961,32.97619038317605],[-97.68,32.98576356449874]]],[[[-98.20885863079852,32.5859495062598],[-98.00907747804287,32.7659495062598],[-97.79092252195714,32.5940504937402],[-97.99114136920147,32.4140504937402],[-98.20885863079852,32.5859495062598]]],[[[-98.00419992453661,32.770134933982646],[-97.78441086056444,32.950134933982646],[-97.57558913943558,32.76986506601735],[-97.7958000754634,32.58986506601735],[-98.00419992453661,32.770134933982646]]]]}$json$), 4326)))
)
on conflict (storm_id, band_size_in) do update set geom = excluded.geom;

insert into public.hail_swath_bands (storm_id, band_size_in, geom)
values (
  'a11a0001-2026-4030-8000-000000000830',
  1,
  extensions.ST_Multi(extensions.ST_ForcePolygonCCW(extensions.ST_SetSRID(extensions.ST_GeomFromGeoJSON($json${"type":"MultiPolygon","coordinates":[[[[-97.98,32.62491555874955],[-97.9596016901862,32.62149656542002],[-97.94230883813042,32.61176009617259],[-97.93075412379805,32.59718844018887],[-97.92669664770244,32.58],[-97.93075412379805,32.562811559811124],[-97.94230883813042,32.54823990382741],[-97.9596016901862,32.53850343457998],[-97.98,32.53508444125045],[-98.0003983098138,32.53850343457998],[-98.01769116186959,32.54823990382741],[-98.02924587620195,32.562811559811124],[-98.03330335229757,32.58],[-98.02924587620195,32.59718844018887],[-98.01769116186959,32.61176009617259],[-98.0003983098138,32.62149656542002],[-97.98,32.62491555874955]]],[[[-97.82,32.78491555874955],[-97.79956514410101,32.78149656542002],[-97.78224130977023,32.77176009617259],[-97.77066589374354,32.75718844018888],[-97.7666011481796,32.74],[-97.77066589374354,32.72281155981113],[-97.78224130977023,32.70823990382741],[-97.79956514410101,32.69850343457998],[-97.82,32.69508444125045],[-97.84043485589898,32.69850343457998],[-97.85775869022976,32.70823990382741],[-97.86933410625645,32.72281155981113],[-97.87339885182038,32.74],[-97.86933410625645,32.75718844018888],[-97.85775869022976,32.77176009617259],[-97.84043485589898,32.78149656542002],[-97.82,32.78491555874955]]],[[[-98.02077670107217,32.608927343587844],[-97.86084975755598,32.76892734358785],[-97.779150242444,32.711072656412156],[-97.93922329892784,32.55107265641215],[-98.02077670107217,32.608927343587844]]]]}$json$), 4326)))
)
on conflict (storm_id, band_size_in) do update set geom = excluded.geom;

-- ========== 20261108180000_opportunity_referral_name.sql ==========
-- A referral seed can name a person or group that is not a contact.

alter table public.opportunities
  add column if not exists referral_name text not null default '';

notify pgrst, 'reload schema';

-- ========== 20261109180000_material_order_workflow.sql ==========
-- Delivery window, supplier account, and send status for material orders.

alter table public.material_orders
  add column if not exists status text not null default 'draft',
  add column if not exists fulfillment text not null default 'delivery',
  add column if not exists delivery_window text not null default 'morning',
  add column if not exists on_calendar boolean not null default true,
  add column if not exists quick_notes text not null default '',
  add column if not exists sent_at timestamptz,
  add column if not exists branch text not null default '',
  add column if not exists account_number text not null default '';

notify pgrst, 'reload schema';

-- ========== 20261110200000_task_assignees.sql ==========
-- One task can be assigned to several people.
-- Open review copies (one row per person) fold into that shared task.

alter table public.tasks
  add column if not exists assignees text[] not null default '{}';

update public.tasks
set assignees = array[btrim(assignee)]
where coalesce(cardinality(assignees), 0) = 0
  and btrim(coalesce(assignee, '')) <> ''
  and position(' | ' in assignee) = 0;

update public.tasks
set assignees = (
  select coalesce(array_agg(btrim(part) order by ord), '{}')
  from unnest(string_to_array(assignee, ' | ')) with ordinality as piece(part, ord)
  where btrim(part) <> ''
)
where coalesce(cardinality(assignees), 0) = 0
  and position(' | ' in coalesce(assignee, '')) > 0;

update public.tasks
set assignee = assignees[1]
where coalesce(cardinality(assignees), 0) > 0
  and position(' | ' in coalesce(assignee, '')) > 0;

do $$
declare
  rec record;
  keep uuid;
  people text[];
begin
  for rec in
    select company_id, related_id, title
    from public.tasks
    where completed = false
      and related_id is not null
      and (
        (related_type = 'job' and title like 'Review job code %')
        or title like 'Review closeout %'
        or title like 'Review refund %'
      )
    group by company_id, related_id, title
    having count(*) > 1
  loop
    select id into keep
    from public.tasks
    where company_id = rec.company_id
      and related_id = rec.related_id
      and title = rec.title
      and completed = false
    order by created_at, id
    limit 1;

    select coalesce(array_agg(name order by name), '{}')
      into people
    from (
      select distinct btrim(person) as name
      from public.tasks t
      cross join lateral unnest(
        case
          when coalesce(cardinality(t.assignees), 0) > 0 then t.assignees
          when btrim(coalesce(t.assignee, '')) <> '' then array[t.assignee]
          else array[]::text[]
        end
      ) as person
      where t.company_id = rec.company_id
        and t.related_id = rec.related_id
        and t.title = rec.title
        and t.completed = false
        and btrim(person) <> ''
    ) names;

    update public.tasks
    set
      assignees = people,
      assignee = coalesce(people[1], assignee)
    where id = keep;

    delete from public.tasks
    where company_id = rec.company_id
      and related_id = rec.related_id
      and title = rec.title
      and completed = false
      and id <> keep;
  end loop;
end $$;

create or replace function public.due_task_reminders()
returns table (
  task_id uuid,
  company_id uuid,
  title text,
  due_at date,
  assignee text,
  notes text,
  related_type public.entity_kind,
  related_id uuid,
  assignee_email text,
  assignee_name text,
  company_name text,
  company_email text
)
language sql
security definer
set search_path = public
as $$
  select
    t.id,
    t.company_id,
    t.title,
    t.due_at,
    person.name,
    coalesce(t.notes, ''),
    t.related_type,
    t.related_id,
    nullif(trim(tm.email), ''),
    coalesce(nullif(trim(tm.name), ''), person.name),
    coalesce(c.name, ''),
    coalesce(nullif(trim(c.email), ''), '')
  from public.tasks t
  join public.companies c on c.id = t.company_id
  cross join lateral (
    select btrim(raw_name) as name
    from unnest(
      case
        when coalesce(cardinality(t.assignees), 0) > 0 then t.assignees
        when position(' | ' in coalesce(t.assignee, '')) > 0 then string_to_array(t.assignee, ' | ')
        when btrim(coalesce(t.assignee, '')) <> '' then array[t.assignee]
        else array[]::text[]
      end
    ) as raw_name
    where btrim(raw_name) <> ''
  ) person
  join public.team_members tm
    on tm.company_id = t.company_id
   and not tm.locked
   and lower(trim(tm.name)) = lower(person.name)
  where t.completed = false
    and t.due_at <= (timezone('utc', now()))::date
    and t.reminded_at is null
    and coalesce(trim(tm.email), '') <> '';
$$;

revoke all on function public.due_task_reminders() from public;
grant execute on function public.due_task_reminders() to anon, authenticated;

notify pgrst, 'reload schema';

-- ========== 20261110230000_estimate_opened_email.sql ==========
-- Proposal-opened email needs the property, amount, logo, and open count
-- alongside the project manager the earlier function already returns.

create or replace function public.log_estimate_opened(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  est public.estimates%rowtype;
  v_job public.jobs%rowtype;
  v_opp public.opportunities%rowtype;
  v_pm public.team_members%rowtype;
  v_company public.companies%rowtype;
  v_contact_name text;
  v_label text;
  v_body text;
  v_author text;
  v_address text;
  v_street text;
  v_city text;
  v_state text;
  v_postal text;
  v_market text;
  v_open_count integer;
  v_viewer_tz text;
  v_entity_type public.entity_kind;
  v_entity_id uuid;
  v_activity_id uuid;
begin
  if length(trim(coalesce(p_token, ''))) < 6 then
    return null;
  end if;

  select * into est
  from public.estimates
  where share_token = trim(p_token)
     or (second_share_token <> '' and second_share_token = trim(p_token))
  limit 1;
  if not found then
    return null;
  end if;

  if est.job_id is not null then
    select * into v_job from public.jobs where id = est.job_id;
  elsif est.opportunity_id is not null then
    select * into v_job
    from public.jobs
    where opportunity_id = est.opportunity_id
    order by created_at desc
    limit 1;
  end if;

  if est.opportunity_id is not null then
    select * into v_opp from public.opportunities where id = est.opportunity_id;
  end if;

  select * into v_company from public.companies where id = est.company_id;

  if v_job.owner_staff_id is not null then
    select * into v_pm from public.team_members where id = v_job.owner_staff_id;
  end if;
  if v_pm.id is null and coalesce(trim(v_job.project_manager), '') <> '' then
    select * into v_pm
    from public.team_members
    where company_id = est.company_id
      and lower(trim(name)) = lower(trim(v_job.project_manager))
    limit 1;
  end if;
  if v_pm.id is null and coalesce(trim(v_job.sales_rep), '') <> '' then
    select * into v_pm
    from public.team_members
    where company_id = est.company_id
      and lower(trim(name)) = lower(trim(v_job.sales_rep))
    limit 1;
  end if;
  if v_pm.id is null and v_opp.owner_staff_id is not null then
    select * into v_pm from public.team_members where id = v_opp.owner_staff_id;
  end if;
  if v_pm.id is null and coalesce(trim(v_opp.estimator), '') <> '' then
    select * into v_pm
    from public.team_members
    where company_id = est.company_id
      and lower(trim(name)) = lower(trim(v_opp.estimator))
    limit 1;
  end if;

  select name into v_contact_name
  from public.contacts
  where id = coalesce(
    case
      when est.second_contact_id is not null
           and est.second_share_token <> ''
           and est.second_share_token = trim(p_token)
           and est.share_token is distinct from trim(p_token)
      then est.second_contact_id
      else est.contact_id
    end,
    est.contact_id
  );

  v_label := coalesce(nullif(trim(est.number), ''), nullif(trim(est.name), ''), 'the proposal');
  v_author := coalesce(nullif(trim(v_contact_name), ''), 'Homeowner');
  v_body := v_author || ' opened proposal ' || v_label || '.';

  v_street := nullif(trim(coalesce(est.street, v_job.street, v_opp.street, '')), '');
  v_city := nullif(trim(coalesce(est.city, v_job.city, v_opp.city, '')), '');
  v_state := nullif(trim(coalesce(est.state, v_job.state, v_opp.state, '')), '');
  v_postal := nullif(trim(coalesce(est.postal_code, v_job.postal_code, v_opp.postal_code, '')), '');
  v_address := trim(both ' ' from concat_ws(', ',
    v_street,
    nullif(trim(concat_ws(' ', v_city, v_state)), ''),
    v_postal
  ));
  v_market := coalesce(
    nullif(trim(coalesce(v_job.market, '')), ''),
    nullif(trim(coalesce(v_opp.market, '')), ''),
    'residential'
  );

  select count(*)::integer,
         coalesce((array_agg(e.time_zone order by e.created_at desc))[1], '')
    into v_open_count, v_viewer_tz
  from public.estimate_signature_events e
  where e.estimate_id = est.id
    and e.kind = 'opened';

  if v_job.id is not null then
    v_entity_type := 'job';
    v_entity_id := v_job.id;
  elsif est.opportunity_id is not null then
    v_entity_type := 'opportunity';
    v_entity_id := est.opportunity_id;
  end if;

  if v_entity_id is not null then
    if not exists (
      select 1
      from public.activities a
      where a.company_id = est.company_id
        and a.entity_type = v_entity_type
        and a.entity_id = v_entity_id
        and a.body = v_body
        and a.created_at > now() - interval '15 minutes'
    ) then
      insert into public.activities (company_id, entity_type, entity_id, type, body, author)
      values (est.company_id, v_entity_type, v_entity_id, 'note', v_body, v_author)
      returning id into v_activity_id;
    end if;
  end if;

  return jsonb_build_object(
    'ok', true,
    'activityId', v_activity_id,
    'notify', jsonb_build_object(
      'staffId', v_pm.id,
      'name', coalesce(v_pm.name, ''),
      'phone', coalesce(v_pm.phone, ''),
      'email', coalesce(v_pm.email, ''),
      'estimateId', est.id,
      'estimateNumber', coalesce(est.number, ''),
      'estimateName', coalesce(est.name, ''),
      'jobId', v_job.id,
      'jobCode', coalesce(v_job.code, ''),
      'address', coalesce(v_address, ''),
      'street', coalesce(v_street, ''),
      'city', coalesce(v_city, ''),
      'state', coalesce(v_state, ''),
      'postalCode', coalesce(v_postal, ''),
      'contactName', coalesce(v_contact_name, ''),
      'companyName', coalesce(v_company.name, ''),
      'companyEmail', coalesce(v_company.email, ''),
      'companyPhone', coalesce(v_company.phone, ''),
      'companyId', est.company_id,
      'companyLogoUrl', coalesce(v_company.logo_url, ''),
      'companyLogoStoragePath', coalesce(v_company.logo_storage_path, ''),
      'cardLogoUrl', coalesce(v_company.card_logo_url, ''),
      'cardLogoStoragePath', coalesce(v_company.card_logo_storage_path, ''),
      'staffTimeZone', coalesce(v_pm.time_zone, ''),
      'viewerTimeZone', coalesce(v_viewer_tz, ''),
      'openedAt', now(),
      'openCount', coalesce(v_open_count, 0),
      'market', v_market,
      'taxRate', coalesce(est.tax_rate, 0),
      'discountKind', coalesce(est.discount_kind, 'percent'),
      'discountValue', coalesce(est.discount_value, 0),
      'marginPercent', coalesce(est.margin_percent, 0),
      'subtotalOverride', est.subtotal_override,
      'packageMode', coalesce(est.package_mode, ''),
      'selectedPackage', coalesce(est.selected_package, ''),
      'lines', coalesce((
        select jsonb_agg(jsonb_build_object(
          'quantity', line.quantity,
          'unitCost', line.unit_cost,
          'optional', line.optional,
          'selected', line.selected,
          'taxable', line.taxable,
          'package', coalesce(line.package, ''),
          'groupName', coalesce(line.group_name, '')
        ) order by line.sort_order)
        from public.estimate_lines line
        where line.estimate_id = est.id
      ), '[]'::jsonb)
    )
  );
end;
$$;

revoke all on function public.log_estimate_opened(text) from public;
grant execute on function public.log_estimate_opened(text) to anon, authenticated;

notify pgrst, 'reload schema';

-- ========== 20261112140000_estimate_assignee_signature.sql ==========
-- Someone assigned to the job signs the estimate before it is sent.
-- Opening a share link no longer stamps a contractor signature.

alter table public.estimates
  add column if not exists owner_signed_image text not null default '';

alter table public.estimates
  add column if not exists owner_signed_title text not null default '';

alter table public.estimates
  add column if not exists owner_signed_staff_id uuid references public.team_members (id) on delete set null;

create or replace function public.shared_estimate(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  est public.estimates%rowtype;
  company public.companies%rowtype;
  contact_name text;
  contact_phone text;
  contact_email text;
  second_name text;
  second_phone text;
  second_email text;
  customer_name text;
  work_market text;
  v_token text;
  v_role text;
begin
  if p_token is null or length(trim(p_token)) < 6 then
    return null;
  end if;
  v_token := trim(p_token);
  select * into est
  from public.estimates
  where share_token = v_token
     or (second_share_token <> '' and second_share_token = v_token)
  limit 1;
  if not found then
    return null;
  end if;

  if est.second_contact_id is not null
     and est.second_share_token <> ''
     and est.second_share_token = v_token
     and est.share_token is distinct from v_token then
    v_role := 'second';
  else
    v_role := 'primary';
  end if;

  if est.status = 'sent' then
    update public.estimates set status = 'viewed' where id = est.id;
    est.status := 'viewed';
  end if;

  select * into company from public.companies where id = est.company_id;
  select c.name, c.phone, c.email
    into contact_name, contact_phone, contact_email
  from public.contacts c
  where c.id = coalesce(
    est.contact_id,
    (select j.primary_contact_id from public.jobs j where j.id = est.job_id),
    (select o.primary_contact_id from public.opportunities o where o.id = est.opportunity_id)
  );
  select c.name, c.phone, c.email
    into second_name, second_phone, second_email
  from public.contacts c
  where c.id = est.second_contact_id;
  customer_name := coalesce(contact_name, 'Homeowner');
  if second_name is not null and second_name <> '' and second_name is distinct from contact_name then
    customer_name := customer_name || ' and ' || second_name;
  end if;
  select coalesce(
    (select nullif(j.market, '') from public.jobs j where j.id = est.job_id),
    (select nullif(o.market, '') from public.opportunities o where o.id = est.opportunity_id),
    'residential'
  ) into work_market;
  return jsonb_build_object(
    'customer', customer_name,
    'customerPhone', coalesce(contact_phone, ''),
    'customerEmail', coalesce(contact_email, ''),
    'primaryCustomer', coalesce(contact_name, 'Homeowner'),
    'secondCustomer', second_name,
    'secondCustomerPhone', coalesce(second_phone, ''),
    'secondCustomerEmail', coalesce(second_email, ''),
    'viewerSigner', v_role,
    'market', work_market,
    'company', jsonb_build_object(
      'name', coalesce(company.name, ''),
      'slug', coalesce(company.slug, ''),
      'phone', coalesce(company.phone, ''),
      'email', coalesce(company.email, ''),
      'website', coalesce(company.website, ''),
      'street', coalesce(company.street, ''),
      'city', coalesce(company.city, ''),
      'state', coalesce(company.state, ''),
      'postalCode', coalesce(company.postal_code, ''),
      'licenseNumber', coalesce(company.license_number, ''),
      'logoUrl', coalesce(company.logo_url, ''),
      'paymentVenmo', coalesce(company.payment_venmo, ''),
      'paymentZelle', coalesce(company.payment_zelle, ''),
      'paymentCashapp', coalesce(company.payment_cashapp, ''),
      'paymentPaypal', coalesce(company.payment_paypal, ''),
      'paymentNote', coalesce(company.payment_note, '')
    ),
    'projectManager', public.document_project_manager(est.company_id, est.job_id, est.opportunity_id),
    'estimate', jsonb_build_object(
      'id', est.id,
      'number', est.number,
      'name', est.name,
      'clientId', est.client_id,
      'opportunityId', est.opportunity_id,
      'jobId', est.job_id,
      'contactId', est.contact_id,
      'secondContactId', est.second_contact_id,
      'status', est.status,
      'notes', coalesce(est.notes, ''),
      'validUntil', est.valid_until,
      'sentAt', est.sent_at,
      'acceptedAt', est.accepted_at,
      'secondAcceptedAt', est.second_accepted_at,
      'ownerSignedAt', est.owner_signed_at,
      'ownerSignedName', est.owner_signed_name,
      'ownerSignedImage', coalesce(est.owner_signed_image, ''),
      'ownerSignedStaffId', est.owner_signed_staff_id,
      'ownerSignedTitle', coalesce(est.owner_signed_title, ''),
      'createdAt', est.created_at,
      'taxRate', case when work_market = 'commercial' then est.tax_rate else 0 end,
      'discountKind', est.discount_kind,
      'discountValue', est.discount_value,
      'depositKind', est.deposit_kind,
      'depositValue', est.deposit_value,
      'marginPercent', coalesce(est.margin_percent, 0),
      'intro', est.intro,
      'terms', est.terms,
      'street', est.street,
      'city', est.city,
      'state', est.state,
      'postalCode', est.postal_code,
      'shareToken', est.share_token,
      'secondShareToken', est.second_share_token,
      'signatureName', coalesce(est.signature_name, ''),
      'signatureImage', coalesce(est.signature_image, ''),
      'secondSignatureName', coalesce(est.second_signature_name, ''),
      'secondSignatureImage', coalesce(est.second_signature_image, ''),
      'subtotalOverride', est.subtotal_override,
      'hideLinePrices', coalesce(est.hide_line_prices, false),
      'packageMode', coalesce(est.package_mode, ''),
      'selectedPackage', coalesce(est.selected_package, 'better')
    ),
    'lines', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', line.id,
        'estimateId', line.estimate_id,
        'catalogItemId', line.catalog_item_id,
        'title', line.title,
        'description', line.description,
        'quantity', line.quantity,
        'unit', line.unit,
        'unitCost', line.unit_cost,
        'sortOrder', line.sort_order,
        'groupName', line.group_name,
        'optional', line.optional,
        'selected', line.selected,
        'taxable', line.taxable,
        'package', coalesce(line.package, ''),
        'photoIds', coalesce(line.photo_ids, '{}'::uuid[]),
        'photos', (
          select coalesce(jsonb_agg(
            jsonb_build_object(
              'id', photo.id,
              'imageUrl', photo.image_url,
              'caption', coalesce(photo.caption, '')
            ) order by ord.ord
          ), '[]'::jsonb)
          from unnest(coalesce(line.photo_ids, '{}'::uuid[])) with ordinality as ord(id, ord)
          join public.job_photos photo on photo.id = ord.id
        )
      ) order by line.sort_order)
      from public.estimate_lines line
      where line.estimate_id = est.id
    ), '[]'::jsonb),
    'payments', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', payment.id,
        'invoiceId', payment.invoice_id,
        'jobId', payment.job_id,
        'estimateId', payment.estimate_id,
        'amount', payment.amount,
        'method', payment.method,
        'paidAt', payment.paid_at,
        'reference', payment.reference,
        'postingStatus', payment.posting_status
      ) order by payment.paid_at)
      from public.payments payment
      where payment.estimate_id = est.id
        and payment.posting_status in ('pending', 'posted')
    ), '[]'::jsonb)
  );
end;
$$;

revoke all on function public.shared_estimate(text) from public;
grant execute on function public.shared_estimate(text) to anon, authenticated;


-- ========== 20261118180000_price_list_supplier.sql ==========
-- A price list belongs to the supplier it was ordered from.
-- A blank vendor is the company book, used until that supplier has its own list.
-- A new list outdates earlier lists for the same supplier only.

alter table public.price_lists
  add column if not exists vendor text not null default '';

create index if not exists price_lists_company_vendor_idx
  on public.price_lists (company_id, vendor);

notify pgrst, 'reload schema';


-- ========== 20261122120000_job_pay_at_close.sql ==========
-- Pay at Close: repairs completed before a home sale, paid from seller proceeds at closing.
-- One row per job. Public property record, liens, checklist, and the risk report live in jsonb
-- so a round trip saves the whole underwriting file.

create table if not exists public.job_pay_at_close (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  job_id uuid not null references public.jobs (id) on delete cascade,
  status text not null default 'screening',
  contract_value numeric(14, 2) not null default 0,
  deposit_amount numeric(14, 2) not null default 0,
  expected_close_date date,
  listing_status text not null default '',
  list_price numeric(14, 2) not null default 0,
  contract_price numeric(14, 2) not null default 0,
  seller_concessions numeric(14, 2) not null default 0,
  title_company text not null default '',
  escrow_officer text not null default '',
  escrow_email text not null default '',
  escrow_phone text not null default '',
  escrow_file_number text not null default '',
  listing_agent text not null default '',
  signer_names text not null default '',
  property jsonb,
  liens jsonb not null default '[]'::jsonb,
  checklist jsonb not null default '[]'::jsonb,
  report jsonb,
  notes text not null default '',
  requested_by uuid references public.team_members (id) on delete set null,
  requested_by_name text not null default '',
  requested_at timestamptz,
  decided_by uuid references public.team_members (id) on delete set null,
  decided_by_name text not null default '',
  decided_at timestamptz,
  decision_note text not null default '',
  interview jsonb not null default '{"answers":{},"completedAt":null}'::jsonb,
  application_token text,
  application_sent_at timestamptz,
  application_sent_to text not null default '',
  application_submitted_at timestamptz,
  application_signature_name text not null default '',
  application_signature_image text not null default '',
  application_authorizations jsonb not null default '[]'::jsonb,
  application_uploads jsonb not null default '[]'::jsonb,
  application_ip text not null default '',
  application_user_agent text not null default '',
  updated_at timestamptz not null default now(),
  constraint job_pay_at_close_job_id_key unique (job_id),
  constraint job_pay_at_close_status_check check (
    status in (
      'screening',
      'approved',
      'declined',
      'in_progress',
      'awaiting_close',
      'paid',
      'fell_through'
    )
  )
);

create index if not exists job_pay_at_close_company_id_idx on public.job_pay_at_close (company_id);
create index if not exists job_pay_at_close_status_idx on public.job_pay_at_close (company_id, status);
create index if not exists job_pay_at_close_close_date_idx on public.job_pay_at_close (company_id, expected_close_date);

alter table public.job_pay_at_close enable row level security;

drop policy if exists "company isolation" on public.job_pay_at_close;
create policy "company isolation" on public.job_pay_at_close
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

grant select, insert, update, delete on table public.job_pay_at_close to authenticated;

-- Approving or declining a request is a company admin decision. The UI hides the controls
-- from everyone else; this trigger makes the rule hold for any client.
create or replace function public.job_pay_at_close_guard_decision()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  decision_changed boolean;
begin
  decision_changed :=
    tg_op = 'INSERT'
      and (new.status in ('approved', 'declined') or new.decided_at is not null)
    or tg_op = 'UPDATE'
      and (
        (new.status in ('approved', 'declined') and new.status is distinct from old.status)
        or new.decided_at is distinct from old.decided_at
        or new.decided_by is distinct from old.decided_by
      );
  if decision_changed and auth.uid() is not null and not public.current_is_company_admin() then
    raise exception 'Only a company admin can approve or decline a pay-at-close request.'
      using errcode = '42501';
  end if;
  if tg_op = 'UPDATE' and old.status = 'screening' and old.decided_at is null
     and new.status in ('in_progress', 'awaiting_close', 'paid') then
    raise exception 'A pay-at-close request must be approved by a company admin before work starts.'
      using errcode = '23514';
  end if;
  -- A signed homeowner application is a record. Office saves that arrive with a stale copy
  -- keep the signed columns as they were; the homeowner's RPC is the only path that sets them.
  if tg_op = 'UPDATE' and old.application_submitted_at is not null and auth.uid() is not null then
    new.application_submitted_at := old.application_submitted_at;
    new.application_signature_name := old.application_signature_name;
    new.application_signature_image := old.application_signature_image;
    new.application_authorizations := old.application_authorizations;
    new.application_ip := old.application_ip;
    new.application_user_agent := old.application_user_agent;
    new.application_uploads := old.application_uploads;
  end if;
  return new;
end $$;

revoke all on function public.job_pay_at_close_guard_decision() from public;

drop trigger if exists job_pay_at_close_guard_decision on public.job_pay_at_close;
create trigger job_pay_at_close_guard_decision
  before insert or update on public.job_pay_at_close
  for each row execute function public.job_pay_at_close_guard_decision();

do $$
begin
  execute 'alter publication supabase_realtime add table public.job_pay_at_close';
exception
  when duplicate_object then null;
  when undefined_object then null;
end $$;

-- ---------------------------------------------------------------------------
-- Homeowner application. The office sends a tokenized link; the homeowner answers
-- the qualification questions in their own words, uploads a payoff statement, checks
-- the authorizations, and signs. Everything lands on the same row.
-- ---------------------------------------------------------------------------

-- Columns added after the first version of this migration shipped. Safe to re-run.
alter table public.job_pay_at_close
  add column if not exists requested_by uuid references public.team_members (id) on delete set null,
  add column if not exists requested_by_name text not null default '',
  add column if not exists requested_at timestamptz,
  add column if not exists decided_by uuid references public.team_members (id) on delete set null,
  add column if not exists decided_by_name text not null default '',
  add column if not exists decided_at timestamptz,
  add column if not exists decision_note text not null default '',
  add column if not exists interview jsonb not null default '{"answers":{},"completedAt":null}'::jsonb,
  add column if not exists application_token text,
  add column if not exists application_sent_at timestamptz,
  add column if not exists application_sent_to text not null default '',
  add column if not exists application_submitted_at timestamptz,
  add column if not exists application_signature_name text not null default '',
  add column if not exists application_signature_image text not null default '',
  add column if not exists application_authorizations jsonb not null default '[]'::jsonb,
  add column if not exists application_uploads jsonb not null default '[]'::jsonb,
  add column if not exists application_ip text not null default '',
  add column if not exists application_user_agent text not null default '';

create unique index if not exists job_pay_at_close_application_token_key
  on public.job_pay_at_close (application_token)
  where application_token is not null;

-- What the homeowner's page needs. Anonymous callers get only this row's public shape.
create or replace function public.shared_pay_at_close_application(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  rec public.job_pay_at_close%rowtype;
  job public.jobs%rowtype;
  company public.companies%rowtype;
  rep public.team_members%rowtype;
  homeowner_name text;
begin
  if p_token is null or length(trim(p_token)) < 16 then
    return null;
  end if;

  select * into rec from public.job_pay_at_close where application_token = trim(p_token) limit 1;
  if not found then
    return null;
  end if;
  select * into job from public.jobs where id = rec.job_id;
  select * into company from public.companies where id = rec.company_id;
  if rec.requested_by is not null then
    select * into rep from public.team_members where id = rec.requested_by;
  end if;
  if rep.id is null and job.owner_staff_id is not null then
    select * into rep from public.team_members where id = job.owner_staff_id;
  end if;
  select name into homeowner_name from public.contacts where id = job.primary_contact_id;

  return jsonb_build_object(
    'token', rec.application_token,
    'company', jsonb_build_object(
      'name', coalesce(company.name, ''),
      'phone', coalesce(company.phone, ''),
      'email', coalesce(company.email, ''),
      'website', coalesce(company.website, ''),
      'logoUrl', coalesce(company.logo_url, '')
    ),
    'rep', case when rep.id is null then null else jsonb_build_object(
      'name', coalesce(rep.name, ''),
      'title', coalesce(rep.title, ''),
      'phone', coalesce(rep.phone, ''),
      'email', coalesce(rep.email, '')
    ) end,
    'job', jsonb_build_object(
      'name', coalesce(job.name, ''),
      'street', coalesce(job.street, ''),
      'city', coalesce(job.city, ''),
      'state', coalesce(job.state, ''),
      'postalCode', coalesce(job.postal_code, '')
    ),
    'homeowner', coalesce(homeowner_name, ''),
    'contractValue', rec.contract_value,
    'fields', jsonb_build_object(
      'listingStatus', rec.listing_status,
      'listingAgent', rec.listing_agent,
      'listPrice', rec.list_price,
      'contractPrice', rec.contract_price,
      'expectedCloseDate', rec.expected_close_date,
      'signerNames', rec.signer_names,
      'depositAmount', rec.deposit_amount,
      'titleCompany', rec.title_company,
      'escrowOfficer', rec.escrow_officer,
      'escrowEmail', rec.escrow_email,
      'escrowPhone', rec.escrow_phone,
      'escrowFileNumber', rec.escrow_file_number
    ),
    'answers', coalesce(rec.interview->'answers', '{}'::jsonb),
    'sentAt', rec.application_sent_at,
    'submittedAt', rec.application_submitted_at,
    'signatureName', rec.application_signature_name,
    'uploads', coalesce(rec.application_uploads, '[]'::jsonb)
  );
end $$;

revoke all on function public.shared_pay_at_close_application(text) from public;
grant execute on function public.shared_pay_at_close_application(text) to anon, authenticated;

-- The homeowner submits once. Answers merge into the interview and are marked as theirs;
-- record fields update only when the homeowner supplied a value. Signature and every
-- authorization are required. Status and approval columns are never touched here.
create or replace function public.submit_pay_at_close_application(
  p_token text,
  p_answers jsonb,
  p_fields jsonb,
  p_signature_name text,
  p_signature_image text,
  p_authorizations jsonb,
  p_ip text default '',
  p_user_agent text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  rec public.job_pay_at_close%rowtype;
  answers jsonb;
  sources jsonb;
  k text;
  v_listing text;
  v_close date;
begin
  if p_token is null or length(trim(p_token)) < 16 then
    return jsonb_build_object('ok', false, 'error', 'This link is not valid.');
  end if;
  select * into rec from public.job_pay_at_close where application_token = trim(p_token) for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'This link is not valid.');
  end if;
  if rec.application_submitted_at is not null then
    return jsonb_build_object('ok', false, 'error', 'This application was already submitted.', 'submitted', true);
  end if;
  if coalesce(trim(p_signature_name), '') = '' or coalesce(p_signature_image, '') = '' then
    return jsonb_build_object('ok', false, 'error', 'Type and draw your signature to submit.');
  end if;
  if jsonb_typeof(p_authorizations) <> 'array' or jsonb_array_length(p_authorizations) < 4 then
    return jsonb_build_object('ok', false, 'error', 'Check each authorization to submit.');
  end if;

  answers := coalesce(rec.interview->'answers', '{}'::jsonb);
  sources := coalesce(rec.interview->'sources', '{}'::jsonb);
  if jsonb_typeof(p_answers) = 'object' then
    for k in select jsonb_object_keys(p_answers) loop
      if p_answers->k is null or jsonb_typeof(p_answers->k) = 'null' then
        continue;
      end if;
      answers := answers || jsonb_build_object(k, p_answers->k);
      sources := sources || jsonb_build_object(k, 'homeowner');
    end loop;
  end if;

  v_listing := nullif(trim(coalesce(p_fields->>'listingStatus', '')), '');
  if v_listing is not null and v_listing not in ('not_listed','coming_soon','active','pending','under_contract','sold','off_market') then
    v_listing := null;
  end if;
  begin
    v_close := nullif(trim(coalesce(p_fields->>'expectedCloseDate', '')), '')::date;
  exception when others then
    v_close := null;
  end;

  update public.job_pay_at_close
  set
    interview = jsonb_set(jsonb_set(coalesce(interview, '{}'::jsonb), '{answers}', answers, true), '{sources}', sources, true),
    listing_status = coalesce(v_listing, listing_status),
    listing_agent = coalesce(nullif(trim(p_fields->>'listingAgent'), ''), listing_agent),
    list_price = coalesce((p_fields->>'listPrice')::numeric, list_price),
    contract_price = coalesce((p_fields->>'contractPrice')::numeric, contract_price),
    expected_close_date = coalesce(v_close, expected_close_date),
    signer_names = coalesce(nullif(trim(p_fields->>'signerNames'), ''), signer_names),
    deposit_amount = coalesce((p_fields->>'depositAmount')::numeric, deposit_amount),
    title_company = coalesce(nullif(trim(p_fields->>'titleCompany'), ''), title_company),
    escrow_officer = coalesce(nullif(trim(p_fields->>'escrowOfficer'), ''), escrow_officer),
    escrow_email = coalesce(nullif(trim(p_fields->>'escrowEmail'), ''), escrow_email),
    escrow_phone = coalesce(nullif(trim(p_fields->>'escrowPhone'), ''), escrow_phone),
    escrow_file_number = coalesce(nullif(trim(p_fields->>'escrowFileNumber'), ''), escrow_file_number),
    application_submitted_at = now(),
    application_signature_name = trim(p_signature_name),
    application_signature_image = p_signature_image,
    application_authorizations = p_authorizations,
    application_ip = coalesce(p_ip, ''),
    application_user_agent = left(coalesce(p_user_agent, ''), 400),
    updated_at = now()
  where id = rec.id;

  return jsonb_build_object('ok', true, 'submittedAt', now());
end $$;

revoke all on function public.submit_pay_at_close_application(text, jsonb, jsonb, text, text, jsonb, text, text) from public;
grant execute on function public.submit_pay_at_close_application(text, jsonb, jsonb, text, text, jsonb, text, text) to anon, authenticated;

-- Private bucket. The homeowner's file is written by the server with the service role;
-- the office reads it with a signed URL under the company folder.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('pay-at-close-applications', 'pay-at-close-applications', false, 15728640, null)
on conflict (id) do update
set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "company pay at close applications" on storage.objects;
create policy "company pay at close applications"
on storage.objects for select to authenticated
using (
  bucket_id = 'pay-at-close-applications'
  and (storage.foldername(name))[1] = public.current_company_id()::text
);

notify pgrst, 'reload schema';


-- ========== 20261123090000_pay_at_close_homeowner_link.sql ==========
-- Pay at Close homeowner link, second version.
--
-- The homeowner's page moved to the short `/q/<code>` link and became four pages of
-- questions that save as they go, opened by confirming the property ZIP, with no
-- signature step (everyone on title signs the agreement later). This adds the
-- "only ask what is still open" switch, gates the public read behind the ZIP, adds a
-- save-as-you-go RPC, and drops the signature from the submit RPC. Safe to re-run.

alter table public.job_pay_at_close
  add column if not exists application_ask_only_open boolean not null default false;

-- True when the job has no ZIP on file (nothing to check) or the typed ZIP matches its first five digits.
create or replace function public.pay_at_close_zip_ok(p_job_zip text, p_zip text)
returns boolean
language sql
immutable
as $$
  select
    coalesce(left(regexp_replace(coalesce(p_job_zip, ''), '\D', '', 'g'), 5), '') = ''
    or left(regexp_replace(coalesce(p_job_zip, ''), '\D', '', 'g'), 5)
       = left(regexp_replace(coalesce(p_zip, ''), '\D', '', 'g'), 5);
$$;

revoke all on function public.pay_at_close_zip_ok(text, text) from public;

-- Merge the homeowner's answers onto the row. Answer keys land in interview.answers marked as
-- theirs; record fields change only when the homeowner supplied a value. Called by the two
-- public RPCs below after they have checked the token, the ZIP, and the state of the row.
create or replace function public.pay_at_close_merge_homeowner_answers(p_id uuid, p_answers jsonb, p_fields jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  rec public.job_pay_at_close%rowtype;
  answers jsonb;
  sources jsonb;
  k text;
  v_listing text;
  v_close date;
begin
  select * into rec from public.job_pay_at_close where id = p_id for update;
  if not found then
    return;
  end if;

  answers := coalesce(rec.interview->'answers', '{}'::jsonb);
  sources := coalesce(rec.interview->'sources', '{}'::jsonb);
  if jsonb_typeof(p_answers) = 'object' then
    for k in select jsonb_object_keys(p_answers) loop
      if p_answers->k is null or jsonb_typeof(p_answers->k) = 'null' then
        continue;
      end if;
      -- Office-only answers never come from the homeowner.
      if k in ('contractValue', 'completion_before_close', 'agent_committed') then
        continue;
      end if;
      answers := answers || jsonb_build_object(k, p_answers->k);
      sources := sources || jsonb_build_object(k, 'homeowner');
    end loop;
  end if;

  v_listing := nullif(trim(coalesce(p_fields->>'listingStatus', '')), '');
  if v_listing is not null and v_listing not in ('not_listed','coming_soon','active','pending','under_contract','sold','off_market') then
    v_listing := null;
  end if;
  begin
    v_close := nullif(trim(coalesce(p_fields->>'expectedCloseDate', '')), '')::date;
  exception when others then
    v_close := null;
  end;
  if v_listing is not null then
    sources := sources || jsonb_build_object('listingStatus', 'homeowner');
  end if;
  if v_close is not null then
    sources := sources || jsonb_build_object('expectedCloseDate', 'homeowner');
  end if;
  for k in select unnest(array['listingAgent','listPrice','signerNames','titleCompany','escrowOfficer','escrowEmail','escrowPhone','escrowFileNumber']) loop
    if nullif(trim(coalesce(p_fields->>k, '')), '') is not null then
      sources := sources || jsonb_build_object(k, 'homeowner');
    end if;
  end loop;

  update public.job_pay_at_close
  set
    interview = jsonb_set(jsonb_set(coalesce(interview, '{}'::jsonb), '{answers}', answers, true), '{sources}', sources, true),
    listing_status = coalesce(v_listing, listing_status),
    listing_agent = coalesce(nullif(trim(p_fields->>'listingAgent'), ''), listing_agent),
    list_price = coalesce((p_fields->>'listPrice')::numeric, list_price),
    expected_close_date = coalesce(v_close, expected_close_date),
    signer_names = coalesce(nullif(trim(p_fields->>'signerNames'), ''), signer_names),
    title_company = coalesce(nullif(trim(p_fields->>'titleCompany'), ''), title_company),
    escrow_officer = coalesce(nullif(trim(p_fields->>'escrowOfficer'), ''), escrow_officer),
    escrow_email = coalesce(nullif(trim(p_fields->>'escrowEmail'), ''), escrow_email),
    escrow_phone = coalesce(nullif(trim(p_fields->>'escrowPhone'), ''), escrow_phone),
    escrow_file_number = coalesce(nullif(trim(p_fields->>'escrowFileNumber'), ''), escrow_file_number),
    updated_at = now()
  where id = rec.id;
end $$;

revoke all on function public.pay_at_close_merge_homeowner_answers(uuid, jsonb, jsonb) from public;

-- What the homeowner's page needs. Without the right ZIP only the intro comes back (company,
-- who to text, the address without its ZIP, the amount). With it, the saved answers too.
drop function if exists public.shared_pay_at_close_application(text);
create or replace function public.shared_pay_at_close_application(p_token text, p_zip text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  rec public.job_pay_at_close%rowtype;
  job public.jobs%rowtype;
  company public.companies%rowtype;
  rep public.team_members%rowtype;
  homeowner_name text;
  zip_required boolean;
  unlocked boolean;
  expired boolean;
  expires_at timestamptz;
  base jsonb;
begin
  if p_token is null or length(trim(p_token)) < 6 then
    return null;
  end if;

  select * into rec from public.job_pay_at_close where application_token = trim(p_token) limit 1;
  if not found then
    return null;
  end if;
  select * into job from public.jobs where id = rec.job_id;
  select * into company from public.companies where id = rec.company_id;
  if rec.requested_by is not null then
    select * into rep from public.team_members where id = rec.requested_by;
  end if;
  if rep.id is null and job.owner_staff_id is not null then
    select * into rep from public.team_members where id = job.owner_staff_id;
  end if;
  select name into homeowner_name from public.contacts where id = job.primary_contact_id;

  zip_required := coalesce(left(regexp_replace(coalesce(job.postal_code, ''), '\D', '', 'g'), 5), '') <> '';
  expires_at := rec.application_sent_at + make_interval(days => 7);
  expired := rec.application_submitted_at is null and rec.application_sent_at is not null and expires_at < now();
  unlocked := not expired and public.pay_at_close_zip_ok(job.postal_code, p_zip);

  base := jsonb_build_object(
    'token', rec.application_token,
    'company', jsonb_build_object(
      'name', coalesce(company.name, ''),
      'phone', coalesce(company.phone, ''),
      'email', coalesce(company.email, ''),
      'website', coalesce(company.website, ''),
      'logoUrl', coalesce(company.logo_url, '')
    ),
    'rep', case when rep.id is null then null else jsonb_build_object(
      'name', coalesce(rep.name, ''),
      'title', coalesce(rep.title, ''),
      'phone', coalesce(rep.phone, ''),
      'email', coalesce(rep.email, '')
    ) end,
    'job', jsonb_build_object(
      'name', coalesce(job.name, ''),
      'street', coalesce(job.street, ''),
      'city', coalesce(job.city, ''),
      'state', coalesce(job.state, ''),
      'postalCode', case when unlocked then coalesce(job.postal_code, '') else '' end
    ),
    'homeowner', coalesce(homeowner_name, ''),
    'contractValue', rec.contract_value,
    'zipRequired', zip_required,
    'unlocked', unlocked,
    'expired', expired,
    'expiresAt', expires_at,
    'askOnlyOpen', coalesce(rec.application_ask_only_open, false),
    'sentAt', rec.application_sent_at,
    'submittedAt', rec.application_submitted_at
  );

  if not unlocked then
    return base || jsonb_build_object('fields', '{}'::jsonb, 'answers', '{}'::jsonb, 'uploads', '[]'::jsonb);
  end if;

  return base || jsonb_build_object(
    'fields', jsonb_build_object(
      'listingStatus', rec.listing_status,
      'listingAgent', rec.listing_agent,
      'listPrice', rec.list_price,
      'contractPrice', rec.contract_price,
      'expectedCloseDate', rec.expected_close_date,
      'signerNames', rec.signer_names,
      'depositAmount', rec.deposit_amount,
      'titleCompany', rec.title_company,
      'escrowOfficer', rec.escrow_officer,
      'escrowEmail', rec.escrow_email,
      'escrowPhone', rec.escrow_phone,
      'escrowFileNumber', rec.escrow_file_number
    ),
    'answers', coalesce(rec.interview->'answers', '{}'::jsonb),
    'uploads', coalesce(rec.application_uploads, '[]'::jsonb)
  );
end $$;

revoke all on function public.shared_pay_at_close_application(text, text) from public;
grant execute on function public.shared_pay_at_close_application(text, text) to anon, authenticated;

-- Save as the homeowner goes. Nothing is stamped; the office sees the answers fill in.
create or replace function public.save_pay_at_close_application(
  p_token text,
  p_zip text,
  p_answers jsonb,
  p_fields jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  rec public.job_pay_at_close%rowtype;
  job_zip text;
begin
  if p_token is null or length(trim(p_token)) < 6 then
    return jsonb_build_object('ok', false, 'error', 'This link is not valid.');
  end if;
  select * into rec from public.job_pay_at_close where application_token = trim(p_token);
  if not found then
    return jsonb_build_object('ok', false, 'error', 'This link is not valid.');
  end if;
  select postal_code into job_zip from public.jobs where id = rec.job_id;
  if not public.pay_at_close_zip_ok(job_zip, p_zip) then
    return jsonb_build_object('ok', false, 'error', 'Confirm the property ZIP code first.', 'locked', true);
  end if;
  if rec.application_submitted_at is not null then
    return jsonb_build_object('ok', false, 'error', 'These answers were already sent.', 'submitted', true);
  end if;
  if rec.application_sent_at is not null and rec.application_sent_at + make_interval(days => 7) < now() then
    return jsonb_build_object('ok', false, 'error', 'This link has expired. Ask for a new one.', 'expired', true);
  end if;

  perform public.pay_at_close_merge_homeowner_answers(rec.id, p_answers, p_fields);
  return jsonb_build_object('ok', true, 'savedAt', now());
end $$;

revoke all on function public.save_pay_at_close_application(text, text, jsonb, jsonb) from public;
grant execute on function public.save_pay_at_close_application(text, text, jsonb, jsonb) to anon, authenticated;

-- The homeowner taps Send. Answers merge one last time and the application is stamped.
-- Status and approval columns are never touched here.
drop function if exists public.submit_pay_at_close_application(text, jsonb, jsonb, text, text, jsonb, text, text);
create or replace function public.submit_pay_at_close_application(
  p_token text,
  p_zip text,
  p_answers jsonb,
  p_fields jsonb,
  p_authorizations jsonb,
  p_ip text default '',
  p_user_agent text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  rec public.job_pay_at_close%rowtype;
  job_zip text;
begin
  if p_token is null or length(trim(p_token)) < 6 then
    return jsonb_build_object('ok', false, 'error', 'This link is not valid.');
  end if;
  select * into rec from public.job_pay_at_close where application_token = trim(p_token);
  if not found then
    return jsonb_build_object('ok', false, 'error', 'This link is not valid.');
  end if;
  select postal_code into job_zip from public.jobs where id = rec.job_id;
  if not public.pay_at_close_zip_ok(job_zip, p_zip) then
    return jsonb_build_object('ok', false, 'error', 'Confirm the property ZIP code first.', 'locked', true);
  end if;
  if rec.application_submitted_at is not null then
    return jsonb_build_object('ok', false, 'error', 'These answers were already sent.', 'submitted', true);
  end if;
  if rec.application_sent_at is not null and rec.application_sent_at + make_interval(days => 7) < now() then
    return jsonb_build_object('ok', false, 'error', 'This link has expired. Ask for a new one.', 'expired', true);
  end if;

  perform public.pay_at_close_merge_homeowner_answers(rec.id, p_answers, p_fields);

  update public.job_pay_at_close
  set
    application_submitted_at = now(),
    application_authorizations = case when jsonb_typeof(p_authorizations) = 'array' then p_authorizations else '[]'::jsonb end,
    application_ip = coalesce(p_ip, ''),
    application_user_agent = left(coalesce(p_user_agent, ''), 400),
    updated_at = now()
  where id = rec.id;

  return jsonb_build_object('ok', true, 'submittedAt', now());
end $$;

revoke all on function public.submit_pay_at_close_application(text, text, jsonb, jsonb, jsonb, text, text) from public;
grant execute on function public.submit_pay_at_close_application(text, text, jsonb, jsonb, jsonb, text, text) to anon, authenticated;

notify pgrst, 'reload schema';


-- ========== 20261123120000_shared_invoice_homeowners.sql ==========
-- Shared invoice links list every homeowner on the job (name and phone) under
-- Bill to. Primary contact first, then related contacts. Subcontractors,
-- referral partners, adjusters, and property staff are left out, matching
-- isJobHomeowner in src/lib/parties.ts.

create or replace function public.shared_invoice(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  inv public.invoices%rowtype;
  company public.companies%rowtype;
  contact_name text;
  estimate_opp uuid;
begin
  if p_token is null or length(trim(p_token)) < 6 then
    return null;
  end if;
  select * into inv
  from public.invoices
  where share_token = trim(p_token)
  limit 1;
  if not found then
    return null;
  end if;
  select * into company from public.companies where id = inv.company_id;
  select c.name into contact_name
  from public.jobs j
  join public.contacts c on c.id = j.primary_contact_id
  where j.id = inv.job_id;
  select e.opportunity_id into estimate_opp from public.estimates e where e.id = inv.estimate_id;
  return jsonb_build_object(
    'customer', coalesce(contact_name, 'Homeowner'),
    'homeowners', coalesce((
      select jsonb_agg(jsonb_build_object('name', h.name, 'phone', h.phone) order by h.n)
      from (
        select distinct on (c.id) c.id, c.name, coalesce(c.phone, '') as phone, ord.n
        from public.jobs j
        cross join lateral unnest(array_prepend(j.primary_contact_id, j.related_contact_ids))
          with ordinality as ord(contact_id, n)
        join public.contacts c on c.id = ord.contact_id
        where j.id = inv.job_id
          and not (ord.contact_id = any(j.subcontractor_ids))
          and not coalesce(c.is_referral_partner, false)
          and coalesce(c.title, '') !~* 'adjuster'
          and coalesce(c.title, '') !~* '\m(property manager|tenant|leasing agent|leasing|occupant|resident|facility manager|facilities manager|landlord)\M'
        order by c.id, ord.n
      ) h
    ), '[]'::jsonb),
    'company', jsonb_build_object(
      'name', coalesce(company.name, ''),
      'slug', coalesce(company.slug, ''),
      'phone', coalesce(company.phone, ''),
      'email', coalesce(company.email, ''),
      'website', coalesce(company.website, ''),
      'street', coalesce(company.street, ''),
      'city', coalesce(company.city, ''),
      'state', coalesce(company.state, ''),
      'postalCode', coalesce(company.postal_code, ''),
      'licenseNumber', coalesce(company.license_number, ''),
      'logoUrl', coalesce(company.logo_url, ''),
      'paymentVenmo', coalesce(company.payment_venmo, ''),
      'paymentZelle', coalesce(company.payment_zelle, ''),
      'paymentCashapp', coalesce(company.payment_cashapp, ''),
      'paymentPaypal', coalesce(company.payment_paypal, ''),
      'paymentNote', coalesce(company.payment_note, '')
    ),
    'projectManager', public.document_project_manager(inv.company_id, inv.job_id, estimate_opp),
    'invoice', jsonb_build_object(
      'id', inv.id,
      'number', inv.number,
      'name', inv.name,
      'clientId', inv.client_id,
      'jobId', inv.job_id,
      'estimateId', inv.estimate_id,
      'status', inv.status,
      'issuedAt', inv.issued_at,
      'dueAt', inv.due_at,
      'notes', coalesce(inv.notes, ''),
      'terms', coalesce(inv.terms, ''),
      'shareToken', inv.share_token
    ),
    'lines', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', line.id,
        'invoiceId', line.invoice_id,
        'description', line.description,
        'quantity', line.quantity,
        'unit', line.unit,
        'unitCost', line.unit_cost,
        'sortOrder', line.sort_order
      ) order by line.sort_order)
      from public.invoice_lines line
      where line.invoice_id = inv.id
    ), '[]'::jsonb),
    'payments', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', payment.id,
        'invoiceId', payment.invoice_id,
        'jobId', payment.job_id,
        'estimateId', payment.estimate_id,
        'amount', payment.amount,
        'method', payment.method,
        'paidAt', payment.paid_at,
        'reference', payment.reference,
        'postingStatus', payment.posting_status
      ) order by payment.paid_at)
      from public.payments payment
      where payment.invoice_id = inv.id
        and payment.posting_status in ('pending', 'posted')
    ), '[]'::jsonb)
  );
end;
$$;

revoke all on function public.shared_invoice(text) from public;
grant execute on function public.shared_invoice(text) to anon, authenticated;

notify pgrst, 'reload schema';


-- ========== 20261123130000_shared_invoice_homeowner_email.sql ==========
-- Shared invoice links carry each homeowner's email alongside their phone so
-- the Bill to section on the PDF can list it.

create or replace function public.shared_invoice(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  inv public.invoices%rowtype;
  company public.companies%rowtype;
  contact_name text;
  estimate_opp uuid;
begin
  if p_token is null or length(trim(p_token)) < 6 then
    return null;
  end if;
  select * into inv
  from public.invoices
  where share_token = trim(p_token)
  limit 1;
  if not found then
    return null;
  end if;
  select * into company from public.companies where id = inv.company_id;
  select c.name into contact_name
  from public.jobs j
  join public.contacts c on c.id = j.primary_contact_id
  where j.id = inv.job_id;
  select e.opportunity_id into estimate_opp from public.estimates e where e.id = inv.estimate_id;
  return jsonb_build_object(
    'customer', coalesce(contact_name, 'Homeowner'),
    'homeowners', coalesce((
      select jsonb_agg(jsonb_build_object('name', h.name, 'phone', h.phone, 'email', h.email) order by h.n)
      from (
        select distinct on (c.id) c.id, c.name, coalesce(c.phone, '') as phone, coalesce(c.email, '') as email, ord.n
        from public.jobs j
        cross join lateral unnest(array_prepend(j.primary_contact_id, j.related_contact_ids))
          with ordinality as ord(contact_id, n)
        join public.contacts c on c.id = ord.contact_id
        where j.id = inv.job_id
          and not (ord.contact_id = any(j.subcontractor_ids))
          and not coalesce(c.is_referral_partner, false)
          and coalesce(c.title, '') !~* 'adjuster'
          and coalesce(c.title, '') !~* '\m(property manager|tenant|leasing agent|leasing|occupant|resident|facility manager|facilities manager|landlord)\M'
        order by c.id, ord.n
      ) h
    ), '[]'::jsonb),
    'company', jsonb_build_object(
      'name', coalesce(company.name, ''),
      'slug', coalesce(company.slug, ''),
      'phone', coalesce(company.phone, ''),
      'email', coalesce(company.email, ''),
      'website', coalesce(company.website, ''),
      'street', coalesce(company.street, ''),
      'city', coalesce(company.city, ''),
      'state', coalesce(company.state, ''),
      'postalCode', coalesce(company.postal_code, ''),
      'licenseNumber', coalesce(company.license_number, ''),
      'logoUrl', coalesce(company.logo_url, ''),
      'paymentVenmo', coalesce(company.payment_venmo, ''),
      'paymentZelle', coalesce(company.payment_zelle, ''),
      'paymentCashapp', coalesce(company.payment_cashapp, ''),
      'paymentPaypal', coalesce(company.payment_paypal, ''),
      'paymentNote', coalesce(company.payment_note, '')
    ),
    'projectManager', public.document_project_manager(inv.company_id, inv.job_id, estimate_opp),
    'invoice', jsonb_build_object(
      'id', inv.id,
      'number', inv.number,
      'name', inv.name,
      'clientId', inv.client_id,
      'jobId', inv.job_id,
      'estimateId', inv.estimate_id,
      'status', inv.status,
      'issuedAt', inv.issued_at,
      'dueAt', inv.due_at,
      'notes', coalesce(inv.notes, ''),
      'terms', coalesce(inv.terms, ''),
      'shareToken', inv.share_token
    ),
    'lines', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', line.id,
        'invoiceId', line.invoice_id,
        'description', line.description,
        'quantity', line.quantity,
        'unit', line.unit,
        'unitCost', line.unit_cost,
        'sortOrder', line.sort_order
      ) order by line.sort_order)
      from public.invoice_lines line
      where line.invoice_id = inv.id
    ), '[]'::jsonb),
    'payments', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', payment.id,
        'invoiceId', payment.invoice_id,
        'jobId', payment.job_id,
        'estimateId', payment.estimate_id,
        'amount', payment.amount,
        'method', payment.method,
        'paidAt', payment.paid_at,
        'reference', payment.reference,
        'postingStatus', payment.posting_status
      ) order by payment.paid_at)
      from public.payments payment
      where payment.invoice_id = inv.id
        and payment.posting_status in ('pending', 'posted')
    ), '[]'::jsonb)
  );
end;
$$;

revoke all on function public.shared_invoice(text) from public;
grant execute on function public.shared_invoice(text) to anon, authenticated;

notify pgrst, 'reload schema';

-- ========== 20261130120000_card_header_images.sql ==========
-- Header image for the red band on a digital card.
-- The company image is the default. A seat image replaces it on that person's card.
-- Safe to re-run.

alter table public.companies
  add column if not exists card_header_url text not null default '',
  add column if not exists card_header_storage_path text not null default '';

alter table public.team_members
  add column if not exists card_header_url text not null default '',
  add column if not exists card_header_storage_path text not null default '';

create or replace function public.shared_card(p_company text, p_person text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_company public.companies%rowtype;
  v_staff public.team_members%rowtype;
  v_company_slug text;
  v_person_slug text;
  v_company_json jsonb;
  v_default_review text := '';
  v_review text := '';
begin
  v_company_slug := lower(trim(coalesce(p_company, '')));
  v_person_slug := lower(trim(coalesce(p_person, '')));
  if v_company_slug = '' or v_person_slug = '' then
    return null;
  end if;

  select * into v_company
  from public.companies
  where lower(slug) = v_company_slug
  limit 1;
  if not found then
    return null;
  end if;

  select coalesce(review_url, '') into v_default_review
  from public.google_locations
  where company_id = v_company.id and is_default
  limit 1;
  v_default_review := coalesce(v_default_review, '');

  v_company_json := jsonb_build_object(
    'name', v_company.name,
    'phone', coalesce(v_company.phone, ''),
    'email', coalesce(v_company.email, ''),
    'website', coalesce(v_company.website, ''),
    'street', coalesce(v_company.street, ''),
    'city', coalesce(v_company.city, ''),
    'state', coalesce(v_company.state, ''),
    'postalCode', coalesce(v_company.postal_code, ''),
    'logoUrl', coalesce(v_company.logo_url, ''),
    'logoStoragePath', coalesce(v_company.logo_storage_path, ''),
    'cardLogoUrl', coalesce(v_company.card_logo_url, ''),
    'cardLogoStoragePath', coalesce(v_company.card_logo_storage_path, ''),
    'cardHeaderUrl', coalesce(v_company.card_header_url, ''),
    'cardHeaderStoragePath', coalesce(v_company.card_header_storage_path, ''),
    'googleReviewUrl', v_default_review,
    'paymentVenmo', coalesce(v_company.payment_venmo, ''),
    'paymentZelle', coalesce(v_company.payment_zelle, ''),
    'paymentCashapp', coalesce(v_company.payment_cashapp, ''),
    'paymentPaypal', coalesce(v_company.payment_paypal, ''),
    'paymentNote', coalesce(v_company.payment_note, ''),
    'socialFacebook', coalesce(v_company.social_facebook, ''),
    'socialInstagram', coalesce(v_company.social_instagram, ''),
    'socialYoutube', coalesce(v_company.social_youtube, ''),
    'socialLinkedin', coalesce(v_company.social_linkedin, ''),
    'socialTiktok', coalesce(v_company.social_tiktok, ''),
    'slug', v_company.slug
  );

  select * into v_staff
  from public.team_members
  where company_id = v_company.id
    and lower(card_slug) = v_person_slug
  limit 1;

  if not found or coalesce(v_staff.locked, false) then
    return jsonb_build_object(
      'available', false,
      'company', v_company_json,
      'person', null
    );
  end if;

  if v_staff.google_location_id is not null then
    select coalesce(review_url, '') into v_review
    from public.google_locations
    where id = v_staff.google_location_id
    limit 1;
  end if;
  v_review := coalesce(nullif(trim(coalesce(v_review, '')), ''), v_default_review);

  return jsonb_build_object(
    'available', true,
    'company', v_company_json,
    'person', jsonb_build_object(
      'name', v_staff.name,
      'title', coalesce(v_staff.title, ''),
      'initials', coalesce(
        nullif(v_staff.initials, ''),
        upper(left(v_staff.name, 2))
      ),
      'email', coalesce(v_staff.email, ''),
      'phone', coalesce(v_staff.phone, ''),
      'photoUrl', coalesce(v_staff.photo_url, ''),
      'photoStoragePath', coalesce(v_staff.photo_storage_path, ''),
      'cardHeaderUrl', coalesce(v_staff.card_header_url, ''),
      'cardHeaderStoragePath', coalesce(v_staff.card_header_storage_path, ''),
      'googleReviewUrl', v_review,
      'cardSlug', v_staff.card_slug
    )
  );
end;
$$;

alter function public.shared_card(text, text) owner to postgres;
revoke all on function public.shared_card(text, text) from public;
grant execute on function public.shared_card(text, text) to anon, authenticated;

notify pgrst, 'reload schema';

-- ========== 20261130120000_card_short_links.sql ==========
-- Digital cards live at /c/{short}. The short is the person's card slug
-- (first.last) and is unique across Truss, not just inside one company.
-- Older /{company}/card/{short} links still resolve and the app redirects them.
-- Safe to re-run.

alter table public.team_members
  add column if not exists card_slug_aliases text not null default '';

create or replace function public.next_person_card_slug(
  p_company uuid,
  p_desired text,
  p_exclude uuid default null
)
returns text
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  base text;
  candidate text;
  n integer := 2;
begin
  -- p_company stays in the signature so existing callers keep working.
  -- The short link no longer includes the company, so the slug is global.
  base := public.normalize_person_card_slug(p_desired);
  candidate := base;
  loop
    if not exists (
      select 1
      from public.team_members tm
      where (p_exclude is null or tm.id is distinct from p_exclude)
        and (
          lower(tm.card_slug) = candidate
          or exists (
            select 1
            from unnest(string_to_array(coalesce(tm.card_slug_aliases, ''), ',')) as alias
            where btrim(alias) <> ''
              and lower(btrim(alias)) = candidate
          )
        )
    ) then
      return candidate;
    end if;
    candidate := left(base, 56) || '-' || n::text;
    n := n + 1;
  end loop;
end;
$$;

-- When two companies already share a first.last, keep the earliest
-- unlocked seat and suffix the rest. A locked seat does not hold the
-- public short. The old slug is saved as an alias so a printed
-- /{company}/card/{old} link still finds them.
do $$
declare
  r record;
  new_slug text;
  old_slug text;
  aliases text;
begin
  for r in
    select tm.id, tm.company_id, tm.card_slug, tm.card_slug_aliases
    from public.team_members tm
    join (
      select lower(card_slug) as slug
      from public.team_members
      where btrim(card_slug) <> ''
      group by lower(card_slug)
      having count(*) > 1
    ) dups on lower(tm.card_slug) = dups.slug
    where tm.id not in (
      select distinct on (lower(card_slug)) id
      from public.team_members
      where btrim(card_slug) <> ''
      order by lower(card_slug), locked, created_at, id
    )
    order by tm.created_at, tm.id
  loop
    new_slug := public.next_person_card_slug(r.company_id, r.card_slug, r.id);
    old_slug := lower(btrim(r.card_slug));
    aliases := btrim(coalesce(r.card_slug_aliases, ''));
    if old_slug <> '' and old_slug is distinct from new_slug and not exists (
      select 1
      from unnest(string_to_array(aliases, ',')) as alias
      where lower(btrim(alias)) = old_slug
    ) then
      aliases := case when aliases = '' then old_slug else aliases || ',' || old_slug end;
    end if;
    update public.team_members
    set card_slug = new_slug,
        card_slug_aliases = aliases
    where id = r.id;
  end loop;
end $$;

drop index if exists public.team_members_card_slug_uidx;
create unique index if not exists team_members_card_slug_uidx
  on public.team_members (lower(card_slug))
  where card_slug <> '';

create or replace function public.team_members_mint_card_slug()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  desired text;
begin
  desired := nullif(trim(coalesce(new.card_slug, '')), '');
  if desired is null then
    new.card_slug := public.next_person_card_slug(
      new.company_id,
      public.person_card_slug_from_name(new.name),
      new.id
    );
  else
    new.card_slug := public.normalize_person_card_slug(desired);
  end if;

  if exists (
    select 1
    from public.team_members tm
    where tm.id is distinct from new.id
      and (
        lower(tm.card_slug) = lower(new.card_slug)
        or exists (
          select 1
          from unnest(string_to_array(coalesce(tm.card_slug_aliases, ''), ',')) as alias
          where btrim(alias) <> ''
            and lower(btrim(alias)) = lower(new.card_slug)
        )
      )
  ) then
    raise exception 'card_slug already in use'
      using errcode = '23505';
  end if;

  return new;
end;
$$;

create or replace function public.shared_card_by_short(p_short text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_company public.companies%rowtype;
  v_staff public.team_members%rowtype;
  v_short text;
  v_company_json jsonb;
  v_default_review text := '';
  v_review text := '';
  v_matches bigint;
begin
  v_short := lower(trim(coalesce(p_short, '')));
  if v_short = '' then
    return null;
  end if;

  select count(*) into v_matches
  from public.team_members
  where lower(card_slug) = v_short;
  if v_matches <> 1 then
    return null;
  end if;

  select * into v_staff
  from public.team_members
  where lower(card_slug) = v_short
  limit 1;

  select * into v_company
  from public.companies
  where id = v_staff.company_id
  limit 1;
  if not found then
    return null;
  end if;

  select coalesce(review_url, '') into v_default_review
  from public.google_locations
  where company_id = v_company.id and is_default
  limit 1;
  v_default_review := coalesce(v_default_review, '');

  v_company_json := jsonb_build_object(
    'name', v_company.name,
    'phone', coalesce(v_company.phone, ''),
    'email', coalesce(v_company.email, ''),
    'website', coalesce(v_company.website, ''),
    'street', coalesce(v_company.street, ''),
    'city', coalesce(v_company.city, ''),
    'state', coalesce(v_company.state, ''),
    'postalCode', coalesce(v_company.postal_code, ''),
    'logoUrl', coalesce(v_company.logo_url, ''),
    'logoStoragePath', coalesce(v_company.logo_storage_path, ''),
    'cardLogoUrl', coalesce(v_company.card_logo_url, ''),
    'cardLogoStoragePath', coalesce(v_company.card_logo_storage_path, ''),
    'cardHeaderUrl', coalesce(v_company.card_header_url, ''),
    'cardHeaderStoragePath', coalesce(v_company.card_header_storage_path, ''),
    'googleReviewUrl', v_default_review,
    'paymentVenmo', coalesce(v_company.payment_venmo, ''),
    'paymentZelle', coalesce(v_company.payment_zelle, ''),
    'paymentCashapp', coalesce(v_company.payment_cashapp, ''),
    'paymentPaypal', coalesce(v_company.payment_paypal, ''),
    'paymentNote', coalesce(v_company.payment_note, ''),
    'socialFacebook', coalesce(v_company.social_facebook, ''),
    'socialInstagram', coalesce(v_company.social_instagram, ''),
    'socialYoutube', coalesce(v_company.social_youtube, ''),
    'socialLinkedin', coalesce(v_company.social_linkedin, ''),
    'socialTiktok', coalesce(v_company.social_tiktok, ''),
    'slug', v_company.slug
  );

  if coalesce(v_staff.locked, false) then
    return jsonb_build_object(
      'available', false,
      'company', v_company_json,
      'person', null
    );
  end if;

  if v_staff.google_location_id is not null then
    select coalesce(review_url, '') into v_review
    from public.google_locations
    where id = v_staff.google_location_id
    limit 1;
  end if;
  v_review := coalesce(nullif(trim(coalesce(v_review, '')), ''), v_default_review);

  return jsonb_build_object(
    'available', true,
    'company', v_company_json,
    'person', jsonb_build_object(
      'name', v_staff.name,
      'title', coalesce(v_staff.title, ''),
      'initials', coalesce(
        nullif(v_staff.initials, ''),
        upper(left(v_staff.name, 2))
      ),
      'email', coalesce(v_staff.email, ''),
      'phone', coalesce(v_staff.phone, ''),
      'photoUrl', coalesce(v_staff.photo_url, ''),
      'photoStoragePath', coalesce(v_staff.photo_storage_path, ''),
      'cardHeaderUrl', coalesce(v_staff.card_header_url, ''),
      'cardHeaderStoragePath', coalesce(v_staff.card_header_storage_path, ''),
      'googleReviewUrl', v_review,
      'cardSlug', v_staff.card_slug
    )
  );
end;
$$;

alter function public.shared_card_by_short(text) owner to postgres;
revoke all on function public.shared_card_by_short(text) from public;
grant execute on function public.shared_card_by_short(text) to anon, authenticated;

create or replace function public.resolve_card_alias_by_short(p_short text)
returns text
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_short text;
  v_count bigint;
  v_slug text;
begin
  v_short := lower(btrim(coalesce(p_short, '')));
  if v_short = '' then
    return null;
  end if;

  -- A live slug owns /c/{short}, including a locked seat.
  if exists (
    select 1
    from public.team_members tm
    where lower(tm.card_slug) = v_short
  ) then
    return null;
  end if;

  select count(*), min(tm.card_slug)
    into v_count, v_slug
  from public.team_members tm
  where btrim(coalesce(tm.card_slug_aliases, '')) <> ''
    and exists (
      select 1
      from unnest(string_to_array(tm.card_slug_aliases, ',')) as alias
      where lower(btrim(alias)) = v_short
    );

  if v_count = 1 then
    return v_slug;
  end if;
  return null;
end;
$$;

alter function public.resolve_card_alias_by_short(text) owner to postgres;
revoke all on function public.resolve_card_alias_by_short(text) from public;
grant execute on function public.resolve_card_alias_by_short(text) to anon, authenticated;

create or replace function public.resolve_card_alias(p_company text, p_person text)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select tm.card_slug
  from public.companies c
  join public.team_members tm on tm.company_id = c.id
  where lower(c.slug) = lower(btrim(p_company))
    and btrim(coalesce(tm.card_slug_aliases, '')) <> ''
    and exists (
      select 1
      from unnest(string_to_array(tm.card_slug_aliases, ',')) as alias
      where lower(btrim(alias)) = lower(btrim(p_person))
    )
  limit 1;
$$;

alter function public.resolve_card_alias(text, text) owner to postgres;
revoke all on function public.resolve_card_alias(text, text) from public;
grant execute on function public.resolve_card_alias(text, text) to anon, authenticated;

notify pgrst, 'reload schema';

-- ========== 20261207120000_material_order_lifecycle.sql ==========
-- Material order provenance, lifecycle timestamps, and returned status.

alter table public.material_orders
  add column if not exists estimate_id uuid references public.estimates (id) on delete set null,
  add column if not exists confirmed_at timestamptz,
  add column if not exists delivered_at timestamptz,
  add column if not exists returned_at timestamptz;

create index if not exists material_orders_estimate_id_idx
  on public.material_orders (estimate_id);

-- Normalize any unexpected status values before tightening the check.
update public.material_orders
set status = 'draft'
where status is null
   or status not in ('draft', 'sent', 'confirmed', 'delivered', 'returned');

alter table public.material_orders drop constraint if exists material_orders_status_check;
alter table public.material_orders
  add constraint material_orders_status_check
  check (status in ('draft', 'sent', 'confirmed', 'delivered', 'returned'));

notify pgrst, 'reload schema';

-- ========== 20261207130000_supplier_connections.sql ==========
-- Supplier portal credentials for material-order integrations (ABC, SRS / Roof Hub, Beacon PRO+).
-- Orders still email by default until a partner account is linked and the live API is enabled.

create table if not exists public.supplier_connections (
  company_id uuid not null references public.companies (id) on delete cascade,
  provider text not null
    check (provider in ('abc_supply', 'srs_roof_hub', 'beacon_pro')),
  account_number text not null default '',
  branch text not null default '',
  username text not null default '',
  -- Opaque secret stored server-side only. Never select this from the browser.
  api_key text not null default '',
  api_key_hint text not null default '',
  notes text not null default '',
  linked boolean not null default false,
  linked_at timestamptz,
  linked_by text not null default '',
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  primary key (company_id, provider)
);

alter table public.supplier_connections enable row level security;

drop policy if exists "company isolation" on public.supplier_connections;
create policy "company isolation" on public.supplier_connections
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

grant select, insert, update, delete on table public.supplier_connections to authenticated;

do $$
begin
  execute 'alter publication supabase_realtime add table public.supplier_connections';
exception
  when duplicate_object then null;
end $$;

notify pgrst, 'reload schema';

-- ========== 20261207140000_material_order_numbers.sql ==========
-- Server-assigned material order numbers (per company).
-- Web and mobile omit `number` on insert; the trigger fills MO-{job-slug}-{seq}.
-- Clients may still send `id` (uuid) for idempotent retries.

create table if not exists public.material_order_counters (
  company_id uuid primary key references public.companies (id) on delete cascade,
  last_value bigint not null default 1000
);

alter table public.material_order_counters enable row level security;

drop policy if exists "company isolation" on public.material_order_counters;
create policy "company isolation" on public.material_order_counters
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

grant select on table public.material_order_counters to authenticated;

-- Existing rows keep their numbers; seed the counter from the highest trailing digits.
insert into public.material_order_counters (company_id, last_value)
select
  company_id,
  greatest(
    1000,
    coalesce(
      max(
        nullif(
          substring(number from '([0-9]+)$'),
          ''
        )::bigint
      ),
      1000
    )
  )
from public.material_orders
group by company_id
on conflict (company_id) do update
set last_value = greatest(public.material_order_counters.last_value, excluded.last_value);

-- Allow inserts to omit number; the BEFORE INSERT trigger always assigns one.
alter table public.material_orders
  alter column number set default '';

create or replace function public.material_order_property_slug(p_address text)
returns text
language plpgsql
immutable
as $$
declare
  cleaned text;
begin
  cleaned := coalesce(p_address, '');
  cleaned := regexp_replace(cleaned, '[''’]+', '', 'g');
  cleaned := regexp_replace(cleaned, '[^A-Za-z0-9]+', '-', 'g');
  cleaned := regexp_replace(cleaned, '^-+|-+$', '', 'g');
  cleaned := left(cleaned, 48);
  cleaned := regexp_replace(cleaned, '-+$', '', 'g');
  if cleaned = '' then
    return 'Job';
  end if;
  return cleaned;
end;
$$;

create or replace function public.material_order_job_address(p_job_id uuid)
returns text
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  street text;
  city text;
  state text;
  postal text;
  location text;
  parts text[] := array[]::text[];
  line text;
begin
  select
    coalesce(j.street, ''),
    coalesce(j.city, ''),
    coalesce(j.state, ''),
    coalesce(j.postal_code, ''),
    coalesce(j.location, '')
  into street, city, state, postal, location
  from public.jobs j
  where j.id = p_job_id;

  if found then
    if nullif(trim(street), '') is not null then
      parts := array_append(parts, trim(street));
    end if;
    if nullif(trim(city), '') is not null then
      parts := array_append(parts, trim(city));
    end if;
    line := trim(concat_ws(' ', nullif(trim(state), ''), nullif(trim(postal), '')));
    if line <> '' then
      parts := array_append(parts, line);
    end if;
    if array_length(parts, 1) is not null then
      return array_to_string(parts, ', ');
    end if;
    return trim(location);
  end if;
  return '';
end;
$$;

create or replace function public.next_material_order_sequence(p_company_id uuid)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  next_value bigint;
begin
  insert into public.material_order_counters (company_id, last_value)
  values (p_company_id, 1001)
  on conflict (company_id) do update
    set last_value = public.material_order_counters.last_value + 1
  returning last_value into next_value;
  return next_value;
end;
$$;

create or replace function public.assign_material_order_number()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  seq bigint;
  slug text;
begin
  -- Always server-assign on insert so phone and web cannot collide.
  seq := public.next_material_order_sequence(new.company_id);
  slug := public.material_order_property_slug(public.material_order_job_address(new.job_id));
  new.number := 'MO-' || slug || '-' || seq::text;
  return new;
end;
$$;

drop trigger if exists material_orders_assign_number on public.material_orders;
create trigger material_orders_assign_number
  before insert on public.material_orders
  for each row execute function public.assign_material_order_number();

revoke all on function public.next_material_order_sequence(uuid) from public;
grant execute on function public.next_material_order_sequence(uuid) to authenticated, service_role;

revoke all on function public.material_order_property_slug(text) from public;
grant execute on function public.material_order_property_slug(text) to authenticated, service_role;

revoke all on function public.material_order_job_address(uuid) from public;
grant execute on function public.material_order_job_address(uuid) to authenticated, service_role;

notify pgrst, 'reload schema';
