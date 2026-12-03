-- PersonSchool: Melhorias de fluxo pedagógico, anti-cola, retomada por IP, imagens e planejamento semanal
-- Execute este arquivo no SQL Editor do projeto Supabase após 0001_initial_schema.sql.

-- 1. Turmas: carga semanal e aulas seguidas (geminadas)
alter table public.classes
  add column if not exists lessons_per_week integer not null default 2 check (lessons_per_week between 1 and 20),
  add column if not exists consecutive_lessons integer not null default 1 check (consecutive_lessons between 1 and 6);

-- 2. Avaliações: 3 tentativas, diagnóstico em 2 etapas e modo anti-cola
alter table public.assessments
  add column if not exists allow_retakes boolean not null default false,
  add column if not exists max_attempts integer not null default 3 check (max_attempts between 1 and 5),
  add column if not exists two_stage_diagnostic boolean not null default false,
  add column if not exists anti_cheat_enabled boolean not null default true;

-- 3. Questões: imagens de apoio + suporte a etapa 2 personalizada por submissão
alter table public.assessment_questions
  add column if not exists image_url text,
  add column if not exists image_caption text,
  add column if not exists stage integer not null default 1 check (stage in (1, 2)),
  add column if not exists target_submission_id uuid references public.submissions(id) on delete cascade;

create index if not exists idx_assessment_questions_target_sub
  on public.assessment_questions(target_submission_id)
  where target_submission_id is not null;

-- 4. Submissões: retomada por IP, tentativas (1..3), etapas e sinais anti-cola + resumo de melhoria
alter table public.submissions
  add column if not exists client_ip_hash text,
  add column if not exists student_name_normalized text,
  add column if not exists attempt_number integer not null default 1 check (attempt_number >= 1),
  add column if not exists finalized_by_student boolean not null default false,
  add column if not exists current_stage integer not null default 1 check (current_stage in (1, 2)),
  add column if not exists stage1_completed_at timestamptz,
  add column if not exists tab_switch_count integer not null default 0,
  add column if not exists paste_attempt_count integer not null default 0,
  add column if not exists improvement_summary text;

create index if not exists idx_submissions_ip_recovery
  on public.submissions(assessment_id, client_ip_hash, status)
  where client_ip_hash is not null;

-- 5. Respostas: pontos explícitos do que o aluno precisa melhorar
alter table public.submission_answers
  add column if not exists improvement_points jsonb not null default '[]'::jsonb;
