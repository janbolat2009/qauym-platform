-- QAUYM platform schema. All tables live in the dedicated `qauym` schema,
-- which is NOT exposed through the Supabase Data API.
create schema if not exists qauym;
set search_path = qauym, public;

-- ───────────────────────── People & access ─────────────────────────
create table profiles (
  id uuid primary key default gen_random_uuid(),
  discord_id text unique,
  display_name text not null check (char_length(display_name) between 1 and 80),
  avatar_url text,
  timezone text not null default 'Asia/Almaty',
  exam_tracks text[] not null default '{}',
  goal text check (goal is null or char_length(goal) <= 300),
  onboarded_at timestamptz,
  is_demo boolean not null default false,
  notify_inapp boolean not null default true,
  notify_reminders boolean not null default true,
  created_at timestamptz not null default now()
);

create table discord_tokens (
  user_id uuid primary key references profiles(id) on delete cascade,
  access_token_enc text,
  refresh_token_enc text,
  expires_at timestamptz,
  scope text,
  updated_at timestamptz not null default now()
);

create table sessions (
  id text primary key, -- sha256(token), the raw token only lives in the httpOnly cookie
  user_id uuid not null references profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  last_seen_at timestamptz not null default now(),
  membership_status text not null default 'unknown'
    check (membership_status in ('member','not_member','unknown','error')),
  membership_checked_at timestamptz,
  membership_confirmed_at timestamptz,
  is_demo boolean not null default false
);
create index sessions_user_idx on sessions(user_id);

create table organization_role_assignments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id),
  role text not null check (role in ('ceo','chief_of_staff','operations_admin','support_agent','technical_admin')),
  granted_by uuid references profiles(id),
  granted_at timestamptz not null default now(),
  revoked_at timestamptz,
  revoked_by uuid references profiles(id),
  note text
);
create unique index ora_active_uq on organization_role_assignments(user_id, role) where revoked_at is null;

create table departments (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug in ('media','hr','events','mentorship','program_operations')),
  name text not null,
  description text
);

create table department_memberships (
  id uuid primary key default gen_random_uuid(),
  department_id uuid not null references departments(id),
  user_id uuid not null references profiles(id),
  role text not null check (role in ('head','staff')),
  title text,
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  granted_by uuid references profiles(id)
);
create unique index dm_active_uq on department_memberships(department_id, user_id) where ended_at is null;
create unique index dm_one_head_uq on department_memberships(department_id) where ended_at is null and role = 'head';

-- ───────────────────────── Pods ─────────────────────────
create table pods (
  id uuid primary key default gen_random_uuid(),
  exam text not null check (exam in ('SAT','IELTS','AP','NUET')),
  number int not null check (number > 0),
  description text,
  created_by uuid references profiles(id),
  created_at timestamptz not null default now(),
  archived_at timestamptz,
  archived_by uuid references profiles(id),
  archive_reason text,
  unique (exam, number)
);

create table pod_memberships (
  id uuid primary key default gen_random_uuid(),
  pod_id uuid not null references pods(id),
  user_id uuid not null references profiles(id),
  joined_at timestamptz not null default now(),
  left_at timestamptz,
  join_reason text,
  leave_reason text,
  added_by uuid references profiles(id),
  removed_by uuid references profiles(id),
  check (left_at is null or left_at >= joined_at)
);
create unique index pm_active_uq on pod_memberships(pod_id, user_id) where left_at is null;
create index pm_user_idx on pod_memberships(user_id);

create table mentor_assignments (
  id uuid primary key default gen_random_uuid(),
  pod_id uuid not null references pods(id),
  mentor_id uuid not null references profiles(id),
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  reason text,
  end_reason text,
  assigned_by uuid references profiles(id),
  ended_by uuid references profiles(id)
);
-- exactly one active mentor per Pod
create unique index ma_one_active_uq on mentor_assignments(pod_id) where ended_at is null;
create index ma_mentor_idx on mentor_assignments(mentor_id);

-- ───────────────────────── Plans, assignments, submissions ─────────────────────────
create table weekly_plans (
  id uuid primary key default gen_random_uuid(),
  pod_id uuid not null references pods(id),
  week_start date not null, -- Monday, Kazakhstan calendar
  title text not null check (char_length(title) <= 160),
  body text not null default '' check (char_length(body) <= 8000),
  status text not null default 'draft' check (status in ('draft','published')),
  published_at timestamptz,
  author_id uuid references profiles(id),
  updated_at timestamptz not null default now(),
  unique (pod_id, week_start)
);

