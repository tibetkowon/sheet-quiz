import type { StudyAttempt, StudyResult } from "../types/studyAttempt";
import type { QuestionProgress } from "../types/progress";
import type { Question } from "../types/question";
import { createInitialProgress } from "../types/progress";
import { createAttemptId } from "../sheets/fingerprint";

function nowIso(): string {
  return new Date().toISOString();
}

function updateProgress(
  attempt: StudyAttempt,
  questionId: string,
  updater: (progress: QuestionProgress) => QuestionProgress,
): StudyAttempt {
  const index = attempt.progress.findIndex((p) => p.questionId === questionId);
  if (index === -1) return attempt;
  const updated = updater(attempt.progress[index]);
  if (updated === attempt.progress[index]) return attempt;
  const progress = attempt.progress.slice();
  progress[index] = updated;
  return { ...attempt, progress, updatedAt: nowIso() };
}

export function selectSingleAnswer(
  attempt: StudyAttempt,
  questionId: string,
  optionKey: string,
): StudyAttempt {
  return updateProgress(attempt, questionId, (p) =>
    p.checkedAt
      ? p
      : {
          ...p,
          selectedAnswers: [optionKey],
          status: "ANSWERED",
          answeredAt: nowIso(),
        },
  );
}

export function toggleMultipleAnswer(
  attempt: StudyAttempt,
  questionId: string,
  optionKey: string,
): StudyAttempt {
  return updateProgress(attempt, questionId, (p) => {
    if (p.checkedAt) return p;
    const alreadySelected = p.selectedAnswers.includes(optionKey);
    const selectedAnswers = alreadySelected
      ? p.selectedAnswers.filter((key) => key !== optionKey)
      : [...p.selectedAnswers, optionKey];
    return {
      ...p,
      selectedAnswers,
      status: selectedAnswers.length > 0 ? "ANSWERED" : "UNSEEN",
      answeredAt: selectedAnswers.length > 0 ? nowIso() : p.answeredAt,
    };
  });
}

export function markHeld(attempt: StudyAttempt, questionId: string): StudyAttempt {
  // 나중에 풀기는 지금 고른 답을 비우고 보류로 돌린다.
  return updateProgress(attempt, questionId, (p) =>
    p.checkedAt || (p.status === "SKIPPED" && p.selectedAnswers.length === 0)
      ? p
      : { ...p, status: "SKIPPED", selectedAnswers: [] },
  );
}

// 이미 보류면 풀지 않은 상태로 되돌리고, 아니면 보류로 만든다.
export function toggleHeld(attempt: StudyAttempt, questionId: string): StudyAttempt {
  const progress = attempt.progress.find((p) => p.questionId === questionId);
  if (progress?.status === "SKIPPED") {
    return updateProgress(attempt, questionId, (p) => ({ ...p, status: "UNSEEN" }));
  }
  return markHeld(attempt, questionId);
}

export function checkAnswer(attempt: StudyAttempt, questionId: string): StudyAttempt {
  return updateProgress(attempt, questionId, (p) =>
    p.checkedAt || p.selectedAnswers.length === 0 ? p : { ...p, checkedAt: nowIso() },
  );
}

export function toggleReviewMarked(attempt: StudyAttempt, questionId: string): StudyAttempt {
  return updateProgress(attempt, questionId, (p) => ({ ...p, reviewMarked: !p.reviewMarked }));
}

export function markFirstViewed(attempt: StudyAttempt, questionId: string): StudyAttempt {
  return updateProgress(attempt, questionId, (p) =>
    p.firstViewedAt ? p : { ...p, firstViewedAt: nowIso() },
  );
}

export function moveToIndex(attempt: StudyAttempt, index: number): StudyAttempt {
  if (index === attempt.lastViewedIndex) return attempt;
  return { ...attempt, lastViewedIndex: index, updatedAt: nowIso() };
}

export function restartAttempt(attempt: StudyAttempt): StudyAttempt {
  return {
    ...attempt,
    result: undefined,
    submittedAt: undefined,
    progress: attempt.progress.map((p) => ({
      questionId: p.questionId,
      selectedAnswers: [],
      status: "UNSEEN",
      reviewMarked: false,
      updatedAt: nowIso(),
    })),
    lastViewedIndex: 0,
    startedAt: nowIso(),
    updatedAt: nowIso(),
  };
}

export function submitAttempt(attempt: StudyAttempt, result: StudyResult): StudyAttempt {
  const timestamp = nowIso();
  return { ...attempt, result, submittedAt: timestamp, updatedAt: timestamp };
}

function sameExplanations(a: Question, b: Question): boolean {
  return (
    a.explanation === b.explanation &&
    a.sourceUrl === b.sourceUrl &&
    JSON.stringify(a.keyPoints) === JSON.stringify(b.keyPoints) &&
    JSON.stringify(a.relatedTopics) === JSON.stringify(b.relatedTopics) &&
    a.options.every(
      (option) => option.explanation === b.options.find((o) => o.key === option.key)?.explanation,
    )
  );
}

function refreshQuestion(old: Question, fresh: Question): Question {
  return {
    ...old,
    options: old.options.map((option) => ({
      ...option,
      explanation: fresh.options.find((o) => o.key === option.key)?.explanation,
    })),
    explanation: fresh.explanation,
    keyPoints: fresh.keyPoints,
    relatedTopics: fresh.relatedTopics,
    sourceUrl: fresh.sourceUrl,
  };
}

// 제출본도 해설 필드만 시트의 최신 값으로 바꾼다. 답, 점수, updatedAt은 건드리지 않는다.
export function refreshExplanations(attempt: StudyAttempt, questions: Question[]): StudyAttempt {
  const snapshot = attempt.questionSnapshot;
  if (!snapshot) return attempt;
  const freshById = new Map(questions.map((q) => [q.id, q]));
  let changed = false;
  const refreshed = snapshot.map((old) => {
    const fresh = freshById.get(old.id);
    if (!fresh || sameExplanations(old, fresh)) return old;
    changed = true;
    return refreshQuestion(old, fresh);
  });
  return changed ? { ...attempt, questionSnapshot: refreshed } : attempt;
}

// 넘긴 문제로 새 attempt를 만든다. 오답 풀이(retry)만 retryOf에 지금 보는 attempt의 id를 남긴다.
export function createNewAttempt(
  source: StudyAttempt,
  questions: Question[],
  options: { retry?: boolean } = {},
): StudyAttempt {
  // 접미사가 계속 붙지 않도록 원본 id가 아니라 구성 요소로 기본 ID를 다시 만든다.
  const baseId = createAttemptId(
    source.googleUserId,
    source.spreadsheetId,
    source.sheetTabId,
    source.questionSetFingerprint,
  );
  const now = nowIso();
  return {
    ...source,
    id: `${baseId}:${Date.now()}`,
    result: undefined,
    submittedAt: undefined,
    lastViewedQuestionId: undefined,
    lastViewedIndex: 0,
    startedAt: now,
    updatedAt: now,
    progress: questions.map((q) => createInitialProgress(q.id)),
    questionSnapshot: questions,
    retryOf: options.retry ? source.id : undefined,
  };
}
