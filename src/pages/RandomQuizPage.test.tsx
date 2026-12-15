import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useParams } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as authContext from "../auth/AuthContext";
import * as attemptRepo from "../storage/attemptRepo";
import * as folderQuestions from "../sheets/folderQuestions";
import { SheetsApiError } from "../sheets/sheetsClient";
import type { Question } from "../types/question";
import type { StudyAttempt } from "../types/studyAttempt";
import RandomQuizPage from "./RandomQuizPage";

function question(id: string, questionNumber: number): Question {
  return {
    id,
    sourceRow: questionNumber + 1,
    questionNumber,
    difficulty: "EASY",
    type: "SINGLE",
    requiredAnswerCount: 1,
    text: `본문 ${id}`,
    options: [{ key: "A", text: "가" }],
    correctAnswers: ["A"],
    explanation: "",
  };
}

const tab = { sheetId: 0, title: "문제은행" };
const sheet = (fileId: string, name: string, count: number) => ({
  file: { id: fileId, name, modifiedTime: "" },
  tab,
  questions: Array.from({ length: count }, (_, i) => question(`${fileId}-${i + 1}`, i + 1)),
});
const FILE_A = "실전 모의고사 1";
const FILE_B = "실전 모의고사 2";
const twoFiles = () => ({ sheets: [sheet("fa", FILE_A, 3), sheet("fb", FILE_B, 2)], skipped: [] });

function attempt(overrides: Partial<StudyAttempt> = {}): StudyAttempt {
  return {
    id: "old",
    googleUserId: "user-1",
    spreadsheetId: "fa",
    spreadsheetName: FILE_A,
    sheetTabId: "0",
    sheetTabName: "",
    parentFolderId: "folder-1",
    certificationFolderName: "AWS",
    questionSetFingerprint: "fp",
    sourceModifiedTime: "",
    lastViewedIndex: 0,
    startedAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
    progress: [],
    ...overrides,
  };
}
const answered = (questionId: string) => ({
  questionId,
  selectedAnswers: ["A"],
  status: "ANSWERED" as const,
  reviewMarked: false,
  updatedAt: "2026-12-01T00:00:00.000Z",
});

function QuizProbe() {
  const { attemptId } = useParams();
  return <div>퀴즈 {attemptId}</div>;
}

function renderPage(state: unknown = { folderName: "AWS" }) {
  return render(
    <MemoryRouter initialEntries={[{ pathname: "/folders/folder-1/random", state }]}>
      <Routes>
        <Route path="/folders/:folderId/random" element={<RandomQuizPage />} />
        <Route path="/quiz/:attemptId" element={<QuizProbe />} />
      </Routes>
    </MemoryRouter>,
  );
}

const startButton = () => screen.getByRole("button", { name: /문항 시작$/ });
const fileBox = (name: string) => screen.getByRole("checkbox", { name: new RegExp(name) });

