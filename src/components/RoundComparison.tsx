import { Badge } from "@astryxdesign/core/Badge";
import { Heading } from "@astryxdesign/core/Heading";
import { Link } from "@astryxdesign/core/Link";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { formatIsoDate } from "../app/formatDate";
import type { RoundAttempt } from "../quiz/attemptRounds";
import { computeStudyResult } from "../quiz/grading";

export function RoundComparison({
  rounds,
  currentId,
  currentFingerprint,
}: {
  rounds: RoundAttempt[];
  currentId: string;
  currentFingerprint: string;
}) {
  if (rounds.length < 2) return null;
  return (
    <VStack gap={2}>
      <Heading level={2}>회차 비교</Heading>
      <VStack as="ul" gap={2}>
        {rounds.map(({ attempt, round }) => {
          const questions = attempt.questionSnapshot ?? [];
          const result = computeStudyResult(questions, attempt.progress);
          const date = formatIsoDate(attempt.submittedAt ?? attempt.updatedAt);
          return (
            <li key={attempt.id} className="min-w-0 list-none">
              <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
                <Text className="min-w-0">
                  {`${round}회차 · ${date} · ${result.scorePercent}% (${result.correctCount}/${questions.length})`}
                </Text>
                {attempt.questionSetFingerprint !== currentFingerprint && (
                  <Badge variant="neutral" label="문제 구성이 다름" />
                )}
                {attempt.id === currentId ? (
                  <Text type="supporting">현재 결과</Text>
                ) : (
                  <Link href={`/results/${attempt.id}`}>{`${round}회차 결과 보기`}</Link>
                )}
              </div>
            </li>
          );
        })}
      </VStack>
    </VStack>
  );
}
