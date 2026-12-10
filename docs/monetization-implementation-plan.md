# PersonSchool — Plano Técnico Detalhado de Implementação (Monetização, Créditos & Tempo Recuperado)

> **Como usar este plano:** execute **uma entrega (PR) por vez**, sempre criando uma branch a partir de `main` (`git checkout main && git pull origin main && git checkout -b feat/...`).
>
> **Regras técnicas obrigatórias do repositório (não quebre):**
> - Next.js 16.4.6 usa `src/proxy.ts` (`export async function proxy`), **nunca** `middleware.ts`.
> - Vercel AI SDK v7 (`ai@^7`) usa `generateText` com `Output.object({ schema })`.
> - Schemas Zod enviados ao Gemini em `src/lib/ai/schemas.ts` não devem ter `.min()/.max()/.int()` aninhados (normalizar em TypeScript).
> - Todas as rotas de IA mantêm `export const maxDuration = 60` e orçamento interno de 52s.
> - **Princípio da transparência na UI:** nunca mostrar termos de backend ("tokens", "hash", "webhook", "RPC") na interface do usuário — usar sempre **Créditos** e linguagem cotidiana.
> - Antes de abrir PR: parar `npm run dev` e rodar `npm run check-secrets`, `npm run typecheck`, `npm run lint`, `npm run test` e `npm run build` (todos com exit code 0).

---

## Entrega 1 — Telemetria Real de Custos de IA + Card "Seu Tempo Recuperado"

**Branch:** `feat/telemetry-and-time-saved`
**Objetivo:** medir o custo real de cada chamada de IA no piloto (sem cobrar nada ainda) e entregar no `/dashboard` o indicador emocional e honesto de tempo economizado.

### 1.1 Migration SQL (`supabase/migrations/0004_usage_logs_and_time_baseline.sql`)
- `alter table public.profiles add column if not exists time_baseline jsonb not null default '{"lessonMin": 45, "assessmentMin": 40, "openEndedPer10Min": 25}'::jsonb;`
- Criar tabela `public.ai_usage_logs`:
  - `id uuid primary key default gen_random_uuid()`
  - `teacher_id uuid references public.profiles(id) on delete set null`
  - `action_type text not null` (`extract_topics`, `diagnostic`, `roadmap`, `lesson_package`, `quick_lesson`, `targeted_assessment`, `refine`, `regenerate_question`, `grade_open_ended`, `audit_questions`)
  - `provider text not null` (`google`, `groq`, `openrouter`)
  - `model_id text not null`
  - `input_tokens integer not null default 0`
  - `output_tokens integer not null default 0`
  - `estimated_cost_usd numeric(12,6) not null default 0`
  - `latency_ms integer not null default 0`
  - `success boolean not null default true`
  - `created_at timestamptz not null default timezone('utc'::text, now())`
- Índices: `(teacher_id, created_at desc)` e `(action_type, created_at desc)`.
- RLS: habilitar RLS em `ai_usage_logs`; política `select` somente para `auth.uid() = teacher_id` (escrita sempre via `createAdminClient()` no servidor, sem `insert` público/anon).

### 1.2 Telemetria na Camada de IA (`src/lib/ai/usage-logger.ts` + `src/lib/ai/generators.ts`)
- Criar `src/lib/ai/usage-logger.ts`:
  - Mapa de custo por 1M tokens (`MODEL_PRICING_USD`) com fallback seguro para modelos desconhecidos.
  - Função `estimateCostUsd(modelId, inputTokens, outputTokens): number`.
  - Função `recordAiUsageLog(payload)` fire-and-forget (usando `createAdminClient()` dentro de `try/catch` silencioso — **nunca** pode derrubar uma geração se a tabela ainda não existir ou der erro transitório).
- Atualizar `generateStructured` em `src/lib/ai/generators.ts`:
  - Aceitar parâmetro opcional `telemetry?: { teacherId?: string | null; actionType: string }`.
  - Capturar `result.usage` (`inputTokens`, `outputTokens`) e `Date.now() - startedAt` (`latencyMs`) do retorno de `generateText` e chamar `recordAiUsageLog(...)`.
  - Passar `teacherId` (já disponível via `auth.user.id` nas rotas autenticadas e `classRow.teacher_id` em `submit/route.ts`) nos chamadores de `generators.ts`.

