import { describe, expect, it } from "vitest";
import type { FolderSheet } from "../sheets/folderQuestions";
import type { Question } from "../types/question";
import type { StudyAttempt } from "../types/studyAttempt";
import { createNewAttempt, refreshExplanations } from "./attemptActions";
import { computeRounds, isRandomAttempt, randomSourceId } from "./attemptRounds";
import {
  answeredQuestionIds,
  createRandomAttempt,
  groupQuestionsByFile,
  pickRandom,
} from "./randomQuiz";

function q(id: string, questionNumber: number, overrides: Partial<Question> = {}): Question {
  return {
    id,
    sourceRow: questionNumber + 1,
    questionNumber,
    difficulty: "EASY",
    type: "SINGLE",
    requiredAnswerCount: 1,
    text: `본문 ${id}`,
    options: [
      { key: "A", text: "가" },
      { key: "B", text: "나" },
    ],
    correctAnswers: ["A"],
    explanation: "해설",
    ...overrides,
  };
}

function attempt(overrides: Partial<StudyAttempt> = {}): StudyAttempt {
  return {
    id: "a1",
    googleUserId: "u",
    spreadsheetId: "s1",
    spreadsheetName: "시험",
    sheetTabId: "0",
    sheetTabName: "시트1",
    parentFolderId: "f",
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

const progress = (questionId: string, extra: Partial<StudyAttempt["progress"][number]> = {}) => ({
  questionId,
  selectedAnswers: [],
  status: "UNSEEN" as const,
  reviewMarked: false,
  updatedAt: "2026-12-01T00:00:00.000Z",
  ...extra,
});

describe("isRandomAttempt", () => {
  it("random: 접두사로만 판단한다", () => {
    expect(isRandomAttempt({ spreadsheetId: randomSourceId("cert-1") })).toBe(true);
    expect(isRandomAttempt({ spreadsheetId: "sheet-1" })).toBe(false);
    expect(isRandomAttempt({ spreadsheetId: "xrandom:1" })).toBe(false);
  });
});

describe("pickRandom", () => {
  const items = [1, 2, 3, 4, 5];

  it("중복 없이 요청한 개수만 뽑는다", () => {
    const picked = pickRandom(items, 3, () => 0.3);
    expect(picked).toHaveLength(3);
    expect(new Set(picked).size).toBe(3);
    picked.forEach((item) => expect(items).toContain(item));
  });

  it("넘겨받은 난수 함수로 결정된다", () => {
    expect(pickRandom(items, 5, () => 0)).toEqual(pickRandom(items, 5, () => 0));
    expect(pickRandom(items, 5, () => 0)).not.toEqual(pickRandom(items, 5, () => 0.99));
  });

  it("모자라면 있는 만큼, 0이나 음수면 빈 배열을 돌려준다", () => {
    expect(pickRandom(items, 10, Math.random)).toHaveLength(5);
    expect(pickRandom(items, 0, Math.random)).toEqual([]);
    expect(pickRandom(items, -2, Math.random)).toEqual([]);
    expect(pickRandom([], 3, Math.random)).toEqual([]);
  });

  it("원본 배열을 바꾸지 않는다", () => {
    pickRandom(items, 5, () => 0);
    expect(items).toEqual([1, 2, 3, 4, 5]);
  });

  it("난수가 1에 가까워도 범위를 벗어나지 않는다", () => {
    const picked = pickRandom(items, 5, () => 0.999999);
    expect([...picked].sort()).toEqual([1, 2, 3, 4, 5]);
  });
});

describe("answeredQuestionIds", () => {
  it("확인한 답은 진행 중이어도 푼 것으로 센다", () => {
    const a = attempt({
      progress: [progress("q1", { selectedAnswers: ["A"], checkedAt: "2026-12-01T01:00:00.000Z" })],
    });
    expect([...answeredQuestionIds([a])]).toEqual(["q1"]);
  });

  it("진행 중이고 확인하지 않은 답은 넣지 않는다", () => {
    const a = attempt({ progress: [progress("q1", { selectedAnswers: ["A"], status: "ANSWERED" })] });
    expect(answeredQuestionIds([a]).size).toBe(0);
  });

  it("제출본은 답을 고른 문제만 센다", () => {
    const a = attempt({
      submittedAt: "2026-12-02T00:00:00.000Z",
      progress: [progress("q1", { selectedAnswers: ["B"] }), progress("q2")],
    });
    expect([...answeredQuestionIds([a])]).toEqual(["q1"]);
  });

  it("result만 있는 옛 제출본도 제출본으로 본다", () => {
    const a = attempt({
      result: {
        scorePercent: 0,
        correctCount: 0,
        incorrectCount: 1,
        unansweredCount: 0,
        categoryStats: [],
        difficultyStats: [],
      },
      progress: [progress("q1", { selectedAnswers: ["B"] })],
    });
    expect(answeredQuestionIds([a]).has("q1")).toBe(true);
  });

  it("오답 다시 풀기와 랜덤 풀기의 답도 합친다", () => {
    const retry = attempt({ id: "r", retryOf: "a1", submittedAt: "x", progress: [progress("q1", { selectedAnswers: ["A"] })] });
    const random = attempt({
      id: "z",
      spreadsheetId: randomSourceId("f"),
      submittedAt: "x",
      progress: [progress("q2", { selectedAnswers: ["A"] })],
    });
    expect([...answeredQuestionIds([retry, random])].sort()).toEqual(["q1", "q2"]);
  });

  it("기록이 없으면 비어 있다", () => {
    expect(answeredQuestionIds([]).size).toBe(0);
  });
});

describe("groupQuestionsByFile", () => {
  const file = (id: string, name: string) => ({ id, name, modifiedTime: "" });
  const sheet = (f: ReturnType<typeof file>, title: string, questions: Question[]): FolderSheet => ({
    file: f,
    tab: { sheetId: 0, title },
    questions,
  });

  it("출처는 파일 이름과 원래 번호이고 탭이 하나면 탭 이름을 넣지 않는다", () => {
    const [group] = groupQuestionsByFile([sheet(file("f1", "실전 모의고사 1"), "문제은행", [q("a", 8)])]);
    expect(group.fileId).toBe("f1");
    expect(group.fileName).toBe("실전 모의고사 1");
    expect(group.questions[0].sourceLabel).toBe("실전 모의고사 1 · 8번");
    expect(group.questions[0].questionNumber).toBe(8);
  });

  it("한 파일이 탭을 둘 이상 냈을 때만 탭 이름을 넣고 한 파일로 묶는다", () => {
    const f = file("f1", "모의고사");
    const groups = groupQuestionsByFile([
      sheet(f, "1회", [q("a", 1)]),
      sheet(f, "2회", [q("b", 1)]),
      sheet(file("f2", "다른 시험"), "문제은행", [q("c", 1)]),
    ]);
    expect(groups.map((g) => g.fileId)).toEqual(["f1", "f2"]);
    expect(groups[0].questions.map((x) => x.sourceLabel)).toEqual(["모의고사 · 1회 · 1번", "모의고사 · 2회 · 1번"]);
    expect(groups[1].questions[0].sourceLabel).toBe("다른 시험 · 1번");
  });
});

describe("createRandomAttempt", () => {
  const picked = [
    q("f1:0:8:x", 8, { sourceLabel: "시험 1 · 8번" }),
    q("f2:0:8:y", 8, { sourceLabel: "시험 2 · 8번" }),
    q("f1:0:3:z", 3, { sourceLabel: "시험 1 · 3번" }),
  ];
  const make = () =>
    createRandomAttempt({ googleUserId: "u", folderId: "cert-1", folderName: "AWS", questions: picked });

  it("같은 번호를 여러 파일에서 뽑아도 번호를 1부터 다시 매기고 id와 출처는 유지한다", () => {
    const next = make();
    expect(next.questionSnapshot!.map((x) => x.questionNumber)).toEqual([1, 2, 3]);
    expect(next.questionSnapshot!.map((x) => x.id)).toEqual(picked.map((x) => x.id));
    expect(next.questionSnapshot!.map((x) => x.sourceLabel)).toEqual(picked.map((x) => x.sourceLabel));
    expect(next.progress.map((p) => p.questionId)).toEqual(picked.map((x) => x.id));
    expect(picked[0].questionNumber).toBe(8);
  });

  it("저장 표의 필드로 만든다", () => {
    const next = make();
    expect(isRandomAttempt(next)).toBe(true);
    expect(next.spreadsheetId).toBe("random:cert-1");
    expect(next.sheetTabId).toBe("random:cert-1");
    expect(next.spreadsheetName).toBe("랜덤 3문항");
    expect(next.sheetTabName).toBe("");
    expect(next.parentFolderId).toBe("cert-1");
    expect(next.certificationFolderName).toBe("AWS");
    expect(next.id.startsWith(`u:random:cert-1:random:cert-1:${next.questionSetFingerprint}:`)).toBe(true);
    expect(next.retryOf).toBeUndefined();
    expect(next.submittedAt).toBeUndefined();
    expect(next.lastViewedIndex).toBe(0);
  });
});

describe("기존 동작과의 접점", () => {
  const random = () =>
    createRandomAttempt({
      googleUserId: "u",
      folderId: "cert-1",
      folderName: "AWS",
      questions: [q("a", 4, { sourceLabel: "시험 · 4번" }), q("b", 5, { sourceLabel: "시험 · 5번" })],
    });

  it("computeRounds는 랜덤 풀기를 회차에서 뺀다", () => {
    const r = random();
    const done = { ...r, submittedAt: "2026-12-02T00:00:00.000Z" };
    expect(computeRounds([done], r.spreadsheetId, r.sheetTabId).size).toBe(0);
  });

  it("오답 다시 풀기는 출처를 유지한 채 랜덤 풀기로 남는다", () => {
    const r = random();
    const retry = createNewAttempt(r, r.questionSnapshot!.slice(1), { retry: true });
    expect(isRandomAttempt(retry)).toBe(true);
    expect(retry.retryOf).toBe(r.id);
    expect(retry.questionSnapshot![0].sourceLabel).toBe("시험 · 5번");
  });

  it("refreshExplanations는 출처를 지우지 않는다", () => {
    const r = random();
    const fresh = [{ ...q("a", 1), explanation: "새 해설" }];
    const refreshed = refreshExplanations(r, fresh);
    expect(refreshed.questionSnapshot![0].explanation).toBe("새 해설");
    expect(refreshed.questionSnapshot![0].sourceLabel).toBe("시험 · 4번");
    expect(refreshed.questionSnapshot![0].questionNumber).toBe(1);
  });
});
