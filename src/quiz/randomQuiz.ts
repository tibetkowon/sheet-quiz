import type { FolderSheet } from "../sheets/folderQuestions";
import { createAttemptId, createSetFingerprint } from "../sheets/fingerprint";
import type { Question } from "../types/question";
import { createInitialProgress } from "../types/progress";
import type { StudyAttempt } from "../types/studyAttempt";
import { isSubmitted, randomSourceId } from "./attemptRounds";

// Fisher–Yates. 원본은 바꾸지 않고, 난수 함수는 호출자가 넘긴다.
export function pickRandom<T>(items: readonly T[], count: number, random: () => number): T[] {
  const copy = items.slice();
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.min(i, Math.floor(random() * (i + 1)));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy.slice(0, Math.max(0, count));
}

// 확인했거나, 제출본에서 답을 고른 문제. 진행 중이고 확인하지 않은 답은 바뀔 수 있어 넣지 않는다.
export function answeredQuestionIds(attempts: StudyAttempt[]): Set<string> {
  const ids = new Set<string>();
  for (const attempt of attempts) {
    const submitted = isSubmitted(attempt);
    for (const p of attempt.progress) {
      if (p.checkedAt || (submitted && p.selectedAnswers.length > 0)) ids.add(p.questionId);
    }
  }
  return ids;
}

export interface FileQuestions {
  fileId: string;
  fileName: string;
  // sourceLabel을 채운 복사본이다.
  questions: Question[];
}

// 파일 단위로 묶고 출처를 붙인다. 탭 이름은 그 파일이 탭을 둘 이상 냈을 때만 넣는다.
export function groupQuestionsByFile(sheets: FolderSheet[]): FileQuestions[] {
  const groups = new Map<string, FileQuestions>();
  const tabCounts = new Map<string, number>();
  for (const { file } of sheets) tabCounts.set(file.id, (tabCounts.get(file.id) ?? 0) + 1);
  for (const { file, tab, questions } of sheets) {
    const group = groups.get(file.id) ?? { fileId: file.id, fileName: file.name, questions: [] };
    const prefix = (tabCounts.get(file.id) ?? 0) > 1 ? `${file.name} · ${tab.title}` : file.name;
    group.questions.push(...questions.map((q) => ({ ...q, sourceLabel: `${prefix} · ${q.questionNumber}번` })));
    groups.set(file.id, group);
  }
  return [...groups.values()];
}

export function createRandomAttempt({
  googleUserId,
  folderId,
  folderName,
  questions,
}: {
  googleUserId: string;
  folderId: string;
  folderName: string;
  questions: Question[];
}): StudyAttempt {
  const snapshot = questions.map((q, index) => ({ ...q, questionNumber: index + 1 }));
  const source = randomSourceId(folderId);
  const fingerprint = createSetFingerprint(snapshot);
  const now = new Date();
  return {
    id: `${createAttemptId(googleUserId, source, source, fingerprint)}:${now.getTime()}`,
    googleUserId,
    spreadsheetId: source,
    spreadsheetName: `랜덤 ${snapshot.length}문항`,
    sheetTabId: source,
    sheetTabName: "",
    parentFolderId: folderId,
    certificationFolderName: folderName,
    questionSetFingerprint: fingerprint,
    sourceModifiedTime: "",
    lastViewedIndex: 0,
    startedAt: now.toISOString(),
    updatedAt: now.toISOString(),
    progress: snapshot.map((q) => createInitialProgress(q.id)),
    questionSnapshot: snapshot,
  };
}
