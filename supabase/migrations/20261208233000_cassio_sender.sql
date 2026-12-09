-- Cassio matches the phone that is texting to the phone on a profile
-- in this company, then uses that person's book and permissions.

alter table public.cassio_pending_actions
  add column if not exists actor_staff_id uuid;

update public.cassio_pending_actions
   set actor_staff_id = staff_id
 where actor_staff_id is null;

alter table public.cassio_pending_actions
  alter column actor_staff_id set not null;

alter table public.cassio_pending_actions
  drop constraint if exists cassio_pending_actions_pkey;

alter table public.cassio_pending_actions
  add constraint cassio_pending_actions_pkey primary key (staff_id, actor_staff_id);

alter table public.cassio_pending_actions
  drop constraint if exists cassio_pending_actions_actor_fkey;

alter table public.cassio_pending_actions
  add constraint cassio_pending_actions_actor_fkey
  foreign key (actor_staff_id) references public.team_members (id) on delete cascade;

create or replace function public.cassio_phone_key(p_phone text)
returns text
language sql
immutable
as $$
  select case
    when length(digits) >= 10 then right(digits, 10)
    else ''
  end
  from (
    select regexp_replace(coalesce(p_phone, ''), '\D', '', 'g') as digits
  ) cleaned;
$$;

create or replace function public.cassio_company_scope(p_staff uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.team_members m
    where m.id = p_staff
      and not m.locked
      and not m.restricted
      and m.role in ('company_admin', 'director', 'accountant')
  );
$$;

