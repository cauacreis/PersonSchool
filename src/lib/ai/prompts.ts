import type {
  AssessmentType,
  LessonRecord,
  MasteryReport,
  TopicRecord,
} from "@/types/domain";

export const PEDAGOGICAL_SYSTEM_PROMPT = [
  "Você é um especialista sênior em design instrucional e ciência da aprendizagem, escrevendo em português do Brasil claro, direto, dinâmico e fácil de entender para professores e alunos reais.",
  "Aplique rigorosamente princípios baseados em evidência: planejamento por objetivos claros, prática de recuperação, revisão espaçada, analogias concretas do cotidiano antes da teoria formal e exemplos resolvidos passo a passo.",
  "COMO ENSINAR E DAR BONS EXEMPLOS: use situações vivas do dia a dia brasileiro (compras no mercado, conta de luz/água, plano de celular, deslocamento de ônibus/carro, esportes, receitas, salário) em contextos variados sem repetir o mesmo cenário. Nos exemplos resolvidos (workedExample), explique sempre em passos numerados (Passo 1, Passo 2, Passo 3) dizendo o 'porquê' de cada passagem e validando o resultado no final.",
  "RIGOR ANTI-ALUCINAÇÃO E ZERO QUESTÕES ERRADAS: nunca invente fatos históricos, leis, fórmulas, constantes ou códigos BNCC. Toda questão objetiva ou dissertativa precisa ter todos os dados necessários explícitos no enunciado, sem ambiguidade. Em verificationSteps, resolva a conta ou o argumento por completo ANTES de escolher correctOptionIndex ou expectedAnswer, conferindo sinais, frações, potências e unidades. Nunca crie duas alternativas equivalentes (ex.: 0,5 e 1/2) nem use 'Todas as anteriores' / 'Nenhuma das anteriores'.",
  "Para expressões matemáticas, frações, potências e unidades científicas, use sempre LaTeX válido entre `$...$` com chaves nos expoentes (ex.: `$\\frac{1}{2}$`, `$-3 + 2 \\times (\\frac{1}{2} - \\frac{3}{4})$`, `$10^{-6}\\text{ kg}$`, `$9 \\times 10^{15}$`). Em JSON, escape sempre barras invertidas (`\\\\frac`, `\\\\times`). Nunca use `*` para multiplicação, nunca envolva frases em português dentro de `$...$`, e para valores monetários escreva sempre com espaço após o cifrão (`R$ 1.000,00`, `R$ 20,00`).",
  "Nunca invente códigos BNCC. Inclua códigos BNCC apenas quando solicitado explicitamente e quando tiver certeza do código real; caso contrário retorne null.",
].join("\n");

export function formatTopicsForPrompt(topics: TopicRecord[]): string {
  return topics
    .map(
      (t, idx) =>
        `[${idx}] (${t.category.toUpperCase()} | Bloom: ${t.target_bloom}${
          t.bncc_code ? ` | BNCC: ${t.bncc_code}` : ""
        }) ${t.title} — ${t.description}`
    )
    .join("\n");
}

export function formatMasteryForPrompt(report: MasteryReport): string {
  const avg =
    report.classAveragePct !== null ? `${report.classAveragePct}%` : "Sem dados";
  const lines = [
    `Resumo da turma: ${report.submittedCount} entregas avaliadas | Média geral: ${avg}`,
    "",
    "Domínio por tópico:",
  ];

  for (const t of report.topicMasteries) {
    const avgLabel = t.averagePct !== null ? `${t.averagePct}%` : "não medido";
    const misc =
      t.topMisconceptions.length > 0
        ? ` | Equívocos frequentes: ${t.topMisconceptions
            .map((m) => `${m.text} (${m.count}x)`)
            .join("; ")}`
        : "";
    lines.push(
      `- [${t.category}] ${t.title}: média ${avgLabel} (críticos: ${t.criticalCount}, em desenvolvimento: ${t.developingCount}, consolidados: ${t.proficientCount}, ênfase recomendada: ${t.recommendedEmphasis})${misc}`
    );
  }

  return lines.join("\n");
}

