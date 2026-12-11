-- Lock the permit sweep and the trigger helpers that 20261209180000_permits.sql
-- created. permit_sweep_context and permit_commit_sweep are security definer
-- and were executable by anon, so the public anon key could read every company
-- and write permit updates. The cron calls them with the service role.
-- Trigger functions still fire after execute is revoked.
-- leave_staff_notice stays executable by authenticated: the signed-in permits
-- API calls it through the user session.

revoke execute on function public.permit_sweep_context() from anon, authenticated, public;
revoke execute on function public.permit_commit_sweep(jsonb) from anon, authenticated, public;
grant execute on function public.permit_sweep_context() to service_role;
grant execute on function public.permit_commit_sweep(jsonb) to service_role;

revoke execute on function public.permit_closeout_block_message(uuid) from anon, authenticated, public;
revoke execute on function public.permits_block_job_closeout() from anon, authenticated, public;
revoke execute on function public.permits_validate() from anon, authenticated, public;
revoke execute on function public.permits_audit() from anon, authenticated, public;
revoke execute on function public.permit_inspections_guard() from anon, authenticated, public;
revoke execute on function public.permit_settings_guard() from anon, authenticated, public;
revoke execute on function public.permit_deliveries_guard() from anon, authenticated, public;

revoke execute on function public.leave_staff_notice(uuid, uuid, text, text, text) from anon, public;
grant execute on function public.leave_staff_notice(uuid, uuid, text, text, text) to authenticated;

notify pgrst, 'reload schema';
