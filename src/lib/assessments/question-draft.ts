import type { AssessmentQuestionRecord } from "@/types/domain";

export function createBlankQuestion(params: {
  assessmentId: string;
  topicId: string | null;
  orderIndex: number;
  questionType: "multiple_choice" | "open_ended";
}): AssessmentQuestionRecord {
  const isMcq = params.questionType === "multiple_choice";
  return {
    id: crypto.randomUUID(),
    assessment_id: params.assessmentId,
    topic_id: params.topicId,
    order_index: params.orderIndex,
    question_type: params.questionType,
    bloom_level: "understand",
    prompt: "Nova questão",
    options: isMcq
      ? [
          { label: "Alternativa A" },
          { label: "Alternativa B" },
          { label: "Alternativa C" },
          { label: "Alternativa D" },
        ]
      : null,
    correct_option_index: isMcq ? 0 : null,
    expected_answer: !isMcq ? "Resposta esperada" : null,
    rubric: !isMcq
      ? {
          excellent: "Resposta completa e justificada",
          partial: "Ideia central correta com omissão parcial",
          insufficient: "Não demonstra compreensão do conceito",
          commonMisconceptions: [],
        }
      : null,
    points: 1,
    image_url: null,
    image_caption: null,
    manual_grading: false,
    created_at: new Date().toISOString(),
  };
}

export function duplicateQuestionInList(
  list: AssessmentQuestionRecord[],
  id: string
): AssessmentQuestionRecord[] {
  const idx = list.findIndex((q) => q.id === id);
  if (idx === -1) return list;
  const source = list[idx];
  const copy: AssessmentQuestionRecord = {
    ...source,
    id: crypto.randomUUID(),
    options: source.options ? source.options.map((o) => ({ ...o })) : null,
    rubric: source.rubric
      ? {
          ...source.rubric,
          commonMisconceptions: [...(source.rubric.commonMisconceptions || [])],
        }
      : null,
    created_at: new Date().toISOString(),
  };
  const next = [...list];
  next.splice(idx + 1, 0, copy);
  return next;
}

export function moveQuestionInList(
  list: AssessmentQuestionRecord[],
  id: string,
  direction: -1 | 1
): AssessmentQuestionRecord[] {
  const idx = list.findIndex((q) => q.id === id);
  const target = idx + direction;
  if (idx === -1 || target < 0 || target >= list.length) return list;
  const next = [...list];
  const [item] = next.splice(idx, 1);
  next.splice(target, 0, item);
  return next;
}
