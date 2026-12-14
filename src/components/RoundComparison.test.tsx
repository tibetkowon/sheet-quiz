import { MemoryRouter } from "react-router-dom";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { StudyAttempt } from "../types/studyAttempt";
import type { Question } from "../types/question";
import { listSubmittedRounds } from "../quiz/attemptRounds";
import { RoundComparison } from "./RoundComparison";

const question: Question = {
  id: "q1",
  sourceRow: 2,
  questionNumber: 1,
  difficulty: "EASY",
  type: "SINGLE",
  requiredAnswerCount: 1,
  text: "t",
  options: [],
  correctAnswers: ["A"],
  explanation: "",
};

function submitted(id: string, at: string, pick: string, fingerprint = "fp"): StudyAttempt {
  return {
    id,
    googleUserId: "u",
    spreadsheetId: "s",
    spreadsheetName: "n",
    sheetTabId: "0",
    sheetTabName: "시트1",
    parentFolderId: "",
    certificationFolderName: "",
    questionSetFingerprint: fingerprint,
    sourceModifiedTime: "",
    lastViewedIndex: 0,
    startedAt: at,
    updatedAt: at,
    submittedAt: at,
    progress: [{ questionId: "q1", selectedAnswers: [pick], status: "ANSWERED", reviewMarked: false, updatedAt: at }],
    questionSnapshot: [question],
  };
}

function renderComparison(list: StudyAttempt[], currentId: string, fingerprint = "fp") {
  return render(
    <MemoryRouter>
      <RoundComparison
        rounds={listSubmittedRounds(list, "s", "0")}
        currentId={currentId}
        currentFingerprint={fingerprint}
      />
    </MemoryRouter>,
  );
}

describe("RoundComparison", () => {
  it("1회차뿐이면 아무것도 그리지 않는다", () => {
    const { container } = renderComparison([submitted("a", "2026-12-07T10:00:00", "A")], "a");
    expect(container).toBeEmptyDOMElement();
  });

  it("회차마다 날짜·점수·정답 수를 보여주고 다른 회차 결과로 가는 링크를 둔다", () => {
    renderComparison(
      [submitted("a", "2026-12-07T10:00:00", "B"), submitted("b", "2026-12-14T10:00:00", "A")],
      "b",
    );

    expect(screen.getByRole("heading", { name: "회차 비교" })).toBeInTheDocument();
    expect(screen.getByText("1회차 · 2026-12-07 · 0% (0/1)")).toBeInTheDocument();
    expect(screen.getByText("2회차 · 2026-12-14 · 100% (1/1)")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "1회차 결과 보기" })).toHaveAttribute("href", "/results/a");
    expect(screen.queryByRole("link", { name: "2회차 결과 보기" })).not.toBeInTheDocument();
    expect(screen.getByText("현재 결과")).toBeInTheDocument();
  });

  it("현재와 문제 구성이 다른 회차에 표시한다", () => {
    renderComparison(
      [submitted("a", "2026-12-07T10:00:00", "B", "old"), submitted("b", "2026-12-14T10:00:00", "A")],
      "b",
    );
    expect(screen.getAllByText("문제 구성이 다름")).toHaveLength(1);
  });
});
