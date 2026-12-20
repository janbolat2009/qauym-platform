-- QAUYM organisation platform: six departments, organisational roles (incl. Curator and
-- Platform Administrator), department projects, programs and applications, e-mail
-- invitations and Supabase Auth identities.
--
-- Department isolation is enforced twice: by the server (src/server/authz.ts) and by the
-- database. Department writes run as `qauym_user` (SET LOCAL ROLE) and the policies below
-- re-check that the acting profile may manage THAT department.
set search_path = qauym, public;

-- ───────────── Identities ─────────────
alter table profiles add column auth_user_id uuid unique;
alter table profiles add column headline text check (headline is null or char_length(headline) <= 120);
alter table profiles add column bio text check (bio is null or char_length(bio) <= 1000);
alter table profiles add column profile_public boolean not null default true;
alter table profiles add column discord_user_id text;
alter table profiles add column discord_membership text not null default 'unknown'
  check (discord_membership in ('member','not_member','unknown','error'));
alter table profiles add column discord_membership_checked_at timestamptz;
alter table profiles add column last_seen_at timestamptz;

-- ───────────── Organisational roles ─────────────
alter table organization_role_assignments drop constraint if exists organization_role_assignments_role_check;
alter table organization_role_assignments add constraint organization_role_assignments_role_check
  check (role in ('ceo','chief_of_staff','curator','platform_admin','operations_admin','support_agent','technical_admin'));
-- Configurable Curator rights (subset of CURATOR_PERMISSIONS in src/server/authz.ts).
alter table organization_role_assignments add column permissions text[] not null default '{}';

-- ───────────── Six departments ─────────────
alter table departments drop constraint if exists departments_slug_check;
alter table departments add constraint departments_slug_check check (slug ~ '^[a-z][a-z_]{1,39}$');
alter table departments add column sort_order int not null default 100;
alter table departments add column archived_at timestamptz;
alter table departments add column updated_at timestamptz not null default now();

update departments set slug = 'operations_programs', name = 'Operations and Programs',
  description = 'Программы, Study Pods, менторство и учебные процессы', sort_order = 1
  where slug = 'program_operations';
update departments set slug = 'mass_media', name = 'Mass Media',
  description = 'Коммуникации, контент, соцсети и объявления сообщества', sort_order = 2
  where slug = 'media';
update departments set name = 'HR', description = 'Команда, найм, адаптация и развитие сотрудников', sort_order = 4
  where slug = 'hr';
update departments set name = 'Events', description = 'Мероприятия, вебинары, регистрации и площадки', sort_order = 5
  where slug = 'events';
-- Mentorship is part of Operations and Programs now; the row stays for history.
update departments set archived_at = now(), sort_order = 99 where slug = 'mentorship';
insert into departments (slug, name, description, sort_order) values
  ('partnerships', 'Partnerships', 'Партнёры, спонсоры и внешние организации', 3),
  ('tech_staff', 'Tech and Staff', 'Платформа, инструменты и внутренняя инфраструктура команды', 6)
on conflict (slug) do nothing;

-- ───────────── Programs & applications ─────────────
create table programs (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 2 and 160),
  summary text not null default '' check (char_length(summary) <= 300),
  description text not null default '' check (char_length(description) <= 8000),
  exam text check (exam in ('SAT','IELTS','AP','NUET')),
  status text not null default 'draft' check (status in ('draft','open','active','completed','archived')),
  cover_url text check (cover_url is null or char_length(cover_url) <= 1000),
  department_id uuid references departments(id),
  starts_on date,
  ends_on date,
  capacity int check (capacity is null or capacity > 0),
  accepts_applications boolean not null default false,
  created_by uuid references profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_on is null or starts_on is null or ends_on >= starts_on)
);
create index programs_status_idx on programs(status, starts_on);

alter table pods add column program_id uuid references programs(id);
create index pods_program_idx on pods(program_id);

