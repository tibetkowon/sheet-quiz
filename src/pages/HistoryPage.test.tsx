import { Route, Routes } from "react-router-dom";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import * as googleIdentity from "../auth/googleIdentity";
import * as userInfo from "../auth/userInfo";
import * as attemptRepo from "../storage/attemptRepo";
import { confirmInDialog, stubDialogApi } from "../test/confirmDialog";
import { renderWithConnectedAuth } from "../test/renderWithConnectedAuth";
import HistoryPage from "./HistoryPage";
import { formatIsoDateTime } from "../app/formatDate";
import type { StudyAttempt } from "../types/studyAttempt";

const DATE = formatIsoDateTime("2026-09-04T00:00:00.000Z");
const row = (action: string) => `AWS · 실전 모의고사 1 · 1회차 ${DATE} ${action}`;

function mockAuthenticated() {
  vi.spyOn(googleIdentity, "createGoogleIdentityClient").mockReturnValue({
    requestAccessToken: async () => ({
      accessToken: "token-abc",
      expiresAt: Date.now() + 3600_000,
    }),
  });
  vi.spyOn(userInfo, "fetchGoogleUserInfo").mockResolvedValue({
    googleUserId: "user-1",
    email: "user@example.com",
  });
}

function makeAttempt(overrides: Partial<StudyAttempt> = {}): StudyAttempt {
  return {
    id: "attempt-1",
    googleUserId: "user-1",
    spreadsheetId: "sheet-1",
    spreadsheetName: "실전 모의고사 1",
    sheetTabId: "0",
    sheetTabName: "시트1",
    parentFolderId: "cert-1",
    certificationFolderName: "AWS",
    questionSetFingerprint: "fp-1",
    sourceModifiedTime: "2026-09-01T00:00:00.000Z",
    lastViewedIndex: 0,
    startedAt: "2026-09-04T00:00:00.000Z",
    updatedAt: "2026-09-04T00:00:00.000Z",
    progress: [],
    ...overrides,
  };
}

function renderPage() {
  return renderWithConnectedAuth(
    <Routes>
      <Route path="/history" element={<HistoryPage />} />
      <Route path="/quiz/:attemptId" element={<div>퀴즈 화면</div>} />
      <Route path="/results/:attemptId" element={<div>결과 화면</div>} />
    </Routes>,
    ["/history"],
  );
}

