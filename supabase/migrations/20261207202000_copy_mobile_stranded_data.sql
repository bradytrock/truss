-- Copy stranded mobile-only rows into truss web tables.
-- Mobile tables may be absent on a fresh bootstrap — every block is guarded.
-- Safe to re-run: upserts / ON CONFLICT / "where not already signed" checks.

-- ---------------------------------------------------------------------------
-- 1) insurance_claims (+ claim_supplements) → job_insurance
-- ---------------------------------------------------------------------------
do $migrate$
declare
  v_claim record;
  v_job_id uuid;
  v_status text;
  v_supplements jsonb;
  v_existing_id uuid;
  v_existing_supplements jsonb;
begin
  if to_regclass('public.insurance_claims') is null then
    raise notice 'insurance_claims absent; skip claim copy';
    return;
  end if;
  if to_regclass('public.job_insurance') is null then
    raise notice 'job_insurance absent; skip claim copy';
    return;
  end if;

  for v_claim in
    select c.*
    from public.insurance_claims c
    order by c.created_at asc nulls last, c.id asc
  loop
    select j.id into v_job_id
    from public.jobs j
    where j.opportunity_id = v_claim.opportunity_id
    limit 1;

    if v_job_id is null then
      raise notice 'skip insurance_claims % — no job for opportunity %', v_claim.id, v_claim.opportunity_id;
      continue;
    end if;

    v_status := case lower(coalesce(v_claim.status, ''))
      when 'intake' then 'intake'
      when 'inspected' then 'inspected'
      when 'estimate_sent' then 'estimate_sent'
      when 'supplementing' then 'supplementing'
      when 'approved' then 'approved'
      when 'depreciation' then 'depreciation'
      when 'closed' then 'closed'
      when 'denied' then 'denied'
      when 'filed' then 'intake'
      when 'requested' then 'intake'
      else 'intake'
    end;

    v_supplements := '[]'::jsonb;
    if to_regclass('public.claim_supplements') is not null then
      select coalesce(
        jsonb_agg(
          jsonb_build_object(
            'id', s.id::text,
            'title', coalesce(nullif(s.description, ''), 'Supplement'),
            'status', case lower(coalesce(s.status, ''))
              when 'draft' then 'draft'
              when 'submitted' then 'submitted'
              when 'approved' then 'approved'
              when 'partial' then 'partial'
              when 'denied' then 'denied'
              when 'requested' then 'submitted'
              else 'submitted'
            end,
            'requested', coalesce(s.amount, 0),
            'approved', 0,
            'submittedAt', case
              when s.submitted_on is null then null
              else (s.submitted_on::timestamptz)::text
            end,
            'decidedAt', null,
            'notes', ''
          )
          order by s.created_at asc nulls last, s.id asc
        ),
        '[]'::jsonb
      )
      into v_supplements
      from public.claim_supplements s
      where s.claim_id = v_claim.id;
    end if;

    select ji.id, ji.supplements
      into v_existing_id, v_existing_supplements
    from public.job_insurance ji
    where ji.job_id = v_job_id
    limit 1;

    if v_existing_id is null then
      insert into public.job_insurance (
        id,
        company_id,
        job_id,
        carrier,
        claim_number,
        date_of_loss,
        status,
        deductible,
        rcv,
        acv,
        adjuster_name,
        adjuster_email,
        adjuster_phone,
        notes,
        supplements,
        updated_at
      ) values (
        v_claim.id,
        v_claim.company_id,
        v_job_id,
        coalesce(v_claim.carrier, ''),
        coalesce(v_claim.claim_number, ''),
        v_claim.date_of_loss,
        v_status,
        coalesce(v_claim.deductible, 0),
        coalesce(v_claim.rcv, 0),
        coalesce(v_claim.acv, 0),
        coalesce(v_claim.adjuster_name, ''),
        coalesce(v_claim.adjuster_email, ''),
        coalesce(v_claim.adjuster_phone, ''),
        coalesce(v_claim.notes, ''),
        coalesce(v_supplements, '[]'::jsonb),
        coalesce(v_claim.updated_at, now())
      );
    else
      -- Merge missing supplements by id; do not wipe web edits.
      update public.job_insurance ji
      set
        carrier = case when coalesce(ji.carrier, '') = '' then coalesce(v_claim.carrier, '') else ji.carrier end,
        claim_number = case when coalesce(ji.claim_number, '') = '' then coalesce(v_claim.claim_number, '') else ji.claim_number end,
        date_of_loss = coalesce(ji.date_of_loss, v_claim.date_of_loss),
        deductible = case when coalesce(ji.deductible, 0) = 0 then coalesce(v_claim.deductible, 0) else ji.deductible end,
        rcv = case when coalesce(ji.rcv, 0) = 0 then coalesce(v_claim.rcv, 0) else ji.rcv end,
        acv = case when coalesce(ji.acv, 0) = 0 then coalesce(v_claim.acv, 0) else ji.acv end,
        adjuster_name = case when coalesce(ji.adjuster_name, '') = '' then coalesce(v_claim.adjuster_name, '') else ji.adjuster_name end,
        adjuster_email = case when coalesce(ji.adjuster_email, '') = '' then coalesce(v_claim.adjuster_email, '') else ji.adjuster_email end,
        adjuster_phone = case when coalesce(ji.adjuster_phone, '') = '' then coalesce(v_claim.adjuster_phone, '') else ji.adjuster_phone end,
        notes = case when coalesce(ji.notes, '') = '' then coalesce(v_claim.notes, '') else ji.notes end,
        supplements = (
          select coalesce(jsonb_agg(elem), '[]'::jsonb)
          from (
            select distinct on (elem->>'id') elem
            from jsonb_array_elements(
              coalesce(v_existing_supplements, '[]'::jsonb) || coalesce(v_supplements, '[]'::jsonb)
            ) as t(elem)
            order by elem->>'id', 1
          ) merged
        ),
        updated_at = greatest(coalesce(ji.updated_at, now()), coalesce(v_claim.updated_at, now()))
      where ji.id = v_existing_id;
    end if;
  end loop;