create table applications (
  id uuid primary key default gen_random_uuid(),
  program_id uuid not null references programs(id) on delete cascade,
  user_id uuid not null references profiles(id),
  motivation text not null check (char_length(motivation) between 20 and 2000),
  status text not null default 'submitted' check (status in ('submitted','accepted','rejected','withdrawn')),
  decision_note text check (decision_note is null or char_length(decision_note) <= 1000),
  reviewed_by uuid references profiles(id),
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index applications_active_uq on applications(program_id, user_id) where status in ('submitted','accepted');
create index applications_user_idx on applications(user_id);
create index applications_program_idx on applications(program_id, status);

-- ───────────── Department work ─────────────
create table department_projects (
  id uuid primary key default gen_random_uuid(),
  department_id uuid not null references departments(id),
  title text not null check (char_length(title) between 2 and 160),
  description text not null default '' check (char_length(description) <= 4000),
  status text not null default 'planned' check (status in ('planned','active','on_hold','done','cancelled')),
  lead_id uuid references profiles(id),
  starts_on date,
  due_on date,
  created_by uuid references profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (due_on is null or starts_on is null or due_on >= starts_on)
);
create index department_projects_dept_idx on department_projects(department_id, status);

alter table department_tasks drop constraint if exists department_tasks_status_check;
alter table department_tasks add constraint department_tasks_status_check
  check (status in ('todo','in_progress','review','blocked','done'));
alter table department_tasks add column priority text not null default 'normal'
  check (priority in ('low','normal','high','urgent'));
alter table department_tasks add column project_id uuid references department_projects(id) on delete set null;
alter table department_tasks add column completed_at timestamptz;
create index department_tasks_dept_idx on department_tasks(department_id, status);
create index department_tasks_assignee_idx on department_tasks(assignee_id, status);

alter table task_comments drop constraint if exists task_comments_task_id_fkey;
alter table task_comments add constraint task_comments_task_id_fkey
  foreign key (task_id) references department_tasks(id) on delete cascade;

-- events organised by a department / for a program, with a cover and a place
alter table events add column department_id uuid references departments(id);
alter table events add column program_id uuid references programs(id);
alter table events add column cover_url text check (cover_url is null or char_length(cover_url) <= 1000);
-- events.location exists since 0008_meeting_format.sql
alter table events add column capacity int check (capacity is null or capacity > 0);
alter table events drop constraint if exists events_audience_check;
alter table events add constraint events_audience_check check (audience in ('pod','exam','all','department'));
alter table events add constraint events_department_audience_check check (audience <> 'department' or department_id is not null);
create index events_department_idx on events(department_id, starts_at);

-- announcements for one department or for the whole team
alter table announcements add column department_id uuid references departments(id);
alter table announcements add column pinned boolean not null default false;
alter table announcements drop constraint if exists announcements_audience_check;
alter table announcements add constraint announcements_audience_check
  check (audience in ('all','exam','pod','department','staff'));
alter table announcements add constraint announcements_department_check
  check (audience <> 'department' or department_id is not null);
create index announcements_department_idx on announcements(department_id, published_at desc);

-- department resources: links or uploaded files
alter table resources add column department_id uuid references departments(id);
alter table resources add column description text not null default '' check (char_length(description) <= 1000);
alter table resources add column kind text not null default 'link' check (kind in ('link','file'));
alter table resources add column storage_path text;
create index resources_department_idx on resources(department_id, created_at desc);

-- ───────────── Invitations ─────────────
create table invitations (
  id uuid primary key default gen_random_uuid(),
  email text not null check (char_length(email) <= 254 and email ~* '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'),
  org_role text check (org_role in ('ceo','chief_of_staff','curator','platform_admin','support_agent')),
  curator_permissions text[] not null default '{}',
  department_id uuid references departments(id),
  department_role text check (department_role in ('head','staff')),
  title text check (title is null or char_length(title) <= 120),
  note text check (note is null or char_length(note) <= 500),
  invited_by uuid not null references profiles(id),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '30 days',
  accepted_at timestamptz,
  accepted_by uuid references profiles(id),
  revoked_at timestamptz,
  revoked_by uuid references profiles(id),
  check (org_role is not null or department_id is not null),
  check ((department_id is null) = (department_role is null))
);
create index invitations_email_idx on invitations(lower(email)) where accepted_at is null and revoked_at is null;

-- ───────────── RLS helpers (security definer: read role tables as owner) ─────────────
create or replace function qauym.org_role_any(roles text[]) returns boolean
  language sql stable security definer set search_path = qauym as $$
  select exists (select 1 from organization_role_assignments
                 where user_id = qauym.uid() and role = any(roles) and revoked_at is null) $$;

create or replace function qauym.curator_has(p text) returns boolean
  language sql stable security definer set search_path = qauym as $$
  select exists (select 1 from organization_role_assignments
                 where user_id = qauym.uid() and role = 'curator' and revoked_at is null and p = any(permissions)) $$;

create or replace function qauym.dept_id(s text) returns uuid
  language sql stable security definer set search_path = qauym as $$
  select id from departments where slug = s $$;

create or replace function qauym.dept_is_member(d uuid) returns boolean
  language sql stable security definer set search_path = qauym as $$
  select exists (select 1 from department_memberships
                 where department_id = d and user_id = qauym.uid() and ended_at is null) $$;

create or replace function qauym.dept_is_head(d uuid) returns boolean
  language sql stable security definer set search_path = qauym as $$
  select exists (select 1 from department_memberships
                 where department_id = d and user_id = qauym.uid() and ended_at is null and role = 'head') $$;

create or replace function qauym.dept_can_view(d uuid) returns boolean
  language sql stable security definer set search_path = qauym as $$
  select qauym.dept_is_member(d)
      or qauym.org_role_any(array['platform_admin','ceo','chief_of_staff'])
      or qauym.curator_has('departments.view') $$;

create or replace function qauym.dept_can_manage(d uuid) returns boolean
  language sql stable security definer set search_path = qauym as $$
  select qauym.dept_is_head(d) or qauym.org_role_any(array['platform_admin','ceo']) $$;

create or replace function qauym.dept_can_manage_tasks(d uuid) returns boolean
  language sql stable security definer set search_path = qauym as $$
  select qauym.dept_can_manage(d) or qauym.org_role_any(array['chief_of_staff']) $$;

create or replace function qauym.task_department(t uuid) returns uuid
  language sql stable security definer set search_path = qauym as $$
  select department_id from department_tasks where id = t $$;

create or replace function qauym.can_manage_programs() returns boolean
  language sql stable security definer set search_path = qauym as $$
  select qauym.org_role_any(array['platform_admin','ceo','operations_admin'])
      or qauym.dept_is_member(qauym.dept_id('operations_programs')) $$;

create or replace function qauym.can_manage_events(d uuid) returns boolean
  language sql stable security definer set search_path = qauym as $$
  select qauym.org_role_any(array['platform_admin','ceo','operations_admin'])
      or qauym.dept_is_member(qauym.dept_id('events'))
      or (d is not null and qauym.dept_is_head(d)) $$;

grant execute on function qauym.org_role_any(text[]), qauym.curator_has(text), qauym.dept_id(text),
  qauym.dept_is_member(uuid), qauym.dept_is_head(uuid), qauym.dept_can_view(uuid), qauym.dept_can_manage(uuid),
  qauym.dept_can_manage_tasks(uuid), qauym.task_department(uuid), qauym.can_manage_programs(),
  qauym.can_manage_events(uuid) to qauym_user;

-- ───────────── RLS policies for writes executed as qauym_user ─────────────
alter table programs enable row level security;
alter table applications enable row level security;
alter table department_projects enable row level security;
alter table invitations enable row level security;

grant select, insert, update, delete on department_tasks, department_projects, task_comments to qauym_user;
grant select, insert, update on department_memberships to qauym_user;
grant select, insert, update, delete on resources to qauym_user;
grant select, insert, update, delete on announcements to qauym_user;
grant select, insert, update on events to qauym_user;
grant select, insert, update on programs to qauym_user;
grant select, insert, update on applications to qauym_user;
grant select, insert, update on invitations to qauym_user;
grant select, insert, update on organization_role_assignments to qauym_user;
grant select (id, slug, name, archived_at) on departments to qauym_user;
grant insert on audit_logs to qauym_user;

create policy departments_read on departments for select to qauym_user using (true);

-- tasks: department viewers read; managers of THAT department write; assignees update their own.
create policy tasks_read on department_tasks for select to qauym_user using (
  assignee_id = qauym.uid() or created_by = qauym.uid()
  or (department_id is not null and qauym.dept_can_view(department_id))
  or (department_id is null and qauym.org_role_any(array['platform_admin','ceo','chief_of_staff'])));
create policy tasks_insert on department_tasks for insert to qauym_user with check (
  created_by = qauym.uid() and (
    (department_id is not null and qauym.dept_can_manage_tasks(department_id))
    or (department_id is null and qauym.org_role_any(array['platform_admin','ceo','chief_of_staff']))));
create policy tasks_update on department_tasks for update to qauym_user using (
  assignee_id = qauym.uid()
  or (department_id is not null and qauym.dept_can_manage_tasks(department_id))
  or (department_id is null and qauym.org_role_any(array['platform_admin','ceo','chief_of_staff'])))
with check (
  (department_id is not null and qauym.dept_can_manage_tasks(department_id))
  or (department_id is null and qauym.org_role_any(array['platform_admin','ceo','chief_of_staff']))
  -- an assignee may change the status of the task but never move it to another department
  or (assignee_id = qauym.uid() and department_id is not distinct from qauym.task_department(id)));
create policy tasks_delete on department_tasks for delete to qauym_user using (
  (department_id is not null and qauym.dept_can_manage_tasks(department_id))
  or (department_id is null and qauym.org_role_any(array['platform_admin','ceo','chief_of_staff'])));

create policy task_comments_read on task_comments for select to qauym_user using (
  exists (select 1 from department_tasks t where t.id = task_id));
create policy task_comments_insert on task_comments for insert to qauym_user with check (
  author_id = qauym.uid() and exists (select 1 from department_tasks t where t.id = task_id));

create policy projects_read on department_projects for select to qauym_user using (qauym.dept_can_view(department_id));
create policy projects_insert on department_projects for insert to qauym_user with check (
  created_by = qauym.uid() and qauym.dept_can_manage_tasks(department_id));
create policy projects_update on department_projects for update to qauym_user
  using (qauym.dept_can_manage_tasks(department_id)) with check (qauym.dept_can_manage_tasks(department_id));
create policy projects_delete on department_projects for delete to qauym_user using (qauym.dept_can_manage_tasks(department_id));

-- team: a Head adds and removes members of HIS department; only CEO / Platform admin appoint Heads.
create policy dm_read on department_memberships for select to qauym_user using (
  user_id = qauym.uid() or qauym.dept_can_view(department_id));
create policy dm_insert on department_memberships for insert to qauym_user with check (
  granted_by = qauym.uid() and qauym.dept_can_manage(department_id)
  and (role = 'staff' or qauym.org_role_any(array['platform_admin','ceo'])));
create policy dm_update on department_memberships for update to qauym_user
  using (qauym.dept_can_manage(department_id) and (role = 'staff' or qauym.org_role_any(array['platform_admin','ceo'])))
  with check (qauym.dept_can_manage(department_id) and (role = 'staff' or qauym.org_role_any(array['platform_admin','ceo'])));

-- department resources
create policy resources_read on resources for select to qauym_user using (
  department_id is not null and qauym.dept_can_view(department_id));
create policy resources_insert on resources for insert to qauym_user with check (
  department_id is not null and created_by = qauym.uid()
  and (qauym.dept_is_member(department_id) or qauym.dept_can_manage(department_id)));
create policy resources_update on resources for update to qauym_user
  using (department_id is not null and (created_by = qauym.uid() or qauym.dept_can_manage(department_id)))
  with check (department_id is not null and (created_by = qauym.uid() or qauym.dept_can_manage(department_id)));
create policy resources_delete on resources for delete to qauym_user using (
  department_id is not null and (created_by = qauym.uid() or qauym.dept_can_manage(department_id)));

-- department announcements (organisation-wide ones are published by Mass Media through the server)
create policy announcements_read on announcements for select to qauym_user using (
  audience <> 'department' or qauym.dept_can_view(department_id));
create policy announcements_insert on announcements for insert to qauym_user with check (
  author_id = qauym.uid() and audience = 'department' and qauym.dept_can_manage(department_id));
create policy announcements_update on announcements for update to qauym_user
  using (audience = 'department' and qauym.dept_can_manage(department_id))
  with check (audience = 'department' and qauym.dept_can_manage(department_id));
create policy announcements_delete on announcements for delete to qauym_user using (
  audience = 'department' and qauym.dept_can_manage(department_id));

-- department events
create policy events_read on events for select to qauym_user using (
  audience <> 'department' or qauym.dept_can_view(department_id));
create policy events_insert on events for insert to qauym_user with check (
  created_by = qauym.uid() and department_id is not null and qauym.can_manage_events(department_id));
create policy events_update on events for update to qauym_user
  using (department_id is not null and qauym.can_manage_events(department_id))
  with check (department_id is not null and qauym.can_manage_events(department_id));

-- programs and applications
create policy programs_read on programs for select to qauym_user using (status <> 'draft' or qauym.can_manage_programs());
create policy programs_insert on programs for insert to qauym_user with check (created_by = qauym.uid() and qauym.can_manage_programs());
create policy programs_update on programs for update to qauym_user
  using (qauym.can_manage_programs()) with check (qauym.can_manage_programs());

create policy applications_read on applications for select to qauym_user using (
  user_id = qauym.uid() or qauym.can_manage_programs() or qauym.curator_has('programs.view'));
create policy applications_insert on applications for insert to qauym_user with check (
  user_id = qauym.uid() and status = 'submitted'
  and exists (select 1 from programs p where p.id = program_id and p.accepts_applications and p.status in ('open','active')));
create policy applications_update on applications for update to qauym_user
  using (qauym.can_manage_programs() or (user_id = qauym.uid() and status = 'submitted'))
  with check (qauym.can_manage_programs() or (user_id = qauym.uid() and status = 'withdrawn'));

-- invitations: Platform admin — any role; CEO — Chief of Staff, Curator and Heads; a Head — members of HIS department.
create policy invitations_read on invitations for select to qauym_user using (
  invited_by = qauym.uid() or qauym.org_role_any(array['platform_admin','ceo'])
  or (department_id is not null and qauym.dept_can_manage(department_id)));
create policy invitations_insert on invitations for insert to qauym_user with check (
  invited_by = qauym.uid() and (
    qauym.org_role_any(array['platform_admin'])
    or (qauym.org_role_any(array['ceo']) and (org_role is null or org_role in ('chief_of_staff','curator')))
    or (org_role is null and department_id is not null and department_role = 'staff' and qauym.dept_is_head(department_id))));
create policy invitations_update on invitations for update to qauym_user
  using (invited_by = qauym.uid() or qauym.org_role_any(array['platform_admin']))
  with check (invited_by = qauym.uid() or qauym.org_role_any(array['platform_admin']));

-- organisational roles: nobody grants themselves anything; CEO appoints Chief of Staff and Curators only.
create policy ora_read on organization_role_assignments for select to qauym_user using (true);
create policy ora_insert on organization_role_assignments for insert to qauym_user with check (
  granted_by = qauym.uid() and user_id <> qauym.uid() and (
    (qauym.org_role_any(array['platform_admin']) and role in ('ceo','chief_of_staff','curator','platform_admin','support_agent'))
    or (qauym.org_role_any(array['ceo']) and role in ('chief_of_staff','curator'))));
create policy ora_update on organization_role_assignments for update to qauym_user
  using (user_id <> qauym.uid() and (
    qauym.org_role_any(array['platform_admin'])
    or (qauym.org_role_any(array['ceo']) and role in ('chief_of_staff','curator'))))
  with check (revoked_by = qauym.uid());

create policy audit_insert on audit_logs for insert to qauym_user with check (actor_id = qauym.uid());
