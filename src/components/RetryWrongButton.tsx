import { useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "@astryxdesign/core/Button";
import { VStack } from "@astryxdesign/core/VStack";
import { createNewAttempt } from "../quiz/attemptActions";
import { isSubmitted } from "../quiz/attemptRounds";
import { gradeAttempt } from "../quiz/grading";
import { saveAttempt } from "../storage/attemptRepo";
import type { Question } from "../types/question";
import type { StudyAttempt } from "../types/studyAttempt";
import { ErrorBanner } from "./ErrorBanner";

// 오답과 미응답만 새 풀이로 만든다. 같은 원본의 진행 중 풀이가 있으면 새로 만들지 않고 이어 간다.
export function RetryWrongButton({
  attempt,
  questions,
  otherAttempts,
  isReady,
}: {
  attempt: StudyAttempt;
  questions: Question[];
  // 진행 중 풀이가 있는지 알려면 다른 기록을 읽은 뒤여야 한다(isReady).
  otherAttempts: StudyAttempt[];
  isReady: boolean;
}) {
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);
  // state는 다음 렌더까지 반영되지 않아 두 번 누르면 문서가 둘 생긴다.
  const busyRef = useRef(false);

  const correctIds = new Set(
    gradeAttempt(questions, attempt.progress)
      .filter((g) => g.isCorrect)
      .map((g) => g.questionId),
  );
  const wrongQuestions = questions.filter((q) => !correctIds.has(q.id));
  if (wrongQuestions.length === 0) return null;

  const start = async () => {
    if (busyRef.current || !isReady) return;
    busyRef.current = true;
    setError(null);
    try {
      const inProgress = otherAttempts
        .filter((a) => a.retryOf === attempt.id && !isSubmitted(a))
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
      if (inProgress) {
        const started = inProgress.progress.some((p) => p.status !== "UNSEEN");
        navigate(started ? `/quiz/${inProgress.id}/resume` : `/quiz/${inProgress.id}`);
        return;
      }
      const retry = createNewAttempt(attempt, wrongQuestions, { retry: true });
      await saveAttempt(retry);
      navigate(`/quiz/${retry.id}`);
    } catch (err) {
      busyRef.current = false;
      setError(err instanceof Error ? err.message : "새 풀이를 만들지 못했습니다.");
    }
  };

  return (
    <VStack gap={2}>
      {error && <ErrorBanner message={error} />}
      <div>
        <Button
          label={`틀린 문제 다시 풀기 (${wrongQuestions.length})`}
          isDisabled={!isReady}
          onClick={() => void start()}
        />
      </div>
    </VStack>
  );
}
