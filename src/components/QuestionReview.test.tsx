import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import type { Question } from "../types/question";
import type { QuestionGradeResult } from "../quiz/grading";
import { QuestionReview } from "./QuestionReview";

function makeQuestion(overrides: Partial<Question> = {}): Question {
  return {
    id: "q1",
    sourceRow: 2,
    questionNumber: 1,
    difficulty: "MEDIUM",
    type: "SINGLE",
    requiredAnswerCount: 1,
    text: "본문",
    options: [
      { key: "A", text: "정답 보기" },
      { key: "B", text: "오답 보기", explanation: "B 보기 설명" },
    ],
    correctAnswers: ["A"],
    explanation: "",
    ...overrides,
  };
}

function grade(question: Question, selected: string[]): QuestionGradeResult {
  const isAnswered = selected.length > 0;
  return {
    questionId: question.id,
    isAnswered,
    isCorrect:
      isAnswered &&
      selected.length === question.correctAnswers.length &&
      selected.every((key) => question.correctAnswers.includes(key)),
    selectedAnswers: selected,
    correctAnswers: question.correctAnswers,
  };
}

function renderReview(question: Question, selected: string[]) {
  return render(<QuestionReview question={question} grade={grade(question, selected)} />);
}

describe("QuestionReview", () => {
  it("정답, 오답, 미응답 결과와 정답·내 선택을 보여줍니다", () => {
    const q = makeQuestion();
    const { unmount } = renderReview(q, ["B"]);
    expect(screen.getByText("오답")).toBeInTheDocument();
    expect(screen.getByText("정답: A")).toBeInTheDocument();
    expect(screen.getByText("내 선택: B")).toBeInTheDocument();
    unmount();

    renderReview(q, []);
    expect(screen.getByText("미응답")).toBeInTheDocument();
    expect(screen.getByText("내 선택: 없음")).toBeInTheDocument();
  });

  it("정답과 내 선택을 색이 아닌 글자로도 표시합니다", () => {
    renderReview(makeQuestion(), ["B"]);
    const optionA = screen.getByText("정답 보기").closest("li")!;
    const optionB = screen.getByText("오답 보기").closest("li")!;
    expect(within(optionA).getByText("정답")).toBeInTheDocument();
    expect(within(optionB).getByText("내 선택")).toBeInTheDocument();
  });

  it("복수 정답에서 맞은 선택, 틀린 선택, 놓친 정답을 구분합니다", () => {
    const q = makeQuestion({
      type: "MULTIPLE",
      requiredAnswerCount: 2,
      options: [
        { key: "A", text: "보기가" },
        { key: "B", text: "보기나" },
        { key: "C", text: "보기다" },
      ],
      correctAnswers: ["A", "B"],
    });
    renderReview(q, ["A", "C"]);
    const li = (text: string) => screen.getByText(text).closest("li")!;
    expect(within(li("보기가")).getByText("정답")).toBeInTheDocument();
    expect(within(li("보기가")).getByText("내 선택")).toBeInTheDocument();
    expect(within(li("보기나")).getByText("놓친 정답")).toBeInTheDocument();
    expect(within(li("보기다")).getByText("내 선택")).toBeInTheDocument();
    expect(within(li("보기다")).queryByText("정답")).not.toBeInTheDocument();
  });

  it("선택 필드가 없는 옛 문제에는 빈 구역 제목이 없습니다", () => {
    const plain = makeQuestion({
      options: [
        { key: "A", text: "정답 보기" },
        { key: "B", text: "오답 보기" },
      ],
    });
    renderReview(plain, ["A"]);
    for (const title of ["해설", "오답 분석", "시험 정답 공식", "추가 학습 키워드"]) {
      expect(screen.queryByText(title)).not.toBeInTheDocument();
    }
  });

  it("구역을 해설, 오답 분석, 시험 정답 공식, 추가 학습 키워드 순서로 보여줍니다", () => {
    const q = makeQuestion({
      explanation: "본문 해설",
      keyPoints: ["조건 ➡ 정답"],
      relatedTopics: ["S3: 저장소"],
    });
    renderReview(q, ["A"]);
    const titles = ["해설", "오답 분석", "시험 정답 공식", "추가 학습 키워드"].map((t) =>
      screen.getByRole("button", { name: t }),
    );
    for (let i = 0; i < titles.length - 1; i++) {
      expect(
        titles[i].compareDocumentPosition(titles[i + 1]) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    }
  });

  it("세 소제목으로 시작하는 줄만 소제목으로 바꾸고 나머지는 원문을 유지합니다", () => {
    const q = makeQuestion({
      explanation: "문제 이해: 이해 내용\n조건 분석: 분석 내용\n정답인 이유: 이유 내용\n그 밖의 줄",
    });
    renderReview(q, ["A"]);
    expect(screen.getByText("문제 이해")).toBeInTheDocument();
    expect(screen.getByText("조건 분석")).toBeInTheDocument();
    expect(screen.getByText("정답인 이유")).toBeInTheDocument();
    expect(screen.getByText("이해 내용")).toBeInTheDocument();
    expect(screen.getByText("그 밖의 줄")).toBeInTheDocument();
  });

  it("소제목이 없는 옛 해설은 원문 그대로 보여주고 줄바꿈을 유지합니다", () => {
    renderReview(makeQuestion({ explanation: "옛 해설: 그대로\n둘째 줄" }), ["A"]);
    expect(screen.queryByText("문제 이해")).not.toBeInTheDocument();
    const text = screen.getByText("옛 해설: 그대로");
    expect(screen.getByText("둘째 줄")).toBeInTheDocument();
    expect(text).toHaveClass("whitespace-pre-line");
  });

  it("오답 분석에는 오답 보기만 항목별 제목과 함께 나옵니다", () => {
    const q = makeQuestion({
      explanation: "해설",
      options: [
        { key: "A", text: "정답 보기", explanation: "A 설명" },
        { key: "B", text: "오답 보기", explanation: "B 보기 설명" },
      ],
    });
    renderReview(q, ["A"]);
    expect(screen.getByText("B가 오답인 이유")).toBeInTheDocument();
    expect(screen.getByText("B 보기 설명")).toBeInTheDocument();
    expect(screen.queryByText("A가 오답인 이유")).not.toBeInTheDocument();
  });

  it("정답 보기의 해설은 해설 구역 끝에 보여줍니다", () => {
    const q = makeQuestion({
      explanation: "본문 해설",
      options: [
        { key: "A", text: "정답 보기", explanation: "A 설명" },
        { key: "B", text: "오답 보기" },
      ],
    });
    renderReview(q, ["A"]);
    const body = screen.getByText("본문 해설");
    const correct = screen.getByText(/A 설명/);
    expect(body.compareDocumentPosition(correct) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByText("오답 분석")).not.toBeInTheDocument();
  });

  it("본문 해설이 비어 있어도 정답 보기 해설을 보여줍니다", () => {
    const q = makeQuestion({
      options: [
        { key: "A", text: "정답 보기", explanation: "A 설명" },
        { key: "B", text: "오답 보기" },
      ],
    });
    renderReview(q, ["A"]);
    expect(screen.getByRole("button", { name: "해설" })).toBeInTheDocument();
    expect(screen.getByText(/A 설명/)).toBeInTheDocument();
  });

  it("시험 정답 공식을 번호 목록으로 보여줍니다", () => {
    renderReview(makeQuestion({ keyPoints: ["가 ➡ A", "나 ➡ B"] }), ["A"]);
    const list = screen.getByRole("list", { name: "시험 정답 공식" });
    expect(list.tagName).toBe("OL");
    expect(within(list).getAllByRole("listitem")).toHaveLength(2);
  });

  it("키워드에 Google 검색 링크를 걸고 설명은 첫 콜론에서 나눕니다", () => {
    renderReview(
      makeQuestion({ relatedTopics: ["C++ & 템플릿: 설명: 더", "설명 없는 키워드"] }),
      ["A"],
    );
    const link = screen.getByRole("link", { name: /C\+\+ & 템플릿/ });
    expect(link).toHaveAttribute(
      "href",
      `https://www.google.com/search?q=${encodeURIComponent("C++ & 템플릿")}`,
    );
    expect(screen.getByText("설명: 더")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /설명 없는 키워드/ })).toBeInTheDocument();
  });

  it("http(s) sourceUrl만 링크로, 나머지는 글자로 보여줍니다", () => {
    const { unmount } = renderReview(
      makeQuestion({ sourceUrl: "https://example.com/doc" }),
      ["A"],
    );
    expect(screen.getByRole("link", { name: /https:\/\/example\.com\/doc/ })).toHaveAttribute(
      "href",
      "https://example.com/doc",
    );
    unmount();

    renderReview(makeQuestion({ sourceUrl: "javascript:alert(1)" }), ["A"]);
    expect(screen.getByText("javascript:alert(1)")).toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("구역 제목을 누르면 접히고 기본은 펼쳐져 있습니다", async () => {
    renderReview(makeQuestion({ explanation: "본문 해설" }), ["A"]);
    const trigger = screen.getByRole("button", { name: "해설" });
    expect(trigger).toHaveAttribute("aria-expanded", "true");
    await userEvent.click(trigger);
    expect(trigger).toHaveAttribute("aria-expanded", "false");
  });

  it("출처가 있는 문제에만 출처를 보여줍니다", () => {
    const { unmount } = renderReview(makeQuestion({ sourceLabel: "실전 모의고사 1 · 8번" }), ["A"]);
    expect(screen.getByText("출처: 실전 모의고사 1 · 8번")).toBeInTheDocument();
    unmount();
    renderReview(makeQuestion(), ["A"]);
    expect(screen.queryByText(/출처/)).not.toBeInTheDocument();
  });
});
