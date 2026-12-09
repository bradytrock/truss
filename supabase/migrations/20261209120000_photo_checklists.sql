-- Required photo checklists. A company defines templates (optionally for one trade).
-- Applying a template copies its shots onto the job. Tagging a job photo, including
-- a CompanyCam copy stored on job_photos, or marking a shot N/A updates that job only.
-- This migration does not send email, text, or anything to a customer, adjuster, or carrier.

create table if not exists public.photo_checklist_templates (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  name text not null,
  description text not null default '',
  trade text,
  seed_key text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint photo_checklist_templates_name_check check (btrim(name) <> ''),
  constraint photo_checklist_templates_trade_check check (
    trade is null or trade in ('fencing', 'roofing', 'gutters', 'siding', 'flooring', 'other')
  )
);

create index if not exists photo_checklist_templates_company_idx
  on public.photo_checklist_templates (company_id, name);

create unique index if not exists photo_checklist_templates_seed_key_idx
  on public.photo_checklist_templates (company_id, seed_key)
  where seed_key is not null;

create table if not exists public.photo_checklist_template_items (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  template_id uuid not null references public.photo_checklist_templates (id) on delete cascade,
  name text not null,
  description text not null default '',
  required boolean not null default true,
  sort_order integer not null default 0,
  constraint photo_checklist_template_items_name_check check (btrim(name) <> '')
);

create index if not exists photo_checklist_template_items_template_idx
  on public.photo_checklist_template_items (template_id, sort_order);

create table if not exists public.job_photo_checklist_applications (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  job_id uuid not null references public.jobs (id) on delete cascade,
  template_id uuid not null references public.photo_checklist_templates (id) on delete cascade,
  dismissed boolean not null default false,
  created_at timestamptz not null default now(),
  constraint job_photo_checklist_applications_job_template_key unique (job_id, template_id)
);

create index if not exists job_photo_checklist_applications_job_idx
  on public.job_photo_checklist_applications (job_id);

create table if not exists public.job_photo_checklist_items (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  job_id uuid not null references public.jobs (id) on delete cascade,
  template_id uuid references public.photo_checklist_templates (id) on delete set null,
  template_item_id uuid references public.photo_checklist_template_items (id) on delete set null,
  name text not null,
  description text not null default '',
  required boolean not null default true,
  sort_order integer not null default 0,
  na_reason text not null default '',
  na_at timestamptz,
  created_at timestamptz not null default now(),
  constraint job_photo_checklist_items_name_check check (btrim(name) <> ''),
  constraint job_photo_checklist_items_na_check check (
    na_at is null or char_length(btrim(na_reason)) > 0
  ),
  constraint job_photo_checklist_items_na_reason_len check (char_length(na_reason) <= 500)
);

create index if not exists job_photo_checklist_items_job_idx
  on public.job_photo_checklist_items (job_id, sort_order);

create unique index if not exists job_photo_checklist_items_template_item_idx
  on public.job_photo_checklist_items (job_id, template_item_id)
  where template_item_id is not null;

