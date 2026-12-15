import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as authContext from "../auth/AuthContext";
import * as folderQuestions from "../sheets/folderQuestions";
import { SheetsApiError } from "../sheets/sheetsClient";
import type { Question } from "../types/question";
import FolderTakeawaysPage from "./FolderTakeawaysPage";

function question(category: string, keyPoints: string[]): Question {
  return {
    id: `${category}-${keyPoints.join()}`,
    sourceRow: 2,
    questionNumber: 1,
    category,
    difficulty: "EASY",
    type: "SINGLE",
    requiredAnswerCount: 1,
    text: "t",
    options: [],
    correctAnswers: ["A"],
    explanation: "",
    keyPoints,
  };
}

const file = { id: "f1", name: "파일1", modifiedTime: "" };
const tab = { sheetId: 0, title: "문제은행" };
const sheet = (questions: Question[]) => ({ file, tab, questions });

function renderPage() {
  return render(
    <MemoryRouter initialEntries={["/prev", "/folders/folder-1/takeaways"]} initialIndex={1}>
      <Routes>
        <Route path="/prev" element={<div>이전 화면</div>} />
        <Route path="/folders/:folderId/takeaways" element={<FolderTakeawaysPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("FolderTakeawaysPage", () => {
  const markExpired = vi.fn();
  const getAccessToken = vi.fn<() => string | null>();
  let authState: { status: "connected" | "expired" };

  beforeEach(() => {
    markExpired.mockClear();
    getAccessToken.mockReturnValue("token");
    authState = { status: "connected" };
    vi.spyOn(authContext, "useAuth").mockImplementation(
      () =>
        ({
          status: authState.status,
          googleUserId: "user-1",
          email: "u@example.com",
          error: null,
          connect: vi.fn(),
          disconnect: vi.fn(),
          markExpired,
          getAccessToken,
        }) as unknown as ReturnType<typeof authContext.useAuth>,
    );
  });
  afterEach(() => vi.restoreAllMocks());

  it("shows progress text and a quota notice while loading", async () => {
    vi.spyOn(folderQuestions, "readFolderQuestions").mockImplementation(
      (_t, _f, options) =>
        new Promise(() => {
          options?.onProgress?.({ done: 3, total: 8, isWaiting: false });
        }),
    );
    renderPage();
    expect(await screen.findByText("3/8개 파일 읽는 중")).toBeInTheDocument();
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "38");
    expect(screen.queryByText(/요청 한도/)).toBeNull();
  });

  it("explains quota waiting", async () => {
    vi.spyOn(folderQuestions, "readFolderQuestions").mockImplementation(
      (_t, _f, options) =>
        new Promise(() => {
          options?.onProgress?.({ done: 1, total: 8, isWaiting: true });
        }),
    );
    renderPage();
    expect(await screen.findByText(/Google 요청 한도 때문에 잠시 기다리는 중/)).toBeInTheDocument();
  });

  it("shows collapsed categories, expands all, and toggles individually", async () => {
    vi.spyOn(folderQuestions, "readFolderQuestions").mockResolvedValue({
      sheets: [sheet([question("컴퓨팅", ["가 ➡️ EC2", "나 ➡️ S3"]), question("스토리지", ["다 ➡️ EBS"])])],
      skipped: [],
    });
    renderPage();

    const compute = await screen.findByRole("button", { name: "컴퓨팅 (2개)" });
    const storage = screen.getByRole("button", { name: "스토리지 (1개)" });
    expect(compute).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByRole("heading", { level: 1, name: "시험 정답 공식" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "모두 펼치기" }));
    expect(compute).toHaveAttribute("aria-expanded", "true");
    expect(storage).toHaveAttribute("aria-expanded", "true");
    expect(screen.getAllByRole("listitem").map((li) => li.textContent)).toContain("가 ➡️ EC2");

    fireEvent.click(storage);
    expect(storage).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByRole("button", { name: "모두 펼치기" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "모두 펼치기" }));
    fireEvent.click(screen.getByRole("button", { name: "모두 접기" }));
    expect(compute).toHaveAttribute("aria-expanded", "false");
  });

  it("lists skipped files with a retry that reads again", async () => {
    const read = vi
      .spyOn(folderQuestions, "readFolderQuestions")
      .mockResolvedValue({ sheets: [], skipped: [{ name: "깨진 파일", reason: "검증 오류가 1건 있어 제외했습니다." }] });
    renderPage();

    expect(await screen.findByText(/1개 파일을 제외했습니다/)).toBeInTheDocument();
    expect(screen.getByText(/깨진 파일/)).toBeInTheDocument();
    expect(screen.getByText(/검증 오류가 1건/)).toBeInTheDocument();
    expect(screen.queryByText(/핵심 키워드가 없습니다/)).toBeNull();
    expect(screen.queryByText(/Sheet 파일이 없습니다/)).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "다시 읽기" }));
    await waitFor(() => expect(read).toHaveBeenCalledTimes(2));
  });

  describe("focus after retry", () => {
    const skippedResult = { sheets: [], skipped: [{ name: "깨진 파일", reason: "검증 오류" }] };
    const heading = () => screen.getByRole("heading", { level: 1, name: "시험 정답 공식" });

    it("keeps focus on the heading after 다시 읽기 and when the read finishes", async () => {
      const read = vi.spyOn(folderQuestions, "readFolderQuestions").mockResolvedValue(skippedResult);
      renderPage();
      await screen.findByText(/1개 파일을 제외했습니다/);
      expect(heading()).not.toHaveFocus();

      fireEvent.click(screen.getByRole("button", { name: "다시 읽기" }));
      expect(heading()).toHaveFocus();
      await waitFor(() => expect(read).toHaveBeenCalledTimes(2));
      await screen.findByText(/1개 파일을 제외했습니다/);
      expect(heading()).toHaveFocus();
    });

    it("moves focus to the heading after 다시 시도", async () => {
      vi.spyOn(folderQuestions, "readFolderQuestions")
        .mockRejectedValueOnce(new TypeError("Failed to fetch"))
        .mockResolvedValue({ sheets: [], skipped: [] });
      renderPage();
      expect(document.activeElement).toBe(document.body);
      fireEvent.click(await screen.findByRole("button", { name: "다시 시도" }));
      expect(heading()).toHaveFocus();
      await screen.findByText(/Sheet 파일이 없습니다/);
      expect(heading()).toHaveFocus();
    });

    it("focuses 드라이브 다시 연결 when the retry finds the connection expired", async () => {
      vi.spyOn(folderQuestions, "readFolderQuestions")
        .mockResolvedValueOnce(skippedResult)
        .mockImplementationOnce(() => {
          authState.status = "expired";
          return Promise.reject(new SheetsApiError(401, "x"));
        });
      renderPage();
      fireEvent.click(await screen.findByRole("button", { name: "다시 읽기" }));
      expect(await screen.findByRole("button", { name: "드라이브 다시 연결" })).toHaveFocus();
    });

    it("does not take focus from another element when the connection expires later", async () => {
      let rejectRead: (err: unknown) => void = () => undefined;
      vi.spyOn(folderQuestions, "readFolderQuestions")
        .mockResolvedValueOnce(skippedResult)
        .mockImplementationOnce(() => new Promise((_resolve, reject) => (rejectRead = reject)));
      renderPage();
      fireEvent.click(await screen.findByRole("button", { name: "다시 읽기" }));
      const outside = document.body.appendChild(document.createElement("button"));
      outside.focus();
      try {
        await act(async () => {
          authState.status = "expired";
          rejectRead(new SheetsApiError(401, "x"));
        });
        expect(await screen.findByRole("button", { name: "드라이브 다시 연결" })).not.toHaveFocus();
        expect(outside).toHaveFocus();
      } finally {
        outside.remove();
      }
    });

    it("does not move focus when the connection was already expired", async () => {
      authState.status = "expired";
      vi.spyOn(folderQuestions, "readFolderQuestions").mockRejectedValue(new SheetsApiError(401, "x"));
      renderPage();
      expect(await screen.findByRole("button", { name: "드라이브 다시 연결" })).not.toHaveFocus();
    });
  });

  it("shows an empty state when the folder has no sheet files", async () => {
    vi.spyOn(folderQuestions, "readFolderQuestions").mockResolvedValue({ sheets: [], skipped: [] });
    renderPage();
    expect(await screen.findByText(/Sheet 파일이 없습니다/)).toBeInTheDocument();
  });

  it("tells how to fill the keyword column when files have no key points", async () => {
    vi.spyOn(folderQuestions, "readFolderQuestions").mockResolvedValue({
      sheets: [sheet([question("가", [])])],
      skipped: [],
    });
    renderPage();
    expect(await screen.findByText(/핵심 키워드/)).toBeInTheDocument();
    expect(screen.getByText(/조건 ➡️ 정답/)).toBeInTheDocument();
  });

  it("asks to connect when no token is available", async () => {
    getAccessToken.mockReturnValue(null);
    const read = vi.spyOn(folderQuestions, "readFolderQuestions");
    renderPage();
    expect((await screen.findByText(/Google 연결이 필요합니다/)).closest('[role="alert"]')).not.toBeNull();
    expect(read).not.toHaveBeenCalled();
  });

  it("marks the connection expired on 401", async () => {
    vi.spyOn(folderQuestions, "readFolderQuestions").mockRejectedValue(new SheetsApiError(401, "Google 연결이 만료되었습니다."));
    renderPage();
    expect((await screen.findByText(/Google 연결이 만료되었습니다/)).closest('[role="alert"]')).not.toBeNull();
    expect(markExpired).toHaveBeenCalledOnce();
  });

  it("shows a Korean message instead of the raw network error", async () => {
    vi.spyOn(folderQuestions, "readFolderQuestions").mockRejectedValue(new TypeError("Failed to fetch"));
    renderPage();
    expect((await screen.findByText("폴더를 읽지 못했습니다.")).closest('[role="alert"]')).not.toBeNull();
    expect(screen.queryByText(/Failed to fetch/)).toBeNull();
  });

  it("shows the reconnect notice when not connected after an error", async () => {
    authState.status = "expired";
    vi.spyOn(folderQuestions, "readFolderQuestions").mockRejectedValue(new SheetsApiError(401, "x"));
    renderPage();
    expect(await screen.findByRole("button", { name: "드라이브 다시 연결" })).toBeInTheDocument();
  });

  it("aborts the read on unmount", async () => {
    let signal: AbortSignal | undefined;
    vi.spyOn(folderQuestions, "readFolderQuestions").mockImplementation((_t, _f, options) => {
      signal = options?.signal;
      return new Promise(() => undefined);
    });
    const { unmount } = renderPage();
    await waitFor(() => expect(signal).toBeDefined());
    unmount();
    expect(signal?.aborted).toBe(true);
  });

  it("goes back with the 뒤로 가기 button", async () => {
    vi.spyOn(folderQuestions, "readFolderQuestions").mockResolvedValue({ sheets: [], skipped: [] });
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "뒤로 가기" }));
    expect(await screen.findByText("이전 화면")).toBeInTheDocument();
  });
});