create or replace function public.cassio_access_scope(p_staff uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select case
    when m.locked then 'none'
    when m.restricted then 'own'
    when m.role in ('company_admin', 'director', 'accountant') then 'company'
    when m.role in ('team_lead', 'team_admin') and m.team_id is not null then 'team'
    when m.role = 'business_development' then 'bd'
    else 'own'
  end
  from public.team_members m
  where m.id = p_staff;
$$;

create or replace function public.cassio_shares_team(p_staff uuid, p_other uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.team_members viewer
    join public.team_members other
      on other.company_id = viewer.company_id
     and other.team_id = viewer.team_id
    where viewer.id = p_staff
      and other.id = p_other
      and viewer.team_id is not null
      and not viewer.locked
      and not viewer.restricted
      and viewer.role in ('team_lead', 'team_admin')
  );
$$;

create or replace function public.cassio_member_on_job(p_member public.team_members, p_job public.jobs)
returns boolean
language plpgsql
stable
as $$
begin
  if p_job.owner_staff_id = p_member.id then
    return true;
  end if;
  if p_member.name <> '' and lower(p_job.project_manager) = lower(p_member.name) then
    return true;
  end if;
  if p_member.name <> '' and lower(p_job.superintendent) = lower(p_member.name) then
    return true;
  end if;
  if p_member.id::text = any (coalesce(p_job.assigned, array[]::text[])) then
    return true;
  end if;
  if p_member.name <> '' and exists (
    select 1
    from unnest(coalesce(p_job.assigned, array[]::text[])) as assigned_value
    where lower(assigned_value) = lower(p_member.name)
  ) then
    return true;
  end if;
  return false;
end;
$$;

create or replace function public.cassio_can_see_job(
  p_staff uuid,
  p_role text,
  p_seat text,
  p_job_id uuid
)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_member public.team_members%rowtype;
  v_job public.jobs%rowtype;
  v_scope text;
  v_teammate public.team_members%rowtype;
begin
  select * into v_member from public.team_members where id = p_staff;
  if not found or v_member.locked then
    return false;
  end if;
  select * into v_job from public.jobs where id = p_job_id and deleted_at is null;
  if not found or v_job.company_id is distinct from v_member.company_id then
    return false;
  end if;
  v_scope := coalesce(public.cassio_access_scope(p_staff), 'none');
  if v_scope = 'company' then
    return true;
  end if;
  if v_scope = 'team' then
    for v_teammate in
      select *
      from public.team_members teammate
      where teammate.company_id = v_member.company_id
        and teammate.team_id = v_member.team_id
        and not teammate.locked
    loop
      if public.cassio_member_on_job(v_teammate, v_job) then
        return true;
      end if;
    end loop;
    return false;
  end if;
  if public.cassio_member_on_job(v_member, v_job) then
    return true;
  end if;
  if v_scope = 'bd' and v_job.opportunity_id is not null then
    return exists (
      select 1
      from public.opportunities o
      where o.id = v_job.opportunity_id
        and o.company_id = v_member.company_id
        and (
          o.owner_staff_id = v_member.id
          or o.originator_staff_id = v_member.id
          or exists (
            select 1
            from public.contacts ct
            where ct.id = o.referral_contact_id
              and ct.is_referral_partner
              and ct.owner_staff_id = v_member.id
          )
        )
    );
  end if;
  return false;
end;
$$;

create or replace function public.cassio_can_see_lead(p_staff uuid, p_opportunity uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_member public.team_members%rowtype;
  v_opportunity public.opportunities%rowtype;
  v_scope text;
begin
  select * into v_member from public.team_members where id = p_staff;
  if not found or v_member.locked then
    return false;
  end if;
  select * into v_opportunity from public.opportunities where id = p_opportunity;
  if not found or v_opportunity.company_id is distinct from v_member.company_id then
    return false;
  end if;
  v_scope := coalesce(public.cassio_access_scope(p_staff), 'none');
  if v_scope = 'company' then
    return true;
  end if;
  if v_opportunity.owner_staff_id = v_member.id or v_opportunity.originator_staff_id = v_member.id then
    return true;
  end if;
  if v_scope = 'team' and (
    public.cassio_shares_team(p_staff, v_opportunity.owner_staff_id)
    or public.cassio_shares_team(p_staff, v_opportunity.originator_staff_id)
    or exists (
      select 1
      from public.team_members teammate
      where teammate.company_id = v_member.company_id
        and teammate.team_id = v_member.team_id
        and teammate.name <> ''
        and lower(teammate.name) = lower(v_opportunity.estimator)
    )
  ) then
    return true;
  end if;
  if exists (
    select 1
    from public.jobs j
    where j.opportunity_id = v_opportunity.id
      and j.deleted_at is null
      and public.cassio_can_see_job(p_staff, v_member.role::text, v_member.name, j.id)
  ) then
    return true;
  end if;
  if v_scope = 'bd' and exists (
    select 1
    from public.contacts ct
    where ct.id = v_opportunity.referral_contact_id
      and ct.is_referral_partner
      and ct.owner_staff_id = v_member.id
  ) then
    return true;
  end if;
  return false;
end;
$$;

create or replace function public.cassio_acting_member(p_token text, p_phone text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_line uuid;
  v_company uuid;
  v_key text;
  v_locked integer;
  v_open integer;
  v_member public.team_members%rowtype;
begin
  if length(trim(coalesce(p_token, ''))) < 32 then
    return jsonb_build_object('ok', false, 'error', 'This number is not connected to a Truss book.');
  end if;
  select l.staff_id, l.company_id
    into v_line, v_company
  from public.cassio_line_secrets s
  join public.cassio_lines l on l.staff_id = s.staff_id
  where s.mcp_token = trim(p_token)
  limit 1;
  if v_line is null then
    return jsonb_build_object('ok', false, 'error', 'This number is not connected to a Truss book.');
  end if;
  v_key := public.cassio_phone_key(p_phone);
  if v_key = '' then
    return jsonb_build_object('ok', false, 'error', 'Truss cannot tell which phone is texting.');
  end if;
  select
    count(*) filter (where m.locked),
    count(*) filter (where not m.locked)
    into v_locked, v_open
  from public.team_members m
  where m.company_id = v_company
    and public.cassio_phone_key(m.phone) = v_key;
  if coalesce(v_open, 0) > 1 then
    return jsonb_build_object('ok', false, 'error', 'More than one profile uses that phone.');
  end if;
  if coalesce(v_open, 0) = 0 then
    if coalesce(v_locked, 0) > 0 then
      return jsonb_build_object('ok', false, 'error', 'That profile is locked.');
    end if;
    return jsonb_build_object('ok', false, 'error', 'That phone is not on a Truss profile.');
  end if;
  select * into v_member
  from public.team_members m
  where m.company_id = v_company
    and not m.locked
    and public.cassio_phone_key(m.phone) = v_key
  limit 1;
  return jsonb_build_object(
    'ok', true,
    'staffId', v_member.id,
    'companyId', v_member.company_id,
    'role', v_member.role::text,
    'name', coalesce(v_member.name, ''),
    'timeZone', coalesce(nullif(trim(v_member.time_zone), ''), 'America/Chicago'),
    'lineStaffId', v_line,
    'canMoney', v_member.role::text is distinct from 'business_development',
    'scope', coalesce(public.cassio_access_scope(v_member.id), 'own')
  );
end;
$$;

drop function if exists public.cassio_estimate_activity(text, text);
drop function if exists public.cassio_recent_updates(text);
drop function if exists public.cassio_book_rows(text);
drop function if exists public.cassio_visible_client(text, text);
drop function if exists public.cassio_visible_job(text, text);
drop function if exists public.cassio_lead_status(text, text);
drop function if exists public.cassio_job_notes(text, text);
drop function if exists public.cassio_draft_estimate(text, text, text, numeric);
drop function if exists public.cassio_crm_read(text, text, text, text);
drop function if exists public.cassio_action_remember(text, text, jsonb, text);
drop function if exists public.cassio_action_commit(text, text);

create or replace function public.cassio_book_rows(p_token text,
  p_phone text default ''
)
returns table (
  seat_name text,
  contact_name text,
  second_name text,
  estimate_number text,
  estimate_name text,
  estimate_status text,
  sent_at timestamptz,
  job_code text,
  address text,
  opens integer,
  last_opened_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_actor jsonb;
  v_line uuid;
  v_zone text;
  v_staff uuid;
  v_company uuid;
  v_role text;
  v_seat text;
  v_admin boolean;
begin
  if length(trim(coalesce(p_token, ''))) < 32 then
    return;
  end if;

    v_actor := public.cassio_acting_member(trim(coalesce(p_token, '')), coalesce(p_phone, ''));
  if coalesce(v_actor->>'ok', '') <> 'true' then
    return;
  end if;
  v_staff := nullif(v_actor->>'staffId', '')::uuid;
  v_company := nullif(v_actor->>'companyId', '')::uuid;
  v_role := coalesce(v_actor->>'role', '');
  v_seat := coalesce(v_actor->>'name', '');
  v_line := nullif(v_actor->>'lineStaffId', '')::uuid;

  v_admin := public.cassio_company_scope(v_staff);

  return query
  select
    v_seat,
    coalesce(c.name, ''),
    coalesce(c2.name, ''),
    e.number,
    e.name,
    e.status::text,
    e.sent_at,
    coalesce(j.code, ''),
    trim(both ' ' from concat_ws(', ',
      nullif(trim(coalesce(nullif(e.street, ''), j.street, '')), ''),
      nullif(trim(concat_ws(' ',
        coalesce(nullif(e.city, ''), j.city, ''),
        coalesce(nullif(e.state, ''), j.state, '')
      )), ''),
      nullif(trim(coalesce(nullif(e.postal_code, ''), j.postal_code, '')), '')
    )),
    coalesce(opened.opens, 0),
    opened.last_opened_at
  from public.estimates e
  left join public.contacts c on c.id = e.contact_id
  left join public.contacts c2 on c2.id = e.second_contact_id
  left join public.jobs j on j.id = e.job_id and j.deleted_at is null
  left join public.opportunities o on o.id = e.opportunity_id
  left join lateral (
    select count(*)::integer as opens, max(ev.created_at) as last_opened_at
    from public.estimate_signature_events ev
    where ev.estimate_id = e.id
      and ev.kind = 'opened'
  ) opened on true
  where e.company_id = v_company
    and e.archived_at is null
    and (
      public.cassio_company_scope(v_staff)
      or (j.id is not null and public.cassio_can_see_job(v_staff, v_role, v_seat, j.id))
      or o.owner_staff_id = v_staff
      or o.originator_staff_id = v_staff
    );
end;
$$;

create or replace function public.cassio_estimate_activity(p_token text, p_query text,
  p_phone text default ''
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_actor jsonb;
  v_line uuid;
  v_zone text;
  v_staff uuid;
  v_company uuid;
  v_role text;
  v_query text;
  v_seat text;
  v_matches jsonb;
begin
    v_actor := public.cassio_acting_member(trim(coalesce(p_token, '')), coalesce(p_phone, ''));
  if coalesce(v_actor->>'ok', '') <> 'true' then
    return jsonb_build_object('ok', false, 'error', coalesce(v_actor->>'error', 'That phone is not on a Truss profile.'));
  end if;
  v_staff := nullif(v_actor->>'staffId', '')::uuid;
  v_company := nullif(v_actor->>'companyId', '')::uuid;
  v_role := coalesce(v_actor->>'role', '');
  v_seat := coalesce(v_actor->>'name', '');
  v_line := nullif(v_actor->>'lineStaffId', '')::uuid;
  v_zone := coalesce(nullif(v_actor->>'timeZone', ''), 'America/Chicago');

  v_query := trim(regexp_replace(coalesce(p_query, ''), '[%_\\]', '', 'g'));
  if length(v_query) < 2 then
    return jsonb_build_object('ok', true, 'seat', '', 'matches', '[]'::jsonb);
  end if;

  select r.seat_name into v_seat from public.cassio_book_rows(trim(p_token), coalesce(p_phone, '')) r limit 1;

  select coalesce(jsonb_agg(item order by opened_at desc nulls last), '[]'::jsonb)
    into v_matches
  from (
    select jsonb_build_object(
      'contact', case when r.contact_name <> '' then r.contact_name else r.second_name end,
      'estimate', r.estimate_number,
      'name', r.estimate_name,
      'status', r.estimate_status,
      'sentAt', r.sent_at,
      'job', r.job_code,
      'address', r.address,
      'opens', r.opens,
      'lastOpenedAt', r.last_opened_at
    ) as item,
    r.last_opened_at as opened_at
    from public.cassio_book_rows(trim(p_token), coalesce(p_phone, '')) r
    where r.contact_name ilike '%' || v_query || '%'
       or r.second_name ilike '%' || v_query || '%'
       or r.estimate_number ilike '%' || v_query || '%'
       or r.estimate_name ilike '%' || v_query || '%'
       or r.job_code ilike '%' || v_query || '%'
       or r.address ilike '%' || v_query || '%'
    order by r.last_opened_at desc nulls last, r.sent_at desc nulls last
    limit 8
  ) found;

  return jsonb_build_object('ok', true, 'seat', coalesce(v_seat, ''), 'matches', v_matches);
end;
$$;

create or replace function public.cassio_recent_updates(p_token text,
  p_phone text default ''
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_actor jsonb;
  v_line uuid;
  v_zone text;
  v_staff uuid;
  v_company uuid;
  v_role text;
  v_seat text;
  v_matches jsonb;
begin
    v_actor := public.cassio_acting_member(trim(coalesce(p_token, '')), coalesce(p_phone, ''));
  if coalesce(v_actor->>'ok', '') <> 'true' then
    return jsonb_build_object('ok', false, 'error', coalesce(v_actor->>'error', 'That phone is not on a Truss profile.'));
  end if;
  v_staff := nullif(v_actor->>'staffId', '')::uuid;
  v_company := nullif(v_actor->>'companyId', '')::uuid;
  v_role := coalesce(v_actor->>'role', '');
  v_seat := coalesce(v_actor->>'name', '');
  v_line := nullif(v_actor->>'lineStaffId', '')::uuid;
  v_zone := coalesce(nullif(v_actor->>'timeZone', ''), 'America/Chicago');

  select r.seat_name into v_seat from public.cassio_book_rows(trim(p_token), coalesce(p_phone, '')) r limit 1;

  select coalesce(jsonb_agg(item order by opened_at desc), '[]'::jsonb)
    into v_matches
  from (
    select jsonb_build_object(
      'contact', case when r.contact_name <> '' then r.contact_name else r.second_name end,
      'estimate', r.estimate_number,
      'name', r.estimate_name,
      'status', r.estimate_status,
      'sentAt', r.sent_at,
      'job', r.job_code,
      'address', r.address,
      'opens', r.opens,
      'lastOpenedAt', r.last_opened_at
    ) as item,
    r.last_opened_at as opened_at
    from public.cassio_book_rows(trim(p_token), coalesce(p_phone, '')) r
    where r.last_opened_at > now() - interval '14 days'
    order by r.last_opened_at desc
    limit 8
  ) found;

  return jsonb_build_object('ok', true, 'seat', coalesce(v_seat, ''), 'matches', v_matches);
end;
$$;

create or replace function public.cassio_visible_client(p_token text, p_query text,
  p_phone text default ''
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_actor jsonb;
  v_line uuid;
  v_zone text;
  v_staff uuid;
  v_company uuid;
  v_role text;
  v_seat text;
  v_admin boolean;
  v_query text;
  v_count integer;
  v_id uuid;
  v_name text;
  v_job uuid;
  v_code text;
begin
    v_actor := public.cassio_acting_member(trim(coalesce(p_token, '')), coalesce(p_phone, ''));
  if coalesce(v_actor->>'ok', '') <> 'true' then
    return jsonb_build_object('ok', false, 'error', coalesce(v_actor->>'error', 'That phone is not on a Truss profile.'));
  end if;
  v_staff := nullif(v_actor->>'staffId', '')::uuid;
  v_company := nullif(v_actor->>'companyId', '')::uuid;
  v_role := coalesce(v_actor->>'role', '');
  v_seat := coalesce(v_actor->>'name', '');
  v_line := nullif(v_actor->>'lineStaffId', '')::uuid;
  v_zone := coalesce(nullif(v_actor->>'timeZone', ''), 'America/Chicago');
  v_admin := public.cassio_company_scope(v_staff);
  v_query := trim(regexp_replace(coalesce(p_query, ''), '[%_\\]', '', 'g'));
  if length(v_query) < 2 then
    return jsonb_build_object('ok', false, 'error', 'Name the client.');
  end if;

  select count(*) into v_count
  from public.clients c
  where c.company_id = v_company
    and (
      c.name ilike '%' || v_query || '%'
      or exists (
        select 1 from public.contacts ct
        where ct.client_id = c.id and ct.name ilike '%' || v_query || '%'
      )
    )
    and (
      v_admin
      or exists (
        select 1 from public.jobs j
        where j.client_id = c.id
          and j.deleted_at is null
          and public.cassio_can_see_job(v_staff, v_role, v_seat, j.id)
      )
      or exists (
        select 1 from public.opportunities o
        where o.client_id = c.id and public.cassio_can_see_lead(v_staff, o.id)
      )
    );

  if v_count = 0 then
    return jsonb_build_object('ok', false, 'error', 'No client in this book matched.');
  end if;
  if v_count > 1 then
    return jsonb_build_object('ok', false, 'error', 'More than one client matched. Use a fuller name.');
  end if;

  select c.id, c.name into v_id, v_name
  from public.clients c
  where c.company_id = v_company
    and (
      c.name ilike '%' || v_query || '%'
      or exists (
        select 1 from public.contacts ct
        where ct.client_id = c.id and ct.name ilike '%' || v_query || '%'
      )
    )
    and (
      v_admin
      or exists (
        select 1 from public.jobs j
        where j.client_id = c.id
          and j.deleted_at is null
          and public.cassio_can_see_job(v_staff, v_role, v_seat, j.id)
      )
      or exists (
        select 1 from public.opportunities o
        where o.client_id = c.id and public.cassio_can_see_lead(v_staff, o.id)
      )
    )
  limit 1;

  select job_id, job_code into v_job, v_code from public.cassio_open_job(v_company, v_id);

  return jsonb_build_object(
    'ok', true,
    'clientId', v_id,
    'name', v_name,
    'openJobId', v_job,
    'openJobCode', coalesce(v_code, '')
  );
end;
$$;

create or replace function public.cassio_visible_job(p_token text, p_query text,
  p_phone text default ''
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_actor jsonb;
  v_line uuid;
  v_zone text;
  v_staff uuid;
  v_company uuid;
  v_role text;
  v_seat text;
  v_admin boolean;
  v_query text;
  v_count integer;
  v_job public.jobs%rowtype;
  v_contact text;
begin
    v_actor := public.cassio_acting_member(trim(coalesce(p_token, '')), coalesce(p_phone, ''));
  if coalesce(v_actor->>'ok', '') <> 'true' then
    return jsonb_build_object('ok', false, 'error', coalesce(v_actor->>'error', 'That phone is not on a Truss profile.'));
  end if;
  v_staff := nullif(v_actor->>'staffId', '')::uuid;
  v_company := nullif(v_actor->>'companyId', '')::uuid;
  v_role := coalesce(v_actor->>'role', '');
  v_seat := coalesce(v_actor->>'name', '');
  v_line := nullif(v_actor->>'lineStaffId', '')::uuid;
  v_zone := coalesce(nullif(v_actor->>'timeZone', ''), 'America/Chicago');
  v_admin := public.cassio_company_scope(v_staff);
  v_query := trim(regexp_replace(coalesce(p_query, ''), '[%_\\]', '', 'g'));
  if length(v_query) < 2 then
    return jsonb_build_object('ok', false, 'error', 'Name the job.');
  end if;

  select count(*) into v_count
  from public.jobs j
  left join public.contacts ct on ct.id = j.primary_contact_id
  where j.company_id = v_company
    and j.deleted_at is null
    and (
      j.name ilike '%' || v_query || '%'
      or j.code ilike '%' || v_query || '%'
      or coalesce(ct.name, '') ilike '%' || v_query || '%'
    )
    and public.cassio_can_see_job(v_staff, v_role, v_seat, j.id);

  if v_count = 0 then
    return jsonb_build_object('ok', false, 'error', 'No job in this book matched.');
  end if;
  if v_count > 1 then
    return jsonb_build_object('ok', false, 'error', 'More than one job matched. Use the job code.');
  end if;

  select j.* into v_job
  from public.jobs j
  left join public.contacts ct on ct.id = j.primary_contact_id
  where j.company_id = v_company
    and j.deleted_at is null
    and (
      j.name ilike '%' || v_query || '%'
      or j.code ilike '%' || v_query || '%'
      or coalesce(ct.name, '') ilike '%' || v_query || '%'
    )
    and public.cassio_can_see_job(v_staff, v_role, v_seat, j.id)
  limit 1;

  select ct.name into v_contact from public.contacts ct where ct.id = v_job.primary_contact_id;
  return jsonb_build_object(
    'ok', true,
    'jobId', v_job.id,
    'code', v_job.code,
    'name', v_job.name,
    'contact', coalesce(v_contact, ''),
    'clientId', v_job.client_id,
    'opportunityId', v_job.opportunity_id,
    'location', v_job.location
  );
end;
$$;

create or replace function public.cassio_lead_status(p_token text, p_query text,
  p_phone text default ''
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_actor jsonb;
  v_line uuid;
  v_zone text;
  v_staff uuid;
  v_company uuid;
  v_role text;
  v_seat text;
  v_admin boolean;
  v_query text;
  v_count integer;
  v_name text;
  v_stage text;
  v_where text;
begin
    v_actor := public.cassio_acting_member(trim(coalesce(p_token, '')), coalesce(p_phone, ''));
  if coalesce(v_actor->>'ok', '') <> 'true' then
    return jsonb_build_object('ok', false, 'error', coalesce(v_actor->>'error', 'That phone is not on a Truss profile.'));
  end if;
  v_staff := nullif(v_actor->>'staffId', '')::uuid;
  v_company := nullif(v_actor->>'companyId', '')::uuid;
  v_role := coalesce(v_actor->>'role', '');
  v_seat := coalesce(v_actor->>'name', '');
  v_line := nullif(v_actor->>'lineStaffId', '')::uuid;
  v_zone := coalesce(nullif(v_actor->>'timeZone', ''), 'America/Chicago');
  v_admin := public.cassio_company_scope(v_staff);
  v_query := trim(regexp_replace(coalesce(p_query, ''), '[%_\\]', '', 'g'));
  if length(v_query) < 2 then
    return jsonb_build_object('ok', false, 'error', 'Name the lead.');
  end if;

  select count(*) into v_count
  from public.opportunities o
  left join public.contacts ct on ct.id = o.primary_contact_id
  where o.company_id = v_company
    and (
      o.name ilike '%' || v_query || '%'
      or coalesce(ct.name, '') ilike '%' || v_query || '%'
    )
    and public.cassio_can_see_lead(v_staff, o.id);

  if v_count = 0 then
    return jsonb_build_object('ok', false, 'error', 'No lead in this book matched.');
  end if;
  if v_count > 1 then
    return jsonb_build_object('ok', false, 'error', 'More than one lead matched. Use a fuller name.');
  end if;

  select coalesce(nullif(ct.name, ''), o.name), o.stage::text,
         trim(both ' ' from concat_ws(', ',
           nullif(trim(o.street), ''),
           nullif(trim(concat_ws(' ', o.city, o.state)), '')
         ))
    into v_name, v_stage, v_where
  from public.opportunities o
  left join public.contacts ct on ct.id = o.primary_contact_id
  where o.company_id = v_company
    and (
      o.name ilike '%' || v_query || '%'
      or coalesce(ct.name, '') ilike '%' || v_query || '%'
    )
    and public.cassio_can_see_lead(v_staff, o.id)
  limit 1;

  return jsonb_build_object(
    'ok', true,
    'name', v_name,
    'stage', replace(v_stage, '_', ' '),
    'where', coalesce(v_where, '')
  );
end;
$$;

create or replace function public.cassio_job_notes(p_token text, p_query text,
  p_phone text default ''
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_actor jsonb;
  v_line uuid;
  v_zone text;
  v_staff uuid;
  v_company uuid;
  v_role text;
  v_seat text;
  v_admin boolean;
  v_query text;
  v_count integer;
  v_job public.jobs%rowtype;
  v_contact text;
  v_squares numeric;
  v_notes jsonb;
  v_templates jsonb;
  v_gaps jsonb := '[]'::jsonb;
begin
    v_actor := public.cassio_acting_member(trim(coalesce(p_token, '')), coalesce(p_phone, ''));
  if coalesce(v_actor->>'ok', '') <> 'true' then
    return jsonb_build_object('ok', false, 'error', coalesce(v_actor->>'error', 'That phone is not on a Truss profile.'));
  end if;
  v_staff := nullif(v_actor->>'staffId', '')::uuid;
  v_company := nullif(v_actor->>'companyId', '')::uuid;
  v_role := coalesce(v_actor->>'role', '');
  v_seat := coalesce(v_actor->>'name', '');
  v_line := nullif(v_actor->>'lineStaffId', '')::uuid;
  v_zone := coalesce(nullif(v_actor->>'timeZone', ''), 'America/Chicago');
  v_admin := public.cassio_company_scope(v_staff);
  v_query := trim(regexp_replace(coalesce(p_query, ''), '[%_\\]', '', 'g'));
  if length(v_query) < 2 then
    return jsonb_build_object('ok', false, 'error', 'Name the job.');
  end if;

  select count(*) into v_count
  from public.jobs j
  left join public.contacts ct on ct.id = j.primary_contact_id
  where j.company_id = v_company
    and j.deleted_at is null
    and (
      j.name ilike '%' || v_query || '%'
      or j.code ilike '%' || v_query || '%'
      or coalesce(ct.name, '') ilike '%' || v_query || '%'
    )
    and public.cassio_can_see_job(v_staff, v_role, v_seat, j.id);
  if v_count = 0 then
    return jsonb_build_object('ok', false, 'error', 'No job in this book matched.');
  end if;
  if v_count > 1 then
    return jsonb_build_object('ok', false, 'error', 'More than one job matched. Use the job code.');
  end if;

  select j.* into v_job
  from public.jobs j
  left join public.contacts ct on ct.id = j.primary_contact_id
  where j.company_id = v_company
    and j.deleted_at is null
    and (
      j.name ilike '%' || v_query || '%'
      or j.code ilike '%' || v_query || '%'
      or coalesce(ct.name, '') ilike '%' || v_query || '%'
    )
    and public.cassio_can_see_job(v_staff, v_role, v_seat, j.id)
  limit 1;

  select ct.name into v_contact from public.contacts ct where ct.id = v_job.primary_contact_id;

  select e.total_squares into v_squares
  from public.eagleview_orders e
  where e.company_id = v_company
    and e.job_id = v_job.id
    and e.total_squares is not null
    and e.total_squares > 0
  order by e.created_at desc
  limit 1;

  select coalesce(jsonb_agg(jsonb_build_object(
    'type', n.type,
    'body', n.body
  ) order by n.created_at desc), '[]'::jsonb)
    into v_notes
  from (
    select a.type::text as type, a.body, a.created_at
    from public.activities a
    where a.company_id = v_company
      and a.entity_type = 'job'
      and a.entity_id = v_job.id
      and a.type in ('note', 'call', 'text', 'site_walk', 'meeting', 'email')
    order by a.created_at desc
    limit 12
  ) n;

  select coalesce(jsonb_agg(t.name order by t.name), '[]'::jsonb)
    into v_templates
  from public.estimate_templates t
  where t.company_id = v_company;

  if v_squares is null then
    v_gaps := v_gaps || jsonb_build_array('square count');
  end if;
  v_gaps := v_gaps || jsonb_build_array('template name');

  return jsonb_build_object(
    'ok', true,
    'code', coalesce(v_job.code, ''),
    'name', coalesce(v_job.name, ''),
    'contact', coalesce(v_contact, ''),
    'address', trim(both ' ' from concat_ws(', ',
      nullif(trim(v_job.street), ''),
      nullif(trim(concat_ws(' ', v_job.city, v_job.state)), '')
    )),
    'description', coalesce(v_job.description, ''),
    'notes', v_notes,
    'squares', v_squares,
    'templates', v_templates,
    'gaps', v_gaps
  );
end;
$$;

create or replace function public.cassio_draft_estimate(
  p_token text,
  p_query text,
  p_template text,
  p_squares numeric default null
,
  p_phone text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor jsonb;
  v_line uuid;
  v_zone text;
  v_staff uuid;
  v_company uuid;
  v_role text;
  v_seat text;
  v_admin boolean;
  v_query text;
  v_template_query text;
  v_count integer;
  v_job public.jobs%rowtype;
  v_template public.estimate_templates%rowtype;
  v_squares numeric;
  v_seq integer;
  v_number text;
  v_estimate uuid;
  v_tax numeric;
  v_total numeric;
  v_lines jsonb;
  v_try integer;
begin
    v_actor := public.cassio_acting_member(trim(coalesce(p_token, '')), coalesce(p_phone, ''));
  if coalesce(v_actor->>'ok', '') <> 'true' then
    return jsonb_build_object('ok', false, 'error', coalesce(v_actor->>'error', 'That phone is not on a Truss profile.'));
  end if;
  v_staff := nullif(v_actor->>'staffId', '')::uuid;
  v_company := nullif(v_actor->>'companyId', '')::uuid;
  v_role := coalesce(v_actor->>'role', '');
  v_seat := coalesce(v_actor->>'name', '');
  v_line := nullif(v_actor->>'lineStaffId', '')::uuid;
  v_zone := coalesce(nullif(v_actor->>'timeZone', ''), 'America/Chicago');
  if v_role = 'business_development' then
    return jsonb_build_object('ok', false, 'error', 'This seat does not write estimates.');
  end if;
  v_admin := public.cassio_company_scope(v_staff);
  v_query := trim(regexp_replace(coalesce(p_query, ''), '[%_\\]', '', 'g'));
  v_template_query := trim(regexp_replace(coalesce(p_template, ''), '[%_\\]', '', 'g'));
  if length(v_query) < 2 then
    return jsonb_build_object('ok', false, 'error', 'Name the job.');
  end if;
  if length(v_template_query) < 2 then
    return jsonb_build_object('ok', false, 'error', 'Name the estimate template to use.');
  end if;

  select count(*) into v_count
  from public.jobs j
  left join public.contacts ct on ct.id = j.primary_contact_id
  where j.company_id = v_company
    and j.deleted_at is null
    and (
      j.name ilike '%' || v_query || '%'
      or j.code ilike '%' || v_query || '%'
      or coalesce(ct.name, '') ilike '%' || v_query || '%'
    )
    and public.cassio_can_see_job(v_staff, v_role, v_seat, j.id);
  if v_count = 0 then
    return jsonb_build_object('ok', false, 'error', 'No job in this book matched.');
  end if;
  if v_count > 1 then
    return jsonb_build_object('ok', false, 'error', 'More than one job matched. Use the job code.');
  end if;

  select j.* into v_job
  from public.jobs j
  left join public.contacts ct on ct.id = j.primary_contact_id
  where j.company_id = v_company
    and j.deleted_at is null
    and (
      j.name ilike '%' || v_query || '%'
      or j.code ilike '%' || v_query || '%'
      or coalesce(ct.name, '') ilike '%' || v_query || '%'
    )
    and public.cassio_can_see_job(v_staff, v_role, v_seat, j.id)
  limit 1;

  select count(*) into v_count
  from public.estimate_templates t
  where t.company_id = v_company
    and t.name ilike '%' || v_template_query || '%';
  if v_count = 0 then
    return jsonb_build_object('ok', false, 'error', 'No estimate template matched that name.');
  end if;
  if v_count > 1 then
    return jsonb_build_object('ok', false, 'error', 'More than one template matched. Use its full name.');
  end if;
  select t.* into v_template
  from public.estimate_templates t
  where t.company_id = v_company
    and t.name ilike '%' || v_template_query || '%'
  limit 1;

  v_squares := p_squares;
  if v_squares is null or v_squares <= 0 then
    select e.total_squares into v_squares
    from public.eagleview_orders e
    where e.company_id = v_company
      and e.job_id = v_job.id
      and e.total_squares is not null
      and e.total_squares > 0
    order by e.created_at desc
    limit 1;
  end if;
  if v_squares is null or v_squares <= 0 then
    return jsonb_build_object('ok', false, 'error', 'Need a square count before a draft. Ask for it.');
  end if;

  select coalesce(max(substring(e.number from '(\d+)$')::integer), 1000)
    into v_seq
  from public.estimates e
  where e.company_id = v_company
    and e.number ~ '^EST-[0-9]+$';

  v_tax := case
    when coalesce(v_job.market, 'residential') = 'residential' then 0
    else coalesce(v_template.tax_rate, 0)
  end;

  for v_try in 1..5 loop
    v_seq := v_seq + 1;
    v_number := 'EST-' || v_seq::text;
    begin
      insert into public.estimates (
        company_id, number, name, client_id, opportunity_id, job_id, contact_id,
        status, notes, valid_until, street, city, state, postal_code, share_token,
        intro, terms, tax_rate, discount_kind, discount_value, deposit_kind, deposit_value,
        package_mode, selected_package, margin_percent
      )
      values (
        v_company,
        v_number,
        coalesce(nullif(v_job.name, ''), v_template.name),
        v_job.client_id,
        v_job.opportunity_id,
        v_job.id,
        v_job.primary_contact_id,
        'draft',
        coalesce(v_template.notes, ''),
        (current_date + 30),
        coalesce(v_job.street, ''),
        coalesce(v_job.city, ''),
        coalesce(v_job.state, ''),
        coalesce(v_job.postal_code, ''),
        encode(gen_random_bytes(16), 'hex'),
        coalesce(v_template.intro, ''),
        coalesce(v_template.terms, ''),
        v_tax,
        coalesce(nullif(v_template.discount_kind, ''), 'percent'),
        coalesce(v_template.discount_value, 0),
        coalesce(nullif(v_template.deposit_kind, ''), 'percent'),
        coalesce(v_template.deposit_value, 0),
        coalesce(v_template.package_mode, ''),
        coalesce(v_template.selected_package, ''),
        0
      )
      returning id into v_estimate;
      exit;
    exception when unique_violation then
      v_estimate := null;
    end;
  end loop;
  if v_estimate is null then
    return jsonb_build_object('ok', false, 'error', 'Could not number the draft.');
  end if;

  insert into public.estimate_lines (
    company_id, estimate_id, catalog_item_id, title, description, quantity, unit, unit_cost,
    sort_order, group_name, optional, selected, taxable, quantity_formula, measurement_key,
    coverage_amount, coverage_unit, package
  )
  select
    v_company,
    v_estimate,
    l.catalog_item_id,
    coalesce(l.title, ''),
    coalesce(l.description, ''),
    case
      when lower(coalesce(l.unit, '')) in ('sq', 'square', 'squares')
        or coalesce(l.measurement_key, '') ilike '%square%'
      then v_squares
      else coalesce(l.quantity, 1)
    end,
    coalesce(nullif(l.unit, ''), 'LS'),
    coalesce(l.unit_cost, 0),
    coalesce(l.sort_order, 0),
    coalesce(l.group_name, ''),
    coalesce(l.optional, false),
    coalesce(l.selected, true),
    coalesce(l.taxable, true),
    coalesce(l.quantity_formula, ''),
    coalesce(l.measurement_key, ''),
    coalesce(l.coverage_amount, 0),
    coalesce(l.coverage_unit, ''),
    coalesce(l.package, '')
  from public.estimate_template_lines l
  where l.company_id = v_company
    and l.template_id = v_template.id;

  select coalesce(sum(l.quantity * l.unit_cost), 0)
    into v_total
  from public.estimate_lines l
  where l.estimate_id = v_estimate
    and (l.optional = false or l.selected = true);

  select coalesce(jsonb_agg(jsonb_build_object(
    'title', coalesce(nullif(l.title, ''), nullif(l.description, ''), 'Line'),
    'quantity', l.quantity,
    'unit', l.unit
  ) order by l.sort_order), '[]'::jsonb)
    into v_lines
  from public.estimate_lines l
  where l.estimate_id = v_estimate;

  insert into public.activities (company_id, entity_type, entity_id, type, body, author)
  values (
    v_company,
    'job',
    v_job.id,
    'note',
    'Draft ' || v_number || ' is ready for review.',
    v_seat
  );

  return jsonb_build_object(
    'ok', true,
    'number', v_number,
    'name', coalesce(nullif(v_job.name, ''), v_template.name),
    'code', coalesce(v_job.code, ''),
    'template', v_template.name,
    'squares', v_squares,
    'lines', v_lines,
    'total', v_total,
    'status', 'draft'
  );
end;
$$;

create or replace function public.cassio_crm_read(
  p_token text,
  p_action text,
  p_query text default '',
  p_kind text default 'all'
,
  p_phone text default ''
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_actor jsonb;
  v_line uuid;
  v_staff uuid;
  v_company uuid;
  v_role text;
  v_seat text;
  v_zone text;
  v_today date;
  v_query text;
  v_kind text;
  v_money boolean;
  v_job public.jobs%rowtype;
  v_contact text;
  v_phone text;
  v_stage text;
  v_hits jsonb;
  v_events jsonb;
  v_tasks jsonb;
  v_lines jsonb;
  v_total numeric;
begin
    v_actor := public.cassio_acting_member(trim(coalesce(p_token, '')), coalesce(p_phone, ''));
  if coalesce(v_actor->>'ok', '') <> 'true' then
    return jsonb_build_object('ok', false, 'error', coalesce(v_actor->>'error', 'That phone is not on a Truss profile.'));
  end if;
  v_staff := nullif(v_actor->>'staffId', '')::uuid;
  v_company := nullif(v_actor->>'companyId', '')::uuid;
  v_role := coalesce(v_actor->>'role', '');
  v_seat := coalesce(v_actor->>'name', '');
  v_line := nullif(v_actor->>'lineStaffId', '')::uuid;
  v_zone := coalesce(nullif(v_actor->>'timeZone', ''), 'America/Chicago');
  begin
    perform (now() at time zone v_zone);
  exception when others then
    v_zone := 'America/Chicago';
  end;
  v_today := (now() at time zone v_zone)::date;
  v_money := v_role is distinct from 'business_development';
  v_query := trim(regexp_replace(coalesce(p_query, ''), '[%_\\]', '', 'g'));
  v_kind := lower(trim(coalesce(p_kind, 'all')));

  if p_action = 'search' then
    if length(v_query) < 2 then
      return jsonb_build_object('ok', false, 'error', 'Name who or what to look up.');
    end if;
    select coalesce(jsonb_agg(item), '[]'::jsonb) into v_hits
    from (
      select jsonb_build_object(
        'kind', 'job',
        'code', j.code,
        'name', j.name,
        'address', trim(both ' ' from concat_ws(', ', nullif(trim(j.street), ''), nullif(trim(concat_ws(' ', j.city, j.state)), ''))),
        'column', public.cassio_job_column(j.status::text, o.stage::text, o.id is not null)
      ) as item
      from public.jobs j
      left join public.contacts ct on ct.id = j.primary_contact_id
      left join public.opportunities o on o.id = j.opportunity_id
      where v_kind in ('all', 'job')
        and j.company_id = v_company
        and public.cassio_can_see_job(v_staff, v_role, v_seat, j.id)
        and (
          j.name ilike '%' || v_query || '%'
          or j.code ilike '%' || v_query || '%'
          or coalesce(j.street, '') ilike '%' || v_query || '%'
          or coalesce(ct.name, '') ilike '%' || v_query || '%'
        )
      order by j.created_at desc
      limit 5
    ) jobs;
    v_hits := coalesce(v_hits, '[]'::jsonb);

    v_hits := v_hits || coalesce((
      select jsonb_agg(jsonb_build_object(
        'kind', 'contact',
        'name', ct.name,
        'phone', ct.phone,
        'email', ct.email,
        'title', ct.title
      ))
      from (
        select ct.name, ct.phone, ct.email, ct.title
        from public.contacts ct
        where v_kind in ('all', 'contact')
          and ct.company_id = v_company
          and (
            ct.name ilike '%' || v_query || '%'
            or ct.phone ilike '%' || v_query || '%'
            or ct.email ilike '%' || v_query || '%'
          )
          and (
            public.cassio_company_scope(v_staff)
            or ct.owner_staff_id = v_staff
            or public.cassio_shares_team(v_staff, ct.owner_staff_id)
            or exists (
              select 1 from public.jobs j
              where j.company_id = v_company
                and j.primary_contact_id = ct.id
                and public.cassio_can_see_job(v_staff, v_role, v_seat, j.id)
            )
          )
        order by ct.name
        limit 5
      ) ct
    ), '[]'::jsonb);

    if v_kind in ('all', 'estimate') then
      v_hits := v_hits || coalesce((
        select jsonb_agg(jsonb_build_object(
          'kind', 'estimate',
          'number', found.number,
          'name', found.name,
          'status', found.status,
          'job', found.code,
          'lineTotal', case when v_money then (
            select coalesce(sum(l.quantity * l.unit_cost), 0)
            from public.estimate_lines l
            where l.estimate_id = found.id
              and (not l.optional or l.selected)
          ) else null end
        ))
        from (
          select e.number, e.name, e.status, e.id, j.code
          from public.estimates e
          join public.jobs j on j.id = e.job_id
          where e.company_id = v_company
            and e.archived_at is null
            and public.cassio_can_see_job(v_staff, v_role, v_seat, j.id)
            and (
              e.number ilike '%' || v_query || '%'
              or e.name ilike '%' || v_query || '%'
              or j.code ilike '%' || v_query || '%'
            )
          order by e.created_at desc
          limit 5
        ) found
      ), '[]'::jsonb);
    end if;

    if v_money and v_kind in ('all', 'invoice') then
      v_hits := v_hits || coalesce((
        select jsonb_agg(jsonb_build_object(
          'kind', 'invoice',
          'number', found.number,
          'name', found.name,
          'status', found.status,
          'job', found.code,
          'balance', (
            select coalesce(sum(l.quantity * l.unit_cost), 0)
            from public.invoice_lines l
            where l.invoice_id = found.id
          ) - (
            select coalesce(sum(p.amount), 0)
            from public.payments p
            where p.invoice_id = found.id
          )
        ))
        from (
          select i.id, i.number, i.name, i.status, j.code
          from public.invoices i
          join public.jobs j on j.id = i.job_id
          where i.company_id = v_company
            and i.archived_at is null
            and public.cassio_can_see_job(v_staff, v_role, v_seat, j.id)
            and (
              i.number ilike '%' || v_query || '%'
              or i.name ilike '%' || v_query || '%'
              or j.code ilike '%' || v_query || '%'
            )
          order by i.created_at desc
          limit 5
        ) found
      ), '[]'::jsonb);
    end if;

    return jsonb_build_object('ok', true, 'action', 'search', 'hits', v_hits);
  end if;

  if p_action = 'job' then
    if length(v_query) < 2 then
      return jsonb_build_object('ok', false, 'error', 'Name the job.');
    end if;
    select j.* into v_job
    from public.jobs j
    left join public.contacts ct on ct.id = j.primary_contact_id
    where j.company_id = v_company
      and public.cassio_can_see_job(v_staff, v_role, v_seat, j.id)
      and (
        j.name ilike '%' || v_query || '%'
        or j.code ilike '%' || v_query || '%'
        or coalesce(ct.name, '') ilike '%' || v_query || '%'
      )
    order by case when lower(j.code) = lower(v_query) then 0 else 1 end, j.created_at desc
    limit 1;
    if v_job.id is null then
      return jsonb_build_object('ok', false, 'error', 'No job in this book matched.');
    end if;
    if (
      select count(*) from public.jobs j
      left join public.contacts ct on ct.id = j.primary_contact_id
      where j.company_id = v_company
        and public.cassio_can_see_job(v_staff, v_role, v_seat, j.id)
        and (
          j.name ilike '%' || v_query || '%'
          or j.code ilike '%' || v_query || '%'
          or coalesce(ct.name, '') ilike '%' || v_query || '%'
        )
    ) > 1 and lower(coalesce(v_job.code, '')) <> lower(v_query) then
      return jsonb_build_object('ok', false, 'error', 'More than one job matched. Use the job code.');
    end if;
    select ct.name, ct.phone into v_contact, v_phone
    from public.contacts ct where ct.id = v_job.primary_contact_id;
    select o.stage::text into v_stage from public.opportunities o where o.id = v_job.opportunity_id;
    select coalesce(jsonb_agg(jsonb_build_object(
      'number', e.number,
      'name', e.name,
      'status', e.status
    ) order by e.created_at desc), '[]'::jsonb)
      into v_lines
    from (
      select e.number, e.name, e.status, e.created_at
      from public.estimates e
      where e.job_id = v_job.id and e.archived_at is null
      order by e.created_at desc
      limit 6
    ) e;
    return jsonb_build_object(
      'ok', true,
      'action', 'job',
      'code', coalesce(v_job.code, ''),
      'name', coalesce(v_job.name, ''),
      'contact', coalesce(v_contact, ''),
      'phone', coalesce(v_phone, ''),
      'address', trim(both ' ' from concat_ws(', ',
        nullif(trim(v_job.street), ''),
        nullif(trim(concat_ws(' ', v_job.city, v_job.state, v_job.postal_code)), '')
      )),
      'column', public.cassio_job_column(v_job.status::text, v_stage, v_job.opportunity_id is not null),
      'projectManager', coalesce(v_job.project_manager, ''),
      'description', coalesce(v_job.description, ''),
      'soldFor', case when v_job.contract_value > 0 then v_job.contract_value else null end,
      'estimates', v_lines
    );
  end if;

  if p_action = 'contact' then
    if length(v_query) < 2 then
      return jsonb_build_object('ok', false, 'error', 'Name the person.');
    end if;
    select coalesce(jsonb_agg(item), '[]'::jsonb) into v_hits
    from (
      select jsonb_build_object(
        'id', ct.id,
        'name', ct.name,
        'title', ct.title,
        'phone', ct.phone,
        'email', ct.email,
        'jobs', coalesce((
          select jsonb_agg(j.code order by j.created_at desc)
          from (
            select j.code, j.created_at
            from public.jobs j
            where j.primary_contact_id = ct.id
              and public.cassio_can_see_job(v_staff, v_role, v_seat, j.id)
            order by j.created_at desc
            limit 4
          ) j
        ), '[]'::jsonb)
      ) as item
      from public.contacts ct
      where ct.company_id = v_company
        and (
          ct.name ilike '%' || v_query || '%'
          or ct.phone ilike '%' || v_query || '%'
          or ct.email ilike '%' || v_query || '%'
        )
        and (
          public.cassio_company_scope(v_staff)
          or ct.owner_staff_id = v_staff
            or public.cassio_shares_team(v_staff, ct.owner_staff_id)
          or exists (
            select 1 from public.jobs j
            where j.primary_contact_id = ct.id
              and public.cassio_can_see_job(v_staff, v_role, v_seat, j.id)
          )
        )
      order by ct.name
      limit 3
    ) found;
    v_hits := coalesce(v_hits, '[]'::jsonb);
    if jsonb_array_length(v_hits) = 0 then
      return jsonb_build_object('ok', false, 'error', 'No person in this book matched.');
    end if;
    if jsonb_array_length(v_hits) > 1 then
      return jsonb_build_object('ok', false, 'error', 'More than one person matched. Use the full name.', 'hits', v_hits);
    end if;
    return jsonb_build_object('ok', true, 'action', 'contact') || (v_hits->0);
  end if;

  if p_action = 'estimate' then
    if length(v_query) < 2 then
      return jsonb_build_object('ok', false, 'error', 'Name the estimate.');
    end if;
    select coalesce(jsonb_agg(item), '[]'::jsonb) into v_hits
    from (
      select jsonb_build_object(
        'number', e.number,
        'name', e.name,
        'status', e.status,
        'job', j.code,
        'lineCount', (
          select count(*) from public.estimate_lines l where l.estimate_id = e.id
        ),
        'lineTotal', case when v_money then (
          select coalesce(sum(l.quantity * l.unit_cost), 0)
          from public.estimate_lines l
          where l.estimate_id = e.id and (not l.optional or l.selected)
        ) else null end,
        'lines', coalesce((
          select jsonb_agg(jsonb_build_object(
            'title', l.title,
            'quantity', l.quantity,
            'unit', l.unit
          ) order by l.sort_order)
          from (
            select l.title, l.quantity, l.unit, l.sort_order
            from public.estimate_lines l
            where l.estimate_id = e.id
            order by l.sort_order
            limit 8
          ) l
        ), '[]'::jsonb)
      ) as item
      from public.estimates e
      join public.jobs j on j.id = e.job_id
      where e.company_id = v_company
        and e.archived_at is null
        and public.cassio_can_see_job(v_staff, v_role, v_seat, j.id)
        and (
          e.number ilike '%' || v_query || '%'
          or e.name ilike '%' || v_query || '%'
          or j.code ilike '%' || v_query || '%'
          or j.name ilike '%' || v_query || '%'
        )
      order by e.created_at desc
      limit 3
    ) found;
    v_hits := coalesce(v_hits, '[]'::jsonb);
    if jsonb_array_length(v_hits) = 0 then
      return jsonb_build_object('ok', false, 'error', 'No estimate in this book matched.');
    end if;
    if jsonb_array_length(v_hits) > 1 then
      return jsonb_build_object('ok', false, 'error', 'More than one estimate matched. Use the estimate number.', 'hits', v_hits);
    end if;
    return jsonb_build_object('ok', true, 'action', 'estimate') || (v_hits->0);
  end if;

  if p_action = 'today' then
    select coalesce(jsonb_agg(item order by starts), '[]'::jsonb) into v_events
    from (
      select jsonb_build_object(
        'when', to_char(e.starts_at at time zone v_zone, 'Dy HH12:MI AM'),
        'title', e.title,
        'job', coalesce(j.code, ''),
        'where', e.location
      ) as item,
      e.starts_at as starts
      from public.schedule_events e
      left join public.jobs j on j.id = e.job_id
      where e.company_id = v_company
        and e.starts_at >= (v_today::timestamp at time zone v_zone)
        and e.starts_at < ((v_today + 2)::timestamp at time zone v_zone)
        and (
          public.cassio_company_scope(v_staff)
          or e.assignee_staff_id = v_staff
          or (v_seat <> '' and lower(e.assignee) = lower(v_seat))
          or public.cassio_shares_team(v_staff, e.assignee_staff_id)
          or (e.job_id is not null and public.cassio_can_see_job(v_staff, v_role, v_seat, e.job_id))
        )
      order by e.starts_at
      limit 8
    ) found;
    v_events := coalesce(v_events, '[]'::jsonb);

    select coalesce(jsonb_agg(item), '[]'::jsonb) into v_tasks
    from (
      select jsonb_build_object(
        'title', t.title,
        'due', t.due_at,
        'job', coalesce(j.code, '')
      ) as item
      from public.tasks t
      left join public.jobs j on t.related_type = 'job' and j.id = t.related_id
      where t.company_id = v_company
        and not t.completed
        and t.due_at <= v_today
        and (
          public.cassio_company_scope(v_staff)
          or (v_seat <> '' and lower(t.assignee) = lower(v_seat))
          or (j.id is not null and public.cassio_can_see_job(v_staff, v_role, v_seat, j.id))
        )
      order by t.due_at
      limit 8
    ) found;
    v_tasks := coalesce(v_tasks, '[]'::jsonb);

    return jsonb_build_object(
      'ok', true,
      'action', 'today',
      'day', to_char(v_today, 'FMDay, FMMonth FMDD'),
      'events', v_events,
      'tasks', v_tasks
    );
  end if;

  return jsonb_build_object('ok', false, 'error', 'That lookup is not available.');
end;
$$;

create or replace function public.cassio_action_remember(
  p_token text,
  p_kind text,
  p_payload jsonb,
  p_summary text
,
  p_phone text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor jsonb;
  v_line uuid;
  v_zone text;
  v_company uuid;
  v_role text;
  v_seat text;
  v_staff uuid;
begin
    v_actor := public.cassio_acting_member(trim(coalesce(p_token, '')), coalesce(p_phone, ''));
  if coalesce(v_actor->>'ok', '') <> 'true' then
    return jsonb_build_object('ok', false, 'error', coalesce(v_actor->>'error', 'That phone is not on a Truss profile.'));
  end if;
  v_staff := nullif(v_actor->>'staffId', '')::uuid;
  v_company := nullif(v_actor->>'companyId', '')::uuid;
  v_role := coalesce(v_actor->>'role', '');
  v_seat := coalesce(v_actor->>'name', '');
  v_line := nullif(v_actor->>'lineStaffId', '')::uuid;
  v_zone := coalesce(nullif(v_actor->>'timeZone', ''), 'America/Chicago');
  if p_kind not in (
    'communication', 'appointment', 'seed',
    'lead', 'contact', 'job', 'move', 'invoice', 'expense', 'forecast', 'payment'
  ) then
    return jsonb_build_object('ok', false, 'error', 'That action is not available.');
  end if;
  insert into public.cassio_pending_actions (staff_id, actor_staff_id, kind, payload, summary, created_at)
  values (v_line, v_staff, p_kind, coalesce(p_payload, '{}'::jsonb), left(coalesce(p_summary, ''), 400), now())
  on conflict (staff_id, actor_staff_id) do update
    set kind = excluded.kind,
        payload = excluded.payload,
        summary = excluded.summary,
        created_at = now();
  return jsonb_build_object('ok', true, 'summary', left(coalesce(p_summary, ''), 400));
end;
$$;

create or replace function public.cassio_action_commit(p_token text, p_kind text,
  p_phone text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor jsonb;
  v_line uuid;
  v_zone text;
  v_role text;
  v_staff uuid;
  v_company uuid;
  v_seat text;
  v_pending public.cassio_pending_actions%rowtype;
  v_kind text;
  v_body text;
  v_client uuid;
  v_job uuid;
  v_code text;
  v_title text;
  v_start timestamptz;
  v_end timestamptz;
  v_summary text;
  v_applied jsonb;
begin
    v_actor := public.cassio_acting_member(trim(coalesce(p_token, '')), coalesce(p_phone, ''));
  if coalesce(v_actor->>'ok', '') <> 'true' then
    return jsonb_build_object('ok', false, 'error', coalesce(v_actor->>'error', 'That phone is not on a Truss profile.'));
  end if;
  v_staff := nullif(v_actor->>'staffId', '')::uuid;
  v_company := nullif(v_actor->>'companyId', '')::uuid;
  v_role := coalesce(v_actor->>'role', '');
  v_seat := coalesce(v_actor->>'name', '');
  v_line := nullif(v_actor->>'lineStaffId', '')::uuid;
  v_zone := coalesce(nullif(v_actor->>'timeZone', ''), 'America/Chicago');

  select * into v_pending from public.cassio_pending_actions where staff_id = v_line and actor_staff_id = v_staff;
  if not found or v_pending.created_at < now() - interval '15 minutes' then
    return jsonb_build_object('ok', false, 'error', 'Nothing is waiting for a YES.');
  end if;
  if v_pending.kind <> coalesce(p_kind, '') then
    return jsonb_build_object('ok', false, 'error', 'Reply YES to the action that is waiting.');
  end if;

  if v_pending.kind = 'communication' then
    v_kind := lower(coalesce(v_pending.payload->>'kind', 'note'));
    if v_kind not in ('note', 'call', 'text') then
      v_kind := 'note';
    end if;
    v_body := trim(coalesce(v_pending.payload->>'body', ''));
    v_client := nullif(v_pending.payload->>'clientId', '')::uuid;
    if v_client is null or v_body = '' then
      return jsonb_build_object('ok', false, 'error', 'The communication was incomplete.');
    end if;
    v_job := nullif(v_pending.payload->>'jobId', '')::uuid;
    if v_job is not null and not exists (
      select 1 from public.jobs j
      where j.id = v_job
        and j.company_id = v_company
        and j.deleted_at is null
        and j.status in ('precon', 'in_progress', 'punch', 'on_hold')
    ) then
      v_job := null;
    end if;
    if v_job is null then
      select job_id into v_job from public.cassio_open_job(v_company, v_client);
    end if;
    if v_job is not null then
      select coalesce(j.code, '') into v_code from public.jobs j where j.id = v_job;
      insert into public.activities (company_id, entity_type, entity_id, type, body, author)
      values (v_company, 'job', v_job, v_kind::public.activity_type, v_body, v_seat);
      v_summary := 'Saved the ' || v_kind || ' on ' || coalesce(nullif(v_code, ''), 'the open job') || '.';
    else
      insert into public.activities (company_id, entity_type, entity_id, type, body, author)
      values (v_company, 'client', v_client, v_kind::public.activity_type, v_body, v_seat);
      v_summary := 'Saved the ' || v_kind || ' on ' || coalesce(v_pending.payload->>'name', 'the client') || '.';
    end if;
  elsif v_pending.kind = 'appointment' then
    v_job := nullif(v_pending.payload->>'jobId', '')::uuid;
    v_title := trim(coalesce(v_pending.payload->>'title', ''));
    begin
      v_start := (v_pending.payload->>'startsAt')::timestamptz;
      v_end := coalesce(nullif(v_pending.payload->>'endsAt', '')::timestamptz, v_start + interval '1 hour');
    exception when others then
      return jsonb_build_object('ok', false, 'error', 'Give a start time.');
    end;
    if v_job is null or v_title = '' then
      return jsonb_build_object('ok', false, 'error', 'The appointment was incomplete.');
    end if;
    insert into public.schedule_events (
      company_id, title, kind, starts_at, ends_at, location, assignee, job_id, client_id, opportunity_id, notes
    )
    values (
      v_company, v_title, 'meeting', v_start, v_end,
      coalesce(v_pending.payload->>'location', ''), v_seat, v_job,
      nullif(v_pending.payload->>'clientId', '')::uuid,
      nullif(v_pending.payload->>'opportunityId', '')::uuid,
      ''
    );
    v_summary := 'Booked ' || v_title || ' on ' || coalesce(nullif(v_pending.payload->>'code', ''), 'the job') || '.';
  elsif v_pending.kind = 'seed' then
    v_summary := trim(coalesce(v_pending.payload->>'line', ''));
    if v_summary = '' or v_summary ~* '\$[[:space:]]?[[:digit:]]|contract value|balance due|invoice total' then
      delete from public.cassio_pending_actions where staff_id = v_line and actor_staff_id = v_staff;
      return jsonb_build_object('ok', false, 'error', 'That update was not posted.');
    end if;
  elsif v_pending.kind in ('lead', 'contact', 'job', 'move', 'invoice', 'expense', 'forecast', 'payment') then
    v_applied := public.cassio_crm_apply(v_staff, v_company, v_seat, v_pending.kind, v_pending.payload);
    if coalesce(v_applied->>'ok', '') <> 'true' then
      return jsonb_build_object('ok', false, 'error', coalesce(v_applied->>'error', 'That was not saved.'));
    end if;
    v_summary := coalesce(v_applied->>'summary', 'Saved.');
  else
    return jsonb_build_object('ok', false, 'error', 'That action is not available.');
  end if;

  delete from public.cassio_pending_actions where staff_id = v_line and actor_staff_id = v_staff;
  return jsonb_build_object('ok', true, 'kind', v_pending.kind, 'summary', v_summary);
end;
$$;revoke all on function public.cassio_phone_key(text) from public;
grant execute on function public.cassio_phone_key(text) to anon, authenticated, service_role;

revoke all on function public.cassio_company_scope(uuid) from public, anon, authenticated;
grant execute on function public.cassio_company_scope(uuid) to service_role;

revoke all on function public.cassio_access_scope(uuid) from public, anon, authenticated;
grant execute on function public.cassio_access_scope(uuid) to service_role;

revoke all on function public.cassio_shares_team(uuid, uuid) from public, anon, authenticated;
grant execute on function public.cassio_shares_team(uuid, uuid) to service_role;

revoke all on function public.cassio_member_on_job(public.team_members, public.jobs) from public, anon, authenticated;
grant execute on function public.cassio_member_on_job(public.team_members, public.jobs) to service_role;

revoke all on function public.cassio_can_see_job(uuid, text, text, uuid) from public, anon, authenticated;
grant execute on function public.cassio_can_see_job(uuid, text, text, uuid) to service_role;

revoke all on function public.cassio_can_see_lead(uuid, uuid) from public, anon, authenticated;
grant execute on function public.cassio_can_see_lead(uuid, uuid) to service_role;

revoke all on function public.cassio_acting_member(text, text) from public;
grant execute on function public.cassio_acting_member(text, text) to anon, authenticated, service_role;

revoke all on function public.cassio_book_rows(text, text) from public, anon, authenticated;
grant execute on function public.cassio_book_rows(text, text) to service_role;

revoke all on function public.cassio_estimate_activity(text, text, text) from public;
grant execute on function public.cassio_estimate_activity(text, text, text) to anon, authenticated, service_role;

revoke all on function public.cassio_recent_updates(text, text) from public;
grant execute on function public.cassio_recent_updates(text, text) to anon, authenticated, service_role;

revoke all on function public.cassio_visible_client(text, text, text) from public;
grant execute on function public.cassio_visible_client(text, text, text) to anon, authenticated, service_role;

revoke all on function public.cassio_visible_job(text, text, text) from public;
grant execute on function public.cassio_visible_job(text, text, text) to anon, authenticated, service_role;

revoke all on function public.cassio_lead_status(text, text, text) from public;
grant execute on function public.cassio_lead_status(text, text, text) to anon, authenticated, service_role;

revoke all on function public.cassio_job_notes(text, text, text) from public;
grant execute on function public.cassio_job_notes(text, text, text) to anon, authenticated, service_role;

revoke all on function public.cassio_draft_estimate(text, text, text, numeric, text) from public;
grant execute on function public.cassio_draft_estimate(text, text, text, numeric, text) to anon, authenticated, service_role;

revoke all on function public.cassio_crm_read(text, text, text, text, text) from public;
grant execute on function public.cassio_crm_read(text, text, text, text, text) to anon, authenticated, service_role;

revoke all on function public.cassio_action_remember(text, text, jsonb, text, text) from public;
grant execute on function public.cassio_action_remember(text, text, jsonb, text, text) to anon, authenticated, service_role;

revoke all on function public.cassio_action_commit(text, text, text) from public;
grant execute on function public.cassio_action_commit(text, text, text) to anon, authenticated, service_role;

notify pgrst, 'reload schema';