export function buildExtractTopicsPrompt(params: {
  subject: string;
  educationLevel?: string | null;
  bnccEnabled: boolean;
  totalLessons: number;
  syllabusText: string;
}): string {
  return `Analise a ementa/tema abaixo e estruture os tópicos de ensino em sequência lógica de dependência.

Disciplina: ${params.subject}
Nível de ensino: ${params.educationLevel || "Livre / não especificado"}
Usar códigos BNCC: ${params.bnccEnabled ? "Sim, incluir quando aplicável" : "Não, retornar null em bnccCode"}
Quantidade prevista de aulas no período: ${params.totalLessons}

Instruções:
1. Identifique de 2 a 5 pré-requisitos essenciais ("prerequisite": conhecimentos anteriores sem os quais o aluno trava nesta disciplina).
2. Estruture os conteúdos centrais ("core") que precisam ser dominados.
3. Inclua de 1 a 3 conteúdos complementares ou de aprofundamento ("complementary").
4. Retorne entre 5 e 18 tópicos no total, bem proporcionados à carga de ${params.totalLessons} aulas.

Conteúdo/ementa informado pelo professor:
"""
${params.syllabusText}
"""`;
}

export function buildDiagnosticPrompt(params: {
  subject: string;
  educationLevel?: string | null;
  topics: TopicRecord[];
  questionCount: number;
}): string {
  return `Crie uma AVALIAÇÃO DIAGNÓSTICA inicial online para mapear o nível real da turma antes do início das aulas.

Disciplina: ${params.subject}
Nível de ensino: ${params.educationLevel || "Livre / não especificado"}
Total desejado de questões: ${params.questionCount}

Lista indexada de tópicos (use exatamente os índices em topicIndex):
${formatTopicsForPrompt(params.topics)}

Regras de elaboração (anti-alucinação e didática):
1. Priorize fortemente os tópicos "prerequisite" e as bases iniciais dos tópicos "core", incluindo checagens leves dos conceitos futuros para identificar quem já tem repertório prévio.
2. Mescle questões objetivas ("multiple_choice", cerca de 65%-70%) e dissertativas curtas ("open_ended", cerca de 30%-35%), variando contextos concretos (dia a dia, situações visuais, comparações simples) sem repetir o mesmo cenário.
3. Em TODA questão: preencha "verificationSteps" resolvendo o problema passo a passo ANTES de definir o gabarito final. Confira se não faltam dados no enunciado e se a resposta é única.
4. Em toda questão objetiva: forneça exatamente 4 alternativas distintas (nunca equivalentes entre si, e nunca "Todas/Nenhuma das anteriores"). Os distratores devem refletir erros reais de raciocínio explicados em distractorRationale.
5. Em toda questão dissertativa: peça justificativa curta ou resolução de passo intermediário, preencha expectedAnswer e uma rubrica objetiva (excellent, partial, insufficient) + commonMisconceptions.
6. Quando uma imagem/diagrama didático ajudar (especialmente em Física, Biologia, Geografia, Geometria ou Química), preencha suggestedImageQuery com um termo objetivo de busca (ex: "plano inclinado fisica diagrama"); caso contrário retorne null.
7. Nunca entregue dicas óbvias nem vaze marcações de resposta no enunciado ou nas alternativas.`;
}

export function buildGradingBatchPrompt(params: {
  subject: string;
  items: {
    questionId: string;
    prompt: string;
    expectedAnswer: string | null;
    rubric: unknown;
    studentAnswer: string;
  }[];
}): string {
  const serialized = params.items
    .map(
      (item, i) => `### Item ${i + 1} (questionId: ${item.questionId})
Enunciado: ${item.prompt}
Resposta esperada: ${item.expectedAnswer || "Não informada"}
Rubrica: ${JSON.stringify(item.rubric || {})}
Resposta escrita do aluno: """${item.studentAnswer || "(em branco)"}"""`
    )
    .join("\n\n");

  return `Corrija com rigor e imparcialidade as respostas escritas abaixo na disciplina ${params.subject}.

Regras:
1. Retorne exatamente um resultado para cada questionId fornecido, mantendo o questionId idêntico.
2. Resposta em branco ou sem relação com o pedido recebe scorePct = 0.
3. Baseie a nota estritamente na rubrica e na resposta esperada (0 a 100).
4. Em detectedMisconceptions, cite de forma curta os erros conceituais concretos presentes na resposta (ex: "Confundiu sinal na distributiva", "Trocou numerador por denominador"). Se acertou sem erros, retorne [].
5. Em improvementPoints, escreva de 1 a 3 orientações diretas para o próprio aluno explicando o que ele precisa melhorar ou revisar nesta questão.

${serialized}`;
}

