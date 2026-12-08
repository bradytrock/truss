-- Insurance scope review: versioned carrier scopes, company rules, and supplement items.
-- SCOPE_REVIEW_DOWNLOAD_ONLY: this feature never emails, texts, or sends to an adjuster or carrier.
-- The only output is a PDF the user downloads. Do not add a send, queue, or Resend path here.

create table if not exists public.company_scope_rules (
  company_id uuid primary key references public.companies (id) on delete cascade,
  rules jsonb not null default '[]'::jsonb,
  photo_analysis_enabled boolean not null default false,
  updated_at timestamptz not null default now()
);

create table if not exists public.insurance_scope_versions (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  job_id uuid not null references public.jobs (id) on delete cascade,
  version_number integer not null,
  file_name text not null default '',
  source text not null default 'pdf' check (source in ('pdf', 'csv', 'manual', 'ai')),
  lines jsonb not null default '[]'::jsonb,
  totals jsonb not null default '{}'::jsonb,
  parsed_with text not null default '',
  created_at timestamptz not null default now(),
  constraint insurance_scope_versions_job_version unique (job_id, version_number)
);

create index if not exists insurance_scope_versions_company_idx
  on public.insurance_scope_versions (company_id, job_id);

create table if not exists public.insurance_scope_reviews (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  job_id uuid not null references public.jobs (id) on delete cascade,
  version_id uuid not null references public.insurance_scope_versions (id) on delete cascade,
  prior_version_id uuid references public.insurance_scope_versions (id) on delete set null,
  measurements jsonb not null default '{}'::jsonb,
  report_label text not null default '',
  summary jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists insurance_scope_reviews_job_idx
  on public.insurance_scope_reviews (company_id, job_id, created_at desc);

create table if not exists public.insurance_supplement_items (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  job_id uuid not null references public.jobs (id) on delete cascade,
  review_id uuid not null references public.insurance_scope_reviews (id) on delete cascade,
  rule_key text not null,
  line_type text not null default '',
  code text not null default '',
  description text not null default '',
  unit text not null default '',
  should_qty numeric not null default 0,
  carrier_qty numeric not null default 0,
  requested_qty numeric not null default 0,
  approved_qty numeric not null default 0,
  unit_price numeric,
  price_source text not null default 'blank' check (price_source in ('carrier', 'company', 'blank')),
  carrier_material text not null default '',
  expected_material text not null default '',
  flag text not null default 'missing' check (flag in ('missing', 'short', 'wrong_material', 'ok')),
  included boolean not null default true,
  status text not null default 'outstanding' check (status in ('outstanding', 'partial', 'approved', 'excluded')),
  justification text not null default '',
  justification_origin text not null default 'template' check (justification_origin in ('template', 'ai', 'edited')),
  citation jsonb not null default '{}'::jsonb,
  measurement_label text not null default '',
  measurement_detail text not null default '',
  photo_ids jsonb not null default '[]'::jsonb,
  photo_match text not null default 'none' check (photo_match in ('suggested', 'confirmed', 'none')),
  requested_amount numeric,
  approved_amount numeric,
  recovered_amount numeric not null default 0,
  carrier text not null default '',
  adjuster_name text not null default '',
  rep_name text not null default '',
  rep_id text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists insurance_supplement_items_company_idx
  on public.insurance_supplement_items (company_id, carrier, rule_key);
create index if not exists insurance_supplement_items_review_idx
  on public.insurance_supplement_items (review_id);

alter table public.company_scope_rules enable row level security;
alter table public.insurance_scope_versions enable row level security;
alter table public.insurance_scope_reviews enable row level security;
alter table public.insurance_supplement_items enable row level security;

drop policy if exists "company isolation" on public.company_scope_rules;
create policy "company isolation" on public.company_scope_rules
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

drop policy if exists "company isolation" on public.insurance_scope_versions;
create policy "company isolation" on public.insurance_scope_versions
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

drop policy if exists "company isolation" on public.insurance_scope_reviews;
create policy "company isolation" on public.insurance_scope_reviews
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

drop policy if exists "company isolation" on public.insurance_supplement_items;
create policy "company isolation" on public.insurance_supplement_items
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

grant select, insert, update, delete on table public.company_scope_rules to authenticated;
grant select, insert, update, delete on table public.insurance_scope_versions to authenticated;
grant select, insert, update, delete on table public.insurance_scope_reviews to authenticated;
grant select, insert, update, delete on table public.insurance_supplement_items to authenticated;

notify pgrst, 'reload schema';
