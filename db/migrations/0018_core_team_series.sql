set search_path = qauym, public;

-- Weekly schedules. Every week stays an ordinary row in events, so reminders, moving and
-- cancelling work as before. Server-only: RLS without policies.
create table meeting_series (
  id uuid primary key default gen_random_uuid(),
  audience text not null check (audience in ('core')),
  title text not null check (char_length(title) between 1 and 160),
  description text not null default '' check (char_length(description) <= 4000),
  weekday int not null check (weekday between 0 and 6), -- 0 = Sunday, Kazakhstan time
  start_time text not null check (start_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  duration_min int not null check (duration_min between 15 and 480),
  meeting_format text not null default 'online' check (meeting_format in ('online','offline')),
  location text check (location is null or char_length(location) <= 300),
  meeting_url text check (meeting_url is null or char_length(meeting_url) <= 500),
  created_by uuid references profiles(id),
  updated_by uuid references profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  ended_at timestamptz
);
create unique index meeting_series_one_core_uq on meeting_series(audience) where ended_at is null;
alter table meeting_series enable row level security;

-- series_date is the scheduled day. A skipped or moved week keeps it, so it is not created again.
alter table events add column series_id uuid references meeting_series(id);
alter table events add column series_date date;
alter table events add constraint events_series_date_uq unique (series_id, series_date);

alter table events drop constraint if exists events_audience_check;
alter table events add constraint events_audience_check check (audience in ('pod','exam','all','department','core'));

-- CEO, Chief of Staff and current Heads; Platform Administrators manage the schedule.
create or replace function qauym.can_view_core() returns boolean
  language sql stable security definer set search_path = qauym as $$
  select qauym.org_role_any(array['ceo','chief_of_staff','platform_admin'])
      or exists (select 1 from department_memberships m join departments d on d.id = m.department_id
                  where m.user_id = qauym.uid() and m.ended_at is null and m.role = 'head' and d.archived_at is null) $$;
revoke all on function qauym.can_view_core() from public;
grant execute on function qauym.can_view_core() to qauym_user;

drop policy events_read on events;
create policy events_read on events for select to qauym_user using (
  case audience when 'department' then qauym.dept_can_view(department_id)
                when 'core' then qauym.can_view_core()
                else true end);
