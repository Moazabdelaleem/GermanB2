-- Supabase/PostgreSQL foundation. Apply in a non-production project first.
-- Auth identities live in auth.users; passwords are never stored in app tables.
create extension if not exists pgcrypto;

create table if not exists public.user_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default 'Learner' check (char_length(display_name) between 1 and 80),
  current_level text not null default 'A2' check (current_level in ('A2','B1','B2')),
  target_level text not null default 'B2' check (target_level in ('A2','B1','B2')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.user_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  daily_goal_minutes smallint not null default 60 check (daily_goal_minutes between 10 and 240),
  locale text not null default 'en' check (locale in ('en','de','ar')),
  ai_consent_at timestamptz,
  updated_at timestamptz not null default now()
);

create table if not exists public.user_roles (
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('student','admin','premium')),
  granted_at timestamptz not null default now(),
  granted_by uuid references auth.users(id) on delete set null,
  primary key(user_id, role)
);

-- Content is versioned by (id, version); published history is retained.
create table if not exists public.lessons (
  id uuid not null default gen_random_uuid(),
  version integer not null check (version > 0),
  content_key text not null,
  title text not null check (char_length(title) between 1 and 180),
  cefr_level text not null check (cefr_level in ('A2','B1','B2')),
  module_key text not null,
  skill text not null check (skill in ('Lesen','Hören','Schreiben','Sprechen','Grammatik','Wortschatz','Integrated')),
  learning_objectives jsonb not null default '[]'::jsonb check (jsonb_typeof(learning_objectives)='array'),
  explanation text not null,
  prerequisites text[] not null default '{}',
  status text not null default 'draft' check (status in ('draft','published','disabled')),
  verification_status text not null default 'awaiting-review' check (verification_status in ('verified','ai-generated','awaiting-review')),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key(id, version), unique(content_key, version)
);

create table if not exists public.lesson_sections (
  id uuid primary key default gen_random_uuid(),
  lesson_id uuid not null,
  lesson_version integer not null,
  position smallint not null check (position >= 0),
  section_type text not null check (section_type in ('explanation','example','exercise','resource','summary')),
  content jsonb not null,
  created_at timestamptz not null default now(),
  foreign key(lesson_id, lesson_version) references public.lessons(id, version) on delete cascade,
  unique(lesson_id, lesson_version, position)
);

create table if not exists public.questions (
  id uuid not null default gen_random_uuid(),
  version integer not null check(version > 0),
  lesson_id uuid,
  lesson_version integer,
  content_key text not null,
  skill text not null check (skill in ('Lesen','Hören','Schreiben','Sprechen','Grammatik','Wortschatz','Integrated')),
  question_type text not null check (question_type in ('mcq','fill','reorder','translate','matching','true_false','short_answer','reading','listening','speaking','correction')),
  prompt text not null,
  explanation text not null,
  difficulty text not null check (difficulty in ('easy','medium','stretch')),
  topic text not null,
  source_id uuid,
  verification_status text not null default 'awaiting-review' check (verification_status in ('verified','ai-generated','awaiting-review')),
  status text not null default 'draft' check (status in ('draft','published','disabled')),
  ambiguous boolean not null default false,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key(id, version), unique(content_key, version),
  foreign key(lesson_id, lesson_version) references public.lessons(id, version) on delete restrict,
  check ((lesson_id is null) = (lesson_version is null))
);

create table if not exists public.question_options (
  id uuid primary key default gen_random_uuid(),
  question_id uuid not null,
  question_version integer not null,
  position smallint not null check(position >= 0),
  option_text text not null,
  foreign key(question_id, question_version) references public.questions(id, version) on delete cascade,
  unique(question_id, question_version, position)
);

-- Correct keys are deliberately not readable from the public questions API.
-- A trusted grading endpoint should read this table with a server-only credential.
create table if not exists public.question_answer_keys (
  question_id uuid not null,
  question_version integer not null,
  correct_answer jsonb not null,
  accepted_answers jsonb not null default '[]'::jsonb check(jsonb_typeof(accepted_answers)='array'),
  rationale text not null,
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  primary key(question_id, question_version),
  foreign key(question_id, question_version) references public.questions(id, version) on delete cascade
);

