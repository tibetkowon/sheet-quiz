// src/pages/QuizPage.test.tsx
import { Route, Routes, useNavigationType } from "react-router-dom";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as attemptRepo from "../storage/attemptRepo";
import { getAttempt, saveAttempt } from "../storage/attemptRepo";
import type { StudyAttempt } from "../types/studyAttempt";
import type { Question } from "../types/question";
import QuizPage from "./QuizPage";

function makeQuestion(id: string, questionNumber: number): Question {
  return {
    id,
    sourceRow: questionNumber + 1,
    questionNumber,
    difficulty: "MEDIUM",
    type: "SINGLE",
    requiredAnswerCount: 1,
    text: `문제 ${questionNumber}`,
    options: [
      { key: "A", text: "보기 A" },
      { key: "B", text: "보기 B" },
    ],
    correctAnswers: ["A"],
    explanation: `해설 ${questionNumber}`,
  };
}

function makeMultiQuestion(id: string, questionNumber: number): Question {
  return {
    ...makeQuestion(id, questionNumber),
    type: "MULTIPLE",
    requiredAnswerCount: 2,
    options: [
      { key: "A", text: "보기 A" },
      { key: "B", text: "보기 B" },
      { key: "C", text: "보기 C" },
    ],
    correctAnswers: ["A", "B"],
  };
}

function makeAttempt(questions: Question[]): StudyAttempt {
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
    startedAt: "2026-09-04T00:00:00.000Z",
    updatedAt: "2026-09-04T00:00:00.000Z",
    progress: questions.map((q) => ({
      questionId: q.id,
      selectedAnswers: [],
      status: "UNSEEN" as const,
      reviewMarked: false,
      updatedAt: "2026-09-04T00:00:00.000Z",
    })),
    questionSnapshot: questions,
  };
}

