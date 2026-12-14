// src/pages/ResultsPage.test.tsx
import { MemoryRouter, Route, Routes, useParams } from "react-router-dom";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import * as attemptRepo from "../storage/attemptRepo";
import { getAttempt, saveAttempt } from "../storage/attemptRepo";
import { computeStudyResult } from "../quiz/grading";
import type { StudyAttempt } from "../types/studyAttempt";
import type { Question } from "../types/question";
import ResultsPage from "./ResultsPage";
import * as exportModule from "../quiz/export";

vi.mock("../quiz/export", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../quiz/export")>();
  return { ...actual, downloadTextFile: vi.fn() };
});

function makeQuestion(
  id: string,
  questionNumber: number,
  overrides: Partial<Question> = {},
): Question {
  return {
    id,
    sourceRow: questionNumber + 1,
    questionNumber,
    category: "컴퓨팅",
    difficulty: "MEDIUM",
    type: "SINGLE",
    requiredAnswerCount: 1,
    text: `문제 ${questionNumber} 본문`,
    options: [
      { key: "A", text: "정답 보기", explanation: "A 보기 설명" },
      { key: "B", text: "오답 보기", explanation: "B 보기 설명" },
    ],
    correctAnswers: ["A"],
    explanation: `문제 ${questionNumber} 해설`,
    ...overrides,
  };
}

function makeSubmittedAttempt(): StudyAttempt {
  const questions = [
    makeQuestion("q1", 1, { category: "컴퓨팅", difficulty: "EASY" }),
    makeQuestion("q2", 2, { category: "보안", difficulty: "MEDIUM" }),
    makeQuestion("q3", 3, { category: "네트워크", difficulty: "HARD" }),
  ];
  const progress = [
    {
      questionId: "q1",
      selectedAnswers: ["A"],
      status: "ANSWERED" as const,
      reviewMarked: false,
      updatedAt: "",
    },
    {
      questionId: "q2",
      selectedAnswers: ["B"],
      status: "ANSWERED" as const,
      reviewMarked: true,
      updatedAt: "",
    },
    {
      questionId: "q3",
      selectedAnswers: [],
      status: "UNSEEN" as const,
      reviewMarked: false,
      updatedAt: "",
    },
  ];
  return {
    id: "attempt-1",
    googleUserId: "user-1",
    spreadsheetId: "sheet-1",
    spreadsheetName: "실전 모의고사 1",
    sheetTabId: "0",
    sheetTabName: "문제은행",
    parentFolderId: "cert-1",
    certificationFolderName: "AWS",
    questionSetFingerprint: "fp-1",
    sourceModifiedTime: "2026-09-01T00:00:00.000Z",
    lastViewedIndex: 0,
    startedAt: "2026-09-05T00:00:00.000Z",
    updatedAt: "2026-09-05T00:00:00.000Z",
    submittedAt: "2026-09-05T00:05:00.000Z",
    progress,
    questionSnapshot: questions,
    result: computeStudyResult(questions, progress),
  };
}

function QuizProbe({ label }: { label: string }) {
  const { attemptId } = useParams();
  return <div>{`${label} 화면 ${attemptId}`}</div>;
}

