-- Marketing suite: social publishing, drip enrollments, review requests, campaign attribution.

-- ---------------------------------------------------------------------------
-- Social accounts + tokens (Meta Graph / Google Business Profile)
-- ---------------------------------------------------------------------------

create table if not exists public.marketing_social_accounts (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  provider text not null check (provider in ('meta', 'google_business')),
  channel text not null check (channel in ('facebook', 'instagram', 'google')),
  external_account_id text not null default '',
  external_account_name text not null default '',
  meta_page_id text not null default '',
  instagram_business_id text not null default '',
  google_account_name text not null default '',
  google_location_name text not null default '',
  linked boolean not null default false,
  linked_at timestamptz,
  created_at timestamptz not null default now(),
  unique (company_id, provider, channel, external_account_id)
);

create index if not exists marketing_social_accounts_company_idx
  on public.marketing_social_accounts (company_id, linked);

alter table public.marketing_social_accounts enable row level security;

drop policy if exists "company isolation" on public.marketing_social_accounts;
create policy "company isolation" on public.marketing_social_accounts
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

create table if not exists public.marketing_social_tokens (
  account_id uuid primary key references public.marketing_social_accounts (id) on delete cascade,
  refresh_token text not null default '',
  access_token text not null default '',
  token_expires_at timestamptz
);

alter table public.marketing_social_tokens enable row level security;
revoke all on public.marketing_social_tokens from anon, authenticated, public;

