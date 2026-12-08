-- Cassio can run the seat's book from a private text.
-- Reads return immediately. Writes are stored on cassio_pending_actions and applied only after YES.

create or replace function public.cassio_can_see_job(
  p_staff uuid,
  p_role text,
  p_seat text,
  p_job_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.jobs j
    where j.id = p_job_id
      and j.deleted_at is null
      and (
        p_role in ('company_admin', 'director')
        or j.owner_staff_id = p_staff
        or (p_seat <> '' and lower(j.project_manager) = lower(p_seat))
        or p_staff::text = any(coalesce(j.assigned, array[]::text[]))
      )
  );
$$;

create or replace function public.cassio_job_column(p_status text, p_stage text, p_has_opportunity boolean)
returns text
language sql
immutable
as $$
  select case
    when p_stage = 'unqualified' then 'unqualified'
    when p_stage = 'lost' then 'lost'
    when p_status = 'complete' then 'complete'
    when p_status = 'punch' then 'punch'
    when p_status = 'in_progress' then 'in progress'
    when p_status = 'on_hold' then 'on hold'
    when p_stage = 'awarded' then 'in progress'
    when p_stage in ('supplementing', 'estimating') then 'supplementing'
    when p_stage in ('bid_submitted', 'interview') then 'proposal sent'
    when p_has_opportunity then 'lead'
    else 'in progress'
  end;
$$;