create table if not exists public.vocabulary (
  id uuid not null default gen_random_uuid(),
  version integer not null default 1 check(version > 0),
  content_key text not null,
  german_word text not null,
  article text,
  plural text,
  english_meaning text not null,
  arabic_meaning text not null default '',
  example_sentences jsonb not null default '[]'::jsonb check(jsonb_typeof(example_sentences)='array'),
  cefr_level text not null check(cefr_level in ('A2','B1','B2')),
  status text not null default 'draft' check(status in ('draft','published','disabled')),
  verification_status text not null default 'awaiting-review' check(verification_status in ('verified','ai-generated','awaiting-review')),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  primary key(id, version), unique(content_key, version)
);

create table if not exists public.learning_resources (
  id uuid primary key default gen_random_uuid(),
  content_key text unique not null,
  title text not null,
  provider text not null,
  url text not null check(url ~ '^https://'),
  resource_type text not null,
  cefr_level text not null,
  related_skill text not null,
  topic text not null,
  description text not null default '',
  verification_status text not null default 'awaiting-review' check(verification_status in ('verified','ai-generated','awaiting-review')),
  last_verified_at timestamptz,
  status text not null default 'draft' check(status in ('draft','published','disabled')),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);

create table if not exists public.lesson_resources (
  lesson_id uuid not null,
  lesson_version integer not null,
  resource_id uuid not null references public.learning_resources(id) on delete restrict,
  primary key(lesson_id, lesson_version, resource_id),
  foreign key(lesson_id, lesson_version) references public.lessons(id, version) on delete cascade
);
alter table public.questions add constraint questions_source_resource_fk
  foreign key(source_id) references public.learning_resources(id) on delete set null;

create table if not exists public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  plan text not null check(plan in ('free','plus','pro')),
  status text not null check(status in ('trialing','active','past_due','canceled','expired')),
  provider text,
  provider_customer_ref text,
  provider_subscription_ref text unique,
  starts_at timestamptz not null default now(), expires_at timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);

create table if not exists public.payment_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  subscription_id uuid references public.subscriptions(id) on delete set null,
  provider text not null,
  provider_transaction_ref text,
  amount_minor bigint not null check(amount_minor >= 0), currency char(3) not null,
  status text not null check(status in ('pending','succeeded','failed','refunded')),
  created_at timestamptz not null default now(), unique(provider, provider_transaction_ref)
);

create table if not exists public.learning_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  activity_type text not null,
  started_at timestamptz not null default now(), completed_at timestamptz,
  duration_seconds integer check(duration_seconds is null or duration_seconds between 0 and 86400),
  metadata jsonb not null default '{}'::jsonb check(jsonb_typeof(metadata)='object')
);

create table if not exists public.user_progress (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  lesson_id uuid,
  lesson_version integer,
  content_key text not null,
  completion_status text not null default 'in_progress' check(completion_status in ('not_started','in_progress','completed')),
  best_score numeric(5,2) check(best_score is null or best_score between 0 and 100),
  time_spent_seconds integer not null default 0 check(time_spent_seconds >= 0),
  started_at timestamptz,
  completed_at timestamptz,
  updated_at timestamptz not null default now(),
  foreign key(lesson_id, lesson_version) references public.lessons(id, version) on delete restrict,
  check (lesson_id is null or lesson_version is not null),
  unique(user_id, content_key, lesson_version)
);

create table if not exists public.exercise_attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  client_attempt_id text not null,
  question_id uuid,
  question_version integer,
  question_key text not null,
  lesson_key text,
  skill text not null check(skill in ('Lesen','Hören','Schreiben','Sprechen','Grammatik','Wortschatz','Integrated')),
  submitted_answer jsonb,
  is_correct boolean,
  grading_status text not null check(grading_status in ('correct','incorrect','needs-review','self-rated')),
  time_spent_ms integer check(time_spent_ms is null or time_spent_ms >= 0),
  created_at timestamptz not null default now(),
  foreign key(question_id, question_version) references public.questions(id, version) on delete restrict,
  check ((question_id is null) = (question_version is null)),
  unique(user_id, client_attempt_id)
);