describe("HistoryPage", () => {
  beforeAll(stubDialogApi);

  it("최신 기록부터 표시하면서 저장소가 반환한 배열은 변경하지 않습니다", async () => {
    const attempts = [
      makeAttempt({ id: "old", sheetTabName: "이전", updatedAt: "2026-09-01T00:00:00.000Z" }),
      makeAttempt({ id: "new", sheetTabName: "최근", updatedAt: "2026-09-06T00:00:00.000Z" }),
    ];
    vi.spyOn(attemptRepo, "listAttemptsByUser").mockResolvedValue(attempts);
    renderPage();
    await screen.findByRole("button", { name: `AWS · 실전 모의고사 1 · 최근 · 1회차 ${formatIsoDateTime("2026-09-06T00:00:00.000Z")} 이어서 풀기` });
    const rows = screen.getAllByRole("listitem");
    expect(rows[0]).toHaveTextContent("AWS · 실전 모의고사 1 · 최근");
    expect(rows[1]).toHaveTextContent("AWS · 실전 모의고사 1 · 이전");
    expect(attempts.map((attempt) => attempt.id)).toEqual(["old", "new"]);
  });

  it("같은 날 같은 문항 수의 오답 풀이도 버튼 이름이 겹치지 않습니다", async () => {
    vi.spyOn(attemptRepo, "listAttemptsByUser").mockResolvedValue([
      makeAttempt({ id: "r1", retryOf: "o", updatedAt: "2026-09-06T03:00:00.000Z" }),
      makeAttempt({ id: "r2", retryOf: "o", updatedAt: "2026-09-06T03:30:00.000Z" }),
    ]);
    renderPage();
    const buttons = await screen.findAllByRole("button", { name: /이어서 풀기$/ });
    expect(new Set(buttons.map((b) => b.getAttribute("aria-label"))).size).toBe(2);
  });

  it("이어서 풀기 버튼으로 퀴즈 화면에 이동합니다", async () => {
    vi.spyOn(attemptRepo, "listAttemptsByUser").mockResolvedValue([makeAttempt()]);
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: row("이어서 풀기") }));
    expect(await screen.findByText("퀴즈 화면")).toBeInTheDocument();
  });

  it("제출 기록의 결과 보기 버튼으로 결과 화면에 이동합니다", async () => {
    vi.spyOn(attemptRepo, "listAttemptsByUser").mockResolvedValue([
      makeAttempt({
        submittedAt: "2026-09-06T00:00:00.000Z",
        result: {
          scorePercent: 0,
          correctCount: 0,
          incorrectCount: 0,
          unansweredCount: 1,
          categoryStats: [],
          difficultyStats: [],
        },
      }),
    ]);
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: row("결과 보기") }));
    expect(await screen.findByText("결과 화면")).toBeInTheDocument();
  });

  afterEach(() => vi.restoreAllMocks());

  beforeEach(() => {
    mockAuthenticated();
    vi.spyOn(attemptRepo, "deleteAttempt").mockResolvedValue(undefined);
  });

  it("shows an in-progress attempt with a 이어서 풀기 action", async () => {
    vi.spyOn(attemptRepo, "listAttemptsByUser").mockResolvedValue([makeAttempt()]);
    renderPage();

    await screen.findByText("AWS · 실전 모의고사 1");
    expect(screen.getByRole("button", { name: row("이어서 풀기") })).toBeInTheDocument();
  });

  it("shows a submitted attempt with a 결과 보기 action and its score", async () => {
    vi.spyOn(attemptRepo, "listAttemptsByUser").mockResolvedValue([
      makeAttempt({
        submittedAt: "2026-09-04T02:00:00.000Z",
        result: {
          scorePercent: 80,
          correctCount: 4,
          incorrectCount: 1,
          unansweredCount: 0,
          categoryStats: [],
          difficultyStats: [],
        },
      }),
    ]);
    renderPage();

    await screen.findByRole("button", { name: row("결과 보기") });
    expect(screen.getByText(/80%/)).toBeInTheDocument();
  });

  it("shows an empty-state message when there are no saved attempts", async () => {
    vi.spyOn(attemptRepo, "listAttemptsByUser").mockResolvedValue([]);
    renderPage();

    await screen.findByText("아직 저장된 풀이 기록이 없습니다.");
  });

  it("deletes an attempt after confirmation and refreshes the list", async () => {
    vi.spyOn(attemptRepo, "listAttemptsByUser")
      .mockResolvedValueOnce([makeAttempt()])
      .mockResolvedValueOnce([]);
    renderPage();

    await screen.findByText("AWS · 실전 모의고사 1");
    fireEvent.click(screen.getByRole("button", { name: row("삭제") }));
    await confirmInDialog("삭제");

    await waitFor(() => expect(attemptRepo.deleteAttempt).toHaveBeenCalledWith("attempt-1"));
    await screen.findByText("아직 저장된 풀이 기록이 없습니다.");
  });

  it("조회 실패를 안내하고 재시도하면 기록을 표시합니다", async () => {
    const list = vi
      .spyOn(attemptRepo, "listAttemptsByUser")
      .mockRejectedValueOnce(new Error("boom"))
      .mockResolvedValueOnce([makeAttempt()]);
    renderPage();

    expect(
      (await screen.findByText(/풀이 기록을 불러오지 못했습니다\./)).closest('[role="alert"]'),
    ).not.toBeNull();
    // Spinner 라벨은 Astryx 알림 영역에 남으므로 텍스트 대신 progressbar로 확인한다.
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "다시 시도" }));

    await screen.findByText("AWS · 실전 모의고사 1");
    expect(list).toHaveBeenCalledTimes(2);
    expect(list).toHaveBeenLastCalledWith("user-1");
    expect(screen.queryByText(/못했습니다\./)).not.toBeInTheDocument();
  });

  it("삭제 실패 시 목록을 유지하고 삭제를 재시도할 수 있습니다", async () => {
    const list = vi
      .spyOn(attemptRepo, "listAttemptsByUser")
      .mockResolvedValueOnce([makeAttempt()])
      .mockResolvedValueOnce([]);
    vi.mocked(attemptRepo.deleteAttempt).mockRejectedValueOnce(new Error("boom"));
    renderPage();

    fireEvent.click(await screen.findByRole("button", { name: row("삭제") }));
    await confirmInDialog("삭제");
    expect(
      (await screen.findByText(/풀이 기록을 삭제하지 못했습니다\./)).closest('[role="alert"]'),
    ).not.toBeNull();
    expect(screen.getByText("AWS · 실전 모의고사 1")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: row("삭제") })).toBeEnabled();
    expect(list).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: row("삭제") }));
    await confirmInDialog("삭제");

    await screen.findByText("아직 저장된 풀이 기록이 없습니다.");
    expect(attemptRepo.deleteAttempt).toHaveBeenCalledTimes(2);
    expect(attemptRepo.deleteAttempt).toHaveBeenLastCalledWith("attempt-1");
    expect(screen.queryByText(/못했습니다\./)).not.toBeInTheDocument();
  });

  it("삭제 후 목록 갱신 실패를 안내하고 조회를 재시도합니다", async () => {
    vi.spyOn(attemptRepo, "listAttemptsByUser")
      .mockResolvedValueOnce([makeAttempt()])
      .mockRejectedValueOnce(new Error("boom"))
      .mockResolvedValueOnce([]);
    renderPage();

    fireEvent.click(await screen.findByRole("button", { name: row("삭제") }));
    await confirmInDialog("삭제");
    expect(
      (await screen.findByText(/풀이 기록을 불러오지 못했습니다\./)).closest('[role="alert"]'),
    ).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "다시 시도" }));

    await screen.findByText("아직 저장된 풀이 기록이 없습니다.");
    expect(attemptRepo.deleteAttempt).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(/못했습니다\./)).not.toBeInTheDocument();
  });

  it("does not delete when the user cancels the confirmation", async () => {
    vi.spyOn(attemptRepo, "listAttemptsByUser").mockResolvedValue([makeAttempt()]);
    renderPage();

    await screen.findByText("AWS · 실전 모의고사 1");
    fireEvent.click(screen.getByRole("button", { name: row("삭제") }));
    const dialog = await screen.findByRole("alertdialog");
    expect(within(dialog).getByText("풀이 기록 삭제")).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "취소" }));

    expect(attemptRepo.deleteAttempt).not.toHaveBeenCalled();
  });

  it("does not ask for confirmation or delete anything until the delete button is pressed", async () => {
    vi.spyOn(attemptRepo, "listAttemptsByUser").mockResolvedValue([makeAttempt()]);
    renderPage();

    await screen.findByText("AWS · 실전 모의고사 1");

    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(attemptRepo.deleteAttempt).not.toHaveBeenCalled();
  });

  describe("이름과 회차", () => {
    const submittedResult = {
      scorePercent: 50,
      correctCount: 1,
      incorrectCount: 1,
      unansweredCount: 0,
      categoryStats: [],
      difficultyStats: [],
    };
    const done = (id: string, at: string, overrides: Partial<StudyAttempt> = {}) =>
      makeAttempt({ id, submittedAt: at, updatedAt: at, result: submittedResult, ...overrides });

    it("같은 시트1 탭이어도 파일 이름으로 기록을 구분하고, 기본이 아닌 탭 이름은 함께 보여준다", async () => {
      vi.spyOn(attemptRepo, "listAttemptsByUser").mockResolvedValue([
        makeAttempt({ id: "a", spreadsheetId: "s-a", spreadsheetName: "파일 A" }),
        makeAttempt({ id: "b", spreadsheetId: "s-b", spreadsheetName: "파일 B" }),
        makeAttempt({ id: "c", spreadsheetId: "s-c", spreadsheetName: "파일 C", sheetTabName: "문제은행" }),
      ]);
      renderPage();

      await screen.findByText("AWS · 파일 A");
      expect(screen.getByText("AWS · 파일 B")).toBeInTheDocument();
      expect(screen.getByText("AWS · 파일 C · 문제은행")).toBeInTheDocument();
    });

    it("폴더 이름이 비어 있으면 구분자만 남기지 않는다", async () => {
      vi.spyOn(attemptRepo, "listAttemptsByUser").mockResolvedValue([
        makeAttempt({ certificationFolderName: "" }),
      ]);
      renderPage();

      expect(await screen.findByText("실전 모의고사 1")).toBeInTheDocument();
    });

    it("회차와 오답 다시 풀기를 표시하고 버튼의 접근 가능한 이름이 서로 다르다", async () => {
      vi.spyOn(attemptRepo, "listAttemptsByUser").mockResolvedValue([
        done("r1", "2026-09-01T00:00:00.000Z"),
        done("r2", "2026-09-08T00:00:00.000Z"),
        makeAttempt({ id: "p", updatedAt: "2026-09-10T00:00:00.000Z" }),
        done("retry", "2026-09-09T00:00:00.000Z", {
          retryOf: "r2",
          questionSnapshot: [
            { id: "q", sourceRow: 2, questionNumber: 3, difficulty: "EASY", type: "SINGLE", requiredAnswerCount: 1, text: "t", options: [], correctAnswers: ["A"], explanation: "" },
          ],
        }),
      ]);
      renderPage();

      await screen.findByText(/^오답 다시 풀기 1문항 · /);
      expect(screen.getByText(/^1회차 · /)).toBeInTheDocument();
      expect(screen.getByText(/^2회차 · /)).toBeInTheDocument();
      expect(screen.getAllByText(/^3회차 · /)).toHaveLength(1);
      const names = screen.getAllByRole("button").map((b) => b.getAttribute("aria-label") ?? b.textContent);
      const rowButtons = names.filter((n) => n && n.startsWith("AWS"));
      expect(rowButtons).toHaveLength(8);
      expect(new Set(rowButtons).size).toBe(8);
    });
  });
});

