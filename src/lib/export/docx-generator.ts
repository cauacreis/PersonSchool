import {
  AlignmentType,
  BorderStyle,
  Document,
  HeadingLevel,
  Packer,
  PageBreak,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from "docx";
import type { InstitutionalHeaderData } from "@/lib/supabase/profile-header";
import {
  ASSESSMENT_TYPE_LABELS,
  EMPHASIS_LABELS,
  LESSON_TYPE_LABELS,
  formatPct,
} from "@/lib/utils";
import type {
  AssessmentQuestionRecord,
  AssessmentRecord,
  ClassRecord,
  LessonPlanContent,
  LessonRecord,
  MasteryReport,
  RoadmapUnitRecord,
} from "@/types/domain";

const ACCENT_HEX = "14534B";
const ACCENT_SOFT_HEX = "E6F0EE";
const SURFACE_GRAY_HEX = "F7F4EE";
const BORDER_HEX = "D4D4D4";
const INK_PRIMARY_HEX = "1F1B16";
const INK_MUTED_HEX = "5E554A";

const SUPERSCRIPT_MAP: Record<string, string> = {
  "0": "⁰",
  "1": "¹",
  "2": "²",
  "3": "³",
  "4": "⁴",
  "5": "⁵",
  "6": "⁶",
  "7": "⁷",
  "8": "⁸",
  "9": "⁹",
  "-": "⁻",
  "+": "⁺",
};

function toUnicodeSuperscript(raw: string): string {
  return raw
    .split("")
    .map((ch) => SUPERSCRIPT_MAP[ch] ?? ch)
    .join("");
}

/**
 * Converte expressões LaTeX comuns em Unicode legível para documentos Word (.docx),
 * evitando comandos crus como \frac ou \times no texto exportado.
 */
export function formatMathForDocx(raw: string | null | undefined): string {
  if (!raw) return "";
  return raw
    .replace(/\$\$([\s\S]+?)\$\$/g, "$1")
    .replace(/\\\[([\s\S]+?)\\\]/g, "$1")
    .replace(/\\\(([\s\S]+?)\\\)/g, "$1")
    .replace(/\$([^$\n]+?)\$/g, "$1")
    .replace(/\\frac\{([^{}]+)\}\{([^{}]+)\}/g, "($1)/($2)")
    .replace(/\\sqrt\{([^{}]+)\}/g, "√($1)")
    .replace(/\\text\{([^{}]+)\}/g, "$1")
    .replace(/\\times/g, "×")
    .replace(/\\cdot/g, "·")
    .replace(/\\div/g, "÷")
    .replace(/\\pm/g, "±")
    .replace(/\\leq/g, "≤")
    .replace(/\\geq/g, "≥")
    .replace(/\\neq/g, "≠")
    .replace(/\\approx/g, "≈")
    .replace(/\\pi/g, "π")
    .replace(/\\Delta/g, "Δ")
    .replace(/\\Omega/g, "Ω")
    .replace(/\\alpha/g, "α")
    .replace(/\\beta/g, "β")
    .replace(/\\theta/g, "θ")
    .replace(/\^\{([0-9+-]+)\}/g, (_m, exp: string) =>
      toUnicodeSuperscript(exp)
    )
    .replace(/\^([0-9+-]+)/g, (_m, exp: string) => toUnicodeSuperscript(exp))
    .replace(/\s+/g, " ")
    .trim();
}

export function sanitizeDownloadFilename(
  raw: string,
  fallback = "documento"
): string {
  const clean = raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
  return clean || fallback;
}

function makeTitle(text: string): Paragraph {
  return new Paragraph({
    heading: HeadingLevel.TITLE,
    spacing: { after: 100 },
    children: [
      new TextRun({
        text: formatMathForDocx(text),
        bold: true,
        size: 34,
        color: INK_PRIMARY_HEX,
      }),
    ],
  });
}

function makeSubtitle(text: string): Paragraph {
  return new Paragraph({
    spacing: { after: 140 },
    children: [
      new TextRun({
        text: formatMathForDocx(text),
        size: 20,
        color: INK_MUTED_HEX,
      }),
    ],
  });
}

function makeSectionHeading(text: string): Paragraph {
  return new Paragraph({
    heading: HeadingLevel.HEADING_2,
    keepNext: true,
    spacing: { before: 240, after: 100 },
    border: {
      bottom: {
        style: BorderStyle.SINGLE,
        size: 6,
        color: ACCENT_HEX,
      },
    },
    children: [
      new TextRun({
        text: formatMathForDocx(text),
        bold: true,
        size: 24,
        color: ACCENT_HEX,
      }),
    ],
  });
}

function makeSubHeading(text: string): Paragraph {
  return new Paragraph({
    heading: HeadingLevel.HEADING_3,
    keepNext: true,
    spacing: { before: 160, after: 60 },
    children: [
      new TextRun({
        text: formatMathForDocx(text),
        bold: true,
        size: 21,
        color: INK_PRIMARY_HEX,
      }),
    ],
  });
}

function makeBody(text: string, boldPrefix?: string): Paragraph {
  const runs: TextRun[] = [];
  if (boldPrefix) {
    runs.push(
      new TextRun({
        text: boldPrefix,
        bold: true,
        size: 20,
        color: INK_PRIMARY_HEX,
      })
    );
  }
  runs.push(
    new TextRun({
      text: formatMathForDocx(text),
      size: 20,
      color: INK_PRIMARY_HEX,
    })
  );
  return new Paragraph({
    spacing: { after: 90 },
    children: runs,
  });
}

function makeBullet(text: string): Paragraph {
  return new Paragraph({
    bullet: { level: 0 },
    spacing: { after: 60 },
    children: [
      new TextRun({
        text: formatMathForDocx(text),
        size: 20,
        color: INK_PRIMARY_HEX,
      }),
    ],
  });
}

function makeCalloutBox(
  title: string,
  lines: string[],
  fillHex = ACCENT_SOFT_HEX
): Table {
  const paragraphs = [
    new Paragraph({
      spacing: { after: 60 },
      children: [
        new TextRun({
          text: title,
          bold: true,
          size: 20,
          color: ACCENT_HEX,
        }),
      ],
    }),
    ...lines
      .filter((l) => l.trim().length > 0)
      .map(
        (line) =>
          new Paragraph({
            spacing: { after: 50 },
            children: [
              new TextRun({
                text: formatMathForDocx(line),
                size: 19,
                color: INK_PRIMARY_HEX,
              }),
            ],
          })
      ),
  ];

  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({
        children: [
          new TableCell({
            shading: { type: ShadingType.CLEAR, color: "auto", fill: fillHex },
            borders: {
              top: { style: BorderStyle.SINGLE, size: 6, color: ACCENT_HEX },
              bottom: { style: BorderStyle.SINGLE, size: 6, color: ACCENT_HEX },
              left: { style: BorderStyle.SINGLE, size: 18, color: ACCENT_HEX },
              right: { style: BorderStyle.SINGLE, size: 6, color: ACCENT_HEX },
            },
            margins: { top: 120, bottom: 120, left: 160, right: 160 },
            children: paragraphs,
          }),
        ],
      }),
    ],
  });
}

