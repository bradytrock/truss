-- Building permits: request from a job, track inspections, and block job
-- closeout while any permit is still open. Notices are in-app and email to
-- internal company users. Thresholds below match PERMIT_THRESHOLDS in
-- src/lib/permits.ts (30, 14, 7, 1 day reminders; escalate at 7 and 1;
-- inactivity at 150 days).

alter table public.staff_notices
  add column if not exists href text not null default '';

create table if not exists public.permits (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  job_id uuid not null references public.jobs (id) on delete cascade,
  number text not null,
  permit_type text not null,
  status text not null default 'requested',
  jurisdiction text not null default '',
  needed_by date,
  notes text not null default '',
  assignee_staff_id uuid references public.team_members (id) on delete set null,
  requested_by uuid references public.team_members (id) on delete set null,
  requested_by_name text not null default '',
  permit_number text not null default '',
  issued_on date,
  expires_on date,
  fee_amount numeric(14, 2),
  permit_pdf_name text not null default '',
  permit_pdf_path text not null default '',
  permit_pdf_url text not null default '',
  final_document_name text not null default '',
  final_document_path text not null default '',
  final_document_url text not null default '',
  attachments jsonb not null default '[]'::jsonb,
  deny_reason text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint permits_type_check check (permit_type in ('reroof', 'repair', 'new_construction', 'other')),
  constraint permits_status_check check (
    status in (
      'requested',
      'submitted',
      'issued',
      'inspection_scheduled',
      'inspection_passed',
      'inspection_failed',
      'closed',
      'denied',
      'cancelled',
      'expired'
    )
  ),
  constraint permits_company_number_key unique (company_id, number)
);

create index if not exists permits_company_status_idx on public.permits (company_id, status);
create index if not exists permits_job_id_idx on public.permits (job_id);
create index if not exists permits_expires_on_idx on public.permits (expires_on);

create table if not exists public.permit_inspections (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  permit_id uuid not null references public.permits (id) on delete cascade,
  inspected_on date not null,
  inspection_type text not null,
  result text not null,
  notes text not null default '',
  created_by uuid references public.team_members (id) on delete set null,
  created_by_name text not null default '',
  created_at timestamptz not null default now(),
  constraint permit_inspections_result_check check (result in ('scheduled', 'passed', 'failed'))
);

create index if not exists permit_inspections_permit_idx
  on public.permit_inspections (permit_id, inspected_on desc);