create table if not exists public.marketing_social_posts (
  id text primary key,
  company_id uuid not null references public.companies (id) on delete cascade,
  title text not null default '',
  body text not null default '',
  channels jsonb not null default '[]'::jsonb,
  photo_urls jsonb not null default '[]'::jsonb,
  job_id text,
  material_id text,
  status text not null default 'idea'
    check (status in ('idea', 'scheduled', 'publishing', 'posted', 'failed')),
  scheduled_for timestamptz,
  posted_at timestamptz,
  error text not null default '',
  publish_results jsonb not null default '[]'::jsonb,
  created_by_staff_id text,
  created_by_name text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists marketing_social_posts_company_idx
  on public.marketing_social_posts (company_id, created_at desc);
create index if not exists marketing_social_posts_due_idx
  on public.marketing_social_posts (status, scheduled_for)
  where status = 'scheduled';

alter table public.marketing_social_posts enable row level security;

drop policy if exists "company isolation" on public.marketing_social_posts;
create policy "company isolation" on public.marketing_social_posts
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

create or replace function public.save_marketing_social_tokens(
  p_account_id uuid,
  p_refresh_token text,
  p_access_token text,
  p_token_expires_at timestamptz
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  company uuid;
begin
  company := public.current_company_id();
  if company is null then
    raise exception 'Not signed in';
  end if;
  if not exists (
    select 1 from public.marketing_social_accounts
    where id = p_account_id and company_id = company
  ) then
    raise exception 'Social account not found';
  end if;

  insert into public.marketing_social_tokens (account_id, refresh_token, access_token, token_expires_at)
  values (
    p_account_id,
    coalesce(p_refresh_token, ''),
    coalesce(p_access_token, ''),
    p_token_expires_at
  )
  on conflict (account_id) do update
    set refresh_token = coalesce(nullif(excluded.refresh_token, ''), public.marketing_social_tokens.refresh_token),
        access_token = excluded.access_token,
        token_expires_at = excluded.token_expires_at;
end;
$$;

revoke all on function public.save_marketing_social_tokens(uuid, text, text, timestamptz) from public;
grant execute on function public.save_marketing_social_tokens(uuid, text, text, timestamptz) to authenticated;

create or replace function public.marketing_social_credentials(p_account_id uuid)
returns table (
  account_id uuid,
  refresh_token text,
  access_token text,
  token_expires_at timestamptz,
  provider text,
  channel text,
  meta_page_id text,
  instagram_business_id text,
  google_account_name text,
  google_location_name text
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if public.current_company_id() is null then
    raise exception 'Not signed in';
  end if;
  return query
    select
      a.id,
      t.refresh_token,
      t.access_token,
      t.token_expires_at,
      a.provider,
      a.channel,
      a.meta_page_id,
      a.instagram_business_id,
      a.google_account_name,
      a.google_location_name
    from public.marketing_social_accounts a
    join public.marketing_social_tokens t on t.account_id = a.id
    where a.id = p_account_id
      and a.company_id = public.current_company_id()
      and a.linked = true;
end;
$$;

revoke all on function public.marketing_social_credentials(uuid) from public;
grant execute on function public.marketing_social_credentials(uuid) to authenticated;

-- Cron client has no company JWT; security definer returns tokens for a linked account only.
create or replace function public.marketing_social_credentials_for_cron(p_account_id uuid)
returns table (
  account_id uuid,
  company_id uuid,
  refresh_token text,
  access_token text,
  token_expires_at timestamptz,
  provider text,
  channel text,
  meta_page_id text,
  instagram_business_id text,
  google_account_name text,
  google_location_name text
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  return query
    select
      a.id,
      a.company_id,
      t.refresh_token,
      t.access_token,
      t.token_expires_at,
      a.provider,
      a.channel,
      a.meta_page_id,
      a.instagram_business_id,
      a.google_account_name,
      a.google_location_name
    from public.marketing_social_accounts a
    join public.marketing_social_tokens t on t.account_id = a.id
    where a.id = p_account_id
      and a.linked = true;
end;
$$;

revoke all on function public.marketing_social_credentials_for_cron(uuid) from public;
grant execute on function public.marketing_social_credentials_for_cron(uuid) to anon, authenticated, service_role;

create or replace function public.save_marketing_social_tokens_for_cron(
  p_account_id uuid,
  p_refresh_token text,
  p_access_token text,
  p_token_expires_at timestamptz
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (
    select 1 from public.marketing_social_accounts where id = p_account_id and linked = true
  ) then
    raise exception 'Social account not found';
  end if;
  insert into public.marketing_social_tokens (account_id, refresh_token, access_token, token_expires_at)
  values (
    p_account_id,
    coalesce(p_refresh_token, ''),
    coalesce(p_access_token, ''),
    p_token_expires_at
  )
  on conflict (account_id) do update
    set refresh_token = coalesce(nullif(excluded.refresh_token, ''), public.marketing_social_tokens.refresh_token),
        access_token = excluded.access_token,
        token_expires_at = excluded.token_expires_at;
end;
$$;

revoke all on function public.save_marketing_social_tokens_for_cron(uuid, text, text, timestamptz) from public;
grant execute on function public.save_marketing_social_tokens_for_cron(uuid, text, text, timestamptz) to anon, authenticated, service_role;

-- Cron / anon can claim due posts across companies.
create or replace function public.claim_due_marketing_social_posts(p_limit integer default 20)
returns setof public.marketing_social_posts
language plpgsql
security definer
set search_path = public
as $$
begin
  return query
  with due as (
    select id
    from public.marketing_social_posts
    where status = 'scheduled'
      and scheduled_for is not null
      and scheduled_for <= now()
    order by scheduled_for asc
    limit greatest(1, least(coalesce(p_limit, 20), 50))
    for update skip locked
  ),
  marked as (
    update public.marketing_social_posts p
    set status = 'publishing', updated_at = now()
    from due
    where p.id = due.id
    returning p.*
  )
  select * from marked;
end;
$$;

revoke all on function public.claim_due_marketing_social_posts(integer) from public;
grant execute on function public.claim_due_marketing_social_posts(integer) to anon, authenticated, service_role;

create or replace function public.marketing_social_accounts_for_cron(p_company_id uuid)
returns setof public.marketing_social_accounts
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  return query
    select *
    from public.marketing_social_accounts
    where company_id = p_company_id
      and linked = true;
end;
$$;

revoke all on function public.marketing_social_accounts_for_cron(uuid) from public;
grant execute on function public.marketing_social_accounts_for_cron(uuid) to anon, authenticated, service_role;

create or replace function public.finalize_marketing_social_post(
  p_id text,
  p_status text,
  p_error text,
  p_publish_results jsonb,
  p_posted_at timestamptz default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_status not in ('posted', 'failed', 'scheduled') then
    raise exception 'Invalid social post status';
  end if;
  update public.marketing_social_posts
  set status = p_status,
      error = coalesce(p_error, ''),
      publish_results = coalesce(p_publish_results, '[]'::jsonb),
      posted_at = p_posted_at,
      updated_at = now()
  where id = p_id;
end;
$$;

revoke all on function public.finalize_marketing_social_post(text, text, text, jsonb, timestamptz) from public;
grant execute on function public.finalize_marketing_social_post(text, text, text, jsonb, timestamptz) to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Drip sequences
-- ---------------------------------------------------------------------------

create table if not exists public.marketing_drip_sequences (
  id text primary key,
  company_id uuid not null references public.companies (id) on delete cascade,
  name text not null,
  audience text not null default 'homeowner',
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists marketing_drip_sequences_company_idx
  on public.marketing_drip_sequences (company_id, active);

alter table public.marketing_drip_sequences enable row level security;

drop policy if exists "company isolation" on public.marketing_drip_sequences;
create policy "company isolation" on public.marketing_drip_sequences
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

create table if not exists public.marketing_drip_steps (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  sequence_id text not null references public.marketing_drip_sequences (id) on delete cascade,
  step_order integer not null default 0,
  delay_days integer not null default 0,
  channel text not null check (channel in ('email', 'sms')),
  subject text not null default '',
  body text not null default '',
  unique (sequence_id, step_order)
);

create index if not exists marketing_drip_steps_sequence_idx
  on public.marketing_drip_steps (sequence_id, step_order);

alter table public.marketing_drip_steps enable row level security;

drop policy if exists "company isolation" on public.marketing_drip_steps;
create policy "company isolation" on public.marketing_drip_steps
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

create table if not exists public.marketing_drip_enrollments (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  sequence_id text not null references public.marketing_drip_sequences (id) on delete cascade,
  contact_id text not null,
  job_id text,
  status text not null default 'active'
    check (status in ('active', 'completed', 'unsubscribed', 'failed', 'paused')),
  current_step integer not null default 0,
  next_run_at timestamptz not null default now(),
  last_sent_at timestamptz,
  error text not null default '',
  created_at timestamptz not null default now(),
  unique (company_id, sequence_id, contact_id)
);

create index if not exists marketing_drip_enrollments_due_idx
  on public.marketing_drip_enrollments (status, next_run_at)
  where status = 'active';

alter table public.marketing_drip_enrollments enable row level security;

drop policy if exists "company isolation" on public.marketing_drip_enrollments;
create policy "company isolation" on public.marketing_drip_enrollments
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

create table if not exists public.marketing_drip_sends (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  enrollment_id uuid not null references public.marketing_drip_enrollments (id) on delete cascade,
  step_id uuid not null references public.marketing_drip_steps (id) on delete cascade,
  channel text not null,
  status text not null,
  error text not null default '',
  provider_id text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists marketing_drip_sends_enrollment_idx
  on public.marketing_drip_sends (enrollment_id, created_at desc);

alter table public.marketing_drip_sends enable row level security;

drop policy if exists "company isolation" on public.marketing_drip_sends;
create policy "company isolation" on public.marketing_drip_sends
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

create or replace function public.claim_due_marketing_drip_enrollments(p_limit integer default 40)
returns setof public.marketing_drip_enrollments
language plpgsql
security definer
set search_path = public
as $$
begin
  return query
  with due as (
    select e.id
    from public.marketing_drip_enrollments e
    join public.marketing_drip_sequences s on s.id = e.sequence_id
    where e.status = 'active'
      and s.active = true
      and e.next_run_at <= now()
    order by e.next_run_at asc
    limit greatest(1, least(coalesce(p_limit, 40), 100))
    for update of e skip locked
  ),
  marked as (
    update public.marketing_drip_enrollments e
    set status = 'active', next_run_at = now() + interval '5 minutes'
    from due
    where e.id = due.id
    returning e.*
  )
  select * from marked;
end;
$$;

revoke all on function public.claim_due_marketing_drip_enrollments(integer) from public;
grant execute on function public.claim_due_marketing_drip_enrollments(integer) to anon, authenticated, service_role;

create or replace function public.marketing_drip_send_context(p_enrollment_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  enrollment public.marketing_drip_enrollments%rowtype;
  step public.marketing_drip_steps%rowtype;
  contact_email text := '';
  contact_phone text := '';
  contact_name text := '';
  company_name text := '';
  company_phone text := '';
  unsubscribed boolean := false;
  step_count integer := 0;
begin
  select * into enrollment
  from public.marketing_drip_enrollments
  where id = p_enrollment_id;
  if not found then
    return null;
  end if;

  select * into step
  from public.marketing_drip_steps
  where sequence_id = enrollment.sequence_id
    and step_order = enrollment.current_step
  limit 1;

  select count(*)::integer into step_count
  from public.marketing_drip_steps
  where sequence_id = enrollment.sequence_id;

  select coalesce(c.email, ''), coalesce(c.phone, ''), coalesce(c.name, '')
    into contact_email, contact_phone, contact_name
  from public.contacts c
  where c.id = enrollment.contact_id
  limit 1;

  select coalesce(co.name, ''), coalesce(co.phone, '')
    into company_name, company_phone
  from public.companies co
  where co.id = enrollment.company_id;

  if contact_email <> '' then
    select exists (
      select 1
      from public.email_unsubscribes u
      where u.company_id = enrollment.company_id
        and lower(u.email) = lower(contact_email)
        and u.unsubscribed_at is not null
    ) into unsubscribed;
  end if;

  return jsonb_build_object(
    'enrollmentId', enrollment.id,
    'companyId', enrollment.company_id,
    'sequenceId', enrollment.sequence_id,
    'contactId', enrollment.contact_id,
    'jobId', coalesce(enrollment.job_id, ''),
    'currentStep', enrollment.current_step,
    'stepCount', step_count,
    'contactEmail', contact_email,
    'contactPhone', contact_phone,
    'contactName', contact_name,
    'companyName', company_name,
    'companyPhone', company_phone,
    'unsubscribed', unsubscribed,
    'step', case when step.id is null then null else jsonb_build_object(
      'id', step.id,
      'stepOrder', step.step_order,
      'delayDays', step.delay_days,
      'channel', step.channel,
      'subject', step.subject,
      'body', step.body
    ) end
  );
end;
$$;

revoke all on function public.marketing_drip_send_context(uuid) from public;
grant execute on function public.marketing_drip_send_context(uuid) to anon, authenticated, service_role;

create or replace function public.finalize_marketing_drip_send(
  p_enrollment_id uuid,
  p_step_id uuid,
  p_channel text,
  p_send_status text,
  p_error text,
  p_provider_id text,
  p_enrollment_status text,
  p_next_step integer,
  p_next_run_at timestamptz
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  company uuid;
begin
  select company_id into company
  from public.marketing_drip_enrollments
  where id = p_enrollment_id;
  if company is null then
    return;
  end if;

  if p_step_id is not null and exists (
    select 1 from public.marketing_drip_steps where id = p_step_id
  ) then
    insert into public.marketing_drip_sends (
      company_id, enrollment_id, step_id, channel, status, error, provider_id
    ) values (
      company, p_enrollment_id, p_step_id, p_channel, p_send_status, coalesce(p_error, ''), coalesce(p_provider_id, '')
    );
  end if;

  update public.marketing_drip_enrollments
  set status = p_enrollment_status,
      current_step = p_next_step,
      next_run_at = p_next_run_at,
      last_sent_at = case when p_send_status in ('sent', 'mocked') then now() else last_sent_at end,
      error = coalesce(p_error, '')
  where id = p_enrollment_id;
end;
$$;

revoke all on function public.finalize_marketing_drip_send(uuid, uuid, text, text, text, text, text, integer, timestamptz) from public;
grant execute on function public.finalize_marketing_drip_send(uuid, uuid, text, text, text, text, text, integer, timestamptz) to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Review requests
-- ---------------------------------------------------------------------------

create table if not exists public.marketing_review_requests (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  job_id text,
  contact_id text,
  channel text not null check (channel in ('sms', 'email', 'copy')),
  status text not null default 'sent',
  message text not null default '',
  review_url text not null default '',
  error text not null default '',
  sent_by_staff_id text,
  sent_by_name text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists marketing_review_requests_company_idx
  on public.marketing_review_requests (company_id, created_at desc);
create index if not exists marketing_review_requests_job_idx
  on public.marketing_review_requests (company_id, job_id);

alter table public.marketing_review_requests enable row level security;

drop policy if exists "company isolation" on public.marketing_review_requests;
create policy "company isolation" on public.marketing_review_requests
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

-- ---------------------------------------------------------------------------
-- Campaign attribution + click tracking
-- ---------------------------------------------------------------------------

alter table public.email_campaigns
  add column if not exists attribution_token text;

create unique index if not exists email_campaigns_attribution_token_key
  on public.email_campaigns (attribution_token)
  where attribution_token is not null and attribution_token <> '';

create table if not exists public.marketing_attributions (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  email_campaign_id uuid references public.email_campaigns (id) on delete set null,
  social_post_id text,
  material_id text,
  token text not null,
  kind text not null check (kind in ('click', 'lead', 'cta', 'view')),
  opportunity_id text,
  job_id text,
  contact_id text,
  destination_url text not null default '',
  meta jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists marketing_attributions_campaign_idx
  on public.marketing_attributions (email_campaign_id, created_at desc);
create index if not exists marketing_attributions_company_idx
  on public.marketing_attributions (company_id, created_at desc);
create index if not exists marketing_attributions_token_idx
  on public.marketing_attributions (token);

alter table public.marketing_attributions enable row level security;

drop policy if exists "company isolation" on public.marketing_attributions;
create policy "company isolation" on public.marketing_attributions
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

-- Public click tracking (no auth) by campaign attribution token.
create or replace function public.record_marketing_attribution_click(
  p_token text,
  p_destination text default '',
  p_kind text default 'click'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  campaign public.email_campaigns%rowtype;
  dest text;
begin
  if p_token is null or length(trim(p_token)) < 8 then
    return null;
  end if;
  select * into campaign
  from public.email_campaigns
  where attribution_token = trim(p_token)
  limit 1;
  if not found then
    return null;
  end if;
  dest := coalesce(nullif(trim(p_destination), ''), '');
  insert into public.marketing_attributions (
    company_id, email_campaign_id, token, kind, destination_url
  ) values (
    campaign.company_id,
    campaign.id,
    trim(p_token),
    case when p_kind in ('click', 'cta', 'view') then p_kind else 'click' end,
    dest
  );
  return jsonb_build_object(
    'campaignId', campaign.id,
    'companyId', campaign.company_id,
    'destination', dest
  );
end;
$$;

revoke all on function public.record_marketing_attribution_click(text, text, text) from public;
grant execute on function public.record_marketing_attribution_click(text, text, text) to anon, authenticated;

-- Cron can mint unsubscribe tokens without a company JWT.
create or replace function public.ensure_email_unsubscribe_token(p_company_id uuid, p_email text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  normalized text;
  existing text;
  token text;
begin
  normalized := lower(trim(coalesce(p_email, '')));
  if p_company_id is null or normalized = '' or position('@' in normalized) = 0 then
    return null;
  end if;
  select u.token into existing
  from public.email_unsubscribes u
  where u.company_id = p_company_id and u.email = normalized
  limit 1;
  if existing is not null then
    return existing;
  end if;
  token := encode(gen_random_bytes(24), 'hex');
  insert into public.email_unsubscribes (company_id, email, token)
  values (p_company_id, normalized, token)
  on conflict (company_id, email) do update set email = excluded.email
  returning email_unsubscribes.token into token;
  return token;
end;
$$;

revoke all on function public.ensure_email_unsubscribe_token(uuid, text) from public;
grant execute on function public.ensure_email_unsubscribe_token(uuid, text) to anon, authenticated, service_role;

-- Attribute a lead/opportunity to a campaign by recipient match or explicit token.
create or replace function public.attribute_lead_to_email_campaign(
  p_company_id uuid,
  p_opportunity_id text,
  p_contact_id text default null,
  p_email text default null,
  p_token text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  campaign public.email_campaigns%rowtype;
  normalized text;
begin
  if p_token is not null and length(trim(p_token)) >= 8 then
    select * into campaign
    from public.email_campaigns
    where attribution_token = trim(p_token)
      and company_id = p_company_id
    limit 1;
  elsif p_contact_id is not null and p_contact_id <> '' then
    select c.* into campaign
    from public.email_campaign_sends s
    join public.email_campaigns c on c.id = s.campaign_id
    where s.company_id = p_company_id
      and s.contact_id = p_contact_id
      and s.status in ('sent', 'mocked')
      and s.created_at > now() - interval '45 days'
    order by s.created_at desc
    limit 1;
  elsif p_email is not null and p_email <> '' then
    normalized := lower(trim(p_email));
    select c.* into campaign
    from public.email_campaign_sends s
    join public.email_campaigns c on c.id = s.campaign_id
    where s.company_id = p_company_id
      and lower(s.email) = normalized
      and s.status in ('sent', 'mocked')
      and s.created_at > now() - interval '45 days'
    order by s.created_at desc
    limit 1;
  end if;

  if campaign.id is null then
    return null;
  end if;

  insert into public.marketing_attributions (
    company_id, email_campaign_id, token, kind, opportunity_id, contact_id
  ) values (
    p_company_id,
    campaign.id,
    coalesce(nullif(campaign.attribution_token, ''), campaign.id::text),
    'lead',
    nullif(p_opportunity_id, ''),
    nullif(p_contact_id, '')
  );

  return jsonb_build_object(
    'campaignId', campaign.id,
    'campaignName', campaign.name,
    'token', coalesce(campaign.attribution_token, '')
  );
end;
$$;

revoke all on function public.attribute_lead_to_email_campaign(uuid, text, text, text, text) from public;
grant execute on function public.attribute_lead_to_email_campaign(uuid, text, text, text, text) to authenticated;