end;
$migrate$;

-- ---------------------------------------------------------------------------
-- 2) contract_signoffs → estimate signature fields + estimate_signature_events
-- ---------------------------------------------------------------------------
do $migrate$
declare
  v_row record;
  est public.estimates%rowtype;
  v_image text;
  v_role text;
  v_needs_second boolean;
begin
  if to_regclass('public.contract_signoffs') is null then
    raise notice 'contract_signoffs absent; skip signature copy';
    return;
  end if;
  if to_regclass('public.estimate_signature_events') is null then
    raise notice 'estimate_signature_events absent; skip signature copy';
    return;
  end if;

  for v_row in
    select s.*
    from public.contract_signoffs s
    where s.estimate_id is not null
      and lower(coalesce(s.status, '')) in ('signed', 'completed', '')
    order by coalesce(s.signed_at, s.created_at) asc nulls last, s.id asc
  loop
    select * into est from public.estimates where id = v_row.estimate_id;
    if not found then
      continue;
    end if;

    -- Skip when web already has a homeowner signature for this role.
    v_role := lower(trim(coalesce(nullif(v_row.signer_role, ''), 'primary')));
    if v_role not in ('primary', 'second') then
      v_role := 'primary';
    end if;
    v_needs_second := est.second_contact_id is not null;
    if v_role = 'second' and not v_needs_second then
      v_role := 'primary';
    end if;

    if v_role = 'primary'
       and (coalesce(est.signature_image, '') <> '' or est.accepted_at is not null) then
      -- Still ensure an audit row exists for this mobile signoff id.
      null;
    elsif v_role = 'second'
       and (coalesce(est.second_signature_image, '') <> '' or est.second_accepted_at is not null) then
      null;
    else
      v_image := coalesce(
        nullif(trim(v_row.signature_storage_path), ''),
        nullif(trim(v_row.signature_url), ''),
        nullif(trim(v_row.contract_storage_path), ''),
        nullif(trim(v_row.contract_url), ''),
        'mobile-signoff:' || v_row.id::text
      );

      if v_role = 'second' then
        update public.estimates
        set
          second_accepted_at = coalesce(second_accepted_at, coalesce(v_row.signed_at, v_row.completed_at, v_row.created_at, now())),
          second_signature_name = case
            when coalesce(second_signature_name, '') = '' then coalesce(nullif(trim(v_row.signer_name), ''), 'Homeowner')
            else second_signature_name
          end,
          second_signature_image = case
            when coalesce(second_signature_image, '') = '' then v_image
            else second_signature_image
          end,
          status = case
            when status = 'declined' then status
            when second_contact_id is null or coalesce(signature_image, '') <> '' or accepted_at is not null
              then 'accepted'
            else status
          end
        where id = est.id;
      else
        update public.estimates
        set
          accepted_at = coalesce(accepted_at, coalesce(v_row.signed_at, v_row.completed_at, v_row.created_at, now())),
          signature_name = case
            when coalesce(signature_name, '') = '' then coalesce(nullif(trim(v_row.signer_name), ''), 'Homeowner')
            else signature_name
          end,
          signature_image = case
            when coalesce(signature_image, '') = '' then v_image
            else signature_image
          end,
          status = case
            when status = 'declined' then status
            when second_contact_id is null
              or coalesce(second_signature_image, '') <> ''
              or second_accepted_at is not null
              then 'accepted'
            else status
          end
        where id = est.id;
      end if;

      -- Apply win side effects when this copy completes the signature.
      perform public.finalize_estimate_acceptance(est.id);
    end if;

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
      staff_id,
      created_at
    ) values (
      v_row.id,
      v_row.company_id,
      v_row.estimate_id,
      'signed',
      v_role,
      v_row.contact_id,
      coalesce(nullif(trim(v_row.signer_name), ''), 'Homeowner'),
      coalesce(nullif(trim(v_row.method), ''), 'in_person'),
      coalesce(v_row.signer_email, ''),
      'Copied from mobile contract_signoffs.',
      'mobile-migration',
      jsonb_build_object(
        'source', 'contract_signoffs',
        'signedPdfPath', coalesce(v_row.contract_storage_path, ''),
        'signatureStoragePath', coalesce(v_row.signature_storage_path, ''),
        'contractUrl', coalesce(v_row.contract_url, ''),
        'signatureUrl', coalesce(v_row.signature_url, '')
      ),
      true,
      null,
      coalesce(v_row.signed_at, v_row.completed_at, v_row.created_at, now())
    )
    on conflict (id) do nothing;
  end loop;
