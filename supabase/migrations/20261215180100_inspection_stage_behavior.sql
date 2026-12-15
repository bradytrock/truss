-- Use inspection once the enum value from 20261215180000 is committed.
-- Inspection keeps the job in preconstruction, the same way Lead and Proposal sent do.
-- No rows are updated.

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
    when p_stage = 'inspection' then 'inspection'
    when p_has_opportunity then 'lead'
    else 'in progress'
  end;
$$;

create or replace function public.automation_apply_job(
  p_job_id uuid,
  p_set_value boolean,
  p_value numeric,
  p_stage text,
  p_note text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company uuid;
  v_opp uuid;
  v_status public.job_status;
  v_stage public.pipeline_stage;
  v_set_stage boolean := false;
begin
  select company_id, opportunity_id into v_company, v_opp
  from public.jobs
  where id = p_job_id;
  if v_company is null then
    return jsonb_build_object('ok', false, 'error', 'That job is gone.');
  end if;

  if p_set_value then
    update public.jobs
    set contract_value = coalesce(p_value, 0)
    where id = p_job_id;
    if v_opp is not null then
      update public.opportunities
      set value = coalesce(p_value, 0)
      where id = v_opp;
    end if;
  end if;

  if coalesce(p_stage, '') <> '' then
    if p_stage = 'lead' then
      v_status := 'precon'; v_stage := 'pursuing'; v_set_stage := true;
    elsif p_stage = 'inspection' then
      v_status := 'precon'; v_stage := 'inspection'; v_set_stage := true;
    elsif p_stage = 'proposal_sent' then
      v_status := 'precon'; v_stage := 'bid_submitted'; v_set_stage := true;
    elsif p_stage = 'supplementing' or p_stage = 'estimating' then
      v_status := 'precon'; v_stage := 'supplementing'; v_set_stage := true;
    elsif p_stage = 'in_progress' then
      v_status := 'in_progress'; v_stage := 'awarded'; v_set_stage := true;
    elsif p_stage = 'punch' then
      v_status := 'punch'; v_stage := 'awarded'; v_set_stage := true;
    elsif p_stage = 'complete' then
      v_status := 'complete'; v_stage := 'awarded'; v_set_stage := true;
    elsif p_stage = 'on_hold' then
      v_status := 'on_hold'; v_set_stage := false;
    elsif p_stage = 'lost' then
      v_status := 'on_hold'; v_stage := 'lost'; v_set_stage := true;
    elsif p_stage = 'unqualified' then
      v_status := 'on_hold'; v_stage := 'unqualified'; v_set_stage := true;
    else
      return jsonb_build_object('ok', false, 'error', 'Pick a stage.');
    end if;
    update public.jobs set status = v_status where id = p_job_id;
    if v_set_stage and v_opp is not null then
      update public.opportunities set stage = v_stage where id = v_opp;
    end if;
  end if;

  if coalesce(trim(p_note), '') <> '' then
    insert into public.activities (company_id, entity_type, entity_id, type, body, author)
    values (v_company, 'job', p_job_id, 'note', trim(p_note), 'Automation');
  end if;

  return jsonb_build_object('ok', true);
end;
$$;

-- Cassio moves accept the inspection column and report it back.
-- Body matches 20261211153000_cassio_yard_sign_seed.sql plus the inspection cases.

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
      'sales_team', 'yard_sign', 'text_main_line', 'past_client', 'chatgpt', 'social_media',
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
      when 'inspection' then 'precon'::public.job_status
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
      when 'inspection' then 'inspection'::public.pipeline_stage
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
      return jsonb_build_object('ok', false, 'error', 'Pick a board column such as lead, inspection, proposal sent, in progress, or complete.');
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
