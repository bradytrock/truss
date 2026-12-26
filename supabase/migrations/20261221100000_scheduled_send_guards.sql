-- Scheduled sends that are safe to restart after an outage.
--  * Homeowner messages and posts more than 24 hours late are not sent.
--  * Staff task reminders look back 7 days.
--  * A run is handed to one worker at a time, and an interrupted run is not repeated.
--  * A failed or skipped run is finished. It used to be queued again on every pass.

alter table public.automation_runs add column if not exists claimed_at timestamptz;

comment on column public.automation_runs.claimed_at is
  'When a scheduled job picked this run up. Cleared when the run is marked.';

create or replace function public.automation_due_runs()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $$
declare
  payload jsonb;
begin
  -- A homeowner should not get last week's message today.
  update public.automation_runs r
  set status = 'skipped',
      error_text = 'Missed by more than 24 hours, so it was not sent.',
      claimed_at = null,
      updated_at = now()
  where r.status in ('scheduled', 'waiting_reply')
    and r.dry_run = false
    and r.scheduled_for < now() - interval '24 hours';

  -- Picked up earlier and never finished. It may already have gone out, so do not send it again.
  update public.automation_runs r
  set status = 'failed',
      error_text = 'Interrupted while sending. Check the job before sending it again.',
      claimed_at = null,
      updated_at = now()
  where r.status in ('scheduled', 'waiting_reply')
    and r.claimed_at < now() - interval '15 minutes';

  with picked as (
    select r.id
    from public.automation_runs r
    join public.automations a on a.id = r.automation_id
    where r.status in ('scheduled', 'waiting_reply')
      and r.dry_run = false
      and r.scheduled_for <= now()
      and r.claimed_at is null
      and a.enabled = true
    order by r.scheduled_for
    limit 10
    for update of r skip locked
  ),
  claimed as (
    update public.automation_runs r
    set claimed_at = now()
    from picked
    where r.id = picked.id
    returning r.*
  )
  select coalesce(
      (
        select jsonb_agg((to_jsonb(r) - 'claimed_at') || jsonb_build_object(
          'automation', to_jsonb(a),
          'contact_phone', coalesce(c.phone, ''),
          'contact_email', coalesce(c.email, ''),
          'contact_name', coalesce(c.name, ''),
          'owner_phone', coalesce(tm.phone, ''),
          'owner_email', coalesce(tm.email, ''),
          'owner_name', coalesce(tm.name, ''),
          'owner_staff_id', coalesce(j.owner_staff_id::text, ''),
          'job_name', coalesce(j.name, ''),
          'job_code', coalesce(j.code, ''),
          'job_city', coalesce(j.city, ''),
          'job_street', coalesce(j.street, ''),
          'job_state', coalesce(j.state, ''),
          'job_postal', coalesce(j.postal_code, ''),
          'job_status', coalesce(j.status::text, ''),
          'contract_value', coalesce(j.contract_value, 0),
          'opportunity_id', coalesce(j.opportunity_id::text, ''),
          'opportunity_stage', coalesce(o.stage::text, ''),
          'company_name', coalesce(co.name, ''),
          'company_phone', coalesce(co.phone, ''),
          'review_url', coalesce(gl.review_url, ''),
          'staff', coalesce((
            select jsonb_agg(jsonb_build_object(
              'id', s.id,
              'name', s.name,
              'phone', coalesce(s.phone, ''),
              'email', coalesce(s.email, '')
            ))
            from public.team_members s
            where s.company_id = r.company_id
          ), '[]'::jsonb)
        ))
        from claimed r
        join public.automations a on a.id = r.automation_id
        left join public.jobs j on j.id = r.job_id
        left join public.opportunities o on o.id = j.opportunity_id
        left join public.contacts c on c.id = j.primary_contact_id
        left join public.team_members tm on tm.id = j.owner_staff_id
        left join public.companies co on co.id = r.company_id
        left join lateral (
          select review_url
          from public.google_locations
          where company_id = r.company_id
          order by is_default desc, created_at
          limit 1
        ) gl on true
      ),
      '[]'::jsonb
    )
  into payload;
  return payload;
end;
$$;