### 1.3 Cálculo & Card "Seu Tempo Recuperado"
- Criar helper puro e testável `src/lib/analytics/time-saved.ts`:
  - `DEFAULT_TIME_BASELINE = { lessonMin: 45, assessmentMin: 40, openEndedPer10Min: 25 }`
  - `normalizeTimeBaseline(raw: unknown)` com clamping seguro (`lessonMin` 10..240, `assessmentMin` 10..240, `openEndedPer10Min` 5..180).
  - `calculateRecoveredMinutes({ detailedLessons, quickLessons, generatedAssessments, aiGradedOpenEndedAnswers, baseline })` retornando `{ totalMinutes, formattedLabel, breakdown }`.
- Atualizar `src/app/api/account/profile/route.ts` para aceitar `timeBaseline` opcional (validado com Zod) e persistir em `profiles.time_baseline` (com tolerância `isMissingColumnError` se a migration ainda não tiver rodado).
- Criar `src/components/dashboard/time-saved-card.tsx`:
  - Exibir horas/minutos recuperados no mês (e total acumulado em texto discreto), quebra simples em 3 linhas (Aulas, Avaliações, Correções) e legenda honesta: *"Estimativa baseada no tempo que você informou gastar na mão"*.
  - Botão discreto *"Ajustar meu ritmo"* abrindo `<dialog className="ps-dialog">` nativo para o professor personalizar seus 3 tempos e salvar via `PATCH /api/account/profile`.
- Integrar o card em `src/app/dashboard/page.tsx` usando contagens reais do mês corrente (`lessons` com status `detailed`/`taught`, `quick_lessons`, `assessments` e `submission_answers` dissertativas com `graded_by = 'ai'`).

### 1.4 Testes e Verificação da Entrega 1
- `src/lib/analytics/__tests__/time-saved.test.ts` (normalização de baseline, cálculo exato em minutos e formatação `12h 30min` / `45min` / `0min`).
- `src/lib/ai/__tests__/usage-logger.test.ts` (cálculo de `estimateCostUsd` para Flash-Lite, 2.5 Flash, Groq e modelo desconhecido).
- Rodar `check-secrets`, `typecheck`, `lint`, `test` e `build`.

---

## Entrega 2 — Motor de Créditos em 2 Baldes (Sem Gateway de Pagamento Ainda)

**Branch:** `feat/credits-two-bucket-engine`
**Objetivo:** implementar a infraestrutura atômica de créditos (`cycle_credits_tenths` + `topup_credits_tenths`) no Postgres e nas rotas de IA, com bônus inicial de 12 créditos e proteção total para nunca travar alunos nem cobrar por falhas.

### 2.1 Migration SQL (`supabase/migrations/0005_credits_wallet_and_ledger.sql`)
- Tabela `public.credit_wallets`:
  - `id uuid primary key default gen_random_uuid()`
  - `owner_type text not null check (owner_type in ('teacher', 'organization'))`
  - `owner_id uuid not null`
  - `cycle_credits_tenths integer not null default 0 check (cycle_credits_tenths >= 0)`
  - `cycle_renews_at timestamptz`
  - `topup_credits_tenths integer not null default 0 check (topup_credits_tenths >= 0)`
  - `topup_expires_at timestamptz`
  - `created_at timestamptz not null default timezone('utc'::text, now())`
  - `updated_at timestamptz not null default timezone('utc'::text, now())`
  - `unique (owner_type, owner_id)`
- Tabela `public.credit_ledger` (extrato imutável — nunca dar `UPDATE`/`DELETE` em linhas):
  - `id uuid primary key default gen_random_uuid()`
  - `wallet_id uuid not null references public.credit_wallets(id) on delete cascade`
  - `actor_teacher_id uuid references public.profiles(id) on delete set null`
  - `bucket text not null check (bucket in ('cycle', 'topup', 'mixed'))`
  - `delta_tenths integer not null` (negativo = consumo; positivo = crédito/estorno)
  - `action_type text not null`
  - `idempotency_key text unique`
  - `metadata jsonb not null default '{}'::jsonb`
  - `created_at timestamptz not null default timezone('utc'::text, now())`
