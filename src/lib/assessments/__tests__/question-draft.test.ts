import { describe, expect, it } from "vitest";
import {
  createBlankQuestion,
  duplicateQuestionInList,
  moveQuestionInList,
} from "../question-draft";

describe("question-draft helpers", () => {
  it("creates blank multiple-choice and open-ended questions with valid defaults", () => {
    const mcq = createBlankQuestion({
      assessmentId: "a-1",
      topicId: "t-1",
      orderIndex: 0,
      questionType: "multiple_choice",
    });

    expect(mcq.id).toBeTruthy();
    expect(mcq.assessment_id).toBe("a-1");
    expect(mcq.topic_id).toBe("t-1");
    expect(mcq.question_type).toBe("multiple_choice");
    expect(mcq.options).toHaveLength(4);
    expect(mcq.correct_option_index).toBe(0);
    expect(mcq.expected_answer).toBeNull();
    expect(mcq.rubric).toBeNull();

    const open = createBlankQuestion({
      assessmentId: "a-1",
      topicId: null,
      orderIndex: 1,
      questionType: "open_ended",
    });

    expect(open.question_type).toBe("open_ended");
    expect(open.options).toBeNull();
    expect(open.correct_option_index).toBeNull();
    expect(open.expected_answer).toBeTruthy();
    expect(open.rubric?.excellent).toBeTruthy();
  });

  it("duplicates a question immediately after the source without sharing nested objects", () => {
    const first = createBlankQuestion({
      assessmentId: "a-1",
      topicId: "t-1",
      orderIndex: 0,
      questionType: "multiple_choice",
    });
    const second = createBlankQuestion({
      assessmentId: "a-1",
      topicId: "t-1",
      orderIndex: 1,
      questionType: "open_ended",
    });

    const duplicated = duplicateQuestionInList([first, second], first.id);
    expect(duplicated).toHaveLength(3);
    expect(duplicated[0].id).toBe(first.id);
    expect(duplicated[1].id).not.toBe(first.id);
    expect(duplicated[2].id).toBe(second.id);

    // Ensure deep clone of options array/items
    duplicated[1].options![0].label = "Alterada";
    expect(first.options![0].label).toBe("Alternativa A");

    // Unknown ID leaves list unchanged
    expect(duplicateQuestionInList([first, second], "missing")).toEqual([
      first,
      second,
    ]);
  });

  it("moves questions up and down safely while respecting boundaries", () => {
    const q1 = createBlankQuestion({
      assessmentId: "a-1",
      topicId: null,
      orderIndex: 0,
      questionType: "multiple_choice",
    });
    const q2 = createBlankQuestion({
      assessmentId: "a-1",
      topicId: null,
      orderIndex: 1,
      questionType: "open_ended",
    });
    const q3 = createBlankQuestion({
      assessmentId: "a-1",
      topicId: null,
      orderIndex: 2,
      questionType: "multiple_choice",
    });

    const movedDown = moveQuestionInList([q1, q2, q3], q1.id, 1);
    expect(movedDown.map((q) => q.id)).toEqual([q2.id, q1.id, q3.id]);

    const movedUp = moveQuestionInList(movedDown, q3.id, -1);
    expect(movedUp.map((q) => q.id)).toEqual([q2.id, q3.id, q1.id]);

    // Out-of-bounds moves are no-ops
    expect(moveQuestionInList([q1, q2, q3], q1.id, -1).map((q) => q.id)).toEqual([
      q1.id,
      q2.id,
      q3.id,
    ]);
    expect(moveQuestionInList([q1, q2, q3], q3.id, 1).map((q) => q.id)).toEqual([
      q1.id,
      q2.id,
      q3.id,
    ]);
  });
});
