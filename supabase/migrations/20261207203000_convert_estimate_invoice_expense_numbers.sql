-- 1) convert_estimate_to_invoice: itemized estimate → invoice with server INV-
-- 2) Shared INV allocator used by create_invoice_draw + convert
-- 3) expenses.number server-assigned when omitted (EXP-{seq} per company)

-- ---------------------------------------------------------------------------
-- Shared invoice number allocator (INV-{n})
-- ---------------------------------------------------------------------------
create table if not exists public.invoice_counters (
  company_id uuid primary key references public.companies (id) on delete cascade,
  last_value bigint not null default 1000
);

alter table public.invoice_counters enable row level security;

drop policy if exists "company isolation" on public.invoice_counters;
create policy "company isolation" on public.invoice_counters
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

grant select on table public.invoice_counters to authenticated;

insert into public.invoice_counters (company_id, last_value)
select
  company_id,
  greatest(
    1000,
    coalesce(
      max(nullif(substring(number from '([0-9]+)$'), '')::bigint),
      1000
    )
  )
from public.invoices
where number ~ '^INV-[0-9]+$'
group by company_id
on conflict (company_id) do update
set last_value = greatest(public.invoice_counters.last_value, excluded.last_value);

create or replace function public.next_invoice_sequence(p_company_id uuid)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  next_value bigint;
begin
  insert into public.invoice_counters (company_id, last_value)
  values (p_company_id, 1001)
  on conflict (company_id) do update
    set last_value = public.invoice_counters.last_value + 1
  returning last_value into next_value;
  return next_value;
end;
$$;

revoke all on function public.next_invoice_sequence(uuid) from public;
grant execute on function public.next_invoice_sequence(uuid) to authenticated, service_role;

create or replace function public.allocate_invoice_number(p_company_id uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_seq bigint;
  v_number text;
  v_try integer := 0;
begin
  loop
    v_try := v_try + 1;
    v_seq := public.next_invoice_sequence(p_company_id);
    v_number := 'INV-' || v_seq::text;
    exit when not exists (
      select 1 from public.invoices i
      where i.company_id = p_company_id and i.number = v_number
    );
    if v_try >= 25 then
      raise exception 'Could not allocate an invoice number.';
    end if;
  end loop;
  return v_number;
end;
$$;

revoke all on function public.allocate_invoice_number(uuid) from public;
grant execute on function public.allocate_invoice_number(uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- convert_estimate_to_invoice
-- ---------------------------------------------------------------------------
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
          'description', case
            when coalesce(est.discount_kind, 'percent') = 'percent'
              then 'Discount (' || trim(to_char(coalesce(est.discount_value, 0), 'FM999990.###')) || '%)'
            else 'Discount'
          end,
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

-- Point create_invoice_draw at the shared allocator so INV sequences stay one counter.
create or replace function public.create_invoice_draw(
  p_client_request_id uuid,
  p_estimate_id uuid,
  p_kind text,
  p_amount numeric,
  p_title text default null,
  p_description text default null,
  p_name text default null,
  p_due_at date default null,
  p_percent numeric default null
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
  v_kind text;
  v_amount numeric(14, 2);
  v_title text;
  v_description text;
  v_name text;
  v_due date;
  v_number text;
  v_draw_index integer;
  v_line_text text;
  v_terms text;
  v_share text;
  v_job_name text;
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
      'name', inv.name
    );
  end if;

  v_kind := lower(trim(coalesce(p_kind, '')));
  if v_kind not in ('deposit', 'progress', 'final') then
    return jsonb_build_object('ok', false, 'error', 'Draw kind must be deposit, progress, or final.');
  end if;

  v_amount := round(coalesce(p_amount, 0)::numeric, 2);
  if v_amount <= 0 then
    return jsonb_build_object('ok', false, 'error', 'Amount must be greater than zero.');
  end if;

  select * into est
  from public.estimates
  where id = p_estimate_id
    and company_id = v_company
  limit 1;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'Estimate not found.');
  end if;

  if v_kind = 'deposit' and exists (
    select 1 from public.invoices i
    where i.estimate_id = est.id
      and i.draw_kind = 'deposit'
      and i.archived_at is null
      and i.status <> 'void'
  ) then
    return jsonb_build_object('ok', false, 'error', 'A deposit draw already exists for this estimate.');
  end if;

  if v_kind = 'final' and exists (
    select 1 from public.invoices i
    where i.estimate_id = est.id
      and i.draw_kind = 'final'
      and i.archived_at is null
      and i.status <> 'void'
  ) then
    return jsonb_build_object('ok', false, 'error', 'A final draw already exists for this estimate.');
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

  v_job_name := coalesce(nullif(job.name, ''), nullif(est.name, ''), 'Job');

  if v_kind = 'deposit' then
    v_title := coalesce(nullif(trim(p_title), ''), 'Deposit');
    v_name := coalesce(nullif(trim(p_name), ''), v_job_name || ' — Deposit');
    v_due := coalesce(p_due_at, (current_date + 7));
  elsif v_kind = 'final' then
    v_title := coalesce(nullif(trim(p_title), ''), 'Final balance');
    v_name := coalesce(nullif(trim(p_name), ''), v_job_name || ' — Final balance');
    v_due := coalesce(p_due_at, (current_date + 30));
  else
    if p_percent is not null and p_percent > 0 then
      v_title := coalesce(
        nullif(trim(p_title), ''),
        'Progress billing · ' || trim(to_char(p_percent, 'FM999990.###')) || '% complete'
      );
      v_name := coalesce(
        nullif(trim(p_name), ''),
        v_job_name || ' — Progress ' || trim(to_char(p_percent, 'FM999990.###')) || '%'
      );
    else
      v_title := coalesce(nullif(trim(p_title), ''), 'Progress billing');
      v_name := coalesce(nullif(trim(p_name), ''), v_job_name || ' — Progress');
    end if;
    v_due := coalesce(p_due_at, (current_date + 30));
  end if;

  v_description := trim(coalesce(p_description, ''));
  if v_description <> '' and v_description is distinct from v_title then
    v_line_text := v_title || E'\n\n' || v_description;
  else
    v_line_text := v_title;
  end if;

  select coalesce(c.default_invoice_terms, '') into v_terms
  from public.companies c
  where c.id = v_company;

  select coalesce(max(i.draw_index), 0) + 1 into v_draw_index
  from public.invoices i
  where i.estimate_id = est.id
    and i.draw_kind <> '';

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
      '',
      coalesce(v_terms, ''),
      v_share,
      'not_in_qb',
      v_kind,
      v_draw_index,
      p_client_request_id
    )
    returning * into inv;
  exception
    when unique_violation then
      if exists (
        select 1 from public.invoices i
        where i.company_id = v_company and i.client_request_id = p_client_request_id
      ) then
        select * into inv
        from public.invoices
        where company_id = v_company and client_request_id = p_client_request_id
        limit 1;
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
          'name', inv.name
        );
      end if;
      if v_kind in ('deposit', 'final') and exists (
        select 1 from public.invoices i
        where i.estimate_id = est.id
          and i.draw_kind = v_kind
          and i.archived_at is null
          and i.status <> 'void'
      ) then
        return jsonb_build_object(
          'ok', false,
          'error', 'A ' || v_kind || ' draw already exists for this estimate.'
        );
      end if;
      raise;
  end;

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
    v_line_text,
    1,
    'LS',
    v_amount,
    1
  );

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
    'amount', v_amount,
    'share_token', inv.share_token
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- expenses.number — server-assigned when omitted (keep existing numbers)
-- ---------------------------------------------------------------------------
create table if not exists public.expense_counters (
  company_id uuid primary key references public.companies (id) on delete cascade,
  last_value bigint not null default 1000
);

