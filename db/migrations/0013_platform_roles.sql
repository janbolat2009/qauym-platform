-- Align RLS with four effective platform roles without deleting historical grants.
set search_path = qauym, public;

create or replace function qauym.platform_admin() returns boolean
  language sql stable security definer set search_path = qauym as $$
  select qauym.has_org_role('operations_admin') or qauym.has_org_role('ceo') $$;

create or replace function qauym.platform_support() returns boolean
  language sql stable security definer set search_path = qauym as $$
  select qauym.has_org_role('support_agent') $$;

grant execute on function qauym.platform_admin(), qauym.platform_support() to qauym_user;

alter policy submissions_read on submissions using (
  user_id = qauym.uid() or qauym.is_pod_mentor(qauym.assignment_pod(assignment_id))
  or qauym.platform_admin() or qauym.platform_support());
alter policy pod_feedback_read on pod_feedback using (
  user_id = qauym.uid() or qauym.platform_admin() or qauym.platform_support());
alter policy help_requests_read on help_requests using (
  user_id = qauym.uid() or qauym.is_pod_mentor(pod_id)
  or qauym.platform_admin() or qauym.platform_support());
alter policy tickets_read on support_tickets using (
  user_id = qauym.uid() or assignee_id = qauym.uid()
  or qauym.platform_admin() or qauym.platform_support());
alter policy channels_read on chat_channels using (
  archived_at is null and (kind = 'community' or qauym.is_pod_member(pod_id)
  or qauym.is_pod_mentor(pod_id) or qauym.platform_admin()));