create table assignments (
  id uuid primary key default gen_random_uuid(),
  pod_id uuid not null references pods(id),
  weekly_plan_id uuid references weekly_plans(id),
  title text not null check (char_length(title) between 1 and 160),
  description text not null default '' check (char_length(description) <= 8000),
  due_at timestamptz not null,
  materials jsonb not null default '[]',
  status text not null default 'open' check (status in ('open','closed')),
  closed_at timestamptz,
  closed_by uuid references profiles(id),
  created_by uuid references profiles(id),
  created_at timestamptz not null default now()
);
create index assignments_pod_idx on assignments(pod_id, due_at);

-- recipients are frozen at issue time
create table assignment_recipients (
  assignment_id uuid not null references assignments(id),
  user_id uuid not null references profiles(id),
  added_at timestamptz not null default now(),
  primary key (assignment_id, user_id)
);
create index ar_user_idx on assignment_recipients(user_id);

create table submissions (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid not null,
  user_id uuid not null,
  content text not null default '' check (char_length(content) <= 10000),
  link_url text check (link_url is null or char_length(link_url) <= 2000),
  needs_help boolean not null default false,
  first_submitted_at timestamptz not null default now(),
  submitted_at timestamptz not null default now(),
  is_late boolean not null default false,
  version int not null default 1,
  unique (assignment_id, user_id),
  foreign key (assignment_id, user_id) references assignment_recipients(assignment_id, user_id)
);

create table submission_versions (
  id uuid primary key default gen_random_uuid(),
  submission_id uuid not null references submissions(id),
  version int not null,
  content text not null,
  link_url text,
  saved_at timestamptz not null default now(),
  is_late boolean not null,
  unique (submission_id, version)
);

-- ───────────────────────── Events, meetings, attendance ─────────────────────────
create table events (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('pod_meeting','webinar','deadline','duel','general')),
  title text not null check (char_length(title) between 1 and 160),
  description text not null default '' check (char_length(description) <= 4000),
  audience text not null check (audience in ('pod','exam','all')),
  pod_id uuid references pods(id),
  exam text check (exam in ('SAT','IELTS','AP','NUET')),
  organizer_id uuid references profiles(id),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  meeting_url text check (meeting_url is null or char_length(meeting_url) <= 500),
  status text not null default 'scheduled' check (status in ('scheduled','cancelled')),
  cancelled_at timestamptz,
  cancel_reason text,
  rescheduled_from uuid references events(id),
  requires_registration boolean not null default false,
  created_by uuid references profiles(id),
  created_at timestamptz not null default now(),
  check (ends_at > starts_at),
  check (audience <> 'pod' or pod_id is not null),
  check (audience <> 'exam' or exam is not null)
);
create index events_time_idx on events(starts_at);
create index events_pod_idx on events(pod_id);

create table event_registrations (
  event_id uuid not null references events(id),
  user_id uuid not null references profiles(id),
  status text not null check (status in ('going','not_going')),
  updated_at timestamptz not null default now(),
  primary key (event_id, user_id)
);

create table attendance (
  event_id uuid not null references events(id),
  user_id uuid not null references profiles(id),
  status text not null default 'unmarked' check (status in ('present','absent','excused','unmarked')),
  marked_by uuid references profiles(id),
  marked_at timestamptz,
  primary key (event_id, user_id)
);

-- ───────────────────────── Lessons & materials ─────────────────────────
create table lessons (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 160),
  description text not null default '' check (char_length(description) <= 4000),
  exam text not null check (exam in ('SAT','IELTS','AP','NUET')),
  section text not null default '',
  topic text not null default '',
  kind text not null default 'lesson' check (kind in ('lesson','recording','webinar')),
  provider text not null check (provider in ('youtube','vimeo','loom','gdrive','external','upload')),
  video_url text,
  storage_path text,
  duration_sec int check (duration_sec is null or duration_sec > 0),
  mentor_id uuid references profiles(id),
  audience text not null default 'all' check (audience in ('all','exam','pod')),
  pod_id uuid references pods(id),
  event_id uuid references events(id),
  published_at timestamptz,
  created_by uuid references profiles(id),
  created_at timestamptz not null default now(),
  check (audience <> 'pod' or pod_id is not null)
);

