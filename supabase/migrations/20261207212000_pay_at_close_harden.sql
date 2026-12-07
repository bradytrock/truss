-- Pay at Close production hardening.
--
-- 1. ZIP gate requires a job ZIP on file (empty job ZIP no longer unlocks).
-- 2. Locked public payload hides homeowner name and contract amount.
-- 3. Submit requires the contact authorization.
-- Safe to re-run.

-- True only when the job has a 5-digit ZIP and the typed ZIP matches it.
create or replace function public.pay_at_close_zip_ok(p_job_zip text, p_zip text)
returns boolean
language sql
immutable
as $$
  select
    coalesce(left(regexp_replace(coalesce(p_job_zip, ''), '\D', '', 'g'), 5), '') <> ''
    and left(regexp_replace(coalesce(p_job_zip, ''), '\D', '', 'g'), 5)
        = left(regexp_replace(coalesce(p_zip, ''), '\D', '', 'g'), 5);
$$;

revoke all on function public.pay_at_close_zip_ok(text, text) from public;

create or replace function public.shared_pay_at_close_application(p_token text, p_zip text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  rec public.job_pay_at_close%rowtype;
  job public.jobs%rowtype;
  company public.companies%rowtype;
  rep public.team_members%rowtype;
  homeowner_name text;
  zip_required boolean;
  unlocked boolean;
  expired boolean;
  expires_at timestamptz;
  base jsonb;
begin
  if p_token is null or length(trim(p_token)) < 6 then
    return null;
  end if;

  select * into rec from public.job_pay_at_close where application_token = trim(p_token) limit 1;
  if not found then
    return null;
  end if;
  select * into job from public.jobs where id = rec.job_id;
  select * into company from public.companies where id = rec.company_id;
  if rec.requested_by is not null then
    select * into rep from public.team_members where id = rec.requested_by;
  end if;
  if rep.id is null and job.owner_staff_id is not null then
    select * into rep from public.team_members where id = job.owner_staff_id;
  end if;
  select name into homeowner_name from public.contacts where id = job.primary_contact_id;

  zip_required := true;
  expires_at := rec.application_sent_at + make_interval(days => 7);
  expired := rec.application_submitted_at is null and rec.application_sent_at is not null and expires_at < now();
  unlocked := not expired and public.pay_at_close_zip_ok(job.postal_code, p_zip);

  -- Locked: company + rep + city/state only. Street helps the homeowner confirm the site;
  -- name and contract amount wait until the ZIP matches.
  base := jsonb_build_object(
    'token', rec.application_token,
    'company', jsonb_build_object(
      'name', coalesce(company.name, ''),
      'phone', coalesce(company.phone, ''),
      'email', coalesce(company.email, ''),
      'website', coalesce(company.website, ''),
      'logoUrl', coalesce(company.logo_url, '')
    ),
    'rep', case when rep.id is null then null else jsonb_build_object(
      'name', coalesce(rep.name, ''),
      'title', coalesce(rep.title, ''),
      'phone', coalesce(rep.phone, ''),
      'email', coalesce(rep.email, '')
    ) end,
    'job', jsonb_build_object(
      'name', case when unlocked then coalesce(job.name, '') else '' end,
      'street', case when unlocked then coalesce(job.street, '') else coalesce(job.street, '') end,
      'city', coalesce(job.city, ''),
      'state', coalesce(job.state, ''),
      'postalCode', case when unlocked then coalesce(job.postal_code, '') else '' end
    ),
    'homeowner', case when unlocked then coalesce(homeowner_name, '') else '' end,
    'contractValue', case when unlocked then rec.contract_value else 0 end,
    'zipRequired', zip_required,
    'unlocked', unlocked,
    'expired', expired,
    'expiresAt', expires_at,
    'askOnlyOpen', coalesce(rec.application_ask_only_open, false),
    'sentAt', rec.application_sent_at,
    'submittedAt', rec.application_submitted_at
  );

  if not unlocked then
    return base || jsonb_build_object('fields', '{}'::jsonb, 'answers', '{}'::jsonb, 'uploads', '[]'::jsonb);
  end if;

  return base || jsonb_build_object(
    'fields', jsonb_build_object(
      'listingStatus', rec.listing_status,
      'listingAgent', rec.listing_agent,
      'listPrice', rec.list_price,
      'contractPrice', rec.contract_price,
      'expectedCloseDate', rec.expected_close_date,
      'signerNames', rec.signer_names,
      'depositAmount', rec.deposit_amount,
      'titleCompany', rec.title_company,
      'escrowOfficer', rec.escrow_officer,
      'escrowEmail', rec.escrow_email,
      'escrowPhone', rec.escrow_phone,
      'escrowFileNumber', rec.escrow_file_number
    ),
    'answers', coalesce(rec.interview->'answers', '{}'::jsonb),
    'uploads', coalesce(rec.application_uploads, '[]'::jsonb)
  );
end $$;

revoke all on function public.shared_pay_at_close_application(text, text) from public;
grant execute on function public.shared_pay_at_close_application(text, text) to anon, authenticated;

create or replace function public.save_pay_at_close_application(
  p_token text,
  p_zip text,
  p_answers jsonb,
  p_fields jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  rec public.job_pay_at_close%rowtype;
  job_zip text;
begin
  if p_token is null or length(trim(p_token)) < 6 then
    return jsonb_build_object('ok', false, 'error', 'This link is not valid.');
  end if;
  select * into rec from public.job_pay_at_close where application_token = trim(p_token);
  if not found then
    return jsonb_build_object('ok', false, 'error', 'This link is not valid.');
  end if;
  select postal_code into job_zip from public.jobs where id = rec.job_id;
  if coalesce(left(regexp_replace(coalesce(job_zip, ''), '\D', '', 'g'), 5), '') = '' then
    return jsonb_build_object('ok', false, 'error', 'This link is not ready. Ask your contractor to add the property ZIP on the job.', 'locked', true);
  end if;
  if not public.pay_at_close_zip_ok(job_zip, p_zip) then
    return jsonb_build_object('ok', false, 'error', 'Confirm the property ZIP code first.', 'locked', true);
  end if;
  if rec.application_submitted_at is not null then
    return jsonb_build_object('ok', false, 'error', 'These answers were already sent.', 'submitted', true);
  end if;
  if rec.application_sent_at is not null and rec.application_sent_at + make_interval(days => 7) < now() then
    return jsonb_build_object('ok', false, 'error', 'This link has expired. Ask for a new one.', 'expired', true);
  end if;

  perform public.pay_at_close_merge_homeowner_answers(rec.id, p_answers, p_fields);
  return jsonb_build_object('ok', true, 'savedAt', now());
end $$;

revoke all on function public.save_pay_at_close_application(text, text, jsonb, jsonb) from public;
grant execute on function public.save_pay_at_close_application(text, text, jsonb, jsonb) to anon, authenticated;

create or replace function public.submit_pay_at_close_application(
  p_token text,
  p_zip text,
  p_answers jsonb,
  p_fields jsonb,
  p_authorizations jsonb,
  p_ip text default '',
  p_user_agent text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  rec public.job_pay_at_close%rowtype;
  job_zip text;
  auth_ok boolean;
begin
  if p_token is null or length(trim(p_token)) < 6 then
    return jsonb_build_object('ok', false, 'error', 'This link is not valid.');
  end if;
  select * into rec from public.job_pay_at_close where application_token = trim(p_token);
  if not found then
    return jsonb_build_object('ok', false, 'error', 'This link is not valid.');
  end if;
  select postal_code into job_zip from public.jobs where id = rec.job_id;
  if coalesce(left(regexp_replace(coalesce(job_zip, ''), '\D', '', 'g'), 5), '') = '' then
    return jsonb_build_object('ok', false, 'error', 'This link is not ready. Ask your contractor to add the property ZIP on the job.', 'locked', true);
  end if;
  if not public.pay_at_close_zip_ok(job_zip, p_zip) then
    return jsonb_build_object('ok', false, 'error', 'Confirm the property ZIP code first.', 'locked', true);
  end if;
  if rec.application_submitted_at is not null then
    return jsonb_build_object('ok', false, 'error', 'These answers were already sent.', 'submitted', true);
  end if;
  if rec.application_sent_at is not null and rec.application_sent_at + make_interval(days => 7) < now() then
    return jsonb_build_object('ok', false, 'error', 'This link has expired. Ask for a new one.', 'expired', true);
  end if;

  auth_ok := jsonb_typeof(p_authorizations) = 'array'
    and exists (
      select 1
      from jsonb_array_elements_text(p_authorizations) as auth(id)
      where auth.id = 'contact'
    );
  if not auth_ok then
    return jsonb_build_object('ok', false, 'error', 'Confirm you are OK with us contacting your agent and title company.');
  end if;

  perform public.pay_at_close_merge_homeowner_answers(rec.id, p_answers, p_fields);

  update public.job_pay_at_close
  set
    application_submitted_at = now(),
    application_authorizations = case when jsonb_typeof(p_authorizations) = 'array' then p_authorizations else '[]'::jsonb end,
    application_ip = coalesce(p_ip, ''),
    application_user_agent = left(coalesce(p_user_agent, ''), 400),
    updated_at = now()
  where id = rec.id;

  return jsonb_build_object('ok', true, 'submittedAt', now());
end $$;

revoke all on function public.submit_pay_at_close_application(text, text, jsonb, jsonb, jsonb, text, text) from public;
grant execute on function public.submit_pay_at_close_application(text, text, jsonb, jsonb, jsonb, text, text) to anon, authenticated;

notify pgrst, 'reload schema';
