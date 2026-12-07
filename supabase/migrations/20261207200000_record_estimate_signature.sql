-- Authenticated in-person (and other method) estimate signatures for mobile + web.
-- Mirrors sign_shared_estimate's estimate fields, audit event, and win side effects,
-- but authorizes by company membership + estimate id instead of a share token.
-- Idempotent on p_client_event_id (used as estimate_signature_events.id).

create or replace function public.finalize_estimate_acceptance(p_estimate_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  est public.estimates%rowtype;
  opp public.opportunities%rowtype;
  v_job_id uuid;
  v_total numeric(14, 2);
  v_subtotal numeric(14, 2);
  v_line_subtotal numeric(14, 2);
  v_discount numeric(14, 2);
  v_taxable numeric(14, 2);
  v_code text;
  v_needs_second boolean;
  v_fully boolean;
  v_was_accepted boolean;
begin
  select * into est from public.estimates where id = p_estimate_id;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'Estimate not found.');
  end if;

  v_was_accepted := est.status = 'accepted';
  v_needs_second := est.second_contact_id is not null;
  v_fully := (coalesce(est.signature_image, '') <> '' or est.accepted_at is not null)
    and (
      not v_needs_second
      or coalesce(est.second_signature_image, '') <> ''
      or est.second_accepted_at is not null
    );

  if not v_fully then
    return jsonb_build_object(
      'ok', true,
      'fully_signed', false,
      'newly_accepted', false,
      'status', est.status,
      'estimate_id', est.id,
      'job_id', est.job_id,
      'opportunity_id', est.opportunity_id
    );
  end if;

  if not v_was_accepted then
    update public.estimates
    set status = 'accepted'
    where id = est.id
    returning * into est;
  end if;

  select coalesce(sum(line.quantity * line.unit_cost), 0) into v_line_subtotal
  from public.estimate_lines line
  where line.estimate_id = est.id
    and (coalesce(line.optional, false) = false or coalesce(line.selected, true) = true)
    and (
      coalesce(est.package_mode, '') <> 'gbb'
      or coalesce(line.package, '') = ''
      or line.package = coalesce(est.selected_package, 'better')
    );

  if est.subtotal_override is not null then
    v_subtotal := round(est.subtotal_override::numeric, 2);
  else
    v_subtotal := round(v_line_subtotal * (1 + greatest(coalesce(est.margin_percent, 0), 0) / 100.0), 2);
  end if;

  if coalesce(est.discount_kind, 'percent') = 'percent' then
    v_discount := round(v_subtotal * coalesce(est.discount_value, 0) / 100, 2);
  else
    v_discount := least(v_subtotal, coalesce(est.discount_value, 0));
  end if;
  v_discount := coalesce(v_discount, 0);

  select coalesce(sum(line.quantity * line.unit_cost), 0) into v_taxable
  from public.estimate_lines line
  where line.estimate_id = est.id
    and coalesce(line.taxable, true) = true
    and (coalesce(line.optional, false) = false or coalesce(line.selected, true) = true)
    and (
      coalesce(est.package_mode, '') <> 'gbb'
      or coalesce(line.package, '') = ''
      or line.package = coalesce(est.selected_package, 'better')
    );

  if v_line_subtotal > 0 and (est.subtotal_override is not null or coalesce(est.margin_percent, 0) > 0) then
    v_taxable := round(v_subtotal * (v_taxable / v_line_subtotal), 2);
  elsif (est.subtotal_override is not null or coalesce(est.margin_percent, 0) > 0) and v_line_subtotal = 0 then
    v_taxable := v_subtotal;
  end if;

  v_total := greatest(0, v_subtotal - v_discount);
  if v_subtotal > 0 then
    v_total := v_total + round(
      greatest(0, v_taxable - v_discount * (v_taxable / v_subtotal)) * coalesce(est.tax_rate, 0) / 100,
      2
    );
  end if;

  if est.opportunity_id is null then
    insert into public.opportunities (
      company_id,
      name,
      client_id,
      primary_contact_id,
      stage,
      value,
      location,
      project_type,
      delivery_method,
      estimator,
      win_probability,
      next_step,
      code
    ) values (
      est.company_id,
      est.name,
      est.client_id,
      est.contact_id,
      'awarded',
      v_total,
      trim(both ', ' from concat_ws(', ', nullif(est.street, ''), nullif(est.city, ''))),
      'restoration',
      'fixed_price',
      '',
      100,
      'Job sold. Start precon.',
      est.number
    )
    returning * into opp;

    update public.estimates
    set opportunity_id = opp.id
    where id = est.id
    returning * into est;
  else
    update public.opportunities
    set
      stage = 'awarded',
      win_probability = 100,
      value = v_total,
      next_step = 'Job sold. Start precon.'
    where id = est.opportunity_id
    returning * into opp;
  end if;

  select j.id into v_job_id
  from public.jobs j
  where j.opportunity_id = opp.id
  limit 1;

  if v_job_id is null then
    v_code := coalesce(nullif(opp.code, ''), est.number);
    insert into public.jobs (
      company_id,
      opportunity_id,
      name,
      client_id,
      primary_contact_id,
      status,
      contract_value,
      start_date,
      location,
      project_manager,
      superintendent,
      owner_staff_id,
      code
    ) values (
      est.company_id,
      opp.id,
      opp.name,
      opp.client_id,
      opp.primary_contact_id,
      'precon',
      v_total,
      current_date,
      opp.location,
      coalesce(opp.estimator, ''),
      '',
      opp.owner_staff_id,
      v_code
    )
    returning id into v_job_id;
  else
    update public.jobs
    set contract_value = v_total
    where id = v_job_id;
  end if;

  if v_job_id is not null and est.job_id is distinct from v_job_id then
    update public.estimates set job_id = v_job_id where id = est.id
    returning * into est;
  end if;

  return jsonb_build_object(
    'ok', true,
    'fully_signed', true,
    'newly_accepted', not v_was_accepted,
    'status', est.status,
    'estimate_id', est.id,
    'job_id', coalesce(v_job_id, est.job_id),
    'opportunity_id', est.opportunity_id,
    'total', v_total
  );
