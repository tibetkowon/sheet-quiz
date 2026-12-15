import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { useLatestRequest } from "../app/useLatestRequest";
import { useAuth } from "../auth/AuthContext";
import { DriveApiError } from "../drive/driveApiError";
import {
  readFolderQuestions,
  type FolderQuestions,
  type FolderReadProgress,
} from "../sheets/folderQuestions";
import { SheetsApiError } from "../sheets/sheetsClient";

export type FolderLoadState =
  | { kind: "loading"; progress: FolderReadProgress | null }
  | { kind: "error"; message: string }
  | { kind: "done"; result: FolderQuestions };

// 폴더의 시트 파일을 읽는 상태. 시험 정답 공식과 랜덤 풀기 화면이 함께 쓴다.
export function useFolderQuestions(folderId: string | undefined) {
  const { key } = useLocation();
  const { getAccessToken, markExpired, googleUserId, status } = useAuth();
  const beginRequest = useLatestRequest(JSON.stringify([key, googleUserId, status]));
  const [state, setState] = useState<FolderLoadState>({ kind: "loading", progress: null });
  const [readCount, setReadCount] = useState(0);
  const headingRef = useRef<HTMLHeadingElement>(null);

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

  // 누른 버튼은 loading 동안 사라지므로, 계속 남는 화면 제목으로 포커스를 옮긴다. effect로 옮기면 처음 열 때도 옮겨진다.
  const retry = () => {
    headingRef.current?.focus();
    setReadCount((count) => count + 1);
  };
  const needsReconnect = state.kind === "error" && Boolean(googleUserId) && status !== "connected";
  return { state, retry, needsReconnect, headingRef, hasRetried: readCount > 0 };
}