create table resources (
  id uuid primary key default gen_random_uuid(),
  lesson_id uuid references lessons(id),
  event_id uuid references events(id),
  pod_id uuid references pods(id),
  title text not null check (char_length(title) between 1 and 160),
  url text not null check (char_length(url) <= 2000),
  created_by uuid references profiles(id),
  created_at timestamptz not null default now()
);

create table lesson_progress (
  lesson_id uuid not null references lessons(id),
  user_id uuid not null references profiles(id),
  position_sec int not null default 0,
  completed_at timestamptz,
  completion_method text check (completion_method in ('player','manual')),
  updated_at timestamptz not null default now(),
  primary key (lesson_id, user_id)
);

-- ───────────────────────── Help, feedback, reports ─────────────────────────
create table help_requests (
  id uuid primary key default gen_random_uuid(),
  pod_id uuid not null references pods(id),
  user_id uuid not null references profiles(id),
  assignment_id uuid references assignments(id),
  description text not null check (char_length(description) between 1 and 4000),
  status text not null default 'open' check (status in ('open','resolved')),
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);

create table help_request_replies (
  id uuid primary key default gen_random_uuid(),
  help_request_id uuid not null references help_requests(id),
  author_id uuid not null references profiles(id),
  body text not null check (char_length(body) between 1 and 4000),
  created_at timestamptz not null default now()
);

create table pod_feedback (
  id uuid primary key default gen_random_uuid(),
  pod_id uuid not null references pods(id),
  user_id uuid not null references profiles(id),
  rating int check (rating between 1 and 5),
  body text not null check (char_length(body) between 1 and 4000),
  created_at timestamptz not null default now(),
  archived_at timestamptz
);

create table report_cycles (
  id uuid primary key default gen_random_uuid(),
  starts_on date not null unique,       -- Kazakhstan calendar date
  opens_at timestamptz not null,        -- starts_on 00:00 Asia/Almaty (UTC+5)
  due_at timestamptz not null,          -- opens_at + 7 days (exclusive)
  created_by uuid references profiles(id),
  created_at timestamptz not null default now()
);

create table pod_reports (
  id uuid primary key default gen_random_uuid(),
  cycle_id uuid not null references report_cycles(id),
  pod_id uuid not null references pods(id),
  author_id uuid not null references profiles(id),
  done text not null default '' check (char_length(done) <= 4000),
  meetings text not null default '' check (char_length(meetings) <= 4000),
  attendance_notes text not null default '' check (char_length(attendance_notes) <= 4000),
  problems text not null default '' check (char_length(problems) <= 4000),
  help_needed text not null default '' check (char_length(help_needed) <= 4000),
  first_submitted_at timestamptz not null default now(),
  submitted_at timestamptz not null default now(),
  is_late boolean not null default false,
  version int not null default 1,
  unique (cycle_id, pod_id)
);

create table pod_report_versions (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references pod_reports(id),
  version int not null,
  author_id uuid not null references profiles(id),
  payload jsonb not null,
  saved_at timestamptz not null default now(),
  is_late boolean not null,
  unique (report_id, version)
);

-- ───────────────────────── Content banks ─────────────────────────
create table content_banks (
  id uuid primary key default gen_random_uuid(),
  kind text not null unique check (kind in ('daily','practice','duel','vocabulary')),
  title text not null
);

create table import_batches (
  id uuid primary key default gen_random_uuid(),
  bank_id uuid not null references content_banks(id),
  filename text not null,
  uploaded_by uuid references profiles(id),
  uploaded_at timestamptz not null default now(),
  status text not null default 'preview' check (status in ('preview','committed','discarded','deleted')),
  total_rows int not null default 0,
  imported_rows int not null default 0,
  rows jsonb not null default '[]',
  committed_at timestamptz,
  deleted_at timestamptz
);