function makeTableCell(
  text: string,
  options?: { bold?: boolean; fill?: string; color?: string; widthPct?: number }
): TableCell {
  return new TableCell({
    width: options?.widthPct
      ? { size: options.widthPct, type: WidthType.PERCENTAGE }
      : undefined,
    shading: options?.fill
      ? { type: ShadingType.CLEAR, color: "auto", fill: options.fill }
      : undefined,
    borders: {
      top: { style: BorderStyle.SINGLE, size: 4, color: BORDER_HEX },
      bottom: { style: BorderStyle.SINGLE, size: 4, color: BORDER_HEX },
      left: { style: BorderStyle.SINGLE, size: 4, color: BORDER_HEX },
      right: { style: BorderStyle.SINGLE, size: 4, color: BORDER_HEX },
    },
    margins: { top: 90, bottom: 90, left: 120, right: 120 },
    children: [
      new Paragraph({
        spacing: { after: 0 },
        children: [
          new TextRun({
            text: formatMathForDocx(text),
            bold: options?.bold ?? false,
            size: 18,
            color: options?.color ?? INK_PRIMARY_HEX,
          }),
        ],
      }),
    ],
  });
}

function createA4Document(children: (Paragraph | Table)[]): Promise<Buffer> {
  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            size: {
              width: 11906,
              height: 16838,
            },
            margin: {
              top: 1134,
              bottom: 1134,
              left: 1134,
              right: 1134,
            },
          },
        },
        children,
      },
    ],
  });
  return Packer.toBuffer(doc);
}

