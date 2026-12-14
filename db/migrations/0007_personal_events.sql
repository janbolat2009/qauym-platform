set search_path = qauym, public;
create table personal_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id),
  title text not null check(char_length(title) between 1 and 160),
  description text not null default '',
  starts_at timestamptz not null,
  reminder_at timestamptz,
  kind text not null check(kind in ('personal','reminder')),
  check(reminder_at is null or reminder_at<=starts_at)
);
create index personal_events_user_date_idx on personal_events(user_id,starts_at);
alter table personal_events enable row level security;
grant select on personal_events to qauym_user;
create policy personal_event_read on personal_events for select to qauym_user using(user_id=qauym.uid());
