set search_path = qauym, public;

-- Browser roles retain the default deny policy. Only the server's per-profile
-- connection may read discussions through these policies.
grant select on qa_threads, qa_answers to qauym_user;

create function qauym.can_moderate_all_qa() returns boolean
  language sql stable security definer set search_path = qauym as $$
  select qauym.org_role_any(array['platform_admin','operations_admin'])
      or exists (select 1 from departments d where d.slug = 'operations_programs'
                  and d.archived_at is null and qauym.dept_is_head(d.id))
$$;

revoke all on function qauym.can_moderate_all_qa() from public;
grant execute on function qauym.can_moderate_all_qa() to qauym_user;

create policy qa_threads_read on qa_threads for select to qauym_user using (
  qauym.uid() is not null and (
    qauym.can_moderate_all_qa()
    or (hidden_at is null and (
      audience = 'all' or author_id = qauym.uid()
      or (exists (select 1 from pods p where p.id = pod_id and p.archived_at is null)
          and (qauym.is_pod_member(pod_id) or qauym.is_pod_mentor(pod_id)))
    ))
  )
);

create policy qa_answers_read on qa_answers for select to qauym_user using (
  (hidden_at is null or qauym.can_moderate_all_qa())
  and exists (select 1 from qa_threads t where t.id = thread_id)
);

-- Preserve old discussions while clearing references to previously hidden answers.
update qa_threads t set status = 'open', accepted_answer_id = null
 where t.accepted_answer_id in (
   select x.id from qa_answers x where x.hidden_at is not null or x.thread_id <> t.id
 );