create table if not exists public.permit_events (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  permit_id uuid not null references public.permits (id) on delete cascade,
  job_id uuid,
  kind text not null,
  from_status text not null default '',
  to_status text not null default '',
  body text not null default '',
  actor_staff_id uuid,
  actor_name text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists permit_events_permit_idx on public.permit_events (permit_id, created_at desc);

create table if not exists public.permit_notification_settings (
  company_id uuid primary key references public.companies (id) on delete cascade,
  request_roles text[] not null default array['company_admin', 'accountant']::text[],
  request_staff_ids uuid[] not null default '{}'::uuid[],
  fee_roles text[] not null default array['accountant']::text[],
  fee_staff_ids uuid[] not null default '{}'::uuid[],
  updated_at timestamptz not null default now()
);

create table if not exists public.permit_deliveries (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  permit_id uuid not null references public.permits (id) on delete cascade,
  staff_id uuid not null references public.team_members (id) on delete cascade,
  channel text not null,
  kind text not null,
  dedupe_key text not null,
  subject text not null default '',
  body text not null default '',
  href text not null default '',
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  constraint permit_deliveries_channel_check check (channel in ('email', 'in_app')),
  constraint permit_deliveries_dedupe_key unique (dedupe_key)
);

create index if not exists permit_deliveries_permit_idx on public.permit_deliveries (permit_id, kind);

create or replace function public.permit_closeout_block_message(p_job uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  with open_permits as (
    select number, status, id
    from public.permits
    where job_id = p_job
      and status not in ('closed', 'cancelled', 'denied')
    order by number
  )
  select case
    when count(*) = 0 then null
    else
      'This job still has open permits. Close, cancel, or deny them before completing the job: '
      || string_agg(
        coalesce(nullif(number, ''), 'Permit')
        || ' ('
        || status
        || ') /permits?permit='
        || id::text,
        ', '
      )
  end
  from open_permits;
$$;

alter function public.permit_closeout_block_message(uuid) owner to postgres;
revoke all on function public.permit_closeout_block_message(uuid) from public;
grant execute on function public.permit_closeout_block_message(uuid) to authenticated;

create or replace function public.permits_block_job_closeout()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  msg text;
  job_id uuid;
begin
  if tg_table_name = 'jobs' then
    if new.status is distinct from 'complete' then
      return new;
    end if;
    if tg_op = 'UPDATE' and old.status = 'complete' then
      return new;
    end if;
    job_id := new.id;
  elsif tg_table_name = 'commission_closeouts' then
    if new.status not in ('submitted', 'released', 'payout') then
      return new;
    end if;
    if tg_op = 'UPDATE' and old.status is not distinct from new.status then
      return new;
    end if;
    job_id := new.job_id;
  else
    return new;
  end if;

  msg := public.permit_closeout_block_message(job_id);
  if msg is not null then
    raise exception '%', msg using errcode = 'P0001';
  end if;
  return new;
end;
$$;

drop trigger if exists permits_block_job_complete on public.jobs;
create trigger permits_block_job_complete
  before insert or update of status on public.jobs
  for each row execute function public.permits_block_job_closeout();

drop trigger if exists permits_block_closeout on public.commission_closeouts;
create trigger permits_block_closeout
  before insert or update of status on public.commission_closeouts
  for each row execute function public.permits_block_job_closeout();

create or replace function public.permits_validate()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  final_result text;
  missing text := '';
begin
  if not exists (
    select 1 from public.jobs
    where id = new.job_id and company_id = new.company_id
  ) then
    raise exception 'That job is not in this company.';
  end if;

  if new.assignee_staff_id is not null and not exists (
    select 1 from public.team_members
    where id = new.assignee_staff_id and company_id = new.company_id
  ) then
    raise exception 'Choose an assignee in this company.';
  end if;

  if tg_op = 'UPDATE'
    and old.status in ('closed', 'denied', 'cancelled', 'expired')
    and new.status is distinct from old.status then
    raise exception 'This permit is % and its status cannot change.', old.status;
  end if;

  if tg_op = 'INSERT' and new.status is distinct from 'requested' then
    raise exception 'A new permit starts as Requested.';
  end if;

  if new.status in ('issued', 'inspection_scheduled', 'inspection_passed', 'inspection_failed', 'closed') then
    if nullif(btrim(new.permit_number), '') is null then
      missing := missing || 'permit number, ';
    end if;
    if new.issued_on is null then
      missing := missing || 'issue date, ';
    end if;
    if new.expires_on is null then
      missing := missing || 'expiration date, ';
    end if;
    if new.fee_amount is null or new.fee_amount < 0 then
      missing := missing || 'fee amount, ';
    end if;
    if new.permit_pdf_path !~* '\.pdf$' then
      missing := missing || 'the permit PDF, ';
    end if;
    if missing <> '' then
      raise exception 'Moving to % requires %.', new.status, left(missing, length(missing) - 2);
    end if;
  end if;

  if new.status = 'closed' then
    select result into final_result
    from public.permit_inspections
    where permit_id = new.id
      and inspection_type ~* '(^|[^[:alnum:]])final([^[:alnum:]]|$)'
    order by inspected_on desc, created_at desc
    limit 1;
    if final_result is distinct from 'passed' or nullif(btrim(new.final_document_path), '') is null then
      raise exception 'A permit can be closed only after a passed final inspection and a final document attached.';
    end if;
  end if;

  if new.status = 'expired' then
    if new.expires_on is null or new.expires_on >= (timezone('utc', now()))::date then
      raise exception 'A permit is marked Expired only after its expiration date.';
    end if;
  end if;

  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists permits_validate on public.permits;
create trigger permits_validate
  before insert or update on public.permits
  for each row execute function public.permits_validate();

create or replace function public.permits_audit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  actor_name text := 'Permits';
  actor_staff uuid;
  body text;
begin
  if tg_op = 'UPDATE' and old.status is not distinct from new.status then
    return new;
  end if;

  select coalesce(nullif(btrim(p.full_name), ''), 'Permits'), p.staff_id
    into actor_name, actor_staff
  from public.profiles p
  where p.id = auth.uid();

  actor_name := coalesce(actor_name, 'Permits');
  if tg_op = 'INSERT' then
    body := 'Requested permit ' || new.number || '.';
  else
    body := 'Permit ' || new.number || ' moved from ' || old.status || ' to ' || new.status || '.';
  end if;

  insert into public.permit_events (
    company_id, permit_id, job_id, kind, from_status, to_status, body, actor_staff_id, actor_name
  ) values (
    new.company_id,
    new.id,
    new.job_id,
    case when tg_op = 'INSERT' then 'created' else 'status' end,
    case when tg_op = 'INSERT' then '' else old.status end,
    new.status,
    body,
    actor_staff,
    actor_name
  );

  insert into public.activities (company_id, entity_type, entity_id, type, body, author, author_staff_id)
  values (
    new.company_id,
    'job',
    new.job_id,
    'audit',
    body,
    actor_name,
    actor_staff::text
  );

  return new;
end;
$$;

drop trigger if exists permits_audit on public.permits;
create trigger permits_audit
  after insert or update of status on public.permits
  for each row execute function public.permits_audit();

create or replace function public.permit_inspections_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (
    select 1 from public.permits
    where id = new.permit_id and company_id = new.company_id
  ) then
    raise exception 'That permit is not in this company.';
  end if;
  return new;
end;
$$;

drop trigger if exists permit_inspections_guard on public.permit_inspections;
create trigger permit_inspections_guard
  before insert or update on public.permit_inspections
  for each row execute function public.permit_inspections_guard();

create or replace function public.permit_settings_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null or not exists (
    select 1
    from public.profiles p
    left join public.team_members tm on tm.id = p.staff_id
    where p.id = auth.uid()
      and p.company_id = new.company_id
      and (p.role = 'company_admin' or tm.role = 'company_admin')
      and coalesce(tm.locked, false) = false
  ) then
    raise exception 'A company admin updates permit notifications.';
  end if;

  new.request_roles := coalesce((
    select array_agg(distinct role_name)
    from unnest(coalesce(new.request_roles, array[]::text[])) as role_name
    where role_name in ('company_admin', 'accountant')
  ), array[]::text[]);
  new.fee_roles := coalesce((
    select array_agg(distinct role_name)
    from unnest(coalesce(new.fee_roles, array[]::text[])) as role_name
    where role_name in ('company_admin', 'accountant')
  ), array[]::text[]);

  if exists (
    select 1
    from unnest(coalesce(new.request_staff_ids, array[]::uuid[]) || coalesce(new.fee_staff_ids, array[]::uuid[])) as sid
    where not exists (
      select 1 from public.team_members tm
      where tm.id = sid and tm.company_id = new.company_id
    )
  ) then
    raise exception 'Permit notification recipients must be people in this company.';
  end if;

  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists permit_settings_guard on public.permit_notification_settings;
create trigger permit_settings_guard
  before insert or update on public.permit_notification_settings
  for each row execute function public.permit_settings_guard();

create or replace function public.permit_deliveries_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.channel not in ('email', 'in_app') then
    raise exception 'Permit notices are in-app and email only.';
  end if;
  if not exists (
    select 1 from public.team_members tm
    where tm.id = new.staff_id
      and tm.company_id = new.company_id
      and coalesce(tm.locked, false) = false
  ) then
    raise exception 'Permit notices go to people in this company.';
  end if;
  if new.permit_id is not null and not exists (
    select 1 from public.permits p
    where p.id = new.permit_id and p.company_id = new.company_id
  ) then
    raise exception 'That permit is not in this company.';
  end if;
  if coalesce(new.href, '') !~ '^/permits' then
    new.href := '/permits?permit=' || new.permit_id::text;
  end if;
  return new;
end;
$$;

drop trigger if exists permit_deliveries_guard on public.permit_deliveries;
create trigger permit_deliveries_guard
  before insert or update on public.permit_deliveries
  for each row execute function public.permit_deliveries_guard();

create or replace function public.leave_staff_notice(
  p_company uuid,
  p_profile uuid,
  p_kind text,
  p_body text,
  p_href text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null or public.current_company_id() is distinct from p_company then
    raise exception 'Not your company.';
  end if;
  if p_profile is null or nullif(btrim(coalesce(p_body, '')), '') is null then
    return;
  end if;
  if not exists (
    select 1 from public.profiles
    where id = p_profile and company_id = p_company
  ) then
    raise exception 'That person is not in this company.';
  end if;
  insert into public.staff_notices (company_id, profile_id, kind, body, href)
  values (
    p_company,
    p_profile,
    coalesce(nullif(btrim(p_kind), ''), 'permit'),
    left(btrim(p_body), 500),
    case when coalesce(p_href, '') ~ '^/' then left(p_href, 300) else '' end
  );
end;
$$;

alter function public.leave_staff_notice(uuid, uuid, text, text, text) owner to postgres;
revoke all on function public.leave_staff_notice(uuid, uuid, text, text, text) from public;
grant execute on function public.leave_staff_notice(uuid, uuid, text, text, text) to authenticated;

create or replace function public.permit_sweep_context()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'today', to_char((timezone('utc', now()))::date, 'YYYY-MM-DD'),
    'companies', coalesce((
      select jsonb_agg(company_row)
      from (
        select jsonb_build_object(
          'companyId', c.id,
          'companyName', c.name,
          'companyEmail', coalesce(c.email, ''),
          'settings', jsonb_build_object(
            'requestRoles', coalesce(s.request_roles, array['company_admin', 'accountant']::text[]),
            'requestStaffIds', coalesce(s.request_staff_ids, array[]::uuid[]),
            'feeRoles', coalesce(s.fee_roles, array['accountant']::text[]),
            'feeStaffIds', coalesce(s.fee_staff_ids, array[]::uuid[])
          ),
          'staff', coalesce((
            select jsonb_agg(jsonb_build_object(
              'id', tm.id,
              'name', tm.name,
              'role', tm.role,
              'title', tm.title,
              'email', tm.email,
              'profileId', pr.id,
              'locked', coalesce(tm.locked, false)
            ))
            from public.team_members tm
            left join lateral (
              select p.id
              from public.profiles p
              where p.staff_id = tm.id and p.company_id = tm.company_id
              limit 1
            ) pr on true
            where tm.company_id = c.id
          ), '[]'::jsonb),
          'permits', coalesce((
            select jsonb_agg(jsonb_build_object(
              'id', p.id,
              'companyId', p.company_id,
              'jobId', p.job_id,
              'jobCode', coalesce(j.code, ''),
              'jobName', coalesce(j.name, ''),
              'number', p.number,
              'status', p.status,
              'jurisdiction', p.jurisdiction,
              'assigneeStaffId', p.assignee_staff_id,
              'expiresOn', p.expires_on,
              'issuedOn', p.issued_on,
              'requestedAt', p.created_at,
              'lastInspectionOn', (
                select max(i.inspected_on)
                from public.permit_inspections i
                where i.permit_id = p.id
              ),
              'sentKinds', coalesce((
                select jsonb_agg(distinct d.kind)
                from public.permit_deliveries d
                where d.permit_id = p.id
                  and (d.kind ~ '^expire_[0-9]+$' or d.kind ~ '^inactivity_')
              ), '[]'::jsonb)
            ))
            from public.permits p
            join public.jobs j on j.id = p.job_id
            where p.company_id = c.id
              and p.status not in ('closed', 'cancelled', 'denied', 'expired')
          ), '[]'::jsonb)
        ) as company_row
        from public.companies c
        left join public.permit_notification_settings s on s.company_id = c.id
        where exists (
          select 1 from public.permits p
          where p.company_id = c.id
            and p.status not in ('closed', 'cancelled', 'denied', 'expired')
        )
      ) rows
    ), '[]'::jsonb)
  );
$$;

alter function public.permit_sweep_context() owner to postgres;
revoke all on function public.permit_sweep_context() from public;
grant execute on function public.permit_sweep_context() to anon, authenticated;

create or replace function public.permit_commit_sweep(p_plan jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  action jsonb;
  delivery jsonb;
  permit public.permits%rowtype;
  today date;
  kind text;
  lead int;
  days_left int;
  staff public.team_members%rowtype;
  profile_id uuid;
  inserted uuid;
  emails jsonb := '[]'::jsonb;
  -- Keep in sync with PERMIT_THRESHOLDS.inactivityDays in src/lib/permits.ts.
  v_inactive constant int := 150;
  delivery_kind text;
  channel text;
begin
  if p_plan is null or jsonb_typeof(p_plan) <> 'object' then
    return jsonb_build_object('emails', '[]'::jsonb);
  end if;
  today := coalesce((p_plan->>'today')::date, (timezone('utc', now()))::date);

  for action in
    select value from jsonb_array_elements(coalesce(p_plan->'actions', '[]'::jsonb))
  loop
    begin
      select * into permit from public.permits where id = (action->>'permitId')::uuid;
    exception when invalid_text_representation then
      continue;
    end;
    if not found then
      continue;
    end if;
    if permit.status in ('closed', 'cancelled', 'denied') then
      continue;
    end if;

    kind := coalesce(action->>'kind', '');
    if action->>'type' = 'expire' then
      if permit.status = 'expired' then
        continue;
      end if;
      if permit.expires_on is null or permit.expires_on >= today then
        continue;
      end if;
    elsif action->>'type' = 'remind' then
      if kind !~ '^expire_(30|14|7|1)$' then
        continue;
      end if;
      lead := substring(kind from 8)::int;
      if permit.expires_on is null then
        continue;
      end if;
      days_left := (permit.expires_on - today);
      if days_left < 0 or days_left > lead then
        continue;
      end if;
      if exists (
        select 1 from public.permit_deliveries d
        where d.permit_id = permit.id
          and d.kind ~ '^expire_[0-9]+$'
          and substring(d.kind from 8)::int <= lead
      ) then
        continue;
      end if;
    elsif action->>'type' = 'inactivity' then
      if kind !~ '^inactivity_[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
        continue;
      end if;
      if substring(kind from 13)::date > (today - v_inactive) then
        continue;
      end if;
      if exists (
        select 1 from public.permit_deliveries d
        where d.permit_id = permit.id and d.kind = kind
      ) then
        continue;
      end if;
    else
      continue;
    end if;

    for delivery in
      select value from jsonb_array_elements(coalesce(action->'deliveries', '[]'::jsonb))
    loop
      channel := delivery->>'channel';
      if channel not in ('email', 'in_app') then
        continue;
      end if;
      delivery_kind := coalesce(nullif(delivery->>'kind', ''), kind);
      begin
        select * into staff
        from public.team_members
        where id = (delivery->>'staffId')::uuid
          and company_id = permit.company_id
          and coalesce(locked, false) = false;
      exception when invalid_text_representation then
        continue;
      end;
      if not found then
        continue;
      end if;

      inserted := null;
      insert into public.permit_deliveries (
        company_id, permit_id, staff_id, channel, kind, dedupe_key, subject, body, href, sent_at
      ) values (
        permit.company_id,
        permit.id,
        staff.id,
        channel,
        delivery_kind,
        permit.id::text || ':' || delivery_kind || ':' || staff.id::text || ':' || channel,
        left(coalesce(delivery->>'subject', ''), 200),
        left(coalesce(delivery->>'body', ''), 2000),
        '/permits?permit=' || permit.id::text,
        now()
      )
      on conflict (dedupe_key) do nothing
      returning id into inserted;

      if inserted is null then
        continue;
      end if;

      if channel = 'in_app' then
        select p.id into profile_id
        from public.profiles p
        where p.staff_id = staff.id and p.company_id = permit.company_id
        limit 1;
        if profile_id is not null then
          insert into public.staff_notices (company_id, profile_id, kind, body, href)
          values (
            permit.company_id,
            profile_id,
            'permit',
            left(coalesce(delivery->>'body', ''), 500),
            '/permits?permit=' || permit.id::text
          );
        end if;
      elsif nullif(btrim(staff.email), '') is not null and position('@' in staff.email) > 1 then
        emails := emails || jsonb_build_array(jsonb_build_object(
          'id', inserted,
          'to', btrim(staff.email),
          'subject', left(coalesce(delivery->>'subject', ''), 200),
          'body', left(coalesce(delivery->>'body', ''), 2000),
          'href', '/permits?permit=' || permit.id::text,
          'staffId', staff.id
        ));
      end if;
    end loop;

    if action->>'type' = 'expire' and permit.status is distinct from 'expired' then
      update public.permits
      set status = 'expired', updated_at = now()
      where id = permit.id
        and status is distinct from 'expired';
    end if;
  end loop;

  return jsonb_build_object('emails', emails);
end;
$$;

alter function public.permit_commit_sweep(jsonb) owner to postgres;
revoke all on function public.permit_commit_sweep(jsonb) from public;
grant execute on function public.permit_commit_sweep(jsonb) to anon, authenticated;

alter table public.permits enable row level security;
alter table public.permit_inspections enable row level security;
alter table public.permit_events enable row level security;
alter table public.permit_notification_settings enable row level security;
alter table public.permit_deliveries enable row level security;

drop policy if exists "company isolation" on public.permits;
create policy "company isolation" on public.permits
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

drop policy if exists "company isolation" on public.permit_inspections;
create policy "company isolation" on public.permit_inspections
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

drop policy if exists "company isolation" on public.permit_events;
create policy "company isolation" on public.permit_events
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

drop policy if exists "company isolation" on public.permit_notification_settings;
create policy "company isolation" on public.permit_notification_settings
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

drop policy if exists "company isolation" on public.permit_deliveries;
create policy "company isolation" on public.permit_deliveries
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

grant select, insert, update, delete on table public.permits to authenticated;
grant select, insert, update, delete on table public.permit_inspections to authenticated;
grant select, insert, update, delete on table public.permit_events to authenticated;
grant select, insert, update, delete on table public.permit_notification_settings to authenticated;
grant select, insert, update, delete on table public.permit_deliveries to authenticated;

do $$
begin
  execute 'alter publication supabase_realtime add table public.permits';
exception
  when duplicate_object then null;
  when undefined_object then null;
end $$;

notify pgrst, 'reload schema';