end;
$migrate$;

-- ---------------------------------------------------------------------------
-- 3) crew_locations → staff_device_locations (profile → team_members.id)
-- ---------------------------------------------------------------------------
do $migrate$
begin
  if to_regclass('public.crew_locations') is null then
    raise notice 'crew_locations absent; skip location copy';
    return;
  end if;
  if to_regclass('public.staff_device_locations') is null then
    raise notice 'staff_device_locations absent; skip location copy';
    return;
  end if;

  insert into public.staff_device_locations (
    company_id,
    staff_id,
    lat,
    lng,
    accuracy,
    heading,
    updated_at
  )
  select
    cl.company_id,
    p.staff_id,
    cl.lat,
    cl.lng,
    cl.accuracy_m,
    cl.heading,
    cl.updated_at
  from public.crew_locations cl
  join public.profiles p
    on p.id = cl.profile_id
   and p.staff_id is not null
  on conflict (company_id, staff_id) do update
    set
      lat = excluded.lat,
      lng = excluded.lng,
      accuracy = excluded.accuracy,
      heading = excluded.heading,
      updated_at = greatest(staff_device_locations.updated_at, excluded.updated_at)
  where staff_device_locations.updated_at < excluded.updated_at
     or staff_device_locations.updated_at is null;
end;
$migrate$;

-- ---------------------------------------------------------------------------
-- 4) job_expenses → expenses
-- ---------------------------------------------------------------------------
do $migrate$
declare
  v_row record;
  v_job_id uuid;
  v_number text;
  v_seq integer;
  v_method text;
  v_account text;
  v_created_by text;
