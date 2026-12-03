# PersonSchool — Plano Financeiro, Arquitetura de Modelos de IA e Estratégia de Monetização

> **Objetivo deste documento:** estruturar, em nível estratégico e financeiro (sem alterar código ainda), como operar e monetizar o **PersonSchool** combinando **pacotes pré-pagos de créditos (Modelo 1)** para professores autônomos e **Plano Business sob consulta** para escolas, cursinhos e redes de ensino.
>
> **Data de referência das cotações:** dezembro/2026 · **Câmbio usado nas conversões:** US\$ 1,00 ≈ R\$ 5,69 comercial (adotado **R\$ 6,00/USD** nos cálculos de custo para embutir margem de segurança + IOF/spread em faturas internacionais).

---

## 1. Estratégia de Modelos de IA: Um modelo ou vários modelos?

**Resposta curta:** **sim, usar mais de um modelo — por roteamento inteligente + fallback.**

O PersonSchool já possui fila em cascata (`Google Gemini -> Groq -> OpenRouter` em `src/lib/ai/client.ts`). Em operação comercial paga, não se deve usar plano gratuito da API do Google/Groq (limites rígidos de RPM/RPD e risco de privacidade/disponibilidade). O ideal é trabalhar em **2 camadas de custo-benefício** + **1 camada de redundância**:

### Tabela de Preços por 1 Milhão de Tokens (Dez/2026)

| Modelo / Provedor | Entrada (Input) / 1M | Saída (Output) / 1M | Velocidade / Perfil | Papel recomendado no PersonSchool |
| --- | --- | --- | --- | --- |
| **Gemini 2.5 Flash-Lite** (Google) | US\$ 0,10 | US\$ 0,40 | Muito rápido e ultra econômico; inclui thinking tokens na saída | **Motor principal (Camada Econômica):** planos de aula, roadmap, aula rápida, ementa, correções simples |
| **Gemini 2.5 Flash** (Google) | US\$ 0,30 | US\$ 2,50 | Raciocínio superior em Exatas e estruturação longa | **Camada de Precisão:** questões de Exatas, diagnósticos difíceis ou auditoria crítica |
| **Gemini 3 Flash Preview** (Google) | US\$ 0,50 | US\$ 3,00 | Geração mais recente | Reserva premium / testes A/B de qualidade |
| **Llama 4 Scout 17B** (Groq) | ~US\$ 0,11 | ~US\$ 0,34 | ~594 tokens/s (LPU) | **Fallback rápido econômico** quando Google oscilar |
| **GPT-OSS 120B** (Groq) | US\$ 0,15 | US\$ 0,60 – 0,75 | ~500 tokens/s, ótimo raciocínio | **Fallback de precisão / Auditoria rápida** (barato e muito inteligente) |
| **Llama 3.3 70B** (Groq/OpenRouter) | ~US\$ 0,59 | ~US\$ 0,79 | ~280–394 tokens/s | **3ª linha de redundância** |

### Recomendação prática de arquitetura multi-modelo

1. **Não pagar modelo caro para tarefa simples:** extrair ementa, gerar aula rápida, detalhar blocos de aula ou montar roadmap roda perfeitamente em **Gemini 2.5 Flash-Lite** (custa cerca de **1/5** do Gemini 2.5 Flash).
2. **Usar modelo mais forte só onde erro custa confiança (ou auditar em cadeia):**
   - Gerar questões no **Gemini 2.5 Flash-Lite** com `verificationSteps` + rodar o passe automático de auditoria (`verifyAndFixAssessmentQuestionsAI`) no **GPT-OSS 120B (Groq)** ou **Gemini 2.5 Flash** entrega precisão altíssima custando uma fração do preço de rodar tudo no modelo pesado.
   - Alternativamente, para provas/diagnósticos de Matemática, Física e Química, pode-se rotear direto para **Gemini 2.5 Flash** ou **GPT-OSS 120B**.
3. **Cache de prompt (Prompt Caching):** o `PEDAGOGICAL_SYSTEM_PROMPT` (~600 tokens) vai em toda chamada; em volume alto, tanto Gemini (`$0.01/1M`) quanto Groq (`50%` off) reduzem ainda mais o input.

---

## 2. Cálculo Real de Custo por Ação (Token -> Real)

Considerando uma média real observada pelos schemas do PersonSchool (`src/lib/ai/schemas.ts`), incluindo o peso do prompt de sistema, histórico/ementa e output estruturado:

| Ação no PersonSchool | Tokens médios (Input / Output) | Custo no **Flash-Lite** (USD / BRL) | Custo no **2.5 Flash** (USD / BRL) | Observação |
| --- | --- | --- | --- | --- |
| **Extrair ementa e tópicos** (`/api/syllabus/extract`) | 1.500 in / 1.200 out | \$0,00063 (**~R\$ 0,004**) | \$0,00345 (**~R\$ 0,021**) | Uso único ao criar turma |
| **Diagnóstico (10 questões) + Auditoria anti-erro** | 4.700 in / 3.400 out *(soma das 2 chamadas)* | \$0,00183 (**~R\$ 0,011**) | \$0,00991 (**~R\$ 0,060**) | Roda geração + passe `AssessmentAuditSchema` |
| **Plano do Semestre / Roadmap (20 aulas)** | 2.000 in / 2.500 out | \$0,00120 (**~R\$ 0,007**) | \$0,00685 (**~R\$ 0,041**) | Não precisa auditoria pesada |
| **Detalhar 1 aula + tarefa (4 questões + audit)** | 4.000 in / 4.000 out | \$0,00200 (**~R\$ 0,012**) | \$0,01120 (**~R\$ 0,067**) | Pacote completo (quadro, slides, SIAP + lista) |
| **Aula Avulsa Rápida (5 blocos + 5 exercícios + audit)** | 3.700 in / 4.000 out | \$0,00197 (**~R\$ 0,012**) | \$0,01111 (**~R\$ 0,067**) | Principal isca de aquisição e recorrência |
| **Refazer 1 questão avulsa + Auditoria** | 1.800 in / 750 out | \$0,00048 (**~R\$ 0,003**) | \$0,00242 (**~R\$ 0,015**) | Ação granular de alto valor percebido |
| **Corrigir 1 entrega dissertativa (3 questões / aluno)** | 1.500 in / 600 out | \$0,00039 (**~R\$ 0,002**) | \$0,00195 (**~R\$ 0,012**) | Para turma de 40 alunos: **R\$ 0,09 a R\$ 0,48** |
| **Corrigir questões objetivas / Imprimir / Editar manual** | 0 tokens | **R\$ 0,00** | **R\$ 0,00** | Custo de IA zero (lógica no servidor) |

> **Conclusão unitária:** usando **Flash-Lite como padrão + GPT-OSS 120B / 2.5 Flash na auditoria ou em Exatas**, uma **turma completa inteira no semestre** (ementa + diagnóstico + auditoria + correção de 40 alunos + roadmap + detalhamento de 12 aulas com tarefas) custa em tokens algo entre **R\$ 0,25 e R\$ 1,10** no total! Mesmo com margem de segurança de 3x para retries e thinking tokens extras, o custo de IA por turma fica abaixo de **R\$ 3,00/semestre**.

---

## 3. Custos Fixos de Infraestrutura, Domínio e Pagamentos

### A) Fase Pré-Comercial / Piloto Gratuito (antes de cobrar)

| Item | Plano | Custo mensal | Limites e restrições críticas |
| --- | --- | --- | --- |
| **Vercel** | Hobby | R\$ 0,00 | **Proibido uso comercial** pelos Termos de Serviço da Vercel (serve só para desenvolvimento/testes privados) |
| **Supabase** | Free | R\$ 0,00 | Pausa após **7 dias sem atividade**, 500 MB de banco, 1 GB storage, 50.000 MAUs, 5 GB egress |
| **Domínio `.com.br`** | Registro.br | ~R\$ 3,33 *(R\$ 40/ano)* | R\$ 40/ano (1 ano) ou até R\$ 36,80/ano pagando 5 anos |
| **Total Fase Piloto** | — | **~R\$ 3,33/mês** | + centavos de API paga ou free-tier para testes internos |

### B) Fase Produção Comercial (obrigatória ao começar a vender)