end;
$$;

revoke all on function public.finalize_estimate_acceptance(uuid) from public;
grant execute on function public.finalize_estimate_acceptance(uuid) to authenticated;

create or replace function public.record_estimate_signature(
  p_estimate_id uuid,
  p_signer_name text,
  p_signature_storage_path text,
  p_client_event_id uuid,
  p_signer_email text default null,
  p_signed_pdf_path text default null,
  p_method text default 'in_person',
  p_signer_role text default 'primary'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  est public.estimates%rowtype;
  v_company uuid;
  v_staff uuid;
  v_name text;
  v_image text;
  v_method text;
  v_role text;
  v_needs_second boolean;
  v_event public.estimate_signature_events%rowtype;
  v_finalize jsonb;
  v_snapshot jsonb;
begin
  v_company := public.current_company_id();
  if v_company is null then
    return jsonb_build_object('ok', false, 'error', 'Not signed in.');
  end if;
  if p_estimate_id is null then
    return jsonb_build_object('ok', false, 'error', 'Estimate id is required.');
  end if;
  if p_client_event_id is null then
    return jsonb_build_object('ok', false, 'error', 'Client event id is required.');
  end if;

  select * into v_event
  from public.estimate_signature_events
  where id = p_client_event_id;
  if found then
    if v_event.company_id is distinct from v_company or v_event.estimate_id is distinct from p_estimate_id then
      return jsonb_build_object('ok', false, 'error', 'Client event id belongs to another signature.');
    end if;
    select * into est from public.estimates where id = p_estimate_id and company_id = v_company;
    return jsonb_build_object(
      'ok', true,
      'duplicate', true,
      'event_id', v_event.id,
      'estimate_id', p_estimate_id,
      'status', coalesce(est.status, 'accepted'),
      'newly_accepted', false,
      'job_id', est.job_id,
      'opportunity_id', est.opportunity_id,
      'signer_role', coalesce(nullif(v_event.signer_role, ''), 'primary'),
      'method', coalesce(nullif(v_event.delivery_channel, ''), 'in_person')
    );
  end if;

  v_name := trim(coalesce(p_signer_name, ''));
  if length(v_name) < 2 then
    return jsonb_build_object('ok', false, 'error', 'Signer name is required.');
  end if;

  v_image := trim(coalesce(p_signature_storage_path, ''));
  if v_image = '' then
    return jsonb_build_object('ok', false, 'error', 'Signature storage path is required.');
  end if;
  -- Accept either a PNG data URL (web pad) or an uploaded object key / URL (mobile).
  if v_image like 'data:image/png;base64,%' then
    if length(v_image) < 100 or length(v_image) > 200000 then
      return jsonb_build_object('ok', false, 'error', 'A drawn signature is required.');
    end if;
  elsif length(v_image) < 3 or length(v_image) > 2000 then
    return jsonb_build_object('ok', false, 'error', 'Signature storage path is invalid.');
  end if;

  v_method := lower(trim(coalesce(nullif(p_method, ''), 'in_person')));
  if v_method not in ('in_person', 'remote', 'drawn', 'typed', 'upload', 'paper') then
    v_method := 'in_person';
  end if;

  v_role := lower(trim(coalesce(nullif(p_signer_role, ''), 'primary')));
  if v_role not in ('primary', 'second') then
    v_role := 'primary';
  end if;

  select * into est
  from public.estimates
  where id = p_estimate_id
    and company_id = v_company
  limit 1;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'Estimate not found.');
  end if;
  if est.status = 'declined' then
    return jsonb_build_object('ok', false, 'error', 'This estimate was declined.');
  end if;

  v_needs_second := est.second_contact_id is not null;
  if v_role = 'second' and not v_needs_second then
    return jsonb_build_object('ok', false, 'error', 'This proposal does not need a second signature.');
  end if;

  -- Role already signed with a different client event id: mirror share-link
  -- idempotency (return current state, write no second event).
  if v_role = 'primary' and coalesce(est.signature_image, '') <> '' then
    return jsonb_build_object(
      'ok', true,
      'duplicate', true,
      'event_id', p_client_event_id,
      'estimate_id', est.id,
      'status', est.status,
      'newly_accepted', false,
      'job_id', est.job_id,
      'opportunity_id', est.opportunity_id,
      'signer_role', 'primary',
      'method', v_method
    );
  end if;

  if v_role = 'second' and coalesce(est.second_signature_image, '') <> '' then
    return jsonb_build_object(
      'ok', true,
      'duplicate', true,
      'event_id', p_client_event_id,
      'estimate_id', est.id,
      'status', est.status,
      'newly_accepted', false,
      'job_id', est.job_id,
      'opportunity_id', est.opportunity_id,
      'signer_role', 'second',
      'method', v_method
    );
  end if;

  if v_role = 'second' then
    update public.estimates
    set
      second_accepted_at = coalesce(second_accepted_at, now()),
      second_signature_name = v_name,
      second_signature_image = v_image
    where id = est.id
    returning * into est;
  else
    update public.estimates
    set
      accepted_at = coalesce(accepted_at, now()),
      signature_name = v_name,
      signature_image = v_image
    where id = est.id
    returning * into est;
  end if;

  v_staff := public.current_staff_id();
  v_snapshot := jsonb_build_object(
    'estimateId', est.id,
    'number', est.number,
    'name', est.name,
    'signedPdfPath', coalesce(p_signed_pdf_path, ''),
    'signatureStoragePath', v_image,
    'method', v_method,
    'signerEmail', trim(coalesce(p_signer_email, ''))
  );

  insert into public.estimate_signature_events (
    id,
    company_id,
    estimate_id,
    kind,
    signer_role,
    contact_id,
    signer_name,
    delivery_channel,
    delivery_to,
    consent_text,
    consent_version,
    document_snapshot,
    captured_in_office,
    staff_id
  ) values (
    p_client_event_id,
    v_company,
    est.id,
    'signed',
    v_role,
    case when v_role = 'second' then est.second_contact_id else est.contact_id end,
    v_name,
    v_method,
    trim(coalesce(p_signer_email, '')),
    'In-person signature recorded on device.',
    'mobile-in-person',
    v_snapshot,
    true,
    v_staff
  )
  on conflict (id) do nothing;

  select * into v_event from public.estimate_signature_events where id = p_client_event_id;

  v_finalize := public.finalize_estimate_acceptance(est.id);

  return jsonb_build_object(
    'ok', true,
    'duplicate', false,
    'event_id', coalesce(v_event.id, p_client_event_id),
    'estimate_id', est.id,
    'status', coalesce(v_finalize->>'status', est.status),
    'newly_accepted', coalesce((v_finalize->>'newly_accepted')::boolean, false),
    'fully_signed', coalesce((v_finalize->>'fully_signed')::boolean, false),
    'job_id', nullif(v_finalize->>'job_id', '')::uuid,
    'opportunity_id', nullif(v_finalize->>'opportunity_id', '')::uuid,
    'signer_role', v_role,
    'method', v_method,
    'total', nullif(v_finalize->>'total', '')::numeric
  );
end;
$$;

revoke all on function public.record_estimate_signature(uuid, text, text, uuid, text, text, text, text) from public;
grant execute on function public.record_estimate_signature(uuid, text, text, uuid, text, text, text, text) to authenticated;

notify pgrst, 'reload schema';