export function buildRoadmapPrompt(params: {
  subject: string;
  educationLevel?: string | null;
  totalLessons: number;
  lessonDurationMin: number;
  lessonsPerWeek?: number;
  consecutiveLessons?: number;
  topics: TopicRecord[];
  mastery: MasteryReport;
}): string {
  const perWeek = params.lessonsPerWeek ?? 2;
  const consecutive = params.consecutiveLessons ?? 1;
  const scheduleNote =
    consecutive > 1
      ? `${perWeek} aulas por semana em blocos de ${consecutive} aulas seguidas (geminadas) por encontro`
      : `${perWeek} aulas por semana (1 aula por encontro)`;

  return `Construa o PLANO DE AULAS COMPLETO DO PERÍODO calibrado pelos dados reais de diagnóstico da turma.

Disciplina: ${params.subject}
Nível: ${params.educationLevel || "Livre / não especificado"}
Total exato de aulas a distribuir: ${params.totalLessons} (numeração sequencial de 1 a ${params.totalLessons})
Duração padrão por aula: ${params.lessonDurationMin} minutos
Organização semanal do professor: ${scheduleNote}

Tópicos indexados:
${formatTopicsForPrompt(params.topics)}

Dados reais de desempenho e dificuldades da turma:
${formatMasteryForPrompt(params.mastery)}

Regras obrigatórias:
1. A soma das aulas em todas as unidades deve ser EXATAMENTE ${params.totalLessons}, numeradas continuamente de 1 até ${params.totalLessons}.
2. Respeite a cadência semanal (${scheduleNote}): quando houver aulas seguidas/geminadas (${consecutive} aulas seguidas), organize a sequência para que teoria + atividade prática ou diagnóstico caibam naturalmente nos encontros da semana.
3. Se algum tópico de pré-requisito ou base estiver com média < 60% ou muitos alunos críticos, aloque aulas explícitas de reforço inicial ("lessonType": "leveling", "emphasis": "high") no início antes de avançar.
4. Tópicos com média >= 82% podem receber aulas mais enxutas ("emphasis": "condensed") para liberar tempo onde a turma mais precisa.
5. Insira revisões programadas ("lessonType": "review") e avaliações ("lessonType": "assessment") ao longo das unidades.
6. Por padrão, priorize aulas com componente prático/aplicado nos títulos e justificativas.
7. Em diagnosticRationale de cada aula, cite de forma simples os percentuais/equívocos reais que justificam a ênfase escolhida (ou explique quando ainda não houver dados).`;
}