create or replace function public.automation_mark_run(p_id uuid, p_status text, p_delivery text DEFAULT ''::text, p_error text DEFAULT ''::text, p_preview text DEFAULT ''::text, p_scheduled text DEFAULT ''::text, p_cursor text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $$
begin
  update public.automation_runs
  set status = p_status,
      delivery_status = coalesce(p_delivery, ''),
      error_text = coalesce(p_error, ''),
      rendered_preview = case when coalesce(p_preview, '') <> '' then p_preview else rendered_preview end,
      scheduled_for = case
        when coalesce(p_scheduled, '') <> '' then p_scheduled::timestamptz
        else scheduled_for
      end,
      workflow_cursor = case
        when p_cursor is null then workflow_cursor
        when btrim(p_cursor) = '' then null
        else p_cursor::jsonb
      end,
      claimed_at = null,
      updated_at = now()
  where id = p_id;
  if p_status in ('sent', 'failed', 'waiting_reply', 'scheduled') then
    update public.automations
    set last_fired_at = now(), updated_at = now()
    where id = (select automation_id from public.automation_runs where id = p_id);
  end if;
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.automation_insert_run(p_run jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $$
declare
  new_id uuid;
begin
  -- Two timers can match the same appointment at once. Keep the first.
  if nullif(p_run->>'event_id', '') is not null and not coalesce((p_run->>'dry_run')::boolean, false) then
    perform pg_advisory_xact_lock(hashtextextended((p_run->>'automation_id') || (p_run->>'event_id'), 0));
    select r.id into new_id
    from public.automation_runs r
    where r.automation_id = (p_run->>'automation_id')::uuid
      and r.event_id = (p_run->>'event_id')::uuid
      and r.dry_run = false
    limit 1;
    if new_id is not null then
      return jsonb_build_object('ok', true, 'id', new_id, 'existing', true);
    end if;
  end if;

  insert into public.automation_runs (
    id, company_id, automation_id, job_id, invoice_id, estimate_id, event_id,
    status, scheduled_for, rendered_preview, delivery_status, error_text, dry_run
  ) values (
    coalesce(nullif(p_run->>'id', '')::uuid, gen_random_uuid()),
    (p_run->>'company_id')::uuid,
    (p_run->>'automation_id')::uuid,
    nullif(p_run->>'job_id', '')::uuid,
    nullif(p_run->>'invoice_id', '')::uuid,
    nullif(p_run->>'estimate_id', '')::uuid,
    nullif(p_run->>'event_id', '')::uuid,
    coalesce(nullif(p_run->>'status', ''), 'scheduled'),
    nullif(p_run->>'scheduled_for', '')::timestamptz,
    coalesce(p_run->>'rendered_preview', ''),
    coalesce(p_run->>'delivery_status', ''),
    coalesce(p_run->>'error_text', ''),
    coalesce((p_run->>'dry_run')::boolean, false)
  )
  returning id into new_id;
  return jsonb_build_object('ok', true, 'id', new_id);
end;
$$;

create or replace function public.automation_upcoming_event_matches()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $$
  select coalesce(
    (
      select jsonb_agg(jsonb_build_object(
        'automation', to_jsonb(a),
        'company_id', e.company_id,
        'event_id', e.id,
        'job_id', e.job_id,
        'starts_at', e.starts_at,
        'event_title', e.title,
        'contact_phone', coalesce(c.phone, ''),
        'contact_email', coalesce(c.email, ''),
        'contact_name', coalesce(c.name, ''),
        'owner_phone', coalesce(tm.phone, ''),
        'owner_email', coalesce(tm.email, ''),
        'owner_name', coalesce(tm.name, ''),
        'job_name', coalesce(j.name, ''),
        'job_code', coalesce(j.code, ''),
        'job_city', coalesce(j.city, ''),
        'company_name', coalesce(co.name, ''),
        'company_phone', coalesce(co.phone, '')
      ))
      from public.automations a
      join public.schedule_events e on e.company_id = a.company_id
      left join public.jobs j on j.id = e.job_id
      left join public.contacts c on c.id = j.primary_contact_id
      left join public.team_members tm on tm.id = j.owner_staff_id
      left join public.companies co on co.id = a.company_id
      where a.enabled = true
        and a.trigger_kind = 'event_in_days'
        and e.starts_at > now()
        and e.starts_at <= now() + make_interval(days => greatest(coalesce((a.trigger_config->>'days')::int, 1), 1))
        and e.starts_at - make_interval(days => greatest(coalesce((a.trigger_config->>'days')::int, 1), 1)) <= now()
        and not exists (
          select 1
          from public.automation_runs r
          where r.automation_id = a.id
            and r.dry_run = false
            and (
              r.event_id = e.id
              or (
                a.once_per_job and e.job_id is not null and r.job_id = e.job_id
                and r.status not in ('skipped', 'failed')
              )
            )
        )
      limit 50
    ),
    '[]'::jsonb
  );
$$;

create or replace function public.automation_inbound_matches()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $$
  select coalesce(
    (
      select jsonb_agg(item)
      from (
        select jsonb_build_object(
          'automation', to_jsonb(a),
          'company_id', o.company_id,
          'job_id', j.id,
          'event_id', '',
          'due_at', case
            when a.trigger_kind = 'lead_created_after_days'
              then o.created_at + make_interval(days => greatest(coalesce((a.trigger_config->>'days')::int, 1), 1))
            else now()
          end,
          'opportunity_id', o.id,
          'opportunity_stage', coalesce(o.stage::text, ''),
          'opportunity_lead_source', coalesce(o.lead_source, ''),
          'contact_phone', coalesce(c.phone, ''),
          'contact_email', coalesce(c.email, ''),
          'contact_name', coalesce(c.name, ''),
          'owner_phone', coalesce(tm.phone, ''),
          'owner_email', coalesce(tm.email, ''),
          'owner_name', coalesce(tm.name, ''),
          'owner_staff_id', coalesce(j.owner_staff_id::text, o.owner_staff_id::text, ''),
          'job_name', coalesce(j.name, o.name, ''),
          'job_code', coalesce(j.code, ''),
          'job_city', coalesce(nullif(j.city, ''), o.city, ''),
          'job_state', coalesce(nullif(j.state, ''), o.state, ''),
          'job_status', coalesce(j.status::text, ''),
          'job_project_type', coalesce(j.project_type::text, o.project_type::text, ''),
          'job_market', coalesce(nullif(j.market, ''), o.market, ''),
          'job_lead_source', coalesce(nullif(j.lead_source, ''), o.lead_source, ''),
          'company_name', coalesce(co.name, ''),
          'company_phone', coalesce(co.phone, '')
        ) as item
        from public.automations a
        join public.opportunities o on o.company_id = a.company_id
        join lateral (
          select *
          from public.jobs j
          where j.opportunity_id = o.id
            and j.deleted_at is null
          order by j.created_at
          limit 1
        ) j on true
        left join public.contacts c on c.id = coalesce(j.primary_contact_id, o.primary_contact_id)
        left join public.team_members tm on tm.id = coalesce(j.owner_staff_id, o.owner_staff_id)
        left join public.companies co on co.id = a.company_id
        where a.enabled = true
          -- Deals brought over from another CRM are history, not new leads.
          and o.imported_at is null
          and (
            (
              a.trigger_kind = 'lead_created'
              and o.created_at > now() - interval '6 hours'
            )
            or (
              a.trigger_kind = 'lead_created_after_days'
              and o.created_at + make_interval(days => greatest(coalesce((a.trigger_config->>'days')::int, 1), 1)) <= now()
              and o.created_at + make_interval(days => greatest(coalesce((a.trigger_config->>'days')::int, 1), 1))
                > now() - interval '6 hours'
            )
          )
          and not exists (
            select 1
            from public.automation_runs r
            where r.automation_id = a.id
              and r.job_id = j.id
              and r.dry_run = false
          )

        union all

        select jsonb_build_object(
          'automation', to_jsonb(a),
          'company_id', e.company_id,
          'job_id', j.id,
          'event_id', e.id,
          'due_at', now(),
          'event_title', coalesce(e.title, ''),
          'opportunity_id', coalesce(e.opportunity_id, j.opportunity_id),
          'opportunity_stage', coalesce(o.stage::text, ''),
          'opportunity_lead_source', coalesce(o.lead_source, ''),
          'contact_phone', coalesce(c.phone, ''),
          'contact_email', coalesce(c.email, ''),
          'contact_name', coalesce(c.name, ''),
          'owner_phone', coalesce(tm.phone, ''),
          'owner_email', coalesce(tm.email, ''),
          'owner_name', coalesce(tm.name, ''),
          'owner_staff_id', coalesce(j.owner_staff_id::text, ''),
          'job_name', coalesce(j.name, e.title, ''),
          'job_code', coalesce(j.code, ''),
          'job_city', coalesce(j.city, ''),
          'job_state', coalesce(j.state, ''),
          'job_status', coalesce(j.status::text, ''),
          'job_project_type', coalesce(j.project_type::text, ''),
          'job_market', coalesce(j.market, ''),
          'job_lead_source', coalesce(j.lead_source, ''),
          'company_name', coalesce(co.name, ''),
          'company_phone', coalesce(co.phone, '')
        ) as item
        from public.automations a
        join public.schedule_events e on e.company_id = a.company_id
        join lateral (
          select *
          from public.jobs j
          where j.deleted_at is null
            and (
              j.id = e.job_id
              or (
                e.job_id is null
                and e.opportunity_id is not null
                and j.opportunity_id = e.opportunity_id
              )
            )
          order by case when j.id = e.job_id then 0 else 1 end, j.created_at
          limit 1
        ) j on true
        left join public.opportunities o on o.id = coalesce(e.opportunity_id, j.opportunity_id)
        left join public.contacts c on c.id = j.primary_contact_id
        left join public.team_members tm on tm.id = j.owner_staff_id
        left join public.companies co on co.id = a.company_id
        where a.enabled = true
          and a.trigger_kind = 'appointment_scheduled'
          and e.created_at > now() - interval '6 hours'
          and not exists (
            select 1
            from public.automation_runs r
            where r.automation_id = a.id
              and r.dry_run = false
              and (
                r.event_id = e.id
                or (a.once_per_job and r.job_id = j.id and r.status not in ('skipped', 'failed'))
              )
          )
        limit 50
      ) matches
    ),
    '[]'::jsonb
  );
$$;

create or replace function public.claim_due_marketing_drip_enrollments(p_limit integer DEFAULT 40)
 RETURNS SETOF marketing_drip_enrollments
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $$
begin
  update public.marketing_drip_enrollments e
  set status = 'paused',
      error = 'Missed by more than 24 hours, so it was not sent. Enroll the contact again to restart.'
  where e.status = 'active'
    and e.next_run_at < now() - interval '24 hours';

  return query
  with due as (
    select e.id
    from public.marketing_drip_enrollments e
    join public.marketing_drip_sequences s on s.id = e.sequence_id
    where e.status = 'active'
      and s.active = true
      and e.next_run_at <= now()
    order by e.next_run_at asc
    limit greatest(1, least(coalesce(p_limit, 40), 100))
    for update of e skip locked
  ),
  marked as (
    update public.marketing_drip_enrollments e
    set status = 'active', next_run_at = now() + interval '30 minutes'
    from due
    where e.id = due.id
    returning e.*
  )
  select * from marked;
end;
$$;

create or replace function public.claim_due_marketing_social_posts(p_limit integer DEFAULT 20)
 RETURNS SETOF marketing_social_posts
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $$
begin
  update public.marketing_social_posts p
  set status = 'failed',
      error = 'Missed by more than 24 hours, so it was not posted. Pick a new time.',
      updated_at = now()
  where p.status = 'scheduled'
    and p.scheduled_for < now() - interval '24 hours';

  return query
  with due as (
    select id
    from public.marketing_social_posts
    where status = 'scheduled'
      and scheduled_for is not null
      and scheduled_for <= now()
    order by scheduled_for asc
    limit greatest(1, least(coalesce(p_limit, 20), 50))
    for update skip locked
  ),
  marked as (
    update public.marketing_social_posts p
    set status = 'publishing', updated_at = now()
    from due
    where p.id = due.id
    returning p.*
  )
  select * from marked;
end;
$$;

create or replace function public.due_task_reminders()
 RETURNS TABLE(task_id uuid, company_id uuid, title text, due_at date, assignee text, notes text, related_type entity_kind, related_id uuid, assignee_email text, assignee_name text, company_name text, company_email text)
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $$
  select
    t.id,
    t.company_id,
    t.title,
    t.due_at,
    person.name,
    coalesce(t.notes, ''),
    t.related_type,
    t.related_id,
    nullif(trim(tm.email), ''),
    coalesce(nullif(trim(tm.name), ''), person.name),
    coalesce(c.name, ''),
    coalesce(nullif(trim(c.email), ''), '')
  from public.tasks t
  join public.companies c on c.id = t.company_id
  cross join lateral (
    select btrim(raw_name) as name
    from unnest(
      case
        when coalesce(cardinality(t.assignees), 0) > 0 then t.assignees
        when position(' | ' in coalesce(t.assignee, '')) > 0 then string_to_array(t.assignee, ' | ')
        when btrim(coalesce(t.assignee, '')) <> '' then array[t.assignee]
        else array[]::text[]
      end
    ) as raw_name
    where btrim(raw_name) <> ''
  ) person
  join public.team_members tm
    on tm.company_id = t.company_id
   and not tm.locked
   and lower(trim(tm.name)) = lower(person.name)
  where t.completed = false
    and t.due_at <= (timezone('utc', now()))::date
    and t.due_at >= (timezone('utc', now()))::date - 7
    and t.reminded_at is null
    and coalesce(trim(tm.email), '') <> '';
$$;

notify pgrst, 'reload schema';
