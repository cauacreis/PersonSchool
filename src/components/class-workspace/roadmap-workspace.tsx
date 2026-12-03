"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowDown,
  ArrowUp,
  Check,
  Copy,
  Download,
  FileText,
  Layers,
  Plus,
  Printer,
  RotateCcw,
  Save,
  Trash2,
  Undo2,
} from "lucide-react";
import { SelectablePill } from "@/components/ui/mastery-margin";
import { ModalDialog } from "@/components/ui/modal-dialog";
import { FriendlyErrorAlert } from "@/components/ui/friendly-error-alert";
import { MathText } from "@/components/ui/math-text";
import { fetchAiWithRetry } from "@/lib/ai/fetch-with-retry";
import { useCtrlZ } from "@/lib/hooks/use-ctrl-z";
import {
  downloadTextFile,
  EMPHASIS_LABELS,
  LESSON_STATUS_LABELS,
  LESSON_TYPE_LABELS,
  formatPct,
} from "@/lib/utils";
import type {
  AssessmentRecord,
  ClassRecord,
  LessonEmphasis,
  LessonPlanContent,
  LessonRecord,
  LessonStatus,
  LessonType,
  MasteryReport,
  RoadmapUnitRecord,
  TopicRecord,
} from "@/types/domain";

interface RoadmapWorkspaceProps {
  classRecord: ClassRecord;
  topics: TopicRecord[];
  initialUnits: RoadmapUnitRecord[];
  initialLessons: LessonRecord[];
  assessments: AssessmentRecord[];
  mastery: MasteryReport;
}

function emphasisToBand(emphasis: LessonEmphasis) {
  if (emphasis === "high") return "critical";
  if (emphasis === "condensed") return "proficient";
  return "developing";
}

function buildFallbackSiapText(
  lesson: LessonRecord,
  unitTitle: string,
  topics: TopicRecord[]
): string {
  const topicMap = new Map(topics.map((t) => [t.id, t]));
  const linkedTopics = lesson.topic_ids
    .map((id) => topicMap.get(id))
    .filter((t): t is TopicRecord => Boolean(t));
  const bnccList = linkedTopics
    .map((t) => t.bncc_code)
    .filter((c): c is string => Boolean(c));
  const topicNames = linkedTopics.map((t) => t.title).join(", ");
  const practical = lesson.plan_content?.practicalFocus
    ? ` Atividade prática aplicada: ${lesson.plan_content.practicalFocus}`
    : "";
  const bnccPart =
    bnccList.length > 0 ? ` Habilidades BNCC: ${bnccList.join(", ")}.` : "";

  return `Aula ${lesson.lesson_number} (${unitTitle}) — ${lesson.title}. Conteúdos trabalhados: ${
    topicNames || lesson.title
  }.${bnccPart} Metodologia: exposição dialogada com registro no quadro, resolução guiada de exemplos e prática orientada em sala.${practical} Verificação da aprendizagem por meio de exercícios e acompanhamento diagnóstico contínuo.`;
}

function buildPeriodSiapText(
  classRecord: ClassRecord,
  units: RoadmapUnitRecord[],
  lessons: LessonRecord[],
  topics: TopicRecord[]
): string {
  const topicMap = new Map(topics.map((t) => [t.id, t]));
  const lines = [
    `Registro Pedagógico (${classRecord.subject} — ${classRecord.title}):`,
    "",
  ];
  for (const unit of units) {
    const unitLessons = lessons.filter((l) => l.unit_id === unit.id);
    const bnccs = [
      ...new Set(
        unitLessons.flatMap((l) =>
          l.topic_ids
            .map((id) => topicMap.get(id)?.bncc_code)
            .filter((c): c is string => Boolean(c))
        )
      ),
    ];
    lines.push(
      `• ${unit.title} (${unitLessons.length} aulas)${
        bnccs.length > 0 ? ` [BNCC: ${bnccs.join(", ")}]` : ""
      }: Trabalhado por meio de diagnóstico inicial da turma, aulas práticas, explicação guiada no quadro e atividades avaliativas contínuas (${unitLessons
        .map((l) => l.title)
        .join("; ")}).`
    );
  }
  return lines.join("\n");
}

function buildLessonMarkdown(lesson: LessonRecord, unitTitle: string): string {
  const lines = [
    `# Aula ${lesson.lesson_number}: ${lesson.title}`,
    `Unidade: ${unitTitle} | Duração: ${lesson.duration_min} min | ${EMPHASIS_LABELS[lesson.emphasis]}`,
    "",
    `> Justificativa diagnóstica: ${lesson.diagnostic_rationale}`,
    "",
  ];
  const p = lesson.plan_content;
  if (!p) return lines.join("\n");

  lines.push("## Objetivos de Aprendizagem");
  p.objectives.forEach((o) => lines.push(`- ${o}`));
  lines.push("");

  lines.push(`## 1. Aquecimento e Recuperação (${p.warmupRetrieval.durationMin} min)`);
  lines.push(p.warmupRetrieval.activity);
  lines.push(`Conexão prévia: ${p.warmupRetrieval.priorTopicConnection}`);
  p.warmupRetrieval.questions.forEach((q, i) => lines.push(`${i + 1}. ${q}`));
  lines.push("");

  lines.push(`## 2. Exposição Guiada (${p.guidedInstruction.durationMin} min)`);
  p.guidedInstruction.chunks.forEach((c) => {
    lines.push(`### ${c.title}`);
    lines.push(c.explanation);
    lines.push(`- Lacuna endereçada: ${c.misconceptionAddressed}`);
    lines.push(`- Exemplo resolvido: ${c.workedExample}`);
    lines.push(`- Quadro: ${c.boardNotes}`);
    lines.push("");
  });

  lines.push(`## 3. Prática Ativa (${p.activePractice.durationMin} min)`);
  p.activePractice.activities.forEach((a, i) => {
    lines.push(`${i + 1}. [${a.difficulty}] ${a.prompt}`);
    lines.push(`   Gabarito: ${a.expectedSolution}`);
  });
  lines.push(`- Exit Ticket: ${p.activePractice.exitTicket.question}`);
  lines.push(`- Critério de domínio: ${p.activePractice.exitTicket.masteryCriteria}`);
  lines.push("");

  lines.push("## 4. Tarefa, Diferenciação e Revisão Espaçada");
  lines.push(`- Tarefa: ${p.homeworkAndSpacing.homeworkSummary}`);
  lines.push(`- Apoio: ${p.homeworkAndSpacing.differentiationSupport}`);
  lines.push(`- Desafio: ${p.homeworkAndSpacing.differentiationChallenge}`);
  lines.push(`- Revisão espaçada: ${p.homeworkAndSpacing.spacedReviewHook}`);

  if (lesson.teacher_notes) {
    lines.push("", "## Notas do professor", lesson.teacher_notes);
  }
  return lines.join("\n");
}

