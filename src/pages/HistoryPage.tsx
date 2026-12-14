import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { AlertDialog } from "@astryxdesign/core/AlertDialog";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { Heading } from "@astryxdesign/core/Heading";
import { Link } from "@astryxdesign/core/Link";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { useAuth } from "../auth/AuthContext";
import { formatIsoDateTime } from "../app/formatDate";
import { ErrorBanner } from "../components/ErrorBanner";
import { LoadingIndicator } from "../components/LoadingIndicator";
import { PageContainer } from "../components/PageContainer";
import { useLatestRequest } from "../app/useLatestRequest";
import { deleteAttempt, listAttemptsByUser } from "../storage/attemptRepo";
import { attemptTitle, computeRounds, isRandomAttempt, type RoundInfo } from "../quiz/attemptRounds";
import { summarizeProgress } from "../quiz/navigation";
import type { StudyAttempt } from "../types/studyAttempt";

// 탭(파일+탭)마다 회차를 센다. 기록 id는 전체에서 유일하므로 하나의 Map으로 합친다.
function computeAllRounds(attempts: StudyAttempt[]): Map<string, RoundInfo> {
  const tabs = new Map(attempts.map((a) => [`${a.spreadsheetId}\u0000${a.sheetTabId}`, a]));
  const all = new Map<string, RoundInfo>();
  for (const a of tabs.values()) {
    computeRounds(attempts, a.spreadsheetId, a.sheetTabId).forEach((info, id) => all.set(id, info));
  }
  return all;
}

function roundLabel(attempt: StudyAttempt, rounds: Map<string, RoundInfo>): string {
  if (attempt.retryOf) {
    return `오답 다시 풀기 ${attempt.questionSnapshot?.length ?? attempt.progress.length}문항`;
  }
  // 랜덤 풀기는 회차가 없다. 그 밖의 기록은 computeAllRounds가 모두 번호를 매긴다.
  if (isRandomAttempt(attempt)) return "";
  return `${rounds.get(attempt.id)!.round}회차`;
}

export default function HistoryPage() {
  const { googleUserId } = useAuth();
  const navigate = useNavigate();
  const [attempts, setAttempts] = useState<StudyAttempt[] | null>(null);

  const [loadError, setLoadError] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);

  const beginRequest = useLatestRequest(googleUserId);

  const load = useCallback(() => {
    const isLatest = beginRequest();
    if (!googleUserId) return;
    setLoadError(null);
    setDeleteError(null);
    listAttemptsByUser(googleUserId)
      .then((found) => {
        if (!isLatest()) return;
        setAttempts(found.slice().sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)));
      })
      .catch(() => {
        if (!isLatest()) return;
        setLoadError("풀이 기록을 불러오지 못했습니다. 다시 시도해주세요.");
      });
  }, [googleUserId, beginRequest]);

  useEffect(() => {
    setAttempts(null);
    load();
  }, [load]);

  if (!googleUserId) {
    return (
      <PageContainer maxWidth="42rem" className="break-keep">
        <VStack gap={3} align="start">
          <Text color="secondary" as="p">
            Google 계정을 연결하면 저장된 풀이 기록을 볼 수 있습니다.
          </Text>
          <Link href="/" isStandalone weight="semibold">
            시작 화면으로 이동
          </Link>
        </VStack>
      </PageContainer>
    );
  }

  if (attempts === null && loadError) {
    return (
      <PageContainer maxWidth="42rem">
        <ErrorBanner message={loadError} onRetry={load} />
      </PageContainer>
    );
  }

  if (attempts === null) {
    return (
      <PageContainer maxWidth="42rem">
        <LoadingIndicator />
      </PageContainer>
    );
  }

  const rounds = computeAllRounds(attempts);

  const handleDelete = async (id: string) => {
    const isLatest = beginRequest();
    setDeleteError(null);
    try {
      await deleteAttempt(id);
      if (isLatest()) load();
    } catch {
      if (!isLatest()) return;
      setDeleteError("풀이 기록을 삭제하지 못했습니다. 삭제 버튼을 눌러 다시 시도해주세요.");
    }
  };

  return (
    <PageContainer maxWidth="42rem" className="break-keep">
      <VStack gap={4}>
        <Heading level={1}>저장된 풀이 기록</Heading>
        {loadError && <ErrorBanner message={loadError} onRetry={load} />}
        {deleteError && <ErrorBanner message={deleteError} />}
        {attempts.length === 0 ? (
          <Text color="secondary" as="p">
            아직 저장된 풀이 기록이 없습니다.
          </Text>
        ) : (
          <VStack as="ul" gap={3}>
            {attempts.map((attempt) => {
              const summary = summarizeProgress(attempt.progress);
              const isSubmitted = Boolean(attempt.result);
              const title = attemptTitle(attempt).display;
              const round = roundLabel(attempt, rounds);
              // 같은 탭의 여러 기록이 같은 이름이 되지 않도록 날짜와 시각까지 넣는다.
              const name = `${[title, round].filter(Boolean).join(" · ")} ${formatIsoDateTime(attempt.updatedAt)}`;
              return (
                <li key={attempt.id} className="min-w-0 list-none">
                  <Card>
                    <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <div className="min-w-0">
                        <div title={title}>
                          <Text weight="semibold" maxLines={1} display="block">
                            {title}
                          </Text>
                        </div>
                        {/* 제목은 한 줄로 잘리므로 회차는 둘째 줄에 둔다. */}
                        <Text type="supporting" as="div">
                          {[
                            round,
                            isSubmitted
                              ? `제출완료 · ${attempt.result!.scorePercent}%`
                              : `진행 중 · ${summary.answered}/${summary.total}`,
                            formatIsoDateTime(attempt.updatedAt),
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </Text>
                      </div>
                      <div className="flex flex-shrink-0 gap-2">
                        <Button
                          size="sm"
                          label={isSubmitted ? "결과 보기" : "이어서 풀기"}
                          aria-label={`${name} ${isSubmitted ? "결과 보기" : "이어서 풀기"}`}
                          onClick={() =>
                            navigate(isSubmitted ? `/results/${attempt.id}` : `/quiz/${attempt.id}`)
                          }
                        />
                        <Button
                          size="sm"
                          variant="destructive"
                          label="삭제"
                          aria-label={`${name} 삭제`}
                          onClick={() => setPendingDeleteId(attempt.id)}
                        />
                      </div>
                    </div>
                  </Card>
                </li>
              );
            })}
          </VStack>
        )}
      </VStack>
      <AlertDialog
        isOpen={pendingDeleteId !== null}
        onOpenChange={(open) => {
          if (!open) setPendingDeleteId(null);
        }}
        title="풀이 기록 삭제"
        description="이 풀이 기록을 삭제할까요? 되돌릴 수 없습니다."
        actionLabel="삭제"
        cancelLabel="취소"
        onAction={() => {
          const id = pendingDeleteId;
          setPendingDeleteId(null);
          if (id) void handleDelete(id);
        }}
      />
    </PageContainer>
  );
}