- Funções RPC atômicas (`security definer`, usando `select ... for update` na carteira):
  1. `public.ensure_teacher_wallet(p_teacher_id uuid, p_grant_welcome boolean default false)` → cria carteira se não existir; se `p_grant_welcome = true` e ainda não houver lançamento `welcome_bonus` no ledger, credita `120` décimos (**12 créditos**) no balde `cycle_credits_tenths` com `cycle_renews_at = now() + interval '60 days'`.
  2. `public.consume_credits(p_wallet_id uuid, p_actor_id uuid, p_amount_tenths integer, p_action_type text, p_idempotency_key text, p_metadata jsonb)` →
     - Se `p_idempotency_key` já existir no ledger, retorna sucesso idempotente sem debitar de novo.
     - Trava a linha da carteira (`for update`), verifica se `cycle_credits_tenths + topup_credits_tenths >= p_amount_tenths` (respeitando expiração de `topup_expires_at` se vencido).
     - Consome **primeiro `cycle_credits_tenths`**, depois completa com **`topup_credits_tenths`**.
     - Grava no `credit_ledger` e retorna `{ ok, cycle_remaining, topup_remaining, error_code }`.
  3. `public.refund_credits(p_wallet_id uuid, p_actor_id uuid, p_amount_tenths integer, p_action_type text, p_idempotency_key text, p_original_bucket text)` → estorna exatamente no balde de origem se a IA falhar.
  4. `public.grant_credits(p_wallet_id uuid, p_bucket text, p_amount_tenths integer, p_action_type text, p_idempotency_key text, p_expires_at timestamptz)` → usado por webhooks de assinatura (`bucket = 'cycle'`, substituindo ou resetando a franquia) e recargas (`bucket = 'topup'`, somando ao saldo atual e estendendo validade para +12 meses).
- RLS: `credit_wallets` e `credit_ledger` permitem `select` apenas ao próprio `teacher` (`owner_type = 'teacher' and owner_id = auth.uid()`). Toda mutação ocorre exclusivamente via `createAdminClient()` chamando as RPCs.

### 2.2 Serviço de Créditos (`src/lib/credits/service.ts` + `src/lib/credits/costs.ts`)
- `src/lib/credits/costs.ts`:
  - Constantes oficiais em décimos:
    - `regenerate_question: 5` (0,5 crédito)
    - `extract_topics: 10` (1,0 crédito)
    - `grade_open_ended_batch: 10` (1,0 crédito por lote de até 10 dissertativas)
    - `quick_lesson: 20` (2,0 créditos)
    - `lesson_package: 20` (2,0 créditos)
    - `diagnostic_or_assessment: 30` (3,0 créditos)
    - `roadmap: 40` (4,0 créditos)
  - Helper `formatCredits(tenths: number): string` (ex.: `80`, `11,5`).
- `src/lib/credits/service.ts`:
  - Feature flag `isCreditsEnforcementEnabled()`: `process.env.CREDITS_ENFORCEMENT_ENABLED === "true"` (permite subir o código em modo observação/piloto antes de virar a chave para cobrança!).
  - Wrapper `withCreditReservation({ teacherId, actionType, costTenths, idempotencyKey, run })`:
    1. Garante carteira (liberando bônus inicial de 12 créditos somente se o usuário tiver `email_confirmed_at` preenchido).
    2. Reserva os créditos via RPC `consume_credits`. Se saldo insuficiente (e enforcement ligado), retorna erro HTTP `402` com mensagem amigável (`"Saldo de créditos insuficiente para esta ação."`).
    3. Executa `run()`.
    4. Em qualquer exceção, chama `refund_credits` com chave `refund:${idempotencyKey}` antes de relançar o erro.
- **Regra obrigatória em `src/app/api/public/submissions/[submissionId]/submit/route.ts`:**
  - Quando o aluno entrega uma avaliação e o professor está sem créditos: **nunca** retornar `402` para o aluno! Corrigir todas as objetivas normalmente, manter as dissertativas salvas sem nota automática (com nota pendente para o professor corrigir manualmente ou clicar em "Reavaliar com IA" depois de recarregar).

### 2.3 API & UI de Saldo
- `GET /api/credits/wallet`: retorna saldo atual (`cycleCredits`, `topupCredits`, `totalCredits`, `cycleRenewsAt`) e últimos 20 lançamentos do `credit_ledger`.
- Exibir pílula discreta de saldo no `AppHeader` (ex.: `12 créditos`) com link para `/planos` e aviso suave ao atingir 80% da franquia mensal.
- Nos botões que consomem IA (wizard, roadmap, aula rápida, gerar avaliação, refazer questão), exibir o custo discretamente (ex.: `Gerar aula · 2 créditos`).

