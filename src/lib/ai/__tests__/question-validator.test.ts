import { describe, expect, it } from "vitest";
import {
  auditAssessmentQuestions,
  normalizeComparableOption,
} from "../question-validator";
import { normalizeSingleQuestion } from "../schemas";

describe("question-validator anti-hallucination checks", () => {
  it("normalizes equivalent numeric options such as 0,5, 1/2, \\frac{1}{2}, and 50%", () => {
    expect(normalizeComparableOption("0,5")).toBe("num:0.500000");
    expect(normalizeComparableOption("1/2")).toBe("num:0.500000");
    expect(normalizeComparableOption("$\\frac{1}{2}$")).toBe("num:0.500000");
    expect(normalizeComparableOption("50%")).toBe("num:0.500000");
    expect(normalizeComparableOption("-3,5")).toBe("num:-3.500000");
    expect(normalizeComparableOption("-\\frac{7}{2}")).toBe("num:-3.500000");
  });

  it("flags duplicate or equivalent options, lazy catch-alls, and leaked answer markers", () => {
    const qBadEquiv = normalizeSingleQuestion({
      topicIndex: 0,
      questionType: "multiple_choice",
      bloomLevel: "apply",
      prompt: "Calcule o resultado da expressão numérica 1/2 + 0.",
      verificationSteps: "1/2 = 0,5",
      options: [
        { label: "$\\frac{1}{2}$", distractorRationale: "Correta" },
        { label: "0,5", distractorRationale: "Equivalente acidental!" },
        { label: "1", distractorRationale: "Erro comum" },
        { label: "Nenhuma das anteriores", distractorRationale: "Preguiçosa" },
      ],
      correctOptionIndex: 0,
      expectedAnswer: null,
      rubric: null,
      suggestedImageQuery: null,
      points: 1,
    });

    const issues = auditAssessmentQuestions([qBadEquiv]);
    expect(issues.length).toBeGreaterThanOrEqual(2);
    expect(issues.some((i) => i.reason.includes("duplicadas ou equivalentes"))).toBe(
      true
    );
    expect(issues.some((i) => i.reason.includes("genérica proibida"))).toBe(true);
  });

  it("passes valid, unambiguous multiple-choice and open-ended questions", () => {
    const validMcq = normalizeSingleQuestion({
      topicIndex: 0,
      questionType: "multiple_choice",
      bloomLevel: "apply",
      prompt: "Em uma receita são usados 3/4 de xícara de leite. Dobrando a receita, quantas xícaras serão usadas?",
      verificationSteps: "2 * (3/4) = 6/4 = 3/2 = 1,5 xícara.",
      options: [
        { label: "1,5 xícara", distractorRationale: "Correta" },
        { label: "3/8 de xícara", distractorRationale: "Dividiu por 2" },
        { label: "6/8 de xícara", distractorRationale: "Multiplicou numerador e denominador" },
        { label: "2,25 xícaras", distractorRationale: "Somou 1,5 + 0,75" },
      ],
      correctOptionIndex: 0,
      expectedAnswer: null,
      rubric: null,
      suggestedImageQuery: null,
      points: 1,
    });

    const validOpen = normalizeSingleQuestion({
      topicIndex: 0,
      questionType: "open_ended",
      bloomLevel: "analyze",
      prompt: "Explique por que ao multiplicar duas frações próprias positivas o produto fica menor que os fatores.",
      verificationSteps: "Tomar parte de uma parte menor que 1 reduz o total.",
      options: null,
      correctOptionIndex: null,
      expectedAnswer: "Porque estamos calculando uma fração de um número já menor que 1.",
      rubric: {
        excellent: "Justifica conceitualmente com exemplo numérico.",
        partial: "Dá apenas exemplo sem explicar o motivo.",
        insufficient: "Afirma que o resultado sempre aumenta.",
        commonMisconceptions: ["Achar que multiplicação sempre aumenta o valor"],
      },
      suggestedImageQuery: null,
      points: 2,
    });

    expect(auditAssessmentQuestions([validMcq, validOpen])).toEqual([]);
  });
});