create table questions (
  id uuid primary key default gen_random_uuid(),
  bank_id uuid not null references content_banks(id),
  exam text not null check (exam in ('SAT','IELTS','AP','NUET')),
  section text not null check (char_length(section) between 1 and 80),
  topic text not null default '' check (char_length(topic) <= 80),
  current_version int not null default 1,
  is_demo boolean not null default false,
  import_batch_id uuid references import_batches(id),
  created_by uuid references profiles(id),
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index questions_bank_idx on questions(bank_id, exam, section) where deleted_at is null;

-- immutable snapshots: past attempts keep pointing at the exact text they answered
create table question_versions (
  id uuid primary key default gen_random_uuid(),
  question_id uuid not null references questions(id),
  version int not null,
  stem text not null check (char_length(stem) between 1 and 4000),
  choices jsonb not null check (jsonb_typeof(choices) = 'array' and jsonb_array_length(choices) between 2 and 6),
  correct_index int not null check (correct_index >= 0),
  explanation text check (explanation is null or char_length(explanation) <= 4000),
  created_at timestamptz not null default now(),
  created_by uuid references profiles(id),
  unique (question_id, version),
  check (correct_index < jsonb_array_length(choices))
);

create table daily_question_schedule (
  id uuid primary key default gen_random_uuid(),
  exam text not null check (exam in ('SAT','IELTS','AP','NUET')),
  publish_date date not null, -- Kazakhstan calendar day
  question_id uuid not null references questions(id),
  question_version_id uuid not null references question_versions(id),
  published_at timestamptz,
  published_by uuid references profiles(id),
  created_at timestamptz not null default now(),
  unique (exam, publish_date)
);

create table practice_draws (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id),
  question_version_id uuid not null references question_versions(id),
  exam text not null,
  section text,
  topic text,
  drawn_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolution text check (resolution in ('answered','skipped'))
);
create index pd_user_idx on practice_draws(user_id, drawn_at desc);

create table attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id),
  mode text not null check (mode in ('daily','practice')),
  question_version_id uuid not null references question_versions(id),
  exam text not null,
  section text,
  schedule_id uuid references daily_question_schedule(id),
  draw_id uuid unique references practice_draws(id),
  selected_index int not null,
  is_correct boolean not null,
  answered_at timestamptz not null default now(),
  kz_day date not null,
  check (mode <> 'daily' or schedule_id is not null),
  check (mode <> 'practice' or draw_id is not null)
);
-- first answer to the question of the day counts, nothing else
create unique index attempts_daily_first_uq on attempts(user_id, schedule_id) where mode = 'daily';
create index attempts_user_idx on attempts(user_id, answered_at);

-- 5 submitted practice answers per Kazakhstan day across all exams
create table practice_daily_usage (
  user_id uuid not null references profiles(id),
  kz_day date not null,
  used int not null default 0 check (used between 0 and 5),
  primary key (user_id, kz_day)
);

create table vocabulary_entries (
  id uuid primary key default gen_random_uuid(),
  bank_id uuid not null references content_banks(id),
  word text not null check (char_length(word) between 1 and 80),
  pronunciation text check (pronunciation is null or char_length(pronunciation) <= 120),
  part_of_speech text,
  definition text not null check (char_length(definition) between 1 and 1000),
  example text check (example is null or char_length(example) <= 1000),
  publish_date date unique,
  is_demo boolean not null default false,
  import_batch_id uuid references import_batches(id),
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);

-- ───────────────────────── Duels & ratings ─────────────────────────
create table rating_seasons (
  id uuid primary key default gen_random_uuid(),
  scope text not null check (scope in ('global','pod')),
  pod_id uuid references pods(id),
  title text not null,
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  started_by uuid references profiles(id),
  reason text,
  check ((scope = 'pod') = (pod_id is not null))
);
create unique index rs_global_active_uq on rating_seasons(scope) where ended_at is null and scope = 'global';
create unique index rs_pod_active_uq on rating_seasons(pod_id) where ended_at is null and scope = 'pod';

