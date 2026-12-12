-- Mailing lists for office seats. Separate from teams: a person sits on one
-- team, and can be on several of these lists. Only Accounting, Company admin,
-- and Director seats qualify. Day-one groups are closeouts and permits.

create table if not exists public.notification_group_members (
  company_id uuid not null references public.companies (id) on delete cascade,
  staff_id uuid not null references public.team_members (id) on delete cascade,
  group_key text not null,
  created_at timestamptz not null default now(),
  primary key (staff_id, group_key),
  constraint notification_group_key_check check (group_key in ('closeouts', 'permits'))
);

create index if not exists notification_group_members_company_idx
  on public.notification_group_members (company_id, group_key);

comment on table public.notification_group_members is
  'Who on Accounting, Company admin, and Director seats receives Closeouts and Permits email.';

alter table public.notification_group_members enable row level security;

drop policy if exists "read notification groups" on public.notification_group_members;
create policy "read notification groups" on public.notification_group_members
  for select to authenticated
  using (company_id = public.current_company_id());

drop policy if exists "write notification groups" on public.notification_group_members;
create policy "write notification groups" on public.notification_group_members
  for all to authenticated
  using (company_id = public.current_company_id() and public.current_is_company_admin())
  with check (company_id = public.current_company_id() and public.current_is_company_admin());

grant select, insert, update, delete on public.notification_group_members to authenticated;

create or replace function public.notification_group_members_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  member_role text;
  member_company uuid;
begin
  select role, company_id into member_role, member_company
  from public.team_members
  where id = new.staff_id;

  if member_company is null or member_company is distinct from new.company_id then
    raise exception 'Notification groups are for people in this company.';
  end if;
  if member_role not in ('company_admin', 'director', 'accountant') then
    raise exception 'Notification groups are for Accounting, Company admin, and Director seats.';
  end if;
  return new;
end;
$$;

drop trigger if exists notification_group_members_guard on public.notification_group_members;
create trigger notification_group_members_guard
  before insert or update on public.notification_group_members
  for each row execute function public.notification_group_members_guard();

create or replace function public.notification_groups_drop_ineligible()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.role is distinct from old.role
     and new.role not in ('company_admin', 'director', 'accountant') then
    delete from public.notification_group_members where staff_id = new.id;
  end if;
  return new;
end;
$$;

drop trigger if exists notification_groups_drop_ineligible on public.team_members;
create trigger notification_groups_drop_ineligible
  after update of role on public.team_members
  for each row execute function public.notification_groups_drop_ineligible();
