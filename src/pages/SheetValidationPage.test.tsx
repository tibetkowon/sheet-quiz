import { MemoryRouter, Route, Routes } from "react-router-dom";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as googleIdentity from "../auth/googleIdentity";
import * as userInfo from "../auth/userInfo";
import * as sheetsClient from "../sheets/sheetsClient";
import { AuthProvider } from "../auth/AuthContext";
import { ConnectGate, renderWithConnectedAuth } from "../test/renderWithConnectedAuth";
import * as attemptRepo from "../storage/attemptRepo";
import { validateQuestions } from "../sheets/validateQuestions";
import { parseSheetRows } from "../sheets/parseQuestions";
import type { StudyAttempt } from "../types/studyAttempt";
import SheetValidationPage from "./SheetValidationPage";

const VALID_HEADER = [
  "번호",
  "분류",
  "난이도",
  "유형",
  "문제",
  "보기 A",
  "보기 B",
  "보기 C",
  "보기 D",
  "정답",
  "해설",
];

function renderValidation() {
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

  return renderWithConnectedAuth(
    <Routes>
      <Route path="/sheets/:spreadsheetId/validate" element={<SheetValidationPage />} />
      <Route path="/sheets/sheet-1/keywords" element={<div>키워드 화면</div>} />
    </Routes>,
    [
      {
        pathname: "/sheets/sheet-1/validate",
        state: { fileName: "1주차 문제", tabId: 0, tabTitle: "문제은행" },
      },
    ],
  );
}

function renderWithResumeRoutes() {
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
  return renderWithConnectedAuth(
    <Routes>
      <Route path="/sheets/:spreadsheetId/validate" element={<SheetValidationPage />} />
      <Route path="/quiz/:attemptId/resume" element={<div>이어 풀기 화면</div>} />
    </Routes>,
    [
      {
        pathname: "/sheets/sheet-1/validate",
        state: { fileName: "1주차 문제", tabId: 0, tabTitle: "문제은행" },
      },
    ],
  );
}

