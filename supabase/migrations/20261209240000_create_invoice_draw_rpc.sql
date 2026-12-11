-- Deposit, progress, and final invoices from an estimate call create_invoice_draw.
-- That function (and the shared INV- allocator it uses) never landed in the live
-- schema, so PostgREST answered PGRST202: could not find the function in the
-- schema cache. convert_estimate_to_invoice already calls the allocator and
-- writes client_request_id, so those objects are created here too.
--
-- draw_kind stays nullable. Existing rows use null, and the live check already
-- allows materials. Blank '' is added so convert_estimate_to_invoice can store
-- a non-draw invoice without rewriting those rows.

alter table public.invoices
  add column if not exists client_request_id uuid;

alter table public.invoices drop constraint if exists invoices_draw_kind_check;
alter table public.invoices
  add constraint invoices_draw_kind_check
  check (
    draw_kind is null
    or draw_kind in ('', 'deposit', 'materials', 'progress', 'final')
  );

create unique index if not exists invoices_estimate_deposit_uidx
  on public.invoices (estimate_id)
  where draw_kind = 'deposit'
    and estimate_id is not null
    and archived_at is null
    and status <> 'void';

create unique index if not exists invoices_estimate_final_uidx
  on public.invoices (estimate_id)
  where draw_kind = 'final'
    and estimate_id is not null
    and archived_at is null
    and status <> 'void';

create unique index if not exists invoices_client_request_uidx
  on public.invoices (company_id, client_request_id)
  where client_request_id is not null;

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
  if p_company_id is null or p_company_id is distinct from public.current_company_id() then
    raise exception 'Not signed in.';
  end if;
  insert into public.invoice_counters (company_id, last_value)
  values (p_company_id, 1001)
  on conflict (company_id) do update
    set last_value = public.invoice_counters.last_value + 1
  returning last_value into next_value;
  return next_value;
end;
$$;

revoke all on function public.next_invoice_sequence(uuid) from public, anon, authenticated;
grant execute on function public.next_invoice_sequence(uuid) to service_role;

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
  if p_company_id is null or p_company_id is distinct from public.current_company_id() then
    raise exception 'Not signed in.';
  end if;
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

revoke all on function public.allocate_invoice_number(uuid) from public, anon, authenticated;
grant execute on function public.allocate_invoice_number(uuid) to service_role;

-- ---------------------------------------------------------------------------
-- create_invoice_draw
-- ---------------------------------------------------------------------------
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

revoke all on function public.create_invoice_draw(uuid, uuid, text, numeric, text, text, text, date, numeric) from public, anon;
grant execute on function public.create_invoice_draw(uuid, uuid, text, numeric, text, text, text, date, numeric) to authenticated;

notify pgrst, 'reload schema';
