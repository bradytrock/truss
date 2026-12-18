-- A new permit, and any later reassignment, goes to someone on the Permits
-- notification list. An update that leaves the assignee alone still saves, so a
-- permit keeps its person after they leave the group.
-- request_details holds the scope and city answers from the request form.

alter table public.permits
  add column if not exists request_details jsonb not null default '{}'::jsonb;

comment on column public.permits.request_details is
  'Scope and city answers from the request form.';

create or replace function public.permits_validate()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  final_result text;
  missing text := '';
  assignee_changed boolean := false;
begin
  if tg_op = 'INSERT' then
    assignee_changed := true;
  elsif new.assignee_staff_id is distinct from old.assignee_staff_id then
    assignee_changed := true;
  end if;

  if not exists (
    select 1 from public.jobs
    where id = new.job_id and company_id = new.company_id
  ) then
    raise exception 'That job is not in this company.';
  end if;

  if new.assignee_staff_id is not null and assignee_changed and not exists (
    select 1
    from public.notification_group_members g
    join public.team_members m on m.id = g.staff_id and m.company_id = new.company_id
    where g.staff_id = new.assignee_staff_id
      and g.company_id = new.company_id
      and g.group_key = 'permits'
      and m.locked is not true
  ) then
    raise exception 'Assign this permit to someone in the Permits group.';
  end if;

  if tg_op = 'UPDATE'
    and old.status in ('closed', 'denied', 'cancelled', 'expired')
    and new.status is distinct from old.status then
    raise exception 'This permit is % and its status cannot change.', old.status;
  end if;

  if tg_op = 'INSERT' and new.status is distinct from 'requested' then
    raise exception 'A new permit starts as Requested.';
  end if;

  if new.status in ('issued', 'inspection_scheduled', 'inspection_passed', 'inspection_failed', 'closed') then
    if nullif(btrim(new.permit_number), '') is null then
      missing := missing || 'permit number, ';
    end if;
    if new.issued_on is null then
      missing := missing || 'issue date, ';
    end if;
    if new.expires_on is null then
      missing := missing || 'expiration date, ';
    end if;
    if new.fee_amount is null or new.fee_amount < 0 then
      missing := missing || 'fee amount, ';
    end if;
    if new.permit_pdf_path !~* '\.pdf$' then
      missing := missing || 'the permit PDF, ';
    end if;
    if missing <> '' then
      raise exception 'Moving to % requires %.', new.status, left(missing, length(missing) - 2);
    end if;
  end if;

  if new.status = 'closed' then
    select result into final_result
    from public.permit_inspections
    where permit_id = new.id
      and inspection_type ~* '(^|[^[:alnum:]])final([^[:alnum:]]|$)'
    order by inspected_on desc, created_at desc
    limit 1;
    if final_result is distinct from 'passed' or nullif(btrim(new.final_document_path), '') is null then
      raise exception 'A permit can be closed only after a passed final inspection and a final document attached.';
    end if;
  end if;

  if new.status = 'expired' then
    if new.expires_on is null or new.expires_on >= (timezone('utc', now()))::date then
      raise exception 'A permit is marked Expired only after its expiration date.';
    end if;
  end if;

  new.updated_at := now();
  return new;
end;
$$;

revoke execute on function public.permits_validate() from anon, authenticated, public;

notify pgrst, 'reload schema';
