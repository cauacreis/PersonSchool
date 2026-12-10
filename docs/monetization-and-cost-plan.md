# PersonSchool — Plano Financeiro, Arquitetura de Modelos de IA e Estratégia de Monetização

> **Objetivo deste documento:** consolidar a estratégia oficial de posicionamento, precificação, custos de IA/infraestrutura e arquitetura da carteira de créditos do **PersonSchool**, combinando **assinatura recorrente + recargas avulsas de créditos** tanto no canal **B2C (Professores)** quanto no canal **B2B (Escolas, Cursinhos e Redes)**.
>
> **Data de referência das cotações:** dezembro/2026 · **Câmbio adotado nos custos:** US\$ 1,00 ≈ R\$ 5,69 comercial (usado **R\$ 6,00/USD** nos cálculos para embutir spread + IOF).

---

## 1. Posicionamento e Narrativa de Marca

O PersonSchool não vende "tokens" nem "gerador de prova com IA". A IA é o meio; o produto entrega **tempo fora da sala** com **precisão pedagógica**:

- **Para o Professor (B2C):** *"Mais tempo para viver, sem baixar o nível da sua aula."*
- **Para a Escola / Coordenação (B2B):** *"Reduza a sobrecarga extraclasse da equipe e enxergue onde cada turma trava antes do fim do bimestre."*
- **Regra de vitrine (UX):** nunca exibir "tokens" ou jargões de backend na interface. Todo consumo aparece em **Créditos PersonSchool**, com custo claro por ação.

---

## 2. Estratégia de Modelos de IA: Qualidade Alta com Margem Blindada

O PersonSchool já opera fila em cascata (`Google Gemini -> Groq -> OpenRouter` em `src/lib/ai/client.ts`). Em operação comercial paga, **não** usar planos gratuitos da API (limites rígidos de RPM/RPD e uso de dados para treino na camada gratuita — incompatível com LGPD para respostas de alunos).

Como o custo variável de IA representa apenas **2% a 10% da receita**, a regra é **priorizar qualidade pedagógica** com roteamento em 2 camadas + redundância:

### Tabela de Preços por 1 Milhão de Tokens (Dez/2026)

| Modelo / Provedor | Entrada (Input) / 1M | Saída (Output) / 1M | Papel recomendado no PersonSchool |
| --- | --- | --- | --- |
| **Gemini 2.5 Flash-Lite** (Google) | US\$ 0,10 | US\$ 0,40 | **Motor principal econômico:** ementa, roadmap, detalhamento de aula, aula rápida, correções simples |
| **Gemini 2.5 Flash** (Google) | US\$ 0,30 | US\$ 2,50 | **Camada de precisão:** questões de Exatas, diagnósticos complexos e auditoria crítica |
| **Gemini 3 Flash Preview** (Google) | US\$ 0,50 | US\$ 3,00 | Reserva premium / testes A/B |
| **Llama 4 Scout 17B** (Groq) | ~US\$ 0,11 | ~US\$ 0,34 | **Fallback rápido econômico** quando Google oscilar |
| **GPT-OSS 120B** (Groq) | US\$ 0,15 | US\$ 0,60 – 0,75 | **Fallback de precisão / Auditoria rápida** (`verifyAndFixAssessmentQuestionsAI`) |
| **Llama 3.3 70B** (Groq/OpenRouter) | ~US\$ 0,59 | ~US\$ 0,79 | **3ª linha de redundância** |

### Custo Real Estimado por Ação (Token -> Real)

| Ação no PersonSchool | Tokens médios (In / Out) | Custo **Flash-Lite** | Custo **2.5 Flash** | Consumo em **Créditos** | Décimos no banco |
| --- | --- | --- | --- | --- | --- |
| **Refazer 1 questão avulsa + auditoria** | 1.800 / 750 | ~R\$ 0,003 | ~R\$ 0,015 | **0,5 crédito** | `5` |
| **Extrair ementa e tópicos** (`/api/syllabus/extract`) | 1.500 / 1.200 | ~R\$ 0,004 | ~R\$ 0,021 | **1,0 crédito** | `10` |
| **Corrigir dissertativas (lote de até 10 respostas)** | 1.500 / 600 *(por 3q)* | ~R\$ 0,010 | ~R\$ 0,050 | **1,0 crédito** | `10` |
| **Aula avulsa rápida (5 blocos + lista + auditoria)** | 3.700 / 4.000 | ~R\$ 0,012 | ~R\$ 0,067 | **2,0 créditos** | `20` |
| **Detalhar 1 aula do roadmap + tarefa vinculada** | 4.000 / 4.000 | ~R\$ 0,012 | ~R\$ 0,067 | **2,0 créditos** | `20` |
| **Gerar diagnóstico, prova ou revisão + auditoria** | 4.700 / 3.400 | ~R\$ 0,011 | ~R\$ 0,060 | **3,0 créditos** | `30` |
| **Gerar roadmap completo do semestre (20 aulas)** | 2.000 / 2.500 | ~R\$ 0,007 | ~R\$ 0,041 | **4,0 créditos** | `40` |
| **Objetivas, edição manual, `Ctrl+Z`, duplicar, A4, `.docx`** | 0 | **R\$ 0,00** | **R\$ 0,00** | **0 créditos (sempre grátis)** | `0` |