begin
  if to_regclass('public.job_expenses') is null then
    raise notice 'job_expenses absent; skip expense copy';
    return;
  end if;
  if to_regclass('public.expenses') is null then
    raise notice 'expenses absent; skip expense copy';
    return;
  end if;

  for v_row in
    select e.*
    from public.job_expenses e
    order by e.created_at asc nulls last, e.id asc
  loop
    if exists (select 1 from public.expenses x where x.id = v_row.id) then
      continue;
    end if;

    v_job_id := v_row.job_id;
    if v_job_id is null and v_row.opportunity_id is not null then
      select j.id into v_job_id
      from public.jobs j
      where j.opportunity_id = v_row.opportunity_id
      limit 1;
    end if;

    v_method := case lower(coalesce(v_row.payment_method, ''))
      when 'credit_card' then 'credit_card'
      when 'cash' then 'cash'
      when 'check' then 'check'
      when 'ach' then 'ach'
      when 'other' then 'other'
      else 'credit_card'
    end;

    v_account := coalesce(nullif(trim(v_row.account), ''), 'materials');

    select coalesce(p.full_name, '') into v_created_by
    from public.profiles p
    where p.id = v_row.created_by;

    select coalesce(max(substring(x.number from '(\d+)$')::integer), 1000)
      into v_seq
    from public.expenses x
    where x.company_id = v_row.company_id
      and x.number ~ '^EXP-[0-9]+$';

    v_number := 'EXP-' || (v_seq + 1)::text;

    begin
      insert into public.expenses (
        id,
        company_id,
        number,
        invoice_number,
        job_id,
        vendor,
        account,
        amount,
        incurred_at,
        method,
        memo,
        receipt_url,
        receipt_storage_path,
        qb_status,
        qb_txn_id,
        created_at,
        created_by
      ) values (
        v_row.id,
        v_row.company_id,
        v_number,
        coalesce(v_row.ref_number, ''),
        v_job_id,
        coalesce(v_row.vendor_name, ''),
        v_account,
        coalesce(v_row.amount, 0) + coalesce(v_row.tax_amount, 0),
        coalesce(v_row.txn_date, current_date),
        v_method,
        coalesce(v_row.memo, ''),
        coalesce(nullif(v_row.receipt_url, ''), 'mobile-migrated'),
        nullif(v_row.receipt_storage_path, ''),
        case
          when coalesce(v_row.qb_txn_id, '') <> '' then 'entered'
          when lower(coalesce(v_row.accounting_status, '')) in ('in_qb', 'entered') then 'entered'
          else 'not_in_qb'
        end,
        coalesce(v_row.qb_txn_id, ''),
        coalesce(v_row.created_at, now()),
        coalesce(v_created_by, '')
      );
    exception
      when unique_violation then
        -- Number collision: bump and retry once with a random suffix space.
        v_number := 'EXP-' || (v_seq + 1 + floor(random() * 50)::int)::text;
        insert into public.expenses (
          id,
          company_id,
          number,
          invoice_number,
          job_id,
          vendor,
          account,
          amount,
          incurred_at,
          method,
          memo,
          receipt_url,
          receipt_storage_path,
          qb_status,
          qb_txn_id,
          created_at,
          created_by
        ) values (
          v_row.id,
          v_row.company_id,
          v_number,
          coalesce(v_row.ref_number, ''),
          v_job_id,
          coalesce(v_row.vendor_name, ''),
          v_account,
          coalesce(v_row.amount, 0) + coalesce(v_row.tax_amount, 0),
          coalesce(v_row.txn_date, current_date),
          v_method,
          coalesce(v_row.memo, ''),
          coalesce(nullif(v_row.receipt_url, ''), 'mobile-migrated'),
          nullif(v_row.receipt_storage_path, ''),
          case
            when coalesce(v_row.qb_txn_id, '') <> '' then 'entered'
            when lower(coalesce(v_row.accounting_status, '')) in ('in_qb', 'entered') then 'entered'
            else 'not_in_qb'
          end,
          coalesce(v_row.qb_txn_id, ''),
          coalesce(v_row.created_at, now()),
          coalesce(v_created_by, '')
        )
        on conflict (id) do nothing;
    end;
  end loop;
end;
$migrate$;
