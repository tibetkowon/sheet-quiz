import { describe, expect, it } from "vitest";
import {
  checkAnswer,
  createNewAttempt,
  markFirstViewed,
  markHeld,
  moveToIndex,
  refreshExplanations,
  toggleHeld,
  restartAttempt,
  selectSingleAnswer,
  submitAttempt,
  toggleMultipleAnswer,
  toggleReviewMarked,
} from "./attemptActions";
import type { StudyAttempt } from "../types/studyAttempt";
import type { Question } from "../types/question";
import type { StudyResult } from "../types/studyAttempt";

function makeAttempt(): StudyAttempt {
  return {
    id: "attempt-1",
    googleUserId: "user-1",
    spreadsheetId: "sheet-1",
    spreadsheetName: "실전 모의고사 1",
    sheetTabId: "0",
    sheetTabName: "문제은행",
    parentFolderId: "cert-1",
    certificationFolderName: "AWS",
    questionSetFingerprint: "fp-1",
    sourceModifiedTime: "2026-09-01T00:00:00.000Z",
    lastViewedIndex: 0,
    startedAt: "2026-09-04T00:00:00.000Z",
    updatedAt: "2026-09-04T00:00:00.000Z",
    progress: [
      {
        questionId: "q1",
        selectedAnswers: [],
        status: "UNSEEN",
        reviewMarked: false,
        updatedAt: "2026-09-04T00:00:00.000Z",
      },
      {
        questionId: "q2",
        selectedAnswers: ["A"],
        status: "ANSWERED",
        reviewMarked: false,
        updatedAt: "2026-09-04T00:00:00.000Z",
      },
    ],
  };
}

describe("selectSingleAnswer", () => {
  it("replaces the selection and marks the question answered", () => {
    const result = selectSingleAnswer(makeAttempt(), "q1", "B");
    const progress = result.progress.find((p) => p.questionId === "q1")!;
    expect(progress.selectedAnswers).toEqual(["B"]);
    expect(progress.status).toBe("ANSWERED");
    expect(progress.answeredAt).toBeDefined();
  });

  it("does not mutate the original attempt", () => {
    const original = makeAttempt();
    selectSingleAnswer(original, "q1", "B");
    expect(original.progress.find((p) => p.questionId === "q1")!.selectedAnswers).toEqual([]);
  });
});

describe("toggleMultipleAnswer", () => {
  it("adds an option not yet selected", () => {
    const result = toggleMultipleAnswer(makeAttempt(), "q1", "A");
    const progress = result.progress.find((p) => p.questionId === "q1")!;
    expect(progress.selectedAnswers).toEqual(["A"]);
    expect(progress.status).toBe("ANSWERED");
  });

  it("removes an option already selected, reverting to UNSEEN when empty", () => {
    const result = toggleMultipleAnswer(makeAttempt(), "q2", "A");
    const progress = result.progress.find((p) => p.questionId === "q2")!;
    expect(progress.selectedAnswers).toEqual([]);
    expect(progress.status).toBe("UNSEEN");
  });
});

describe("markHeld", () => {
  it("sets status to SKIPPED and clears the selected answers", () => {
    const result = markHeld(makeAttempt(), "q2");
    const progress = result.progress.find((p) => p.questionId === "q2")!;
    expect(progress.status).toBe("SKIPPED");
    expect(progress.selectedAnswers).toEqual([]);
  });

  it("returns the exact same attempt reference when already SKIPPED", () => {
    const once = markHeld(makeAttempt(), "q2");
    const twice = markHeld(once, "q2");
    expect(twice).toBe(once);
  });
});

describe("toggleHeld", () => {
  it("holds a question and clears its answers, then releases it back to unseen", () => {
    const held = toggleHeld(makeAttempt(), "q2");
    const heldProgress = held.progress.find((p) => p.questionId === "q2")!;
    expect(heldProgress.status).toBe("SKIPPED");
    expect(heldProgress.selectedAnswers).toEqual([]);

    const released = toggleHeld(held, "q2");
    const releasedProgress = released.progress.find((p) => p.questionId === "q2")!;
    expect(releasedProgress.status).toBe("UNSEEN");
    expect(releasedProgress.selectedAnswers).toEqual([]);
  });
});

