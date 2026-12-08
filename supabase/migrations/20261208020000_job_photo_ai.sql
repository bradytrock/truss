-- Optional per-company AI notes on job photos, including CompanyCam copies stored on job_photos.
-- Drafts stay labeled as AI until a person accepts them. Analysis runs in a queue and does not block uploads.
-- SCOPE_REVIEW_DOWNLOAD_ONLY: accepting a note never sends it to an adjuster or carrier.

create table if not exists public.photo_analysis_runs (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  job_id uuid not null references public.jobs (id) on delete cascade,
  status text not null default 'queued' check (status in ('queued', 'running', 'done', 'failed')),
  total integer not null default 0,
  done integer not null default 0,
  failed integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists photo_analysis_runs_job_idx
  on public.photo_analysis_runs (company_id, job_id, created_at desc);

create table if not exists public.job_photo_analyses (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  job_id uuid not null references public.jobs (id) on delete cascade,
  photo_id uuid not null references public.job_photos (id) on delete cascade,
  run_id uuid references public.photo_analysis_runs (id) on delete set null,
  status text not null default 'queued' check (status in ('queued', 'running', 'draft', 'accepted', 'failed')),
  draft_notes text not null default '',
  accepted_notes text not null default '',
  component text not null default '',
  damage_types jsonb not null default '[]'::jsonb,
  condition text not null default '',
  tags jsonb not null default '[]'::jsonb,
  error text not null default '',
  model text not null default '',
  updated_at timestamptz not null default now(),
  constraint job_photo_analyses_photo_key unique (photo_id)
);

create index if not exists job_photo_analyses_job_idx
  on public.job_photo_analyses (company_id, job_id, status);

alter table public.photo_analysis_runs enable row level security;
alter table public.job_photo_analyses enable row level security;

drop policy if exists "company isolation" on public.photo_analysis_runs;
create policy "company isolation" on public.photo_analysis_runs
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

drop policy if exists "company isolation" on public.job_photo_analyses;
create policy "company isolation" on public.job_photo_analyses
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

grant select, insert, update, delete on table public.photo_analysis_runs to authenticated;
grant select, insert, update, delete on table public.job_photo_analyses to authenticated;

notify pgrst, 'reload schema';