describe("SheetValidationPage", () => {
  afterEach(() => vi.restoreAllMocks());

  it("shows the question count when validation has no errors", async () => {
    vi.spyOn(sheetsClient, "getSheetValues").mockResolvedValue([
      VALID_HEADER,
      ["1", "분류", "MEDIUM", "SINGLE", "문제 1", "A", "B", "", "", "A", "해설"],
      ["2", "분류", "MEDIUM", "SINGLE", "문제 2", "A", "B", "", "", "A", "해설"],
    ]);

    renderValidation();

    await waitFor(() => expect(screen.getByText(/문제 2개/)).toBeInTheDocument());
  });

  it("keeps the file name out of the result heading", async () => {
    vi.spyOn(sheetsClient, "getSheetValues").mockResolvedValue([
      VALID_HEADER,
      ["1", "분류", "MEDIUM", "SINGLE", "문제 1", "A", "B", "", "", "A", "해설"],
    ]);

    renderValidation();

    const heading = await screen.findByRole("heading", { level: 1 });
    expect(heading).toHaveTextContent(/^검증 완료$/);
    expect(screen.getByText("1주차 문제")).toBeInTheDocument();
  });

  it("shows the file name beside a failed validation without putting it in the heading", async () => {
    vi.spyOn(sheetsClient, "getSheetValues").mockResolvedValue([
      ["번호", "문제"],
      ["1", "본문"],
    ]);

    renderValidation();

    const heading = await screen.findByRole("heading", { level: 1 });
    expect(heading).toHaveTextContent("시트에서 고칠 부분이 1곳 있어요");
    expect(heading).not.toHaveTextContent("1주차 문제");
    expect(screen.getByText("1주차 문제")).toBeInTheDocument();
    expect(screen.getByText("필수 헤더가 없습니다.")).toBeInTheDocument();
    expect(screen.queryByText(/category/)).not.toBeInTheDocument();
  });

  it("lists blocking errors with sheet name, row number, and message", async () => {
    vi.spyOn(sheetsClient, "getSheetValues").mockResolvedValue([
      VALID_HEADER,
      ["1", "분류", "MEDIUM", "SINGLE", "", "A", "B", "", "", "A", "해설"],
    ]);

    renderValidation();

    await waitFor(() =>
      expect(screen.getByText("시트에서 고칠 부분이 1곳 있어요")).toBeInTheDocument(),
    );
    expect(screen.getByText(/문제은행 · 2행/)).toBeInTheDocument();
    expect(screen.getByText("문제 본문이 비어 있습니다.")).toBeInTheDocument();
  });

  it("opens the keywords page even when validation blocks starting the quiz", async () => {
    vi.spyOn(sheetsClient, "getSheetValues").mockResolvedValue([
      VALID_HEADER,
      ["1", "분류", "MEDIUM", "SINGLE", "", "A", "B", "", "", "A", "해설"],
    ]);

    renderValidation();
    await screen.findByRole("button", { name: "다시 검증" });
    await userEvent.click(screen.getByRole("button", { name: "키워드 보기" }));

    expect(await screen.findByText("키워드 화면")).toBeInTheDocument();
  });

  it("copies the error list to the clipboard and shows confirmation", async () => {
    vi.spyOn(sheetsClient, "getSheetValues").mockResolvedValue([
      VALID_HEADER,
      ["1", "분류", "MEDIUM", "SINGLE", "", "A", "B", "", "", "A", "해설"],
    ]);
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });

    renderValidation();
    await waitFor(() => screen.getByRole("button", { name: "오류 목록 복사" }));

    await userEvent.click(screen.getByRole("button", { name: "오류 목록 복사" }));

    expect(writeText).toHaveBeenCalledWith(expect.stringContaining("# 시트 검증 결과"));
    await screen.findByText("복사됨");
  });

  it("re-fetches when 다시 검증 is clicked", async () => {
    const spy = vi
      .spyOn(sheetsClient, "getSheetValues")
      .mockResolvedValue([
        VALID_HEADER,
        ["1", "분류", "MEDIUM", "SINGLE", "", "A", "B", "", "", "A", "해설"],
      ]);

    renderValidation();
    await waitFor(() => screen.getByText("다시 검증"));

    await userEvent.click(screen.getByText("다시 검증"));

    await waitFor(() => expect(spy).toHaveBeenCalledTimes(2));
  });

  it("shows a retryable error banner when the Sheet request fails", async () => {
    vi.spyOn(sheetsClient, "getSheetValues").mockRejectedValue(
      new (await import("../sheets/sheetsClient")).SheetsApiError(
        500,
        "Sheet 데이터를 불러오지 못했습니다.",
      ),
    );

    renderValidation();

    expect(
      (await screen.findByText(/Sheet 데이터를 불러오지 못했습니다\./)).closest('[role="alert"]'),
    ).not.toBeNull();
  });

  it("shows warnings without blocking when only warnings are present", async () => {
    vi.spyOn(sheetsClient, "getSheetValues").mockResolvedValue([
      VALID_HEADER,
      ["1", "분류", "MEDIUM", "SINGLE", "문제 1", "A", "B", "", "", "A", ""],
    ]);

    renderValidation();

    await waitFor(() => expect(screen.getByText(/문제 1개/)).toBeInTheDocument());
    expect(screen.getByText(/경고 1건/)).toBeInTheDocument();
    expect(screen.getByText(/해설이 비어 있습니다\./)).toBeInTheDocument();
  });

  it("creates a new attempt and navigates to the quiz when 풀이 시작 is clicked", async () => {
    vi.spyOn(sheetsClient, "getSheetValues").mockResolvedValue([
      VALID_HEADER,
      ["1", "분류", "MEDIUM", "SINGLE", "문제 1", "A", "B", "", "", "A", "해설"],
    ]);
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

    render(
      <MemoryRouter
        initialEntries={[
          {
            pathname: "/sheets/sheet-1/validate",
            state: {
              fileName: "1주차 문제",
              tabId: 0,
              tabTitle: "문제은행",
              parentFolderId: "cert-1",
              certificationFolderName: "AWS",
              sourceModifiedTime: "2026-09-01T00:00:00.000Z",
            },
          },
        ]}
      >
        <AuthProvider clientId="client-id">
          <ConnectGate>
            <Routes>
              <Route path="/sheets/:spreadsheetId/validate" element={<SheetValidationPage />} />
              <Route path="/quiz/:attemptId" element={<div>퀴즈 화면</div>} />
            </Routes>
          </ConnectGate>
        </AuthProvider>
      </MemoryRouter>,
    );

    await waitFor(() => screen.getByRole("button", { name: "풀이 시작" }));
    await userEvent.click(screen.getByRole("button", { name: "풀이 시작" }));

    await waitFor(() => expect(screen.getByText("퀴즈 화면")).toBeInTheDocument());
  });

  it("shows the save error message when 풀이 시작 fails to save", async () => {
    vi.spyOn(sheetsClient, "getSheetValues").mockResolvedValue([
      VALID_HEADER,
      ["1", "분류", "MEDIUM", "SINGLE", "문제 1", "A", "B", "", "", "A", "해설"],
    ]);
    vi.spyOn(attemptRepo, "saveAttempt").mockRejectedValue(
      new Error("문제 수가 너무 많아 저장할 수 없습니다. 시트를 나눠주세요."),
    );

    renderValidation();

    await waitFor(() => screen.getByRole("button", { name: "풀이 시작" }));
    await userEvent.click(screen.getByRole("button", { name: "풀이 시작" }));

    const message = await screen.findByText(/문제 수가 너무 많아 저장할 수 없습니다/);
    expect(message.closest('[role="alert"]')).not.toBeNull();
  });

  it("shows an empty-state message instead of 풀이 시작 when the sheet has zero questions", async () => {
    vi.spyOn(sheetsClient, "getSheetValues").mockResolvedValue([VALID_HEADER]);

    renderValidation();

    await waitFor(() =>
      expect(screen.getByText(/이 시트에는 풀 수 있는 문제가 없습니다/)).toBeInTheDocument(),
    );
    expect(screen.queryByRole("button", { name: "풀이 시작" })).not.toBeInTheDocument();
  });

  describe("기존 기록이 있을 때", () => {
    const ROWS = [
      [...VALID_HEADER],
      ["1", "분류", "MEDIUM", "SINGLE", "문제 1", "A", "B", "", "", "A", "새 해설"],
    ];

    function makeExisting(): StudyAttempt {
      const { headerIndex, rows } = parseSheetRows([
        VALID_HEADER,
        ["1", "분류", "MEDIUM", "SINGLE", "문제 1", "A", "B", "", "", "A", "옛 해설"],
      ]);
      const { questions } = validateQuestions(headerIndex, rows, {
        sheetName: "문제은행",
        spreadsheetId: "sheet-1",
        sheetTabId: "0",
      });
      return {
        id: "existing",
        googleUserId: "user-1",
        spreadsheetId: "sheet-1",
        spreadsheetName: "1주차 문제",
        sheetTabId: "0",
        sheetTabName: "문제은행",
        parentFolderId: "",
        certificationFolderName: "",
        questionSetFingerprint: "fp",
        sourceModifiedTime: "",
        lastViewedIndex: 0,
        startedAt: "2026-09-04T00:00:00.000Z",
        updatedAt: "2026-09-04T00:00:00.000Z",
        submittedAt: "2026-09-05T00:00:00.000Z",
        progress: [
          {
            questionId: questions[0].id,
            selectedAnswers: ["A"],
            status: "ANSWERED",
            reviewMarked: false,
            updatedAt: "2026-09-04T00:00:00.000Z",
          },
        ],
        questionSnapshot: questions,
      };
    }

    it("풀이 시작을 누르면 같은 기록에 새 해설을 저장하고 이동합니다", async () => {
      vi.spyOn(sheetsClient, "getSheetValues").mockResolvedValue(ROWS);
      vi.spyOn(attemptRepo, "getAttempt").mockResolvedValue(makeExisting());
      const save = vi.spyOn(attemptRepo, "saveAttempt").mockResolvedValue();
      renderValidation();

      await userEvent.click(await screen.findByRole("button", { name: "풀이 시작" }));

      await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
      const saved = save.mock.calls[0][0];
      expect(saved.id).toBe("existing");
      expect(saved.questionSnapshot?.[0].explanation).toBe("새 해설");
      expect(saved.progress[0].selectedAnswers).toEqual(["A"]);
      expect(saved.submittedAt).toBe("2026-09-05T00:00:00.000Z");
    });

    it("해설이 같으면 저장하지 않습니다", async () => {
      vi.spyOn(sheetsClient, "getSheetValues").mockResolvedValue([
        VALID_HEADER,
        ["1", "분류", "MEDIUM", "SINGLE", "문제 1", "A", "B", "", "", "A", "옛 해설"],
      ]);
      vi.spyOn(attemptRepo, "getAttempt").mockResolvedValue(makeExisting());
      const save = vi.spyOn(attemptRepo, "saveAttempt").mockResolvedValue();
      renderValidation();

      await userEvent.click(await screen.findByRole("button", { name: "풀이 시작" }));

      await waitFor(() => expect(attemptRepo.getAttempt).toHaveBeenCalled());
      expect(save).not.toHaveBeenCalled();
    });

    it("저장이 실패해도 기존 기록으로 이동합니다", async () => {
      vi.spyOn(sheetsClient, "getSheetValues").mockResolvedValue(ROWS);
      vi.spyOn(attemptRepo, "getAttempt").mockResolvedValue(makeExisting());
      vi.spyOn(attemptRepo, "saveAttempt").mockRejectedValue(new Error("900KB 초과"));
      const logged = vi.spyOn(console, "error").mockImplementation(() => {});
      renderWithResumeRoutes();

      await userEvent.click(await screen.findByRole("button", { name: "풀이 시작" }));

      expect(await screen.findByText("이어 풀기 화면")).toBeInTheDocument();
      expect(logged).toHaveBeenCalled();
    });
  });
});
