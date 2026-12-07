-- Call compliance notices + recording/transcript fields on sessions.
-- Softphone decline cancels only that leg so cells can keep ringing.

alter table public.calling_settings
  add column if not exists recording_enabled boolean not null default false,
  add column if not exists consent_notice text not null default '',
  add column if not exists play_consent_on_outbound boolean not null default true,
  add column if not exists play_consent_on_inbound boolean not null default false;

alter table public.call_sessions
  add column if not exists recording_url text not null default '',
  add column if not exists transcript text not null default '',
  add column if not exists recording_status text not null default 'none';

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'call_sessions_recording_status_check'
  ) then
    alter table public.call_sessions
      add constraint call_sessions_recording_status_check
      check (recording_status in ('none', 'pending', 'ready', 'failed', 'unavailable'));
  end if;
end $$;

create or replace function public.calling_company_status()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_company uuid;
  v_name text;
  settings public.calling_settings%rowtype;
begin
  v_company := public.calling_admin_company_id();
  if v_company is null then
    return jsonb_build_object('ok', false, 'error', 'Only a company admin can view calling settings.');
  end if;
  select companies.name into v_name from public.companies where id = v_company;
  select * into settings from public.calling_settings where company_id = v_company;
  if not found then
    return jsonb_build_object(
      'ok', true,
      'enabled', false,
      'companyName', coalesce(v_name, ''),
      'officeLine', '',
      'livekitOutboundTrunkId', '',
      'livekitInboundTrunkId', '',
      'livekitDispatchRuleId', '',
      'webhookToken', '',
      'configured', false,
      'recordingEnabled', false,
      'consentNotice', '',
      'playConsentOnOutbound', true,
      'playConsentOnInbound', false
    );
  end if;
  return jsonb_build_object(
    'ok', true,
    'enabled', settings.enabled,
    'companyName', coalesce(v_name, ''),
    'officeLine', coalesce(settings.office_line, ''),
    'livekitOutboundTrunkId', coalesce(settings.livekit_outbound_trunk_id, ''),
    'livekitInboundTrunkId', coalesce(settings.livekit_inbound_trunk_id, ''),
    'livekitDispatchRuleId', coalesce(settings.livekit_dispatch_rule_id, ''),
    'webhookToken', coalesce(settings.webhook_token, ''),
    'configured', settings.enabled
      and settings.office_line <> ''
      and settings.livekit_outbound_trunk_id <> '',
    'recordingEnabled', coalesce(settings.recording_enabled, false),
    'consentNotice', coalesce(settings.consent_notice, ''),
    'playConsentOnOutbound', coalesce(settings.play_consent_on_outbound, true),
    'playConsentOnInbound', coalesce(settings.play_consent_on_inbound, false)
  );
end;
$$;

