import type { SubmissionAnswerRecord, SubmissionRecord } from "@/types/domain";

export async function saveSubmissionAnswerGradeClient(params: {
  submissionId: string;
  questionId: string;
  answerId: string | null;
  teacherOverrideScore: number | null;
  teacherOverrideNote: string | null;
}): Promise<{
  ok: boolean;
  answer?: SubmissionAnswerRecord;
  totalScorePct?: number | null;
  status?: SubmissionRecord["status"];
  error?: string;
}> {
  const url = params.answerId
    ? `/api/submissions/${params.submissionId}/answers/${params.answerId}`
    : `/api/submissions/${params.submissionId}/answers`;
  const method = params.answerId ? "PATCH" : "PUT";

  const res = await fetch(url, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      questionId: params.questionId,
      teacherOverrideScore: params.teacherOverrideScore,
      teacherOverrideNote: params.teacherOverrideNote,
    }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    return { ok: false, error: body.error || "Não foi possível salvar revisão." };
  }
  return {
    ok: true,
    answer: body.answer as SubmissionAnswerRecord,
    totalScorePct: body.totalScorePct ?? null,
    status: body.status,
  };
}

export async function regradeSubmissionClient(submissionId: string): Promise<{
  ok: boolean;
  submission?: SubmissionRecord;
  answers?: SubmissionAnswerRecord[];
  error?: string;
}> {
  const res = await fetch(`/api/submissions/${submissionId}/regrade`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ includeManual: false }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    return { ok: false, error: body.error || "Erro ao reprocessar correção." };
  }
  return {
    ok: true,
    submission: body.submission as SubmissionRecord,
    answers: (body.answers || []) as SubmissionAnswerRecord[],
  };
}