| Item | Plano | Custo mensal | O que entrega e quando precisa escalar |
| --- | --- | --- | --- |
| **Vercel** | **Pro** (1 seat) | **US\$ 20/mês** (~R\$ 120) | Uso comercial liberado; inclui 1 TB Fast Data Transfer, 10M Edge Requests e **US\$ 20 em créditos de uso** de função/compute |
| **Supabase** | **Pro** | **US\$ 25/mês** (~R\$ 150) | Sem pausa automática; **8 GB DB**, **100 GB Storage**, **250 GB egress**, **100.000 MAUs** incluídos (+ \$0,00325/MAU extra) e \$10 de compute credit (cobre 1 instância Micro 1 GB RAM) |
| **Domínio `.com.br`** | Registro.br | **~R\$ 3,33/mês** *(R\$ 40/ano)* | Opcional: domínio `.app` ou `.com` sai ~R\$ 75–95/ano |
| **E-mail transacional** | Resend Free / Supabase Auth SMTP | R\$ 0,00 inicial | Free tier (3.000 e-mails/mês) cobre os primeiros meses; depois ~US\$ 20/mês se passar muito disso |
| **Custo Fixo Total Base** | — | **~R\$ 273,33/mês** | Aguenta centenas de professores e dezenas de milhares de respostas de alunos sem upgrade |

### C) Custos de Recebimento (Pix / Cartão / Boleto)

- **Mercado Pago (Checkout Transparente / Pix):** **0,99% por Pix aprovado**, sem mensalidade e compensação na hora (em um pacote de R\$ 49,00, a taxa é apenas **R\$ 0,49**). Ideal para o Modelo 1 (B2C).
- **Asaas (Conta PJ — B2B e faturas):** conta PJ sem mensalidade; cobrança por boleto/Pix faturado e emissão automática de NFSE (tarifa Pix em checkout automatizado na faixa de ~R\$ 0,99 promocional inicial a R\$ 1,99 padrão por recebimento após franquia gratuita inicial por chave/QR estático). Ideal para o **Plano Business**.

---

## 4. Modelagem Comercial: Modelo 1 (Créditos) + Plano Business

### Princípio da Vitrine (UX)
- **Para o usuário final:** tudo é apresentado em **Créditos PersonSchool**, com custo claro em cada botão (ex.: *"Gerar aula rápida · 2 créditos"*).
- **Nos bastidores:** `1 crédito` tem lastro financeiro e teto de custo em tokens, preservando **margem bruta de 80% a 95%** sobre a IA mesmo no pior cenário de retry.

### A) Plano Grátis (Aquisição e Efeito Boca a Boca)
- **Saldo de boas-vindas:** **15 créditos grátis** ao confirmar e-mail (suficiente para testar ~2 aulas rápidas + 1 diagnóstico completo + refazer questões).
- **Sempre grátis (zero tokens de IA):** criação manual de turmas, edição manual/Ctrl+Z de questões, duplicação, aplicação online com **questões objetivas**, correção objetiva automática e impressão A4/PDF.

### B) Pacotes de Créditos — Modelo 1 (Validade de 12 meses, sem mensalidade)

| Pacote | Preço sugerido | Créditos | Preço efetivo / crédito | Taxa Pix (~0,99%) | Receita líquida | O que o professor consegue fazer (exemplos) |
| --- | --- | --- | --- | --- | --- | --- |
| **Recarga Express** | **R\$ 19,00** | **50 créditos** | R\$ 0,38 | R\$ 0,19 | R\$ 18,81 | ~25 aulas rápidas **ou** ~10 aulas rápidas + 4 provas/diagnósticos + correções |
| **Pacote Semestre** *(Mais popular)* | **R\$ 49,00** | **160 créditos** | R\$ 0,31 | R\$ 0,49 | R\$ 48,51 | Cobre tranquilamente **2 a 4 turmas** o semestre todo (roadmaps, aulas e correções) |
| **Pacote Ano Letivo** | **R\$ 99,00** | **400 créditos** | R\$ 0,25 | R\$ 0,98 | R\$ 98,02 | Para professor horista/multi-escolas (até **8–10 turmas/ano**) |

#### Tabela Sugerida de Consumo de Créditos

