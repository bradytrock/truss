-- A short yes saves the change that is already waiting.
-- The lead insert also needs the referral name column on opportunities.

alter table public.opportunities
  add column if not exists referral_name text not null default '';

drop function if exists public.cassio_action_commit(text, text);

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
    return jsonb_build_object('ok', false, 'error', 'Nothing is waiting to save.');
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
    begin
      v_applied := public.cassio_crm_apply(v_staff, v_company, v_seat, v_pending.kind, v_pending.payload);
    exception when others then
      return jsonb_build_object('ok', false, 'error', 'That was not saved.');
    end;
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
$$;

revoke all on function public.cassio_action_commit(text, text, text) from public;
grant execute on function public.cassio_action_commit(text, text, text) to anon, authenticated, service_role;

notify pgrst, 'reload schema';
