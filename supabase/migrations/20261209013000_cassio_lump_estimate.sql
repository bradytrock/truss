-- Build a draft estimate from a texted scope breakdown and a lump-sum price.
-- The price is the customer subtotal. Line prices stay hidden. The draft is not sent.

alter table public.estimates
  add column if not exists subtotal_override numeric(14, 2);

alter table public.estimates
  add column if not exists hide_line_prices boolean not null default false;

create or replace function public.cassio_lump_estimate(
  p_token text,
  p_query text,
  p_lines jsonb,
  p_lump numeric,
  p_phone text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor jsonb;
  v_staff uuid;
  v_company uuid;
  v_role text;
  v_seat text;
  v_query text;
  v_count integer;
  v_job public.jobs%rowtype;
  v_seq integer;
  v_number text;
  v_estimate uuid;
  v_try integer;
  v_lines jsonb;
  v_lump numeric;
begin
  v_actor := public.cassio_acting_member(trim(coalesce(p_token, '')), coalesce(p_phone, ''));
  if coalesce(v_actor->>'ok', '') <> 'true' then
    return jsonb_build_object('ok', false, 'error', coalesce(v_actor->>'error', 'That phone is not on a Truss profile.'));
  end if;
  v_staff := nullif(v_actor->>'staffId', '')::uuid;
  v_company := nullif(v_actor->>'companyId', '')::uuid;
  v_role := coalesce(v_actor->>'role', '');
  v_seat := coalesce(v_actor->>'name', '');
  if v_role = 'business_development' then
    return jsonb_build_object('ok', false, 'error', 'This seat does not write estimates.');
  end if;

  v_query := trim(regexp_replace(coalesce(p_query, ''), '[%_\\]', '', 'g'));
  if length(v_query) < 2 then
    return jsonb_build_object('ok', false, 'error', 'Name the job.');
  end if;
  v_lump := round(coalesce(p_lump, 0), 2);
  if v_lump <= 0 then
    return jsonb_build_object('ok', false, 'error', 'Send the lump-sum price.');
  end if;
  if v_lump > 10000000 then
    return jsonb_build_object('ok', false, 'error', 'That price is too large.');
  end if;
  if jsonb_typeof(p_lines) is distinct from 'array' or jsonb_array_length(p_lines) = 0 then
    return jsonb_build_object('ok', false, 'error', 'Send the breakdown of what goes on the estimate.');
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

  select coalesce(max(substring(e.number from '(\d+)$')::integer), 1000)
    into v_seq
  from public.estimates e
  where e.company_id = v_company
    and e.number ~ '^EST-[0-9]+$';

  for v_try in 1..5 loop
    v_seq := v_seq + 1;
    v_number := 'EST-' || v_seq::text;
    begin
      insert into public.estimates (
        company_id, number, name, client_id, opportunity_id, job_id, contact_id,
        status, notes, valid_until, street, city, state, postal_code, share_token,
        intro, terms, tax_rate, discount_kind, discount_value, deposit_kind, deposit_value,
        package_mode, selected_package, margin_percent, subtotal_override, hide_line_prices
      )
      values (
        v_company,
        v_number,
        coalesce(nullif(v_job.name, ''), 'Estimate'),
        v_job.client_id,
        v_job.opportunity_id,
        v_job.id,
        v_job.primary_contact_id,
        'draft',
        'Lump-sum draft from a text.',
        (current_date + 30),
        coalesce(v_job.street, ''),
        coalesce(v_job.city, ''),
        coalesce(v_job.state, ''),
        coalesce(v_job.postal_code, ''),
        encode(extensions.gen_random_bytes(16), 'hex'),
        '',
        '',
        0,
        'percent',
        0,
        'percent',
        0,
        '',
        '',
        0,
        v_lump,
        true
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
    company_id, estimate_id, title, description, quantity, unit, unit_cost,
    sort_order, group_name, optional, selected, taxable, quantity_formula, measurement_key,
    coverage_amount, coverage_unit, package
  )
  select
    v_company,
    v_estimate,
    left(trim(item->>'title'), 200),
    left(trim(coalesce(item->>'description', '')), 2000),
    case
      when coalesce(item->>'quantity', '') ~ '^[0-9]+(\.[0-9]+)?$' and (item->>'quantity')::numeric > 0
        then (item->>'quantity')::numeric
      else 1
    end,
    coalesce(nullif(left(trim(coalesce(item->>'unit', '')), 20), ''), 'LS'),
    0,
    (ordinality - 1)::integer,
    '',
    false,
    true,
    false,
    '',
    '',
    0,
    '',
    ''
  from jsonb_array_elements(p_lines) with ordinality as listed(item, ordinality)
  where trim(coalesce(item->>'title', '')) <> ''
  limit 40;

  if not exists (select 1 from public.estimate_lines l where l.estimate_id = v_estimate) then
    delete from public.estimates where id = v_estimate;
    return jsonb_build_object('ok', false, 'error', 'Send the breakdown of what goes on the estimate.');
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'title', coalesce(nullif(l.title, ''), 'Line'),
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
    'Draft ' || v_number || ' is a lump-sum estimate ready for review.',
    v_seat
  );

  return jsonb_build_object(
    'ok', true,
    'number', v_number,
    'name', coalesce(nullif(v_job.name, ''), 'Estimate'),
    'code', coalesce(v_job.code, ''),
    'lines', v_lines,
    'total', v_lump,
    'lump', true,
    'status', 'draft'
  );
end;
$$;

revoke all on function public.cassio_lump_estimate(text, text, jsonb, numeric, text) from public;
grant execute on function public.cassio_lump_estimate(text, text, jsonb, numeric, text) to anon, authenticated, service_role;

notify pgrst, 'reload schema';
