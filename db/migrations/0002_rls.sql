-- Row Level Security.
-- 1) RLS is enabled on every table: any role that is not the owner and has no
--    BYPASSRLS gets nothing (deny by default) — including Supabase anon/authenticated.
-- 2) `qauym_user` is the per-request role. The server switches to it with
--    `SET LOCAL ROLE qauym_user` + `app.user_id` for reads of private data, so the
--    database itself re-checks ownership (defence in depth, see src/server/db/client.ts).
set search_path = qauym, public;

do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'qauym_user') then
    create role qauym_user nologin;
  end if;
end $$;

grant usage on schema qauym to qauym_user;

do $$ declare t record; begin
  for t in select tablename from pg_tables where schemaname = 'qauym' loop
    execute format('alter table qauym.%I enable row level security', t.tablename);
  end loop;
end $$;

create or replace function qauym.uid() returns uuid
  language sql stable as $$ select nullif(current_setting('app.user_id', true), '')::uuid $$;

create or replace function qauym.has_org_role(r text) returns boolean
  language sql stable security definer set search_path = qauym as $$
  select exists (select 1 from organization_role_assignments
                 where user_id = qauym.uid() and role = r and revoked_at is null) $$;

create or replace function qauym.is_pod_member(p uuid) returns boolean
  language sql stable security definer set search_path = qauym as $$
  select exists (select 1 from pod_memberships
                 where pod_id = p and user_id = qauym.uid() and left_at is null) $$;

create or replace function qauym.is_pod_mentor(p uuid) returns boolean
  language sql stable security definer set search_path = qauym as $$
  select exists (select 1 from mentor_assignments
                 where pod_id = p and mentor_id = qauym.uid() and ended_at is null) $$;

create or replace function qauym.assignment_pod(a uuid) returns uuid
  language sql stable security definer set search_path = qauym as $$
  select pod_id from assignments where id = a $$;

grant execute on function qauym.uid(), qauym.has_org_role(text), qauym.is_pod_member(uuid),
  qauym.is_pod_mentor(uuid), qauym.assignment_pod(uuid) to qauym_user;

grant select on submissions, submission_versions, pod_feedback, help_requests, help_request_replies,
  support_tickets, ticket_messages, chat_channels, messages, notifications, attempts to qauym_user;

-- Submissions: author, the active mentor of the Pod, Operations.
create policy submissions_read on submissions for select to qauym_user using (
  user_id = qauym.uid()
  or qauym.is_pod_mentor(qauym.assignment_pod(assignment_id))
  or qauym.has_org_role('operations_admin'));

create policy submission_versions_read on submission_versions for select to qauym_user using (
  exists (select 1 from submissions s where s.id = submission_id));

-- Pod feedback is addressed to Operations. Mentors are intentionally NOT included.
create policy pod_feedback_read on pod_feedback for select to qauym_user using (
  user_id = qauym.uid() or qauym.has_org_role('operations_admin'));

create policy help_requests_read on help_requests for select to qauym_user using (
  user_id = qauym.uid() or qauym.is_pod_mentor(pod_id) or qauym.has_org_role('operations_admin'));

create policy help_replies_read on help_request_replies for select to qauym_user using (
  exists (select 1 from help_requests h where h.id = help_request_id));

-- Support: own tickets, assigned tickets, permitted queues.
create policy tickets_read on support_tickets for select to qauym_user using (
  user_id = qauym.uid()
  or assignee_id = qauym.uid()
  or (queue = 'technical' and (qauym.has_org_role('support_agent') or qauym.has_org_role('technical_admin')))
  or (queue = 'operations' and (qauym.has_org_role('operations_admin') or qauym.has_org_role('support_agent'))));

create policy ticket_messages_read on ticket_messages for select to qauym_user using (
  exists (select 1 from support_tickets t where t.id = ticket_id));

-- Chat: community channel for every signed-in member, Pod channel by active membership.
create policy channels_read on chat_channels for select to qauym_user using (
  archived_at is null and (
    kind = 'community'
    or qauym.is_pod_member(pod_id)
    or qauym.is_pod_mentor(pod_id)
    or qauym.has_org_role('operations_admin')));

create policy messages_read on messages for select to qauym_user using (
  deleted_at is null and exists (select 1 from chat_channels c where c.id = channel_id));

create policy notifications_read on notifications for select to qauym_user using (user_id = qauym.uid());
create policy attempts_read on attempts for select to qauym_user using (user_id = qauym.uid());

-- Directory data needed for joins inside RLS-scoped reads (names, Pod labels).
-- Column-level grants: nothing beyond public display fields is readable by the RLS role.
grant select (id, display_name, avatar_url) on profiles to qauym_user;
grant select (id, exam, number, archived_at) on pods to qauym_user;
create policy profiles_directory on profiles for select to qauym_user using (true);
create policy pods_directory on pods for select to qauym_user using (true);
