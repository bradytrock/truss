set local session_replication_role = replica;

create temp table t (name text primary key, id uuid default gen_random_uuid());
insert into t (name) values
  ('company'), ('auto'), ('auto_off'), ('auto_event'), ('job'), ('event'),
  ('late'), ('due'), ('future'), ('stuck'), ('off'), ('fresh_claim');
create function pg_temp.id(p text) returns uuid language sql as $$ select id from t where name = p $$;
create function pg_temp.status(p text) returns text language sql as $$
  select status from public.automation_runs where id = pg_temp.id(p) $$;

insert into public.companies (id, name) values (pg_temp.id('company'), 'Test Roofing');
insert into public.automations (id, company_id, name, trigger_kind, trigger_config, enabled, once_per_job) values
  (pg_temp.id('auto'), pg_temp.id('company'), 'Follow up', 'manual', '{}', true, false),
  (pg_temp.id('auto_off'), pg_temp.id('company'), 'Off', 'manual', '{}', false, false),
  (pg_temp.id('auto_event'), pg_temp.id('company'), 'Day before', 'event_in_days', '{"days": 1}', true, false);
insert into public.automation_runs (id, company_id, automation_id, status, scheduled_for, claimed_at) values
  (pg_temp.id('late'), pg_temp.id('company'), pg_temp.id('auto'), 'scheduled', now() - interval '25 hours', null),
  (pg_temp.id('due'), pg_temp.id('company'), pg_temp.id('auto'), 'scheduled', now() - interval '23 hours', null),
  (pg_temp.id('future'), pg_temp.id('company'), pg_temp.id('auto'), 'scheduled', now() + interval '1 hour', null),
  (pg_temp.id('stuck'), pg_temp.id('company'), pg_temp.id('auto'), 'scheduled', now() - interval '1 hour', now() - interval '20 minutes'),
  (pg_temp.id('fresh_claim'), pg_temp.id('company'), pg_temp.id('auto'), 'scheduled', now() - interval '1 hour', now() - interval '2 minutes'),
  (pg_temp.id('off'), pg_temp.id('company'), pg_temp.id('auto_off'), 'scheduled', now() - interval '1 hour', null);

do $$
declare
  got jsonb := public.automation_due_runs();
begin
  assert jsonb_array_length(got) = 1, 'only the due run is handed out, got ' || got::text;
  assert (got->0->>'id')::uuid = pg_temp.id('due');
  assert got->0->>'company_name' = 'Test Roofing';
  assert pg_temp.status('late') = 'skipped', 'a run over 24 hours late is skipped';
  assert pg_temp.status('stuck') = 'failed', 'an interrupted run is not sent again';
  assert pg_temp.status('future') = 'scheduled';
  assert pg_temp.status('fresh_claim') = 'scheduled', 'a run another worker holds is left alone';
  assert jsonb_array_length(public.automation_due_runs()) = 0, 'a second worker gets nothing';
  perform public.automation_mark_run(pg_temp.id('due'), 'scheduled', p_scheduled => (now() - interval '1 minute')::text);
  assert jsonb_array_length(public.automation_due_runs()) = 1, 'the next step of a workflow is handed out';
end $$;

-- A failed or skipped reminder is finished, and the same visit is queued once.
insert into public.jobs (id, company_id, name) values (pg_temp.id('job'), pg_temp.id('company'), 'Oak St');
insert into public.schedule_events (id, company_id, job_id, title, kind, starts_at, ends_at)
values (pg_temp.id('event'), pg_temp.id('company'), pg_temp.id('job'), 'Inspection', 'inspection',
  now() + interval '20 hours', now() + interval '21 hours');
do $$
declare
  first_run jsonb;
  again jsonb;
  run jsonb := jsonb_build_object('company_id', pg_temp.id('company'), 'automation_id', pg_temp.id('auto_event'),
    'event_id', pg_temp.id('event'), 'job_id', pg_temp.id('job'), 'status', 'scheduled', 'scheduled_for', now()::text);
begin
  assert jsonb_array_length(public.automation_upcoming_event_matches()) = 1;
  first_run := public.automation_insert_run(run);
  again := public.automation_insert_run(run);
  assert first_run->>'id' = again->>'id', 'the same visit is queued once';
  perform public.automation_mark_run((first_run->>'id')::uuid, 'failed');
  assert jsonb_array_length(public.automation_upcoming_event_matches()) = 0, 'a failed reminder is not queued again';
  perform public.automation_mark_run((first_run->>'id')::uuid, 'skipped');
  assert jsonb_array_length(public.automation_upcoming_event_matches()) = 0, 'a skipped reminder is not queued again';
end $$;

insert into public.marketing_social_posts (id, company_id, title, status, scheduled_for) values
  ('late-post', pg_temp.id('company'), 'Late', 'scheduled', now() - interval '2 days'),
  ('due-post', pg_temp.id('company'), 'Due', 'scheduled', now() - interval '1 hour');
insert into public.marketing_drip_sequences (id, company_id, name, active) values ('seq', pg_temp.id('company'), 'Nurture', true);
insert into public.marketing_drip_enrollments (company_id, sequence_id, contact_id, next_run_at) values
  (pg_temp.id('company'), 'seq', 'late-contact', now() - interval '2 days'),
  (pg_temp.id('company'), 'seq', 'due-contact', now() - interval '1 hour');
do $$
begin
  assert (select array_agg(id) from public.claim_due_marketing_social_posts(20)) = array['due-post'];
  assert (select status from public.marketing_social_posts where id = 'late-post') = 'failed';
  assert (select array_agg(contact_id) from public.claim_due_marketing_drip_enrollments(40)) = array['due-contact'];
  assert (select status from public.marketing_drip_enrollments where contact_id = 'late-contact') = 'paused';
end $$;

insert into public.team_members (id, company_id, name, email) values (gen_random_uuid(), pg_temp.id('company'), 'Pat', 'pat@example.com');
insert into public.tasks (id, company_id, title, due_at, assignee, related_type, related_id) values
  (gen_random_uuid(), pg_temp.id('company'), 'Old', current_date - 30, 'Pat', 'job', gen_random_uuid()),
  (gen_random_uuid(), pg_temp.id('company'), 'Yesterday', current_date - 1, 'Pat', 'job', gen_random_uuid());
do $$
begin
  assert (select array_agg(title) from public.due_task_reminders()) = array['Yesterday'];
end $$;
