-- PersonSchool: Schema inicial completo + Triggers + Row Level Security (RLS)
-- Execute este arquivo no SQL Editor do projeto Supabase.

create extension if not exists "pgcrypto";

-- 1. Trigger utilitário para updated_at
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = timezone('utc'::text, now());
  return new;
end;
$$;

-- 2. Perfis de professores (1:1 com auth.users)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text,
  institution text,
  default_education_level text,
  accepted_terms_at timestamptz,
  created_at timestamptz not null default timezone('utc'::text, now()),
  updated_at timestamptz not null default timezone('utc'::text, now())
);

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, full_name, accepted_terms_at)
  values (
    new.id,
    nullif(trim(coalesce(new.raw_user_meta_data ->> 'full_name', '')), ''),
    case
      when (new.raw_user_meta_data ->> 'accepted_terms_at') is not null
        then (new.raw_user_meta_data ->> 'accepted_terms_at')::timestamptz
      else null
    end
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- 3. Turmas / Disciplinas
create table if not exists public.classes (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.profiles(id) on delete cascade,
  title text not null check (char_length(title) between 2 and 160),
  subject text not null check (char_length(subject) between 2 and 120),
  education_level text,
  bncc_enabled boolean not null default false,
  syllabus_raw text not null default '',
  source_filename text,
  total_lessons integer not null default 16 check (total_lessons between 1 and 120),
  lesson_duration_min integer not null default 50 check (lesson_duration_min between 15 and 240),
  status text not null default 'draft' check (status in ('draft', 'diagnostic_open', 'roadmap_ready', 'active', 'archived')),
  created_at timestamptz not null default timezone('utc'::text, now()),
  updated_at timestamptz not null default timezone('utc'::text, now())
);

create index if not exists idx_classes_teacher_id on public.classes(teacher_id);

drop trigger if exists trg_classes_updated_at on public.classes;
create trigger trg_classes_updated_at
  before update on public.classes
  for each row execute function public.set_updated_at();

-- 4. Tópicos estruturados (pré-requisitos, centrais, complementares)
create table if not exists public.topics (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes(id) on delete cascade,
  title text not null check (char_length(title) between 2 and 200),
  description text not null default '',
  category text not null check (category in ('prerequisite', 'core', 'complementary')),
  bncc_code text,
  target_bloom text not null default 'understand' check (target_bloom in ('remember', 'understand', 'apply', 'analyze', 'evaluate', 'create')),
  order_index integer not null default 0,
  created_at timestamptz not null default timezone('utc'::text, now())
);

create index if not exists idx_topics_class_id on public.topics(class_id);

-- 5. Unidades do Roadmap (UbD / Backward Design)
create table if not exists public.roadmap_units (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes(id) on delete cascade,
  title text not null check (char_length(title) between 2 and 200),
  essential_question text not null default '',
  enduring_understanding text not null default '',
  order_index integer not null default 0,
  created_at timestamptz not null default timezone('utc'::text, now()),
  updated_at timestamptz not null default timezone('utc'::text, now())
);

create index if not exists idx_roadmap_units_class_id on public.roadmap_units(class_id);

drop trigger if exists trg_roadmap_units_updated_at on public.roadmap_units;
create trigger trg_roadmap_units_updated_at
  before update on public.roadmap_units
  for each row execute function public.set_updated_at();

-- 6. Aulas do semestre (Etapa 1: metadados + Etapa 2: plano em 5 blocos)
create table if not exists public.lessons (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes(id) on delete cascade,
  unit_id uuid not null references public.roadmap_units(id) on delete cascade,
  lesson_number integer not null check (lesson_number >= 1),
  title text not null check (char_length(title) between 2 and 220),
  lesson_type text not null default 'core' check (lesson_type in ('leveling', 'core', 'review', 'assessment')),
  emphasis text not null default 'normal' check (emphasis in ('high', 'normal', 'condensed')),
  duration_min integer not null default 50 check (duration_min between 15 and 240),
  diagnostic_rationale text not null default '',
  topic_ids uuid[] not null default '{}',
  status text not null default 'planned' check (status in ('planned', 'detailed', 'taught')),
  plan_content jsonb,
  teacher_notes text not null default '',
  created_at timestamptz not null default timezone('utc'::text, now()),
  updated_at timestamptz not null default timezone('utc'::text, now())
);

create index if not exists idx_lessons_class_id on public.lessons(class_id);
create index if not exists idx_lessons_unit_id on public.lessons(unit_id);

drop trigger if exists trg_lessons_updated_at on public.lessons;
create trigger trg_lessons_updated_at
  before update on public.lessons
  for each row execute function public.set_updated_at();

-- 7. Avaliações unificadas (Diagnóstico, Tarefa, Prova, Revisão)
create table if not exists public.assessments (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes(id) on delete cascade,
  unit_id uuid references public.roadmap_units(id) on delete set null,
  lesson_id uuid references public.lessons(id) on delete set null,
  title text not null check (char_length(title) between 2 and 220),
  instructions text not null default '',
  assessment_type text not null check (assessment_type in ('diagnostic', 'homework', 'exam', 'review')),
  share_code text not null unique,
  is_published boolean not null default false,
  allow_student_feedback boolean not null default false,
  status text not null default 'draft' check (status in ('draft', 'open', 'closed')),
  created_at timestamptz not null default timezone('utc'::text, now()),
  updated_at timestamptz not null default timezone('utc'::text, now())
);

create index if not exists idx_assessments_class_id on public.assessments(class_id);
create index if not exists idx_assessments_share_code on public.assessments(share_code);

drop trigger if exists trg_assessments_updated_at on public.assessments;
create trigger trg_assessments_updated_at
  before update on public.assessments
  for each row execute function public.set_updated_at();

-- 8. Questões das avaliações (objetivas e dissertativas com rubrica)
create table if not exists public.assessment_questions (
  id uuid primary key default gen_random_uuid(),
  assessment_id uuid not null references public.assessments(id) on delete cascade,
  topic_id uuid references public.topics(id) on delete set null,
  order_index integer not null default 0,
  question_type text not null check (question_type in ('multiple_choice', 'open_ended')),
  bloom_level text not null default 'understand' check (bloom_level in ('remember', 'understand', 'apply', 'analyze', 'evaluate', 'create')),
  prompt text not null check (char_length(prompt) >= 3),
  options jsonb,
  correct_option_index integer,
  expected_answer text,
  rubric jsonb,
  points numeric(6,2) not null default 1 check (points > 0),
  created_at timestamptz not null default timezone('utc'::text, now())
);

create index if not exists idx_assessment_questions_assessment_id on public.assessment_questions(assessment_id);
create index if not exists idx_assessment_questions_topic_id on public.assessment_questions(topic_id);

-- 9. Alunos (coleta mínima LGPD — sem criação obrigatória de conta)
create table if not exists public.students (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes(id) on delete cascade,
  display_name text not null check (char_length(display_name) between 2 and 120),
  external_identifier text,
  created_at timestamptz not null default timezone('utc'::text, now())
);

create index if not exists idx_students_class_id on public.students(class_id);

-- 10. Submissões de avaliações online
create table if not exists public.submissions (
  id uuid primary key default gen_random_uuid(),
  assessment_id uuid not null references public.assessments(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  session_token_hash text not null,
  status text not null default 'in_progress' check (status in ('in_progress', 'submitted', 'graded')),
  total_score_pct numeric(5,2) check (total_score_pct is null or (total_score_pct >= 0 and total_score_pct <= 100)),
  started_at timestamptz not null default timezone('utc'::text, now()),
  submitted_at timestamptz,
  graded_at timestamptz
);

create index if not exists idx_submissions_assessment_id on public.submissions(assessment_id);
create index if not exists idx_submissions_student_id on public.submissions(student_id);

-- 11. Respostas por questão (marcações + respostas escritas + correção + override)
create table if not exists public.submission_answers (
  id uuid primary key default gen_random_uuid(),
  submission_id uuid not null references public.submissions(id) on delete cascade,
  question_id uuid not null references public.assessment_questions(id) on delete cascade,
  selected_option_index integer,
  written_answer text,
  score_pct numeric(5,2) check (score_pct is null or (score_pct >= 0 and score_pct <= 100)),
  mastery_band text check (mastery_band is null or mastery_band in ('critical', 'developing', 'proficient')),
  ai_feedback text,
  detected_misconceptions jsonb not null default '[]'::jsonb,
  teacher_override_score numeric(5,2) check (teacher_override_score is null or (teacher_override_score >= 0 and teacher_override_score <= 100)),
  teacher_override_note text,
  updated_at timestamptz not null default timezone('utc'::text, now()),
  unique (submission_id, question_id)
);

create index if not exists idx_submission_answers_submission_id on public.submission_answers(submission_id);
create index if not exists idx_submission_answers_question_id on public.submission_answers(question_id);

drop trigger if exists trg_submission_answers_updated_at on public.submission_answers;
create trigger trg_submission_answers_updated_at
  before update on public.submission_answers
  for each row execute function public.set_updated_at();

-- 12. Histórico de refinamentos solicitados à IA
create table if not exists public.ai_refinements (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes(id) on delete cascade,
  target_type text not null check (target_type in ('diagnostic', 'roadmap', 'lesson', 'assessment')),
  target_id uuid,
  instruction text not null,
  summary text not null default '',
  created_at timestamptz not null default timezone('utc'::text, now())
);

create index if not exists idx_ai_refinements_class_id on public.ai_refinements(class_id);

-- ============================================================================
-- ROW LEVEL SECURITY (RLS) - Isolamento estrito por professor autenticado
-- ============================================================================

alter table public.profiles enable row level security;
alter table public.classes enable row level security;
alter table public.topics enable row level security;
alter table public.roadmap_units enable row level security;
alter table public.lessons enable row level security;
alter table public.assessments enable row level security;
alter table public.assessment_questions enable row level security;
alter table public.students enable row level security;
alter table public.submissions enable row level security;
alter table public.submission_answers enable row level security;
alter table public.ai_refinements enable row level security;

-- Profiles
create policy "profiles_select_own" on public.profiles
  for select using (auth.uid() = id);
create policy "profiles_insert_own" on public.profiles
  for insert with check (auth.uid() = id);
create policy "profiles_update_own" on public.profiles
  for update using (auth.uid() = id) with check (auth.uid() = id);
create policy "profiles_delete_own" on public.profiles
  for delete using (auth.uid() = id);

-- Classes
create policy "classes_manage_own" on public.classes
  for all using (auth.uid() = teacher_id) with check (auth.uid() = teacher_id);

-- Topics
create policy "topics_manage_own" on public.topics
  for all using (
    exists (
      select 1 from public.classes c
      where c.id = topics.class_id and c.teacher_id = auth.uid()
    )
  ) with check (
    exists (
      select 1 from public.classes c
      where c.id = topics.class_id and c.teacher_id = auth.uid()
    )
  );

-- Roadmap Units
create policy "roadmap_units_manage_own" on public.roadmap_units
  for all using (
    exists (
      select 1 from public.classes c
      where c.id = roadmap_units.class_id and c.teacher_id = auth.uid()
    )
  ) with check (
    exists (
      select 1 from public.classes c
      where c.id = roadmap_units.class_id and c.teacher_id = auth.uid()
    )
  );

-- Lessons
create policy "lessons_manage_own" on public.lessons
  for all using (
    exists (
      select 1 from public.classes c
      where c.id = lessons.class_id and c.teacher_id = auth.uid()
    )
  ) with check (
    exists (
      select 1 from public.classes c
      where c.id = lessons.class_id and c.teacher_id = auth.uid()
    )
  );

-- Assessments
create policy "assessments_manage_own" on public.assessments
  for all using (
    exists (
      select 1 from public.classes c
      where c.id = assessments.class_id and c.teacher_id = auth.uid()
    )
  ) with check (
    exists (
      select 1 from public.classes c
      where c.id = assessments.class_id and c.teacher_id = auth.uid()
    )
  );

-- Assessment Questions
create policy "assessment_questions_manage_own" on public.assessment_questions
  for all using (
    exists (
      select 1 from public.assessments a
      join public.classes c on c.id = a.class_id
      where a.id = assessment_questions.assessment_id and c.teacher_id = auth.uid()
    )
  ) with check (
    exists (
      select 1 from public.assessments a
      join public.classes c on c.id = a.class_id
      where a.id = assessment_questions.assessment_id and c.teacher_id = auth.uid()
    )
  );

-- Students
create policy "students_manage_own" on public.students
  for all using (
    exists (
      select 1 from public.classes c
      where c.id = students.class_id and c.teacher_id = auth.uid()
    )
  ) with check (
    exists (
      select 1 from public.classes c
      where c.id = students.class_id and c.teacher_id = auth.uid()
    )
  );

-- Submissions
create policy "submissions_manage_own" on public.submissions
  for all using (
    exists (
      select 1 from public.assessments a
      join public.classes c on c.id = a.class_id
      where a.id = submissions.assessment_id and c.teacher_id = auth.uid()
    )
  ) with check (
    exists (
      select 1 from public.assessments a
      join public.classes c on c.id = a.class_id
      where a.id = submissions.assessment_id and c.teacher_id = auth.uid()
    )
  );

-- Submission Answers
create policy "submission_answers_manage_own" on public.submission_answers
  for all using (
    exists (
      select 1 from public.submissions s
      join public.assessments a on a.id = s.assessment_id
      join public.classes c on c.id = a.class_id
      where s.id = submission_answers.submission_id and c.teacher_id = auth.uid()
    )
  ) with check (
    exists (
      select 1 from public.submissions s
      join public.assessments a on a.id = s.assessment_id
      join public.classes c on c.id = a.class_id
      where s.id = submission_answers.submission_id and c.teacher_id = auth.uid()
    )
  );

-- AI Refinements
create policy "ai_refinements_manage_own" on public.ai_refinements
  for all using (
    exists (
      select 1 from public.classes c
      where c.id = ai_refinements.class_id and c.teacher_id = auth.uid()
    )
  ) with check (
    exists (
      select 1 from public.classes c
      where c.id = ai_refinements.class_id and c.teacher_id = auth.uid()
    )
  );
