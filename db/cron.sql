-- Minute scheduler for reminders and Telegram messages. Run once in the Supabase SQL Editor
-- AFTER deploying the site. Not a migration: it needs extensions and a secret.
--
-- 1. Store the same value as CRON_SECRET in Vercel (run separately, do not save the query):
--      select vault.create_secret('<CRON_SECRET>', 'qauym_cron_secret');
-- 2. Run everything below.

create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net;

-- Running this again updates the job with the same name.
select cron.schedule('qauym-jobs', '* * * * *', $$
  select net.http_get(
    url := 'https://qauym-platform.vercel.app/api/cron/jobs',
    headers := jsonb_build_object('Authorization',
      'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'qauym_cron_secret')),
    timeout_milliseconds := 60000
  );
$$);

-- The run history grows by 1440 rows a day: keep one week.
select cron.schedule('qauym-cron-history', '30 21 * * *', $$
  delete from cron.job_run_details where end_time < now() - interval '7 days';
$$);

-- Check after a couple of minutes (status_code must be 200):
--   select status_code, timed_out, error_msg, created from net._http_response order by created desc limit 5;
-- Stop:
--   select cron.unschedule('qauym-jobs');