create or replace function public.cassio_crm_read(
  p_token text,
  p_action text,
  p_query text default '',
  p_kind text default 'all'
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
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
  select l.staff_id, l.company_id, m.role::text, coalesce(m.name, ''), coalesce(nullif(trim(m.time_zone), ''), 'America/Chicago')
    into v_staff, v_company, v_role, v_seat, v_zone
  from public.cassio_line_secrets s
  join public.cassio_lines l on l.staff_id = s.staff_id
  join public.team_members m on m.id = l.staff_id
  where s.mcp_token = trim(coalesce(p_token, ''))
  limit 1;
  if v_staff is null then
    return jsonb_build_object('ok', false, 'error', 'This number is not connected to a Truss book.');
  end if;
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
            v_role in ('company_admin', 'director')
            or ct.owner_staff_id = v_staff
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
          v_role in ('company_admin', 'director')
          or ct.owner_staff_id = v_staff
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
          e.assignee_staff_id = v_staff
          or (v_seat <> '' and lower(e.assignee) = lower(v_seat))
          or (e.job_id is not null and j.owner_staff_id = v_staff)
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
        and v_seat <> ''
        and lower(t.assignee) = lower(v_seat)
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

create or replace function public.cassio_crm_apply(
  p_staff uuid,
  p_company uuid,
  p_seat text,
  p_kind text,
  p_payload jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text;
  v_job public.jobs%rowtype;
  v_contact public.contacts%rowtype;
  v_invoice public.invoices%rowtype;
  v_first text;
  v_last text;
  v_name text;
  v_phone text;
  v_email text;
  v_source text;
  v_market text;
  v_project public.project_type;
  v_street text;
  v_city text;
  v_state text;
  v_postal text;
  v_site text;
  v_notes text;
  v_llc text;
  v_client uuid;
  v_code text;
  v_opp uuid;
  v_title text;
  v_amount numeric;
  v_account text;
  v_method text;
  v_date date;
  v_number text;
  v_column text;
  v_status public.job_status;
  v_stage public.pipeline_stage;
  v_summary text;
begin
  select m.role::text into v_role from public.team_members m where m.id = p_staff;
  if v_role is null then
    return jsonb_build_object('ok', false, 'error', 'This number is not connected to a Truss book.');
  end if;

  if p_kind in ('invoice', 'expense', 'forecast', 'payment') and v_role = 'business_development' then
    return jsonb_build_object('ok', false, 'error', 'This seat does not write invoices, expenses, or payments.');
  end if;

  if p_kind = 'lead' then
    v_first := trim(coalesce(p_payload->>'firstName', ''));
    v_last := trim(coalesce(p_payload->>'lastName', ''));
    v_phone := trim(coalesce(p_payload->>'phone', ''));
    v_email := lower(trim(coalesce(p_payload->>'email', '')));
    v_source := lower(trim(coalesce(p_payload->>'source', '')));
    v_notes := trim(coalesce(p_payload->>'notes', ''));
    v_street := trim(coalesce(p_payload->>'street', ''));
    v_city := trim(coalesce(p_payload->>'city', ''));
    v_state := coalesce(nullif(trim(coalesce(p_payload->>'state', '')), ''), 'TX');
    v_postal := trim(coalesce(p_payload->>'postalCode', ''));
    v_llc := trim(coalesce(p_payload->>'llcName', ''));
    if v_first = '' or v_last = '' then
      return jsonb_build_object('ok', false, 'error', 'A lead needs a first and last name.');
    end if;
    if v_phone = '' and v_email = '' then
      return jsonb_build_object('ok', false, 'error', 'A lead needs a phone or an email.');
    end if;
    if v_source not in (
      'podium', 'website', 'google_ad', 'phone', 'angies_list', 'realtor', 'referral',
      'sales_team', 'text_main_line', 'past_client', 'chatgpt', 'social_media',
      'contractor_connection', 'email_campaign', 'marketing_social'
    ) then
      return jsonb_build_object('ok', false, 'error', 'Pick a seed such as phone, website, referral, or realtor.');
    end if;
    if v_source in ('realtor', 'referral') and trim(coalesce(p_payload->>'referralName', '')) = '' then
      return jsonb_build_object('ok', false, 'error', 'Name who sent them.');
    end if;
    v_market := case when lower(trim(coalesce(p_payload->>'market', ''))) = 'commercial' then 'commercial' else 'residential' end;
    v_project := case when v_market = 'commercial' then 'commercial'::public.project_type else 'restoration'::public.project_type end;
    v_site := trim(both ' ' from concat_ws(', ',
      nullif(v_street, ''),
      nullif(trim(concat_ws(' ', v_city, v_state)), ''),
      nullif(v_postal, '')
    ));
    v_name := trim(v_first || ' ' || v_last);
    v_title := case when v_site <> '' then v_last || ' — ' || v_site else v_name end;

    if v_llc <> '' then
      select c.id into v_client
      from public.clients c
      where c.company_id = p_company and lower(c.name) = lower(v_llc)
      limit 1;
      if v_client is null then
        insert into public.clients (company_id, name, type, city, state, notes)
        values (p_company, v_llc, 'owner', v_city, v_state, '')
        returning id into v_client;
      end if;
    end if;

    select * into v_contact
    from public.contacts c
    where c.company_id = p_company
      and (
        (length(public.voice_phone_key(v_phone)) >= 7 and public.voice_phone_key(c.phone) = public.voice_phone_key(v_phone))
        or (v_email <> '' and lower(trim(c.email)) = v_email)
      )
    limit 1;
    if v_contact.id is null then
      insert into public.contacts (
        company_id, client_id, name, title, email, phone, owner_staff_id, is_referral_partner
      ) values (
        p_company, v_client, v_name, case when v_llc <> '' then 'Owner' else 'Homeowner' end,
        v_email, v_phone, p_staff, false
      )
      returning * into v_contact;
    else
      update public.contacts
      set
        phone = case when v_phone <> '' then v_phone else phone end,
        email = case when v_email <> '' then v_email else email end,
        client_id = coalesce(client_id, v_client),
        owner_staff_id = p_staff
      where id = v_contact.id
      returning * into v_contact;
    end if;

    v_code := public.voice_next_job_code(p_company, p_seat);
    insert into public.opportunities (
      company_id, name, client_id, primary_contact_id, stage, value, location,
      project_type, market, delivery_method, estimator, owner_staff_id, originator_staff_id,
      win_probability, next_step, code, lead_source, referral_name,
      street, city, state, postal_code, notes
    ) values (
      p_company, v_title, v_client, v_contact.id, 'pursuing', 0,
      coalesce(nullif(v_site, ''), 'Address TBD'),
      v_project, v_market, 'fixed_price', p_seat, p_staff, p_staff,
      20, 'Call back within 5 minutes.', v_code, v_source,
      trim(coalesce(p_payload->>'referralName', '')),
      v_street, v_city, v_state, v_postal, v_notes
    )
    returning id into v_opp;

    insert into public.jobs (
      company_id, opportunity_id, name, client_id, primary_contact_id, status, contract_value,
      start_date, project_manager, location, owner_staff_id, code, description,
      street, city, state, postal_code, project_type, market, lead_source
    ) values (
      p_company, v_opp, v_title, v_client, v_contact.id, 'precon', 0,
      current_date, p_seat, coalesce(nullif(v_site, ''), 'Address TBD'), p_staff, v_code, v_notes,
      v_street, v_city, v_state, v_postal, v_project, v_market, v_source
    )
    returning * into v_job;

    insert into public.activities (company_id, entity_type, entity_id, type, body, author)
    values (
      p_company, 'job', v_job.id, 'note',
      'Opened from a text to Cassio.' || case when v_notes <> '' then ' ' || v_notes else '' end,
      p_seat
    );
    insert into public.tasks (company_id, title, due_at, related_type, related_id, assignee)
    values (p_company, 'Call ' || v_name || ' back', current_date, 'job', v_job.id, p_seat);

    v_summary := 'Opened lead ' || v_code || ' for ' || v_name || '.';
    return jsonb_build_object('ok', true, 'summary', v_summary);
  end if;

  if p_kind = 'contact' then
    v_name := trim(coalesce(p_payload->>'name', ''));
    if v_name = '' then
      return jsonb_build_object('ok', false, 'error', 'A person needs a name.');
    end if;
    if nullif(p_payload->>'contactId', '') is not null then
      update public.contacts
      set
        name = v_name,
        title = coalesce(nullif(trim(coalesce(p_payload->>'title', '')), ''), title),
        phone = coalesce(nullif(trim(coalesce(p_payload->>'phone', '')), ''), phone),
        email = coalesce(nullif(trim(coalesce(p_payload->>'email', '')), ''), email),
        is_referral_partner = case
          when p_payload ? 'isReferralPartner' then coalesce((p_payload->>'isReferralPartner')::boolean, is_referral_partner)
          else is_referral_partner
        end
      where id = (p_payload->>'contactId')::uuid
        and company_id = p_company
      returning * into v_contact;
      if v_contact.id is null then
        return jsonb_build_object('ok', false, 'error', 'That person is not in this book.');
      end if;
      return jsonb_build_object('ok', true, 'summary', 'Updated ' || v_contact.name || '.');
    end if;
    insert into public.contacts (
      company_id, name, title, email, phone, owner_staff_id, is_referral_partner
    ) values (
      p_company,
      v_name,
      coalesce(nullif(trim(coalesce(p_payload->>'title', '')), ''), 'Homeowner'),
      trim(coalesce(p_payload->>'email', '')),
      trim(coalesce(p_payload->>'phone', '')),
      p_staff,
      coalesce((p_payload->>'isReferralPartner')::boolean, false)
    );
    return jsonb_build_object('ok', true, 'summary', 'Saved ' || v_name || '.');
  end if;

  if p_kind in ('job', 'move', 'invoice', 'expense', 'forecast', 'payment')
     and nullif(p_payload->>'jobId', '') is not null then
    if not public.cassio_can_see_job(p_staff, v_role, p_seat, (p_payload->>'jobId')::uuid) then
      return jsonb_build_object('ok', false, 'error', 'That job is not in this book.');
    end if;
    select * into v_job from public.jobs where id = (p_payload->>'jobId')::uuid and company_id = p_company;
  end if;

  if p_kind = 'job' then
    if v_job.id is null then
      return jsonb_build_object('ok', false, 'error', 'Name the job.');
    end if;
    v_street := coalesce(nullif(trim(coalesce(p_payload->>'street', '')), ''), v_job.street);
    v_city := coalesce(nullif(trim(coalesce(p_payload->>'city', '')), ''), v_job.city);
    v_state := coalesce(nullif(trim(coalesce(p_payload->>'state', '')), ''), v_job.state);
    v_postal := coalesce(nullif(trim(coalesce(p_payload->>'postalCode', '')), ''), v_job.postal_code);
    v_site := trim(both ' ' from concat_ws(', ',
      nullif(v_street, ''),
      nullif(trim(concat_ws(' ', v_city, v_state)), ''),
      nullif(v_postal, '')
    ));
    update public.jobs
    set
      name = coalesce(nullif(trim(coalesce(p_payload->>'name', '')), ''), name),
      street = v_street,
      city = v_city,
      state = v_state,
      postal_code = v_postal,
      location = coalesce(nullif(v_site, ''), location),
      project_manager = coalesce(nullif(trim(coalesce(p_payload->>'projectManager', '')), ''), project_manager),
      superintendent = coalesce(nullif(trim(coalesce(p_payload->>'superintendent', '')), ''), superintendent),
      description = coalesce(nullif(trim(coalesce(p_payload->>'description', '')), ''), description)
    where id = v_job.id;
    return jsonb_build_object('ok', true, 'summary', 'Updated ' || coalesce(nullif(v_job.code, ''), 'the job') || '.');
  end if;

  if p_kind = 'move' then
    if v_job.id is null then
      return jsonb_build_object('ok', false, 'error', 'Name the job.');
    end if;
    v_column := replace(lower(trim(coalesce(p_payload->>'column', ''))), ' ', '_');
    if v_column = 'estimating' then
      v_column := 'supplementing';
    end if;
    v_status := case v_column
      when 'lead' then 'precon'::public.job_status
      when 'proposal_sent' then 'precon'::public.job_status
      when 'supplementing' then 'precon'::public.job_status
      when 'in_progress' then 'in_progress'::public.job_status
      when 'punch' then 'punch'::public.job_status
      when 'complete' then 'complete'::public.job_status
      when 'on_hold' then 'on_hold'::public.job_status
      when 'unqualified' then 'on_hold'::public.job_status
      when 'lost' then 'on_hold'::public.job_status
      else null
    end;
    v_stage := case v_column
      when 'lead' then 'pursuing'::public.pipeline_stage
      when 'proposal_sent' then 'bid_submitted'::public.pipeline_stage
      when 'supplementing' then 'supplementing'::public.pipeline_stage
      when 'in_progress' then 'awarded'::public.pipeline_stage
      when 'punch' then 'awarded'::public.pipeline_stage
      when 'complete' then 'awarded'::public.pipeline_stage
      when 'unqualified' then 'unqualified'::public.pipeline_stage
      when 'lost' then 'lost'::public.pipeline_stage
      else null
    end;
    if v_status is null then
      return jsonb_build_object('ok', false, 'error', 'Pick a board column such as lead, proposal sent, in progress, or complete.');
    end if;
    update public.jobs set status = v_status where id = v_job.id;
    if v_stage is not null and v_job.opportunity_id is not null then
      update public.opportunities set stage = v_stage where id = v_job.opportunity_id and company_id = p_company;
    end if;
    v_summary := 'Moved ' || coalesce(nullif(v_job.code, ''), 'the job') || ' to ' || replace(v_column, '_', ' ') || '.';
    return jsonb_build_object('ok', true, 'summary', v_summary);
  end if;

  if p_kind = 'invoice' then
    if v_job.id is null then
      return jsonb_build_object('ok', false, 'error', 'Name the job.');
    end if;
    v_number := public.allocate_invoice_number(p_company);
    v_title := coalesce(nullif(trim(coalesce(p_payload->>'name', '')), ''), v_job.name);
    insert into public.invoices (company_id, number, name, client_id, job_id, status, notes)
    values (
      p_company, v_number, v_title, v_job.client_id, v_job.id, 'draft',
      trim(coalesce(p_payload->>'notes', ''))
    );
    return jsonb_build_object(
      'ok', true,
      'summary', 'Draft invoice ' || v_number || ' is on ' || coalesce(nullif(v_job.code, ''), 'the job') || '. It was not sent.'
    );
  end if;

  if p_kind = 'expense' or p_kind = 'forecast' then
    v_account := lower(trim(coalesce(p_payload->>'account', 'materials')));
    if v_account not in (
      'materials', 'subcontractors', 'equipment_rental', 'dumpsters', 'permits',
      'labor', 'fuel', 'office', 'insurance', 'other'
    ) then
      v_account := 'other';
    end if;
    if v_job.id is null and v_account not in ('office', 'insurance') then
      return jsonb_build_object('ok', false, 'error', 'Name the job this cost belongs on.');
    end if;
    if p_kind = 'forecast' and v_job.id is null then
      return jsonb_build_object('ok', false, 'error', 'A forecast needs a job.');
    end if;
    begin
      v_amount := (p_payload->>'amount')::numeric;
    exception when others then
      v_amount := 0;
    end;
    if v_amount is null or v_amount <= 0 then
      return jsonb_build_object('ok', false, 'error', 'That cost needs an amount.');
    end if;
    if trim(coalesce(p_payload->>'vendor', '')) = '' then
      return jsonb_build_object('ok', false, 'error', 'Name the vendor.');
    end if;
    begin
      v_date := nullif(trim(coalesce(p_payload->>'date', '')), '')::date;
    exception when others then
      v_date := current_date;
    end;
    v_date := coalesce(v_date, current_date);
    if p_kind = 'forecast' then
      v_number := 'FC-' || (extract(epoch from clock_timestamp())::bigint)::text;
      insert into public.forecasted_expenses (
        company_id, number, job_id, vendor, account, amount, expected_at, memo, created_by
      ) values (
        p_company, v_number, v_job.id, trim(p_payload->>'vendor'), v_account, v_amount, v_date,
        trim(coalesce(p_payload->>'memo', '')), p_seat
      );
      return jsonb_build_object(
        'ok', true,
        'summary', 'Logged a forecast of $' || trim(to_char(v_amount, 'FM999,999,990.00'))
          || ' on ' || coalesce(nullif(v_job.code, ''), 'the job') || '.'
      );
    end if;
    v_method := lower(trim(coalesce(p_payload->>'method', 'credit_card')));
    if v_method not in ('credit_card', 'debit', 'check', 'ach', 'cash') then
      v_method := 'credit_card';
    end if;
    insert into public.expenses (
      company_id, number, invoice_number, job_id, vendor, account, amount, incurred_at,
      method, memo, receipt_url, created_by
    ) values (
      p_company, '', trim(coalesce(p_payload->>'invoiceNumber', '')), v_job.id,
      trim(p_payload->>'vendor'), v_account, v_amount, v_date, v_method,
      trim(coalesce(p_payload->>'memo', '')), '', p_seat
    )
    returning number into v_number;
    return jsonb_build_object(
      'ok', true,
      'summary', 'Logged ' || coalesce(nullif(v_number, ''), 'an expense') || ' for $'
        || trim(to_char(v_amount, 'FM999,999,990.00'))
        || case when v_job.code <> '' then ' on ' || v_job.code else '' end || '.'
    );
  end if;

  if p_kind = 'payment' then
    begin
      v_amount := (p_payload->>'amount')::numeric;
    exception when others then
      v_amount := 0;
    end;
    if v_amount is null or v_amount <= 0 then
      return jsonb_build_object('ok', false, 'error', 'A payment needs an amount.');
    end if;
    if nullif(trim(coalesce(p_payload->>'invoice', '')), '') is not null then
      select i.* into v_invoice
      from public.invoices i
      left join public.jobs j on j.id = i.job_id
      where i.company_id = p_company
        and i.archived_at is null
        and (
          i.number ilike trim(p_payload->>'invoice')
          or i.id::text = trim(p_payload->>'invoice')
        )
        and (i.job_id is null or public.cassio_can_see_job(p_staff, v_role, p_seat, i.job_id))
      limit 1;
      if v_invoice.id is null then
        return jsonb_build_object('ok', false, 'error', 'No invoice in this book matched.');
      end if;
    end if;
    if v_invoice.id is null and v_job.id is null then
      return jsonb_build_object('ok', false, 'error', 'Name the invoice or the job.');
    end if;
    begin
      v_date := nullif(trim(coalesce(p_payload->>'date', '')), '')::date;
    exception when others then
      v_date := current_date;
    end;
    insert into public.payments (
      company_id, invoice_id, job_id, amount, method, paid_at, reference, created_by
    ) values (
      p_company,
      v_invoice.id,
      coalesce(v_invoice.job_id, v_job.id),
      v_amount,
      coalesce(nullif(trim(coalesce(p_payload->>'method', '')), ''), 'check'),
      coalesce(v_date, current_date),
      trim(coalesce(p_payload->>'reference', '')),
      p_seat
    );
    return jsonb_build_object(
      'ok', true,
      'summary', 'Recorded a $' || trim(to_char(v_amount, 'FM999,999,990.00')) || ' payment'
        || case
          when coalesce(v_invoice.number, '') <> '' then ' on ' || v_invoice.number
          when coalesce(v_job.code, '') <> '' then ' on ' || v_job.code
          else ''
        end || '.'
    );
  end if;

  return jsonb_build_object('ok', false, 'error', 'That action is not available.');
end;
$$;

create or replace function public.cassio_action_remember(
  p_token text,
  p_kind text,
  p_payload jsonb,
  p_summary text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_staff uuid;
begin
  select l.staff_id into v_staff
  from public.cassio_line_secrets s
  join public.cassio_lines l on l.staff_id = s.staff_id
  where s.mcp_token = trim(coalesce(p_token, ''))
  limit 1;
  if v_staff is null then
    return jsonb_build_object('ok', false, 'error', 'This number is not connected to a Truss book.');
  end if;
  if p_kind not in (
    'communication', 'appointment', 'seed',
    'lead', 'contact', 'job', 'move', 'invoice', 'expense', 'forecast', 'payment'
  ) then
    return jsonb_build_object('ok', false, 'error', 'That action is not available.');
  end if;
  insert into public.cassio_pending_actions (staff_id, kind, payload, summary, created_at)
  values (v_staff, p_kind, coalesce(p_payload, '{}'::jsonb), left(coalesce(p_summary, ''), 400), now())
  on conflict (staff_id) do update
    set kind = excluded.kind,
        payload = excluded.payload,
        summary = excluded.summary,
        created_at = now();
  return jsonb_build_object('ok', true, 'summary', left(coalesce(p_summary, ''), 400));
end;
$$;

create or replace function public.cassio_action_commit(p_token text, p_kind text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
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
  select l.staff_id, l.company_id, coalesce(m.name, 'Cassio')
    into v_staff, v_company, v_seat
  from public.cassio_line_secrets s
  join public.cassio_lines l on l.staff_id = s.staff_id
  join public.team_members m on m.id = l.staff_id
  where s.mcp_token = trim(coalesce(p_token, ''))
  limit 1;
  if v_staff is null then
    return jsonb_build_object('ok', false, 'error', 'This number is not connected to a Truss book.');
  end if;

  select * into v_pending from public.cassio_pending_actions where staff_id = v_staff;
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
      delete from public.cassio_pending_actions where staff_id = v_staff;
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

  delete from public.cassio_pending_actions where staff_id = v_staff;
  return jsonb_build_object('ok', true, 'kind', v_pending.kind, 'summary', v_summary);
end;
$$;

revoke all on function public.cassio_can_see_job(uuid, text, text, uuid) from public, anon, authenticated;
grant execute on function public.cassio_can_see_job(uuid, text, text, uuid) to service_role;

revoke all on function public.cassio_job_column(text, text, boolean) from public;
grant execute on function public.cassio_job_column(text, text, boolean) to anon, authenticated, service_role;

revoke all on function public.cassio_crm_read(text, text, text, text) from public;
grant execute on function public.cassio_crm_read(text, text, text, text) to anon, authenticated, service_role;

revoke all on function public.cassio_crm_apply(uuid, uuid, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.cassio_crm_apply(uuid, uuid, text, text, jsonb) to service_role;

notify pgrst, 'reload schema';
