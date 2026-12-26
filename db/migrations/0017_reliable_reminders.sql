set search_path = qauym, public;

-- When the scheduler last called /api/cron/jobs. Server-only: RLS without policies.
create table system_heartbeats (
  key text primary key,
  last_run_at timestamptz not null,
  failed_steps text[] not null default '{}'
);
alter table system_heartbeats enable row level security;

-- Department meetings never had reminders. Upcoming meetings without any get all three;
-- meetings that already have the former one-hour reminder keep it.
insert into scheduled_jobs (kind, run_at, idempotency_key, ref_type, ref_id, payload)
select 'meeting_reminder', e.starts_at - make_interval(mins => o.minutes),
       'meeting_reminder:' || e.id || ':' || o.minutes, 'event', e.id,
       jsonb_build_object('minutesBefore', o.minutes)
  from events e cross join (values (1440), (60), (10)) as o(minutes)
 where e.status = 'scheduled' and e.starts_at - make_interval(mins => o.minutes) > now()
   and not exists (select 1 from scheduled_jobs j where j.ref_id = e.id and j.kind = 'meeting_reminder')
on conflict (idempotency_key) do nothing;
