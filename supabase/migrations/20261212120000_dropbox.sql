-- Per-person Dropbox connections for the transition off Dropbox.
-- Tokens stay inside security-definer functions. Job folders and the audit
-- log are company-visible; every Dropbox call still uses the signed-in person's token.
-- Safe to re-run.

create table if not exists public.dropbox_accounts (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  staff_id uuid not null references public.team_members (id) on delete cascade,
  dropbox_account_id text not null default '',
  dropbox_email text not null default '',
  display_name text not null default '',
  linked boolean not null default false,
  linked_at timestamptz,
  created_at timestamptz not null default now(),
  unique (company_id, staff_id)
);

alter table public.dropbox_accounts add column if not exists dropbox_account_id text;
alter table public.dropbox_accounts add column if not exists dropbox_email text;
alter table public.dropbox_accounts add column if not exists display_name text;
alter table public.dropbox_accounts add column if not exists linked boolean;
alter table public.dropbox_accounts add column if not exists linked_at timestamptz;
alter table public.dropbox_accounts add column if not exists created_at timestamptz;

update public.dropbox_accounts set dropbox_account_id = coalesce(dropbox_account_id, '') where dropbox_account_id is null;
update public.dropbox_accounts set dropbox_email = coalesce(dropbox_email, '') where dropbox_email is null;
update public.dropbox_accounts set display_name = coalesce(display_name, '') where display_name is null;
update public.dropbox_accounts set linked = coalesce(linked, false) where linked is null;
update public.dropbox_accounts set created_at = coalesce(created_at, now()) where created_at is null;

alter table public.dropbox_accounts alter column dropbox_account_id set default '';
alter table public.dropbox_accounts alter column dropbox_account_id set not null;
alter table public.dropbox_accounts alter column dropbox_email set default '';
alter table public.dropbox_accounts alter column dropbox_email set not null;
alter table public.dropbox_accounts alter column display_name set default '';
alter table public.dropbox_accounts alter column display_name set not null;
alter table public.dropbox_accounts alter column linked set default false;
alter table public.dropbox_accounts alter column linked set not null;
alter table public.dropbox_accounts alter column created_at set default now();
alter table public.dropbox_accounts alter column created_at set not null;

create index if not exists dropbox_accounts_company_idx on public.dropbox_accounts (company_id);
create index if not exists dropbox_accounts_staff_idx on public.dropbox_accounts (staff_id);

create table if not exists public.dropbox_tokens (
  account_id uuid primary key references public.dropbox_accounts (id) on delete cascade,
  refresh_token text not null default '',
  access_token text not null default '',
  token_expires_at timestamptz
);

alter table public.dropbox_tokens add column if not exists refresh_token text;
alter table public.dropbox_tokens add column if not exists access_token text;
alter table public.dropbox_tokens add column if not exists token_expires_at timestamptz;

update public.dropbox_tokens set refresh_token = coalesce(refresh_token, '') where refresh_token is null;
update public.dropbox_tokens set access_token = coalesce(access_token, '') where access_token is null;

alter table public.dropbox_tokens alter column refresh_token set default '';
alter table public.dropbox_tokens alter column refresh_token set not null;
alter table public.dropbox_tokens alter column access_token set default '';
alter table public.dropbox_tokens alter column access_token set not null;

create table if not exists public.job_dropbox_folders (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  job_id uuid not null references public.jobs (id) on delete cascade,
  folder_id text not null,
  folder_path text not null default '',
  folder_name text not null default '',
  linked_by uuid references public.team_members (id) on delete set null,
  linked_by_email text not null default '',
  linked_at timestamptz not null default now(),
  unique (job_id)
);

alter table public.job_dropbox_folders add column if not exists folder_path text;
alter table public.job_dropbox_folders add column if not exists folder_name text;
alter table public.job_dropbox_folders add column if not exists linked_by uuid;
alter table public.job_dropbox_folders add column if not exists linked_by_email text;
alter table public.job_dropbox_folders add column if not exists linked_at timestamptz;

update public.job_dropbox_folders set folder_path = coalesce(folder_path, '') where folder_path is null;
update public.job_dropbox_folders set folder_name = coalesce(folder_name, '') where folder_name is null;
update public.job_dropbox_folders set linked_by_email = coalesce(linked_by_email, '') where linked_by_email is null;
update public.job_dropbox_folders set linked_at = coalesce(linked_at, now()) where linked_at is null;

