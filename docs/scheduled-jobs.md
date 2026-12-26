# Scheduled jobs

Automations, appointment reminders, drips, social posts, storm texts, permits, task reminders, and
listing checks all run when something calls `/api/cron/...` with the `CRON_SECRET`.

GitHub Actions does that today, but GitHub starts scheduled work late, sometimes by hours. Supabase
can call the same addresses on time.

## Before turning anything on

These jobs text and email real homeowners.

1. Deploy the current code, and apply the migrations through `20261221100000_scheduled_send_guards.sql`.
   That migration skips anything more than 24 hours late, so old messages do not go out.
2. In the app, look through **Automations** and turn off any you do not want running.
3. In App Service, set `CRON_SECRET` to a long random value and make sure `SUPABASE_SERVICE_ROLE_KEY` is set.

## Turn on the Supabase timer

1. In the Supabase SQL editor, save the two values. Use the same secret as App Service:

   ```sql
   select vault.create_secret('https://myroofingtools.com', 'truss_app_url');
   select vault.create_secret('PASTE_CRON_SECRET', 'truss_cron_secret');
   ```

2. Paste [`supabase/scheduled-jobs.sql`](../supabase/scheduled-jobs.sql) and run it.
3. In GitHub, open Actions and disable **Scheduled jobs** and **Storm weather**, so only one timer runs.

## Check it

```sql
select jobname, schedule, active from cron.job where jobname like 'truss-%';
select id, status_code, error_msg, created from net._http_response order by created desc limit 20;
```

`status_code` should be 200. A 401 means the two secrets do not match.

## Turn it off

```sql
select cron.unschedule(jobname) from cron.job where jobname like 'truss-%';
```