create table if not exists public.job_photo_checklist_links (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  job_id uuid not null references public.jobs (id) on delete cascade,
  item_id uuid not null references public.job_photo_checklist_items (id) on delete cascade,
  photo_id uuid not null references public.job_photos (id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint job_photo_checklist_links_item_photo_key unique (item_id, photo_id)
);

create index if not exists job_photo_checklist_links_job_idx
  on public.job_photo_checklist_links (job_id);

create index if not exists job_photo_checklist_links_photo_idx
  on public.job_photo_checklist_links (photo_id);

alter table public.photo_checklist_templates enable row level security;
alter table public.photo_checklist_template_items enable row level security;
alter table public.job_photo_checklist_applications enable row level security;
alter table public.job_photo_checklist_items enable row level security;
alter table public.job_photo_checklist_links enable row level security;

drop policy if exists "company isolation" on public.photo_checklist_templates;
create policy "company isolation" on public.photo_checklist_templates
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

drop policy if exists "company isolation" on public.photo_checklist_template_items;
create policy "company isolation" on public.photo_checklist_template_items
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

drop policy if exists "company isolation" on public.job_photo_checklist_applications;
create policy "company isolation" on public.job_photo_checklist_applications
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

drop policy if exists "company isolation" on public.job_photo_checklist_items;
create policy "company isolation" on public.job_photo_checklist_items
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

drop policy if exists "company isolation" on public.job_photo_checklist_links;
create policy "company isolation" on public.job_photo_checklist_links
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

grant select, insert, update, delete on table public.photo_checklist_templates to authenticated;
grant select, insert, update, delete on table public.photo_checklist_template_items to authenticated;
grant select, insert, update, delete on table public.job_photo_checklist_applications to authenticated;
grant select, insert, update, delete on table public.job_photo_checklist_items to authenticated;
grant select, insert, update, delete on table public.job_photo_checklist_links to authenticated;

-- A tagged photo has to be a photo on the same job. CompanyCam copies are job_photos rows.
create or replace function public.job_photo_checklist_link_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_photo_job uuid;
  v_photo_company uuid;
  v_item_job uuid;
  v_item_company uuid;
begin
  select job_id, company_id into v_photo_job, v_photo_company
  from public.job_photos where id = new.photo_id;
  select job_id, company_id into v_item_job, v_item_company
  from public.job_photo_checklist_items where id = new.item_id;
  if v_photo_job is null or v_item_job is null
     or v_photo_job <> v_item_job
     or v_photo_job <> new.job_id
     or v_photo_company is distinct from new.company_id
     or v_item_company is distinct from new.company_id then
    raise exception 'Photo checklist link must stay on the same job';
  end if;
  return new;
end;
$$;

drop trigger if exists job_photo_checklist_link_guard on public.job_photo_checklist_links;
create trigger job_photo_checklist_link_guard
  before insert or update on public.job_photo_checklist_links
  for each row execute function public.job_photo_checklist_link_guard();

revoke all on function public.job_photo_checklist_link_guard() from public, anon, authenticated;

-- Keep item names in sync with ROOF_REPLACEMENT_TEMPLATE in src/lib/photo-checklist.ts.
create or replace function public.seed_photo_checklist_templates(p_company uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_template uuid;
begin
  if p_company is null then
    return;
  end if;

  insert into public.photo_checklist_templates (company_id, name, description, trade, seed_key)
  select
    p_company,
    'Roof replacement',
    'Photos the crew captures on a roof replacement for quality and insurance files.',
    'roofing',
    'roof_replacement'
  where not exists (
    select 1 from public.photo_checklist_templates
    where company_id = p_company and seed_key = 'roof_replacement'
  );

  select id into v_template
  from public.photo_checklist_templates
  where company_id = p_company and seed_key = 'roof_replacement';

  if v_template is null then
    return;
  end if;

  if exists (
    select 1 from public.photo_checklist_template_items where template_id = v_template
  ) then
    return;
  end if;

  insert into public.photo_checklist_template_items (
    company_id, template_id, name, description, required, sort_order
  )
  select p_company, v_template, v.name, v.description, true, v.sort_order
  from (
    values
      ('Front elevation'::text, 'Street view of the front of the house.'::text, 10),
      ('Each roof slope before', 'Every slope before tear-off.', 20),
      ('Decking', 'Exposed deck after tear-off, including damaged areas.', 30),
      ('Ice & water', 'Ice and water shield at eaves, valleys, and penetrations.', 40),
      ('Underlayment', 'Underlayment across the deck.', 50),
      ('Flashing and valleys', 'Step flashing, wall flashing, and open valleys.', 60),
      ('Ridge vent', 'Ridge vent before the cap shingles go on.', 70),
      ('Each slope after', 'Every slope after the new roof is on.', 80),
      ('Dumpster and cleanup', 'Dumpster on site and the yard after cleanup.', 90),
      ('Address and house number', 'House number readable in the frame.', 100)
  ) as v(name, description, sort_order);
end;
$$;

revoke all on function public.seed_photo_checklist_templates(uuid) from public, anon, authenticated;

do $$
declare
  company record;
begin
  for company in select id from public.companies loop
    perform public.seed_photo_checklist_templates(company.id);
  end loop;
end $$;

create or replace function public.seed_photo_checklists_on_company()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.seed_photo_checklist_templates(new.id);
  return new;
end;
$$;

drop trigger if exists seed_photo_checklists on public.companies;
create trigger seed_photo_checklists
  after insert on public.companies
  for each row execute function public.seed_photo_checklists_on_company();

revoke all on function public.seed_photo_checklists_on_company() from public, anon, authenticated;

alter table public.photo_checklist_templates replica identity full;
alter table public.photo_checklist_template_items replica identity full;
alter table public.job_photo_checklist_applications replica identity full;
alter table public.job_photo_checklist_items replica identity full;
alter table public.job_photo_checklist_links replica identity full;

do $$
begin
  execute 'alter publication supabase_realtime add table public.photo_checklist_templates';
exception
  when duplicate_object then null;
  when undefined_object then null;
end $$;

do $$
begin
  execute 'alter publication supabase_realtime add table public.photo_checklist_template_items';
exception
  when duplicate_object then null;
  when undefined_object then null;
end $$;

do $$
begin
  execute 'alter publication supabase_realtime add table public.job_photo_checklist_applications';
exception
  when duplicate_object then null;
  when undefined_object then null;
end $$;

do $$
begin
  execute 'alter publication supabase_realtime add table public.job_photo_checklist_items';
exception
  when duplicate_object then null;
  when undefined_object then null;
end $$;

do $$
begin
  execute 'alter publication supabase_realtime add table public.job_photo_checklist_links';
exception
  when duplicate_object then null;
  when undefined_object then null;
end $$;

notify pgrst, 'reload schema';
