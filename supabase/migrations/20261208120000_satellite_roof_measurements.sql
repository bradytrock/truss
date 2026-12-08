-- Satellite roof estimates (Google Solar API) plus a shared measurement record.
-- source is eagleview | in_house | satellite_ai | manual.
-- measurements jsonb keeps the EagleView shape (totalSquares, ridgesLf, hipsLf,
-- valleysLf, eavesLf, rakesLf, dripEdgeLf, wastePercent, facets, pitchSummary)
-- and a derived object for the diagram. Versions append. Nothing here is applied
-- to an estimate until someone clicks Apply.

create table if not exists public.job_measurements (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  job_id uuid not null references public.jobs (id) on delete cascade,
  source text not null check (source in ('eagleview', 'in_house', 'satellite_ai', 'manual')),
  version integer not null default 1 check (version >= 1),
  status text not null default 'pending' check (status in ('pending', 'ready', 'failed')),
  address_key text not null default '',
  external_id text not null default '',
  lat double precision,
  lng double precision,
  imagery_date date,
  imagery_quality text not null default '',
  confidence text not null default '',
  confidence_score integer,
  confidence_notes jsonb not null default '[]'::jsonb,
  total_squares numeric,
  total_area_sq_ft numeric,
  waste_percent numeric,
  suggested_waste_percent numeric,
  suggested_squares numeric,
  pitch_summary text not null default '',
  predominant_pitch text not null default '',
  pitch_range text not null default '',
  facets integer,
  ridges_lf numeric,
  hips_lf numeric,
  valleys_lf numeric,
  eaves_lf numeric,
  rakes_lf numeric,
  step_flashing_lf numeric,
  drip_edge_lf numeric,
  stories integer,
  layers integer,
  roof_type text not null default '',
  measurements jsonb not null default '{}'::jsonb,
  segments jsonb not null default '[]'::jsonb,
  diagram jsonb not null default '{}'::jsonb,
  image_path text not null default '',
  image_width integer not null default 0,
  image_height integer not null default 0,
  adjusted boolean not null default false,
  error text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (job_id, source, version)
);

create index if not exists job_measurements_company_id_idx on public.job_measurements (company_id);
create index if not exists job_measurements_job_id_idx on public.job_measurements (job_id, source, version desc);

create unique index if not exists job_measurements_external_idx
  on public.job_measurements (job_id, source, external_id)
  where external_id <> '';

comment on table public.job_measurements is
  'One row per measurement version. source: eagleview | in_house | satellite_ai | manual. measurements jsonb matches EagleView totals plus derived diagram data.';

create table if not exists public.solar_measurement_cache (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  address_key text not null,
  coord_key text not null default '',
  lat double precision,
  lng double precision,
  insights jsonb not null default '{}'::jsonb,
  derived jsonb not null default '{}'::jsonb,
  image_path text not null default '',
  image_width integer not null default 0,
  image_height integer not null default 0,
  not_found boolean not null default false,
  error text not null default '',
  fetched_at timestamptz not null default now(),
  unique (company_id, address_key)
);

create index if not exists solar_measurement_cache_coord_idx
  on public.solar_measurement_cache (company_id, coord_key);

comment on table public.solar_measurement_cache is
  'Company-scoped Solar API cache so the same address is not looked up twice. Not shared across companies.';

create table if not exists public.company_measure_settings (
  company_id uuid primary key references public.companies (id) on delete cascade,
  price_per_square numeric,
  updated_at timestamptz not null default now()
);

comment on column public.company_measure_settings.price_per_square is
  'Optional sell price per roofing square for the instant satellite quote. The price book is used when this is empty.';

alter table public.job_measurements enable row level security;
alter table public.solar_measurement_cache enable row level security;
alter table public.company_measure_settings enable row level security;

drop policy if exists "company isolation" on public.job_measurements;
create policy "company isolation" on public.job_measurements
  for all to authenticated
  using (company_id = (select public.current_company_id()))
  with check (company_id = (select public.current_company_id()));

drop policy if exists "company isolation" on public.solar_measurement_cache;
create policy "company isolation" on public.solar_measurement_cache
  for all to authenticated
  using (company_id = (select public.current_company_id()))
  with check (company_id = (select public.current_company_id()));

drop policy if exists "company isolation" on public.company_measure_settings;
create policy "company isolation" on public.company_measure_settings
  for all to authenticated
  using (company_id = (select public.current_company_id()))
  with check (company_id = (select public.current_company_id()));

grant select, insert, update, delete on table public.job_measurements to authenticated;
grant select, insert, update, delete on table public.solar_measurement_cache to authenticated;
grant select, insert, update, delete on table public.company_measure_settings to authenticated;

do $$
begin
  execute 'alter publication supabase_realtime add table public.job_measurements';
exception
  when duplicate_object then null;
  when undefined_object then null;
end $$;

notify pgrst, 'reload schema';
