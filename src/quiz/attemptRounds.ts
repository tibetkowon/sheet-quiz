import type { StudyAttempt } from "../types/studyAttempt";
import { gradeQuestion } from "./grading";

const RANDOM_PREFIX = "random:";

// 실제 파일 ID와 겹치지 않아 파일별 배지와 회차 계산에 섞이지 않는다.
export function randomSourceId(folderId: string): string {
  return `${RANDOM_PREFIX}${folderId}`;
}

// 랜덤 풀기인지는 이 함수로만 판단한다.
export function isRandomAttempt(attempt: Pick<StudyAttempt, "spreadsheetId">): boolean {
  return attempt.spreadsheetId.startsWith(RANDOM_PREFIX);
}

export interface RoundInfo {
  round: number;
  inProgress: boolean;
}

export function isSubmitted(attempt: StudyAttempt): boolean {
  return Boolean(attempt.submittedAt || attempt.result);
}

// 옛 기록은 result만 있고 submittedAt이 없을 수 있다.
function submittedKey(attempt: StudyAttempt): string {
  return attempt.submittedAt ?? attempt.updatedAt;
}

export function compareSubmitted(a: StudyAttempt, b: StudyAttempt): number {
  return submittedKey(a).localeCompare(submittedKey(b)) || a.id.localeCompare(b.id);
}

// 같은 탭의 전체 풀이(retryOf 없음) 제출본을 제출 순으로 1부터 센다. 진행 중은 다음 번호다.
// 랜덤 풀기는 매번 다른 문제라 회차에서 뺀다.
export function computeRounds(
  attempts: StudyAttempt[],
  spreadsheetId: string,
  sheetTabId: string,
): Map<string, RoundInfo> {
  const full = attempts.filter(
    (a) => a.spreadsheetId === spreadsheetId && a.sheetTabId === sheetTabId && !a.retryOf && !isRandomAttempt(a),
  );
  const submitted = full.filter(isSubmitted).sort(compareSubmitted);
  const rounds = new Map<string, RoundInfo>();
  submitted.forEach((a, index) => rounds.set(a.id, { round: index + 1, inProgress: false }));
  for (const a of full) {
    if (!isSubmitted(a)) rounds.set(a.id, { round: submitted.length + 1, inProgress: true });
  }
  return rounds;
}

const DEFAULT_TAB_NAME = /^(시트|Sheet)\d+$/i;
// eslint-disable-next-line no-control-regex
const UNSAFE_FILE_CHARS = /[/\\:*?"<>|\u0000-\u001f\u007f]/g;

function sanitizeFileName(name: string): string {
  return name.replace(UNSAFE_FILE_CHARS, "-");
}

// display는 화면·제목용 원래 이름, fileName은 내려받는 파일 이름용(폴더 이름 제외, 쓸 수 없는 문자는 -)이다.
export function attemptTitle(attempt: StudyAttempt): { display: string; fileName: string } {
  const nameParts = [attempt.spreadsheetName];
  if (!DEFAULT_TAB_NAME.test(attempt.sheetTabName)) nameParts.push(attempt.sheetTabName);
  const name = nameParts.filter(Boolean).join(" · ");
  const display = [attempt.certificationFolderName, name].filter(Boolean).join(" · ");
  return { display, fileName: sanitizeFileName(name) || "풀이" };
}

// 풀이 시작 때 이어갈 기록: 같은 fingerprint의 전체 풀이 중 진행 중(가장 최근 수정) 우선, 없으면 가장 최근 제출본.
export function pickStartAttempt(
  attempts: StudyAttempt[],
  fingerprint: string,
): StudyAttempt | undefined {
  const full = attempts.filter((a) => a.questionSetFingerprint === fingerprint && !a.retryOf);
  const inProgress = full
    .filter((a) => !isSubmitted(a))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || a.id.localeCompare(b.id));
  if (inProgress.length > 0) return inProgress[0];
  return full.sort((a, b) => compareSubmitted(b, a))[0];
}

export interface RoundAttempt {
  attempt: StudyAttempt;
  round: number;
}

export function listSubmittedRounds(
  attempts: StudyAttempt[],
  spreadsheetId: string,
  sheetTabId: string,
): RoundAttempt[] {
  const rounds = computeRounds(attempts, spreadsheetId, sheetTabId);
  return attempts
    .flatMap((attempt) => {
      const info = rounds.get(attempt.id);
      return info && !info.inProgress ? [{ attempt, round: info.round }] : [];
    })
    .sort((a, b) => a.round - b.round);
}

export interface RoundQuestionResult {
  round: number;
  label: "정답" | "오답" | "미응답";
  selected: string[];
}

// 문제 ID가 같은 회차만 돌려준다(문제 구성이 달라진 회차의 같은 번호와 섞이지 않게).
export function roundResultsFor(questionId: string, rounds: RoundAttempt[]): RoundQuestionResult[] {
  return rounds.flatMap(({ attempt, round }) => {
    const question = attempt.questionSnapshot?.find((q) => q.id === questionId);
    const progress = attempt.progress.find((p) => p.questionId === questionId);
    if (!question || !progress) return [];
    const grade = gradeQuestion(question, progress);
    const label = !grade.isAnswered ? "미응답" : grade.isCorrect ? "정답" : "오답";
    return [{ round, label, selected: grade.selectedAnswers }];
  });
}
