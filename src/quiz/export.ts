import type { Question } from "../types/question";
import type { StudyAttempt } from "../types/studyAttempt";
import { formatIsoDate, formatIsoDateTime } from "../app/formatDate";
import { attemptTitle, isRandomAttempt, roundResultsFor, type RoundAttempt } from "./attemptRounds";
import { computeStudyResult, gradeAttempt } from "./grading";
import { REVIEW_SECTION, splitKeyword, wrongOptionTitle } from "./reviewSections";

// 오답 풀이는 회차가 아니고, 이전 회차를 읽지 못했으면(rounds가 비어 있음) 회차를 알 수 없다.
function roundOf(attempt: StudyAttempt, rounds: RoundAttempt[]): number | undefined {
  if (attempt.retryOf) return undefined;
  return rounds.find((r) => r.attempt.id === attempt.id)?.round;
}

export function resultFileName(
  attempt: StudyAttempt,
  round: number | undefined,
  extension: "md" | "json",
): string {
  const base = attemptTitle(attempt).fileName;
  const at = attempt.submittedAt ?? attempt.updatedAt;
  // 랜덤 풀기는 같은 날 여러 번 풀 수 있어 시각까지 넣는다(콜론은 파일 이름에 쓸 수 없다).
  const stamp = isRandomAttempt(attempt)
    ? formatIsoDateTime(at).replace(" ", "-").replace(":", "")
    : formatIsoDate(at);
  if (attempt.retryOf) return `${base}-오답다시풀기-${stamp}-result.${extension}`;
  if (isRandomAttempt(attempt)) return `${base}-${stamp}-result.${extension}`;
  return `${base}${round ? `-${round}회차` : ""}-result.${extension}`;
}

function summarize(attempt: StudyAttempt): string {
  const questions = attempt.questionSnapshot ?? [];
  const result = computeStudyResult(questions, attempt.progress);
  return `${result.scorePercent}% (${result.correctCount}/${questions.length})`;
}

function questionSections(question: Question, correctAnswers: string[]): string[] {
  const lines: string[] = [];
  const isCorrect = (key: string) => correctAnswers.includes(key);
  const correctNotes = question.options.filter((o) => isCorrect(o.key) && o.explanation);
  const wrongNotes = question.options.filter((o) => !isCorrect(o.key) && o.explanation);
  const section = (title: string, body: string[]) => lines.push(`#### ${title}`, ...body, "");

  if (question.explanation.trim() || correctNotes.length > 0) {
    section(REVIEW_SECTION.explanation, [
      ...(question.explanation.trim()
        ? // 줄바꿈 하나는 Markdown 미리보기에서 한 문단으로 붙는다.
          [question.explanation.replace(/\n+/g, "\n\n")]
        : []),
      ...correctNotes.map((o) => `${o.key}. ${o.explanation}`),
    ]);
  }
  if (wrongNotes.length > 0) {
    section(
      REVIEW_SECTION.wrongOptions,
      wrongNotes.map((o) => `- ${wrongOptionTitle(o.key)}: ${o.explanation}`),
    );
  }
  if (question.keyPoints?.length) {
    section(
      REVIEW_SECTION.keyPoints,
      question.keyPoints.map((point, index) => `${index + 1}. ${point}`),
    );
  }
  const related = (question.relatedTopics ?? []).map((item) => {
    const { keyword, description } = splitKeyword(item);
    return description ? `- ${keyword}: ${description}` : `- ${keyword}`;
  });
  if (related.length > 0 || question.sourceUrl) {
    section(REVIEW_SECTION.related, [
      ...related,
      ...(question.sourceUrl ? [`- 참고 URL: ${question.sourceUrl}`] : []),
    ]);
  }
  return lines;
}

