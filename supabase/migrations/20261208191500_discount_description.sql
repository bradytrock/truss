-- Optional label for the document-level discount (estimates + templates).
-- Shown on proposals/PDFs and used as the discount line description when converting to an invoice.
-- Fall back to "Discount" / "Discount (n%)" when blank.

alter table public.estimates
  add column if not exists discount_description text not null default '';

alter table public.estimate_templates
  add column if not exists discount_description text not null default '';

create or replace function public.estimate_discount_line_label(
  p_kind text,
  p_value numeric,
  p_description text
) returns text
language sql
immutable
as $$
  select case
    when nullif(trim(coalesce(p_description, '')), '') is not null
      then trim(p_description)
    when coalesce(p_kind, 'percent') = 'percent'
      then 'Discount (' || trim(to_char(coalesce(p_value, 0), 'FM999990.###')) || '%)'
    else 'Discount'
  end;
$$;

revoke all on function public.estimate_discount_line_label(text, numeric, text) from public;
grant execute on function public.estimate_discount_line_label(text, numeric, text) to anon, authenticated;


create or replace function public.shared_estimate(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  est public.estimates%rowtype;
  company public.companies%rowtype;
  contact_name text;
  contact_phone text;
  contact_email text;
  second_name text;
  second_phone text;
  second_email text;
  customer_name text;
  work_market text;
  v_token text;
  v_role text;
begin
  if p_token is null or length(trim(p_token)) < 6 then
    return null;
  end if;
  v_token := trim(p_token);
  select * into est
  from public.estimates
  where share_token = v_token
     or (second_share_token <> '' and second_share_token = v_token)
  limit 1;
  if not found then
    return null;
  end if;

  if est.second_contact_id is not null
     and est.second_share_token <> ''
     and est.second_share_token = v_token
     and est.share_token is distinct from v_token then
    v_role := 'second';
  else
    v_role := 'primary';
  end if;

  if est.status = 'sent' then
    update public.estimates set status = 'viewed' where id = est.id;
    est.status := 'viewed';
  end if;

  select * into company from public.companies where id = est.company_id;
  select c.name, c.phone, c.email
    into contact_name, contact_phone, contact_email
  from public.contacts c
  where c.id = coalesce(
    est.contact_id,
    (select j.primary_contact_id from public.jobs j where j.id = est.job_id),
    (select o.primary_contact_id from public.opportunities o where o.id = est.opportunity_id)
  );
  select c.name, c.phone, c.email
    into second_name, second_phone, second_email
  from public.contacts c
  where c.id = est.second_contact_id;
  customer_name := coalesce(contact_name, 'Homeowner');
  if second_name is not null and second_name <> '' and second_name is distinct from contact_name then
    customer_name := customer_name || ' and ' || second_name;
  end if;
  select coalesce(
    (select nullif(j.market, '') from public.jobs j where j.id = est.job_id),
    (select nullif(o.market, '') from public.opportunities o where o.id = est.opportunity_id),
    'residential'
  ) into work_market;
  return jsonb_build_object(
    'customer', customer_name,
    'customerPhone', coalesce(contact_phone, ''),
    'customerEmail', coalesce(contact_email, ''),
    'primaryCustomer', coalesce(contact_name, 'Homeowner'),
    'secondCustomer', second_name,
    'secondCustomerPhone', coalesce(second_phone, ''),
    'secondCustomerEmail', coalesce(second_email, ''),
    'viewerSigner', v_role,
    'market', work_market,
    'company', jsonb_build_object(
      'name', coalesce(company.name, ''),
      'slug', coalesce(company.slug, ''),
      'phone', coalesce(company.phone, ''),
      'email', coalesce(company.email, ''),
      'website', coalesce(company.website, ''),
      'street', coalesce(company.street, ''),
      'city', coalesce(company.city, ''),
      'state', coalesce(company.state, ''),
      'postalCode', coalesce(company.postal_code, ''),
      'licenseNumber', coalesce(company.license_number, ''),
      'logoUrl', coalesce(company.logo_url, ''),
      'paymentVenmo', coalesce(company.payment_venmo, ''),
      'paymentZelle', coalesce(company.payment_zelle, ''),
      'paymentCashapp', coalesce(company.payment_cashapp, ''),
      'paymentPaypal', coalesce(company.payment_paypal, ''),
      'paymentNote', coalesce(company.payment_note, '')
    ),
    'projectManager', public.document_project_manager(est.company_id, est.job_id, est.opportunity_id),
    'estimate', jsonb_build_object(
      'id', est.id,
      'number', est.number,
      'name', est.name,
      'clientId', est.client_id,
      'opportunityId', est.opportunity_id,
      'jobId', est.job_id,
      'contactId', est.contact_id,
      'secondContactId', est.second_contact_id,
      'status', est.status,
      'notes', coalesce(est.notes, ''),
      'validUntil', est.valid_until,
      'sentAt', est.sent_at,
      'acceptedAt', est.accepted_at,
      'secondAcceptedAt', est.second_accepted_at,
      'ownerSignedAt', est.owner_signed_at,
      'ownerSignedName', est.owner_signed_name,
      'ownerSignedImage', coalesce(est.owner_signed_image, ''),
      'ownerSignedStaffId', est.owner_signed_staff_id,
      'ownerSignedTitle', coalesce(est.owner_signed_title, ''),
      'createdAt', est.created_at,
      'taxRate', case when work_market = 'commercial' then est.tax_rate else 0 end,
      'discountKind', est.discount_kind,
      'discountValue', est.discount_value,
      'discountDescription', coalesce(est.discount_description, ''),
      'depositKind', est.deposit_kind,
      'depositValue', est.deposit_value,
      'marginPercent', coalesce(est.margin_percent, 0),
      'intro', est.intro,
      'terms', est.terms,
      'street', est.street,
      'city', est.city,
      'state', est.state,
      'postalCode', est.postal_code,
      'shareToken', est.share_token,
      'secondShareToken', est.second_share_token,
      'signatureName', coalesce(est.signature_name, ''),
      'signatureImage', coalesce(est.signature_image, ''),
      'secondSignatureName', coalesce(est.second_signature_name, ''),
      'secondSignatureImage', coalesce(est.second_signature_image, ''),
      'subtotalOverride', est.subtotal_override,
      'hideLinePrices', coalesce(est.hide_line_prices, false),
      'packageMode', coalesce(est.package_mode, ''),
      'selectedPackage', coalesce(est.selected_package, 'better'),
      'signedContractFileId', est.signed_contract_file_id,
      'signedContractFileName', coalesce((
        select f.name from public.job_files f where f.id = est.signed_contract_file_id
      ), '')
    ),
    'lines', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', line.id,
        'estimateId', line.estimate_id,
        'catalogItemId', line.catalog_item_id,
        'title', line.title,
        'description', line.description,
        'quantity', line.quantity,
        'unit', line.unit,
        'unitCost', line.unit_cost,
        'sortOrder', line.sort_order,
        'groupName', line.group_name,
        'optional', line.optional,
        'selected', line.selected,
        'taxable', line.taxable,
        'package', coalesce(line.package, ''),
        'photoIds', coalesce(line.photo_ids, '{}'::uuid[]),
        'photos', (
          select coalesce(jsonb_agg(
            jsonb_build_object(
              'id', photo.id,
              'imageUrl', photo.image_url,
              'caption', coalesce(photo.caption, '')
            ) order by ord.ord
          ), '[]'::jsonb)
          from unnest(coalesce(line.photo_ids, '{}'::uuid[])) with ordinality as ord(id, ord)
          join public.job_photos photo on photo.id = ord.id
        )
      ) order by line.sort_order)
      from public.estimate_lines line
      where line.estimate_id = est.id
    ), '[]'::jsonb),
    'payments', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', payment.id,
        'invoiceId', payment.invoice_id,
        'jobId', payment.job_id,
        'estimateId', payment.estimate_id,
        'amount', payment.amount,
        'method', payment.method,
        'paidAt', payment.paid_at,
        'reference', payment.reference,
        'postingStatus', payment.posting_status
      ) order by payment.paid_at)
      from public.payments payment
      where payment.estimate_id = est.id
        and payment.posting_status in ('pending', 'posted')
    ), '[]'::jsonb),
    'files', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', attachment.id,
        'name', attachment.name,
        'mimeType', coalesce(attachment.mime_type, ''),
        'sizeBytes', coalesce(attachment.size_bytes, 0),
        'url', coalesce(attachment.url, ''),
        'storagePath', coalesce(attachment.storage_path, ''),
        'createdAt', attachment.created_at
      ) order by attachment.created_at)
      from public.estimate_files attachment
      where attachment.estimate_id = est.id
        and attachment.company_id = est.company_id
    ), '[]'::jsonb)
  );
