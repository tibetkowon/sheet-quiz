// src/pages/ResultsPage.tsx
import { useCallback, useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { Badge } from "@astryxdesign/core/Badge";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { Collapsible } from "@astryxdesign/core/Collapsible";
import { Heading } from "@astryxdesign/core/Heading";
import { Link } from "@astryxdesign/core/Link";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { useLatestRequest } from "../app/useLatestRequest";
import { getAttempt } from "../storage/attemptRepo";
import { computeStudyResult, gradeAttempt } from "../quiz/grading";
import {
  buildResultJson,
  buildResultMarkdown,
  downloadTextFile,
  resultFileName,
} from "../quiz/export";
import { attemptTitle, listSubmittedRounds, roundResultsFor } from "../quiz/attemptRounds";
import { useTabAttempts } from "../quiz/useTabAttempts";
import { QuestionReview } from "../components/QuestionReview";
import { RetryWrongButton } from "../components/RetryWrongButton";
import { RoundComparison } from "../components/RoundComparison";
import { ErrorBanner } from "../components/ErrorBanner";
import { LoadingIndicator } from "../components/LoadingIndicator";
import { ProgressBar } from "../components/ProgressBar";
import { StatTile } from "../components/StatTile";
import { PageContainer } from "../components/PageContainer";
import type { StudyAttempt } from "../types/studyAttempt";
import { clampAttemptIndex } from "../quiz/clampAttemptIndex";

type ResultFilter = "all" | "correct" | "incorrect" | "unanswered" | "flagged";

const FILTERS: { key: ResultFilter; label: string }[] = [
  { key: "all", label: "전체" },
  { key: "correct", label: "정답" },
  { key: "incorrect", label: "오답" },
  { key: "unanswered", label: "미응답" },
  { key: "flagged", label: "다시 볼 문제" },
];

export default function ResultsPage() {
  const { attemptId } = useParams<{ attemptId: string }>();
  const [state, setState] = useState<"loading" | "not-found" | "error" | "ready">("loading");
  const [attempt, setAttempt] = useState<StudyAttempt | null>(null);

  const beginRequest = useLatestRequest(attemptId);

  const load = useCallback(() => {
    if (!attemptId) return;
    const isLatest = beginRequest();
    setState("loading");
    getAttempt(attemptId)
      .then((found) => {
        if (!isLatest()) return;
        if (
          !found ||
          !found.questionSnapshot ||
          found.questionSnapshot.length === 0 ||
          !found.result
        ) {
          setState("not-found");
          return;
        }
        setAttempt(clampAttemptIndex(found));
        setState("ready");
      })
      .catch(() => {
        if (!isLatest()) return;
        setState("error");
      });
  }, [attemptId, beginRequest]);

  useEffect(() => {
    load();
  }, [load]);

  if (state === "loading") {
    return (
      <PageContainer maxWidth="48rem">
        <LoadingIndicator />
      </PageContainer>
    );
  }

  if (state === "error") {
    return (
      <PageContainer maxWidth="48rem">
        <ErrorBanner message="풀이 기록을 불러오지 못했습니다." onRetry={load} />
      </PageContainer>
    );
  }

  if (state === "not-found" || !attempt || !attempt.result || !attempt.questionSnapshot) {
    return (
      <PageContainer maxWidth="48rem" className="break-keep [overflow-wrap:anywhere]">
        <VStack gap={3} align="start">
          <Text color="secondary" as="p">
            제출된 결과를 찾을 수 없습니다. 아직 제출하지 않았다면 문제풀이 화면으로 돌아가
            제출해주세요.
          </Text>
          <Link href="/folders" isStandalone weight="semibold">
            Drive 폴더로 이동
          </Link>
        </VStack>
      </PageContainer>
    );
  }

  return <ResultsPageContent attempt={attempt} questions={attempt.questionSnapshot} />;
}

function ResultsPageContent({
  attempt,
  questions,
}: {
  attempt: StudyAttempt;
  questions: NonNullable<StudyAttempt["questionSnapshot"]>;
}) {
  const [filter, setFilter] = useState<ResultFilter>("all");
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const tab = useTabAttempts(attempt);
  const isTabReady = tab.status === "ready";
  // 회차를 알기 전에 내려받으면 회차와 비교가 빠진 파일이 된다.
  const isTabLoading = tab.status === "loading";
  const otherAttempts = tab.attempts.filter((a) => a.id !== attempt.id);
  // 다른 기록을 읽지 못했으면 회차를 알 수 없으므로 이 결과만으로 보여주고 내보낸다.
  const rounds = isTabReady
    ? listSubmittedRounds([...otherAttempts, attempt], attempt.spreadsheetId, attempt.sheetTabId)
    : [];
  const round = attempt.retryOf ? undefined : rounds.find((r) => r.attempt.id === attempt.id)?.round;
  const subtitle = [
    attemptTitle(attempt).display,
    attempt.retryOf ? `오답 다시 풀기 ${questions.length}문항` : round ? `${round}회차` : "",
  ]
    .filter(Boolean)
    .join(" · ");

  const result = computeStudyResult(questions, attempt.progress);
  const downloadMarkdown = () => {
    downloadTextFile(
      resultFileName(attempt, round, "md"),
      buildResultMarkdown(attempt, questions, rounds),
      "text/markdown",
    );
  };

  const downloadJson = () => {
    downloadTextFile(
      resultFileName(attempt, round, "json"),
      buildResultJson(attempt, questions, rounds),
      "application/json",
    );
  };

  const progressByQuestionId = new Map(attempt.progress.map((p) => [p.questionId, p]));
  const grades = gradeAttempt(questions, attempt.progress);
  const gradeByQuestionId = new Map(grades.map((g) => [g.questionId, g]));
  const otherRounds = rounds.filter((r) => r.attempt.id !== attempt.id);
  const flaggedCount = attempt.progress.filter((p) => p.reviewMarked).length;

  const rows = questions.filter((question) => {
    const grade = gradeByQuestionId.get(question.id);
    const progress = progressByQuestionId.get(question.id);
    if (!grade) return false;
    if (filter === "correct") return grade.isCorrect;
    if (filter === "incorrect") return grade.isAnswered && !grade.isCorrect;
    if (filter === "unanswered") return !grade.isAnswered;
    if (filter === "flagged") return progress?.reviewMarked ?? false;
    return true;
  });

  return (
    <PageContainer maxWidth="48rem" className="break-keep [overflow-wrap:anywhere]">
      <VStack gap={6}>
        <VStack gap={1}>
          <Heading level={1}>풀이 결과</Heading>
          <Text color="secondary" as="p">
            {subtitle}
          </Text>
        </VStack>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <StatTile label="점수" value={`${result.scorePercent}%`} size="3xl" />
          <StatTile label="정답 / 전체" value={`${result.correctCount}/${questions.length}`} />
          <StatTile label="다시 볼 문제" value={flaggedCount} variant="red" />
        </div>

        {tab.status === "error" && (
          <ErrorBanner
            message="다른 회차 기록을 불러오지 못했습니다. 현재 결과는 그대로 볼 수 있습니다."
            onRetry={tab.reload}
          />
        )}
        {attempt.retryOf ? (
          <Link href={`/results/${attempt.retryOf}`}>원본 결과 보기</Link>
        ) : (
          <RoundComparison
            rounds={rounds}
            currentId={attempt.id}
            currentFingerprint={attempt.questionSetFingerprint}
          />
        )}

        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
          <StatBars
            title="분류별 정답률"
            stats={result.categoryStats.map((stat) => ({
              ...stat,
              displayName: stat.name,
              ariaLabel: `분류: ${stat.name}`,
            }))}
          />
          <StatBars
            title="난이도별 정답률"
            stats={result.difficultyStats.map((stat) => ({
              ...stat,
              displayName: `난이도 ${stat.name}`,
              ariaLabel: `난이도: ${stat.name}`,
            }))}
          />
        </div>

        <div className="flex flex-wrap gap-2.5">
          <Button label="Markdown 다운로드" isDisabled={isTabLoading} onClick={downloadMarkdown} />
          <Button label="JSON 다운로드" isDisabled={isTabLoading} onClick={downloadJson} />
        </div>
        <RetryWrongButton
          attempt={attempt}
          questions={questions}
          otherAttempts={otherAttempts}
          isReady={isTabReady}
        />

        <div className="flex flex-wrap gap-2">
          {FILTERS.map((f) => (
            <Button
              key={f.key}
              label={f.label}
              size="sm"
              variant={filter === f.key ? "primary" : "secondary"}
              aria-pressed={filter === f.key}
              onClick={() => setFilter(f.key)}
            />
          ))}
        </div>

        <VStack gap={3}>
          {rows.map((question) => {
            const grade = gradeByQuestionId.get(question.id)!;
            const progress = progressByQuestionId.get(question.id);
            const resultBadge = !grade.isAnswered
              ? ({ variant: "neutral", label: "미응답" } as const)
              : grade.isCorrect
                ? ({ variant: "success", label: "정답" } as const)
                : ({ variant: "error", label: "오답" } as const);

            return (
              <Card key={question.id} padding={3}>
                <Collapsible
                  isOpen={expandedId === question.id}
                  onOpenChange={(open) => setExpandedId(open ? question.id : null)}
                  trigger={
                    <div className="flex min-w-0 flex-wrap items-center gap-2">
                      <Text type="supporting">{question.questionNumber}</Text>
                      {question.category && <Badge variant="neutral" label={question.category} />}
                      <Badge variant={resultBadge.variant} label={resultBadge.label} />
                      {progress?.reviewMarked && <span aria-label="다시 볼 문제로 표시됨">⚑</span>}
                      <div className="basis-full">
                        <Text as="div" display="block">
                          {question.text}
                        </Text>
                      </div>
                    </div>
                  }
                >
                  {/* 접힌 문제의 상세는 DOM에 두지 않는다(문제가 많은 시트에서 화면이 무거워지지 않도록). */}
                  {expandedId === question.id && (
                    <>
                      <QuestionReview question={question} grade={grade} />
                      <OtherRounds results={roundResultsFor(question.id, otherRounds)} />
                    </>
                  )}
                </Collapsible>
              </Card>
            );
          })}
        </VStack>
      </VStack>
    </PageContainer>
  );
}

function OtherRounds({ results }: { results: ReturnType<typeof roundResultsFor> }) {
  if (results.length === 0) return null;
  return (
    <VStack gap={1} paddingBlockStart={3}>
      <Text weight="semibold" as="div" display="block">
        다른 회차
      </Text>
      {results.map((r) => (
        <Text key={r.round} as="p" display="block">
          {`${r.round}회차 ${r.label}${r.selected.length > 0 ? `(${r.selected.join(", ")})` : ""}`}
        </Text>
      ))}
    </VStack>
  );
}

function StatBars({
  title,
  stats,
}: {
  title: string;
  stats: { name: string; displayName: string; ariaLabel: string; correct: number; total: number }[];
}) {
  return (
    <VStack gap={3}>
      <Heading level={2}>{title}</Heading>
      {stats.map((stat) => (
        <VStack key={stat.name} gap={1}>
          <div className="flex flex-wrap justify-between gap-x-2">
            <Text>{stat.displayName}</Text>
            <Text type="supporting">
              {stat.correct}/{stat.total}
            </Text>
          </div>
          <ProgressBar
            percent={stat.total > 0 ? (stat.correct / stat.total) * 100 : 0}
            label={stat.ariaLabel}
          />
        </VStack>
      ))}
    </VStack>
  );
}