| Ação | Consumo em Créditos | Valor equivalente (pacote R\$ 49) | Custo médio real de IA | Margem bruta sobre IA |
| --- | --- | --- | --- | --- |
| Refazer 1 questão com IA + auditoria | **0,5 crédito** | ~R\$ 0,15 | R\$ 0,003 – R\$ 0,015 | **> 90%** |
| Extrair ementa de nova turma | **1 crédito** | ~R\$ 0,31 | R\$ 0,004 – R\$ 0,021 | **> 93%** |
| Aula avulsa rápida (5 blocos + lista + audit) | **2 créditos** | ~R\$ 0,62 | R\$ 0,012 – R\$ 0,067 | **> 89%** |
| Gerar diagnóstico ou prova/lista + auditoria | **3 créditos** | ~R\$ 0,93 | R\$ 0,011 – R\$ 0,060 | **> 93%** |
| Gerar plano do semestre completo (roadmap) | **4 créditos** | ~R\$ 1,24 | R\$ 0,007 – R\$ 0,041 | **> 96%** |
| Detalhar 1 aula do plano + tarefa vinculada | **2 créditos** | ~R\$ 0,62 | R\$ 0,012 – R\$ 0,067 | **> 89%** |
| Correção automática de dissertativas (por lote de até 10 respostas) | **1 crédito** | ~R\$ 0,31 | R\$ 0,010 – R\$ 0,050 | **> 83%** |

*(Observação: valores fracionários como `0,5 crédito` podem ser armazenados internamente como inteiros `decicréditos` ou `10x` — ex.: 500 pontos em vez de 50 créditos — para evitar problemas de ponto flutuante no banco.)*

---

### C) Plano Business / Institucional ("Sob Consulta")

Voltado para **escolas particulares, cursinhos, faculdades e redes/secretarias públicas**.

#### Variáveis coletadas no formulário de contato Business
1. **Tipo de instituição:** Escola particular / Cursinho / Rede privada / Escola pública ou Secretaria / Ensino Superior-Técnico.
2. **Número de utilizadores (docentes + coordenação):** faixa de assentos necessários.
3. **Porte de alunos ativos:** define volume estimado de respostas dissertativas e diagnósticos.
4. **Perfil de uso esperado:** só planejamento/aulas, provas + banco, ou ciclo completo com correção por IA.
5. **Governança e faturamento:** cabeçalho oficial único, cota por professor, NF/boleto/contrato anual ou semestral, onboarding.

#### Fórmula interna de precificação Business (referência para propostas)
$$\text{Proposta Mensal/Semestral} = \text{Taxa Base Institucional (por porte)} + (\text{Pool de Créditos} \times \text{Tarifa Atacado})$$

Exemplos de referência para responder orçamentos sem chutar:

| Porte do Cliente | Utilizadores / Alunos | Estrutura sugerida | Preço de referência (semestral / equivalente mensal) |
| --- | --- | --- | --- |
| **Escola Pequena / Cursinho** | Até 15 professores · até 300 alunos | Pool de **1.500 créditos/semestre** + cabeçalho único + painel simples | **R\$ 1.490 / semestre** *(~R\$ 248/mês)* ou **R\$ 299/mês** faturado |
| **Escola Média** | 16 a 50 professores · 300 a 1.000 alunos | Pool de **5.000 créditos/semestre** + cotas por docente + onboarding 1h | **R\$ 3.900 / semestre** *(~R\$ 650/mês)* ou **R\$ 750/mês** faturado |
| **Rede / Secretaria / Grande Porte** | 50+ professores · 1.000+ alunos | Pool sob medida (20k+ créditos) + contrato anual + treinamento + suporte dedicado | A partir de **R\$ 1.800+/mês** *(contrato anual / empenho / NF)* |

---

## 5. Ponto de Equilíbrio (Break-Even) e Projeção Rápida

Considerando o custo fixo da fase comercial (**~R\$ 273,33/mês** = Vercel Pro + Supabase Pro + Domínio `.com.br`):

- **Cenário 1 (só Modelo 1 B2C):** apenas **6 vendas/mês do Pacote Semestre (R\$ 49)** (= R\$ 294 brutos) já cobrem 100% da infraestrutura fixa + custos de IA desses 6 usuários (~R\$ 3–6 de tokens). Tudo acima disso vira margem para reinvestir ou lucro!
- **Cenário 2 (1 contrato Business pequeno + B2C):** **1 única escola pequena (R\$ 299/mês)** já paga toda a infraestrutura de produção inteira; todas as recargas B2C de professores passam a operar com margem líquida altíssima.
- **Cenário 3 (100 professores pagando R\$ 49 no trimestre + 3 escolas médias):**
  - Receita média mensal ≈ `(100 × 49 / 3) + (3 × 650)` ≈ `R$ 1.633 + R$ 1.950` = **~R\$ 3.583/mês**
  - Custo fixo (Vercel Pro + Supabase Pro + Domínio + Resend): **~R\$ 275 a R\$ 390/mês**
  - Custo variável estimado de IA (Gemini Flash-Lite + GPT-OSS/2.5 Flash audit): **~R\$ 60 a R\$ 140/mês**
  - Taxas Pix/Boleto (~1,5% média): **~R\$ 54/mês**
  - **Resultado operacional bruto estimado:** **~R\$ 3.000+/mês** antes de impostos (MEI/Simples Nacional) e aquisição/marketing.

