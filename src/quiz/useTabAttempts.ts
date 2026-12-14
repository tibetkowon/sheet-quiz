import { useCallback, useEffect, useState } from "react";
import { useLatestRequest } from "../app/useLatestRequest";
import { listAttemptsByTab } from "../storage/attemptRepo";
import type { StudyAttempt } from "../types/studyAttempt";

export type TabAttempts =
  | { status: "loading" | "error"; attempts: StudyAttempt[] }
  | { status: "ready"; attempts: StudyAttempt[] };

// 같은 탭의 다른 기록을 읽는다. 실패해도 호출한 화면은 이미 가진 기록을 계속 보여준다.
export function useTabAttempts(attempt: StudyAttempt): TabAttempts & { reload: () => void } {
  const { id, googleUserId, spreadsheetId, sheetTabId } = attempt;
  const [state, setState] = useState<TabAttempts>({ status: "loading", attempts: [] });
  const beginRequest = useLatestRequest(id);

  const reload = useCallback(() => {
    const isLatest = beginRequest();
    setState({ status: "loading", attempts: [] });
    listAttemptsByTab(googleUserId, spreadsheetId, sheetTabId)
      .then((attempts) => {
        if (isLatest()) setState({ status: "ready", attempts });
      })
      .catch(() => {
        if (isLatest()) setState({ status: "error", attempts: [] });
      });
  }, [beginRequest, googleUserId, spreadsheetId, sheetTabId]);

  useEffect(() => {
    reload();
  }, [reload]);

  return { ...state, reload };
}