create table duel_invitations (
  id uuid primary key default gen_random_uuid(),
  challenger_id uuid not null references profiles(id),
  opponent_id uuid not null references profiles(id),
  exam text not null check (exam in ('SAT','IELTS','AP','NUET')),
  section text not null,
  status text not null default 'pending' check (status in ('pending','accepted','declined','expired','cancelled')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  responded_at timestamptz,
  check (challenger_id <> opponent_id)
);
create unique index di_pending_pair_uq on duel_invitations(challenger_id, opponent_id) where status = 'pending';

create table duel_matches (
  id uuid primary key default gen_random_uuid(),
  invitation_id uuid not null unique references duel_invitations(id),
  exam text not null,
  section text not null,
  player1_id uuid not null references profiles(id),
  player2_id uuid not null references profiles(id),
  status text not null default 'active' check (status in ('active','finished')),
  started_at timestamptz not null default now(),
  deadline_at timestamptz not null,
  finished_at timestamptz,
  p1_correct int,
  p2_correct int,
  p1_time_ms int,
  p2_time_ms int,
  result text check (result in ('player1','player2','draw')),
  winner_id uuid references profiles(id),
  p1_pod_ids uuid[] not null default '{}',
  p2_pod_ids uuid[] not null default '{}'
);

create table duel_questions (
  match_id uuid not null references duel_matches(id),
  idx int not null check (idx between 0 and 2),
  question_version_id uuid not null references question_versions(id),
  primary key (match_id, idx)
);

create table duel_answers (
  match_id uuid not null,
  idx int not null,
  user_id uuid not null references profiles(id),
  shown_at timestamptz not null default now(),
  answered_at timestamptz,
  selected_index int,
  is_correct boolean,
  elapsed_ms int,
  timed_out boolean not null default false,
  primary key (match_id, idx, user_id),
  foreign key (match_id, idx) references duel_questions(match_id, idx)
);

-- append-only ledger, one row per (match, player, season)
create table rating_ledger (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references duel_matches(id),
  user_id uuid not null references profiles(id),
  season_id uuid not null references rating_seasons(id),
  pod_id uuid references pods(id),
  points int not null,
  outcome text not null check (outcome in ('win','draw','loss')),
  created_at timestamptz not null default now(),
  unique (match_id, user_id, season_id)
);

create table leaderboard_publications (
  id uuid primary key default gen_random_uuid(),
  scope text not null check (scope in ('global','pod')),
  pod_id uuid references pods(id),
  season_id uuid not null references rating_seasons(id),
  snapshot jsonb not null,
  published_by uuid references profiles(id),
  published_at timestamptz not null default now()
);

-- ───────────────────────── Community ─────────────────────────
create table chat_channels (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('community','pod')),
  pod_id uuid unique references pods(id),
  title text not null,
  created_at timestamptz not null default now(),
  archived_at timestamptz,
  check ((kind = 'pod') = (pod_id is not null))
);

create table messages (
  id uuid primary key default gen_random_uuid(),
  channel_id uuid not null references chat_channels(id),
  author_id uuid not null references profiles(id),
  client_id uuid not null,
  body text not null check (char_length(body) between 1 and 2000),
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (author_id, client_id)
);
create index messages_channel_idx on messages(channel_id, created_at desc);

create table read_state (
  channel_id uuid not null references chat_channels(id),
  user_id uuid not null references profiles(id),
  last_read_at timestamptz not null default now(),
  primary key (channel_id, user_id)
);

create table qa_threads (
  id uuid primary key default gen_random_uuid(),
  exam text not null check (exam in ('SAT','IELTS','AP','NUET','GENERAL')),
  topic text not null default '' check (char_length(topic) <= 80),
  title text not null check (char_length(title) between 3 and 160),
  body text not null check (char_length(body) between 1 and 6000),
  author_id uuid not null references profiles(id),
  audience text not null default 'all' check (audience in ('all','pod')),
  pod_id uuid references pods(id),
  status text not null default 'open' check (status in ('open','solved')),
  accepted_answer_id uuid,
  created_at timestamptz not null default now(),
  edited_at timestamptz,
  hidden_at timestamptz,
  hidden_by uuid references profiles(id),
  check (audience <> 'pod' or pod_id is not null)
);

create table qa_answers (
  id uuid primary key default gen_random_uuid(),
  thread_id uuid not null references qa_threads(id),
  author_id uuid not null references profiles(id),
  body text not null check (char_length(body) between 1 and 6000),
  created_at timestamptz not null default now(),
  edited_at timestamptz,
  hidden_at timestamptz,
  hidden_by uuid references profiles(id)
);
alter table qa_threads add constraint qa_accepted_fk foreign key (accepted_answer_id) references qa_answers(id);

