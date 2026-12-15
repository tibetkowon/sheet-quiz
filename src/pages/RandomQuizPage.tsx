import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { CheckboxInput } from "@astryxdesign/core/CheckboxInput";
import { CheckboxList, CheckboxListItem } from "@astryxdesign/core/CheckboxList";
import { Heading } from "@astryxdesign/core/Heading";
import { RadioList, RadioListItem } from "@astryxdesign/core/RadioList";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { useLatestRequest } from "../app/useLatestRequest";
import { useAuth } from "../auth/AuthContext";
import { DriveReconnectNotice } from "../components/DriveReconnectNotice";
import { ErrorBanner } from "../components/ErrorBanner";
import { LoadingProgress, SkippedNotice } from "../components/FolderReadStatus";
import { PageContainer } from "../components/PageContainer";
import { isSubmitted, randomSourceId } from "../quiz/attemptRounds";
import { summarizeProgress } from "../quiz/navigation";
import {
  answeredQuestionIds,
  createRandomAttempt,
  groupQuestionsByFile,
  pickRandom,
} from "../quiz/randomQuiz";
import type { FolderQuestions } from "../sheets/folderQuestions";
import { listAttemptsByUser, saveAttempt } from "../storage/attemptRepo";
import type { StudyAttempt } from "../types/studyAttempt";
import { useFolderQuestions } from "./useFolderQuestions";

const COUNT_CHOICES = [10, 20, 50];
const DEFAULT_COUNT = 20;

type History =
  | { kind: "loading" }
  | { kind: "error" }
  | { kind: "ready"; attempts: StudyAttempt[] };

// 이 폴더에서 진행 중인 가장 최근 랜덤 풀기. 오답 다시 풀기는 뺀다.
function findResumable(attempts: StudyAttempt[], folderId: string): StudyAttempt | undefined {
  return attempts
    .filter((a) => a.spreadsheetId === randomSourceId(folderId) && !a.retryOf && !isSubmitted(a))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
}

function ResumeCard({ attempt }: { attempt: StudyAttempt }) {
  const navigate = useNavigate();
  const { answered, total } = summarizeProgress(attempt.progress);
  return (
    <Card padding={3}>
      <VStack gap={2} align="stretch">
        <Text as="p" display="block" weight="semibold">
          진행 중인 랜덤 풀기가 있습니다
        </Text>
        <Text as="p" display="block" color="secondary">
          {`${attempt.spreadsheetName} · ${answered}/${total} 답변`}
        </Text>
        <div>
          <Button label="이어서 풀기" variant="primary" onClick={() => navigate(`/quiz/${attempt.id}`)} />
        </div>
      </VStack>
    </Card>
  );
}

interface SettingsProps {
  result: FolderQuestions;
  history: History;
  folderId: string;
  folderName: string;
}

