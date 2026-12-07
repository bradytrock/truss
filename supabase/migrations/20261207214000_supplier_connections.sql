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