end;
$$;

revoke all on function public.shared_estimate(text) from public;
grant execute on function public.shared_estimate(text) to anon, authenticated;


create or replace function public.convert_estimate_to_invoice(
  p_client_request_id uuid,
  p_estimate_id uuid,
  p_lines jsonb default null,
  p_name text default null,
  p_notes text default null,
  p_due_at date default null,
  p_terms text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company uuid;
  est public.estimates%rowtype;
  job public.jobs%rowtype;
  inv public.invoices%rowtype;
  v_number text;
  v_share text;
  v_terms text;
  v_name text;
  v_notes text;
  v_due date;
  v_lines jsonb;
  v_line jsonb;
  v_sort integer;
  v_line_subtotal numeric(14, 2);
  v_subtotal numeric(14, 2);
  v_discount numeric(14, 2);
  v_taxable numeric(14, 2);
  v_tax numeric(14, 2);
  v_desc text;
  v_qty numeric(14, 4);
  v_unit text;
  v_cost numeric(14, 2);
begin
  v_company := public.current_company_id();
  if v_company is null then
    return jsonb_build_object('ok', false, 'error', 'Not signed in.');
  end if;
  if p_client_request_id is null then
    return jsonb_build_object('ok', false, 'error', 'Client request id is required.');
  end if;
  if p_estimate_id is null then
    return jsonb_build_object('ok', false, 'error', 'Estimate id is required.');
  end if;

  select * into inv
  from public.invoices
  where company_id = v_company
    and client_request_id = p_client_request_id
  limit 1;
  if found then
    return jsonb_build_object(
      'ok', true,
      'duplicate', true,
      'invoice_id', inv.id,
      'number', inv.number,
      'draw_kind', inv.draw_kind,
      'draw_index', inv.draw_index,
      'estimate_id', inv.estimate_id,
      'job_id', inv.job_id,
      'status', inv.status,
      'due_at', inv.due_at,
      'name', inv.name,
      'share_token', inv.share_token
    );
  end if;

  select * into est
  from public.estimates
  where id = p_estimate_id
    and company_id = v_company
  limit 1;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'Estimate not found.');
  end if;

  if est.job_id is not null then
    select * into job from public.jobs where id = est.job_id and company_id = v_company;
  end if;
  if not found and est.opportunity_id is not null then
    select * into job
    from public.jobs
    where opportunity_id = est.opportunity_id
      and company_id = v_company
    limit 1;
  end if;

  if p_lines is not null and jsonb_typeof(p_lines) = 'array' and jsonb_array_length(p_lines) > 0 then
    v_lines := p_lines;
  else
    -- Copy included estimate lines (package-aware). Lump-sum / discount / tax
    -- match the web invoiceLinesFromEstimate shape when possible.
    select coalesce(sum(line.quantity * line.unit_cost), 0) into v_line_subtotal
    from public.estimate_lines line
    where line.estimate_id = est.id
      and (coalesce(line.optional, false) = false or coalesce(line.selected, true) = true)
      and (
        coalesce(est.package_mode, '') <> 'gbb'
        or coalesce(line.package, '') = ''
        or line.package = coalesce(est.selected_package, 'better')
      );

    if v_line_subtotal <= 0 and est.subtotal_override is null then
      return jsonb_build_object('ok', false, 'error', 'Add at least one included line before converting.');
    end if;

    if est.subtotal_override is not null or coalesce(est.hide_line_prices, false) then
      if est.subtotal_override is not null then
        v_subtotal := round(est.subtotal_override::numeric, 2);
      else
        v_subtotal := round(v_line_subtotal * (1 + greatest(coalesce(est.margin_percent, 0), 0) / 100.0), 2);
      end if;
      v_lines := jsonb_build_array(
        jsonb_build_object(
          'description', coalesce(nullif(trim(est.name), ''), 'Contract work'),
          'quantity', 1,
          'unit', '',
          'unit_cost', v_subtotal,
          'sort_order', 0
        )
      );
    else
      select coalesce(
        jsonb_agg(
          jsonb_build_object(
            'description', case
              when coalesce(nullif(trim(line.description), ''), '') <> ''
                   and coalesce(nullif(trim(line.title), ''), '') <> ''
                   and trim(line.description) is distinct from trim(line.title)
                then trim(line.title) || E'\n\n' || trim(line.description)
              else coalesce(nullif(trim(line.title), ''), nullif(trim(line.description), ''), 'Item')
            end,
            'quantity', line.quantity,
            'unit', coalesce(line.unit, ''),
            'unit_cost', line.unit_cost,
            'sort_order', coalesce(line.sort_order, 0)
          )
          order by coalesce(line.sort_order, 0), line.id
        ),
        '[]'::jsonb
      )
      into v_lines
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
    end if;

    if coalesce(est.discount_kind, 'percent') = 'percent' then
      v_discount := round(v_subtotal * coalesce(est.discount_value, 0) / 100, 2);
    else
      v_discount := least(v_subtotal, coalesce(est.discount_value, 0));
    end if;
    v_discount := coalesce(v_discount, 0);

    if v_discount > 0 then
      v_lines := v_lines || jsonb_build_array(
        jsonb_build_object(
          'description', public.estimate_discount_line_label(
            est.discount_kind,
            est.discount_value,
            est.discount_description
          ),
          'quantity', 1,
          'unit', '',
          'unit_cost', -v_discount,
          'sort_order', jsonb_array_length(v_lines)
        )
      );
    end if;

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

    v_tax := 0;
    if v_subtotal > 0 then
      v_tax := round(
        greatest(0, v_taxable - v_discount * (v_taxable / v_subtotal)) * coalesce(est.tax_rate, 0) / 100,
        2
      );
    end if;

    if v_tax > 0 then
      v_lines := v_lines || jsonb_build_array(
        jsonb_build_object(
          'description', 'Tax (' || trim(to_char(coalesce(est.tax_rate, 0), 'FM999990.###')) || '%)',
          'quantity', 1,
          'unit', '',
          'unit_cost', v_tax,
          'sort_order', jsonb_array_length(v_lines)
        )
      );
    end if;
  end if;

  if v_lines is null or jsonb_typeof(v_lines) <> 'array' or jsonb_array_length(v_lines) = 0 then
    return jsonb_build_object('ok', false, 'error', 'Add at least one included line before converting.');
  end if;

  v_name := coalesce(nullif(trim(p_name), ''), nullif(trim(est.name), ''), 'Invoice');
  v_notes := coalesce(p_notes, est.notes, '');
  v_due := coalesce(p_due_at, (current_date + 30));
  if p_terms is not null then
    v_terms := p_terms;
  else
    select coalesce(c.default_invoice_terms, '') into v_terms
    from public.companies c
    where c.id = v_company;
  end if;

  v_number := public.allocate_invoice_number(v_company);
  v_share := encode(extensions.gen_random_bytes(16), 'hex');

  begin
    insert into public.invoices (
      company_id,
      number,
      name,
      client_id,
      job_id,
      estimate_id,
      status,
      issued_at,
      due_at,
      notes,
      terms,
      share_token,
      qb_status,
      draw_kind,
      draw_index,
      client_request_id
    ) values (
      v_company,
      v_number,
      v_name,
      coalesce(est.client_id, job.client_id),
      coalesce(job.id, est.job_id),
      est.id,
      'draft',
      current_date,
      v_due,
      v_notes,
      coalesce(v_terms, ''),
      v_share,
      'not_in_qb',
      '',
      null,
      p_client_request_id
    )
    returning * into inv;
  exception
    when unique_violation then
      select * into inv
      from public.invoices
      where company_id = v_company and client_request_id = p_client_request_id
      limit 1;
      if found then
        return jsonb_build_object(
          'ok', true,
          'duplicate', true,
          'invoice_id', inv.id,
          'number', inv.number,
          'draw_kind', inv.draw_kind,
          'draw_index', inv.draw_index,
          'estimate_id', inv.estimate_id,
          'job_id', inv.job_id,
          'status', inv.status,
          'due_at', inv.due_at,
          'name', inv.name,
          'share_token', inv.share_token
        );
      end if;
      raise;
  end;

  v_sort := 0;
  for v_line in
    select value from jsonb_array_elements(v_lines) as t(value)
  loop
    v_desc := coalesce(
      nullif(trim(v_line->>'description'), ''),
      nullif(trim(v_line->>'title'), ''),
      'Item'
    );
    v_qty := coalesce((v_line->>'quantity')::numeric, 1);
    v_unit := coalesce(v_line->>'unit', '');
    v_cost := coalesce(
      (v_line->>'unit_cost')::numeric,
      (v_line->>'unitCost')::numeric,
      0
    );
    v_sort := coalesce(
      (v_line->>'sort_order')::integer,
      (v_line->>'sortOrder')::integer,
      v_sort
    );

    insert into public.invoice_lines (
      company_id,
      invoice_id,
      description,
      quantity,
      unit,
      unit_cost,
      sort_order
    ) values (
      v_company,
      inv.id,
      v_desc,
      v_qty,
      v_unit,
      round(v_cost, 2),
      v_sort
    );
    v_sort := v_sort + 1;
  end loop;

  return jsonb_build_object(
    'ok', true,
    'duplicate', false,
    'invoice_id', inv.id,
    'number', inv.number,
    'draw_kind', inv.draw_kind,
    'draw_index', inv.draw_index,
    'estimate_id', inv.estimate_id,
    'job_id', inv.job_id,
    'status', inv.status,
    'due_at', inv.due_at,
    'name', inv.name,
    'share_token', inv.share_token,
    'line_count', jsonb_array_length(v_lines)
  );
end;
$$;

revoke all on function public.convert_estimate_to_invoice(uuid, uuid, jsonb, text, text, date, text) from public;
grant execute on function public.convert_estimate_to_invoice(uuid, uuid, jsonb, text, text, date, text) to authenticated;

