import { MemoryRouter, Route, Routes, useParams } from "react-router-dom";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import * as attemptRepo from "../storage/attemptRepo";
import { getAttempt, saveAttempt } from "../storage/attemptRepo";
import type { StudyAttempt } from "../types/studyAttempt";
import type { Question } from "../types/question";
import ResumeSelectPage from "./ResumeSelectPage";
import { submitAttempt } from "../quiz/attemptActions";

function makeAttempt(): StudyAttempt {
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
    lastViewedIndex: 1,
    startedAt: "2026-09-04T00:00:00.000Z",
    updatedAt: "2026-09-04T00:00:00.000Z",
    progress: [
      {
        questionId: "q1",
        selectedAnswers: ["A"],
        status: "ANSWERED",
        reviewMarked: false,
        updatedAt: "2026-09-04T00:00:00.000Z",
      },
      {
        questionId: "q2",
        selectedAnswers: [],
        status: "UNSEEN",
        reviewMarked: false,
        updatedAt: "2026-09-04T00:00:00.000Z",
      },
    ],
    questionSnapshot: [
      {
        id: "q1",
        sourceRow: 2,
        questionNumber: 1,
        difficulty: "MEDIUM",
        type: "SINGLE",
        requiredAnswerCount: 1,
        text: "문제 1",
        options: [
          { key: "A", text: "보기 A" },
          { key: "B", text: "보기 B" },
        ],
        correctAnswers: ["A"],
        explanation: "해설",
      },
      {
        id: "q2",
        sourceRow: 3,
        questionNumber: 2,
        difficulty: "MEDIUM",
        type: "SINGLE",
        requiredAnswerCount: 1,
        text: "문제 2",
        options: [
          { key: "A", text: "보기 A" },
          { key: "B", text: "보기 B" },
        ],
        correctAnswers: ["A"],
        explanation: "해설",
      },
    ] satisfies Question[],
  };
}