function appendInstitutionalHeader(
  children: (Paragraph | Table)[],
  header?: InstitutionalHeaderData | null
) {
  if (!header) return;
  const institution = header.institution?.trim();
  const note = header.headerNote?.trim();
  const teacher = header.teacherName?.trim();
  if (!institution && !note && !teacher) return;

  const cellParagraphs: Paragraph[] = [];
  if (institution) {
    cellParagraphs.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 40 },
        children: [
          new TextRun({
            text: formatMathForDocx(institution).toUpperCase(),
            bold: true,
            size: 22,
            color: INK_PRIMARY_HEX,
          }),
        ],
      })
    );
  }
  const subLine = [note, teacher ? `Prof.: ${teacher}` : null]
    .filter(Boolean)
    .join(" · ");
  if (subLine) {
    cellParagraphs.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 0 },
        children: [
          new TextRun({
            text: formatMathForDocx(subLine),
            size: 18,
            color: INK_MUTED_HEX,
          }),
        ],
      })
    );
  }

  children.push(
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        new TableRow({
          children: [
            new TableCell({
              shading: {
                type: ShadingType.CLEAR,
                color: "auto",
                fill: SURFACE_GRAY_HEX,
              },
              borders: {
                top: { style: BorderStyle.SINGLE, size: 6, color: BORDER_HEX },
                bottom: { style: BorderStyle.SINGLE, size: 6, color: BORDER_HEX },
                left: { style: BorderStyle.SINGLE, size: 6, color: BORDER_HEX },
                right: { style: BorderStyle.SINGLE, size: 6, color: BORDER_HEX },
              },
              margins: { top: 100, bottom: 100, left: 140, right: 140 },
              children: cellParagraphs,
            }),
          ],
        }),
      ],
    }),
    new Paragraph({ spacing: { after: 120 }, children: [] })
  );
}

export interface LessonDocxInput {
  subject: string;
  classTitle?: string;
  unitTitle?: string;
  institutionalHeader?: InstitutionalHeaderData | null;
  lesson: Pick<
    LessonRecord,
    | "lesson_number"
    | "title"
    | "lesson_type"
    | "emphasis"
    | "duration_min"
    | "diagnostic_rationale"
    | "plan_content"
    | "teacher_notes"
  >;
  linkedQuestions?: AssessmentQuestionRecord[];
  mode?: "student" | "teacher";
}