describe("toggleReviewMarked", () => {
  it("flips reviewMarked on and back off", () => {
    const once = toggleReviewMarked(makeAttempt(), "q1");
    expect(once.progress.find((p) => p.questionId === "q1")!.reviewMarked).toBe(true);
    const twice = toggleReviewMarked(once, "q1");
    expect(twice.progress.find((p) => p.questionId === "q1")!.reviewMarked).toBe(false);
  });
});

describe("markFirstViewed", () => {
  it("sets firstViewedAt only the first time", () => {
    const once = markFirstViewed(makeAttempt(), "q1");
    const firstTimestamp = once.progress.find((p) => p.questionId === "q1")!.firstViewedAt;
    expect(firstTimestamp).toBeDefined();

    const twice = markFirstViewed(once, "q1");
    expect(twice.progress.find((p) => p.questionId === "q1")!.firstViewedAt).toBe(firstTimestamp);
  });

  it("returns the exact same attempt reference when already viewed (no-op)", () => {
    const once = markFirstViewed(makeAttempt(), "q1");
    const twice = markFirstViewed(once, "q1");
    expect(twice).toBe(once);
  });
});

describe("moveToIndex", () => {
  it("updates lastViewedIndex", () => {
    const result = moveToIndex(makeAttempt(), 1);
    expect(result.lastViewedIndex).toBe(1);
  });

  it("returns the exact same attempt reference when the index is unchanged", () => {
    const attempt = makeAttempt();
    const result = moveToIndex(attempt, attempt.lastViewedIndex);
    expect(result).toBe(attempt);
  });
});

describe("checkAnswer", () => {
  it("답이 있는 문제에 checkedAt을 기록합니다", () => {
    const result = checkAnswer(makeAttempt(), "q2");
    expect(result.progress[1].checkedAt).toEqual(expect.any(String));
    expect(result.progress[1].selectedAnswers).toEqual(["A"]);
  });

  it("답이 없으면 같은 객체를 돌려줍니다", () => {
    const attempt = makeAttempt();
    expect(checkAnswer(attempt, "q1")).toBe(attempt);
  });

  it("이미 확인했으면 같은 객체를 돌려줍니다", () => {
    const checked = checkAnswer(makeAttempt(), "q2");
    expect(checkAnswer(checked, "q2")).toBe(checked);
  });

  it("확인 후에는 단일 선택, 복수 토글, 보류가 바뀌지 않습니다", () => {
    const checked = checkAnswer(makeAttempt(), "q2");
    expect(selectSingleAnswer(checked, "q2", "B")).toBe(checked);
    expect(toggleMultipleAnswer(checked, "q2", "B")).toBe(checked);
    expect(markHeld(checked, "q2")).toBe(checked);
    expect(toggleHeld(checked, "q2")).toBe(checked);
  });

  it("확인 후에도 다시 볼 문제 표시는 바꿀 수 있습니다", () => {
    const checked = checkAnswer(makeAttempt(), "q2");
    const result = toggleReviewMarked(checked, "q2");
    expect(result.progress[1].reviewMarked).toBe(true);
    expect(result.progress[1].checkedAt).toBe(checked.progress[1].checkedAt);
  });
});

describe("restartAttempt", () => {
  it("checkedAt을 지우고 startedAt을 새로 기록합니다", () => {
    const checked = checkAnswer(makeAttempt(), "q2");
    const result = restartAttempt(checked);
    expect(result.progress[1].checkedAt).toBeUndefined();
    expect(result.startedAt).not.toBe("2026-09-04T00:00:00.000Z");
  });

  it("resets every question's progress and lastViewedIndex", () => {
    const result = restartAttempt(makeAttempt());
    expect(result.lastViewedIndex).toBe(0);
    for (const p of result.progress) {
      expect(p.selectedAnswers).toEqual([]);
      expect(p.status).toBe("UNSEEN");
      expect(p.reviewMarked).toBe(false);
      expect(p.firstViewedAt).toBeUndefined();
      expect(p.answeredAt).toBeUndefined();
    }
  });
});

function makeResult(): StudyResult {
  return {
    scorePercent: 100,
    correctCount: 2,
    incorrectCount: 0,
    unansweredCount: 0,
    categoryStats: [],
    difficultyStats: [],
  };
}