function renderResume(id: string) {
  return render(
    <MemoryRouter initialEntries={[`/quiz/${id}/resume`]}>
      <Routes>
        <Route path="/quiz/:attemptId/resume" element={<ResumeSelectPage />} />
        <Route path="/quiz/:attemptId" element={<div>퀴즈 화면</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("ResumeSelectPage", () => {
  it("shows progress so far and navigates to the quiz on 이어서 풀기", async () => {
    await saveAttempt(makeAttempt());
    renderResume("attempt-1");

    await waitFor(() => expect(screen.getByText(/1\/2 답변 완료/)).toBeInTheDocument());

    await userEvent.click(screen.getByRole("button", { name: "이어서 풀기" }));

    await waitFor(() => expect(screen.getByText("퀴즈 화면")).toBeInTheDocument());
  });

  it("resets progress and navigates to the quiz on 처음부터 다시 풀기", async () => {
    await saveAttempt(makeAttempt());
    renderResume("attempt-1");

    await waitFor(() => screen.getByRole("button", { name: "처음부터 다시 풀기" }));
    await userEvent.click(screen.getByRole("button", { name: "처음부터 다시 풀기" }));

    await waitFor(() => expect(screen.getByText("퀴즈 화면")).toBeInTheDocument());
    const reset = await getAttempt("attempt-1");
    expect(reset?.progress.every((p) => p.status === "UNSEEN")).toBe(true);
    expect(reset?.lastViewedIndex).toBe(0);
  });

  describe("제출본", () => {
    const result = {
      scorePercent: 50,
      correctCount: 1,
      incorrectCount: 0,
      unansweredCount: 1,
      categoryStats: [],
      difficultyStats: [],
    };
    const submittedAttempt = () => submitAttempt(makeAttempt(), result);

    function renderWithResults(id: string) {
      return render(
        <MemoryRouter initialEntries={[`/quiz/${id}/resume`]}>
          <Routes>
            <Route path="/quiz/:attemptId/resume" element={<ResumeSelectPage />} />
            <Route path="/quiz/:attemptId" element={<QuizProbe />} />
            <Route path="/results/:attemptId" element={<div>결과 화면</div>} />
          </Routes>
        </MemoryRouter>,
      );
    }

    function QuizProbe() {
      const { attemptId } = useParams();
      return <div>새 퀴즈 {attemptId}</div>;
    }

    it("결과 보기와 새 회차로 풀기만 보여주고 이어서 풀기는 숨깁니다", async () => {
      await saveAttempt(submittedAttempt());
      renderWithResults("attempt-1");

      expect(await screen.findByRole("button", { name: "새 회차로 풀기" })).toBeInTheDocument();
      expect(screen.getByRole("heading", { name: "이미 제출한 시험입니다" })).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "이어서 풀기" })).not.toBeInTheDocument();
      await userEvent.click(screen.getByRole("button", { name: "결과 보기" }));
      expect(await screen.findByText("결과 화면")).toBeInTheDocument();
    });

    it("랜덤 풀기에는 새 회차로 풀기를 보여주지 않습니다", async () => {
      await saveAttempt({ ...submittedAttempt(), spreadsheetId: "random:cert-1", sheetTabId: "random:cert-1" });
      renderWithResults("attempt-1");

      expect(await screen.findByRole("button", { name: "결과 보기" })).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "새 회차로 풀기" })).not.toBeInTheDocument();
    });

    it("새 회차로 풀기는 새 문서를 만들고 이전 문서는 그대로 둡니다", async () => {
      const original = submittedAttempt();
      await saveAttempt(original);
      renderWithResults("attempt-1");

      await userEvent.click(await screen.findByRole("button", { name: "새 회차로 풀기" }));

      const heading = await screen.findByText(/^새 퀴즈 /);
      const newId = heading.textContent!.replace("새 퀴즈 ", "");
      expect(newId).toMatch(/^user-1:sheet-1:0:fp-1:\d+$/);
      expect(await getAttempt("attempt-1")).toEqual(original);
      const created = await getAttempt(newId);
      expect(created?.result).toBeUndefined();
      expect(created?.progress.every((p) => p.status === "UNSEEN")).toBe(true);
    });

    it("두 번 눌러도 문서는 하나만 생깁니다", async () => {
      await saveAttempt(submittedAttempt());
      const save = vi.spyOn(attemptRepo, "saveAttempt");
      renderWithResults("attempt-1");

      const button = await screen.findByRole("button", { name: "새 회차로 풀기" });
      await act(async () => {
        button.click();
        button.click();
      });

      await screen.findByText(/^새 퀴즈 /);
      expect(save).toHaveBeenCalledTimes(1);
    });

    it("제출된 오답 풀이에는 새 회차로 풀기를 보여주지 않습니다", async () => {
      await saveAttempt({ ...submittedAttempt(), retryOf: "origin" });
      renderWithResults("attempt-1");

      expect(await screen.findByRole("button", { name: "결과 보기" })).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "새 회차로 풀기" })).not.toBeInTheDocument();
    });

    it("저장이 실패하면 오류를 보여주고 버튼을 되살립니다", async () => {
      await saveAttempt(submittedAttempt());
      vi.spyOn(attemptRepo, "saveAttempt").mockRejectedValueOnce(new Error("저장 실패"));
      renderWithResults("attempt-1");

      await userEvent.click(await screen.findByRole("button", { name: "새 회차로 풀기" }));

      const message = await screen.findByText("저장 실패");
      expect(message.closest('[role="alert"]')).not.toBeNull();
      expect(screen.getByRole("button", { name: "새 회차로 풀기" })).not.toHaveAttribute(
        "aria-disabled",
        "true",
      );
    });
  });

  it("진행 중 기록의 처음부터 다시 풀기가 실패하면 오류를 보여주고 버튼을 되살립니다", async () => {
    await saveAttempt(makeAttempt());
    vi.spyOn(attemptRepo, "saveAttempt").mockRejectedValueOnce(new Error("저장 실패"));
    renderResume("attempt-1");

    await userEvent.click(await screen.findByRole("button", { name: "처음부터 다시 풀기" }));

    const message = await screen.findByText("저장 실패");
    expect(message.closest('[role="alert"]')).not.toBeNull();
    expect(screen.getByRole("button", { name: "처음부터 다시 풀기" })).not.toHaveAttribute(
      "aria-disabled",
      "true",
    );
  });

  it("탭 이름이 기본값이면 제목에 붙이지 않습니다", async () => {
    await saveAttempt({ ...makeAttempt(), sheetTabName: "시트1" });
    renderResume("attempt-1");

    expect(await screen.findByText("AWS · 실전 모의고사 1")).toBeInTheDocument();
  });

  it("읽기에 실패하면 오류와 다시 시도 버튼을 보여주고 다시 시도하면 불러옵니다", async () => {
    await saveAttempt(makeAttempt());
    vi.spyOn(attemptRepo, "getAttempt").mockRejectedValueOnce(new Error("연결 실패"));

    renderResume("attempt-1");

    const message = await screen.findByText("풀이 기록을 불러오지 못했습니다.");
    expect(message.closest('[role="alert"]')).not.toBeNull();

    await userEvent.click(screen.getByRole("button", { name: "다시 시도" }));

    await waitFor(() => expect(screen.getByText(/1\/2 답변 완료/)).toBeInTheDocument());
  });

  it("shows a not-found message when the attempt id doesn't exist", async () => {
    renderResume("missing-attempt");

    await waitFor(() =>
      expect(screen.getByText(/풀이 기록을 찾을 수 없습니다/)).toBeInTheDocument(),
    );
  });

  it("shows a not-found message when the attempt has no question snapshot", async () => {
    await saveAttempt({ ...makeAttempt(), questionSnapshot: undefined });
    renderResume("attempt-1");

    await waitFor(() =>
      expect(screen.getByText(/풀이 기록을 찾을 수 없습니다/)).toBeInTheDocument(),
    );
  });
});