export async function buildLessonDocxBuffer(
  input: LessonDocxInput
): Promise<Buffer> {
  const mode = input.mode ?? "teacher";
  const { lesson } = input;
  const plan: LessonPlanContent | null = lesson.plan_content;

  const children: (Paragraph | Table)[] = [];
  appendInstitutionalHeader(children, input.institutionalHeader);
  children.push(
    makeSubtitle(
      [input.subject, input.classTitle, input.unitTitle]
        .filter(Boolean)
        .join(" · ")
    ),
    makeTitle(`Aula ${lesson.lesson_number}: ${lesson.title}`),
    makeSubtitle(
      `${LESSON_TYPE_LABELS[lesson.lesson_type]} · ${
        EMPHASIS_LABELS[lesson.emphasis]
      } · ${lesson.duration_min} minutos · ${
        mode === "teacher" ? "Versão do Professor" : "Material do Aluno"
      }`
    )
  );

  if (mode === "teacher" && lesson.diagnostic_rationale) {
    children.push(
      makeCalloutBox(
        "Por que esta aula é importante",
        [lesson.diagnostic_rationale],
        SURFACE_GRAY_HEX
      )
    );
  }

  if (!plan) {
    children.push(
      makeBody("Esta aula ainda não teve o plano detalhado em 5 blocos gerado.")
    );
    return createA4Document(children);
  }

  // Bloco de objetivos
  children.push(makeSectionHeading("Objetivos de aprendizagem"));
  for (const obj of plan.objectives) {
    children.push(makeBullet(obj));
  }

  // Foco prático & Conteúdo para o quadro
  if (plan.practicalFocus) {
    children.push(makeSectionHeading("Sugestão de aula prática"));
    children.push(makeBody(plan.practicalFocus));
  }

  if (plan.boardSummary) {
    children.push(makeSectionHeading("Conteúdo pronto para passar no quadro"));
    children.push(
      makeCalloutBox(
        "Quadro / Lousa",
        plan.boardSummary.split("\n"),
        ACCENT_SOFT_HEX
      )
    );
  }

  // Tabela resumo de tempos
  if (mode === "teacher") {
    children.push(makeSectionHeading("Distribuição de tempo da aula"));
    children.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [
          new TableRow({
            tableHeader: true,
            children: [
              makeTableCell("Etapa", {
                bold: true,
                fill: ACCENT_HEX,
                color: "FFFFFF",
                widthPct: 55,
              }),
              makeTableCell("Duração", {
                bold: true,
                fill: ACCENT_HEX,
                color: "FFFFFF",
                widthPct: 20,
              }),
              makeTableCell("Objetivo principal", {
                bold: true,
                fill: ACCENT_HEX,
                color: "FFFFFF",
                widthPct: 25,
              }),
            ],
          }),
          new TableRow({
            children: [
              makeTableCell("1. Aquecimento e revisão inicial"),
              makeTableCell(`${plan.warmupRetrieval.durationMin} min`),
              makeTableCell("Ativar conhecimentos prévios"),
            ],
          }),
          new TableRow({
            children: [
              makeTableCell("2. Explicação guiada e exemplos"),
              makeTableCell(`${plan.guidedInstruction.durationMin} min`),
              makeTableCell("Ensinar e corrigir erros comuns"),
            ],
          }),
          new TableRow({
            children: [
              makeTableCell("3. Prática em sala e checagem final"),
              makeTableCell(`${plan.activePractice.durationMin} min`),
              makeTableCell("Consolidar com exercícios"),
            ],
          }),
        ],
      })
    );

    children.push(
      makeSectionHeading(
        `1. Aquecimento e revisão inicial (${plan.warmupRetrieval.durationMin} min)`
      )
    );
    children.push(makeBody(plan.warmupRetrieval.activity));
    children.push(
      makeBody(plan.warmupRetrieval.priorTopicConnection, "Conexão prévia: ")
    );
    plan.warmupRetrieval.questions.forEach((q, idx) => {
      children.push(makeBody(q, `${idx + 1}. `));
    });
  }

  children.push(
    makeSectionHeading(
      mode === "teacher"
        ? `2. Explicação guiada e exemplos (${plan.guidedInstruction.durationMin} min)`
        : "Conteúdo e exemplos resolvidos"
    )
  );
  for (const chunk of plan.guidedInstruction.chunks) {
    children.push(makeSubHeading(chunk.title));
    children.push(makeBody(chunk.explanation));
    if (mode === "teacher") {
      children.push(
        makeBody(chunk.misconceptionAddressed, "Dificuldade atendida: ")
      );
    }
    children.push(makeBody(chunk.workedExample, "Exemplo resolvido: "));
    children.push(makeBody(chunk.boardNotes, "Resumo no quadro: "));
  }

  children.push(
    makeSectionHeading(
      mode === "teacher"
        ? `3. Prática em sala e checagem final (${plan.activePractice.durationMin} min)`
        : "Exercícios em sala"
    )
  );
  plan.activePractice.activities.forEach((act, idx) => {
    children.push(
      makeBody(`[${act.difficulty}] ${act.prompt}`, `${idx + 1}. `)
    );
    if (mode === "teacher") {
      children.push(makeBody(act.expectedSolution, "Resolução esperada: "));
    } else {
      children.push(makeBody("____________________________________________________________"));
      children.push(makeBody("____________________________________________________________"));
    }
  });

  if (mode === "teacher") {
    children.push(
      makeCalloutBox("Verificação rápida (fim da aula)", [
        `Pergunta: ${plan.activePractice.exitTicket.question}`,
        `Critério de domínio: ${plan.activePractice.exitTicket.masteryCriteria}`,
      ])
    );
  }

  children.push(
    makeSectionHeading("4. Tarefa, diferenciação e revisão futura")
  );
  children.push(
    makeBody(plan.homeworkAndSpacing.homeworkSummary, "Tarefa: ")
  );
  if (mode === "teacher") {
    children.push(
      makeBody(
        plan.homeworkAndSpacing.differentiationSupport,
        "Apoio (quem precisa de reforço): "
      )
    );
    children.push(
      makeBody(
        plan.homeworkAndSpacing.differentiationChallenge,
        "Desafio (quem já avançou): "
      )
    );
    children.push(
      makeBody(
        plan.homeworkAndSpacing.spacedReviewHook,
        "Revisão futura: "
      )
    );

    if (plan.slideDeck) {
      children.push(makeSectionHeading("Roteiro e prompt para slides"));
      children.push(
        makeBody(
          plan.slideDeck.slideGenerationPrompt,
          "Prompt pronto para gerador de slides: "
        )
      );
      for (const s of plan.slideDeck.slides) {
        children.push(makeSubHeading(`Slide ${s.slideNumber}: ${s.title}`));
        for (const bp of s.bulletPoints) {
          children.push(makeBullet(bp));
        }
        children.push(
          makeBody(s.visualSuggestion, "Sugestão visual / imagem: ")
        );
      }
    }

    if (plan.siapSummary) {
      children.push(
        makeSectionHeading("Registro para o SIAP / Diário de Classe")
      );
      children.push(
        makeCalloutBox("Texto pronto para o SIAP", [plan.siapSummary], SURFACE_GRAY_HEX)
      );
    }

    if (lesson.teacher_notes) {
      children.push(makeSectionHeading("Anotações do professor"));
      children.push(makeBody(lesson.teacher_notes));
    }
  }

  if (input.linkedQuestions && input.linkedQuestions.length > 0) {
    children.push(new Paragraph({ children: [new PageBreak()] }));
    children.push(
      makeSectionHeading(
        `Lista de exercícios vinculada à aula (${input.linkedQuestions.length} questões)`
      )
    );
    appendQuestionsToDocx(children, input.linkedQuestions, mode);
  }

  return createA4Document(children);
}