describe("submitAttempt", () => {
  it("stamps the result and submittedAt", () => {
    const result = submitAttempt(makeAttempt(), makeResult());
    expect(result.result).toEqual(makeResult());
    expect(result.submittedAt).toBeDefined();
    expect(() => new Date(result.submittedAt as string).toISOString()).not.toThrow();
  });

  it("does not mutate the original attempt", () => {
    const original = makeAttempt();
    submitAttempt(original, makeResult());
    expect(original.result).toBeUndefined();
    expect(original.submittedAt).toBeUndefined();
  });
});

function makeSnapshotQuestion(id: string, overrides: Partial<Question> = {}): Question {
  return {
    id,
    sourceRow: 2,
    questionNumber: 1,
    difficulty: "MEDIUM",
    type: "SINGLE",
    requiredAnswerCount: 1,
    text: "본문",
    options: [
      { key: "A", text: "보기 가", explanation: "옛 A 설명" },
      { key: "B", text: "보기 나", explanation: "옛 B 설명" },
    ],
    correctAnswers: ["A"],
    explanation: "옛 해설",
    keyPoints: ["옛 공식"],
    relatedTopics: ["옛 주제"],
    sourceUrl: "https://old.example.com",
    ...overrides,
  };
}

describe("refreshExplanations", () => {
  function makeSubmitted(): StudyAttempt {
    const attempt = checkAnswer(makeAttempt(), "q2");
    return {
      ...submitAttempt(attempt, makeResult()),
      questionSnapshot: [makeSnapshotQuestion("q1"), makeSnapshotQuestion("q2", { questionNumber: 2 })],
    };
  }

  it("시트의 보기가 더 적어도 예외 없이 갱신합니다", () => {
    const attempt = makeSubmitted();
    const old = attempt.questionSnapshot![0];
    const last = old.options[old.options.length - 1];

    const result = refreshExplanations(attempt, [{ ...old, options: old.options.slice(0, -1) }]);

    expect(result.questionSnapshot![0].options.at(-1)).toEqual({ ...last, explanation: undefined });
  });

  it("해설 필드만 바꾸고 답, 확인 상태, 결과, updatedAt, 문제 순서는 유지합니다", () => {
    const attempt = makeSubmitted();
    const fresh = [
      makeSnapshotQuestion("q2", {
        questionNumber: 2,
        explanation: "새 해설",
        keyPoints: ["새 공식"],
        relatedTopics: ["새 주제: 설명"],
        sourceUrl: "https://new.example.com",
        options: [
          { key: "B", text: "보기 나", explanation: "새 B 설명" },
          { key: "A", text: "보기 가", explanation: "새 A 설명" },
        ],
      }),
      makeSnapshotQuestion("q1", { explanation: "q1 새 해설" }),
    ];

    const result = refreshExplanations(attempt, fresh);

    expect(result.progress).toBe(attempt.progress);
    expect(result.result).toBe(attempt.result);
    expect(result.submittedAt).toBe(attempt.submittedAt);
    expect(result.updatedAt).toBe(attempt.updatedAt);
    expect(result.questionSnapshot?.map((q) => q.id)).toEqual(["q1", "q2"]);
    const q2 = result.questionSnapshot![1];
    expect(q2).toMatchObject({
      explanation: "새 해설",
      keyPoints: ["새 공식"],
      relatedTopics: ["새 주제: 설명"],
      sourceUrl: "https://new.example.com",
      text: "본문",
      correctAnswers: ["A"],
    });
    expect(q2.options.map((o) => [o.key, o.text, o.explanation])).toEqual([
      ["A", "보기 가", "새 A 설명"],
      ["B", "보기 나", "새 B 설명"],
    ]);
  });

  it("시트에서 지운 값은 지웁니다", () => {
    const attempt = makeSubmitted();
    const fresh = [
      makeSnapshotQuestion("q1", {
        explanation: "",
        keyPoints: undefined,
        relatedTopics: undefined,
        sourceUrl: undefined,
        options: [
          { key: "A", text: "보기 가" },
          { key: "B", text: "보기 나" },
        ],
      }),
    ];
    const q1 = refreshExplanations(attempt, fresh).questionSnapshot![0];
    expect(q1.explanation).toBe("");
    expect(q1.keyPoints).toBeUndefined();
    expect(q1.relatedTopics).toBeUndefined();
    expect(q1.sourceUrl).toBeUndefined();
    expect(q1.options[0].explanation).toBeUndefined();
  });

  it("시트에 없는 문제와 바뀐 것이 없는 경우에는 같은 객체를 돌려줍니다", () => {
    const attempt = makeSubmitted();
    expect(refreshExplanations(attempt, [makeSnapshotQuestion("zzz")])).toBe(attempt);
    expect(refreshExplanations(attempt, attempt.questionSnapshot!)).toBe(attempt);
  });

  it("스냅샷이 없으면 같은 객체를 돌려줍니다", () => {
    const attempt = makeAttempt();
    expect(refreshExplanations(attempt, [makeSnapshotQuestion("q1")])).toBe(attempt);
  });
});

