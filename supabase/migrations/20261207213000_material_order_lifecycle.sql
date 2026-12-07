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