create sequence support_ticket_number_seq start 1001;
create table support_tickets (
  id uuid primary key default gen_random_uuid(),
  number int not null unique default nextval('support_ticket_number_seq'),
  user_id uuid not null references profiles(id),
  category text not null check (category in ('study','pod','technical')),
  queue text not null check (queue in ('operations','technical')),
  subject text not null check (char_length(subject) between 3 and 160),
  status text not null default 'open' check (status in ('open','in_progress','waiting','resolved')),
  assignee_id uuid references profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  resolved_at timestamptz
);

create table ticket_messages (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references support_tickets(id),
  author_id uuid not null references profiles(id),
  body text not null check (char_length(body) between 1 and 4000),
  created_at timestamptz not null default now()
);

-- ───────────────────────── Organisation ─────────────────────────
create table department_tasks (
  id uuid primary key default gen_random_uuid(),
  department_id uuid references departments(id), -- null = cross-department (Chief of Staff)
  title text not null check (char_length(title) between 1 and 160),
  description text not null default '' check (char_length(description) <= 4000),
  assignee_id uuid references profiles(id),
  due_date date,
  status text not null default 'todo' check (status in ('todo','in_progress','blocked','done')),
  created_by uuid references profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table task_comments (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references department_tasks(id),
  author_id uuid not null references profiles(id),
  body text not null check (char_length(body) between 1 and 2000),
  created_at timestamptz not null default now()
);

create table announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 160),
  body text not null check (char_length(body) between 1 and 4000),
  audience text not null default 'all' check (audience in ('all','exam','pod')),
  exam text check (exam in ('SAT','IELTS','AP','NUET')),
  pod_id uuid references pods(id),
  author_id uuid references profiles(id),
  published_at timestamptz not null default now(),
  check (audience <> 'pod' or pod_id is not null),
  check (audience <> 'exam' or exam is not null)
);

create table notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id),
  kind text not null,
  title text not null,
  body text not null default '',
  link text,
  dedupe_key text unique,
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create index notifications_user_idx on notifications(user_id, created_at desc);

create table scheduled_jobs (
  id uuid primary key default gen_random_uuid(),
  kind text not null,
  payload jsonb not null default '{}',
  ref_type text,
  ref_id uuid,
  run_at timestamptz not null,
  status text not null default 'pending' check (status in ('pending','running','done','failed','cancelled')),
  attempts int not null default 0,
  max_attempts int not null default 5,
  last_error text,
  idempotency_key text not null unique,
  locked_at timestamptz,
  created_at timestamptz not null default now(),
  completed_at timestamptz
);
create index sj_due_idx on scheduled_jobs(run_at) where status = 'pending';
create index sj_ref_idx on scheduled_jobs(ref_type, ref_id);

create table audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references profiles(id),
  action text not null,
  target_type text,
  target_id text,
  metadata jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index audit_created_idx on audit_logs(created_at desc);

-- non-secret integration state. Secrets live only in the hosting provider's env settings.
create table integration_settings (
  key text primary key check (key in ('discord','google_calendar','telegram','storage')),
  enabled boolean not null default false,
  config jsonb not null default '{}',
  verified_at timestamptz,
  updated_by uuid references profiles(id),
  updated_at timestamptz not null default now()
);

-- rate limiting buckets (chat, support, practice, duels)
create table rate_limits (
  bucket text not null,
  user_id uuid not null,
  window_start timestamptz not null,
  hits int not null default 0,
  primary key (bucket, user_id, window_start)
);

-- reference data
insert into departments (slug, name, description) values
  ('media', 'Media', 'Объявления, материалы и коммуникации сообщества'),
  ('hr', 'HR', 'Команда, состав и HR-задачи'),
  ('events', 'Events', 'События, вебинары и регистрации'),
  ('mentorship', 'Mentorship', 'Координация менторов'),
  ('program_operations', 'Program Operations', 'Pod, назначения, учебные банки и отчёты');

insert into content_banks (kind, title) values
  ('daily', 'Вопрос дня'),
  ('practice', 'Случайная практика'),
  ('duel', 'Дуэли'),
  ('vocabulary', 'Слово дня');

insert into chat_channels (kind, title) values ('community', 'Общий чат QAUYM');

insert into integration_settings (key, enabled) values
  ('discord', false), ('google_calendar', false), ('telegram', false), ('storage', false);
