"use client";

import { useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Check,
  Copy,
  Eraser,
  Sparkles,
  Trash2,
  Undo2,
} from "lucide-react";
import { MathText } from "@/components/ui/math-text";
import { QuestionImagePicker } from "@/components/ui/question-image-picker";
import { fetchAiWithRetry } from "@/lib/ai/fetch-with-retry";
import { BLOOM_LABELS } from "@/lib/utils";
import type {
  AssessmentQuestionRecord,
  BloomLevel,
  QuestionType,
  TopicRecord,
} from "@/types/domain";

interface QuestionEditorCardProps {
  question: AssessmentQuestionRecord;
  index: number;
  totalCount: number;
  topics: TopicRecord[];
  subject: string;
  educationLevel?: string | null;
  onUpdate: (patch: Partial<AssessmentQuestionRecord>) => void;
  onMove: (direction: -1 | 1) => void;
  onDuplicate: () => void;
  onRemove: () => void;
  onBeforeReplace?: (label: string) => void;
  onError?: (message: string) => void;
}

function cloneQuestionSnapshot(
  q: AssessmentQuestionRecord
): AssessmentQuestionRecord {
  return {
    ...q,
    options: q.options ? q.options.map((o) => ({ ...o })) : null,
    rubric: q.rubric
      ? {
          ...q.rubric,
          commonMisconceptions: [...(q.rubric.commonMisconceptions || [])],
        }
      : null,
  };
}