---

## 6. Riscos e Pontos de Atenção Antes de Lançar Cobrança

1. **Bloqueio de conta gratuita com múltiplos e-mails (abuso de bônus inicial):**
   - Exigir verificação de e-mail (`auth/callback`) antes de liberar os 15 créditos grátis + rate-limit por IP na criação de conta / geração inicial.
2. **Não travar o aluno no meio da prova:**
   - Se o saldo do professor zerar, o aluno **nunca** deve ser bloqueado de responder. Respostas objetivas continuam sendo corrigidas gratuitamente; dissertativas ficam aguardando o professor recarregar para rodar a correção por IA (ou corrigir manualmente).
3. **Idempotência no consumo de créditos (nunca cobrar se a IA falhar):**
   - Só debitar os créditos **depois** que a resposta da IA passar pelo schema + validador sem erro (ou usar reserva + estorno automático em caso de falha 5xx/timeout).
4. **Formalização PJ / Impostos / LGPD:**
   - Abrir MEI ou ME (CNAE compatível com SaaS/licenciamento de software) para emitir NF para escolas no Plano Business, integrar webhook seguro de pagamento (verificação HMAC obrigatória) e manter Política de Privacidade + Termos de Uso claros (especialmente envolvendo dados de menores/alunos nas entregas).

---

## 7. Próximos Passos Recomendados (Ordem Prática de Execução)

### Etapa 1 — Validação em Campo (Agora, custo ~R\$ 3/mês + centavos de IA)
- [ ] Registrar o domínio definitivo (ex.: `personschool.com.br` no Registro.br por R\$ 40/ano) e apontar na Vercel.
- [ ] Colocar 5 a 15 professores reais (conhecidos/parceiros) para usar no dia a dia com chave paga de baixo limite na API e acompanhar:
  - quantas aulas/provas cada professor gera por semana;
  - onde ele trava ou pede ajuda;
  - logs reais de consumo de tokens por endpoint (`usage` retornado pelo AI SDK v7).

### Etapa 2 — Preparação Comercial & Arquitetura de Créditos (Sem cobrança automática ainda)
- [ ] Definir tabela de preços oficial do Modelo 1 (ex.: R\$ 19 / R\$ 49 / R\$ 99) e custos em créditos por ação.
- [ ] Criar migração no Supabase com livro-razão imutável de créditos (`credit_wallets` + `credit_ledger` com `idempotency_key` e saldo em inteiros) + bloqueio atômico/RPC no Postgres para evitar corrida (*race condition*) em cliques duplos.
- [ ] Migrar **Vercel para Pro (US\$ 20/mês)** e **Supabase para Pro (US\$ 25/mês)** antes de abrir vendas públicas.

### Etapa 3 — Checkout Pix + Página de Preços + Contato Business
- [ ] Integrar checkout **Pix transparente (Mercado Pago 0,99%)** com webhook validado por assinatura para creditar saldo em segundos após pagamento.
- [ ] Publicar página `/planos` (ou modal de recarga) com os 3 pacotes do Modelo 1 + card **"Plano Business / Escolas & Redes"** abrindo formulário de qualificação (usuários, alunos, perfil de uso, telefone/e-mail) gravando leads no banco e notificando você.
- [ ] Adicionar exibição discreta do saldo no topo do dashboard e histórico de consumo para total transparência com o professor.

### Etapa 4 — Recursos Exclusivos do Plano Business (Escala B2B)
- [ ] Tabela `organizations` / `organization_members` para **banco de créditos compartilhado** entre professores da mesma escola e limites mensais por docente definidos pela coordenação.
- [ ] Painel consolidado da coordenação (visão de lacunas por série/turma) + cabeçalho institucional travado pela escola.
- [ ] Fluxo de faturamento PJ via Asaas (boleto/Pix/NF) e proposta padrão PDF de 1 página para enviar no WhatsApp do diretor.
