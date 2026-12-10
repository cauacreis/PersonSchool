import { describe, expect, it } from "vitest";
import {
  calculateRecoveredMinutes,
  DEFAULT_TIME_BASELINE,
  formatRecoveredMinutes,
  normalizeTimeBaseline,
} from "@/lib/analytics/time-saved";

describe("time-saved analytics helpers", () => {
  it("normalizes and clamps custom teacher time baselines safely", () => {
    expect(normalizeTimeBaseline(null)).toEqual(DEFAULT_TIME_BASELINE);
    expect(
      normalizeTimeBaseline({
        lessonMin: 2,
        assessmentMin: 500,
        openEndedPer10Min: 30,
      })
    ).toEqual({
      lessonMin: 10,
      assessmentMin: 240,
      openEndedPer10Min: 30,
    });
  });

  it("formats minutes cleanly into PT-BR labels", () => {
    expect(formatRecoveredMinutes(0)).toBe("0min");
    expect(formatRecoveredMinutes(45)).toBe("45min");
    expect(formatRecoveredMinutes(120)).toBe("2h");
    expect(formatRecoveredMinutes(750)).toBe("12h 30min");
  });

  it("calculates recovered minutes accurately from real counts and baseline", () => {
    const summary = calculateRecoveredMinutes(
      {
        detailedLessons: 4,
        quickLessons: 2,
        generatedAssessments: 3,
        aiGradedOpenEndedAnswers: 40,
      },
      { lessonMin: 45, assessmentMin: 40, openEndedPer10Min: 25 }
    );

    expect(summary.lessonsCount).toBe(6);
    expect(summary.breakdown.lessonsMinutes).toBe(270);
    expect(summary.breakdown.assessmentsMinutes).toBe(120);
    expect(summary.breakdown.gradingMinutes).toBe(100);
    expect(summary.totalMinutes).toBe(490);
    expect(summary.formattedLabel).toBe("8h 10min");
  });
});
