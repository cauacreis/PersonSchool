import type { TimeBaseline } from "@/types/domain";

export const DEFAULT_TIME_BASELINE: TimeBaseline = {
  lessonMin: 45,
  assessmentMin: 40,
  openEndedPer10Min: 25,
};

function clampInt(
  value: unknown,
  min: number,
  max: number,
  fallback: number
): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, Math.round(value)));
}

export function normalizeTimeBaseline(raw: unknown): TimeBaseline {
  if (!raw || typeof raw !== "object") {
    return { ...DEFAULT_TIME_BASELINE };
  }
  const obj = raw as Record<string, unknown>;
  return {
    lessonMin: clampInt(
      obj.lessonMin,
      10,
      240,
      DEFAULT_TIME_BASELINE.lessonMin
    ),
    assessmentMin: clampInt(
      obj.assessmentMin,
      10,
      240,
      DEFAULT_TIME_BASELINE.assessmentMin
    ),
    openEndedPer10Min: clampInt(
      obj.openEndedPer10Min,
      5,
      180,
      DEFAULT_TIME_BASELINE.openEndedPer10Min
    ),
  };
}

export function formatRecoveredMinutes(totalMinutes: number): string {
  const safe = Number.isFinite(totalMinutes)
    ? Math.max(0, Math.round(totalMinutes))
    : 0;
  if (safe < 60) {
    return `${safe}min`;
  }
  const hours = Math.floor(safe / 60);
  const mins = safe % 60;
  return mins === 0 ? `${hours}h` : `${hours}h ${mins}min`;
}

export interface RecoveredWorkCounts {
  detailedLessons: number;
  quickLessons: number;
  generatedAssessments: number;
  aiGradedOpenEndedAnswers: number;
}

export interface RecoveredTimeSummary {
  totalMinutes: number;
  formattedLabel: string;
  lessonsCount: number;
  assessmentsCount: number;
  openEndedCount: number;
  breakdown: {
    lessonsMinutes: number;
    assessmentsMinutes: number;
    gradingMinutes: number;
  };
}

export function calculateRecoveredMinutes(
  counts: RecoveredWorkCounts,
  baseline: TimeBaseline = DEFAULT_TIME_BASELINE
): RecoveredTimeSummary {
  const detailed = Math.max(0, Math.round(counts.detailedLessons || 0));
  const quick = Math.max(0, Math.round(counts.quickLessons || 0));
  const assessmentsCount = Math.max(
    0,
    Math.round(counts.generatedAssessments || 0)
  );
  const openEndedCount = Math.max(
    0,
    Math.round(counts.aiGradedOpenEndedAnswers || 0)
  );

  const lessonsCount = detailed + quick;
  const lessonsMinutes = lessonsCount * baseline.lessonMin;
  const assessmentsMinutes = assessmentsCount * baseline.assessmentMin;
  const gradingMinutes = Math.round(
    (openEndedCount / 10) * baseline.openEndedPer10Min
  );
  const totalMinutes = lessonsMinutes + assessmentsMinutes + gradingMinutes;

  return {
    totalMinutes,
    formattedLabel: formatRecoveredMinutes(totalMinutes),
    lessonsCount,
    assessmentsCount,
    openEndedCount,
    breakdown: {
      lessonsMinutes,
      assessmentsMinutes,
      gradingMinutes,
    },
  };
}
