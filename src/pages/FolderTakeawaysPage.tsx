import { useCallback, useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { Collapsible } from "@astryxdesign/core/Collapsible";
import { Heading } from "@astryxdesign/core/Heading";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { useLatestRequest } from "../app/useLatestRequest";
import { useAuth } from "../auth/AuthContext";
import { DriveReconnectNotice } from "../components/DriveReconnectNotice";
import { ErrorBanner } from "../components/ErrorBanner";
import { PageContainer } from "../components/PageContainer";
import { ProgressBar } from "../components/ProgressBar";
import { DriveApiError } from "../drive/driveApiError";
import { groupTakeaways } from "../quiz/takeaways";
import {
  readFolderQuestions,
  type FolderQuestions,
  type FolderReadProgress,
} from "../sheets/folderQuestions";
import { SheetsApiError } from "../sheets/sheetsClient";

type LoadState =
  | { kind: "loading"; progress: FolderReadProgress | null }
  | { kind: "error"; message: string }
  | { kind: "done"; result: FolderQuestions };

function LoadingProgress({ progress }: { progress: FolderReadProgress | null }) {
  const percent = progress && progress.total > 0 ? (progress.done / progress.total) * 100 : 0;
  return (
    <VStack gap={3} align="start" width="100%">
      <ProgressBar percent={percent} label="파일 읽기 진행률" />
      {/* 안내문은 이 한 영역에서만 읽어 준다. */}
      <div role="status" aria-live="polite">
        <Text as="p" display="block">
          {progress ? `${progress.done}/${progress.total}개 파일 읽는 중` : "폴더를 확인하는 중"}
        </Text>
        {progress?.isWaiting && (
          <Text as="p" display="block" color="secondary">
            Google 요청 한도 때문에 잠시 기다리는 중입니다. 곧 이어서 읽습니다.
          </Text>
        )}
      </div>
    </VStack>
  );
}

function SkippedNotice({ skipped, onRetry }: { skipped: FolderQuestions["skipped"]; onRetry: () => void }) {
  return (
    <Card padding={3}>
      <VStack gap={2} align="stretch">
        <Text weight="semibold" as="p" display="block">
          {`${skipped.length}개 파일을 제외했습니다`}
        </Text>
        <VStack as="ul" gap={1}>
          {skipped.map(({ name, reason }, index) => (
            <li key={index} className="list-none">
              <Text as="span">{`${name}: ${reason}`}</Text>
            </li>
          ))}
        </VStack>
        <div>
          <Button label="다시 읽기" size="sm" onClick={onRetry} />
        </div>
      </VStack>
    </Card>
  );
}

function TakeawayList({ result }: { result: FolderQuestions }) {
  const groups = useMemo(
    () => groupTakeaways(result.sheets.flatMap((sheet) => sheet.questions)),
    [result],
  );
  const [openCategories, setOpenCategories] = useState<ReadonlySet<string>>(() => new Set());
  const allOpen = groups.length > 0 && groups.every((g) => openCategories.has(g.category));

  const setOpen = (category: string, isOpen: boolean) =>
    setOpenCategories((prev) => {
      const next = new Set(prev);
      if (isOpen) next.add(category);
      else next.delete(category);
      return next;
    });

  if (groups.length === 0) {
    if (result.sheets.length === 0) return null;
    return (
      <Text as="p">
        읽은 파일에 핵심 키워드가 없습니다. 시트의 '핵심 키워드' 열에 '조건 ➡️ 정답' 형태로
        한 줄에 하나씩 채우면 여기에 모아 보여줍니다.
      </Text>
    );
  }

  return (
    <VStack gap={3} width="100%" align="stretch">
      <div>
        <Button
          label={allOpen ? "모두 접기" : "모두 펼치기"}
          size="sm"
          variant="secondary"
          onClick={() => setOpenCategories(allOpen ? new Set() : new Set(groups.map((g) => g.category)))}
        />
      </div>
      {groups.map(({ category, points }) => (
        <Card key={category} padding={3}>
          <Collapsible
            trigger={`${category} (${points.length}개)`}
            isOpen={openCategories.has(category)}
            onOpenChange={(isOpen) => setOpen(category, isOpen)}
          >
            <VStack as="ul" gap={0} paddingBlockStart={3}>
              {points.map((point, index) => (
                <li key={index} className="list-none border-t border-[var(--color-border)] py-3">
                  <Text as="p" display="block">
                    {point}
                  </Text>
                </li>
              ))}
            </VStack>
          </Collapsible>
        </Card>
      ))}
    </VStack>
  );
}

export default function FolderTakeawaysPage() {
  const { folderId } = useParams<{ folderId: string }>();
  const { key } = useLocation();
  const navigate = useNavigate();
  const { getAccessToken, markExpired, googleUserId, status } = useAuth();
  const beginRequest = useLatestRequest(JSON.stringify([key, googleUserId, status]));
  const [state, setState] = useState<LoadState>({ kind: "loading", progress: null });
  const [readCount, setReadCount] = useState(0);

  const load = useCallback(
    (signal: AbortSignal) => {
      const isLatest = beginRequest();
      if (!folderId) return;
      const token = getAccessToken();
      if (!token) {
        setState({
          kind: "error",
          message: "Google 연결이 필요합니다. 상단의 '풀이장' 로고를 눌러 다시 연결해주세요.",
        });
        return;
      }
      setState({ kind: "loading", progress: null });
      readFolderQuestions(token, folderId, {
        signal,
        onProgress: (progress) => {
          if (isLatest()) setState({ kind: "loading", progress });
        },
      })
        .then((result) => {
          if (isLatest()) setState({ kind: "done", result });
        })
        .catch((err: unknown) => {
          if (!isLatest() || signal.aborted) return;
          const apiError = err instanceof DriveApiError || err instanceof SheetsApiError ? err : null;
          if (apiError?.status === 401) markExpired();
          setState({ kind: "error", message: apiError?.message ?? "폴더를 읽지 못했습니다." });
        });
    },
    [beginRequest, folderId, getAccessToken, markExpired],
  );

  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal);
    return () => controller.abort();
  }, [load, readCount]);

  const retry = () => setReadCount((count) => count + 1);

  if (state.kind === "error" && googleUserId && status !== "connected") {
    return <DriveReconnectNotice />;
  }

  const skipped = state.kind === "done" ? state.result.skipped : [];

  return (
    <PageContainer maxWidth="42rem" className="break-keep [overflow-wrap:anywhere]">
      <VStack gap={4} align="start">
        <Button label="뒤로 가기" variant="ghost" size="sm" onClick={() => navigate(-1)} />
        <Heading level={1}>시험 정답 공식</Heading>
        {state.kind === "loading" && <LoadingProgress progress={state.progress} />}
        {state.kind === "error" && <ErrorBanner message={state.message} onRetry={retry} />}
        {state.kind === "done" && (
          <VStack gap={4} width="100%" align="stretch">
            {skipped.length > 0 && <SkippedNotice skipped={skipped} onRetry={retry} />}
            {state.result.sheets.length === 0 && skipped.length === 0 ? (
              <Text as="p">이 폴더에 Sheet 파일이 없습니다.</Text>
            ) : (
              <TakeawayList result={state.result} />
            )}
          </VStack>
        )}
      </VStack>
    </PageContainer>
  );
}