describe("HistoryPage 랜덤 풀기 기록", () => {
  afterEach(() => vi.restoreAllMocks());
  beforeEach(mockAuthenticated);

  const random = (overrides: Partial<StudyAttempt> = {}) =>
    makeAttempt({
      id: "rnd",
      spreadsheetId: "random:cert-1",
      sheetTabId: "random:cert-1",
      spreadsheetName: "랜덤 20문항",
      sheetTabName: "",
      ...overrides,
    });

  it("회차 없이 표시하고 둘째 줄이 구분자로 시작하지 않는다", async () => {
    vi.spyOn(attemptRepo, "listAttemptsByUser").mockResolvedValue([random()]);
    renderPage();
    const button = await screen.findByRole("button", {
      name: `AWS · 랜덤 20문항 ${DATE} 이어서 풀기`,
    });
    const card = button.closest("li")!;
    expect(card).not.toHaveTextContent("회차");
    expect(card).toHaveTextContent(/진행 중 · 0\/0/);
    const supporting = within(card).getByText(/진행 중/);
    expect(supporting.textContent!.startsWith(" · ")).toBe(false);
    expect(supporting.textContent).not.toMatch(/ ·\s+·/);
  });

  it("랜덤 풀기의 오답 다시 풀기는 문항 수를 보여준다", async () => {
    vi.spyOn(attemptRepo, "listAttemptsByUser").mockResolvedValue([
      random({ id: "r2", retryOf: "rnd", progress: [] }),
    ]);
    renderPage();
    expect(await screen.findByText(/오답 다시 풀기 0문항/)).toBeInTheDocument();
  });

  it("같은 폴더의 랜덤 풀기와 일반 기록이 섞여도 일반 기록 회차는 그대로다", async () => {
    vi.spyOn(attemptRepo, "listAttemptsByUser").mockResolvedValue([
      random({ updatedAt: "2026-09-05T00:00:00.000Z" }),
      makeAttempt(),
    ]);
    renderPage();
    expect(await screen.findByRole("button", { name: row("이어서 풀기") })).toBeInTheDocument();
  });
});
