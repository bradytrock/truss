-- Runs the app's scheduled jobs from Supabase instead of GitHub Actions.
-- NOT a migration. Read docs/scheduled-jobs.md first, then paste this into the SQL editor.
-- Safe to paste again. To stop every job, run the block at the bottom.

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- Reads the site address and secret from Vault, so neither is stored in this file or in the schedule.
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create or replace function private.call_cron(p_path text, p_timeout_ms integer)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  site text;
  secret text;
begin
  select decrypted_secret into site from vault.decrypted_secrets where name = 'truss_app_url';
  select decrypted_secret into secret from vault.decrypted_secrets where name = 'truss_cron_secret';
  if coalesce(site, '') = '' or coalesce(secret, '') = '' then
    raise exception 'Add truss_app_url and truss_cron_secret to Vault first.';
  end if;
  return net.http_get(
    url := rtrim(site, '/') || p_path,
    headers := jsonb_build_object('Authorization', 'Bearer ' || secret),
    timeout_milliseconds := p_timeout_ms
  );
end;
$$;

revoke all on function private.call_cron(text, integer) from public, anon, authenticated;

-- Times are UTC. A job with the same name is replaced.
select cron.schedule('truss-automations',        '*/15 * * * *', $$select private.call_cron('/api/cron/automations', 120000)$$);
select cron.schedule('truss-schedule-reminders', '3-59/15 * * * *', $$select private.call_cron('/api/cron/schedule-reminders', 60000)$$);
select cron.schedule('truss-marketing',          '6-59/15 * * * *', $$select private.call_cron('/api/cron/marketing', 120000)$$);
select cron.schedule('truss-cassio-seed',        '9-59/15 * * * *', $$select private.call_cron('/api/cron/cassio-seed', 60000)$$);
select cron.schedule('truss-weather',            '*/5 * * * *', $$select private.call_cron('/api/cron/weather', 180000)$$);
select cron.schedule('truss-permits',            '7 12 * * *', $$select private.call_cron('/api/cron/permits', 120000)$$);
select cron.schedule('truss-tasks',              '7 13 * * *', $$select private.call_cron('/api/cron/tasks', 120000)$$);
select cron.schedule('truss-realtor-listings',   '7 14 * * *', $$select private.call_cron('/api/cron/realtor-listings', 300000)$$);

-- To stop every job:
-- select cron.unschedule(jobname) from cron.job where jobname like 'truss-%';