> **Conclusão unitária:** mesmo rodando **100% no modelo mais caro (Gemini 2.5 Flash)**, 80 créditos consumidos custam no máximo **~R\$ 2,68** de API; no mix recomendado (Flash-Lite + GPT-OSS 120B/2.5 Flash na auditoria), ficam em **~R\$ 0,50 a R\$ 1,20**.

---

## 3. Tabela Comercial Oficial (Zero Arbitragem · Assinatura + Créditos Extras)

**Regra de ouro de precificação:**
1. O plano base cobre confortavelmente o uso mensal regular — **não** desenhamos a franquia para faltar no meio do mês e irritar o cliente.
2. **Créditos extras (Top-up)** servem para picos reais (semana de provas, início de semestre, horista com muitas turmas) e **custam sempre mais caro por crédito do que a assinatura**, evitando arbitragem contra o plano recorrente.
3. Créditos extras têm **validade de 12 meses** e **nunca expiram na virada do mês**.

### A) Canal B2C — Professor Individual

| Plano / Pacote | Preço | Créditos | Preço efetivo / crédito | Pior caso de IA (100% modelo forte) |
| --- | --- | --- | --- | --- |
| **Grátis** | R\$ 0 | **12 créditos** *(bônus único, 60 dias, pós-e-mail verificado)* | — | < R\$ 0,40 |
| **Professor Start** | **R\$ 49,90/mês** · Semestral **R\$ 239** (~R\$ 39,83/mês) · Anual **R\$ 399** (~R\$ 33,25/mês) | **80 créditos/mês** | **R\$ 0,62** *(R\$ 0,42 no anual)* | ~R\$ 0,48 a R\$ 2,68 |
| **Professor Pro** | **R\$ 89,90/mês** · Semestral **R\$ 449** (~R\$ 74,83/mês) · Anual **R\$ 749** (~R\$ 62,42/mês) | **200 créditos/mês** | **R\$ 0,45** *(R\$ 0,31 no anual)* | ~R\$ 1,20 a R\$ 6,70 |
| **Top-up B2C +30** *(12 meses)* | **R\$ 24,90** | +30 créditos | **R\$ 0,83** | ~R\$ 0,18 a R\$ 1,00 |
| **Top-up B2C +80** *(12 meses)* | **R\$ 59,90** | +80 créditos | **R\$ 0,75** | ~R\$ 0,48 a R\$ 2,68 |

*Hierarquia validada:* `Top-up (R$ 0,75–0,83)` > `Start mensal (R$ 0,62)` > `Pro mensal (R$ 0,45)` > `Pro anual (R$ 0,31)`. Top-up fica disponível também no plano Grátis (via Pix) como porta de entrada sem compromisso, mas assinar o Start já sai R\$ 10 mais barato pelos mesmos 80 créditos.

*Estratégia anti-churn de férias:* destacar o ciclo **Semestral** como padrão na vitrine e usar condição de fundadores (ex.: desconto nos primeiros 20–30 professores) no lançamento frio sem reduzir o preço de tabela.

### B) Canal B2B — Escolas, Cursinhos e Redes

| Plano / Pacote | Capacidade | Preço | Pool mensal incluído | Preço efetivo / crédito | Pior caso de IA |
| --- | --- | --- | --- | --- | --- |
| **Escola Start** | Até 15 professores | **R\$ 490/mês** · Semestral **R\$ 2.490** (~R\$ 415/mês) | **800 créditos/mês** *(~53/prof.)* | **R\$ 0,61** | ~R\$ 4,80 a R\$ 26,80 |
| **Escola Pro** | Até 40 professores | **R\$ 1.190/mês** · Semestral **R\$ 5.990** (~R\$ 998/mês) | **2.400 créditos/mês** *(~60/prof.)* | **R\$ 0,50** | ~R\$ 14,40 a R\$ 80,40 |
| **Rede / Enterprise** | 40+ professores | A partir de **R\$ 2.400+/mês** *(contrato anual)* | Pool sob medida | Negociado | Controlado por teto |
| **Top-up B2B +300** *(12 meses)* | Exclusivo escolas ativas | **R\$ 199,00** | +300 créditos | **R\$ 0,66** | ~R\$ 1,80 a R\$ 10,05 |
| **Top-up B2B +1.000** *(12 meses)* | Exclusivo escolas ativas | **R\$ 549,00** | +1.000 créditos | **R\$ 0,55** | ~R\$ 6,00 a R\$ 33,50 |