create or replace function public.calling_company_save(
  p_enabled boolean,
  p_office_line text,
  p_livekit_outbound_trunk_id text default '',
  p_livekit_inbound_trunk_id text default '',
  p_livekit_dispatch_rule_id text default '',
  p_recording_enabled boolean default null,
  p_consent_notice text default null,
  p_play_consent_on_outbound boolean default null,
  p_play_consent_on_inbound boolean default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company uuid;
  settings public.calling_settings%rowtype;
  v_token text;
begin
  v_company := public.calling_admin_company_id();
  if v_company is null then
    return jsonb_build_object('ok', false, 'error', 'Only a company admin can change calling settings.');
  end if;

  select * into settings from public.calling_settings where company_id = v_company;
  if found and settings.webhook_token <> '' then
    v_token := settings.webhook_token;
  else
    v_token := public.calling_mint_webhook_token();
  end if;

  insert into public.calling_settings (
    company_id,
    enabled,
    office_line,
    livekit_outbound_trunk_id,
    livekit_inbound_trunk_id,
    livekit_dispatch_rule_id,
    webhook_token,
    recording_enabled,
    consent_notice,
    play_consent_on_outbound,
    play_consent_on_inbound,
    updated_at
  ) values (
    v_company,
    coalesce(p_enabled, false),
    coalesce(trim(p_office_line), ''),
    coalesce(trim(p_livekit_outbound_trunk_id), ''),
    coalesce(trim(p_livekit_inbound_trunk_id), ''),
    coalesce(trim(p_livekit_dispatch_rule_id), ''),
    v_token,
    coalesce(p_recording_enabled, false),
    coalesce(p_consent_notice, ''),
    coalesce(p_play_consent_on_outbound, true),
    coalesce(p_play_consent_on_inbound, false),
    now()
  )
  on conflict (company_id) do update
  set
    enabled = excluded.enabled,
    office_line = excluded.office_line,
    livekit_outbound_trunk_id = excluded.livekit_outbound_trunk_id,
    livekit_inbound_trunk_id = excluded.livekit_inbound_trunk_id,
    livekit_dispatch_rule_id = excluded.livekit_dispatch_rule_id,
    webhook_token = case
      when calling_settings.webhook_token <> '' then calling_settings.webhook_token
      else excluded.webhook_token
    end,
    recording_enabled = case
      when p_recording_enabled is null then calling_settings.recording_enabled
      else excluded.recording_enabled
    end,
    consent_notice = case
      when p_consent_notice is null then calling_settings.consent_notice
      else excluded.consent_notice
    end,
    play_consent_on_outbound = case
      when p_play_consent_on_outbound is null then calling_settings.play_consent_on_outbound
      else excluded.play_consent_on_outbound
    end,
    play_consent_on_inbound = case
      when p_play_consent_on_inbound is null then calling_settings.play_consent_on_inbound
      else excluded.play_consent_on_inbound
    end,
    updated_at = now();

  return public.calling_company_status();
end;
$$;

create or replace function public.calling_settings_for_company(p_company uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  settings public.calling_settings%rowtype;
begin
  select * into settings from public.calling_settings where company_id = p_company;
  if not found then
    return jsonb_build_object(
      'ok', true,
      'configured', false,
      'enabled', false,
      'recordingEnabled', false,
      'consentNotice', '',
      'playConsentOnOutbound', true,
      'playConsentOnInbound', false
    );
  end if;
  return jsonb_build_object(
    'ok', true,
    'configured', settings.enabled
      and settings.office_line <> ''
      and settings.livekit_outbound_trunk_id <> '',
    'enabled', settings.enabled,
    'officeLine', settings.office_line,
    'livekitOutboundTrunkId', settings.livekit_outbound_trunk_id,
    'livekitInboundTrunkId', settings.livekit_inbound_trunk_id,
    'livekitDispatchRuleId', settings.livekit_dispatch_rule_id,
    'webhookToken', settings.webhook_token,
    'recordingEnabled', coalesce(settings.recording_enabled, false),
    'consentNotice', coalesce(settings.consent_notice, ''),
    'playConsentOnOutbound', coalesce(settings.play_consent_on_outbound, true),
    'playConsentOnInbound', coalesce(settings.play_consent_on_inbound, false)
  );
end;
$$;

create or replace function public.calling_cancel_leg(p_leg_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  leg public.call_legs%rowtype;
begin
  if auth.uid() is null then
    return jsonb_build_object('ok', false, 'error', 'Sign in.');
  end if;

  select * into leg from public.call_legs where id = p_leg_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'Unknown call leg.');
  end if;
  if not exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and company_id = leg.company_id
      and (staff_id = leg.staff_id or role::text = 'company_admin')
  ) then
    return jsonb_build_object('ok', false, 'error', 'That ringing call is not for this seat.');
  end if;

  update public.call_legs
  set status = 'cancelled', ended_at = coalesce(ended_at, now()), updated_at = now()
  where id = leg.id and status = 'ringing';

  return jsonb_build_object('ok', true, 'legId', leg.id, 'sessionId', leg.session_id);
end;
$$;

create or replace function public.calling_log_activity(p_session_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  session public.call_sessions%rowtype;
  body text;
  author_name text := 'Phone';
  entity_type text;
  entity_id uuid;
  transcript_snip text;
begin
  select * into session from public.call_sessions where id = p_session_id;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'Unknown call session.');
  end if;

  if session.answered_staff_id is not null then
    select name into author_name from public.team_members where id = session.answered_staff_id;
  end if;

  body := case session.direction
    when 'inbound' then 'Inbound call'
    else 'Outbound call'
  end;
  body := body || ' ' || case session.status
    when 'missed' then 'missed'
    when 'failed' then 'failed'
    when 'transferred' then 'transferred'
    else 'completed'
  end;
  if session.from_number <> '' then
    body := body || ' from ' || session.from_number;
  end if;
  if session.to_number <> '' then
    body := body || ' to ' || session.to_number;
  end if;
  if session.duration_seconds is not null then
    body := body || ' (' || session.duration_seconds::text || 's)';
  end if;
  if session.disposition <> '' then
    body := body || '. ' || session.disposition;
  end if;
  if coalesce(session.recording_url, '') <> '' then
    body := body || ' Recording saved.';
  end if;
  transcript_snip := left(trim(coalesce(session.transcript, '')), 400);
  if transcript_snip <> '' then
    body := body || ' Transcript: ' || transcript_snip;
  end if;

  if session.job_id is not null then
    entity_type := 'job';
    entity_id := session.job_id;
  elsif session.opportunity_id is not null then
    entity_type := 'opportunity';
    entity_id := session.opportunity_id;
  elsif session.contact_id is not null then
    entity_type := 'contact';
    entity_id := session.contact_id;
  else
    return jsonb_build_object('ok', true, 'logged', false);
  end if;

  insert into public.activities (company_id, entity_type, entity_id, type, body, author)
  values (
    session.company_id,
    entity_type,
    entity_id,
    'call',
    body,
    coalesce(nullif(trim(author_name), ''), 'Phone')
  );

  return jsonb_build_object('ok', true, 'logged', true, 'entityType', entity_type, 'entityId', entity_id);
end;
$$;

drop function if exists public.calling_company_save(boolean, text, text, text, text);
grant execute on function public.calling_company_save(boolean, text, text, text, text, boolean, text, boolean, boolean) to authenticated;
grant execute on function public.calling_cancel_leg(uuid) to authenticated;
grant execute on function public.calling_company_status() to authenticated;
grant execute on function public.calling_settings_for_company(uuid) to anon, authenticated, service_role;
grant execute on function public.calling_log_activity(uuid) to anon, authenticated, service_role;
