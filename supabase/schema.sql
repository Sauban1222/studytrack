-- StudyGenius AI — Supabase PostgreSQL Schema
-- Run this script in your Supabase Dashboard -> SQL Editor.
-- Safe & idempotent: safe to re-run when upgrading an existing StudyGenius AI database.

-- 1. Users (Super Admin, Admin, Student)
create table if not exists public.users (
  uid text primary key,
  email text not null,
  username text unique,
  student_id text unique,
  full_name text not null default 'Student',
  phone text not null default '',
  avatar_url text not null default '',
  education_level text not null default '',
  grade_or_class text not null default '',
  subjects jsonb not null default '[]'::jsonb,
  preferred_language text not null default 'English',
  daily_study_target_hours numeric not null default 3,
  learning_preferences text not null default '',
  additional_info text not null default '',
  onboarding_completed boolean not null default false,
  role text not null default 'student' check (role in ('student', 'admin', 'super_admin')),
  account_status text not null default 'active' check (account_status in ('active', 'inactive', 'suspended')),
  password_hash text not null default '',
  password_salt text not null default '',
  must_change_password boolean not null default false,
  permissions jsonb not null default '[]'::jsonb,
  created_by text not null default '',
  login_count integer not null default 0,
  last_login_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Idempotent column & constraint upgrades for existing deployments
alter table public.users add column if not exists username text;
alter table public.users add column if not exists student_id text;
alter table public.users add column if not exists phone text not null default '';
alter table public.users add column if not exists avatar_url text not null default '';
alter table public.users add column if not exists additional_info text not null default '';
alter table public.users add column if not exists password_hash text not null default '';
alter table public.users add column if not exists password_salt text not null default '';
alter table public.users add column if not exists must_change_password boolean not null default false;
alter table public.users add column if not exists permissions jsonb not null default '[]'::jsonb;
alter table public.users add column if not exists created_by text not null default '';

do $$
begin
  if exists (select 1 from pg_constraint where conname = 'users_role_check') then
    alter table public.users drop constraint users_role_check;
  end if;
  alter table public.users add constraint users_role_check check (role in ('student', 'admin', 'super_admin'));

  if exists (select 1 from pg_constraint where conname = 'users_account_status_check') then
    alter table public.users drop constraint users_account_status_check;
  end if;
  alter table public.users add constraint users_account_status_check check (account_status in ('active', 'inactive', 'suspended'));
exception when others then
  null;
end $$;

create unique index if not exists idx_users_username_lower on public.users (lower(username)) where username is not null and username <> '';
create unique index if not exists idx_users_student_id on public.users (student_id) where student_id is not null and student_id <> '';
create index if not exists idx_users_role_status on public.users (role, account_status);

-- Legacy managed accounts table (kept for compatibility; admin-created student accounts live in public.users)
create table if not exists public.managed_accounts (
  id text primary key,
  full_name text not null,
  email text not null,
  student_code text not null default '',
  access_key text not null default '',
  role text not null default 'student' check (role in ('student', 'instructor', 'admin')),
  education_level text not null default '',
  grade_or_class text not null default '',
  subjects jsonb not null default '[]'::jsonb,
  status text not null default 'active' check (status in ('active', 'pending', 'suspended')),
  notes text not null default '',
  last_seen_at text not null default '',
  created_by text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. Textbooks & Chunks
create table if not exists public.books (
  id text primary key,
  user_id text not null,
  uploader_name text not null default 'Student',
  uploader_email text not null default '',
  title text not null,
  subject text not null,
  author text not null default '',
  education_level text not null default '',
  total_pages integer not null default 1,
  file_name text not null default 'document.pdf',
  file_size_bytes bigint not null default 1,
  processing_status text not null default 'ready' check (processing_status in ('processing', 'ready', 'needs_review', 'failed')),
  requires_review boolean not null default false,
  summary text not null default '',
  chapter_count integer not null default 0,
  completed_chapters_count integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_books_user_id on public.books(user_id);

create table if not exists public.book_chapters (
  id text primary key,
  user_id text not null,
  book_id text not null references public.books(id) on delete cascade,
  chapter_number integer not null default 1,
  title text not null,
  page_range text not null default '',
  difficulty text not null default 'medium' check (difficulty in ('easy', 'medium', 'hard')),
  estimated_minutes integer not null default 60,
  completed boolean not null default false,
  confidence_level integer not null default 3,
  topics jsonb not null default '[]'::jsonb,
  definitions jsonb not null default '[]'::jsonb,
  formulas jsonb not null default '[]'::jsonb,
  key_concepts jsonb not null default '[]'::jsonb,
  examples jsonb not null default '[]'::jsonb,
  diagram_refs jsonb not null default '[]'::jsonb,
  potential_questions jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_book_chapters_book_user on public.book_chapters(book_id, user_id);

create table if not exists public.document_chunks (
  id text primary key,
  user_id text not null,
  book_id text not null references public.books(id) on delete cascade,
  chunk_index integer not null default 0,
  page_start integer not null default 1,
  page_end integer not null default 1,
  chapter_title text not null default '',
  content text not null,
  created_at timestamptz not null default now()
);
create index if not exists idx_document_chunks_book_user on public.document_chunks(book_id, user_id);

-- 3. Student Scheduling & Exams
create table if not exists public.availability (
  user_id text primary key,
  weekly_slots jsonb not null default '{}'::jsonb,
  school_hours_start text not null default '09:00',
  school_hours_end text not null default '15:00',
  sleep_start text not null default '23:00',
  sleep_end text not null default '07:00',
  preferred_study_duration_min integer not null default 60,
  break_duration_min integer not null default 15,
  max_daily_study_hours numeric not null default 4,
  preferred_study_time text not null default 'evening' check (preferred_study_time in ('morning', 'afternoon', 'evening', 'night', 'flexible')),
  weekly_holidays jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.examinations (
  id text primary key,
  user_id text not null,
  title text not null,
  subject text not null,
  exam_date text not null,
  book_id text not null default '',
  book_title text not null default '',
  included_chapter_ids jsonb not null default '[]'::jsonb,
  included_chapter_titles jsonb not null default '[]'::jsonb,
  priority text not null default 'medium' check (priority in ('high', 'medium', 'low')),
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_examinations_user_id on public.examinations(user_id);

create table if not exists public.timetables (
  id text primary key,
  user_id text not null,
  title text not null,
  week_start_date text not null,
  feasible boolean not null default true,
  conflict_explanation text not null default '',
  recommendations jsonb not null default '[]'::jsonb,
  total_planned_minutes integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_timetables_user_id on public.timetables(user_id);

create table if not exists public.study_sessions (
  id text primary key,
  user_id text not null,
  timetable_id text not null default '',
  day_of_week text not null,
  date text not null,
  start_time text not null,
  end_time text not null,
  duration_minutes integer not null default 30,
  session_type text not null default 'study' check (session_type in ('study', 'break', 'revision', 'practice')),
  subject text not null,
  book_id text not null default '',
  book_title text not null default '',
  chapter_id text not null default '',
  chapter_title text not null default '',
  topic text not null default '',
  priority text not null default 'medium' check (priority in ('high', 'medium', 'low')),
  status text not null default 'planned' check (status in ('planned', 'completed', 'missed', 'skipped', 'rescheduled')),
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_study_sessions_user_id on public.study_sessions(user_id);

-- 4. Learning Materials & Assessments
create table if not exists public.quizzes (
  id text primary key,
  user_id text not null,
  subject text not null,
  book_id text not null default '',
  book_title text not null default '',
  chapter_id text not null default '',
  chapter_title text not null default '',
  topic text not null default '',
  difficulty text not null default 'medium' check (difficulty in ('easy', 'medium', 'hard')),
  question_count integer not null default 5,
  timed_minutes integer not null default 15,
  questions jsonb not null default '[]'::jsonb,
  answers jsonb not null default '[]'::jsonb,
  score integer not null default 0,
  total_questions integer not null default 5,
  percentage numeric not null default 0,
  weak_topics jsonb not null default '[]'::jsonb,
  recommendations jsonb not null default '[]'::jsonb,
  status text not null default 'ready' check (status in ('ready', 'completed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_quizzes_user_id on public.quizzes(user_id);

create table if not exists public.notes (
  id text primary key,
  user_id text not null,
  note_type text not null check (note_type in ('short', 'detailed', 'summary', 'definitions', 'formulas', 'questions', 'last_minute', 'test_prep')),
  subject text not null,
  book_id text not null default '',
  book_title text not null default '',
  chapter_id text not null default '',
  chapter_title text not null default '',
  title text not null,
  learning_level text not null default 'Undergraduate',
  language text not null default 'English',
  exam_focused boolean not null default false,
  content_markdown text not null,
  definitions jsonb not null default '[]'::jsonb,
  formulas jsonb not null default '[]'::jsonb,
  important_questions jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_notes_user_id on public.notes(user_id);

create table if not exists public.exam_papers (
  id text primary key,
  user_id text not null,
  author_name text not null default 'Student',
  title text not null,
  institution text not null default '',
  subject text not null,
  book_id text not null default '',
  book_title text not null default '',
  chapter_titles jsonb not null default '[]'::jsonb,
  custom_prompt text not null default '',
  difficulty text not null default 'balanced' check (difficulty in ('easy', 'balanced', 'hard')),
  duration_minutes integer not null default 90,
  total_marks integer not null default 100,
  instructions text not null default '',
  mcqs jsonb not null default '[]'::jsonb,
  short_questions jsonb not null default '[]'::jsonb,
  long_questions jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_exam_papers_user_id on public.exam_papers(user_id);

create table if not exists public.revision_tasks (
  id text primary key,
  user_id text not null,
  book_id text not null default '',
  book_title text not null default '',
  chapter_id text not null default '',
  chapter_title text not null default '',
  subject text not null,
  stage integer not null default 1,
  interval_days integer not null default 1,
  due_date text not null,
  difficulty text not null default 'medium' check (difficulty in ('easy', 'medium', 'hard')),
  last_quiz_score numeric not null default 0,
  confidence integer not null default 3,
  status text not null default 'pending' check (status in ('pending', 'completed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_revision_tasks_user_id on public.revision_tasks(user_id);

create table if not exists public.flashcards (
  id text primary key,
  user_id text not null,
  book_id text not null default '',
  book_title text not null default '',
  chapter_id text not null default '',
  chapter_title text not null default '',
  subject text not null default 'General',
  front text not null,
  back text not null,
  difficulty text not null default 'medium' check (difficulty in ('easy', 'medium', 'hard')),
  mastery integer not null default 1 check (mastery >= 1 and mastery <= 5),
  next_review_date text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_flashcards_user_id on public.flashcards(user_id);

create table if not exists public.assistant_messages (
  id text primary key,
  user_id text not null,
  book_id text not null default '',
  book_title text not null default '',
  role text not null check (role in ('user', 'assistant')),
  content text not null,
  citations jsonb not null default '[]'::jsonb,
  general_knowledge_note text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists idx_assistant_messages_user_id on public.assistant_messages(user_id);

create table if not exists public.activity_logs (
  id text primary key,
  user_id text not null,
  activity_type text not null check (activity_type in (
    'book_uploaded', 'session_completed', 'quiz_completed',
    'note_generated', 'revision_completed', 'exam_added',
    'timetable_generated', 'paper_generated', 'login', 'password_changed'
  )),
  title text not null,
  subject text not null default '',
  minutes_spent integer not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists idx_activity_logs_user_id on public.activity_logs(user_id);

-- Upgrade activity_logs check constraint safely
do $$
begin
  if exists (select 1 from pg_constraint where conname = 'activity_logs_activity_type_check') then
    alter table public.activity_logs drop constraint activity_logs_activity_type_check;
  end if;
  alter table public.activity_logs add constraint activity_logs_activity_type_check check (
    activity_type in (
      'book_uploaded', 'session_completed', 'quiz_completed',
      'note_generated', 'revision_completed', 'exam_added',
      'timetable_generated', 'paper_generated', 'login', 'password_changed'
    )
  );
exception when others then
  null;
end $$;

-- 5. Notifications, AI Telemetry, Admin Audit Logs, Password Resets, Platform Governance
create table if not exists public.notifications (
  id text primary key,
  target_role text not null default 'student' check (target_role in ('all', 'student', 'admin')),
  target_user_id text not null default '',
  title text not null,
  message text not null,
  tone text not null default 'info' check (tone in ('info', 'warning', 'critical')),
  created_by text not null default '',
  read_by jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists idx_notifications_created_at on public.notifications(created_at desc);

create table if not exists public.admin_activity_logs (
  id text primary key,
  actor_uid text not null,
  actor_email text not null default '',
  actor_role text not null default 'admin',
  action text not null,
  target_type text not null default '',
  target_id text not null default '',
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists idx_admin_activity_logs_created on public.admin_activity_logs(created_at desc);

create table if not exists public.ai_usage_logs (
  id text primary key,
  user_id text not null,
  user_role text not null default 'student',
  endpoint text not null,
  model text not null default 'gemini-4-hydrogen',
  prompt_tokens integer not null default 0,
  completion_tokens integer not null default 0,
  total_tokens integer not null default 0,
  latency_ms integer not null default 0,
  status text not null default 'success' check (status in ('success', 'error', 'rate_limited')),
  error_message text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists idx_ai_usage_logs_user_created on public.ai_usage_logs(user_id, created_at desc);

create table if not exists public.password_reset_requests (
  id text primary key,
  user_uid text not null default '',
  identifier text not null,
  reason text not null default '',
  status text not null default 'pending' check (status in ('pending', 'resolved', 'dismissed')),
  resolved_by text not null default '',
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);
create index if not exists idx_password_reset_requests_status on public.password_reset_requests(status, created_at desc);

create table if not exists public.platform_settings (
  id text primary key default 'global',
  announcement_enabled boolean not null default false,
  announcement_title text not null default '',
  announcement_message text not null default '',
  announcement_tone text not null default 'info' check (announcement_tone in ('info', 'warning', 'critical')),
  maintenance_mode boolean not null default false,
  maintenance_message text not null default 'Scheduled platform maintenance is underway. Student workspaces will resume shortly.',
  allow_new_registrations boolean not null default false,
  enable_exam_paper_builder boolean not null default true,
  enable_assistant boolean not null default true,
  enable_quiz_generator boolean not null default true,
  enable_notes_generator boolean not null default true,
  enable_timetable_generator boolean not null default true,
  max_upload_size_mb integer not null default 50,
  max_daily_ai_requests integer not null default 60,
  updated_at timestamptz not null default now()
);
alter table public.platform_settings add column if not exists max_daily_ai_requests integer not null default 60;

-- Lock down direct public PostgREST access; StudyGenius AI accesses Supabase strictly via server-side API routes.
alter table public.users enable row level security;
alter table public.managed_accounts enable row level security;
alter table public.books enable row level security;
alter table public.book_chapters enable row level security;
alter table public.document_chunks enable row level security;
alter table public.availability enable row level security;
alter table public.examinations enable row level security;
alter table public.timetables enable row level security;
alter table public.study_sessions enable row level security;
alter table public.quizzes enable row level security;
alter table public.notes enable row level security;
alter table public.exam_papers enable row level security;
alter table public.revision_tasks enable row level security;
alter table public.flashcards enable row level security;
alter table public.assistant_messages enable row level security;
alter table public.activity_logs enable row level security;
alter table public.notifications enable row level security;
alter table public.admin_activity_logs enable row level security;
alter table public.ai_usage_logs enable row level security;
alter table public.password_reset_requests enable row level security;
alter table public.platform_settings enable row level security;
