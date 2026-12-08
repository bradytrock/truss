-- Rough AI counts of roof accessories from drone or overhead photos.
-- Drafts stay labeled as estimates until a person accepts them.
-- Accepted counts can feed the should-be scope. Nothing here is sent to a carrier.
-- SCOPE_REVIEW_DOWNLOAD_ONLY.

create table if not exists public.roof_accessory_counts (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  job_id uuid not null references public.jobs (id) on delete cascade,
  status text not null default 'draft' check (status in ('draft', 'accepted')),
  source text not null default 'ai' check (source in ('ai', 'user')),
  counts jsonb not null default '[]'::jsonb,
  photo_ids jsonb not null default '[]'::jsonb,
  note text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists roof_accessory_counts_job_idx
  on public.roof_accessory_counts (company_id, job_id, created_at desc);

alter table public.roof_accessory_counts enable row level security;

drop policy if exists "company isolation" on public.roof_accessory_counts;
create policy "company isolation" on public.roof_accessory_counts
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

grant select, insert, update, delete on table public.roof_accessory_counts to authenticated;

notify pgrst, 'reload schema';