export async function buildRoadmapDocxBuffer(params: {
  classRecord: ClassRecord;
  units: RoadmapUnitRecord[];
  lessons: LessonRecord[];
  mastery: MasteryReport;
  institutionalHeader?: InstitutionalHeaderData | null;
}): Promise<Buffer> {
  const { classRecord, units, lessons, mastery } = params;
  const lessonsPerWeek = classRecord.lessons_per_week ?? 2;
  const consecutive = classRecord.consecutive_lessons ?? 1;

  const children: (Paragraph | Table)[] = [];
  appendInstitutionalHeader(children, params.institutionalHeader);
  children.push(
    makeSubtitle(
      `${classRecord.subject} · ${
        classRecord.education_level || "Planejamento do Período"
      }`
    ),
    makeTitle(`Plano de Aulas — ${classRecord.title}`),
    makeSubtitle(
      `${lessons.length} aulas · ${classRecord.lesson_duration_min} min/aula · ${lessonsPerWeek} aulas/semana${
        consecutive > 1 ? ` (${consecutive} seguidas)` : ""
      } · Média atual: ${formatPct(mastery.classAveragePct)}`
    )
  );

  units.forEach((unit, uIdx) => {
    const unitLessons = lessons.filter((l) => l.unit_id === unit.id);
    children.push(
      makeSectionHeading(`Unidade ${uIdx + 1}: ${unit.title}`)
    );
    if (unit.essential_question) {
      children.push(
        makeBody(unit.essential_question, "Pergunta essencial: ")
      );
    }
    if (unit.enduring_understanding) {
      children.push(
        makeBody(unit.enduring_understanding, "Compreensão central: ")
      );
    }

    if (unitLessons.length > 0) {
      const rows = [
        new TableRow({
          tableHeader: true,
          children: [
            makeTableCell("Aula", {
              bold: true,
              fill: ACCENT_HEX,
              color: "FFFFFF",
              widthPct: 8,
            }),
            makeTableCell("Sem.", {
              bold: true,
              fill: ACCENT_HEX,
              color: "FFFFFF",
              widthPct: 8,
            }),
            makeTableCell("Tema", {
              bold: true,
              fill: ACCENT_HEX,
              color: "FFFFFF",
              widthPct: 28,
            }),
            makeTableCell("Tipo / Foco", {
              bold: true,
              fill: ACCENT_HEX,
              color: "FFFFFF",
              widthPct: 18,
            }),
            makeTableCell("Justificativa diagnóstica", {
              bold: true,
              fill: ACCENT_HEX,
              color: "FFFFFF",
              widthPct: 38,
            }),
          ],
        }),
        ...unitLessons.map((l) => {
          const weekNum =
            Math.floor((l.lesson_number - 1) / lessonsPerWeek) + 1;
          return new TableRow({
            children: [
              makeTableCell(`${l.lesson_number} (${l.duration_min}m)`),
              makeTableCell(`S${weekNum}`),
              makeTableCell(l.title, { bold: true }),
              makeTableCell(
                `${LESSON_TYPE_LABELS[l.lesson_type]} · ${
                  EMPHASIS_LABELS[l.emphasis]
                }`
              ),
              makeTableCell(l.diagnostic_rationale || "—"),
            ],
          });
        }),
      ];

      children.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows,
        })
      );
    }
  });

  return createA4Document(children);
}

