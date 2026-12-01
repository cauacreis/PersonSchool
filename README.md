# PersonSchool

Plataforma de diagnóstico de turma e planejamento pedagógico adaptativo em **Next.js 16 (App Router)**, **Supabase (PostgreSQL + Auth + RLS)** e **Google Gemini** via **Vercel AI SDK**.

## O que o sistema faz

1. **Extração de ementa**: aceita tema rápido, texto colado ou upload de `.pdf`, `.docx`, `.txt` e `.md`, identificando pré-requisitos, conteúdos centrais e complementares (com nível de ensino e BNCC opcionais).
2. **Diagnóstico online sem cadastro para o aluno**: gera questões objetivas e dissertativas com rubrica; os alunos respondem via link ou QR Code em `/a/[shareCode]` com salvamento automático e proteção contra vazamento de gabarito.
3. **Correção real + Mapa de Lacunas**: corrige objetivas deterministicamente e dissertativas via Gemini por rubrica (com sobrescrita manual do professor), apontando domínio por tópico, equívocos literais da turma e perfil por aluno.
4. **Planejamento em 2 etapas**:
   - **Etapa 1**: gera o **Roadmap do semestre** aplicando *Backward Design (UbD)*, redistribuindo carga horária pelas lacunas do diagnóstico e inserindo revisões espaçadas.
   - **Etapa 2**: gera planos de aula em **5 blocos** (*Gagné + Prática de Recuperação*), tarefas, provas e revisões sob demanda (por aula, por módulo ou em lote) + edição manual completa + refinamento contextual via IA.
5. **Entrega híbrida**: qualquer avaliação pode ser aplicada online (retroalimentando o Mapa de Lacunas) ou impressa em **PDF A4** (versão Aluno e versão Professor com gabarito e rubricas), além de exportação em Markdown e CSV.

## Configuração local

1. Instale as dependências:

```bash
npm install
```

2. Crie `.env.local` a partir de `.env.example` e preencha:

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`
- `GOOGLE_GENERATIVE_AI_API_KEY`
- `GEMINI_MODEL=gemini-flash-lite-latest`
- `GROQ_API_KEY` *(opcional — fallback automático 1 se o Gemini falhar/estourar cota)*
- `OPENROUTER_API_KEY` *(opcional — fallback automático 2 com modelos `:free`)*
- `NEXT_PUBLIC_APP_URL=http://localhost:3000`

3. Aplique a migration `supabase/migrations/0001_initial_schema.sql` no SQL Editor do seu projeto Supabase.

4. Rode os testes e inicie o servidor:

```bash
npm run test
npm run dev
```