alter table public.expense_counters enable row level security;

drop policy if exists "company isolation" on public.expense_counters;
create policy "company isolation" on public.expense_counters
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

grant select on table public.expense_counters to authenticated;

insert into public.expense_counters (company_id, last_value)
select
  company_id,
  greatest(
    1000,
    coalesce(
      max(nullif(substring(number from '([0-9]+)$'), '')::bigint),
      1000
    )
  )
from public.expenses
where number ~ '^EXP-[0-9]+$'
group by company_id
on conflict (company_id) do update
set last_value = greatest(public.expense_counters.last_value, excluded.last_value);

alter table public.expenses
  alter column number set default '';

create or replace function public.next_expense_sequence(p_company_id uuid)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  next_value bigint;
begin
  insert into public.expense_counters (company_id, last_value)
  values (p_company_id, 1001)
  on conflict (company_id) do update
    set last_value = public.expense_counters.last_value + 1
  returning last_value into next_value;
  return next_value;
end;
$$;

create or replace function public.assign_expense_number()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  seq bigint;
  candidate text;
  v_try integer := 0;
begin
  -- Only fill when the client omitted number; keep explicit / existing values.
  if new.number is not null and trim(new.number) <> '' then
    return new;
  end if;
  loop
    v_try := v_try + 1;
    seq := public.next_expense_sequence(new.company_id);
    candidate := 'EXP-' || seq::text;
    exit when not exists (
      select 1 from public.expenses e
      where e.company_id = new.company_id and e.number = candidate
    );
    if v_try >= 25 then
      raise exception 'Could not allocate an expense number.';
    end if;
  end loop;
  new.number := candidate;
  return new;
end;
$$;

drop trigger if exists expenses_assign_number on public.expenses;
create trigger expenses_assign_number
  before insert on public.expenses
  for each row execute function public.assign_expense_number();

revoke all on function public.next_expense_sequence(uuid) from public;
grant execute on function public.next_expense_sequence(uuid) to authenticated, service_role;

notify pgrst, 'reload schema';