*Hierarquia validada:* `Top-up 300 (R$ 0,66)` > `Escola Start (R$ 0,61)` > `Top-up 1000 (R$ 0,55)` > `Escola Pro (R$ 0,50)`.

---

## 4. Custos Fixos Reais e Ponto de Equilíbrio (Break-Even)

### Fase Pré-Comercial / Piloto Gratuito (agora)
- Vercel Hobby (R\$ 0 — **proibido uso comercial**), Supabase Free (R\$ 0 — pausa após 7 dias inativo), Domínio `.com.br` (~R\$ 3,33/mês no Registro.br) + Resend Free (3.000 e-mails/mês) + API paga de limite baixo (~R\$ 10–20/mês).

### Fase Produção Comercial (obrigatória antes da 1ª cobrança)

| Item | Plano | Custo mensal estimado | Observação |
| --- | --- | --- | --- |
| **Vercel** | Pro (1 seat) | **~R\$ 120** (US\$ 20) | Uso comercial liberado + 1 TB transfer |
| **Supabase** | Pro | **~R\$ 150** (US\$ 25) | Sem pausa automática + 8 GB DB + 100k MAUs |
| **Domínio `.com.br`** | Registro.br | **~R\$ 3,33** | R\$ 40/ano |
| **E-mail transacional** | Resend Free | **R\$ 0** inicial | 3.000 e-mails/mês (substitui limite de 2/h do Supabase) |
| **Contabilidade PJ (ME)** | Online | **~R\$ 180 – R\$ 250** | Software/SaaS **não** entra em MEI; exige ME (Simples Nacional) para emitir NFS-e |
| **Custo Fixo Real Total** | — | **~R\$ 453 – R\$ 523/mês** | Base sustentável para operar legalmente |

### Gateways e Margem Líquida
- **B2C (Mercado Pago):** Pix transparente **0,99%** e assinatura recorrente no cartão (~3,99%–4,99%).
- **B2B (Asaas):** boleto/Pix PJ faturado + emissão automática de NFS-e.
- **Imposto (Simples Nacional):** ~6% (Anexo III com Fator R) a ~15,5% (Anexo V).
- **Margem líquida por Professor Start (R\$ 49,90):** **~R\$ 38 a R\$ 43/mês** (~76% a 86%).
- **Ponto de equilíbrio (~R\$ 500/mês):**
  - **13 professores Start**, **ou**
  - **2 Escolas Start** (já gera caixa líquido positivo), **ou**
  - **1 Escola Start + 4 professores Start**.

---

## 5. Arquitetura da Carteira de 2 Baldes & Regras Invioláveis

Uma única tabela `credit_wallets` (identificada por `owner_type: 'teacher' | 'organization'` e `owner_id`) atende B2C e B2B:

1. **Balde 1 (`cycle_credits_tenths`):** franquia do ciclo da assinatura/contrato. **Sempre consumido primeiro** e renovado na virada do ciclo.
2. **Balde 2 (`topup_credits_tenths`):** créditos extras comprados à parte (validade 12 meses). **Só é consumido quando o Balde 1 chega a zero** e **nunca é zerado na virada do mês**.
3. **Reserva + Estorno automático:** toda chamada de IA usa `idempotency_key`; se a IA falhar após toda a cascata, o valor é estornado automaticamente no `credit_ledger`.
4. **Aluno nunca é bloqueado:** se o saldo do professor zerar durante uma avaliação online (`/a/[shareCode]`), o aluno continua respondendo e enviando normalmente; objetivas corrigem grátis e dissertativas ficam aguardando recarga ou correção manual.
5. **Indicador honesto "Seu tempo recuperado":** calculado no dashboard a partir das ações reais gravadas no banco multiplicadas pela linha de base editável do próprio professor (`profiles.time_baseline`), exibindo claramente que é uma estimativa do ritmo dele.

---

## 6. Roadmap de Execução em 4 Entregas (detalhado em `docs/monetization-implementation-plan.md`)

1. **Entrega 1 — Telemetria de IA (`ai_usage_logs`) + Card editável "Seu tempo recuperado"** *(ideal para rodar já no piloto com 5–10 professores, sem cobrança ainda)*.
2. **Entrega 2 — Motor de Créditos em 2 Baldes** (`0004_credits_and_billing.sql`, RPCs atômicas no Postgres, bônus de 12 créditos pós-verificação, saldo discreto no topo e proteção ao aluno).
3. **Entrega 3 — Página `/planos` + Checkout B2C (Mercado Pago) + Captura de Leads B2B** (promovendo `rascunho/frontend/planos/planos-draft.tsx` para produção + webhooks HMAC).
4. **Entrega 4 — Camada Institucional B2B** (`0005_organizations_b2b.sql`, painel `/escola` da coordenação, pool compartilhado + cotas por professor e faturamento PJ via Asaas — executar somente após fechar a 1ª escola piloto/pagante).