create table if not exists public.mistake_history (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  attempt_id uuid references public.exercise_attempts(id) on delete set null,
  question_key text,
  category text not null,
  original_answer text not null,
  corrected_answer text not null,
  explanation text not null,
  occurrence_count integer not null default 1 check(occurrence_count > 0),
  review_status text not null default 'needs-review' check(review_status in ('needs-review','reviewed','mastered')),
  created_at timestamptz not null default now(), last_seen_at timestamptz not null default now()
);

create table if not exists public.flashcard_progress (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  vocabulary_id uuid not null,
  vocabulary_version integer not null,
  due_at timestamptz not null default now(), interval_days integer not null default 0 check(interval_days >= 0),
  repetitions integer not null default 0 check(repetitions >= 0), ease_factor numeric(4,2) not null default 2.50 check(ease_factor between 1.30 and 4.00),
  last_quality smallint check(last_quality between 0 and 5), last_reviewed_at timestamptz,
  foreign key(vocabulary_id, vocabulary_version) references public.vocabulary(id, version) on delete restrict,
  unique(user_id, vocabulary_id, vocabulary_version)
);

create table if not exists public.assessments (
  id uuid primary key default gen_random_uuid(),
  content_key text not null,
  title text not null,
  cefr_level text not null check(cefr_level in ('A2','B1','B2')),
  assessment_type text not null check(assessment_type in ('placement','lesson','weekly','monthly','stage','skill')),
  status text not null default 'draft' check(status in ('draft','published','disabled')),
  created_at timestamptz not null default now(), unique(content_key)
);

create table if not exists public.assessment_results (
  id uuid primary key default gen_random_uuid(),
  assessment_id uuid not null references public.assessments(id) on delete restrict,
  user_id uuid not null references auth.users(id) on delete cascade,
  skill text check(skill is null or skill in ('Lesen','Hören','Schreiben','Sprechen','Grammatik','Integrated')),
  score numeric(5,2) not null check(score between 0 and 100),
  answers jsonb not null default '[]'::jsonb check(jsonb_typeof(answers)='array'),
  started_at timestamptz not null default now(), completed_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create table if not exists public.achievements (
  id uuid primary key default gen_random_uuid(), content_key text unique not null,
  title text not null, description text not null, rule jsonb not null default '{}'::jsonb
);
create table if not exists public.user_achievements (
  user_id uuid not null references auth.users(id) on delete cascade,
  achievement_id uuid not null references public.achievements(id) on delete cascade,
  awarded_at timestamptz not null default now(), primary key(user_id, achievement_id)
);
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null, payload jsonb not null default '{}'::jsonb,
  read_at timestamptz, created_at timestamptz not null default now()
);
create table if not exists public.admin_audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references auth.users(id) on delete set null,
  action text not null, entity_type text not null, entity_key text not null,
  details jsonb not null default '{}'::jsonb, created_at timestamptz not null default now()
);

create index if not exists idx_lessons_published_path on public.lessons(cefr_level,module_key,status);
create index if not exists idx_questions_lesson_topic on public.questions(lesson_id,lesson_version,topic);
create index if not exists idx_resources_topic_level on public.learning_resources(cefr_level,related_skill,status);
create index if not exists idx_subscriptions_user_status on public.subscriptions(user_id,status,expires_at);
create index if not exists idx_sessions_user_date on public.learning_sessions(user_id,started_at desc);
create index if not exists idx_progress_user_updated on public.user_progress(user_id,updated_at desc);
create index if not exists idx_attempts_user_date on public.exercise_attempts(user_id,created_at desc);
create index if not exists idx_attempts_user_skill_date on public.exercise_attempts(user_id,skill,created_at desc);
create index if not exists idx_mistakes_user_status_count on public.mistake_history(user_id,review_status,occurrence_count desc);
create index if not exists idx_flashcards_due on public.flashcard_progress(user_id,due_at);
create index if not exists idx_results_user_assessment on public.assessment_results(user_id,assessment_id,completed_at desc);
create index if not exists idx_notifications_user_unread on public.notifications(user_id,created_at desc) where read_at is null;

