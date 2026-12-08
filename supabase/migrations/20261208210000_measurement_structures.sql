-- Multi-structure satellite pins on a measurement, and cache keyed by pin coords
-- so a moved pin does not reuse another building's lookup.

alter table public.job_measurements
  add column if not exists structures jsonb not null default '[]'::jsonb;

comment on column public.job_measurements.structures is
  'Pins for satellite measurement: [{id,name,lat,lng,isMain,included,...}]. Combined totals stay on the row; per-structure roofs live under measurements.structures.';

-- Cache was unique on (company_id, address_key). Include coord_key so each pin
-- location has its own entry. Drop the old unique, keep address lookups indexed.
alter table public.solar_measurement_cache
  drop constraint if exists solar_measurement_cache_company_id_address_key_key;

create unique index if not exists solar_measurement_cache_company_address_coord_uidx
  on public.solar_measurement_cache (company_id, address_key, coord_key);

notify pgrst, 'reload schema';