### 2.4 Testes e Verificação da Entrega 2
- `src/lib/credits/__tests__/costs.test.ts` (formatação de décimos, cálculo de lotes de 10 dissertativas, hierarquia de consumo).
- Teste unitário de `withCreditReservation` com mocks verificando: débito bem-sucedido, estorno automático quando `run()` lança erro, e bloqueio `402` quando saldo insuficiente.
- Rodar `check-secrets`, `typecheck`, `lint`, `test` e `build`.

---

## Entrega 3 — Página `/planos`, Checkout B2C (Mercado Pago) e Leads Business

**Branch:** `feat/plans-checkout-and-b2b-leads`
**Pré-requisito fora do código:** migrar para **Vercel Pro**, **Supabase Pro**, **Paid Tier da API de IA**, **Resend SMTP** e abrir **ME (Simples Nacional)**.

### 3.1 Migration SQL (`supabase/migrations/0006_billing_orders_and_leads.sql`)
- `public.subscriptions` (`id`, `owner_type`, `owner_id`, `provider`, `external_id unique`, `plan_code`, `billing_cycle`, `status`, `current_period_end`, `created_at`, `updated_at`).
- `public.payment_orders` (`id`, `owner_type`, `owner_id`, `provider`, `external_id unique`, `item_code`, `amount_cents`, `credits_tenths`, `status`, `pix_qr_code`, `pix_copy_paste`, `paid_at`, `created_at`).
- `public.business_leads` (`id`, `institution_name`, `institution_type`, `teacher_range`, `student_range`, `contact_name`, `contact_email`, `contact_phone`, `notes`, `status`, `created_at`).
- RLS: `subscriptions` e `payment_orders` `select` apenas pelo próprio dono; `business_leads` sem `select` público (escrita via rota de API com rate limit + validação Zod).

### 3.2 Catálogo Centralizado (`src/lib/billing/catalog.ts`)
Única fonte de verdade no servidor (nunca confiar em preço vindo do frontend):
- **Assinaturas B2C:**
  - `professor_start_monthly` (R\$ 49,90 · 80 créd/mês)
  - `professor_start_semiannual` (R\$ 239,00 · 80 créd/mês)
  - `professor_start_annual` (R\$ 399,00 · 80 créd/mês)
  - `professor_pro_monthly` (R\$ 89,90 · 200 créd/mês)
  - `professor_pro_semiannual` (R\$ 449,00 · 200 créd/mês)
  - `professor_pro_annual` (R\$ 749,00 · 200 créd/mês)
- **Recargas Top-up B2C (validade 12 meses):**
  - `topup_b2c_30` (R\$ 24,90 · +30 créditos)
  - `topup_b2c_80` (R\$ 59,90 · +80 créditos)

### 3.3 Rotas de API de Pagamento & Leads
- `POST /api/billing/checkout/pix`: cria pedido Pix no Mercado Pago para pacotes Top-up (ou ciclo Semestral/Anual à vista no Pix), grava em `payment_orders` e retorna QR Code + código copia-e-cola.
- `POST /api/billing/checkout/subscription`: inicia assinatura recorrente no Mercado Pago (mensal/semestral/anual) e retorna URL/init_point seguro.
- `POST /api/webhooks/mercadopago`:
  - **Obrigatório:** validar assinatura HMAC `x-signature` com `MERCADOPAGO_WEBHOOK_SECRET` (rejeitar com `401` se inválida).
  - Consultar status real na API do Mercado Pago antes de creditar (nunca confiar só no body do webhook).
  - Usar `grant_credits` com `idempotency_key = "mp:${paymentId}"` para evitar crédito duplicado em reenvios de webhook.
- `POST /api/business/leads`: valida formulário Business com Zod + rate limit por IP, salva em `business_leads` e dispara notificação por e-mail (Resend) para o dono do produto.

