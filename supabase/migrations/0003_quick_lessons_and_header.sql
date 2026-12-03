-- PersonSchool: Histórico de aulas avulsas rápidas + nota de cabeçalho institucional para exportações
-- Execute este arquivo no SQL Editor do projeto Supabase após 0002_feedback_improvements.sql.

-- 1. Nota opcional de cabeçalho institucional no perfil do professor
alter table public.profiles
  add column if not exists docx_header_note text;

-- 2. Histórico de aulas avulsas rápidas (/aulas/rapida)
create table if not exists public.quick_lessons (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.profiles(id) on delete cascade,
  subject text not null check (char_length(subject) between 2 and 120),
  education_level text,
  topic text not null check (char_length(topic) between 3 and 220),
  duration_min integer not null default 50 check (duration_min between 15 and 240),
  common_mistakes text,
  plan_content jsonb not null,
  exercises jsonb,
  created_at timestamptz not null default timezone('utc'::text, now())
);

create index if not exists idx_quick_lessons_teacher_created
  on public.quick_lessons(teacher_id, created_at desc);

alter table public.quick_lessons enable row level security;

drop policy if exists "quick_lessons_manage_own" on public.quick_lessons;
create policy "quick_lessons_manage_own" on public.quick_lessons
  for all using (auth.uid() = teacher_id) with check (auth.uid() = teacher_id);
