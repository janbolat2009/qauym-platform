set search_path = qauym, public;

-- Study Pod points are independent of historical duel results.
create table pod_points (
  id uuid primary key default gen_random_uuid(),
  pod_id uuid not null references pods(id),
  user_id uuid not null references profiles(id),
  awarded_by uuid not null references profiles(id),
  points integer not null check (points between 1 and 1000),
  reason text not null check (char_length(reason) between 1 and 400),
  created_at timestamptz not null default now()
);
create index pod_points_member_idx on pod_points(pod_id, user_id, created_at);
alter table pod_points enable row level security;
grant select on pod_points to qauym_user;
create policy pod_points_read on pod_points for select to qauym_user using (
  qauym.is_pod_mentor(pod_id) or qauym.has_org_role('operations_admin')
  or (qauym.is_pod_member(pod_id) and user_id=qauym.uid())
);
