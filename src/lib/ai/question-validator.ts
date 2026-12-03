import type { NormalizedAssessmentQuestion } from "./schemas";

export interface QuestionAuditIssue {
  questionIndex: number;
  reason: string;
}

const UNICODE_FRACTIONS: Record<string, number> = {
  "½": 0.5,
  "⅓": 1 / 3,
  "⅔": 2 / 3,
  "¼": 0.25,
  "¾": 0.75,
  "⅕": 0.2,
  "⅖": 0.4,
  "⅗": 0.6,
  "⅘": 0.8,
  "⅙": 1 / 6,
  "⅚": 5 / 6,
  "⅛": 0.125,
  "⅜": 0.375,
  "⅝": 0.625,
  "⅞": 0.875,
};

/**
 * Converte valores numéricos simples (decimais PT-BR, frações `\frac{a}{b}`,
 * porcentagens e inteiros) em forma canônica para detectar alternativas equivalentes
 * disfarçadas (ex.: `0,5` vs `\frac{1}{2}` vs `50%`).
 */
export function normalizeComparableOption(rawLabel: string): string {
  const cleaned = rawLabel
    .trim()
    .replace(/^[A-Da-d]\)\s*/, "")
    .replace(/\$/g, "")
    .replace(/\\(?:text|mathrm)\s*\{([^{}]*)\}/g, "$1")
    .replace(/(\d)\{,\}(\d)/g, "$1,$2")
    .replace(/\s+/g, " ")
    .trim();

  if (cleaned.length === 1 && cleaned in UNICODE_FRACTIONS) {
    return `num:${UNICODE_FRACTIONS[cleaned].toFixed(6)}`;
  }

  // Fração LaTeX pura ou numérica simples opcionalmente seguida de nada
  const latexFracMatch = cleaned.match(
    /^([+-])?\s*\\(?:d|t)?frac\{\s*([+-]?\d+(?:[.,]\d+)?)\s*\}\{\s*(\d+(?:[.,]\d+)?)\s*\}$/
  );
  if (latexFracMatch) {
    const sign = latexFracMatch[1] === "-" ? -1 : 1;
    const num = Number(latexFracMatch[2].replace(",", "."));
    const den = Number(latexFracMatch[3].replace(",", "."));
    if (Number.isFinite(num) && Number.isFinite(den) && den !== 0) {
      return `num:${((sign * num) / den).toFixed(6)}`;
    }
  }

  const slashFracMatch = cleaned.match(
    /^([+-]?\d+(?:[.,]\d+)?)\s*\/\s*(\d+(?:[.,]\d+)?)$/
  );
  if (slashFracMatch) {
    const num = Number(slashFracMatch[1].replace(",", "."));
    const den = Number(slashFracMatch[2].replace(",", "."));
    if (Number.isFinite(num) && Number.isFinite(den) && den !== 0) {
      return `num:${(num / den).toFixed(6)}`;
    }
  }

  const pctMatch = cleaned.match(/^([+-]?\d+(?:[.,]\d+)?)\s*%$/);
  if (pctMatch) {
    const val = Number(pctMatch[1].replace(",", "."));
    if (Number.isFinite(val)) {
      return `num:${(val / 100).toFixed(6)}`;
    }
  }

  // Número puro (ex.: `-3,5`, `1.000,00`, `42`)
  const plainNumberMatch = cleaned.match(
    /^([+-]?(?:\d{1,3}(?:\.\d{3})+|\d+)(?:,\d+)?|[+-]?\d+\.\d+)$/
  );
  if (plainNumberMatch) {
    const token = plainNumberMatch[1];
    const normalizedNum = token.includes(",")
      ? token.replace(/\./g, "").replace(",", ".")
      : token;
    const val = Number(normalizedNum);
    if (Number.isFinite(val)) {
      return `num:${val.toFixed(6)}`;
    }
  }

  return `txt:${cleaned.toLowerCase()}`;
}

const LAZY_OPTION_REGEX =
  /^(todas as anteriores|nenhuma das anteriores|todas est[aã]o corretas|nenhuma est[aã]o? correta|alternativa [a-d])$/i;

const LEAKED_ANSWER_REGEX =
  /(\[correta\]|\(correta\)|gabarito:|resposta correta:)/i;

/**
 * Auditoria determinística em memória (< 1ms) para impedir que questões vazias,
 * com alternativas repetidas/equivalentes, gabarito fora do índice ou respostas
 * vazadas cheguem ao banco de dados.
 */
export function auditAssessmentQuestions(
  questions: NormalizedAssessmentQuestion[]
): QuestionAuditIssue[] {
  const issues: QuestionAuditIssue[] = [];

  questions.forEach((q, idx) => {
    const promptTrimmed = (q.prompt || "").trim();
    if (promptTrimmed.length < 12) {
      issues.push({
        questionIndex: idx,
        reason: "Enunciado curto ou vazio demais.",
      });
      return;
    }

    if (LEAKED_ANSWER_REGEX.test(promptTrimmed)) {
      issues.push({
        questionIndex: idx,
        reason: "O enunciado vaza marcação de resposta/gabarito.",
      });
    }

    if (q.questionType === "multiple_choice") {
      if (!Array.isArray(q.options) || q.options.length < 4) {
        issues.push({
          questionIndex: idx,
          reason: "Questão objetiva sem 4 alternativas completas.",
        });
        return;
      }

      if (
        typeof q.correctOptionIndex !== "number" ||
        q.correctOptionIndex < 0 ||
        q.correctOptionIndex >= q.options.length
      ) {
        issues.push({
          questionIndex: idx,
          reason: "Índice da alternativa correta fora do intervalo.",
        });
      }

      const seen = new Map<string, number>();
      q.options.forEach((opt, optIdx) => {
        const label = (opt.label || "").trim();
        if (!label) {
          issues.push({
            questionIndex: idx,
            reason: `Alternativa ${String.fromCharCode(65 + optIdx)} está vazia.`,
          });
          return;
        }
        if (LAZY_OPTION_REGEX.test(label)) {
          issues.push({
            questionIndex: idx,
            reason: `Alternativa ${String.fromCharCode(
              65 + optIdx
            )} usa opção genérica proibida ("${label}").`,
          });
        }
        if (LEAKED_ANSWER_REGEX.test(label)) {
          issues.push({
            questionIndex: idx,
            reason: `Alternativa ${String.fromCharCode(
              65 + optIdx
            )} contém marcação de gabarito no texto.`,
          });
        }

        const key = normalizeComparableOption(label);
        const firstIdx = seen.get(key);
        if (firstIdx !== undefined) {
          issues.push({
            questionIndex: idx,
            reason: `Alternativas ${String.fromCharCode(
              65 + firstIdx
            )} e ${String.fromCharCode(
              65 + optIdx
            )} são duplicadas ou equivalentes ("${q.options![firstIdx].label}" e "${label}").`,
          });
        } else {
          seen.set(key, optIdx);
        }
      });
    } else {
      if (!q.expectedAnswer || q.expectedAnswer.trim().length < 3) {
        issues.push({
          questionIndex: idx,
          reason: "Questão dissertativa sem resposta esperada objetiva.",
        });
      }
    }
  });

  return issues;
}