alter table public.job_dropbox_folders alter column folder_path set default '';
alter table public.job_dropbox_folders alter column folder_path set not null;
alter table public.job_dropbox_folders alter column folder_name set default '';
alter table public.job_dropbox_folders alter column folder_name set not null;
alter table public.job_dropbox_folders alter column linked_by_email set default '';
alter table public.job_dropbox_folders alter column linked_by_email set not null;
alter table public.job_dropbox_folders alter column linked_at set default now();
alter table public.job_dropbox_folders alter column linked_at set not null;

create index if not exists job_dropbox_folders_company_idx on public.job_dropbox_folders (company_id);

create table if not exists public.dropbox_events (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  staff_id uuid references public.team_members (id) on delete set null,
  actor_name text not null default '',
  dropbox_email text not null default '',
  dropbox_account_id text not null default '',
  job_id uuid references public.jobs (id) on delete cascade,
  action text not null,
  folder_id text not null default '',
  folder_path text not null default '',
  file_id text not null default '',
  file_name text not null default '',
  created_at timestamptz not null default now(),
  constraint dropbox_events_action_check check (action in (
    'connected',
    'disconnected',
    'linked_folder',
    'unlinked_folder',
    'uploaded',
    'copied_to_files'
  ))
);

create index if not exists dropbox_events_job_created_idx
  on public.dropbox_events (job_id, created_at desc);
create index if not exists dropbox_events_company_created_idx
  on public.dropbox_events (company_id, created_at desc);

alter table public.dropbox_accounts enable row level security;
alter table public.dropbox_tokens enable row level security;
alter table public.job_dropbox_folders enable row level security;
alter table public.dropbox_events enable row level security;

drop policy if exists "company read dropbox accounts" on public.dropbox_accounts;
create policy "company read dropbox accounts" on public.dropbox_accounts
  for select to authenticated
  using (company_id = public.current_company_id());

drop policy if exists "company read job dropbox folders" on public.job_dropbox_folders;
create policy "company read job dropbox folders" on public.job_dropbox_folders
  for select to authenticated
  using (company_id = public.current_company_id());

drop policy if exists "company read dropbox events" on public.dropbox_events;
create policy "company read dropbox events" on public.dropbox_events
  for select to authenticated
  using (company_id = public.current_company_id());

revoke all on table public.dropbox_tokens from public, anon, authenticated;
revoke all on table public.dropbox_accounts from public, anon, authenticated;
revoke all on table public.job_dropbox_folders from public, anon, authenticated;
revoke all on table public.dropbox_events from public, anon, authenticated;
grant select on table public.dropbox_accounts to authenticated;
grant select on table public.job_dropbox_folders to authenticated;
grant select on table public.dropbox_events to authenticated;