function renderQuiz(id: string) {
  return render(
    <MemoryRouter initialEntries={[`/quiz/${id}`]}>
      <Routes>
        <Route path="/quiz/:attemptId" element={<QuizPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("QuizPage", () => {
  beforeEach(async () => {
    indexedDB.deleteDatabase("sheet-quiz");
  });

  it("loads the attempt from IndexedDB and shows the current question", async () => {
    await saveAttempt(makeAttempt([makeQuestion("q1", 1), makeQuestion("q2", 2)]));

    renderQuiz("attempt-1");

    await waitFor(() => expect(screen.getByText("문제 1")).toBeInTheDocument());
    expect(screen.getByText("보기 A")).toBeInTheDocument();
  });

  it("모바일 하단 버튼의 2열 배치와 순서, 반응형 본문 여백을 유지합니다", async () => {
    await saveAttempt(makeAttempt([makeQuestion("q1", 1)]));
    const { container } = renderQuiz("attempt-1");
    const submit = await screen.findByRole("button", { name: "제출하기" });
    const bar = container.querySelector(".fixed");

    // jsdom은 레이아웃을 계산하지 않으므로 반응형 레이아웃 클래스를 확인합니다.
    expect(bar).toHaveClass(
      "fixed",
      "inset-x-0",
      "bottom-0",
      "grid",
      "grid-cols-2",
      "gap-2",
      "sm:flex",
      "sm:flex-wrap",
      "sm:justify-center",
    );
    const buttons = within(bar as HTMLElement).getAllByRole("button");
    ["이전", "다음", "나중에 풀기", "다시 볼 문제로 표시", "제출하기"].forEach((name, index) =>
      expect(buttons[index]).toHaveAccessibleName(name),
    );
    expect(buttons).toHaveLength(5);
    // 제출하기는 모바일 2열 격자에서 두 칸을 모두 차지한다.
    expect(submit.parentElement).toHaveClass("col-span-2");
    expect(container.querySelector(".grid")).toHaveClass(
      "px-4",
      "sm:px-8",
      "pb-64",
      "sm:pb-40",
      "lg:pb-28",
    );
    expect(container.querySelector(".grid")).not.toHaveClass("pb-28");
    expect(screen.getByRole("button", { name: "다시 볼 문제로 표시" })).toBeEnabled();
  });

  it("selects an option and advances with 다음", async () => {
    await saveAttempt(makeAttempt([makeQuestion("q1", 1), makeQuestion("q2", 2)]));

    renderQuiz("attempt-1");
    await waitFor(() => screen.getByText("문제 1"));

    await userEvent.click(screen.getByText("보기 A"));
    await userEvent.click(screen.getByRole("button", { name: "다음" }));

    await waitFor(() => expect(screen.getByText("문제 2")).toBeInTheDocument());
  });

  it("keeps a single-choice answer after moving to the next question and back", async () => {
    await saveAttempt(makeAttempt([makeQuestion("q1", 1), makeQuestion("q2", 2)]));

    renderQuiz("attempt-1");
    await waitFor(() => screen.getByText("문제 1"));
    await userEvent.click(screen.getByText("보기 B"));
    expect(screen.getByRole("radio", { name: "보기 B" })).toBeChecked();

    await userEvent.click(screen.getByRole("button", { name: "다음" }));
    await screen.findByText("문제 2");
    expect(screen.getByRole("radio", { name: "보기 B" })).not.toBeChecked();

    await userEvent.click(screen.getByRole("button", { name: "이전" }));
    await screen.findByText("문제 1");
    expect(screen.getByRole("radio", { name: "보기 B" })).toBeChecked();
    expect(screen.getByRole("radio", { name: "보기 A" })).not.toBeChecked();
  });

  it("toggles multiple-choice answers on and off independently", async () => {
    await saveAttempt(makeAttempt([makeMultiQuestion("q1", 1)]));

    renderQuiz("attempt-1");
    await waitFor(() => screen.getByText("문제 1"));
    await userEvent.click(screen.getByRole("checkbox", { name: "보기 A" }));
    await userEvent.click(screen.getByRole("checkbox", { name: "보기 C" }));
    expect(screen.getByRole("checkbox", { name: "보기 A" })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "보기 C" })).toBeChecked();
    expect(screen.getByText(/현재 2개 선택됨/)).toBeInTheDocument();

    await userEvent.click(screen.getByRole("checkbox", { name: "보기 A" }));
    expect(screen.getByRole("checkbox", { name: "보기 A" })).not.toBeChecked();
    expect(screen.getByRole("checkbox", { name: "보기 C" })).toBeChecked();
    expect(screen.getByText(/현재 1개 선택됨/)).toBeInTheDocument();
  });

  it("clears the selected option when the question is put off for later", async () => {
    await saveAttempt(makeAttempt([makeQuestion("q1", 1), makeQuestion("q2", 2)]));

    renderQuiz("attempt-1");
    await waitFor(() => screen.getByText("문제 1"));
    await userEvent.click(screen.getByText("보기 B"));
    expect(screen.getByRole("radio", { name: "보기 B" })).toBeChecked();

    await userEvent.click(screen.getByRole("button", { name: "나중에 풀기" }));

    expect(screen.getByRole("radio", { name: "보기 B" })).not.toBeChecked();
    expect(screen.getByRole("radio", { name: "보기 A" })).not.toBeChecked();
    expect(screen.getByLabelText("문제 1, 보류")).toBeInTheDocument();
  });

  it("shows whether the question is held and lets the user release it", async () => {
    await saveAttempt(makeAttempt([makeQuestion("q1", 1), makeQuestion("q2", 2)]));

    renderQuiz("attempt-1");
    await waitFor(() => screen.getByText("문제 1"));
    const hold = screen.getByRole("button", { name: "나중에 풀기" });
    expect(hold).toHaveAttribute("aria-pressed", "false");
    expect(screen.queryByText("보류 중")).not.toBeInTheDocument();

    await userEvent.click(hold);
    expect(hold).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("보류 중")).toBeInTheDocument();

    await userEvent.click(hold);
    expect(hold).toHaveAttribute("aria-pressed", "false");
    expect(screen.queryByText("보류 중")).not.toBeInTheDocument();
    expect(screen.getByLabelText("문제 1, 아직 안 봄")).toBeInTheDocument();
  });

  it("ends the hold when an option is chosen", async () => {
    await saveAttempt(makeAttempt([makeQuestion("q1", 1), makeQuestion("q2", 2)]));

    renderQuiz("attempt-1");
    await waitFor(() => screen.getByText("문제 1"));
    await userEvent.click(screen.getByRole("button", { name: "나중에 풀기" }));
    await userEvent.click(screen.getByText("보기 A"));

    expect(screen.getByRole("button", { name: "나중에 풀기" })).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByLabelText("문제 1, 답변 완료")).toBeInTheDocument();
  });

  it("shows a held question as held in the navigator and keeps it held after moving away", async () => {
    await saveAttempt(makeAttempt([makeQuestion("q1", 1), makeQuestion("q2", 2)]));

    renderQuiz("attempt-1");
    await waitFor(() => screen.getByText("문제 1"));
    await userEvent.click(screen.getByRole("button", { name: "나중에 풀기" }));
    expect(screen.getByLabelText("문제 1, 보류")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "다음" }));
    await screen.findByText("문제 2");
    expect(screen.getByLabelText("문제 1, 보류")).toBeInTheDocument();
  });

  it("disables 이전 on the first question and 다음 on the last", async () => {
    await saveAttempt(makeAttempt([makeQuestion("q1", 1)]));

    renderQuiz("attempt-1");
    await waitFor(() => screen.getByText("문제 1"));

    expect(screen.getByRole("button", { name: "이전" })).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByRole("button", { name: "다음" })).toHaveAttribute("aria-disabled", "true");
  });

  it("jumps to the next unseen question via the quick-jump button", async () => {
    await saveAttempt(
      makeAttempt([makeQuestion("q1", 1), makeQuestion("q2", 2), makeQuestion("q3", 3)]),
    );

    renderQuiz("attempt-1");
    await waitFor(() => screen.getByText("문제 1"));

    await userEvent.click(screen.getByRole("button", { name: "다음 미응답 문제로 이동" }));

    await waitFor(() => expect(screen.getByText("문제 2")).toBeInTheDocument());
  });

  it("opens the question list in a drawer and jumps to the chosen question", async () => {
    // jsdom에는 <dialog>의 모달 API가 없어 열림 속성만 흉내 낸다.
    HTMLDialogElement.prototype.showModal = function showModal() {
      this.setAttribute("open", "");
    };
    HTMLDialogElement.prototype.close = function close() {
      this.removeAttribute("open");
    };
    await saveAttempt(
      makeAttempt([makeQuestion("q1", 1), makeQuestion("q2", 2), makeQuestion("q3", 3)]),
    );

    renderQuiz("attempt-1");
    await waitFor(() => screen.getByText("문제 1"));

    const opener = screen.getByRole("button", { name: "문제 목록" });
    expect(opener).not.toHaveAttribute("aria-disabled", "true");
    await userEvent.click(opener);

    const sheet = await screen.findByRole("dialog");
    await userEvent.click(within(sheet).getByLabelText("문제 3, 아직 안 봄"));

    expect(await screen.findByText("문제 3 / 3")).toBeInTheDocument();
    // 닫힘 애니메이션이 끝나야 <dialog>가 사라지므로(jsdom에는 없다) 서랍 안 목록이 비워졌는지로 확인한다.
    expect(within(sheet).queryByLabelText("문제 3, 아직 안 봄")).not.toBeInTheDocument();
  });

  it("shows the sheet's question number together with its position when numbers do not start at 1", async () => {
    await saveAttempt(makeAttempt([makeQuestion("q1", 31), makeQuestion("q2", 32)]));

    renderQuiz("attempt-1");

    expect(await screen.findByText("문제 31 (2문제 중 1번째)")).toBeInTheDocument();
    expect(screen.queryByText(/31 \/ 2/)).not.toBeInTheDocument();
  });

  describe("정답 확인", () => {
    const checkButton = () => screen.getByRole("button", { name: "정답 확인" });

    it("확인 전에는 정답과 해설이 DOM에 없고 답을 고르기 전에는 확인 버튼이 비활성입니다", async () => {
      await saveAttempt(makeAttempt([makeQuestion("q1", 1)]));
      renderQuiz("attempt-1");
      await waitFor(() => screen.getByText("문제 1"));

      expect(screen.queryByRole("button", { name: "해설 보기" })).not.toBeInTheDocument();
      expect(checkButton()).toHaveAttribute("aria-disabled", "true");
      await userEvent.click(screen.getByText("보기 B"));
      expect(checkButton()).not.toHaveAttribute("aria-disabled", "true");
      expect(screen.queryByText("해설 1")).not.toBeInTheDocument();
      expect(screen.queryByText(/정답: /)).not.toBeInTheDocument();
    });

    it("복수 정답은 필요한 개수를 골라야 확인 버튼이 활성화됩니다", async () => {
      await saveAttempt(makeAttempt([makeMultiQuestion("q1", 1)]));
      renderQuiz("attempt-1");
      await waitFor(() => screen.getByText("문제 1"));

      await userEvent.click(screen.getByText("보기 A"));
      expect(checkButton()).toHaveAttribute("aria-disabled", "true");
      await userEvent.click(screen.getByText("보기 C"));
      expect(checkButton()).not.toHaveAttribute("aria-disabled", "true");
    });

    it("확인하면 보기 입력이 해설 화면으로 바뀌고 결과 영역으로 포커스가 옮겨집니다", async () => {
      await saveAttempt(makeAttempt([makeQuestion("q1", 1)]));
      renderQuiz("attempt-1");
      await waitFor(() => screen.getByText("문제 1"));

      await userEvent.click(screen.getByText("보기 B"));
      await userEvent.click(checkButton());

      expect(screen.queryByRole("radiogroup")).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "정답 확인" })).not.toBeInTheDocument();
      expect(screen.getByText("해설 1")).toBeInTheDocument();
      expect(screen.getByText("내 선택: B")).toBeInTheDocument();
      expect(document.activeElement).toHaveAttribute("data-review-result");
    });

    it("다른 문제를 다녀와도 유지되고, 이미 확인한 문제로 돌아가도 포커스를 옮기지 않습니다", async () => {
      await saveAttempt(makeAttempt([makeQuestion("q1", 1), makeQuestion("q2", 2)]));
      renderQuiz("attempt-1");
      await waitFor(() => screen.getByText("문제 1"));
      await userEvent.click(screen.getByText("보기 A"));
      await userEvent.click(checkButton());

      await userEvent.click(screen.getByRole("button", { name: "다음" }));
      await screen.findByText("문제 2");
      expect(screen.queryByText("해설 1")).not.toBeInTheDocument();
      await userEvent.click(screen.getByRole("button", { name: "이전" }));

      expect(await screen.findByText("해설 1")).toBeInTheDocument();
      expect(document.activeElement).not.toHaveAttribute("data-review-result");
    });

    it("확인한 문제는 나중에 풀기를 쓸 수 없지만 다시 볼 문제 표시는 바꿀 수 있습니다", async () => {
      await saveAttempt(makeAttempt([makeQuestion("q1", 1)]));
      renderQuiz("attempt-1");
      await waitFor(() => screen.getByText("문제 1"));
      await userEvent.click(screen.getByText("보기 A"));
      await userEvent.click(checkButton());

      expect(screen.getByRole("button", { name: "나중에 풀기" })).toHaveAttribute(
        "aria-disabled",
        "true",
      );
      const flag = screen.getByRole("button", { name: "다시 볼 문제로 표시" });
      await userEvent.click(flag);
      expect(flag).toHaveAttribute("aria-pressed", "true");
    });

    it("한 문제에서 접은 구역이 다음에 확인한 문제에서는 펼쳐져 있습니다", async () => {
      const attempt = makeAttempt([makeQuestion("q1", 1), makeQuestion("q2", 2)]);
      await saveAttempt({
        ...attempt,
        progress: attempt.progress.map((p) => ({
          ...p,
          selectedAnswers: ["A"],
          status: "ANSWERED" as const,
          checkedAt: "2026-09-04T00:01:00.000Z",
        })),
      });
      renderQuiz("attempt-1");
      const section = () => screen.getByRole("button", { name: "해설" });
      await waitFor(() => screen.getByText("문제 1"));
      await userEvent.click(section());
      expect(section()).toHaveAttribute("aria-expanded", "false");

      await userEvent.click(screen.getByRole("button", { name: "다음" }));
      await screen.findByText("문제 2");
      expect(section()).toHaveAttribute("aria-expanded", "true");
    });

    it("확인한 기록을 다시 열어도 해설 화면으로 보입니다", async () => {
      const attempt = makeAttempt([makeQuestion("q1", 1)]);
      await saveAttempt({
        ...attempt,
        progress: [
          {
            ...attempt.progress[0],
            selectedAnswers: ["A"],
            status: "ANSWERED",
            checkedAt: "2026-09-04T00:01:00.000Z",
          },
        ],
      });
      renderQuiz("attempt-1");

      expect(await screen.findByText("해설 1")).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "정답 확인" })).not.toBeInTheDocument();
    });
  });

  it("읽기에 실패하면 오류와 다시 시도 버튼을 보여주고 다시 시도하면 불러옵니다", async () => {
    await saveAttempt(makeAttempt([makeQuestion("q1", 1), makeQuestion("q2", 2)]));
    vi.spyOn(attemptRepo, "getAttempt").mockRejectedValueOnce(new Error("연결 실패"));

    renderQuiz("attempt-1");

    const message = await screen.findByText("풀이 기록을 불러오지 못했습니다.");
    expect(message.closest('[role="alert"]')).not.toBeNull();

    await userEvent.click(screen.getByRole("button", { name: "다시 시도" }));

    await waitFor(() => expect(screen.getByText("문제 1")).toBeInTheDocument());
  });

  it("shows a not-found message when the attempt id doesn't exist", async () => {
    renderQuiz("missing-attempt");

    await waitFor(() =>
      expect(screen.getByText(/풀이 기록을 찾을 수 없습니다/)).toBeInTheDocument(),
    );
  });

  it("navigates to the submit confirmation screen when 제출하기 is clicked", async () => {
    await saveAttempt(makeAttempt([makeQuestion("q1", 1), makeQuestion("q2", 2)]));

    render(
      <MemoryRouter initialEntries={["/quiz/attempt-1"]}>
        <Routes>
          <Route path="/quiz/:attemptId" element={<QuizPage />} />
          <Route path="/quiz/:attemptId/submit" element={<div>제출 확인 화면</div>} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => screen.getByText("문제 1"));

    await userEvent.click(screen.getByRole("button", { name: "제출하기" }));

    await waitFor(() => expect(screen.getByText("제출 확인 화면")).toBeInTheDocument());
  });

  it("flushes the latest answer to storage immediately when 제출하기 is clicked, before the autosave debounce would fire", async () => {
    await saveAttempt(makeAttempt([makeQuestion("q1", 1)]));

    render(
      <MemoryRouter initialEntries={["/quiz/attempt-1"]}>
        <Routes>
          <Route path="/quiz/:attemptId" element={<QuizPage />} />
          <Route path="/quiz/:attemptId/submit" element={<div>제출 확인 화면</div>} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => screen.getByText("문제 1"));

    await userEvent.click(screen.getByText("보기 A"));
    await userEvent.click(screen.getByRole("button", { name: "제출하기" }));

    await waitFor(() => expect(screen.getByText("제출 확인 화면")).toBeInTheDocument());
    const saved = await getAttempt("attempt-1");
    expect(saved?.progress.find((p) => p.questionId === "q1")?.selectedAnswers).toEqual(["A"]);
  });
  it("제출 전 저장이 실패하면 풀이 화면에 남아 이유를 알리고, 다시 눌러 성공하면 배너를 지우고 이동합니다", async () => {
    await saveAttempt(makeAttempt([makeQuestion("q1", 1)]));
    render(
      <MemoryRouter initialEntries={["/quiz/attempt-1"]}>
        <Routes>
          <Route path="/quiz/:attemptId" element={<QuizPage />} />
          <Route path="/quiz/:attemptId/submit" element={<div>제출 확인 화면</div>} />
        </Routes>
      </MemoryRouter>,
    );
    await screen.findByText("문제 1");

    // 자동 저장도 saveAttempt를 부르므로 한 번만 실패시키지 않고 복원할 때까지 계속 실패시킨다.
    const save = vi.spyOn(attemptRepo, "saveAttempt").mockRejectedValue(new Error("저장하지 못했습니다."));
    try {
      await userEvent.click(screen.getByRole("button", { name: "제출하기" }));
      const message = await screen.findByText("저장하지 못했습니다.");
      expect(message.closest('[role="alert"]')).not.toBeNull();
      expect(screen.queryByText("제출 확인 화면")).toBeNull();
      expect(screen.getByText("문제 1")).toBeInTheDocument();
    } finally {
      save.mockRestore();
    }

    await userEvent.click(screen.getByRole("button", { name: "제출하기" }));
    expect(await screen.findByText("제출 확인 화면")).toBeInTheDocument();
    expect(screen.queryByText("저장하지 못했습니다.")).toBeNull();
  });

  it("오류 배너는 하단 고정 버튼 영역의 첫 자식이고 버튼 배치는 그대로입니다", async () => {
    await saveAttempt(makeAttempt([makeQuestion("q1", 1)]));
    const { container } = renderQuiz("attempt-1");
    await screen.findByText("문제 1");
    const save = vi.spyOn(attemptRepo, "saveAttempt").mockRejectedValue(new Error("저장하지 못했습니다."));
    try {
      await userEvent.click(screen.getByRole("button", { name: "제출하기" }));
      const bar = container.querySelector(".fixed") as HTMLElement;
      const banner = (await screen.findByText("저장하지 못했습니다.")).closest('[role="alert"]');
      expect(bar.firstElementChild).toContainElement(banner as HTMLElement);
      expect(bar.firstElementChild).toHaveClass("col-span-2", "sm:w-full");
      expect(within(bar).getAllByRole("button")).toHaveLength(5);
      // 배너가 붙어 높아진 고정 영역에 본문 끝이 가리지 않게 여백을 늘린다.
      expect(container.querySelector(".grid")).toHaveClass("pb-80", "sm:pb-56", "lg:pb-44");
      expect(container.querySelector(".grid")).not.toHaveClass("pb-64");
    } finally {
      save.mockRestore();
    }
  });

  it.each([
    [-10, 1],
    [99, 2],
    [NaN, 1],
    [1.5, 2],
  ])(
    "저장된 인덱스 %s를 유효 범위로 보정해 문제 %s를 표시합니다",
    async (index, questionNumber) => {
      const attempt = makeAttempt([makeQuestion("q1", 1), makeQuestion("q2", 2)]);
      await saveAttempt({ ...attempt, lastViewedIndex: index });
      const view = renderQuiz(attempt.id);
      await screen.findByText(`문제 ${questionNumber}`);
      await userEvent.click(screen.getByText("보기 B"));
      view.unmount();
      await waitFor(async () => {
        const saved = await getAttempt(attempt.id);
        expect(saved?.lastViewedIndex).toBe(questionNumber - 1);
        expect(saved?.progress[questionNumber - 1].selectedAnswers).toEqual(["B"]);
      });
    },
  );

  it("제출본으로 직접 들어오면 저장 없이 결과 화면으로 replace 이동합니다", async () => {
    await saveAttempt({
      ...makeAttempt([makeQuestion("q1", 1)]),
      submittedAt: "2026-09-06T00:00:00.000Z",
    });
    const save = vi.spyOn(attemptRepo, "saveAttempt");
    render(
      <MemoryRouter initialEntries={[`/quiz/attempt-1`]}>
        <Routes>
          <Route path="/quiz/:attemptId" element={<QuizPage />} />
          <Route path="/results/:attemptId" element={<NavTypeProbe />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByText("결과 화면 REPLACE")).toBeInTheDocument();
    expect(save).not.toHaveBeenCalled();
  });
});

function NavTypeProbe() {
  return <div>결과 화면 {useNavigationType()}</div>;
}