export function buildResultMarkdown(
  attempt: StudyAttempt,
  questions: Question[],
  rounds: RoundAttempt[] = [],
): string {
  const result = computeStudyResult(questions, attempt.progress);
  const grades = gradeAttempt(questions, attempt.progress);
  const gradeByQuestionId = new Map(grades.map((g) => [g.questionId, g]));
  const round = roundOf(attempt, rounds);
  const upToThis = round ? rounds.filter((r) => r.round <= round) : [];
  const suffix = attempt.retryOf
    ? ` · 오답 다시 풀기 ${questions.length}문항`
    : round
      ? ` · ${round}회차`
      : "";

  const lines: string[] = [];
  lines.push(`# ${attemptTitle(attempt).display}${suffix}`);
  lines.push("");
  lines.push(`- 점수: ${result.scorePercent}% (${result.correctCount}/${questions.length})`);
  lines.push(`- 오답: ${result.incorrectCount} · 미응답: ${result.unansweredCount}`);
  lines.push(`- 제출 시각: ${attempt.submittedAt ?? "미제출"}`);
  lines.push("");
  if (upToThis.length > 1) {
    lines.push("## 회차 비교");
    upToThis.forEach((r) => {
      const date = formatIsoDate(r.attempt.submittedAt ?? r.attempt.updatedAt);
      const here = r.attempt.id === attempt.id ? " ← 이 파일" : "";
      lines.push(`- ${r.round}회차 · ${date} · ${summarize(r.attempt)}${here}`);
    });
    lines.push("");
  }
  lines.push("## 분류별 정답률");
  result.categoryStats.forEach((stat) => lines.push(`- ${stat.name}: ${stat.correct}/${stat.total}`));
  lines.push("");
  lines.push("## 난이도별 정답률");
  result.difficultyStats.forEach((stat) => lines.push(`- ${stat.name}: ${stat.correct}/${stat.total}`));
  lines.push("");
  lines.push("## 문제별 결과");
  questions.forEach((question) => {
    const grade = gradeByQuestionId.get(question.id);
    const label = !grade?.isAnswered ? "미응답" : grade.isCorrect ? "정답" : "오답";
    lines.push(`### ${question.questionNumber}. ${question.text} (${label})`);
    if (question.sourceLabel) lines.push(`- 출처: ${question.sourceLabel}`);
    const selected = grade?.selectedAnswers ?? [];
    lines.push(`- 내 선택: ${selected.length > 0 ? selected.join(", ") : "없음"} · 정답: ${question.correctAnswers.join(", ")}`);
    const previous = roundResultsFor(question.id, upToThis.filter((r) => r.round < (round ?? 0)));
    if (previous.length > 0) {
      const text = previous
        .map((p) => `${p.round}회차 ${p.label}${p.selected.length > 0 ? `(${p.selected.join(", ")})` : ""}`)
        .join(", ");
      lines.push(`- 이전 회차: ${text}`);
    }
    question.options.forEach((option) => {
      const isCorrectOption = question.correctAnswers.includes(option.key);
      const isSelected = selected.includes(option.key);
      const marker = isCorrectOption ? "✔" : isSelected ? "✘" : "-";
      lines.push(`- ${marker} ${option.key}. ${option.text}`);
    });
    lines.push("");
    lines.push(...questionSections(question, question.correctAnswers));
  });
  return lines.join("\n");
}

export function buildResultJson(
  attempt: StudyAttempt,
  questions: Question[],
  rounds: RoundAttempt[] = [],
): string {
  const result = computeStudyResult(questions, attempt.progress);
  const grades = gradeAttempt(questions, attempt.progress);
  const gradeByQuestionId = new Map(grades.map((g) => [g.questionId, g]));

  const payload = {
    certificationFolderName: attempt.certificationFolderName,
    spreadsheetName: attempt.spreadsheetName,
    sheetTabName: attempt.sheetTabName,
    round: roundOf(attempt, rounds) ?? null,
    retryOf: attempt.retryOf ?? null,
    submittedAt: attempt.submittedAt ?? null,
    result,
    questions: questions.map((question) => {
      const grade = gradeByQuestionId.get(question.id);
      return {
        questionNumber: question.questionNumber,
        ...(question.sourceLabel ? { sourceLabel: question.sourceLabel } : {}),
        text: question.text,
        category: question.category ?? null,
        difficulty: question.difficulty,
        selectedAnswers: grade?.selectedAnswers ?? [],
        correctAnswers: question.correctAnswers,
        isCorrect: grade?.isCorrect ?? false,
        explanation: question.explanation,
        options: question.options.map((o) => ({
          key: o.key,
          text: o.text,
          explanation: o.explanation ?? null,
        })),
        keyPoints: question.keyPoints ?? [],
      };
    }),
  };
  return JSON.stringify(payload, null, 2);
}

export function downloadTextFile(filename: string, content: string, mimeType: string): void {
  const anchor = document.createElement("a");
  anchor.href = `data:${mimeType};charset=utf-8,${encodeURIComponent(content)}`;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
}