### 3.4 Frontend `/planos` (`src/app/planos/page.tsx`)
- Promover o visual validado em `rascunho/frontend/planos/planos-draft.tsx` para `src/app/planos/page.tsx`, atualizado com a tabela final sem arbitragem:
  - **Aba Professores:** Grátis (12 créditos) + **Professor Start** (R\$ 49,90/mês · toggle Mensal / Semestral destaque / Anual) + **Professor Pro** (R\$ 89,90/mês) + seção limpa de **Créditos Extras (+30 por R\$ 24,90 / +80 por R\$ 59,90)**.
  - **Aba Escolas & Redes:** **Escola Start** (R\$ 490/mês · até 15 prof. · 800 créditos/mês), **Escola Pro** (R\$ 1.190/mês · até 40 prof. · 2.400 créditos/mês) e **Rede / Enterprise** (sob consulta) + formulário real conectado a `/api/business/leads`.
  - Modal de **Checkout Pix** real (QR Code + copia-e-cola + polling leve de confirmação) para recargas e planos à vista.
- Proteger/atualizar `scripts/check-secrets.mjs` para detectar chaves `APP_USR-` / `TEST-` (Mercado Pago) e `$aact_` (Asaas).

### 3.5 Testes e Verificação da Entrega 3
- Testes unitários do catálogo (`src/lib/billing/__tests__/catalog.test.ts`) validando invariante anti-arbitragem (`topup_price_per_credit > start_monthly > pro_monthly > pro_annual`).
- Testes unitários de verificação HMAC do webhook Mercado Pago.
- Rodar `check-secrets`, `typecheck`, `lint`, `test` e `build`.

---

## Entrega 4 — Camada Institucional B2B (`/escola`) & Faturamento Asaas

**Branch:** `feat/b2b-organizations-and-coordinator-dashboard`
**Gatilho:** executar **somente após fechar o 1º piloto ou contrato escolar**, incorporando o feedback real da coordenação.

### 4.1 Migration SQL (`supabase/migrations/0007_organizations_b2b.sql`)
- `public.organizations` (`id`, `name`, `slug unique`, `cnpj`, `locked_header_note`, `plan_tier` (`start` | `pro` | `enterprise`), `seat_limit`, `status`, `created_at`, `updated_at`).
- `public.organization_members` (`org_id`, `teacher_id`, `role` (`owner` | `coordinator` | `teacher`), `monthly_credit_cap_tenths integer`, `invited_email`, `joined_at`, `primary key (org_id, teacher_id)`).
- `alter table public.classes add column if not exists organization_id uuid references public.organizations(id) on delete set null;`
- RLS: coordenadores/owners da organização podem ler métricas agregadas das turmas vinculadas à `organization_id` (sem expor respostas individuais de alunos se a escola optar por modo agregado).

### 4.2 Pool Compartilhado, Cotas e Cabeçalho Travado
- Atualizar `src/lib/credits/service.ts`: se o professor pertencer a uma `organization` ativa, debita da carteira `owner_type = 'organization'`, checando antes se o consumo mensal do professor no `credit_ledger` respeita `monthly_credit_cap_tenths`.
- Atualizar `src/lib/supabase/profile-header.ts`: quando a escola definir `locked_header_note`, aplicar automaticamente nas exportações `.docx` e impressões A4 de todos os professores da instituição.

### 4.3 Painel da Coordenação (`/escola`) e Faturamento PJ (Asaas)
- Proteger `/escola` em `src/proxy.ts`.
- Tela `/escola`:
  - Visão de **saúde pedagógica da escola** (turmas com mais tópicos em faixa crítica, evolução entre diagnósticos, professores ativos).
  - Gestão de professores (convidar por e-mail até `seat_limit`, definir cota mensal opcional por docente, revogar acesso).
  - Saldo do pool compartilhado + botão para solicitar/comprar **Top-up B2B (+300 por R\$ 199 / +1.000 por R\$ 549)** via **Asaas** (boleto/Pix PJ + NFS-e) com webhook validado por token (`asaas-access-token`).

---

## Resumo de Variáveis de Ambiente Futuras (por Entrega)
- **Entrega 1:** nenhuma variável nova.
- **Entrega 2:** `CREDITS_ENFORCEMENT_ENABLED=false` (trocar para `true` ao lançar cobrança).
- **Entrega 3:** `MERCADOPAGO_ACCESS_TOKEN`, `MERCADOPAGO_WEBHOOK_SECRET`, `RESEND_API_KEY`, `BUSINESS_LEADS_NOTIFY_EMAIL`.
- **Entrega 4:** `ASAAS_API_KEY`, `ASAAS_WEBHOOK_TOKEN`.
