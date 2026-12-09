-- Mechanic's / materialman's lien files and lien waivers, one file per job.
-- Deadlines stored here are the office's estimate from the app rule table.
-- They are not a legal determination.

create table if not exists public.job_liens (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  job_id uuid not null references public.jobs (id) on delete cascade,
  owner_name text not null default '',
  property_address text not null default '',
  state text not null default 'OK',
  first_furnished_date date,
  last_furnished_date date,
  pre_lien_notice_due_date date,
  pre_lien_notice_sent_date date,
  lien_filing_deadline date,
  lien_filed_date date,
  lien_release_date date,
  status text not null default 'monitoring',
  amount_owed numeric(14, 2) not null default 0,
  notes text not null default '',
  updated_at timestamptz not null default now(),
  constraint job_liens_job_id_key unique (job_id),
  constraint job_liens_status_check check (
    status in (
      'not_needed',
      'monitoring',
      'notice_sent',
      'filed',
      'released',
      'paid'
    )
  )
);

create index if not exists job_liens_company_id_idx on public.job_liens (company_id);
create index if not exists job_liens_status_idx on public.job_liens (company_id, status);
create index if not exists job_liens_deadline_idx on public.job_liens (company_id, lien_filing_deadline);

alter table public.job_liens enable row level security;

drop policy if exists "company isolation" on public.job_liens;
create policy "company isolation" on public.job_liens
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

grant select, insert, update, delete on table public.job_liens to authenticated;

create table if not exists public.lien_waivers (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  job_id uuid not null references public.jobs (id) on delete cascade,
  lien_id uuid references public.job_liens (id) on delete cascade,
  direction text not null,
  condition text not null,
  scope text not null,
  waiver_date date,
  amount numeric(14, 2) not null default 0,
  party text not null default '',
  storage_path text not null default '',
  file_name text not null default '',
  content_type text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint lien_waivers_direction_check check (direction in ('received', 'given')),
  constraint lien_waivers_condition_check check (condition in ('conditional', 'unconditional')),
  constraint lien_waivers_scope_check check (scope in ('partial', 'final'))
);

create index if not exists lien_waivers_company_id_idx on public.lien_waivers (company_id);
create index if not exists lien_waivers_job_id_idx on public.lien_waivers (company_id, job_id);

alter table public.lien_waivers enable row level security;

drop policy if exists "company isolation" on public.lien_waivers;
create policy "company isolation" on public.lien_waivers
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

grant select, insert, update, delete on table public.lien_waivers to authenticated;

do $$
begin
  execute 'alter publication supabase_realtime add table public.job_liens';
exception
  when duplicate_object then null;
  when undefined_object then null;
end $$;

do $$
begin
  execute 'alter publication supabase_realtime add table public.lien_waivers';
exception
  when duplicate_object then null;
  when undefined_object then null;
end $$;