function RandomSettings({ result, history, folderId, folderName }: SettingsProps) {
  const navigate = useNavigate();
  const { googleUserId } = useAuth();
  const groups = useMemo(() => groupQuestionsByFile(result.sheets), [result]);
  // 선택 상태는 이 컴포넌트가 가진다. 다시 읽으면 화면이 새로 그려져 모두 선택으로 돌아간다.
  const [deselected, setDeselected] = useState<ReadonlySet<string>>(() => new Set());
  const [count, setCount] = useState(DEFAULT_COUNT);
  const [onlyUnsolved, setOnlyUnsolved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // state는 다음 렌더까지 반영되지 않아 두 번 누르면 기록이 둘 생긴다.
  const busyRef = useRef(false);

  const answered = history.kind === "ready" ? answeredQuestionIds(history.attempts) : null;
  const filterUnsolved = onlyUnsolved && answered !== null;
  const isUnsolved = (id: string) => !answered?.has(id);

  const listed = groups
    .map((group) => ({
      ...group,
      pool: filterUnsolved ? group.questions.filter((q) => isUnsolved(q.id)) : group.questions,
    }))
    .filter((group) => group.pool.length > 0);
  const selected = listed.filter((group) => !deselected.has(group.fileId));
  const pool = selected.flatMap((group) => group.pool);
  const pickCount = Math.min(count, pool.length);
  const chosen = groups.filter((group) => !deselected.has(group.fileId));
  const chosenTotal = chosen.reduce((sum, group) => sum + group.questions.length, 0);
  const chosenUnsolved = chosen.reduce(
    (sum, group) => sum + group.questions.filter((q) => isUnsolved(q.id)).length,
    0,
  );

  let blockedReason: string | null = null;
  if (onlyUnsolved && history.kind === "loading") blockedReason = "풀이 기록을 읽는 중입니다. 잠시 기다려주세요.";
  else if (listed.length === 0)
    blockedReason = filterUnsolved ? "안 푼 문제가 없습니다." : "문제가 있는 시험 파일이 없습니다.";
  else if (selected.length === 0) blockedReason = "섞을 시험 파일을 하나 이상 고르세요.";

  // 목록에서 빠진 파일(필터로 숨김)의 선택 상태는 그대로 둔다.
  const changeSelection = (values: string[]) => {
    const hidden = [...deselected].filter((id) => !listed.some((g) => g.fileId === id));
    const unchecked = listed.map((g) => g.fileId).filter((id) => !values.includes(id));
    setDeselected(new Set([...hidden, ...unchecked]));
  };

  const start = async () => {
    if (busyRef.current || blockedReason || !googleUserId) return;
    busyRef.current = true;
    setError(null);
    try {
      const next = createRandomAttempt({
        googleUserId,
        folderId,
        folderName,
        questions: pickRandom(pool, pickCount, Math.random),
      });
      await saveAttempt(next);
      navigate(`/quiz/${next.id}`);
    } catch (err) {
      busyRef.current = false;
      setError(err instanceof Error ? err.message : "랜덤 풀기를 만들지 못했습니다.");
    }
  };

  return (
    <VStack gap={4} align="stretch" width="100%">
      {error && <ErrorBanner message={error} />}
      {listed.length > 0 && (
        <CheckboxList
          label="섞을 시험 파일"
          hasDividers
          value={selected.map((g) => g.fileId)}
          onChange={changeSelection}
        >
          {listed.map((group) => (
            <CheckboxListItem
              key={group.fileId}
              value={group.fileId}
              label={<span className="whitespace-normal">{group.fileName}</span>}
              description={`문제 ${group.pool.length}개`}
            />
          ))}
        </CheckboxList>
      )}
      <RadioList label="문항 수" orientation="horizontal" value={String(count)} onChange={(v) => setCount(Number(v))}>
        {COUNT_CHOICES.map((n) => (
          <RadioListItem key={n} value={String(n)} label={`${n}문항`} />
        ))}
      </RadioList>
      <CheckboxInput
        label="안 푼 문제만"
        value={onlyUnsolved && history.kind !== "error"}
        isDisabled={history.kind === "error"}
        disabledMessage="풀이 기록을 읽지 못했습니다."
        onChange={setOnlyUnsolved}
      />
      {history.kind === "error" && (
        <Text as="p" display="block" color="secondary">
          풀이 기록을 읽지 못해 '안 푼 문제만'은 쓸 수 없습니다. 전체 문제에서는 뽑을 수 있습니다.
        </Text>
      )}
      {/* 고른 것이 바뀔 때마다 개수와 시작할 수 없는 이유를 읽어 준다. */}
      <div role="status">
        <Text as="p" display="block" color="secondary">
          {answered
            ? `고른 시험의 문제 ${chosenTotal}개 · 안 푼 문제 ${chosenUnsolved}개`
            : `고른 시험의 문제 ${chosenTotal}개`}
        </Text>
        {blockedReason && (
          <Text as="p" display="block">
            {blockedReason}
          </Text>
        )}
      </div>
      <div>
        <Button
          label={`${pickCount}문항 시작`}
          variant="primary"
          isDisabled={blockedReason !== null}
          onClick={() => void start()}
        />
      </div>
    </VStack>
  );
}

export default function RandomQuizPage() {
  const { folderId } = useParams<{ folderId: string }>();
  const navigate = useNavigate();
  const { googleUserId } = useAuth();
  // 폴더 화면이 넘긴 이름. 새로고침해도 history state에 남고, 주소로 직접 열면 없다.
  const folderName = (useLocation().state as { folderName?: string } | null)?.folderName ?? "";
  const { state, retry, needsReconnect, headingRef, hasRetried } = useFolderQuestions(folderId);
  const [history, setHistory] = useState<History>({ kind: "loading" });
  const beginHistoryRequest = useLatestRequest(googleUserId);

  useEffect(() => {
    const isLatest = beginHistoryRequest();
    setHistory({ kind: "loading" });
    if (!googleUserId) return;
    listAttemptsByUser(googleUserId)
      .then((attempts) => {
        if (isLatest()) setHistory({ kind: "ready", attempts });
      })
      .catch(() => {
        if (isLatest()) setHistory({ kind: "error" });
      });
  }, [googleUserId, beginHistoryRequest]);

  if (needsReconnect) return <DriveReconnectNotice autoFocus={hasRetried} />;

  const resumable =
    history.kind === "ready" && folderId ? findResumable(history.attempts, folderId) : undefined;
  const skipped = state.kind === "done" ? state.result.skipped : [];

  return (
    <PageContainer maxWidth="42rem" className="break-keep [overflow-wrap:anywhere]">
      <VStack gap={4} align="stretch">
        <div>
          <Button label="뒤로 가기" variant="ghost" size="sm" onClick={() => navigate(-1)} />
        </div>
        <Heading level={1} ref={headingRef} tabIndex={-1}>랜덤 풀기</Heading>
        {resumable && <ResumeCard attempt={resumable} />}
        {state.kind === "loading" && <LoadingProgress progress={state.progress} />}
        {state.kind === "error" && <ErrorBanner message={state.message} onRetry={retry} />}
        {state.kind === "done" && folderId && (
          <VStack gap={4} width="100%" align="stretch">
            {skipped.length > 0 && <SkippedNotice skipped={skipped} onRetry={retry} />}
            {state.result.sheets.length === 0 && skipped.length === 0 ? (
              <Text as="p">이 폴더에 Sheet 파일이 없습니다.</Text>
            ) : (
              <RandomSettings
                result={state.result}
                history={history}
                folderId={folderId}
                folderName={folderName}
              />
            )}
          </VStack>
        )}
      </VStack>
    </PageContainer>
  );
}