export function RoadmapWorkspace({
  classRecord,
  topics,
  initialUnits,
  initialLessons,
  assessments: initialAssessments,
  mastery,
}: RoadmapWorkspaceProps) {
  const router = useRouter();
  const [units, setUnits] = useState(initialUnits);
  const [lessons, setLessons] = useState(initialLessons);
  const [assessments, setAssessments] = useState(initialAssessments);
  const [selectedLessonId, setSelectedLessonId] = useState<string | null>(
    initialLessons[0]?.id ?? null
  );

  const [busyMsg, setBusyMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);
  const [includeAssessmentOnGen, setIncludeAssessmentOnGen] = useState(true);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [showPeriodSiap, setShowPeriodSiap] = useState(false);

  const [roadmapRefineInput, setRoadmapRefineInput] = useState("");
  const [lessonRefineInput, setLessonRefineInput] = useState("");
  const [deleteLessonTarget, setDeleteLessonTarget] =
    useState<LessonRecord | null>(null);
  const [deleteUnitTarget, setDeleteUnitTarget] =
    useState<RoadmapUnitRecord | null>(null);
  const [clearPlanTarget, setClearPlanTarget] = useState<LessonRecord | null>(
    null
  );
  const [clearRoadmapOpen, setClearRoadmapOpen] = useState(false);
  const [undoSnapshot, setUndoSnapshot] = useState<{
    label: string;
    units: RoadmapUnitRecord[];
    lessons: LessonRecord[];
    selectedLessonId: string | null;
    restoreLessonsContent: {
      id: string;
      status: LessonStatus;
      teacherNotes: string;
      planContent: LessonPlanContent | null;
    }[];
  } | null>(null);

  async function handleUndoRoadmap() {
    if (!undoSnapshot) return;
    const snap = undoSnapshot;
    setUndoSnapshot(null);
    setUnits(snap.units);
    setLessons(snap.lessons);
    setSelectedLessonId(snap.selectedLessonId);

    const needsStructureSync =
      snap.units.length !== units.length ||
      snap.lessons.length !== lessons.length ||
      snap.restoreLessonsContent.length > 1;

    if (needsStructureSync) {
      await handleSaveStructure(snap.units, snap.lessons);
    }

    for (const item of snap.restoreLessonsContent) {
      await fetch(`/api/lessons/${item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: item.status,
          teacherNotes: item.teacherNotes,
          planContent: item.planContent,
        }),
      });
    }

    setLessons(snap.lessons);
    setNoticeMsg(`Ação desfeita: ${snap.label}.`);
    router.refresh();
  }

  useCtrlZ(
    Boolean(undoSnapshot) &&
      !deleteLessonTarget &&
      !deleteUnitTarget &&
      !clearPlanTarget &&
      !clearRoadmapOpen,
    () => {
      void handleUndoRoadmap();
    }
  );

  async function copyToClipboard(key: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2200);
    } catch {
      setNoticeMsg("Selecione e copie o texto manualmente.");
    }
  }

  // Batch sequential generation state
  const [batchProgress, setBatchProgress] = useState<{
    current: number;
    total: number;
    label: string;
  } | null>(null);
  const cancelBatchRef = useRef(false);
  const focusUnitTitleRef = useRef<string | null>(null);

  const topicMap = new Map(topics.map((t) => [t.id, t]));
  const topicMasteryMap = new Map(
    mastery.topicMasteries.map((tm) => [tm.topicId, tm])
  );

  const selectedLesson = lessons.find((l) => l.id === selectedLessonId) || null;
  const selectedUnit = selectedLesson
    ? units.find((u) => u.id === selectedLesson.unit_id) || null
    : null;
  const linkedAssessments = selectedLesson
    ? assessments.filter((a) => a.lesson_id === selectedLesson.id)
    : [];

  async function handleGenerateRoadmap() {
    setErrorMsg(null);
    setNoticeMsg(null);
    setBusyMsg(
      "Montando o plano de aulas do período com base nas dificuldades da turma..."
    );
    try {
      const { ok, data: body } = await fetchAiWithRetry<{
        units?: RoadmapUnitRecord[];
        lessons?: LessonRecord[];
        summaryRationale?: string;
      }>({
        url: `/api/classes/${classRecord.id}/roadmap/generate`,
        onRetryStatus: (attempt, max) =>
          setBusyMsg(
            `Servidores ocupados — tentando gerar novamente automaticamente (${attempt}/${max})...`
          ),
      });
      if (!ok) {
        setErrorMsg(body.error || "Não foi possível gerar o plano de aulas.");
        return;
      }
      setUnits(body.units || []);
      setLessons(body.lessons || []);
      setSelectedLessonId(body.lessons?.[0]?.id ?? null);
      setNoticeMsg(body.summaryRationale || "Plano de aulas do período gerado.");
      router.refresh();
    } finally {
      setBusyMsg(null);
    }
  }

  async function handleSaveStructure(
    nextUnits: RoadmapUnitRecord[],
    nextLessons: LessonRecord[]
  ) {
    setBusyMsg("Salvando estrutura do roadmap...");
    setErrorMsg(null);
    try {
      const payload = {
        units: nextUnits.map((u) => ({
          id: u.id,
          title: u.title,
          essentialQuestion: u.essential_question,
          enduringUnderstanding: u.enduring_understanding,
          lessons: nextLessons
            .filter((l) => l.unit_id === u.id)
            .map((l) => ({
              id: l.id,
              title: l.title,
              lessonType: l.lesson_type,
              emphasis: l.emphasis,
              durationMin: l.duration_min,
              diagnosticRationale: l.diagnostic_rationale,
              topicIds: l.topic_ids,
            })),
        })),
      };

      const res = await fetch(`/api/classes/${classRecord.id}/roadmap`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const body = await res.json();
      if (!res.ok) {
        setErrorMsg(body.error || "Erro ao salvar alterações do roadmap.");
        return;
      }
      setUnits(body.units || []);
      setLessons(body.lessons || []);
      setNoticeMsg("Estrutura do roadmap salva.");
      router.refresh();
    } finally {
      setBusyMsg(null);
    }
  }

  function moveLessonWithinUnit(lessonId: string, direction: -1 | 1) {
    const targetLesson = lessons.find((l) => l.id === lessonId);
    if (!targetLesson) return;
    const unitLessons = lessons.filter((l) => l.unit_id === targetLesson.unit_id);
    const idx = unitLessons.findIndex((l) => l.id === lessonId);
    const nextIdx = idx + direction;
    if (nextIdx < 0 || nextIdx >= unitLessons.length) return;

    const reorderedUnit = [...unitLessons];
    const [moved] = reorderedUnit.splice(idx, 1);
    reorderedUnit.splice(nextIdx, 0, moved);

    const others = lessons.filter((l) => l.unit_id !== targetLesson.unit_id);
    const combined = [...others, ...reorderedUnit];
    const sortedByUnit = units.flatMap((u) =>
      combined.filter((l) => l.unit_id === u.id)
    );
    const renumbered = sortedByUnit.map((l, i) => ({
      ...l,
      lesson_number: i + 1,
    }));
    setLessons(renumbered);
    void handleSaveStructure(units, renumbered);
  }

  function handleAddLessonToUnit(unitId: string) {
    const newLesson: LessonRecord = {
      id: crypto.randomUUID(),
      class_id: classRecord.id,
      unit_id: unitId,
      lesson_number: lessons.length + 1,
      title: "Nova aula adicionada",
      lesson_type: "core",
      emphasis: "normal",
      duration_min: classRecord.lesson_duration_min,
      diagnostic_rationale: "Inserida manualmente pelo professor.",
      topic_ids: topics[0] ? [topics[0].id] : [],
      status: "planned",
      plan_content: null,
      teacher_notes: "",
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    const nextLessons = [...lessons, newLesson];
    setLessons(nextLessons);
    void handleSaveStructure(units, nextLessons);
  }

  async function handleConfirmDeleteLesson() {
    if (!deleteLessonTarget) return;
    const removed = deleteLessonTarget;
    setUndoSnapshot({
      label: `Aula "${removed.title}" excluída`,
      units: units.map((u) => ({ ...u })),
      lessons: lessons.map((l) => ({ ...l })),
      selectedLessonId,
      restoreLessonsContent: removed.plan_content
        ? [
            {
              id: removed.id,
              status: removed.status,
              teacherNotes: removed.teacher_notes,
              planContent: removed.plan_content,
            },
          ]
        : [],
    });

    const lessonId = removed.id;
    const nextLessons = lessons
      .filter((l) => l.id !== lessonId)
      .map((l, i) => ({ ...l, lesson_number: i + 1 }));
    setLessons(nextLessons);
    if (selectedLessonId === lessonId) {
      setSelectedLessonId(nextLessons[0]?.id ?? null);
    }
    setDeleteLessonTarget(null);
    await handleSaveStructure(units, nextLessons);
    setNoticeMsg(
      `Aula "${removed.title}" removida. Clique em Desfazer (ou Ctrl+Z) para restaurar.`
    );
  }

  async function handleDuplicateLesson(source: LessonRecord) {
    const newId = crypto.randomUUID();
    const copy: LessonRecord = {
      ...source,
      id: newId,
      title: `${source.title} (cópia)`,
      status: source.plan_content ? "detailed" : "planned",
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    const idx = lessons.findIndex((l) => l.id === source.id);
    const nextList = [...lessons];
    nextList.splice(idx + 1, 0, copy);
    const renumbered = nextList.map((l, i) => ({ ...l, lesson_number: i + 1 }));
    setLessons(renumbered);
    setSelectedLessonId(newId);
    await handleSaveStructure(units, renumbered);

    if (source.plan_content) {
      const res = await fetch(`/api/lessons/${newId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: "detailed",
          teacherNotes: source.teacher_notes,
          planContent: source.plan_content,
        }),
      });
      if (res.ok) {
        const body = await res.json().catch(() => ({}));
        if (body.lesson) {
          setLessons((prev) =>
            prev.map((l) => (l.id === newId ? body.lesson : l))
          );
        }
      }
    }
  }

  async function handleConfirmClearLessonPlan() {
    if (!clearPlanTarget) return;
    const target = clearPlanTarget;
    const prevSnapshot = {
      label: `plano da aula "${target.title}" limpo`,
      units: units.map((u) => ({ ...u })),
      lessons: lessons.map((l) => ({ ...l })),
      selectedLessonId,
      restoreLessonsContent: [
        {
          id: target.id,
          status: target.status,
          teacherNotes: target.teacher_notes,
          planContent: target.plan_content,
        },
      ],
    };

    setBusyMsg("Limpando plano da aula...");
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/lessons/${target.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          planContent: null,
          status: "planned",
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || !body.lesson) {
        setErrorMsg(body.error || "Não foi possível limpar o plano da aula.");
        return;
      }
      setUndoSnapshot(prevSnapshot);
      setLessons((prev) =>
        prev.map((l) => (l.id === target.id ? body.lesson : l))
      );
      setClearPlanTarget(null);
      setNoticeMsg(
        "Conteúdo da aula limpo. Clique em Desfazer (ou Ctrl+Z) para recuperar."
      );
      router.refresh();
    } finally {
      setBusyMsg(null);
    }
  }

  async function handleAddUnit() {
    const now = new Date().toISOString();
    const newUnit: RoadmapUnitRecord = {
      id: crypto.randomUUID(),
      class_id: classRecord.id,
      title: `Unidade ${units.length + 1}`,
      essential_question: "",
      enduring_understanding: "",
      order_index: units.length,
      created_at: now,
      updated_at: now,
    };
    const nextUnits = [...units, newUnit];
    setUnits(nextUnits);
    await handleSaveStructure(nextUnits, lessons);
  }

  async function handleConfirmDeleteUnit() {
    if (!deleteUnitTarget) return;
    const unitId = deleteUnitTarget.id;
    const removedUnitTitle = deleteUnitTarget.title;
    const unitLessonsWithPlan = lessons.filter(
      (l) => l.unit_id === unitId && l.plan_content
    );
    setUndoSnapshot({
      label: `Unidade "${removedUnitTitle}" excluída`,
      units: units.map((u) => ({ ...u })),
      lessons: lessons.map((l) => ({ ...l })),
      selectedLessonId,
      restoreLessonsContent: unitLessonsWithPlan.map((l) => ({
        id: l.id,
        status: l.status,
        teacherNotes: l.teacher_notes,
        planContent: l.plan_content,
      })),
    });

    const nextUnits = units
      .filter((u) => u.id !== unitId)
      .map((u, idx) => ({ ...u, order_index: idx }));
    const nextLessons = lessons
      .filter((l) => l.unit_id !== unitId)
      .map((l, idx) => ({ ...l, lesson_number: idx + 1 }));
    setUnits(nextUnits);
    setLessons(nextLessons);
    if (
      selectedLessonId &&
      !nextLessons.some((l) => l.id === selectedLessonId)
    ) {
      setSelectedLessonId(nextLessons[0]?.id ?? null);
    }
    setDeleteUnitTarget(null);
    await handleSaveStructure(nextUnits, nextLessons);
    setNoticeMsg(
      `Unidade "${removedUnitTitle}" removida. Clique em Desfazer (ou Ctrl+Z) para restaurar.`
    );
  }

  async function handleConfirmClearRoadmap() {
    const prevSnapshot = {
      label: "plano de aulas completo excluído",
      units: units.map((u) => ({ ...u })),
      lessons: lessons.map((l) => ({ ...l })),
      selectedLessonId,
      restoreLessonsContent: lessons
        .filter((l) => l.plan_content)
        .map((l) => ({
          id: l.id,
          status: l.status,
          teacherNotes: l.teacher_notes,
          planContent: l.plan_content,
        })),
    };
    setBusyMsg("Removendo plano de aulas completo...");
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/classes/${classRecord.id}/roadmap`, {
        method: "DELETE",
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(
          body.error || "Não foi possível excluir o plano de aulas completo."
        );
        return;
      }
      setUndoSnapshot(prevSnapshot);
      setUnits([]);
      setLessons([]);
      setSelectedLessonId(null);
      setClearRoadmapOpen(false);
      setNoticeMsg(
        "Plano de aulas completo removido. Você pode desfazer (Ctrl+Z) ou gerar um novo."
      );
      router.refresh();
    } finally {
      setBusyMsg(null);
    }
  }

  async function handleGenerateSingleLesson(lessonId: string) {
    setErrorMsg(null);
    setNoticeMsg(null);
    setBusyMsg("Elaborando plano de aula completo (prática, quadro, slides e SIAP)...");
    try {
      const { ok, data: body } = await fetchAiWithRetry<{
        lesson?: LessonRecord;
        createdAssessment?: { assessment?: AssessmentRecord };
      }>({
        url: `/api/lessons/${lessonId}/generate`,
        body: {
          includeAssessment: includeAssessmentOnGen,
          publishAssessment: false,
        },
        onRetryStatus: (attempt, max) =>
          setBusyMsg(
            `Servidores ocupados — tentando novamente automaticamente (${attempt}/${max})...`
          ),
      });
      if (!ok || !body.lesson) {
        setErrorMsg(body.error || "Não foi possível gerar esta aula.");
        return;
      }

      setLessons((prev) =>
        prev.map((l) => (l.id === lessonId ? body.lesson! : l))
      );
      if (body.createdAssessment?.assessment) {
        setAssessments((prev) => [...prev, body.createdAssessment!.assessment!]);
      }
      setNoticeMsg(
        includeAssessmentOnGen
          ? "Plano de aula e lista de tarefa gerados."
          : "Plano de aula gerado."
      );
      router.refresh();
    } finally {
      setBusyMsg(null);
    }
  }

  async function handleBatchGenerate(targetUnitId?: string) {
    const pending = lessons.filter(
      (l) =>
        l.status === "planned" &&
        (!targetUnitId || l.unit_id === targetUnitId)
    );
    if (pending.length === 0) {
      setNoticeMsg("Todas as aulas selecionadas já possuem plano detalhado.");
      return;
    }

    cancelBatchRef.current = false;
    setErrorMsg(null);
    setNoticeMsg(null);

    let completed = 0;
    for (let i = 0; i < pending.length; i++) {
      if (cancelBatchRef.current) break;
      const item = pending[i];
      setBatchProgress({
        current: i + 1,
        total: pending.length,
        label: `Aula ${item.lesson_number}: ${item.title}`,
      });

      const res = await fetch(`/api/lessons/${item.id}/generate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          includeAssessment: includeAssessmentOnGen,
          publishAssessment: false,
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        setErrorMsg(
          err.error || `Falha na aula ${item.lesson_number}. Geração interrompida.`
        );
        break;
      }
      const body = await res.json();
      setLessons((prev) =>
        prev.map((l) => (l.id === item.id ? body.lesson : l))
      );
      if (body.createdAssessment?.assessment) {
        setAssessments((prev) => [...prev, body.createdAssessment.assessment]);
      }
      completed += 1;
    }

    setBatchProgress(null);
    if (completed > 0) {
      setNoticeMsg(
        `${completed} ${completed === 1 ? "aula detalhada" : "aulas detalhadas"} e salvas.`
      );
      router.refresh();
    }
  }

  async function handleSaveActiveLesson(patch?: Partial<LessonRecord>) {
    if (!selectedLesson) return;
    const merged = { ...selectedLesson, ...patch };
    setLessons((prev) =>
      prev.map((l) => (l.id === selectedLesson.id ? merged : l))
    );

    setBusyMsg("Salvando alterações da aula...");
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/lessons/${selectedLesson.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: merged.title,
          lessonType: merged.lesson_type,
          emphasis: merged.emphasis,
          durationMin: merged.duration_min,
          diagnosticRationale: merged.diagnostic_rationale,
          status: merged.status,
          teacherNotes: merged.teacher_notes,
          planContent: merged.plan_content,
        }),
      });
      const body = await res.json();
      if (!res.ok) {
        setErrorMsg(body.error || "Não foi possível salvar a aula.");
        return;
      }
      setLessons((prev) =>
        prev.map((l) => (l.id === selectedLesson.id ? body.lesson : l))
      );
      setNoticeMsg("Aula atualizada.");
      router.refresh();
    } finally {
      setBusyMsg(null);
    }
  }

  function updateActivePlan(updater: (plan: LessonPlanContent) => LessonPlanContent) {
    if (!selectedLesson?.plan_content) return;
    const nextPlan = updater(selectedLesson.plan_content);
    setLessons((prev) =>
      prev.map((l) =>
        l.id === selectedLesson.id ? { ...l, plan_content: nextPlan } : l
      )
    );
  }

  async function handleRefineRoadmap(e: React.FormEvent) {
    e.preventDefault();
    if (roadmapRefineInput.trim().length < 4) return;
    setBusyMsg("Recalibrando roadmap conforme sua instrução...");
    setErrorMsg(null);
    try {
      const res = await fetch("/api/ai/refine", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          classId: classRecord.id,
          targetType: "roadmap",
          instruction: roadmapRefineInput.trim(),
        }),
      });
      const body = await res.json();
      if (!res.ok) {
        setErrorMsg(body.error || "Não foi possível ajustar o roadmap.");
        return;
      }
      setUnits(body.units || []);
      setLessons(body.lessons || []);
      setSelectedLessonId(body.lessons?.[0]?.id ?? null);
      setRoadmapRefineInput("");
      setNoticeMsg(body.summaryOfChanges || "Roadmap atualizado.");
      router.refresh();
    } finally {
      setBusyMsg(null);
    }
  }

  async function handleRefineLesson(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedLesson || lessonRefineInput.trim().length < 4) return;
    setBusyMsg("Ajustando esta aula via IA...");
    setErrorMsg(null);
    try {
      const res = await fetch("/api/ai/refine", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          classId: classRecord.id,
          targetType: "lesson",
          targetId: selectedLesson.id,
          instruction: lessonRefineInput.trim(),
        }),
      });
      const body = await res.json();
      if (!res.ok) {
        setErrorMsg(body.error || "Não foi possível ajustar a aula.");
        return;
      }
      setLessons((prev) =>
        prev.map((l) => (l.id === selectedLesson.id ? body.lesson : l))
      );
      setLessonRefineInput("");
      setNoticeMsg(body.summaryOfChanges || "Aula refinada.");
      router.refresh();
    } finally {
      setBusyMsg(null);
    }
  }

  if (units.length === 0) {
    return (
      <div className="rounded-2xl border border-[var(--hairline)] bg-[var(--bg-card)] p-8">
        <Layers className="h-6 w-6 text-[var(--accent)]" strokeWidth={1.5} />
        <h2 className="mt-3 font-editorial text-2xl font-normal text-[var(--ink-primary)]">
          Gerar plano de aulas do período
        </h2>
        <p className="mt-2 max-w-2xl text-sm text-[var(--ink-secondary)]">
          {mastery.submittedCount > 0
            ? `Temos ${mastery.submittedCount} entregas avaliadas e média geral de ${formatPct(
                mastery.classAveragePct
              )}. Esta etapa organiza as ${classRecord.total_lessons} aulas (${classRecord.lessons_per_week ?? 2} por semana) reforçando o que a turma mais errou e sugerindo aulas práticas.`
            : `Ainda não há diagnósticos respondidos. Você já pode gerar o plano inicial das ${classRecord.total_lessons} aulas (${classRecord.lessons_per_week ?? 2} por semana) pela ementa e ajustar depois que os alunos responderem.`}
        </p>

        {errorMsg ? (
          <div className="mt-4">
            <FriendlyErrorAlert
              message={errorMsg}
              onRetry={handleGenerateRoadmap}
            />
          </div>
        ) : null}

        <div className="mt-6 flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={Boolean(busyMsg)}
            onClick={handleGenerateRoadmap}
            className="inline-flex h-11 items-center gap-2 rounded-lg bg-[var(--accent)] px-5 text-sm font-medium text-white hover:bg-[var(--accent-hover)] disabled:opacity-60"
          >
            {busyMsg ? busyMsg : "Gerar plano de aulas"}
          </button>
          {undoSnapshot ? (
            <button
              type="button"
              disabled={Boolean(busyMsg)}
              onClick={() => void handleUndoRoadmap()}
              className="inline-flex h-11 items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-50 px-4 text-sm font-medium text-amber-800 hover:bg-amber-100 disabled:opacity-60"
            >
              <Undo2 className="h-4 w-4" strokeWidth={1.75} />
              <span>Desfazer exclusão (Ctrl+Z)</span>
            </button>
          ) : null}
        </div>
      </div>
    );
  }

  const pendingLessonsCount = lessons.filter((l) => l.status === "planned").length;
  const lessonsPerWeek = classRecord.lessons_per_week ?? 2;
  const consecutiveLessons = classRecord.consecutive_lessons ?? 1;
  const periodSiapText = buildPeriodSiapText(classRecord, units, lessons, topics);

  return (
    <div className="space-y-6">
      {/* Top Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[var(--hairline)] bg-[var(--bg-card)] p-4">
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={Boolean(busyMsg) || Boolean(batchProgress)}
            onClick={handleGenerateRoadmap}
            className="inline-flex h-9 items-center rounded-lg border border-[var(--hairline-strong)] bg-[var(--bg-surface)] px-3.5 text-sm font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-raised)] disabled:opacity-50"
          >
            Atualizar plano de aulas
          </button>

          {pendingLessonsCount > 0 ? (
            <button
              type="button"
              disabled={Boolean(busyMsg) || Boolean(batchProgress)}
              onClick={() => handleBatchGenerate()}
              className="inline-flex h-9 items-center rounded-lg bg-[var(--accent)] px-4 text-sm font-medium text-white hover:bg-[var(--accent-hover)] disabled:opacity-50"
            >
              Detalhar pendentes ({pendingLessonsCount})
            </button>
          ) : null}

          <SelectablePill
            selected={includeAssessmentOnGen}
            label="Gerar tarefa junto com cada aula"
            onClick={() => setIncludeAssessmentOnGen((v) => !v)}
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowPeriodSiap((v) => !v)}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--hairline-strong)] bg-[var(--bg-surface)] px-3 text-sm font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-raised)]"
          >
            <FileText className="h-4 w-4" strokeWidth={1.5} />
            <span>Texto para o SIAP</span>
          </button>
          <a
            href={`/api/export/docx/roadmap/${classRecord.id}`}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--hairline-strong)] bg-[var(--bg-surface)] px-3 text-sm font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-raised)]"
          >
            <Download className="h-4 w-4" strokeWidth={1.5} />
            <span>Baixar .docx</span>
          </a>
          <Link
            href={`/print/roadmap/${classRecord.id}`}
            target="_blank"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--hairline-strong)] bg-[var(--bg-surface)] px-3 text-sm font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-raised)]"
          >
            <Printer className="h-4 w-4" strokeWidth={1.5} />
            <span>Imprimir plano geral</span>
          </Link>
          <button
            type="button"
            disabled={Boolean(busyMsg) || Boolean(batchProgress)}
            onClick={() => setClearRoadmapOpen(true)}
            aria-label="Limpar plano completo"
            title="Excluir todas as unidades e aulas deste plano"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--hairline-strong)] bg-[var(--bg-surface)] px-3 text-sm font-medium text-[var(--mastery-critical)] hover:bg-[var(--mastery-critical-soft)] disabled:opacity-50"
          >
            <Trash2 className="h-4 w-4" strokeWidth={1.5} />
            <span>Limpar plano</span>
          </button>
        </div>
      </div>

      {showPeriodSiap ? (
        <div className="rounded-2xl border border-[var(--accent)]/30 bg-[var(--bg-card)] p-4 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-medium text-[var(--ink-primary)]">
                Registro consolidado para o SIAP (Escola Pública)
              </h3>
              <p className="text-xs text-[var(--ink-muted)]">
                Copie e cole no registro de conteúdos aplicados do período.
              </p>
            </div>
            <button
              type="button"
              onClick={() => copyToClipboard("period-siap", periodSiapText)}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 text-xs font-medium text-white hover:bg-[var(--accent-hover)]"
            >
              <Copy className="h-3.5 w-3.5" strokeWidth={1.5} />
              <span>
                {copiedKey === "period-siap" ? "Copiado!" : "Copiar texto"}
              </span>
            </button>
          </div>
          <textarea
            readOnly
            rows={5}
            value={periodSiapText}
            className="ps-input text-xs leading-relaxed"
          />
        </div>
      ) : null}

      {/* Batch Progress */}
      {batchProgress ? (
        <div className="rounded-xl border border-[var(--accent)] bg-[var(--bg-card)] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-sm font-medium text-[var(--ink-primary)]">
                Gerando pacote de aulas ({batchProgress.current}/
                {batchProgress.total})
              </p>
              <p className="text-xs text-[var(--ink-secondary)]">
                {batchProgress.label}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                cancelBatchRef.current = true;
              }}
              className="rounded-lg border border-[var(--hairline-strong)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--ink-primary)]"
            >
              Pausar após esta aula
            </button>
          </div>
          <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-[var(--bg-raised)]">
            <div
              className="h-full bg-[var(--accent)] transition-[width] duration-300"
              style={{
                width: `${(batchProgress.current / batchProgress.total) * 100}%`,
              }}
            />
          </div>
        </div>
      ) : null}

      {errorMsg ? (
        <FriendlyErrorAlert message={errorMsg} />
      ) : null}

      {busyMsg || noticeMsg || undoSnapshot ? (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--hairline-strong)] bg-[var(--bg-card)] px-4 py-3 text-sm text-[var(--ink-primary)]"
        >
          <span>{busyMsg || noticeMsg || undoSnapshot?.label}</span>
          {!busyMsg && undoSnapshot ? (
            <button
              type="button"
              onClick={() => void handleUndoRoadmap()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-800 hover:bg-amber-100"
            >
              <Undo2 className="h-3.5 w-3.5" strokeWidth={1.75} />
              <span>Desfazer (Ctrl+Z)</span>
            </button>
          ) : null}
        </div>
      ) : null}

      {/* Global Plan AI Refinement */}
      <form
        onSubmit={handleRefineRoadmap}
        className="flex flex-col gap-3 rounded-xl border border-[var(--hairline)] bg-[var(--bg-card)] p-4 sm:flex-row sm:items-center"
      >
        <input
          type="text"
          value={roadmapRefineInput}
          onChange={(e) => setRoadmapRefineInput(e.target.value)}
          placeholder="Pedir mudança no plano de aulas completo (ex: adicione mais uma aula prática antes da primeira prova)"
          className="ps-input flex-1"
        />
        <button
          type="submit"
          disabled={Boolean(busyMsg) || roadmapRefineInput.trim().length < 4}
          className="inline-flex h-10 shrink-0 items-center justify-center rounded-lg border border-[var(--hairline-strong)] bg-[var(--bg-surface)] px-4 text-sm font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-raised)] disabled:opacity-50"
        >
          Ajustar plano via IA
        </button>
      </form>

      {/* Split-Screen Workspace */}
      <div className="grid gap-6 lg:grid-cols-12 lg:items-start">
        {/* Left Timeline */}
        <div className="space-y-5 lg:col-span-5">
          {units.map((unit, uIdx) => {
            const unitLessons = lessons.filter((l) => l.unit_id === unit.id);
            const unitPending = unitLessons.filter(
              (l) => l.status === "planned"
            ).length;

            return (
              <div
                key={unit.id}
                className="rounded-2xl border border-[var(--hairline)] bg-[var(--bg-card)] p-4"
              >
                <div className="border-b border-[var(--hairline)] pb-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="font-mono-num text-xs text-[var(--ink-muted)]">
                        Unidade {uIdx + 1} · {unitLessons.length} aulas
                      </p>
                      <input
                        type="text"
                        aria-label={`Título da Unidade ${uIdx + 1}`}
                        value={unit.title}
                        onFocus={() => {
                          focusUnitTitleRef.current = unit.title;
                        }}
                        onChange={(e) =>
                          setUnits((prev) =>
                            prev.map((u) =>
                              u.id === unit.id
                                ? { ...u, title: e.target.value }
                                : u
                            )
                          )
                        }
                        onBlur={() => {
                          const trimmed = unit.title.trim();
                          if (!trimmed) {
                            const restore = focusUnitTitleRef.current || `Unidade ${uIdx + 1}`;
                            setUnits((prev) =>
                              prev.map((u) =>
                                u.id === unit.id ? { ...u, title: restore } : u
                              )
                            );
                            return;
                          }
                          if (focusUnitTitleRef.current !== null && trimmed !== focusUnitTitleRef.current) {
                            focusUnitTitleRef.current = null;
                            void handleSaveStructure(units, lessons);
                          }
                        }}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.currentTarget.blur();
                          }
                        }}
                        className="mt-0.5 w-full rounded bg-transparent px-1 -mx-1 text-base font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-surface)] focus:bg-[var(--bg-surface)] focus:outline-none focus:ring-1 focus:ring-[var(--accent)]"
                      />
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {unitPending > 0 ? (
                        <button
                          type="button"
                          disabled={Boolean(busyMsg) || Boolean(batchProgress)}
                          onClick={() => handleBatchGenerate(unit.id)}
                          className="shrink-0 rounded-md border border-[var(--hairline-strong)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-medium text-[var(--accent)] hover:bg-[var(--accent-soft)]"
                        >
                          Detalhar unidade ({unitPending})
                        </button>
                      ) : null}
                      <button
                        type="button"
                        disabled={Boolean(busyMsg) || Boolean(batchProgress)}
                        aria-label={`Excluir unidade ${unit.title}`}
                        title="Excluir unidade e suas aulas"
                        onClick={() => setDeleteUnitTarget(unit)}
                        className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[var(--ink-muted)] hover:bg-[var(--mastery-critical-soft)] hover:text-[var(--mastery-critical)] disabled:opacity-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                      </button>
                    </div>
                  </div>
                  {unit.essential_question ? (
                    <p className="mt-1.5 text-xs text-[var(--ink-secondary)]">
                      {unit.essential_question}
                    </p>
                  ) : null}
                </div>

                <div className="mt-3 space-y-2">
                  {unitLessons.map((lesson) => {
                    const isSelected = lesson.id === selectedLessonId;
                    const weekNum =
                      Math.floor((lesson.lesson_number - 1) / lessonsPerWeek) +
                      1;
                    const posInWeek =
                      ((lesson.lesson_number - 1) % lessonsPerWeek) + 1;
                    const meetingNum =
                      consecutiveLessons > 1
                        ? Math.ceil(posInWeek / consecutiveLessons)
                        : null;
                    return (
                      <div
                        key={lesson.id}
                        data-band={emphasisToBand(lesson.emphasis)}
                        className={`mastery-margin rounded-xl border p-3 transition-colors ${
                          isSelected
                            ? "border-[var(--accent)] bg-[var(--bg-surface)]"
                            : "border-[var(--hairline)] bg-[var(--bg-card)] hover:bg-[var(--bg-surface)]"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => setSelectedLessonId(lesson.id)}
                            className="flex-1 text-left"
                          >
                            <div className="flex flex-wrap items-center gap-2 font-mono-num text-[11px] text-[var(--ink-muted)]">
                              <span>Aula {lesson.lesson_number}</span>
                              <span>
                                · Sem. {weekNum}
                                {meetingNum ? ` (Enc. ${meetingNum})` : ""}
                              </span>
                              <span>· {lesson.duration_min} min</span>
                              <span>
                                · {LESSON_TYPE_LABELS[lesson.lesson_type]}
                              </span>
                            </div>
                            <p className="mt-1 text-sm font-medium text-[var(--ink-primary)]">
                              {lesson.title}
                            </p>
                          </button>

                          <div className="flex items-center gap-1">
                            <Link
                              href={`/print/lesson/${lesson.id}`}
                              target="_blank"
                              aria-label="Imprimir esta aula"
                              title="Imprimir esta aula"
                              className="inline-flex h-6 w-6 items-center justify-center rounded text-[var(--ink-muted)] hover:bg-[var(--bg-raised)] hover:text-[var(--ink-primary)]"
                            >
                              <Printer className="h-3.5 w-3.5" strokeWidth={1.5} />
                            </Link>
                            <button
                              type="button"
                              aria-label="Mover aula para cima"
                              onClick={() => moveLessonWithinUnit(lesson.id, -1)}
                              className="inline-flex h-6 w-6 items-center justify-center rounded text-[var(--ink-muted)] hover:bg-[var(--bg-raised)] hover:text-[var(--ink-primary)]"
                            >
                              <ArrowUp className="h-3.5 w-3.5" strokeWidth={1.5} />
                            </button>
                            <button
                              type="button"
                              aria-label="Mover aula para baixo"
                              onClick={() => moveLessonWithinUnit(lesson.id, 1)}
                              className="inline-flex h-6 w-6 items-center justify-center rounded text-[var(--ink-muted)] hover:bg-[var(--bg-raised)] hover:text-[var(--ink-primary)]"
                            >
                              <ArrowDown className="h-3.5 w-3.5" strokeWidth={1.5} />
                            </button>
                            <button
                              type="button"
                              aria-label="Excluir aula"
                              onClick={() => setDeleteLessonTarget(lesson)}
                              className="inline-flex h-6 w-6 items-center justify-center rounded text-[var(--ink-muted)] hover:text-[var(--mastery-critical)]"
                            >
                              <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                            </button>
                          </div>
                        </div>

                        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                          <span className="text-[var(--ink-secondary)]">
                            {EMPHASIS_LABELS[lesson.emphasis]}
                          </span>
                          <span
                            className={`rounded px-1.5 py-0.5 font-medium ${
                              lesson.status === "taught"
                                ? "bg-[var(--mastery-proficient-soft)] text-[var(--mastery-proficient)]"
                                : lesson.status === "detailed"
                                  ? "bg-[var(--accent-soft)] text-[var(--accent)]"
                                  : "bg-[var(--bg-raised)] text-[var(--ink-muted)]"
                            }`}
                          >
                            {LESSON_STATUS_LABELS[lesson.status]}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={() => handleAddLessonToUnit(unit.id)}
                  className="mt-3 inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-[var(--hairline-strong)] text-xs text-[var(--ink-secondary)] hover:bg-[var(--bg-surface)] hover:text-[var(--ink-primary)]"
                >
                  <Plus className="h-3.5 w-3.5" strokeWidth={1.5} />
                  <span>Adicionar aula nesta unidade</span>
                </button>
              </div>
            );
          })}

          <button
            type="button"
            disabled={Boolean(busyMsg) || Boolean(batchProgress)}
            onClick={handleAddUnit}
            className="inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-[var(--hairline-strong)] bg-[var(--bg-card)] text-xs font-medium text-[var(--ink-secondary)] hover:bg-[var(--bg-surface)] hover:text-[var(--ink-primary)] disabled:opacity-50"
          >
            <Plus className="h-4 w-4" strokeWidth={1.5} />
            <span>Adicionar nova unidade</span>
          </button>
        </div>

        {/* Right Lesson Canvas */}
        <div className="lg:col-span-7">
          {selectedLesson ? (
            <div className="rounded-2xl border border-[var(--hairline)] bg-[var(--bg-card)] p-6">
              <div className="space-y-3 border-b border-[var(--hairline)] pb-4">
                <div>
                  <p className="font-mono-num text-xs text-[var(--ink-muted)]">
                    Aula {selectedLesson.lesson_number} ·{" "}
                    {selectedUnit?.title || "Unidade"}
                  </p>
                  <input
                    type="text"
                    value={selectedLesson.title}
                    onChange={(e) =>
                      setLessons((prev) =>
                        prev.map((l) =>
                          l.id === selectedLesson.id
                            ? { ...l, title: e.target.value }
                            : l
                        )
                      )
                    }
                    className="mt-1 w-full bg-transparent font-editorial text-2xl font-normal text-[var(--ink-primary)] focus:outline-none focus:ring-1 focus:ring-[var(--accent)]"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <SelectablePill
                    selected={selectedLesson.status === "taught"}
                    label={
                      selectedLesson.status === "taught"
                        ? "Aula ministrada"
                        : "Marcar como ministrada"
                    }
                    onClick={() =>
                      handleSaveActiveLesson({
                        status:
                          selectedLesson.status === "taught"
                            ? selectedLesson.plan_content
                              ? "detailed"
                              : "planned"
                            : "taught",
                      })
                    }
                  />
                  {selectedLesson.plan_content ? (
                    <>
                      <Link
                        href={`/print/lesson/${selectedLesson.id}`}
                        target="_blank"
                        className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--hairline-strong)] bg-[var(--bg-surface)] px-3 text-xs font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-raised)]"
                      >
                        <Printer className="h-3.5 w-3.5" strokeWidth={1.5} />
                        <span>PDF</span>
                      </Link>
                      <a
                        href={`/api/export/docx/lesson/${selectedLesson.id}`}
                        className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--hairline-strong)] bg-[var(--bg-surface)] px-3 text-xs font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-raised)]"
                      >
                        <Download className="h-3.5 w-3.5" strokeWidth={1.5} />
                        <span>Baixar .docx</span>
                      </a>
                      <button
                        type="button"
                        onClick={() =>
                          downloadTextFile(
                            `aula-${selectedLesson.lesson_number}.md`,
                            buildLessonMarkdown(
                              selectedLesson,
                              selectedUnit?.title || ""
                            )
                          )
                        }
                        className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--hairline-strong)] bg-[var(--bg-surface)] px-3 text-xs font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-raised)]"
                      >
                        <Download className="h-3.5 w-3.5" strokeWidth={1.5} />
                        <span>.md</span>
                      </button>
                    </>
                  ) : null}
                  <button
                    type="button"
                    disabled={Boolean(busyMsg) || Boolean(batchProgress)}
                    onClick={() => handleDuplicateLesson(selectedLesson)}
                    title="Criar uma cópia desta aula"
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--hairline-strong)] bg-[var(--bg-surface)] px-3 text-xs font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-raised)] disabled:opacity-50"
                  >
                    <Copy className="h-3.5 w-3.5" strokeWidth={1.5} />
                    <span>Duplicar</span>
                  </button>
                  <button
                    type="button"
                    disabled={Boolean(busyMsg) || Boolean(batchProgress)}
                    onClick={() => setDeleteLessonTarget(selectedLesson)}
                    title="Excluir esta aula"
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--hairline-strong)] bg-[var(--bg-surface)] px-3 text-xs font-medium text-[var(--mastery-critical)] hover:bg-[var(--mastery-critical-soft)] disabled:opacity-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                    <span>Excluir</span>
                  </button>
                </div>
              </div>

              {/* Metadata & Diagnostic Link */}
              <div className="mt-4 grid gap-3 sm:grid-cols-3">
                <div>
                  <label className="block text-xs text-[var(--ink-muted)]">
                    Tipo da aula
                  </label>
                  <select
                    value={selectedLesson.lesson_type}
                    onChange={(e) =>
                      setLessons((prev) =>
                        prev.map((l) =>
                          l.id === selectedLesson.id
                            ? {
                                ...l,
                                lesson_type: e.target.value as LessonType,
                              }
                            : l
                        )
                      )
                    }
                    className="ps-input mt-1 py-1.5 text-sm"
                  >
                    {(Object.keys(LESSON_TYPE_LABELS) as LessonType[]).map(
                      (lt) => (
                        <option key={lt} value={lt}>
                          {LESSON_TYPE_LABELS[lt]}
                        </option>
                      )
                    )}
                  </select>
                </div>

                <div>
                  <label className="block text-xs text-[var(--ink-muted)]">
                    Ênfase
                  </label>
                  <select
                    value={selectedLesson.emphasis}
                    onChange={(e) =>
                      setLessons((prev) =>
                        prev.map((l) =>
                          l.id === selectedLesson.id
                            ? {
                                ...l,
                                emphasis: e.target.value as LessonEmphasis,
                              }
                            : l
                        )
                      )
                    }
                    className="ps-input mt-1 py-1.5 text-sm"
                  >
                    {(Object.keys(EMPHASIS_LABELS) as LessonEmphasis[]).map(
                      (em) => (
                        <option key={em} value={em}>
                          {EMPHASIS_LABELS[em]}
                        </option>
                      )
                    )}
                  </select>
                </div>

                <div>
                  <label className="block text-xs text-[var(--ink-muted)]">
                    Duração (min)
                  </label>
                  <input
                    type="number"
                    min={15}
                    max={240}
                    value={selectedLesson.duration_min}
                    onChange={(e) =>
                      setLessons((prev) =>
                        prev.map((l) =>
                          l.id === selectedLesson.id
                            ? {
                                ...l,
                                duration_min: Number(e.target.value) || 50,
                              }
                            : l
                        )
                      )
                    }
                    className="ps-input mt-1 py-1.5 font-mono-num text-sm"
                  />
                </div>
              </div>

              <div className="mt-4 rounded-xl border border-[var(--hairline)] bg-[var(--bg-page)] p-3.5">
                <p className="text-xs font-medium text-[var(--ink-muted)]">
                  Por que esta aula está neste formato (dados do diagnóstico)
                </p>
                <p className="mt-1 text-sm text-[var(--ink-primary)]">
                  {selectedLesson.diagnostic_rationale}
                </p>
                {selectedLesson.topic_ids.length > 0 ? (
                  <div className="mt-2 flex flex-wrap gap-2">
                    {selectedLesson.topic_ids.map((tid) => {
                      const topic = topicMap.get(tid);
                      const tm = topicMasteryMap.get(tid);
                      if (!topic) return null;
                      return (
                        <span
                          key={tid}
                          className="rounded-md border border-[var(--hairline)] bg-[var(--bg-surface)] px-2 py-0.5 text-xs text-[var(--ink-secondary)]"
                        >
                          {topic.title}{" "}
                          {tm?.averagePct !== null && tm?.averagePct !== undefined
                            ? `(${formatPct(tm.averagePct)})`
                            : ""}
                        </span>
                      );
                    })}
                  </div>
                ) : null}
              </div>

              {/* Generate or Edit 5-block Lesson Plan */}
              {!selectedLesson.plan_content ? (
                <div className="mt-6 rounded-xl border border-dashed border-[var(--hairline-strong)] bg-[var(--bg-surface)] p-6 text-center space-y-4">
                  <p className="text-sm text-[var(--ink-secondary)]">
                    Esta aula ainda não foi detalhada. Gere o conteúdo completo (aula prática sugerida, texto para passar no quadro, roteiro/prompt de slides, questões e registro para o SIAP).
                  </p>
                  <button
                    type="button"
                    disabled={Boolean(busyMsg) || Boolean(batchProgress)}
                    onClick={() => handleGenerateSingleLesson(selectedLesson.id)}
                    className="inline-flex h-10 items-center gap-2 rounded-lg bg-[var(--accent)] px-4 text-sm font-medium text-white hover:bg-[var(--accent-hover)] disabled:opacity-60"
                  >
                    <Check className="h-4 w-4" strokeWidth={1.5} />
                    <span>Gerar conteúdo completo desta aula</span>
                  </button>

                  <div className="rounded-lg border border-[var(--hairline)] bg-[var(--bg-page)] p-3 text-left">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-medium text-[var(--ink-primary)]">
                        Registro rápido para o SIAP
                      </p>
                      <button
                        type="button"
                        onClick={() =>
                          copyToClipboard(
                            `siap-${selectedLesson.id}`,
                            buildFallbackSiapText(
                              selectedLesson,
                              selectedUnit?.title || "Unidade",
                              topics
                            )
                          )
                        }
                        className="inline-flex items-center gap-1 text-xs font-medium text-[var(--accent)] hover:underline"
                      >
                        <Copy className="h-3 w-3" strokeWidth={1.5} />
                        <span>
                          {copiedKey === `siap-${selectedLesson.id}`
                            ? "Copiado!"
                            : "Copiar para o SIAP"}
                        </span>
                      </button>
                    </div>
                    <p className="mt-1 text-xs text-[var(--ink-secondary)]">
                      {buildFallbackSiapText(
                        selectedLesson,
                        selectedUnit?.title || "Unidade",
                        topics
                      )}
                    </p>
                  </div>
                </div>
              ) : (
                <div className="mt-6 space-y-6">
                  {/* Lesson AI Refinement */}
                  <form
                    onSubmit={handleRefineLesson}
                    className="flex flex-col gap-2 rounded-xl border border-[var(--hairline)] bg-[var(--bg-page)] p-3 sm:flex-row"
                  >
                    <input
                      type="text"
                      value={lessonRefineInput}
                      onChange={(e) => setLessonRefineInput(e.target.value)}
                      placeholder="Ajustar esta aula via IA (ex: troque o exemplo por um caso prático, reduza para 40 min)"
                      className="ps-input flex-1 text-sm"
                    />
                    <button
                      type="submit"
                      disabled={
                        Boolean(busyMsg) || lessonRefineInput.trim().length < 4
                      }
                      className="inline-flex h-10 shrink-0 items-center justify-center rounded-lg border border-[var(--hairline-strong)] bg-[var(--bg-surface)] px-3.5 text-xs font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-raised)] disabled:opacity-50"
                    >
                      Refinar aula
                    </button>
                  </form>

                  {/* Practical focus + Board content + Slides + SIAP */}
                  <div className="rounded-xl border border-[var(--accent)]/30 bg-[var(--accent-soft)] p-4 space-y-2">
                    <h4 className="text-sm font-medium text-[var(--accent)]">
                      Sugestão de aula prática
                    </h4>
                    <textarea
                      rows={2}
                      value={
                        selectedLesson.plan_content.practicalFocus ||
                        "Atividade prática em duplas conectada ao cotidiano."
                      }
                      onChange={(e) =>
                        updateActivePlan((p) => ({
                          ...p,
                          practicalFocus: e.target.value,
                        }))
                      }
                      className="ps-input text-sm bg-white"
                    />
                  </div>

                  <div className="rounded-xl border border-[var(--hairline)] bg-[var(--bg-surface)] p-4 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="text-sm font-medium text-[var(--ink-primary)]">
                        Conteúdo pronto para passar no quadro
                      </h4>
                      <button
                        type="button"
                        onClick={() =>
                          copyToClipboard(
                            `board-${selectedLesson.id}`,
                            selectedLesson.plan_content?.boardSummary || ""
                          )
                        }
                        className="inline-flex items-center gap-1 rounded border border-[var(--hairline-strong)] bg-[var(--bg-card)] px-2.5 py-1 text-xs font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-raised)]"
                      >
                        <Copy className="h-3 w-3" strokeWidth={1.5} />
                        <span>
                          {copiedKey === `board-${selectedLesson.id}`
                            ? "Copiado!"
                            : "Copiar quadro"}
                        </span>
                      </button>
                    </div>
                    <textarea
                      rows={5}
                      value={selectedLesson.plan_content.boardSummary || ""}
                      onChange={(e) =>
                        updateActivePlan((p) => ({
                          ...p,
                          boardSummary: e.target.value,
                        }))
                      }
                      className="ps-input text-sm"
                    />
                  </div>

                  {selectedLesson.plan_content.slideDeck ? (
                    <div className="rounded-xl border border-[var(--hairline)] bg-[var(--bg-surface)] p-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h4 className="text-sm font-medium text-[var(--ink-primary)]">
                          Roteiro e prompt para gerar slides
                        </h4>
                        <button
                          type="button"
                          onClick={() =>
                            copyToClipboard(
                              `slides-${selectedLesson.id}`,
                              selectedLesson.plan_content?.slideDeck
                                ?.slideGenerationPrompt || ""
                            )
                          }
                          className="inline-flex items-center gap-1 rounded border border-[var(--hairline-strong)] bg-[var(--bg-card)] px-2.5 py-1 text-xs font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-raised)]"
                        >
                          <Copy className="h-3 w-3" strokeWidth={1.5} />
                          <span>
                            {copiedKey === `slides-${selectedLesson.id}`
                              ? "Prompt copiado!"
                              : "Copiar prompt de slides"}
                          </span>
                        </button>
                      </div>
                      <p className="rounded-lg bg-[var(--bg-page)] p-2.5 text-xs text-[var(--ink-secondary)]">
                        <strong>Prompt pronto: </strong>
                        {selectedLesson.plan_content.slideDeck.slideGenerationPrompt}
                      </p>
                      <div className="grid gap-2 sm:grid-cols-2">
                        {selectedLesson.plan_content.slideDeck.slides.map((s) => (
                          <div
                            key={s.slideNumber}
                            className="rounded-lg border border-[var(--hairline)] bg-[var(--bg-card)] p-2.5 text-xs space-y-1"
                          >
                            <p className="font-medium text-[var(--ink-primary)]">
                              Slide {s.slideNumber}: {s.title}
                            </p>
                            <ul className="list-disc pl-4 text-[var(--ink-secondary)]">
                              {s.bulletPoints.map((bp, i) => (
                                <li key={i}>{bp}</li>
                              ))}
                            </ul>
                            <p className="text-[11px] text-[var(--accent)]">
                              Imagem sugerida: {s.visualSuggestion}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : null}

                  <div className="rounded-xl border border-[var(--hairline)] bg-[var(--bg-surface)] p-4 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="text-sm font-medium text-[var(--ink-primary)]">
                        Mensagem pronta para o SIAP (Escola Pública)
                      </h4>
                      <button
                        type="button"
                        onClick={() =>
                          copyToClipboard(
                            `siap-${selectedLesson.id}`,
                            selectedLesson.plan_content?.siapSummary ||
                              buildFallbackSiapText(
                                selectedLesson,
                                selectedUnit?.title || "Unidade",
                                topics
                              )
                          )
                        }
                        className="inline-flex items-center gap-1 rounded bg-[var(--accent)] px-2.5 py-1 text-xs font-medium text-white hover:bg-[var(--accent-hover)]"
                      >
                        <Copy className="h-3 w-3" strokeWidth={1.5} />
                        <span>
                          {copiedKey === `siap-${selectedLesson.id}`
                            ? "Copiado!"
                            : "Copiar para o SIAP"}
                        </span>
                      </button>
                    </div>
                    <textarea
                      rows={3}
                      value={
                        selectedLesson.plan_content.siapSummary ||
                        buildFallbackSiapText(
                          selectedLesson,
                          selectedUnit?.title || "Unidade",
                          topics
                        )
                      }
                      onChange={(e) =>
                        updateActivePlan((p) => ({
                          ...p,
                          siapSummary: e.target.value,
                        }))
                      }
                      className="ps-input text-xs"
                    />
                  </div>

                  {/* Block 1: Objectives */}
                  <div className="rounded-xl border border-[var(--hairline)] bg-[var(--bg-surface)] p-4">
                    <h4 className="text-sm font-medium text-[var(--ink-primary)]">
                      Objetivos da aula
                    </h4>
                    <textarea
                      rows={3}
                      value={selectedLesson.plan_content.objectives.join("\n")}
                      onChange={(e) =>
                        updateActivePlan((p) => ({
                          ...p,
                          objectives: e.target.value
                            .split("\n")
                            .map((s) => s.trim())
                            .filter(Boolean),
                        }))
                      }
                      className="ps-input mt-2 text-sm"
                    />
                  </div>

                  {/* Block 2: Warmup */}
                  <div className="rounded-xl border border-[var(--hairline)] bg-[var(--bg-surface)] p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <h4 className="text-sm font-medium text-[var(--ink-primary)]">
                        1. Aquecimento e revisão inicial
                      </h4>
                      <span className="font-mono-num text-xs text-[var(--ink-muted)]">
                        {selectedLesson.plan_content.warmupRetrieval.durationMin}{" "}
                        min
                      </span>
                    </div>
                    <textarea
                      rows={2}
                      value={selectedLesson.plan_content.warmupRetrieval.activity}
                      onChange={(e) =>
                        updateActivePlan((p) => ({
                          ...p,
                          warmupRetrieval: {
                            ...p.warmupRetrieval,
                            activity: e.target.value,
                          },
                        }))
                      }
                      className="ps-input text-sm"
                    />
                    <div>
                      <label className="text-xs text-[var(--ink-muted)]">
                        Perguntas rápidas iniciais (uma por linha)
                      </label>
                      <textarea
                        rows={3}
                        value={selectedLesson.plan_content.warmupRetrieval.questions.join(
                          "\n"
                        )}
                        onChange={(e) =>
                          updateActivePlan((p) => ({
                            ...p,
                            warmupRetrieval: {
                              ...p.warmupRetrieval,
                              questions: e.target.value.split("\n"),
                            },
                          }))
                        }
                        className="ps-input mt-1 text-sm"
                      />
                    </div>
                  </div>

                  {/* Block 3: Guided Instruction */}
                  <div className="rounded-xl border border-[var(--hairline)] bg-[var(--bg-surface)] p-4 space-y-4">
                    <div className="flex items-center justify-between">
                      <h4 className="text-sm font-medium text-[var(--ink-primary)]">
                        2. Explicação guiada para as dificuldades da turma
                      </h4>
                      <span className="font-mono-num text-xs text-[var(--ink-muted)]">
                        {
                          selectedLesson.plan_content.guidedInstruction
                            .durationMin
                        }{" "}
                        min
                      </span>
                    </div>

                    {selectedLesson.plan_content.guidedInstruction.chunks.map(
                      (chunk, cIdx) => (
                        <div
                          key={cIdx}
                          className="rounded-lg border border-[var(--hairline)] bg-[var(--bg-card)] p-3.5 space-y-2"
                        >
                          <input
                            type="text"
                            value={chunk.title}
                            onChange={(e) =>
                              updateActivePlan((p) => {
                                const chunks = [...p.guidedInstruction.chunks];
                                chunks[cIdx] = {
                                  ...chunks[cIdx],
                                  title: e.target.value,
                                };
                                return {
                                  ...p,
                                  guidedInstruction: {
                                    ...p.guidedInstruction,
                                    chunks,
                                  },
                                };
                              })
                            }
                            className="ps-input font-medium text-sm"
                          />
                          <textarea
                            rows={2}
                            value={chunk.explanation}
                            onChange={(e) =>
                              updateActivePlan((p) => {
                                const chunks = [...p.guidedInstruction.chunks];
                                chunks[cIdx] = {
                                  ...chunks[cIdx],
                                  explanation: e.target.value,
                                };
                                return {
                                  ...p,
                                  guidedInstruction: {
                                    ...p.guidedInstruction,
                                    chunks,
                                  },
                                };
                              })
                            }
                            className="ps-input text-sm"
                          />
                          <div className="grid gap-2 sm:grid-cols-2 text-xs">
                            <div className="rounded bg-[var(--bg-surface)] p-2">
                              <span className="font-medium text-[var(--mastery-critical)]">
                                Lacuna atacada:{" "}
                              </span>
                              <span className="text-[var(--ink-secondary)]">
                                {chunk.misconceptionAddressed}
                              </span>
                            </div>
                            <div className="rounded bg-[var(--bg-surface)] p-2">
                              <span className="font-medium text-[var(--accent)]">
                                Quadro:{" "}
                              </span>
                              <span className="text-[var(--ink-secondary)]">
                                <MathText text={chunk.boardNotes} />
                              </span>
                            </div>
                          </div>
                          <div className="rounded bg-[var(--bg-surface)] p-2.5 text-xs text-[var(--ink-primary)]">
                            <span className="font-medium">Exemplo resolvido: </span>
                            <MathText text={chunk.workedExample} />
                          </div>
                        </div>
                      )
                    )}
                  </div>

                  {/* Block 4: Active Practice + Exit Ticket */}
                  <div className="rounded-xl border border-[var(--hairline)] bg-[var(--bg-surface)] p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <h4 className="text-sm font-medium text-[var(--ink-primary)]">
                        3. Prática em sala e checagem final
                      </h4>
                      <span className="font-mono-num text-xs text-[var(--ink-muted)]">
                        {selectedLesson.plan_content.activePractice.durationMin}{" "}
                        min
                      </span>
                    </div>

                    <div className="space-y-2">
                      {selectedLesson.plan_content.activePractice.activities.map(
                        (act, aIdx) => (
                          <div
                            key={aIdx}
                            className="rounded-lg border border-[var(--hairline)] bg-[var(--bg-card)] p-3 text-sm"
                          >
                            <p className="text-xs font-mono-num text-[var(--ink-muted)]">
                              Atividade {aIdx + 1} · {act.difficulty}
                            </p>
                            <p className="mt-1 text-[var(--ink-primary)]">
                              <MathText text={act.prompt} />
                            </p>
                            <p className="mt-1.5 text-xs text-[var(--ink-secondary)]">
                              Resolução esperada:{" "}
                              <MathText text={act.expectedSolution} />
                            </p>
                          </div>
                        )
                      )}
                    </div>

                    <div className="rounded-lg border border-[var(--accent)] bg-[var(--accent-soft)] p-3 text-xs text-[var(--ink-primary)]">
                      <p className="font-medium text-[var(--accent)]">
                        Pergunta rápida de saída (últimos 3 min)
                      </p>
                      <p className="mt-1">
                        {
                          selectedLesson.plan_content.activePractice.exitTicket
                            .question
                        }
                      </p>
                      <p className="mt-1 text-[var(--ink-secondary)]">
                        Critério:{" "}
                        {
                          selectedLesson.plan_content.activePractice.exitTicket
                            .masteryCriteria
                        }
                      </p>
                    </div>
                  </div>

                  {/* Block 5: Homework & Spacing */}
                  <div className="rounded-xl border border-[var(--hairline)] bg-[var(--bg-surface)] p-4 space-y-2 text-sm">
                    <h4 className="font-medium text-[var(--ink-primary)]">
                      4. Tarefa, apoio e revisão futura
                    </h4>
                    <p className="text-xs text-[var(--ink-secondary)]">
                      <strong className="font-medium text-[var(--ink-primary)]">
                        Tarefa:{" "}
                      </strong>
                      {
                        selectedLesson.plan_content.homeworkAndSpacing
                          .homeworkSummary
                      }
                    </p>
                    <p className="text-xs text-[var(--ink-secondary)]">
                      <strong className="font-medium text-[var(--ink-primary)]">
                        Apoio (quem travou):{" "}
                      </strong>
                      {
                        selectedLesson.plan_content.homeworkAndSpacing
                          .differentiationSupport
                      }
                    </p>
                    <p className="text-xs text-[var(--ink-secondary)]">
                      <strong className="font-medium text-[var(--ink-primary)]">
                        Desafio (quem avançou):{" "}
                      </strong>
                      {
                        selectedLesson.plan_content.homeworkAndSpacing
                          .differentiationChallenge
                      }
                    </p>
                    <p className="text-xs text-[var(--ink-secondary)]">
                      <strong className="font-medium text-[var(--ink-primary)]">
                        Retomada espaçada:{" "}
                      </strong>
                      {
                        selectedLesson.plan_content.homeworkAndSpacing
                          .spacedReviewHook
                      }
                    </p>
                  </div>

                  {/* Linked assessments */}
                  {linkedAssessments.length > 0 ? (
                    <div className="rounded-xl border border-[var(--hairline)] bg-[var(--bg-page)] p-4">
                      <p className="text-xs font-medium text-[var(--ink-muted)]">
                        Avaliações e tarefas vinculadas a esta aula
                      </p>
                      <div className="mt-2 flex flex-wrap gap-2">
                        {linkedAssessments.map((a) => (
                          <Link
                            key={a.id}
                            href={`/turmas/${classRecord.id}/avaliacoes`}
                            className="inline-flex items-center gap-2 rounded-lg border border-[var(--hairline-strong)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--accent)] hover:bg-[var(--accent-soft)]"
                          >
                            <span>{a.title}</span>
                            <span className="font-mono-num">
                              ({a.share_code})
                            </span>
                          </Link>
                        ))}
                      </div>
                    </div>
                  ) : null}

                  {/* Teacher Notes */}
                  <div>
                    <label
                      htmlFor="lesson-teacher-notes"
                      className="block text-xs font-medium text-[var(--ink-muted)]"
                    >
                      Anotações pessoais da aula
                    </label>
                    <textarea
                      id="lesson-teacher-notes"
                      rows={3}
                      value={selectedLesson.teacher_notes}
                      onChange={(e) =>
                        setLessons((prev) =>
                          prev.map((l) =>
                            l.id === selectedLesson.id
                              ? { ...l, teacher_notes: e.target.value }
                              : l
                          )
                        )
                      }
                      placeholder="Registre observações da turma após aplicar esta aula"
                      className="ps-input mt-1 text-sm"
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--hairline)] pt-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={Boolean(busyMsg)}
                        onClick={() => handleGenerateSingleLesson(selectedLesson.id)}
                        className="inline-flex h-9 items-center rounded-lg border border-[var(--hairline-strong)] bg-[var(--bg-surface)] px-3 text-xs font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-raised)]"
                      >
                        Regerar plano desta aula
                      </button>
                      <button
                        type="button"
                        disabled={Boolean(busyMsg)}
                        onClick={() => setClearPlanTarget(selectedLesson)}
                        className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--hairline-strong)] bg-[var(--bg-surface)] px-3 text-xs font-medium text-[var(--ink-secondary)] hover:bg-[var(--bg-raised)] hover:text-[var(--ink-primary)]"
                      >
                        <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.5} />
                        <span>Limpar plano (refazer do zero)</span>
                      </button>
                    </div>
                    <button
                      type="button"
                      disabled={Boolean(busyMsg)}
                      onClick={() => handleSaveActiveLesson()}
                      className="inline-flex h-10 items-center gap-2 rounded-lg bg-[var(--accent)] px-4 text-sm font-medium text-white hover:bg-[var(--accent-hover)] disabled:opacity-60"
                    >
                      <Save className="h-4 w-4" strokeWidth={1.5} />
                      <span>Salvar aula</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : null}
        </div>
      </div>

      {/* Delete Lesson Modal */}
      <ModalDialog
        open={Boolean(deleteLessonTarget)}
        onClose={() => !busyMsg && setDeleteLessonTarget(null)}
        title="Excluir aula"
        description={
          deleteLessonTarget
            ? `Tem certeza que deseja excluir a Aula ${deleteLessonTarget.lesson_number} ("${deleteLessonTarget.title}")?`
            : undefined
        }
        preventBackdropDismiss={Boolean(busyMsg)}
      >
        <div className="flex justify-end gap-2">
          <button
            type="button"
            autoFocus
            disabled={Boolean(busyMsg)}
            onClick={() => setDeleteLessonTarget(null)}
            className="h-9 rounded-lg border border-[var(--hairline-strong)] bg-[var(--bg-surface)] px-4 text-sm font-medium text-[var(--ink-primary)]"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={Boolean(busyMsg)}
            onClick={handleConfirmDeleteLesson}
            className="h-9 rounded-lg bg-[var(--mastery-critical)] px-4 text-sm font-medium text-white hover:opacity-90 disabled:opacity-50"
          >
            Confirmar exclusão
          </button>
        </div>
      </ModalDialog>

      {/* Delete Unit Modal */}
      <ModalDialog
        open={Boolean(deleteUnitTarget)}
        onClose={() => !busyMsg && setDeleteUnitTarget(null)}
        title="Excluir unidade"
        description={
          deleteUnitTarget
            ? `Tem certeza que deseja excluir "${deleteUnitTarget.title}" e todas as aulas dentro dela?`
            : undefined
        }
        preventBackdropDismiss={Boolean(busyMsg)}
      >
        <div className="flex justify-end gap-2">
          <button
            type="button"
            autoFocus
            disabled={Boolean(busyMsg)}
            onClick={() => setDeleteUnitTarget(null)}
            className="h-9 rounded-lg border border-[var(--hairline-strong)] bg-[var(--bg-surface)] px-4 text-sm font-medium text-[var(--ink-primary)]"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={Boolean(busyMsg)}
            onClick={handleConfirmDeleteUnit}
            className="h-9 rounded-lg bg-[var(--mastery-critical)] px-4 text-sm font-medium text-white hover:opacity-90 disabled:opacity-50"
          >
            Excluir unidade
          </button>
        </div>
      </ModalDialog>

      {/* Clear Single Lesson Plan Modal */}
      <ModalDialog
        open={Boolean(clearPlanTarget)}
        onClose={() => !busyMsg && setClearPlanTarget(null)}
        title="Limpar conteúdo detalhado da aula"
        description={
          clearPlanTarget
            ? `Isso removerá o plano em blocos da aula "${clearPlanTarget.title}" e a marcará como pendente para você refazer do zero.`
            : undefined
        }
        preventBackdropDismiss={Boolean(busyMsg)}
      >
        <div className="flex justify-end gap-2">
          <button
            type="button"
            autoFocus
            disabled={Boolean(busyMsg)}
            onClick={() => setClearPlanTarget(null)}
            className="h-9 rounded-lg border border-[var(--hairline-strong)] bg-[var(--bg-surface)] px-4 text-sm font-medium text-[var(--ink-primary)]"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={Boolean(busyMsg)}
            onClick={handleConfirmClearLessonPlan}
            className="h-9 rounded-lg bg-[var(--mastery-critical)] px-4 text-sm font-medium text-white hover:opacity-90 disabled:opacity-50"
          >
            Limpar conteúdo
          </button>
        </div>
      </ModalDialog>

      {/* Clear Full Roadmap Modal */}
      <ModalDialog
        open={clearRoadmapOpen}
        onClose={() => !busyMsg && setClearRoadmapOpen(false)}
        title="Limpar plano de aulas completo"
        description="Tem certeza que deseja excluir todas as unidades e aulas deste plano? Você poderá gerar um novo plano do zero em seguida."
        preventBackdropDismiss={Boolean(busyMsg)}
      >
        <div className="flex justify-end gap-2">
          <button
            type="button"
            autoFocus
            disabled={Boolean(busyMsg)}
            onClick={() => setClearRoadmapOpen(false)}
            className="h-9 rounded-lg border border-[var(--hairline-strong)] bg-[var(--bg-surface)] px-4 text-sm font-medium text-[var(--ink-primary)]"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={Boolean(busyMsg)}
            onClick={handleConfirmClearRoadmap}
            className="h-9 rounded-lg bg-[var(--mastery-critical)] px-4 text-sm font-medium text-white hover:opacity-90 disabled:opacity-50"
          >
            Excluir plano completo
          </button>
        </div>
      </ModalDialog>
    </div>
  );
}