describe("RandomQuizPage", () => {
  const markExpired = vi.fn();
  const getAccessToken = vi.fn(() => "token");
  let authStatus: "connected" | "expired";

  beforeEach(() => {
    authStatus = "connected";
    vi.spyOn(authContext, "useAuth").mockImplementation(
      () =>
        ({
          status: authStatus,
          googleUserId: "user-1",
          email: "u@example.com",
          error: null,
          connect: vi.fn(),
          disconnect: vi.fn(),
          markExpired,
          getAccessToken,
        }) as unknown as ReturnType<typeof authContext.useAuth>,
    );
    vi.spyOn(folderQuestions, "readFolderQuestions").mockResolvedValue(twoFiles());
  });
  afterEach(() => vi.restoreAllMocks());

  it("파일을 모두 고른 채 시작하고 개수를 보여준다", async () => {
    renderPage();
    expect(await screen.findByText("고른 시험의 문제 5개 · 안 푼 문제 5개")).toBeInTheDocument();
    expect(fileBox(FILE_A)).toBeChecked();
    expect(fileBox(FILE_B)).toBeChecked();
    expect(startButton()).toHaveAccessibleName("5문항 시작");
    expect(screen.getByRole("radio", { name: "20문항" })).toBeChecked();
  });

  it("파일을 빼면 개수가 바뀌고 모두 빼면 이유와 함께 시작할 수 없다", async () => {
    renderPage();
    await screen.findByText(/고른 시험의 문제 5개/);
    fireEvent.click(fileBox(FILE_B));
    const count = screen.getByText(/고른 시험의 문제 3개/);
    const status = count.closest('[role="status"]');
    expect(status).not.toBeNull();
    expect(startButton()).toHaveAccessibleName("3문항 시작");
    fireEvent.click(fileBox(FILE_A));
    expect(startButton()).toHaveAttribute("aria-disabled", "true");
    expect(status).toHaveTextContent("섞을 시험 파일을 하나 이상 고르세요.");
  });

  it("고른 문항 수보다 문제가 많으면 그 수만큼만 시작한다", async () => {
    vi.spyOn(folderQuestions, "readFolderQuestions").mockResolvedValue({
      sheets: [sheet("fa", FILE_A, 30)],
      skipped: [],
    });
    renderPage();
    await screen.findByText(/고른 시험의 문제 30개/);
    expect(startButton()).toHaveAccessibleName("20문항 시작");
    fireEvent.click(screen.getByRole("radio", { name: "10문항" }));
    expect(startButton()).toHaveAccessibleName("10문항 시작");
    fireEvent.click(screen.getByRole("radio", { name: "50문항" }));
    expect(startButton()).toHaveAccessibleName("30문항 시작");
  });

  it("안 푼 문제만 고르면 푼 문제를 빼고 센다", async () => {
    vi.spyOn(attemptRepo, "listAttemptsByUser").mockResolvedValue([
      attempt({ progress: [{ ...answered("fa-1"), checkedAt: "2026-12-01T01:00:00.000Z" }] }),
    ]);
    renderPage();
    await screen.findByText(/안 푼 문제 4개/);
    fireEvent.click(screen.getByRole("checkbox", { name: "안 푼 문제만" }));
    expect(startButton()).toHaveAccessibleName("4문항 시작");
  });

  it("안 푼 문제가 없으면 시작할 수 없고 이유를 알린다", async () => {
    vi.spyOn(attemptRepo, "listAttemptsByUser").mockResolvedValue([
      attempt({
        submittedAt: "2026-12-02T00:00:00.000Z",
        progress: ["fa-1", "fa-2", "fa-3", "fb-1", "fb-2"].map(answered),
      }),
    ]);
    renderPage();
    await screen.findByText(/안 푼 문제 0개/);
    fireEvent.click(screen.getByRole("checkbox", { name: "안 푼 문제만" }));
    expect(screen.getByText("안 푼 문제가 없습니다.")).toBeInTheDocument();
    expect(screen.queryByText(/하나 이상 고르세요/)).toBeNull();
    expect(screen.getByRole("button", { name: /시작$/ })).toHaveAttribute("aria-disabled", "true");
  });

  it("풀이 기록을 읽는 동안에는 안 푼 문제만으로 시작하지 못한다", async () => {
    vi.spyOn(attemptRepo, "listAttemptsByUser").mockReturnValue(new Promise(() => undefined));
    renderPage();
    await screen.findByText(/고른 시험의 문제 5개/);
    fireEvent.click(screen.getByRole("checkbox", { name: "안 푼 문제만" }));
    expect(screen.getByText(/풀이 기록을 읽는 중/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /시작$/ })).toHaveAttribute("aria-disabled", "true");
  });

  it("풀이 기록을 읽지 못해도 전체에서 뽑을 수 있다", async () => {
    vi.spyOn(attemptRepo, "listAttemptsByUser").mockRejectedValue(new Error("offline"));
    renderPage();
    expect(await screen.findByText(/풀이 기록을 읽지 못해/)).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "안 푼 문제만" })).toHaveAttribute("aria-disabled", "true");
    expect(startButton()).not.toHaveAttribute("aria-disabled", "true");
  });

  it("시작하면 기록 하나를 저장하고 풀이 화면으로 간다(두 번 눌러도 하나)", async () => {
    const save = vi.spyOn(attemptRepo, "saveAttempt");
    renderPage({ folderName: "AWS" });
    await screen.findByText(/고른 시험의 문제 5개/);
    const button = startButton();
    fireEvent.click(button);
    fireEvent.click(button);
    expect(await screen.findByText(/^퀴즈 user-1:random:folder-1/)).toBeInTheDocument();
    expect(save).toHaveBeenCalledTimes(1);
    const saved = save.mock.calls[0][0];
    expect(saved.spreadsheetId).toBe("random:folder-1");
    expect(saved.parentFolderId).toBe("folder-1");
    expect(saved.certificationFolderName).toBe("AWS");
    expect(saved.questionSnapshot!.map((q) => q.questionNumber)).toEqual([1, 2, 3, 4, 5]);
    expect(saved.questionSnapshot!.map((q) => q.id).sort()).toEqual(["fa-1", "fa-2", "fa-3", "fb-1", "fb-2"]);
    expect(saved.questionSnapshot!.every((q) => q.sourceLabel?.startsWith("실전 모의고사"))).toBe(true);
  });

  it("폴더 이름이 없으면 빈 문자열로 저장한다", async () => {
    const save = vi.spyOn(attemptRepo, "saveAttempt");
    renderPage(null);
    await screen.findByText(/고른 시험의 문제 5개/);
    fireEvent.click(startButton());
    await screen.findByText(/^퀴즈/);
    expect(save.mock.calls[0][0].certificationFolderName).toBe("");
  });

  it("저장에 실패하면 화면에 남아 오류를 보여주고 다시 시작할 수 있다", async () => {
    const save = vi
      .spyOn(attemptRepo, "saveAttempt")
      .mockRejectedValueOnce(new Error("문제 수가 너무 많아 저장할 수 없습니다."));
    renderPage();
    await screen.findByText(/고른 시험의 문제 5개/);
    fireEvent.click(startButton());
    const message = await screen.findByText("문제 수가 너무 많아 저장할 수 없습니다.");
    expect(message.closest('[role="alert"]')).not.toBeNull();
    fireEvent.click(startButton());
    expect(await screen.findByText(/^퀴즈/)).toBeInTheDocument();
    expect(save).toHaveBeenCalledTimes(2);
  });

  it("이 폴더에서 진행 중인 가장 최근 랜덤 풀기만 이어서 풀기로 보여준다", async () => {
    const random = (id: string, overrides: Partial<StudyAttempt> = {}) =>
      attempt({
        id,
        spreadsheetId: "random:folder-1",
        spreadsheetName: "랜덤 4문항",
        progress: [answered("fa-1"), { ...answered("fa-2"), status: "UNSEEN" as const }, answered("fa-3"), answered("fb-1")],
        ...overrides,
      });
    vi.spyOn(attemptRepo, "listAttemptsByUser").mockResolvedValue([
      random("older", { updatedAt: "2026-12-02T00:00:00.000Z" }),
      random("newest", { updatedAt: "2026-12-05T00:00:00.000Z" }),
      random("retry", { updatedAt: "2026-12-09T00:00:00.000Z", retryOf: "x" }),
      random("done", { updatedAt: "2026-12-08T00:00:00.000Z", submittedAt: "2026-12-08T00:00:00.000Z" }),
      random("other", { updatedAt: "2026-12-07T00:00:00.000Z", spreadsheetId: "random:folder-2" }),
    ]);
    renderPage();
    const resume = await screen.findByRole("button", { name: /이어서 풀기/ });
    expect(screen.getAllByRole("button", { name: /이어서 풀기/ })).toHaveLength(1);
    expect(screen.getByText(/랜덤 4문항/)).toBeInTheDocument();
    expect(screen.getByText(/3\/4/)).toBeInTheDocument();
    fireEvent.click(resume);
    expect(await screen.findByText("퀴즈 newest")).toBeInTheDocument();
  });

  it("진행 중인 풀이가 없으면 이어서 풀기를 보여주지 않는다", async () => {
    renderPage();
    await screen.findByText(/고른 시험의 문제 5개/);
    expect(screen.queryByRole("button", { name: /이어서 풀기/ })).toBeNull();
  });

  it("다시 읽으면 파일 선택이 모두 선택으로 돌아간다", async () => {
    const read = vi.spyOn(folderQuestions, "readFolderQuestions").mockResolvedValue({
      ...twoFiles(),
      skipped: [{ name: "깨진 파일", reason: "검증 오류가 1건 있어 제외했습니다." }],
    });
    renderPage();
    await screen.findByText(/1개 파일을 제외했습니다/);
    fireEvent.click(fileBox(FILE_A));
    expect(fileBox(FILE_A)).not.toBeChecked();
    fireEvent.click(screen.getByRole("button", { name: "다시 읽기" }));
    await waitFor(() => expect(read).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(fileBox(FILE_A)).toBeChecked());
  });

  it("파일마다 풀 수 있는 문항 수를 보여주고 문제가 없는 파일은 뺀다", async () => {
    vi.spyOn(folderQuestions, "readFolderQuestions").mockResolvedValue({
      sheets: [sheet("fa", FILE_A, 3), sheet("fe", "빈 시험", 0)],
      skipped: [],
    });
    renderPage();
    await screen.findByRole("checkbox", { name: new RegExp(FILE_A) });
    expect(screen.getByText("문제 3개")).toBeInTheDocument();
    expect(screen.queryByRole("checkbox", { name: /빈 시험/ })).toBeNull();
  });

  it("폴더에 시트 파일이 없으면 안내한다", async () => {
    vi.spyOn(folderQuestions, "readFolderQuestions").mockResolvedValue({ sheets: [], skipped: [] });
    renderPage();
    expect(await screen.findByText(/Sheet 파일이 없습니다/)).toBeInTheDocument();
  });

  it("읽기에 실패하면 오류를 보여준다", async () => {
    vi.spyOn(folderQuestions, "readFolderQuestions").mockRejectedValue(new TypeError("Failed to fetch"));
    renderPage();
    expect((await screen.findByText("폴더를 읽지 못했습니다.")).closest('[role="alert"]')).not.toBeNull();
  });
  describe("다시 읽은 뒤 포커스", () => {
    const skippedResult = { ...twoFiles(), skipped: [{ name: "깨진 파일", reason: "검증 오류" }] };
    const heading = () => screen.getByRole("heading", { level: 1, name: "랜덤 풀기" });

    it("다시 읽기를 누르면 제목에 포커스가 가고 읽기가 끝나도 유지된다", async () => {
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

    it("다시 시도를 누르면 제목에 포커스가 간다", async () => {
      vi.spyOn(folderQuestions, "readFolderQuestions")
        .mockRejectedValueOnce(new TypeError("Failed to fetch"))
        .mockResolvedValue(twoFiles());
      renderPage();
      fireEvent.click(await screen.findByRole("button", { name: "다시 시도" }));
      expect(heading()).toHaveFocus();
      await screen.findByText(/고른 시험의 문제 5개/);
      expect(heading()).toHaveFocus();
    });

    it("다시 읽다가 연결이 만료되면 드라이브 다시 연결 버튼에 포커스가 간다", async () => {
      vi.spyOn(folderQuestions, "readFolderQuestions")
        .mockResolvedValueOnce(skippedResult)
        .mockImplementation(() => {
          authStatus = "expired";
          return Promise.reject(new SheetsApiError(401, "x"));
        });
      renderPage();
      fireEvent.click(await screen.findByRole("button", { name: "다시 읽기" }));
      expect(await screen.findByRole("button", { name: "드라이브 다시 연결" })).toHaveFocus();
    });

    it("처음부터 만료된 경우에는 포커스를 옮기지 않는다", async () => {
      authStatus = "expired";
      vi.spyOn(folderQuestions, "readFolderQuestions").mockRejectedValue(new SheetsApiError(401, "x"));
      renderPage();
      expect(await screen.findByRole("button", { name: "드라이브 다시 연결" })).not.toHaveFocus();
    });
  });
});