function appendQuestionsToDocx(
  children: (Paragraph | Table)[],
  questions: AssessmentQuestionRecord[],
  mode: "student" | "teacher"
) {
  questions.forEach((q, idx) => {
    children.push(
      new Paragraph({
        keepNext: true,
        spacing: { before: 160, after: 70 },
        children: [
          new TextRun({
            text: `${idx + 1}. `,
            bold: true,
            size: 21,
            color: INK_PRIMARY_HEX,
          }),
          new TextRun({
            text: formatMathForDocx(q.prompt),
            bold: true,
            size: 21,
            color: INK_PRIMARY_HEX,
          }),
          new TextRun({
            text: `  (${q.points} pt)`,
            size: 18,
            color: INK_MUTED_HEX,
          }),
        ],
      })
    );

    if (q.image_caption && !q.image_caption.startsWith("Sugestão de imagem:")) {
      children.push(makeBody(`[Figura: ${q.image_caption}]`));
    }

    if (q.question_type === "multiple_choice" && Array.isArray(q.options)) {
      q.options.forEach((opt, oIdx) => {
        const letter = String.fromCharCode(65 + oIdx);
        const isCorrect =
          mode === "teacher" && q.correct_option_index === oIdx;
        children.push(
          new Paragraph({
            indent: { left: 360 },
            spacing: { after: 45 },
            children: [
              new TextRun({
                text: `(${letter}) ${formatMathForDocx(opt.label)}${
                  isCorrect ? "  [CORRETA]" : ""
                }`,
                bold: isCorrect,
                size: 20,
                color: isCorrect ? ACCENT_HEX : INK_PRIMARY_HEX,
              }),
            ],
          })
        );
      });
    } else if (mode === "student") {
      for (let line = 0; line < 4; line++) {
        children.push(
          new Paragraph({
            spacing: { after: 140 },
            border: {
              bottom: {
                style: BorderStyle.SINGLE,
                size: 4,
                color: BORDER_HEX,
              },
            },
            children: [new TextRun({ text: " ", size: 20 })],
          })
        );
      }
    }
  });

  if (mode === "teacher" && questions.length > 0) {
    children.push(new Paragraph({ children: [new PageBreak()] }));
    children.push(
      makeSectionHeading("Gabarito e Critérios de Correção (Professor)")
    );

    const summaryRows = [
      new TableRow({
        tableHeader: true,
        children: [
          makeTableCell("Nº", {
            bold: true,
            fill: ACCENT_HEX,
            color: "FFFFFF",
            widthPct: 8,
          }),
          makeTableCell("Tipo", {
            bold: true,
            fill: ACCENT_HEX,
            color: "FFFFFF",
            widthPct: 16,
          }),
          makeTableCell("Resposta / Gabarito", {
            bold: true,
            fill: ACCENT_HEX,
            color: "FFFFFF",
            widthPct: 38,
          }),
          makeTableCell("Critérios / Observações", {
            bold: true,
            fill: ACCENT_HEX,
            color: "FFFFFF",
            widthPct: 38,
          }),
        ],
      }),
      ...questions.map((q, idx) => {
        const isMcq = q.question_type === "multiple_choice";
        let answerText = q.expected_answer || "—";
        let criteriaText = "";

        if (isMcq && Array.isArray(q.options)) {
          const correctIdx = q.correct_option_index ?? 0;
          const letter = String.fromCharCode(65 + correctIdx);
          const correctLabel = q.options[correctIdx]?.label || "";
          answerText = `(${letter}) ${correctLabel}`;
          criteriaText = q.options
            .map((o, i) =>
              o.distractorRationale
                ? `${String.fromCharCode(65 + i)}: ${o.distractorRationale}`
                : ""
            )
            .filter(Boolean)
            .join(" | ");
        } else if (q.rubric) {
          criteriaText = `Completo (85-100): ${q.rubric.excellent} | Parcial (40-84): ${q.rubric.partial} | Insuficiente (0-39): ${q.rubric.insufficient}`;
        }

        return new TableRow({
          children: [
            makeTableCell(String(idx + 1), { bold: true }),
            makeTableCell(isMcq ? "Objetiva" : "Dissertativa"),
            makeTableCell(answerText),
            makeTableCell(criteriaText || "—"),
          ],
        });
      }),
    ];

    children.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: summaryRows,
      })
    );
  }
}

