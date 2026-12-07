-- QuickBooks Online (Intuit OAuth) company connections, tokens, and entity maps.
-- Safe to re-run. Tokens never leave through the Data API — RPC only.

create table if not exists public.qbo_connections (
  company_id uuid primary key references public.companies (id) on delete cascade,
  realm_id text not null default '',
  company_name text not null default '',
  sandbox boolean not null default true,
  linked boolean not null default false,
  linked_at timestamptz,
  preferred boolean not null default false,
  default_item_name text not null default 'Services',
  default_income_account text not null default 'Services',
  default_expense_account text not null default 'Cost of Goods Sold',
  last_sync_at timestamptz,
  last_error text not null default '',
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

alter table public.qbo_connections add column if not exists realm_id text;
alter table public.qbo_connections add column if not exists company_name text;
alter table public.qbo_connections add column if not exists sandbox boolean;
alter table public.qbo_connections add column if not exists linked boolean;
alter table public.qbo_connections add column if not exists linked_at timestamptz;
alter table public.qbo_connections add column if not exists preferred boolean;
alter table public.qbo_connections add column if not exists default_item_name text;
alter table public.qbo_connections add column if not exists default_income_account text;
alter table public.qbo_connections add column if not exists default_expense_account text;
alter table public.qbo_connections add column if not exists last_sync_at timestamptz;
alter table public.qbo_connections add column if not exists last_error text;
alter table public.qbo_connections add column if not exists updated_at timestamptz;
alter table public.qbo_connections add column if not exists created_at timestamptz;

update public.qbo_connections set realm_id = coalesce(realm_id, '') where realm_id is null;
update public.qbo_connections set company_name = coalesce(company_name, '') where company_name is null;
update public.qbo_connections set sandbox = coalesce(sandbox, true) where sandbox is null;
update public.qbo_connections set linked = coalesce(linked, false) where linked is null;
update public.qbo_connections set preferred = coalesce(preferred, false) where preferred is null;
update public.qbo_connections
  set default_item_name = coalesce(nullif(default_item_name, ''), 'Services')
  where default_item_name is null or default_item_name = '';
update public.qbo_connections
  set default_income_account = coalesce(nullif(default_income_account, ''), 'Services')
  where default_income_account is null or default_income_account = '';
update public.qbo_connections
  set default_expense_account = coalesce(nullif(default_expense_account, ''), 'Cost of Goods Sold')
  where default_expense_account is null or default_expense_account = '';
update public.qbo_connections set last_error = coalesce(last_error, '') where last_error is null;
update public.qbo_connections set updated_at = coalesce(updated_at, now()) where updated_at is null;
update public.qbo_connections set created_at = coalesce(created_at, now()) where created_at is null;

alter table public.qbo_connections alter column realm_id set default '';
alter table public.qbo_connections alter column realm_id set not null;
alter table public.qbo_connections alter column company_name set default '';
alter table public.qbo_connections alter column company_name set not null;
alter table public.qbo_connections alter column sandbox set default true;
alter table public.qbo_connections alter column sandbox set not null;
alter table public.qbo_connections alter column linked set default false;
alter table public.qbo_connections alter column linked set not null;
alter table public.qbo_connections alter column preferred set default false;
alter table public.qbo_connections alter column preferred set not null;
alter table public.qbo_connections alter column default_item_name set default 'Services';
alter table public.qbo_connections alter column default_item_name set not null;
alter table public.qbo_connections alter column default_income_account set default 'Services';
alter table public.qbo_connections alter column default_income_account set not null;
alter table public.qbo_connections alter column default_expense_account set default 'Cost of Goods Sold';
alter table public.qbo_connections alter column default_expense_account set not null;
alter table public.qbo_connections alter column last_error set default '';
alter table public.qbo_connections alter column last_error set not null;
alter table public.qbo_connections alter column updated_at set default now();
alter table public.qbo_connections alter column updated_at set not null;
alter table public.qbo_connections alter column created_at set default now();
alter table public.qbo_connections alter column created_at set not null;

alter table public.qbo_connections enable row level security;

drop policy if exists "company isolation" on public.qbo_connections;
create policy "company isolation" on public.qbo_connections
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

grant select, insert, update, delete on table public.qbo_connections to authenticated;

create table if not exists public.qbo_tokens (
  company_id uuid primary key references public.qbo_connections (company_id) on delete cascade,
  refresh_token text not null default '',
  access_token text not null default '',
  token_expires_at timestamptz,
  refresh_token_expires_at timestamptz,
  updated_at timestamptz not null default now()
);

alter table public.qbo_tokens add column if not exists refresh_token text;
alter table public.qbo_tokens add column if not exists access_token text;
alter table public.qbo_tokens add column if not exists token_expires_at timestamptz;
alter table public.qbo_tokens add column if not exists refresh_token_expires_at timestamptz;
alter table public.qbo_tokens add column if not exists updated_at timestamptz;

update public.qbo_tokens set refresh_token = coalesce(refresh_token, '') where refresh_token is null;
update public.qbo_tokens set access_token = coalesce(access_token, '') where access_token is null;
update public.qbo_tokens set updated_at = coalesce(updated_at, now()) where updated_at is null;

alter table public.qbo_tokens alter column refresh_token set default '';
alter table public.qbo_tokens alter column refresh_token set not null;
alter table public.qbo_tokens alter column access_token set default '';
alter table public.qbo_tokens alter column access_token set not null;
alter table public.qbo_tokens alter column updated_at set default now();
alter table public.qbo_tokens alter column updated_at set not null;

alter table public.qbo_tokens enable row level security;

-- Tokens never leave through the Data API. Access is RPC-only.
revoke all on public.qbo_tokens from anon, authenticated, public;

create table if not exists public.qbo_entity_maps (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  kind text not null
    check (kind in ('customer', 'job', 'vendor', 'item', 'account', 'invoice', 'payment', 'bill')),
  local_id text not null default '',
  qbo_id text not null default '',
  qbo_sync_token text not null default '',
  display_name text not null default '',
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (company_id, kind, local_id)
);

create index if not exists qbo_entity_maps_company_kind_idx
  on public.qbo_entity_maps (company_id, kind);

alter table public.qbo_entity_maps enable row level security;

drop policy if exists "company isolation" on public.qbo_entity_maps;
create policy "company isolation" on public.qbo_entity_maps
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

grant select, insert, update, delete on table public.qbo_entity_maps to authenticated;

create or replace function public.save_qbo_tokens(
  p_realm_id text,
  p_company_name text,
  p_sandbox boolean,
  p_refresh_token text,
  p_access_token text,
  p_token_expires_at timestamptz,
  p_refresh_token_expires_at timestamptz default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  cid uuid := public.current_company_id();
begin
  if cid is null then
    raise exception 'Not signed in to a company.';
  end if;
  if coalesce(btrim(p_realm_id), '') = '' then
    raise exception 'QuickBooks Online realm id is required.';
  end if;
  if coalesce(btrim(p_refresh_token), '') = '' and coalesce(btrim(p_access_token), '') = '' then
    raise exception 'QuickBooks Online tokens are required.';
  end if;

  insert into public.qbo_connections (
    company_id,
    realm_id,
    company_name,
    sandbox,
    linked,
    linked_at,
    preferred,
    last_error,
    updated_at
  )
  values (
    cid,
    btrim(p_realm_id),
    coalesce(btrim(p_company_name), ''),
    coalesce(p_sandbox, true),
    true,
    now(),
    true,
    '',
    now()
  )
  on conflict (company_id) do update
    set realm_id = excluded.realm_id,
        company_name = excluded.company_name,
        sandbox = excluded.sandbox,
        linked = true,
        linked_at = coalesce(public.qbo_connections.linked_at, now()),
        preferred = true,
        last_error = '',
        updated_at = now();

  insert into public.qbo_tokens (
    company_id,
    refresh_token,
    access_token,
    token_expires_at,
    refresh_token_expires_at,
    updated_at
  )
  values (
    cid,
    coalesce(p_refresh_token, ''),
    coalesce(p_access_token, ''),
    p_token_expires_at,
    p_refresh_token_expires_at,
    now()
  )
  on conflict (company_id) do update
    set refresh_token = case
          when coalesce(btrim(excluded.refresh_token), '') = '' then public.qbo_tokens.refresh_token
          else excluded.refresh_token
        end,
        access_token = case
          when coalesce(btrim(excluded.access_token), '') = '' then public.qbo_tokens.access_token
          else excluded.access_token
        end,
        token_expires_at = coalesce(excluded.token_expires_at, public.qbo_tokens.token_expires_at),
        refresh_token_expires_at = coalesce(
          excluded.refresh_token_expires_at,
          public.qbo_tokens.refresh_token_expires_at
        ),
        updated_at = now();
end;
$$;

alter function public.save_qbo_tokens(text, text, boolean, text, text, timestamptz, timestamptz) owner to postgres;
revoke all on function public.save_qbo_tokens(text, text, boolean, text, text, timestamptz, timestamptz) from public;
grant execute on function public.save_qbo_tokens(text, text, boolean, text, text, timestamptz, timestamptz) to authenticated;

create or replace function public.qbo_credentials()
returns table (
  realm_id text,
  company_name text,
  sandbox boolean,
  linked boolean,
  refresh_token text,
  access_token text,
  token_expires_at timestamptz,
  refresh_token_expires_at timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
declare
  cid uuid := public.current_company_id();
begin
  if cid is null then
    return;
  end if;
  return query
  select
    c.realm_id,
    c.company_name,
    c.sandbox,
    c.linked,
    coalesce(t.refresh_token, ''),
    coalesce(t.access_token, ''),
    t.token_expires_at,
    t.refresh_token_expires_at
  from public.qbo_connections c
  left join public.qbo_tokens t on t.company_id = c.company_id
  where c.company_id = cid
  limit 1;
end;
$$;

alter function public.qbo_credentials() owner to postgres;
revoke all on function public.qbo_credentials() from public;
grant execute on function public.qbo_credentials() to authenticated;

create or replace function public.disconnect_qbo()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  cid uuid := public.current_company_id();
begin
  if cid is null then
    raise exception 'Not signed in to a company.';
  end if;
  delete from public.qbo_tokens where company_id = cid;
  update public.qbo_connections
    set linked = false,
        preferred = false,
        realm_id = '',
        company_name = '',
        last_error = '',
        last_sync_at = null,
        linked_at = null,
        updated_at = now()
  where company_id = cid;
end;
$$;

alter function public.disconnect_qbo() owner to postgres;
revoke all on function public.disconnect_qbo() from public;
grant execute on function public.disconnect_qbo() to authenticated;

create or replace function public.upsert_qbo_entity_map(
  p_kind text,
  p_local_id text,
  p_qbo_id text,
  p_qbo_sync_token text default '',
  p_display_name text default ''
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  cid uuid := public.current_company_id();
begin
  if cid is null then
    raise exception 'Not signed in to a company.';
  end if;
  if coalesce(btrim(p_kind), '') = '' or coalesce(btrim(p_local_id), '') = '' then
    raise exception 'kind and local_id are required.';
  end if;
  insert into public.qbo_entity_maps (
    company_id, kind, local_id, qbo_id, qbo_sync_token, display_name, updated_at
  )
  values (
    cid,
    btrim(p_kind),
    btrim(p_local_id),
    coalesce(btrim(p_qbo_id), ''),
    coalesce(btrim(p_qbo_sync_token), ''),
    coalesce(btrim(p_display_name), ''),
    now()
  )
  on conflict (company_id, kind, local_id) do update
    set qbo_id = excluded.qbo_id,
        qbo_sync_token = excluded.qbo_sync_token,
        display_name = case
          when coalesce(btrim(excluded.display_name), '') = '' then public.qbo_entity_maps.display_name
          else excluded.display_name
        end,
        updated_at = now();
end;
$$;

alter function public.upsert_qbo_entity_map(text, text, text, text, text) owner to postgres;
revoke all on function public.upsert_qbo_entity_map(text, text, text, text, text) from public;
grant execute on function public.upsert_qbo_entity_map(text, text, text, text, text) to authenticated;

notify pgrst, 'reload schema';