create or replace function public.save_dropbox_tokens(
  p_dropbox_account_id text,
  p_dropbox_email text,
  p_display_name text,
  p_refresh_token text,
  p_access_token text,
  p_token_expires_at timestamptz
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  account uuid;
  company uuid;
  staff uuid;
  actor text;
  was_linked boolean;
begin
  company := public.current_company_id();
  staff := public.current_staff_id();
  if company is null or staff is null then
    raise exception 'Not signed in';
  end if;
  if coalesce(btrim(p_access_token), '') = '' then
    raise exception 'Dropbox did not return an access token';
  end if;

  select coalesce(tm.name, p.full_name, '') into actor
  from public.profiles p
  left join public.team_members tm on tm.id = p.staff_id
  where p.id = auth.uid();

  select a.linked into was_linked
  from public.dropbox_accounts a
  where a.company_id = company and a.staff_id = staff;

  insert into public.dropbox_accounts (
    company_id, staff_id, dropbox_account_id, dropbox_email, display_name, linked, linked_at
  )
  values (
    company,
    staff,
    coalesce(p_dropbox_account_id, ''),
    coalesce(p_dropbox_email, ''),
    coalesce(p_display_name, ''),
    true,
    now()
  )
  on conflict (company_id, staff_id) do update
    set dropbox_account_id = excluded.dropbox_account_id,
        dropbox_email = excluded.dropbox_email,
        display_name = excluded.display_name,
        linked = true,
        linked_at = case
          when public.dropbox_accounts.linked then public.dropbox_accounts.linked_at
          else now()
        end;

  select id into account
  from public.dropbox_accounts
  where company_id = company and staff_id = staff;

  insert into public.dropbox_tokens (account_id, refresh_token, access_token, token_expires_at)
  values (
    account,
    coalesce(nullif(btrim(p_refresh_token), ''), (select refresh_token from public.dropbox_tokens where account_id = account), ''),
    p_access_token,
    p_token_expires_at
  )
  on conflict (account_id) do update
    set refresh_token = coalesce(nullif(btrim(excluded.refresh_token), ''), public.dropbox_tokens.refresh_token),
        access_token = excluded.access_token,
        token_expires_at = excluded.token_expires_at;

  if coalesce((select refresh_token from public.dropbox_tokens where account_id = account), '') = '' then
    raise exception 'Dropbox did not return a refresh token. Remove Truss from your Dropbox connected apps and connect again.';
  end if;

  if coalesce(was_linked, false) = false then
    insert into public.dropbox_events (
      company_id, staff_id, actor_name, dropbox_email, dropbox_account_id, action
    )
    values (
      company,
      staff,
      coalesce(actor, ''),
      coalesce(p_dropbox_email, ''),
      coalesce(p_dropbox_account_id, ''),
      'connected'
    );
  end if;

  return account;
end;
$$;

revoke all on function public.save_dropbox_tokens(text, text, text, text, text, timestamptz) from public, anon, authenticated;
grant execute on function public.save_dropbox_tokens(text, text, text, text, text, timestamptz) to authenticated;

create or replace function public.dropbox_credentials()
returns table (
  account_id uuid,
  refresh_token text,
  access_token text,
  token_expires_at timestamptz,
  dropbox_email text,
  dropbox_account_id text,
  display_name text
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  company uuid;
  staff uuid;
begin
  company := public.current_company_id();
  staff := public.current_staff_id();
  if company is null or staff is null then
    raise exception 'Not signed in';
  end if;
  return query
    select
      a.id,
      t.refresh_token,
      t.access_token,
      t.token_expires_at,
      a.dropbox_email,
      a.dropbox_account_id,
      a.display_name
    from public.dropbox_accounts a
    join public.dropbox_tokens t on t.account_id = a.id
    where a.staff_id = staff
      and a.company_id = company
      and a.linked = true;
end;
$$;

revoke all on function public.dropbox_credentials() from public, anon, authenticated;
grant execute on function public.dropbox_credentials() to authenticated;

create or replace function public.disconnect_dropbox()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  company uuid;
  staff uuid;
  actor text;
  email text;
  account_key text;
begin
  company := public.current_company_id();
  staff := public.current_staff_id();
  if company is null or staff is null then
    raise exception 'Not signed in';
  end if;

  select a.dropbox_email, a.dropbox_account_id, coalesce(tm.name, p.full_name, '')
    into email, account_key, actor
  from public.dropbox_accounts a
  join public.profiles p on p.id = auth.uid()
  left join public.team_members tm on tm.id = a.staff_id
  where a.company_id = company and a.staff_id = staff;

  if email is not null then
    insert into public.dropbox_events (
      company_id, staff_id, actor_name, dropbox_email, dropbox_account_id, action
    )
    values (
      company, staff, coalesce(actor, ''), coalesce(email, ''), coalesce(account_key, ''), 'disconnected'
    );
  end if;

  delete from public.dropbox_tokens t
    using public.dropbox_accounts a
    where t.account_id = a.id
      and a.staff_id = staff
      and a.company_id = company;

  update public.dropbox_accounts
    set linked = false,
        dropbox_email = '',
        dropbox_account_id = '',
        display_name = '',
        linked_at = null
    where staff_id = staff
      and company_id = company;
end;
$$;

revoke all on function public.disconnect_dropbox() from public, anon, authenticated;
grant execute on function public.disconnect_dropbox() to authenticated;

create or replace function public.record_dropbox_event(
  p_job_id uuid,
  p_action text,
  p_folder_id text,
  p_folder_path text,
  p_file_id text,
  p_file_name text
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  company uuid;
  staff uuid;
  actor text;
  email text;
  account_key text;
  event_id uuid;
begin
  company := public.current_company_id();
  staff := public.current_staff_id();
  if company is null or staff is null then
    raise exception 'Not signed in';
  end if;
  if p_action not in ('linked_folder', 'unlinked_folder', 'uploaded', 'copied_to_files') then
    raise exception 'Unknown Dropbox action';
  end if;
  if p_job_id is null or not exists (
    select 1 from public.jobs j where j.id = p_job_id and j.company_id = company
  ) then
    raise exception 'Job not found';
  end if;

  select coalesce(tm.name, p.full_name, ''), a.dropbox_email, a.dropbox_account_id
    into actor, email, account_key
  from public.profiles p
  left join public.team_members tm on tm.id = p.staff_id
  left join public.dropbox_accounts a
    on a.staff_id = staff and a.company_id = company and a.linked = true
  where p.id = auth.uid();

  insert into public.dropbox_events (
    company_id, staff_id, actor_name, dropbox_email, dropbox_account_id,
    job_id, action, folder_id, folder_path, file_id, file_name
  )
  values (
    company,
    staff,
    coalesce(actor, ''),
    coalesce(email, ''),
    coalesce(account_key, ''),
    p_job_id,
    p_action,
    coalesce(p_folder_id, ''),
    coalesce(p_folder_path, ''),
    coalesce(p_file_id, ''),
    coalesce(p_file_name, '')
  )
  returning id into event_id;

  return event_id;
end;
$$;

revoke all on function public.record_dropbox_event(uuid, text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.record_dropbox_event(uuid, text, text, text, text, text) to authenticated;

create or replace function public.link_job_dropbox_folder(
  p_job_id uuid,
  p_folder_id text,
  p_folder_path text,
  p_folder_name text
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  company uuid;
  staff uuid;
  email text;
  folder uuid;
begin
  company := public.current_company_id();
  staff := public.current_staff_id();
  if company is null or staff is null then
    raise exception 'Not signed in';
  end if;
  if p_job_id is null or not exists (
    select 1 from public.jobs j where j.id = p_job_id and j.company_id = company
  ) then
    raise exception 'Job not found';
  end if;
  if coalesce(p_folder_id, '') !~ '^id:[A-Za-z0-9._-]{1,200}$' then
    raise exception 'Choose a Dropbox folder';
  end if;
  if not exists (
    select 1 from public.dropbox_accounts a
    where a.company_id = company and a.staff_id = staff and a.linked = true
  ) then
    raise exception 'Connect your Dropbox first';
  end if;

  select a.dropbox_email into email
  from public.dropbox_accounts a
  where a.company_id = company and a.staff_id = staff and a.linked = true;

  insert into public.job_dropbox_folders (
    company_id, job_id, folder_id, folder_path, folder_name, linked_by, linked_by_email, linked_at
  )
  values (
    company,
    p_job_id,
    p_folder_id,
    coalesce(p_folder_path, ''),
    coalesce(nullif(btrim(p_folder_name), ''), 'Dropbox folder'),
    staff,
    coalesce(email, ''),
    now()
  )
  on conflict (job_id) do update
    set folder_id = excluded.folder_id,
        folder_path = excluded.folder_path,
        folder_name = excluded.folder_name,
        linked_by = excluded.linked_by,
        linked_by_email = excluded.linked_by_email,
        linked_at = now();

  select id into folder from public.job_dropbox_folders where job_id = p_job_id;

  perform public.record_dropbox_event(
    p_job_id,
    'linked_folder',
    p_folder_id,
    coalesce(p_folder_path, ''),
    '',
    coalesce(nullif(btrim(p_folder_name), ''), 'Dropbox folder')
  );

  return folder;
end;
$$;

revoke all on function public.link_job_dropbox_folder(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.link_job_dropbox_folder(uuid, text, text, text) to authenticated;

create or replace function public.unlink_job_dropbox_folder(p_job_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  company uuid;
  staff uuid;
  existing public.job_dropbox_folders%rowtype;
begin
  company := public.current_company_id();
  staff := public.current_staff_id();
  if company is null or staff is null then
    raise exception 'Not signed in';
  end if;

  select * into existing
  from public.job_dropbox_folders
  where job_id = p_job_id and company_id = company;
  if not found then
    return;
  end if;

  perform public.record_dropbox_event(
    p_job_id,
    'unlinked_folder',
    existing.folder_id,
    existing.folder_path,
    '',
    existing.folder_name
  );

  delete from public.job_dropbox_folders
  where id = existing.id and company_id = company;
end;
$$;

revoke all on function public.unlink_job_dropbox_folder(uuid) from public, anon, authenticated;
grant execute on function public.unlink_job_dropbox_folder(uuid) to authenticated;

notify pgrst, 'reload schema';