export async function buildAssessmentDocxBuffer(params: {
  assessment: Pick<
    AssessmentRecord,
    "title" | "instructions" | "assessment_type" | "share_code"
  >;
  classTitle: string;
  subject: string;
  questions: AssessmentQuestionRecord[];
  mode: "student" | "teacher";
  institutionalHeader?: InstitutionalHeaderData | null;
}): Promise<Buffer> {
  const { assessment, classTitle, subject, questions, mode } = params;

  const children: (Paragraph | Table)[] = [];
  appendInstitutionalHeader(children, params.institutionalHeader);
  children.push(
    makeSubtitle(
      `${subject} · ${classTitle} · ${
        ASSESSMENT_TYPE_LABELS[assessment.assessment_type]
      }`
    ),
    makeTitle(assessment.title),
    makeSubtitle(
      mode === "teacher"
        ? `Versão do Professor (com Gabarito e Critérios) · Código: ${assessment.share_code}`
        : `Versão do Aluno · Código online: ${assessment.share_code}`
    )
  );

  if (mode === "student") {
    children.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [
          new TableRow({
            children: [
              makeTableCell("Nome completo:", { bold: true, widthPct: 65 }),
              makeTableCell("Data: ____/____/______", {
                bold: true,
                widthPct: 35,
              }),
            ],
          }),
        ],
      })
    );
  }

  if (assessment.instructions) {
    children.push(
      new Paragraph({
        spacing: { before: 140, after: 140 },
        children: [
          new TextRun({
            text: formatMathForDocx(assessment.instructions),
            italics: true,
            size: 20,
            color: INK_MUTED_HEX,
          }),
        ],
      })
    );
  }

  appendQuestionsToDocx(children, questions, mode);

  return createA4Document(children);
}
