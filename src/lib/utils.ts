import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import type {
  AssessmentType,
  BloomLevel,
  ClassStatus,
  LessonEmphasis,
  LessonStatus,
  LessonType,
  MasteryBand,
  TopicCategory,
} from "@/types/domain";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export const CATEGORY_LABELS: Record<TopicCategory, string> = {
  prerequisite: "Pré-requisito",
  core: "Conteúdo central",
  complementary: "Complementar",
};

export const BLOOM_LABELS: Record<BloomLevel, string> = {
  remember: "Lembrar",
  understand: "Compreender",
  apply: "Aplicar",
  analyze: "Analisar",
  evaluate: "Avaliar",
  create: "Criar",
};

export const ASSESSMENT_TYPE_LABELS: Record<AssessmentType, string> = {
  diagnostic: "Diagnóstico",
  homework: "Tarefa",
  exam: "Prova",
  review: "Revisão",
};

export const LESSON_TYPE_LABELS: Record<LessonType, string> = {
  leveling: "Nivelamento",
  core: "Aula regular",
  review: "Revisão espaçada",
  assessment: "Avaliação",
};

export const EMPHASIS_LABELS: Record<LessonEmphasis, string> = {
  high: "Ênfase alta",
  normal: "Ênfase padrão",
  condensed: "Enxuta",
};

export const LESSON_STATUS_LABELS: Record<LessonStatus, string> = {
  planned: "No roteiro",
  detailed: "Detalhada",
  taught: "Ministrada",
};

export const CLASS_STATUS_LABELS: Record<ClassStatus, string> = {
  draft: "Rascunho",
  diagnostic_open: "Diagnóstico aberto",
  roadmap_ready: "Roadmap pronto",
  active: "Em andamento",
  archived: "Arquivada",
};

export const MASTERY_BAND_LABELS: Record<MasteryBand | "unmeasured", string> = {
  critical: "Lacuna crítica",
  developing: "Em desenvolvimento",
  proficient: "Consolidado",
  unmeasured: "Sem medições",
};

export function formatPct(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return "—";
  }
  return `${Math.round(value)}%`;
}

export function formatDateBR(iso: string | null | undefined): string {
  if (!iso) return "—";
  try {
    return new Intl.DateTimeFormat("pt-BR", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    }).format(new Date(iso));
  } catch {
    return "—";
  }
}

export function downloadTextFile(
  filename: string,
  content: string,
  mimeType = "text/markdown;charset=utf-8"
) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}