-- Profile/student-role provisioning runs only from the trusted auth.users trigger.
create or replace function public.handle_new_auth_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.user_profiles(user_id, display_name)
  values (new.id, coalesce(nullif(left(new.raw_user_meta_data ->> 'display_name', 80), ''), 'Learner'))
  on conflict (user_id) do nothing;
  insert into public.user_preferences(user_id) values(new.id) on conflict do nothing;
  insert into public.user_roles(user_id, role) values(new.id, 'student') on conflict do nothing;
  return new;
end;
$$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
for each row execute procedure public.handle_new_auth_user();

create or replace function public.is_platform_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.user_roles r where r.user_id = (select auth.uid()) and r.role = 'admin');
$$;
create or replace function public.has_active_plan(required_plan text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.subscriptions s
    where s.user_id = (select auth.uid()) and s.status in ('trialing','active')
      and (s.expires_at is null or s.expires_at > now())
      and (s.plan = required_plan or (required_plan = 'plus' and s.plan = 'pro'))
  );
$$;
revoke all on function public.handle_new_auth_user() from public, anon, authenticated;
revoke all on function public.is_platform_admin() from public, anon;
revoke all on function public.has_active_plan(text) from public, anon;
grant execute on function public.is_platform_admin() to authenticated;
grant execute on function public.has_active_plan(text) to authenticated;

-- Enable RLS on every application table before granting API access.
do $$ declare t text; begin
  foreach t in array array['user_profiles','user_preferences','user_roles','lessons','lesson_sections','questions','question_options','question_answer_keys','vocabulary','learning_resources','lesson_resources','subscriptions','payment_transactions','learning_sessions','user_progress','exercise_attempts','mistake_history','flashcard_progress','assessments','assessment_results','achievements','user_achievements','notifications','admin_audit_logs'] loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

-- Default deny: policies below expose only published content and each user's own records.
create policy profile_read_self on public.user_profiles for select to authenticated using (user_id = (select auth.uid()) or public.is_platform_admin());
create policy profile_update_self on public.user_profiles for update to authenticated using(user_id=(select auth.uid())) with check(user_id=(select auth.uid()));
create policy preferences_self on public.user_preferences for all to authenticated using(user_id=(select auth.uid())) with check(user_id=(select auth.uid()));
create policy roles_read_self_or_admin on public.user_roles for select to authenticated using(user_id=(select auth.uid()) or public.is_platform_admin());

create policy lessons_read_published on public.lessons for select to anon, authenticated using(status='published' and verification_status='verified');
create policy lessons_admin_all on public.lessons for all to authenticated using(public.is_platform_admin()) with check(public.is_platform_admin());
create policy sections_read_published on public.lesson_sections for select to anon, authenticated using(exists(select 1 from public.lessons l where l.id=lesson_id and l.version=lesson_version and l.status='published' and l.verification_status='verified'));
create policy sections_admin_all on public.lesson_sections for all to authenticated using(public.is_platform_admin()) with check(public.is_platform_admin());
create policy questions_read_published on public.questions for select to anon, authenticated using(status='published' and verification_status='verified');
create policy questions_admin_all on public.questions for all to authenticated using(public.is_platform_admin()) with check(public.is_platform_admin());
create policy options_read_published on public.question_options for select to anon, authenticated using(exists(select 1 from public.questions q where q.id=question_id and q.version=question_version and q.status='published' and q.verification_status='verified'));
create policy options_admin_all on public.question_options for all to authenticated using(public.is_platform_admin()) with check(public.is_platform_admin());
create policy answer_keys_admin_all on public.question_answer_keys for all to authenticated using(public.is_platform_admin()) with check(public.is_platform_admin());
create policy vocabulary_read_published on public.vocabulary for select to anon, authenticated using(status='published' and verification_status='verified');
create policy vocabulary_admin_all on public.vocabulary for all to authenticated using(public.is_platform_admin()) with check(public.is_platform_admin());
create policy resources_read_published on public.learning_resources for select to anon, authenticated using(status='published' and verification_status='verified');
create policy resources_admin_all on public.learning_resources for all to authenticated using(public.is_platform_admin()) with check(public.is_platform_admin());
create policy lesson_resources_read_published on public.lesson_resources for select to anon, authenticated using(exists(select 1 from public.lessons l where l.id=lesson_id and l.version=lesson_version and l.status='published' and l.verification_status='verified'));
create policy lesson_resources_admin_all on public.lesson_resources for all to authenticated using(public.is_platform_admin()) with check(public.is_platform_admin());

