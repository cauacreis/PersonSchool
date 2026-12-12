-- PersonSchool: Correção manual seletiva por questão (opt-in pelo professor)
-- Execute este arquivo no SQL Editor do projeto Supabase quando aplicar esta entrega.

alter table public.assessment_questions
  add column if not exists manual_grading boolean not null default false;