describe("createNewAttempt", () => {
  const questions = [makeSnapshotQuestion("q2", { questionNumber: 2 })];
  const submitted = (): StudyAttempt => ({
    ...makeAttempt(),
    id: "user-1:sheet-1:0:fp-1",
    questionSnapshot: [makeSnapshotQuestion("q1"), makeSnapshotQuestion("q2", { questionNumber: 2 })],
    submittedAt: "2026-09-05T00:00:00.000Z",
    result: {
      scorePercent: 50,
      correctCount: 1,
      incorrectCount: 1,
      unansweredCount: 0,
      categoryStats: [],
      difficultyStats: [],
    },
    lastViewedQuestionId: "q2",
    lastViewedIndex: 1,
    progress: [
      { questionId: "q1", selectedAnswers: ["A"], status: "ANSWERED", reviewMarked: true, personalMemo: "메모", checkedAt: "2026-09-05T00:00:00.000Z", updatedAt: "2026-09-05T00:00:00.000Z" },
      { questionId: "q2", selectedAnswers: ["B"], status: "ANSWERED", reviewMarked: false, updatedAt: "2026-09-05T00:00:00.000Z" },
    ],
  });

  it("1회차 ID에 시각을 붙인 새 ID를 만들고 원본 객체는 바꾸지 않는다", () => {
    const source = submitted();
    const before = structuredClone(source);
    const next = createNewAttempt(source, source.questionSnapshot!);
    expect(next.id).toMatch(/^user-1:sheet-1:0:fp-1:\d+$/);
    expect(next.id).not.toBe(source.id);
    expect(source).toEqual(before);
  });

  it("접미사가 붙은 원본에서도 기본 ID에 시각만 하나 붙인다", () => {
    const source = { ...submitted(), id: "user-1:sheet-1:0:fp-1:1700000000000" };
    expect(createNewAttempt(source, source.questionSnapshot!).id).toMatch(
      /^user-1:sheet-1:0:fp-1:\d+$/,
    );
  });

  it("답·확인·결과·제출 시각·메모를 새로 시작한다", () => {
    const source = submitted();
    const next = createNewAttempt(source, source.questionSnapshot!);
    expect(next.result).toBeUndefined();
    expect(next.submittedAt).toBeUndefined();
    expect(next.lastViewedQuestionId).toBeUndefined();
    expect(next.lastViewedIndex).toBe(0);
    expect(next.startedAt).not.toBe(source.startedAt);
    for (const p of next.progress) {
      expect(p).toMatchObject({ selectedAnswers: [], status: "UNSEEN", reviewMarked: false });
      expect(p.checkedAt).toBeUndefined();
      expect(p.personalMemo).toBeUndefined();
    }
  });

  it("스냅샷과 진행 상태를 넘긴 문제에 맞춘다", () => {
    const next = createNewAttempt(submitted(), questions);
    expect(next.questionSnapshot).toEqual(questions);
    expect(next.progress.map((p) => p.questionId)).toEqual(["q2"]);
  });

  it("전체 회차에는 retryOf가 없고 오답 풀이에는 원본 id가 들어간다", () => {
    const source = { ...submitted(), retryOf: "other" };
    expect(createNewAttempt(source, questions).retryOf).toBeUndefined();
    expect(createNewAttempt(source, questions, { retry: true }).retryOf).toBe(source.id);
  });
});