create policy subscriptions_read_self on public.subscriptions for select to authenticated using(user_id=(select auth.uid()) or public.is_platform_admin());
create policy payment_read_self on public.payment_transactions for select to authenticated using(user_id=(select auth.uid()) or public.is_platform_admin());
create policy sessions_self on public.learning_sessions for all to authenticated using(user_id=(select auth.uid())) with check(user_id=(select auth.uid()));
create policy progress_self on public.user_progress for all to authenticated using(user_id=(select auth.uid())) with check(user_id=(select auth.uid()));
create policy attempts_read_self on public.exercise_attempts for select to authenticated using(user_id=(select auth.uid()));
create policy attempts_insert_self on public.exercise_attempts for insert to authenticated with check(user_id=(select auth.uid()));
create policy mistakes_self on public.mistake_history for all to authenticated using(user_id=(select auth.uid())) with check(user_id=(select auth.uid()));
create policy flashcards_self on public.flashcard_progress for all to authenticated using(user_id=(select auth.uid())) with check(user_id=(select auth.uid()));

create policy assessments_read_published on public.assessments for select to anon, authenticated using(status='published');
create policy assessments_admin_all on public.assessments for all to authenticated using(public.is_platform_admin()) with check(public.is_platform_admin());
create policy results_read_self on public.assessment_results for select to authenticated using(user_id=(select auth.uid()));
create policy results_insert_self on public.assessment_results for insert to authenticated with check(user_id=(select auth.uid()));
create policy achievements_read on public.achievements for select to anon, authenticated using(true);
create policy user_achievements_read_self on public.user_achievements for select to authenticated using(user_id=(select auth.uid()));
create policy notifications_read_self on public.notifications for select to authenticated using(user_id=(select auth.uid()));
create policy notifications_update_self on public.notifications for update to authenticated using(user_id=(select auth.uid())) with check(user_id=(select auth.uid()));
create policy admin_audit_admin_only on public.admin_audit_logs for all to authenticated using(public.is_platform_admin()) with check(public.is_platform_admin());

-- Keep client role escalation impossible; only trusted backend/service-role provisioning may grant admin/premium.
revoke insert, update, delete on public.user_roles from anon, authenticated;
revoke insert, update, delete on public.subscriptions, public.payment_transactions from anon, authenticated;
revoke all on public.question_answer_keys from anon;
revoke update, delete on public.exercise_attempts from anon, authenticated;
grant select on public.lessons, public.lesson_sections, public.questions, public.question_options,
  public.vocabulary, public.learning_resources, public.lesson_resources, public.assessments, public.achievements
  to anon, authenticated;
grant select on public.user_profiles, public.user_preferences, public.user_roles, public.subscriptions,
  public.payment_transactions, public.learning_sessions, public.user_progress, public.exercise_attempts,
  public.mistake_history, public.flashcard_progress, public.assessment_results, public.user_achievements,
  public.notifications, public.admin_audit_logs to authenticated;
grant update on public.user_profiles to authenticated;
grant insert, update on public.user_preferences to authenticated;
grant select, insert, update, delete on public.lessons, public.lesson_sections, public.questions,
  public.question_options, public.question_answer_keys, public.vocabulary, public.learning_resources,
  public.lesson_resources, public.assessments to authenticated;
grant insert, update on public.learning_sessions, public.user_progress, public.mistake_history,
  public.flashcard_progress, public.notifications to authenticated;
grant insert on public.exercise_attempts, public.assessment_results, public.admin_audit_logs to authenticated;
grant update on public.notifications to authenticated;