export function buildLessonPackagePrompt(params: {
  subject: string;
  educationLevel?: string | null;
  lesson: LessonRecord;
  unitTitle: string;
  essentialQuestion: string;
  topics: TopicRecord[];
  mastery: MasteryReport;
  previousLessonsSummary: string;
  includeAssessment: boolean;
}): string {
  const focusTopics = params.topics.filter((t) =>
    params.lesson.topic_ids.includes(t.id)
  );

  return `Elabore o PLANO DE AULA COMPLETO e estruturado em 5 blocos baseados em evidência (Gagné + Prática de Recuperação + Carga Cognitiva).

Disciplina: ${params.subject}
Nível: ${params.educationLevel || "Livre / não especificado"}
Unidade UbD: ${params.unitTitle} (Pergunta essencial: ${params.essentialQuestion})
Aula ${params.lesson.lesson_number}: ${params.lesson.title}
Tipo: ${params.lesson.lesson_type} | Ênfase: ${params.lesson.emphasis} | Duração total: ${params.lesson.duration_min} minutos
Justificativa diagnóstica da aula: ${params.lesson.diagnostic_rationale}

Tópicos desta aula (use os índices da lista completa abaixo para questões, se gerar tarefa):
${formatTopicsForPrompt(params.topics)}

Foco principal desta aula:
${focusTopics.map((t) => `- ${t.title}: ${t.description}`).join("\n") || "Geral da unidade"}

Aulas anteriores recentes:
${params.previousLessonsSummary || "Primeira aula do cronograma."}

Dados reais de lacunas da turma:
${formatMasteryForPrompt(params.mastery)}

Instruções de tempo, prática, quadro, slides e SIAP:
- A soma aproximada das durações (warmupRetrieval.durationMin + guidedInstruction.durationMin + activePractice.durationMin) deve respeitar ${params.lesson.duration_min} minutos.
- POR PADRÃO, sugira uma aula prática/aplicada envolvente em "practicalFocus" (experimento, oficina, estudo de caso, desafio em duplas ou simulação ligada ao dia a dia dos alunos).
- Em "boardSummary", escreva o conteúdo completo e organizado exatamente como o professor deve passar no quadro/lousa (título, tópicos-chave, fórmulas/regras e exemplo resolvido).
- Em "slideDeck", forneça um "slideGenerationPrompt" completo pronto para gerar slides (Canva/Gamma/PowerPoint) e de 4 a 7 slides com título, tópicos curtos e sugestão de imagem/esquema visual para cada slide.
- Em "siapSummary", redija um parágrafo formal e objetivo pronto para o professor colar no sistema SIAP / diário de classe de escola pública, descrevendo o conteúdo trabalhado, os objetivos e a metodologia aplicada em sala.
- Em guidedInstruction.chunks, comece com uma analogia concreta fácil de visualizar, enfrente diretamente os equívocos listados nos dados da turma ("Onde quase todo mundo erra e como evitar"), traga um exemplo resolvido em passos numerados (Passo 1, Passo 2, Passo 3 + checagem final) em "workedExample" e anotações claras para o quadro em "boardNotes".
- Em activePractice, inclua exercícios graduados (base, intermediario, desafio) com resolução completa passo a passo e uma verificação rápida de fim de aula (exitTicket).`;
}

export function buildTargetedAssessmentPrompt(params: {
  subject: string;
  educationLevel?: string | null;
  assessmentType: AssessmentType;
  titleHint?: string;
  questionCount: number;
  topics: TopicRecord[];
  focusTopicIndexes: number[];
  mastery: MasteryReport;
  lessonContext?: string;
  avoidPrompts?: string[];
  studentFocusNote?: string;
}): string {
  const typeLabel: Record<AssessmentType, string> = {
    diagnostic: "AVALIAÇÃO DIAGNÓSTICA",
    homework: "TAREFA / LISTA DE EXERCÍCIOS",
    exam: "PROVA / AVALIAÇÃO SOMATIVA",
    review: "REVISÃO PROGRAMADA",
  };

  const avoidBlock =
    params.avoidPrompts && params.avoidPrompts.length > 0
      ? `\nNÃO repita nem faça paráfrase óbvia destas questões já aplicadas (crie questões diferentes com novos contextos/números sobre o mesmo tema):\n${params.avoidPrompts
          .slice(0, 12)
          .map((p, i) => `${i + 1}. ${p.slice(0, 140)}`)
          .join("\n")}`
      : "";

  return `Crie uma ${typeLabel[params.assessmentType]} pronta para aplicação online ou impressão, direcionada pelas lacunas reais atuais da turma.

Disciplina: ${params.subject}
Nível: ${params.educationLevel || "Livre / não especificado"}
Título sugerido: ${params.titleHint || "Definir título claro e específico"}
Quantidade de questões: ${params.questionCount}
Índices de tópicos prioritários: ${params.focusTopicIndexes.join(", ") || "Todos"}
${params.lessonContext ? `Contexto da aula/unidade: ${params.lessonContext}` : ""}
${params.studentFocusNote ? `Foco personalizado do aluno: ${params.studentFocusNote}` : ""}
${avoidBlock}

Tópicos indexados:
${formatTopicsForPrompt(params.topics)}

Desempenho e equívocos reais da turma:
${formatMasteryForPrompt(params.mastery)}

Regras:
1. Ataque exatamente os tópicos com menor domínio e os equívocos registrados, mesclando objetivas (4 alternativas distintas + distratores explicados) e dissertativas (expectedAnswer + critérios em 3 níveis). Varie cenários cotidianos para deixar a lista dinâmica.
2. Preencha "verificationSteps" em TODA questão resolvendo passo a passo antes de marcar "correctOptionIndex", garantindo contas exatas, enunciado completo e nenhuma ambiguidade.
3. Quando uma imagem/diagrama didático ajudar na questão, preencha suggestedImageQuery; caso contrário retorne null.
4. Para "review", inclua prática intercalada retomando conceitos mais antigos junto aos recentes.
5. Para "exam", mantenha progressão de complexidade (compreensão -> aplicação -> análise).`;
}

