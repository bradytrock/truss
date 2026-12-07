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
