import { listSheetFiles, type DriveFile } from "../drive/driveClient";
import type { Question } from "../types/question";
import { parseSheetRows } from "./parseQuestions";
import {
  getSheetValues,
  listSheetTabs,
  pickQuestionTab,
  SheetsApiError,
  type SheetTab,
} from "./sheetsClient";
import { validateQuestions } from "./validateQuestions";

export interface FolderSheet {
  file: DriveFile;
  tab: SheetTab;
  questions: Question[];
}

export interface SkippedFile {
  name: string;
  reason: string;
}

export interface FolderQuestions {
  sheets: FolderSheet[];
  skipped: SkippedFile[];
}

export interface FolderReadProgress {
  done: number;
  total: number;
  isWaiting: boolean;
}

export interface ReadFolderOptions {
  onProgress?: (progress: FolderReadProgress) => void;
  signal?: AbortSignal;
}

// Sheets 읽기 한도: 사용자당 분당 60회. 파일마다 2회 이상 읽는다.
const MAX_BACKOFF_EXPONENT = 5;
const BACKOFF_BASE_MS = 1000;
const BACKOFF_JITTER_MS = 1000;

const REASON_NO_TAB = "문제 탭을 찾지 못했습니다.";
const REASON_READ_FAILED = "파일을 읽지 못했습니다.";
const REASON_QUOTA = "Google 요청 한도 때문에 읽지 못했습니다. 잠시 후 다시 읽어주세요.";

class QuotaExhaustedError extends Error {}

function abortError() {
  return new DOMException("읽기를 중단했습니다.", "AbortError");
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(abortError());
    const onAbort = () => {
      clearTimeout(timer);
      reject(abortError());
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

const isSheetsStatus = (err: unknown, status: number) =>
  err instanceof SheetsApiError && err.status === status;

export async function readFolderQuestions(
  accessToken: string,
  folderId: string,
  { onProgress, signal }: ReadFolderOptions = {},
): Promise<FolderQuestions> {
  const throwIfAborted = () => {
    if (signal?.aborted) throw abortError();
  };
  throwIfAborted();
  const files = await listSheetFiles(accessToken, folderId);
  throwIfAborted();

  const total = files.length;
  let done = 0;
  const report = (isWaiting: boolean) => onProgress?.({ done, total, isWaiting });
  report(false);

  async function callSheets<T>(call: () => Promise<T>): Promise<T> {
    for (let attempt = 0; ; attempt += 1) {
      throwIfAborted();
      try {
        return await call();
      } catch (err) {
        if (!isSheetsStatus(err, 429)) throw err;
        if (attempt > MAX_BACKOFF_EXPONENT) throw new QuotaExhaustedError();
        report(true);
        await sleep(2 ** attempt * BACKOFF_BASE_MS + Math.random() * BACKOFF_JITTER_MS, signal);
        report(false);
      }
    }
  }

  // 401, 한도 초과, 중단은 파일 하나의 문제가 아니므로 위로 올린다.
  const rethrowIfFatal = (err: unknown) => {
    if (err instanceof QuotaExhaustedError || isSheetsStatus(err, 401) || signal?.aborted) throw err;
  };

  async function readFile(file: DriveFile): Promise<FolderQuestions> {
    const sheets: FolderSheet[] = [];
    const skipped: SkippedFile[] = [];
    let tabs: SheetTab[];
    try {
      tabs = await callSheets(() => listSheetTabs(accessToken, file.id));
    } catch (err) {
      rethrowIfFatal(err);
      return { sheets, skipped: [{ name: file.name, reason: REASON_READ_FAILED }] };
    }
    const { autoSelected, candidates } = pickQuestionTab(tabs);
    const targets = autoSelected ? [autoSelected] : candidates;
    if (targets.length === 0) {
      return { sheets, skipped: [{ name: file.name, reason: REASON_NO_TAB }] };
    }
    for (const tab of targets) {
      const name = targets.length > 1 ? `${file.name} (${tab.title})` : file.name;
      try {
        const rawRows = await callSheets(() => getSheetValues(accessToken, file.id, tab.title));
        const { headerIndex, rows } = parseSheetRows(rawRows);
        const result = validateQuestions(headerIndex, rows, {
          sheetName: tab.title,
          spreadsheetId: file.id,
          sheetTabId: String(tab.sheetId),
        });
        const errorCount = result.issues.filter((i) => i.severity === "error").length;
        if (errorCount > 0) {
          skipped.push({ name, reason: `검증 오류가 ${errorCount}건 있어 제외했습니다.` });
        } else {
          sheets.push({ file, tab, questions: result.questions });
        }
      } catch (err) {
        rethrowIfFatal(err);
        skipped.push({ name, reason: REASON_READ_FAILED });
      }
    }
    return { sheets, skipped };
  }

  const sheets: FolderSheet[] = [];
  const skipped: SkippedFile[] = [];
  // shortcut: 파일을 하나씩 읽는다(분당 60회 한도에 맞춤). 파일이 매우 많으면 오래 걸린다. 병렬 읽기는 한도 초과(429)가 잦아질 때만 검토한다.
  for (let i = 0; i < files.length; i += 1) {
    try {
      const read = await readFile(files[i]);
      sheets.push(...read.sheets);
      skipped.push(...read.skipped);
    } catch (err) {
      if (!(err instanceof QuotaExhaustedError)) throw err;
      skipped.push(...files.slice(i).map((f) => ({ name: f.name, reason: REASON_QUOTA })));
      break;
    }
    done += 1;
    report(false);
  }
  return { sheets, skipped };
}