function renderResults(id: string) {
  return render(
    <MemoryRouter initialEntries={[`/results/${id}`]}>
      <Routes>
        <Route path="/results/:attemptId" element={<ResultsPage />} />
        <Route path="/quiz/:attemptId" element={<QuizProbe label="퀴즈" />} />
        <Route path="/quiz/:attemptId/resume" element={<QuizProbe label="이어 풀기" />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("ResultsPage", () => {
  it("shows the score, correct/total, and flagged counts", async () => {
    await saveAttempt(makeSubmittedAttempt());

    renderResults("attempt-1");

    await waitFor(() => expect(screen.getByText("33%")).toBeInTheDocument());
    expect(screen.getByText("1/3")).toBeInTheDocument();
  });

  it("titles the page and shows which sheet and tab the result belongs to", async () => {
    await saveAttempt(makeSubmittedAttempt());

    renderResults("attempt-1");

    const heading = await screen.findByRole("heading", { level: 1 });
    expect(heading).toHaveTextContent(/^풀이 결과$/);
    expect(await screen.findByText("AWS · 실전 모의고사 1 · 문제은행 · 1회차")).toBeInTheDocument();
  });

  it("marks the selected filter as pressed", async () => {
    await saveAttempt(makeSubmittedAttempt());

    renderResults("attempt-1");
    await waitFor(() => screen.getByText("문제 1 본문"));

    expect(screen.getByRole("button", { name: "전체" })).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(screen.getByRole("button", { name: "오답" }));
    expect(screen.getByRole("button", { name: "오답" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "전체" })).toHaveAttribute("aria-pressed", "false");
  });

  it("filters to only incorrect questions when 오답 is selected", async () => {
    await saveAttempt(makeSubmittedAttempt());

    renderResults("attempt-1");
    await waitFor(() => screen.getByText("문제 1 본문"));
    expect(screen.getByText("문제 2 본문")).toBeInTheDocument();
    expect(screen.getByText("문제 3 본문")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "오답" }));

    expect(screen.queryByText("문제 1 본문")).not.toBeInTheDocument();
    expect(screen.getByText("문제 2 본문")).toBeInTheDocument();
    expect(screen.queryByText("문제 3 본문")).not.toBeInTheDocument();
  });

  it("reflects live progress even when the stored result snapshot is stale", async () => {
    const attempt = makeSubmittedAttempt();
    // Simulate a post-submission edit: q3 was originally unanswered (incorrect for
    // scoring purposes) but the user went back and answered it correctly, WITHOUT
    // resubmitting — attempt.result is now stale relative to attempt.progress.
    const editedProgress = attempt.progress.map((p) =>
      p.questionId === "q3" ? { ...p, selectedAnswers: ["A"], status: "ANSWERED" as const } : p,
    );
    await saveAttempt({ ...attempt, progress: editedProgress });

    renderResults("attempt-1");

    // Original stored result was 33% (1/3); live recomputation should now show 67% (2/3).
    await waitFor(() => expect(screen.getByText("67%")).toBeInTheDocument());
    expect(screen.getByText("2/3")).toBeInTheDocument();
  });

  it("filters to only correct questions when 정답 is selected", async () => {
    await saveAttempt(makeSubmittedAttempt());

    renderResults("attempt-1");
    await waitFor(() => screen.getByText("문제 1 본문"));

    await userEvent.click(screen.getByRole("button", { name: "정답" }));

    expect(screen.getByText("문제 1 본문")).toBeInTheDocument();
    expect(screen.queryByText("문제 2 본문")).not.toBeInTheDocument();
    expect(screen.queryByText("문제 3 본문")).not.toBeInTheDocument();
  });

  it("filters to only unanswered questions when 미응답 is selected", async () => {
    await saveAttempt(makeSubmittedAttempt());

    renderResults("attempt-1");
    await waitFor(() => screen.getByText("문제 1 본문"));

    await userEvent.click(screen.getByRole("button", { name: "미응답" }));

    expect(screen.queryByText("문제 1 본문")).not.toBeInTheDocument();
    expect(screen.queryByText("문제 2 본문")).not.toBeInTheDocument();
    expect(screen.getByText("문제 3 본문")).toBeInTheDocument();
  });

  it("filters to only flagged questions when 다시 볼 문제 is selected", async () => {
    await saveAttempt(makeSubmittedAttempt());

    renderResults("attempt-1");
    await waitFor(() => screen.getByText("문제 1 본문"));

    await userEvent.click(screen.getByRole("button", { name: "다시 볼 문제" }));

    expect(screen.queryByText("문제 1 본문")).not.toBeInTheDocument();
    expect(screen.getByText("문제 2 본문")).toBeInTheDocument();
    expect(screen.queryByText("문제 3 본문")).not.toBeInTheDocument();
  });

  it("expands a question to show per-option correctness and explanations", async () => {
    await saveAttempt(makeSubmittedAttempt());

    renderResults("attempt-1");
    await waitFor(() => screen.getByText("문제 2 본문"));

    await userEvent.click(screen.getByText("문제 2 본문"));

    expect(screen.getByText(/A 보기 설명/)).toBeInTheDocument();
    expect(screen.getByText("B가 오답인 이유")).toBeInTheDocument();
    expect(screen.getByText("B 보기 설명")).toBeInTheDocument();
    expect(screen.getByText("내 선택: B")).toBeInTheDocument();
  });

  it("labels the question explanation so it is not mistaken for an option hint", async () => {
    await saveAttempt(makeSubmittedAttempt());

    renderResults("attempt-1");
    await waitFor(() => screen.getByText("문제 2 본문"));
    expect(screen.queryByRole("button", { name: "해설" })).not.toBeInTheDocument();

    await userEvent.click(screen.getByText("문제 2 본문"));

    expect(screen.getByRole("button", { name: "해설" })).toBeInTheDocument();
    expect(screen.getByText("문제 2 해설")).toBeInTheDocument();
  });

  it("downloads a Markdown file with the score when Markdown 다운로드 is clicked", async () => {
    await saveAttempt(makeSubmittedAttempt());
    renderResults("attempt-1");
    await waitFor(() => screen.getByText("문제 1 본문"));

    await userEvent.click(screen.getByRole("button", { name: "Markdown 다운로드" }));

    expect(exportModule.downloadTextFile).toHaveBeenCalledWith(
      expect.stringMatching(/\.md$/),
      expect.stringContaining("점수:"),
      "text/markdown",
    );
  });

  it("downloads a JSON file when JSON 다운로드 is clicked", async () => {
    await saveAttempt(makeSubmittedAttempt());
    renderResults("attempt-1");
    await waitFor(() => screen.getByText("문제 1 본문"));

    await userEvent.click(screen.getByRole("button", { name: "JSON 다운로드" }));

    expect(exportModule.downloadTextFile).toHaveBeenCalledWith(
      expect.stringMatching(/\.json$/),
      expect.stringContaining('"scorePercent"'),
      "application/json",
    );
  });

  it("읽기에 실패하면 오류와 다시 시도 버튼을 보여주고 다시 시도하면 불러옵니다", async () => {
    await saveAttempt(makeSubmittedAttempt());
    vi.spyOn(attemptRepo, "getAttempt").mockRejectedValueOnce(new Error("연결 실패"));

    renderResults("attempt-1");

    const message = await screen.findByText("풀이 기록을 불러오지 못했습니다.");
    expect(message.closest('[role="alert"]')).not.toBeNull();

    await userEvent.click(screen.getByRole("button", { name: "다시 시도" }));

    await waitFor(() => expect(screen.getByText("33%")).toBeInTheDocument());
  });

  it("shows a not-found message when the attempt hasn't been submitted", async () => {
    const attempt = makeSubmittedAttempt();
    await saveAttempt({ ...attempt, result: undefined, submittedAt: undefined });

    renderResults("attempt-1");

    await waitFor(() =>
      expect(screen.getByText(/제출된 결과를 찾을 수 없습니다/)).toBeInTheDocument(),
    );
  });

  describe("랜덤 풀기", () => {
    const random = (): StudyAttempt => {
      const base = makeSubmittedAttempt();
      return {
        ...base,
        spreadsheetId: "random:cert-1",
        sheetTabId: "random:cert-1",
        spreadsheetName: "랜덤 3문항",
        sheetTabName: "",
        questionSnapshot: base.questionSnapshot!.map((q) => ({ ...q, sourceLabel: `실전 모의고사 2 · ${q.questionNumber + 7}번` })),
      };
    };

    it("회차 없이 보여주고 펼친 문제에 출처를 표시한다", async () => {
      await saveAttempt(random());
      renderResults("attempt-1");

      await screen.findByText("문제 2 본문");
      expect(screen.queryByText(/\d회차/)).not.toBeInTheDocument();
      expect(screen.queryByRole("heading", { name: "회차 비교" })).not.toBeInTheDocument();
      expect(screen.queryByText(/출처:/)).not.toBeInTheDocument();
      await userEvent.click(screen.getByText("문제 2 본문"));
      expect(screen.getByText("출처: 실전 모의고사 2 · 9번")).toBeInTheDocument();
    });

    it("틀린 문제 다시 풀기도 동작하고 출처를 이어받는다", async () => {
      await saveAttempt(random());
      renderResults("attempt-1");

      await userEvent.click(await screen.findByRole("button", { name: "틀린 문제 다시 풀기 (2)" }));

      const probe = await screen.findByText(/^퀴즈 화면 /);
      const created = await getAttempt(probe.textContent!.replace("퀴즈 화면 ", ""));
      expect(created?.spreadsheetId).toBe("random:cert-1");
      expect(created?.questionSnapshot?.map((q) => q.sourceLabel)).toEqual([
        "실전 모의고사 2 · 9번",
        "실전 모의고사 2 · 10번",
      ]);
    });
  });

  describe("회차", () => {
    const withRound = (id: string, at: string, overrides: Partial<StudyAttempt> = {}): StudyAttempt => ({
      ...makeSubmittedAttempt(),
      id,
      submittedAt: at,
      updatedAt: at,
      ...overrides,
    });
    const firstRound = () => withRound("round-1", "2026-12-07T10:00:00.000Z");
    const secondRound = () =>
      withRound("round-2", "2026-12-14T10:00:00.000Z", {
        progress: makeSubmittedAttempt().progress.map((p) => ({ ...p, selectedAnswers: ["A"] })),
      });

    it("두 회차가 있으면 회차 비교와 현재 회차 번호를 보여준다", async () => {
      await saveAttempt(firstRound());
      await saveAttempt(secondRound());
      renderResults("round-2");

      expect(await screen.findByRole("heading", { name: "회차 비교" })).toBeInTheDocument();
      expect(screen.getByText(/^1회차 · 2026-12-07 · 33% \(1\/3\)$/)).toBeInTheDocument();
      expect(screen.getByText("AWS · 실전 모의고사 1 · 문제은행 · 2회차")).toBeInTheDocument();
    });

    it("1회차뿐이면 회차 비교를 숨긴다", async () => {
      await saveAttempt(firstRound());
      renderResults("round-1");

      await screen.findByText("문제 1 본문");
      await waitFor(() => expect(screen.getByText(/1회차$/)).toBeInTheDocument());
      expect(screen.queryByRole("heading", { name: "회차 비교" })).not.toBeInTheDocument();
    });

    it("다른 회차 조회가 실패해도 현재 결과를 보여주고 안내하며 다시 시도할 수 있다", async () => {
      await saveAttempt(secondRound());
      vi.spyOn(attemptRepo, "listAttemptsByTab").mockRejectedValueOnce(new Error("조회 실패"));
      renderResults("round-2");

      const notice = await screen.findByText(/다른 회차 기록을 불러오지 못했습니다/);
      expect(notice.closest('[role="alert"]')).not.toBeNull();
      expect(screen.getByText("문제 1 본문")).toBeInTheDocument();

      await saveAttempt(firstRound());
      await userEvent.click(screen.getByRole("button", { name: "다시 시도" }));
      expect(await screen.findByRole("heading", { name: "회차 비교" })).toBeInTheDocument();
    });

    it("오답 풀이 결과에는 회차 비교 대신 원본 결과 링크를 보여준다", async () => {
      await saveAttempt(firstRound());
      await saveAttempt(secondRound());
      await saveAttempt(withRound("retry-1", "2026-12-15T10:00:00.000Z", { retryOf: "round-2" }));
      renderResults("retry-1");

      expect(await screen.findByRole("link", { name: "원본 결과 보기" })).toHaveAttribute(
        "href",
        "/results/round-2",
      );
      expect(screen.queryByRole("heading", { name: "회차 비교" })).not.toBeInTheDocument();
      expect(screen.getByText(/오답 다시 풀기 3문항/)).toBeInTheDocument();
    });

    it("펼친 문제에 다른 회차의 정오답과 고른 답을 보여준다", async () => {
      await saveAttempt(firstRound());
      await saveAttempt(secondRound());
      renderResults("round-2");
      await userEvent.click(await screen.findByText("문제 2 본문"));

      expect(screen.getByText("1회차 오답(B)")).toBeInTheDocument();
      expect(screen.queryByText("2회차 정답(A)")).not.toBeInTheDocument();
    });

    it("다른 회차를 읽는 동안에는 내려받을 수 없습니다", async () => {
      await saveAttempt(firstRound());
      vi.spyOn(attemptRepo, "listAttemptsByTab").mockReturnValueOnce(new Promise(() => {}));
      renderResults("round-1");
      await screen.findByText("문제 2 본문");

      for (const name of ["Markdown 다운로드", "JSON 다운로드"]) {
        expect(screen.getByRole("button", { name })).toHaveAttribute("aria-disabled", "true");
      }
    });

    it("Markdown 파일 이름에 회차를 넣고 회차 비교를 포함한다", async () => {
      await saveAttempt(firstRound());
      await saveAttempt(secondRound());
      renderResults("round-2");
      await screen.findByRole("heading", { name: "회차 비교" });

      await userEvent.click(screen.getByRole("button", { name: "Markdown 다운로드" }));

      expect(exportModule.downloadTextFile).toHaveBeenCalledWith(
        "실전 모의고사 1 · 문제은행-2회차-result.md",
        expect.stringContaining("← 이 파일"),
        "text/markdown",
      );
    });
  });

  describe("틀린 문제 다시 풀기", () => {
    const retryButton = () => screen.findByRole("button", { name: "틀린 문제 다시 풀기 (2)" });

    it("오답과 미응답만 원본 순서와 번호를 유지한 새 attempt로 만든다", async () => {
      const original = makeSubmittedAttempt();
      await saveAttempt(original);
      renderResults("attempt-1");

      await userEvent.click(await retryButton());

      const probe = await screen.findByText(/^퀴즈 화면 /);
      const newId = probe.textContent!.replace("퀴즈 화면 ", "");
      const created = await getAttempt(newId);
      expect(created?.retryOf).toBe("attempt-1");
      expect(created?.questionSnapshot?.map((q) => q.questionNumber)).toEqual([2, 3]);
      expect(created?.progress.map((p) => p.questionId)).toEqual(["q2", "q3"]);
      expect(created?.result).toBeUndefined();
      expect(await getAttempt("attempt-1")).toEqual(original);
    });

    it("틀린 문제가 없으면 숨긴다", async () => {
      const base = makeSubmittedAttempt();
      await saveAttempt({
        ...base,
        progress: base.progress.map((p) => ({ ...p, selectedAnswers: ["A"] })),
      });
      renderResults("attempt-1");

      await screen.findByText("문제 1 본문");
      expect(screen.queryByRole("button", { name: /틀린 문제 다시 풀기/ })).not.toBeInTheDocument();
    });

    it("같은 원본의 진행 중 풀이가 있으면 새로 만들지 않고 이어 간다", async () => {
      const base = makeSubmittedAttempt();
      await saveAttempt(base);
      await saveAttempt({
        ...base,
        id: "attempt-1:retry",
        retryOf: "attempt-1",
        submittedAt: undefined,
        result: undefined,
        progress: base.progress.slice(1).map((p) => ({ ...p, selectedAnswers: [], status: "UNSEEN" as const })),
        questionSnapshot: base.questionSnapshot!.slice(1),
      });
      const save = vi.spyOn(attemptRepo, "saveAttempt");
      renderResults("attempt-1");

      await userEvent.click(await retryButton());

      expect(await screen.findByText("퀴즈 화면 attempt-1:retry")).toBeInTheDocument();
      expect(save).not.toHaveBeenCalled();
    });

    it("다른 기록 조회가 실패한 상태에서는 새로 만들지 않고 재시도를 보여준다", async () => {
      await saveAttempt(makeSubmittedAttempt());
      vi.spyOn(attemptRepo, "listAttemptsByTab").mockRejectedValueOnce(new Error("조회 실패"));
      const save = vi.spyOn(attemptRepo, "saveAttempt");
      renderResults("attempt-1");

      await screen.findByText(/다른 회차 기록을 불러오지 못했습니다/);
      expect(await retryButton()).toHaveAttribute("aria-disabled", "true");
      await userEvent.click(screen.getByRole("button", { name: "다시 시도" }));

      await waitFor(() => expect(screen.getByRole("button", { name: "틀린 문제 다시 풀기 (2)" })).not.toHaveAttribute("aria-disabled", "true"));
      expect(save).not.toHaveBeenCalled();
    });

    it("두 번 눌러도 하나만 만든다", async () => {
      await saveAttempt(makeSubmittedAttempt());
      renderResults("attempt-1");
      const button = await screen.findByRole("button", { name: "틀린 문제 다시 풀기 (2)" });
      await waitFor(() => expect(button).not.toHaveAttribute("aria-disabled", "true"));
      const save = vi.spyOn(attemptRepo, "saveAttempt");

      await act(async () => {
        button.click();
        button.click();
      });

      await screen.findByText(/^퀴즈 화면 /);
      expect(save).toHaveBeenCalledTimes(1);
    });

    it("저장이 실패하면 오류를 보여주고 버튼을 되살린다", async () => {
      await saveAttempt(makeSubmittedAttempt());
      renderResults("attempt-1");
      const button = await screen.findByRole("button", { name: "틀린 문제 다시 풀기 (2)" });
      await waitFor(() => expect(button).not.toHaveAttribute("aria-disabled", "true"));
      vi.spyOn(attemptRepo, "saveAttempt").mockRejectedValueOnce(new Error("저장 실패"));

      await userEvent.click(button);

      const message = await screen.findByText("저장 실패");
      expect(message.closest('[role="alert"]')).not.toBeNull();
      expect(screen.getByRole("button", { name: "틀린 문제 다시 풀기 (2)" })).not.toHaveAttribute("aria-disabled", "true");
    });
  });
});