export function QuestionEditorCard({
  question: q,
  index,
  totalCount,
  topics,
  subject,
  educationLevel,
  onUpdate,
  onMove,
  onDuplicate,
  onRemove,
  onBeforeReplace,
  onError,
}: QuestionEditorCardProps) {
  const [aiOpen, setAiOpen] = useState(false);
  const [aiInstruction, setAiInstruction] = useState("");
  const [regenerating, setRegenerating] = useState(false);
  const [cardUndoSnapshot, setCardUndoSnapshot] =
    useState<AssessmentQuestionRecord | null>(null);

  const matchedTopic = q.topic_id
    ? topics.find((t) => t.id === q.topic_id) || null
    : null;

  function handleUndoCard() {
    if (!cardUndoSnapshot) return;
    onUpdate(cloneQuestionSnapshot(cardUndoSnapshot));
    setCardUndoSnapshot(null);
  }

  function handleSwitchType(nextType: QuestionType) {
    if (nextType === q.question_type) return;
    setCardUndoSnapshot(cloneQuestionSnapshot(q));
    onBeforeReplace?.("Tipo da questão alterado");
    if (nextType === "multiple_choice") {
      onUpdate({
        question_type: "multiple_choice",
        options:
          Array.isArray(q.options) && q.options.length > 0
            ? q.options
            : [
                { label: "Alternativa A" },
                { label: "Alternativa B" },
                { label: "Alternativa C" },
                { label: "Alternativa D" },
              ],
        correct_option_index: q.correct_option_index ?? 0,
      });
    } else {
      onUpdate({
        question_type: "open_ended",
        expected_answer: q.expected_answer || "Resposta esperada.",
        rubric: q.rubric || {
          excellent: "Responde completamente e justifica corretamente.",
          partial: "Apresenta a ideia principal com lacuna pontual.",
          insufficient: "Não resolve ou apresenta erro conceitual central.",
          commonMisconceptions: [],
        },
      });
    }
  }

  function handleResetForManualRewrite() {
    setCardUndoSnapshot(cloneQuestionSnapshot(q));
    onBeforeReplace?.(`Questão ${index + 1} limpa para edição manual`);
    if (q.question_type === "multiple_choice") {
      onUpdate({
        prompt: "",
        options: [
          { label: "" },
          { label: "" },
          { label: "" },
          { label: "" },
        ],
        correct_option_index: 0,
      });
    } else {
      onUpdate({
        prompt: "",
        expected_answer: "",
      });
    }
  }

  async function handleRegenerateWithAI() {
    setRegenerating(true);
    try {
      const { ok, data } = await fetchAiWithRetry<{
        question?: {
          questionType: QuestionType;
          bloomLevel: BloomLevel;
          prompt: string;
          options: { label: string; distractorRationale: string }[] | null;
          correctOptionIndex: number | null;
          expectedAnswer: string | null;
          rubric: {
            excellent: string;
            partial: string;
            insufficient: string;
            commonMisconceptions: string[];
          } | null;
          suggestedImageQuery: string | null;
          points: number;
        };
      }>({
        url: "/api/ai/regenerate-question",
        body: {
          subject,
          educationLevel: educationLevel || null,
          topicTitle: matchedTopic?.title || null,
          topicDescription: matchedTopic?.description || null,
          questionType: q.question_type,
          bloomLevel: q.bloom_level,
          currentPrompt: q.prompt || "Questão anterior",
          instruction: aiInstruction.trim() || null,
          points: Number(q.points) || 1,
        },
      });

      if (!ok || !data.question) {
        onError?.(
          data.error || "Não foi possível refazer a questão agora."
        );
        return;
      }

      const nextQ = data.question;
      setCardUndoSnapshot(cloneQuestionSnapshot(q));
      onBeforeReplace?.(`Questão ${index + 1} refeita com IA`);
      onUpdate({
        question_type: nextQ.questionType,
        bloom_level: nextQ.bloomLevel,
        prompt: nextQ.prompt,
        options: nextQ.options,
        correct_option_index: nextQ.correctOptionIndex,
        expected_answer: nextQ.expectedAnswer,
        rubric: nextQ.rubric,
        image_caption:
          !q.image_url && nextQ.suggestedImageQuery
            ? `Sugestão de imagem: ${nextQ.suggestedImageQuery}`
            : q.image_caption,
      });
      setAiInstruction("");
      setAiOpen(false);
    } finally {
      setRegenerating(false);
    }
  }

  return (
    <div className="rounded-xl border border-[var(--hairline)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-3">
      {/* Header Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono-num text-xs font-medium text-[var(--ink-primary)]">
            Questão {index + 1}
          </span>
          <select
            aria-label="Tópico vinculado"
            value={q.topic_id || ""}
            onChange={(e) => onUpdate({ topic_id: e.target.value || null })}
            className="rounded-md border border-[var(--hairline)] bg-[var(--bg-card)] px-2 py-1 text-xs"
          >
            <option value="">Sem tópico específico</option>
            {topics.map((t) => (
              <option key={t.id} value={t.id}>
                {t.title}
              </option>
            ))}
          </select>
          <select
            aria-label="Tipo da questão"
            value={q.question_type}
            onChange={(e) => handleSwitchType(e.target.value as QuestionType)}
            className="rounded-md border border-[var(--hairline)] bg-[var(--bg-card)] px-2 py-1 text-xs"
          >
            <option value="multiple_choice">Objetiva</option>
            <option value="open_ended">Dissertativa</option>
          </select>
          <select
            aria-label="Nível cognitivo"
            value={q.bloom_level}
            onChange={(e) =>
              onUpdate({ bloom_level: e.target.value as BloomLevel })
            }
            className="rounded-md border border-[var(--hairline)] bg-[var(--bg-card)] px-2 py-1 text-xs"
          >
            {(Object.keys(BLOOM_LABELS) as BloomLevel[]).map((b) => (
              <option key={b} value={b}>
                {BLOOM_LABELS[b]}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <label className="flex items-center gap-1 text-xs text-[var(--ink-muted)] mr-1">
            Peso:
            <input
              type="number"
              step="0.5"
              min="0.5"
              max="10"
              value={q.points}
              onChange={(e) =>
                onUpdate({ points: Number(e.target.value) || 1 })
              }
              className="w-14 rounded border border-[var(--hairline)] bg-[var(--bg-card)] px-1.5 py-0.5 font-mono-num text-xs text-[var(--ink-primary)]"
            />
          </label>
          <button
            type="button"
            onClick={() => onUpdate({ manual_grading: !q.manual_grading })}
            aria-pressed={Boolean(q.manual_grading)}
            title={
              q.manual_grading
                ? "Esta questão ficará aguardando sua nota manual (sem nota automática da IA)"
                : "Correção automática ativada. Clique se quiser corrigir apenas esta questão manualmente"
            }
            className={`inline-flex h-7 items-center gap-1 rounded border px-2 text-[11px] font-medium transition-colors ${
              q.manual_grading
                ? "border-[var(--mastery-developing)] bg-[var(--mastery-developing)] text-white"
                : "border-[var(--hairline)] bg-[var(--bg-card)] text-[var(--ink-secondary)] hover:bg-[var(--bg-raised)]"
            }`}
          >
            {q.manual_grading ? (
              <Check className="h-3 w-3" strokeWidth={2} />
            ) : null}
            <span>{q.manual_grading ? "Manual" : "Auto"}</span>
          </button>
          <button
            type="button"
            disabled={index === 0}
            onClick={() => onMove(-1)}
            title="Mover para cima"
            aria-label="Mover questão para cima"
            className="inline-flex h-7 w-7 items-center justify-center rounded border border-[var(--hairline)] text-[var(--ink-muted)] hover:bg-[var(--bg-raised)] disabled:opacity-40"
          >
            <ArrowUp className="h-3.5 w-3.5" strokeWidth={1.5} />
          </button>
          <button
            type="button"
            disabled={index >= totalCount - 1}
            onClick={() => onMove(1)}
            title="Mover para baixo"
            aria-label="Mover questão para baixo"
            className="inline-flex h-7 w-7 items-center justify-center rounded border border-[var(--hairline)] text-[var(--ink-muted)] hover:bg-[var(--bg-raised)] disabled:opacity-40"
          >
            <ArrowDown className="h-3.5 w-3.5" strokeWidth={1.5} />
          </button>
          <button
            type="button"
            onClick={onDuplicate}
            title="Duplicar questão"
            aria-label="Duplicar questão"
            className="inline-flex h-7 w-7 items-center justify-center rounded border border-[var(--hairline)] text-[var(--ink-muted)] hover:bg-[var(--bg-raised)]"
          >
            <Copy className="h-3.5 w-3.5" strokeWidth={1.5} />
          </button>
          <button
            type="button"
            onClick={handleResetForManualRewrite}
            title="Limpar campos para refazer na mão"
            aria-label="Limpar questão para refazer manualmente"
            className="inline-flex h-7 items-center gap-1 rounded border border-[var(--hairline)] px-2 text-[11px] font-medium text-[var(--ink-secondary)] hover:bg-[var(--bg-raised)]"
          >
            <Eraser className="h-3 w-3" strokeWidth={1.5} />
            <span>Na mão</span>
          </button>
          {cardUndoSnapshot ? (
            <button
              type="button"
              onClick={handleUndoCard}
              title="Voltar à versão anterior desta questão (Desfazer)"
              aria-label="Desfazer alteração nesta questão"
              className="inline-flex h-7 items-center gap-1 rounded border border-amber-500/40 bg-amber-50 px-2 text-[11px] font-medium text-amber-800 hover:bg-amber-100"
            >
              <Undo2 className="h-3 w-3" strokeWidth={1.75} />
              <span>Desfazer</span>
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => setAiOpen((v) => !v)}
            title="Gerar nova versão desta questão com IA"
            className="inline-flex h-7 items-center gap-1 rounded border border-[var(--accent)]/40 bg-[var(--accent-soft)] px-2 text-[11px] font-medium text-[var(--accent)] hover:opacity-90"
          >
            <Sparkles className="h-3 w-3" strokeWidth={1.5} />
            <span>Refazer com IA</span>
          </button>
          <button
            type="button"
            aria-label="Remover questão"
            title="Remover questão"
            onClick={onRemove}
            className="inline-flex h-7 w-7 items-center justify-center rounded border border-[var(--hairline)] text-[var(--mastery-critical)] hover:bg-[var(--mastery-critical-soft)]"
          >
            <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
          </button>
        </div>
      </div>

      {/* Inline AI Regenerate Panel */}
      {aiOpen ? (
        <div className="flex flex-col gap-2 rounded-lg border border-[var(--accent)]/30 bg-[var(--accent-soft)] p-2.5 sm:flex-row sm:items-center">
          <input
            type="text"
            value={aiInstruction}
            onChange={(e) => setAiInstruction(e.target.value)}
            placeholder="Como quer refazer? (opcional: ex. troque os números, deixe mais prática, use contexto do cotidiano)"
            className="ps-input flex-1 bg-white py-1.5 text-xs"
          />
          <button
            type="button"
            disabled={regenerating}
            onClick={handleRegenerateWithAI}
            className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 text-xs font-medium text-white hover:bg-[var(--accent-hover)] disabled:opacity-60"
          >
            <Sparkles className="h-3.5 w-3.5" strokeWidth={1.5} />
            <span>{regenerating ? "Refazendo..." : "Gerar outra questão"}</span>
          </button>
        </div>
      ) : null}

      {/* Prompt + Math Preview */}
      <textarea
        rows={2}
        value={q.prompt}
        onChange={(e) => onUpdate({ prompt: e.target.value })}
        placeholder="Digite o enunciado da questão (ex.: Resolva $\\frac{1}{2} + \\frac{3}{4}$)"
        className="ps-input text-sm"
      />
      {q.prompt.trim() ? (
        <div className="rounded-md bg-[var(--bg-page)] px-3 py-1.5 text-xs text-[var(--ink-secondary)]">
          <span className="font-medium text-[var(--ink-muted)] mr-1.5">
            Visualização:
          </span>
          <MathText text={q.prompt} />
        </div>
      ) : null}

      <QuestionImagePicker
        imageUrl={q.image_url}
        imageCaption={q.image_caption}
        onChange={(patch) =>
          onUpdate({
            image_url: patch.imageUrl,
            image_caption: patch.imageCaption,
          })
        }
      />

      {q.question_type === "multiple_choice" && Array.isArray(q.options) ? (
        <div className="space-y-2">
          {q.options.map((opt, optIdx) => {
            const isCorrect = q.correct_option_index === optIdx;
            return (
              <div key={optIdx} className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => onUpdate({ correct_option_index: optIdx })}
                  className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border font-mono-num text-xs font-medium ${
                    isCorrect
                      ? "border-[var(--mastery-proficient)] bg-[var(--mastery-proficient)] text-white"
                      : "border-[var(--hairline)] bg-[var(--bg-card)] text-[var(--ink-muted)]"
                  }`}
                  title="Marcar como correta"
                >
                  {isCorrect ? (
                    <Check className="h-3.5 w-3.5" strokeWidth={2} />
                  ) : (
                    String.fromCharCode(65 + optIdx)
                  )}
                </button>
                <input
                  type="text"
                  value={opt.label}
                  placeholder={`Alternativa ${String.fromCharCode(65 + optIdx)}`}
                  onChange={(e) => {
                    const nextOpts = [...(q.options || [])];
                    nextOpts[optIdx] = {
                      ...nextOpts[optIdx],
                      label: e.target.value,
                    };
                    onUpdate({ options: nextOpts });
                  }}
                  className="ps-input flex-1 py-1.5 text-sm"
                />
              </div>
            );
          })}
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          <div>
            <label className="block text-xs text-[var(--ink-muted)]">
              Resposta esperada (gabarito)
            </label>
            <textarea
              rows={2}
              value={q.expected_answer || ""}
              onChange={(e) => onUpdate({ expected_answer: e.target.value })}
              className="ps-input mt-1 text-xs"
            />
          </div>
          <div>
            <label className="block text-xs text-[var(--ink-muted)]">
              Critério nota máxima
            </label>
            <textarea
              rows={2}
              value={q.rubric?.excellent || ""}
              onChange={(e) =>
                onUpdate({
                  rubric: {
                    excellent: e.target.value,
                    partial: q.rubric?.partial || "",
                    insufficient: q.rubric?.insufficient || "",
                    commonMisconceptions: q.rubric?.commonMisconceptions || [],
                  },
                })
              }
              className="ps-input mt-1 text-xs"
            />
          </div>
        </div>
      )}
    </div>
  );
}