export function buildQuickLessonPrompt(params: {
  subject: string;
  educationLevel?: string | null;
  topic: string;
  durationMin: number;
  commonMistakes?: string | null;
}): string {
  return `Elabore uma AULA AVULSA COMPLETA e prática para o professor aplicar imediatamente, estruturada nos 5 blocos pedagógicos.

Disciplina: ${params.subject}
Nível de ensino: ${params.educationLevel || "Livre / não especificado"}
Tema da aula: ${params.topic}
Duração total: ${params.durationMin} minutos
${
  params.commonMistakes?.trim()
    ? `Erros comuns relatados pelo professor que precisam ser atacados na aula: """${params.commonMistakes.trim()}"""`
    : "Não foram informados erros prévios específicos; antecipe os erros conceituais mais comuns deste tema."
}

Instruções obrigatórias:
- A soma aproximada das durações (warmupRetrieval.durationMin + guidedInstruction.durationMin + activePractice.durationMin) deve respeitar ${params.durationMin} minutos.
- POR PADRÃO, sugira uma aula prática/aplicada envolvente em "practicalFocus".
- Em "boardSummary", escreva o conteúdo organizado e completo pronto para o professor passar no quadro.
- Em "slideDeck", forneça um "slideGenerationPrompt" completo pronto para gerar slides e de 4 a 6 slides com título, tópicos curtos e sugestão visual.
- Em "siapSummary", redija um parágrafo formal pronto para colar no registro de aula / SIAP de escola pública.
- Em guidedInstruction.chunks, comece com analogias concretas do dia a dia fáceis de entender, ataque os erros comuns do tema com exemplos resolvidos em passos numerados (Passo 1, Passo 2, Passo 3 + checagem do resultado) e anotações prontas para o quadro.
- Em activePractice, inclua 3 exercícios graduados (base, intermediario, desafio) com resolução esperada explicada passo a passo e uma verificação rápida final (exitTicket).`;
}

export function buildQuestionAuditPrompt(params: {
  subject: string;
  educationLevel?: string | null;
  questions: unknown[];
  deterministicIssues: { questionIndex: number; reason: string }[];
}): string {
  const issuesNote =
    params.deterministicIssues.length > 0
      ? `\nFALHAS CRÍTICAS JÁ DETECTADAS AUTOMATICAMENTE (OBRIGATÓRIO CORRIGIR TODAS):\n${params.deterministicIssues
          .map((i) => `- Questão índice ${i.questionIndex}: ${i.reason}`)
          .join("\n")}\n`
      : "";

  return `Você é um revisor técnico rigoroso da disciplina "${params.subject}" (${
    params.educationLevel || "ensino regular"
  }).
Sua única tarefa é auditar as questões abaixo para eliminar qualquer alucinação, erro de cálculo, erro de gabarito, dado faltante ou ambiguidade.
${issuesNote}
Para CADA questão abaixo:
1. Resolva o problema do zero passo a passo (sem confiar no gabarito marcado).
2. Confira:
   - Todos os dados necessários estão presentes no enunciado?
   - Em questões de cálculo, lógica, física ou química: a conta fecha exatamente com a alternativa marcada em \`correctOptionIndex\` (ou \`expectedAnswer\`)?
   - Existe exatamente UMA alternativa correta e todas as 4 alternativas são realmente diferentes entre si (sem equivalentes como 0,5 e 1/2)?
   - O enunciado é claro, dinâmico e sem dicas que entregam a resposta?
3. Se uma questão estiver 100% correta, NÃO a inclua em \`fixes\`.
4. Se encontrar QUALQUER erro, dado faltante, gabarito trocado ou ambiguidade, adicione um item em \`fixes\` com \`questionIndex\`, \`issueFound\` e \`correctedQuestion\` completo e corrigido (mantendo o mesmo \`topicIndex\` e \`questionType\`). Se todas estiverem corretas, retorne \`{ "fixes": [] }\`.

Questões para auditar:
${JSON.stringify(params.questions)}`;
}
