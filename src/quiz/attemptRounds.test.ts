import { describe, expect, it } from "vitest";
import type { StudyAttempt } from "../types/studyAttempt";
import type { Question } from "../types/question";
import {
  attemptTitle,
  computeRounds,
  listSubmittedRounds,
  pickStartAttempt,
  roundResultsFor,
} from "./attemptRounds";

function make(id: string, overrides: Partial<StudyAttempt> = {}): StudyAttempt {
  return {
    id,
    googleUserId: "u",
    spreadsheetId: "s1",
    spreadsheetName: "실전 모의고사 1",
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
const sub = (id: string, at: string, o: Partial<StudyAttempt> = {}) =>
  make(id, { submittedAt: at, updatedAt: at, ...o });

describe("computeRounds", () => {
  it("같은 탭의 제출본을 submittedAt 순으로 1부터 센다", () => {
    const list = [sub("b", "2026-12-08T00:00:00Z"), sub("a", "2026-12-01T00:00:00Z")];
    const rounds = computeRounds(list, "s1", "0");
    expect(rounds.get("a")).toEqual({ round: 1, inProgress: false });
    expect(rounds.get("b")).toEqual({ round: 2, inProgress: false });
  });

  it("retryOf 기록은 번호를 받지 않고 세지도 않는다", () => {
    const list = [sub("a", "2026-12-01T00:00:00Z"), sub("r", "2026-12-02T00:00:00Z", { retryOf: "a" })];
    const rounds = computeRounds(list, "s1", "0");
    expect(rounds.has("r")).toBe(false);
  });

  it("진행 중은 제출본 수 + 1과 진행 중 표시를 받는다", () => {
    const list = [sub("a", "2026-12-01T00:00:00Z"), make("p")];
    expect(computeRounds(list, "s1", "0").get("p")).toEqual({ round: 2, inProgress: true });
  });

  it("fingerprint가 달라도 같은 탭이면 번호를 이어 세고 다른 탭·파일은 제외한다", () => {
    const list = [
      sub("a", "2026-12-01T00:00:00Z"),
      sub("b", "2026-12-02T00:00:00Z", { questionSetFingerprint: "other" }),
      sub("x", "2026-12-03T00:00:00Z", { sheetTabId: "9" }),
      sub("y", "2026-12-03T00:00:00Z", { spreadsheetId: "s2" }),
    ];
    const rounds = computeRounds(list, "s1", "0");
    expect(rounds.get("b")?.round).toBe(2);
    expect(rounds.has("x")).toBe(false);
    expect(rounds.has("y")).toBe(false);
  });

  it("submittedAt이 같으면 id 순으로 고정하고 입력을 바꾸지 않는다", () => {
    const list = [sub("z", "2026-12-01T00:00:00Z"), sub("a", "2026-12-01T00:00:00Z")];
    const copy = [...list];
    const rounds = computeRounds(list, "s1", "0");
    expect(rounds.get("a")?.round).toBe(1);
    expect(rounds.get("z")?.round).toBe(2);
    expect(list).toEqual(copy);
  });

  it("submittedAt 없이 result만 있는 옛 기록은 updatedAt으로 센다", () => {
    const old = make("old", {
      updatedAt: "2026-11-01T00:00:00Z",
      result: { scorePercent: 0, correctCount: 0, incorrectCount: 0, unansweredCount: 0, categoryStats: [], difficultyStats: [] },
    });
    const list = [sub("a", "2026-12-01T00:00:00Z"), old];
    expect(computeRounds(list, "s1", "0").get("old")?.round).toBe(1);
  });
});

describe("attemptTitle", () => {
  it("기본 탭 이름(시트1, Sheet2)은 붙이지 않는다", () => {
    expect(attemptTitle(make("a")).display).toBe("AWS · 실전 모의고사 1");
    expect(attemptTitle(make("a", { sheetTabName: "Sheet2" })).display).toBe("AWS · 실전 모의고사 1");
  });

  it("기본값이 아닌 탭 이름은 함께 보여준다", () => {
    expect(attemptTitle(make("a", { sheetTabName: "문제은행" })).display).toBe(
      "AWS · 실전 모의고사 1 · 문제은행",
    );
  });

  it("폴더 이름이 비어 있으면 앞의 구분자를 쓰지 않는다", () => {
    expect(attemptTitle(make("a", { certificationFolderName: "" })).display).toBe("실전 모의고사 1");
  });

  it("파일 이름용은 폴더 이름 없이 쓸 수 없는 문자를 -로 바꾼다", () => {
    const t = attemptTitle(make("a", { spreadsheetName: 'a/b\\c:d*e?f"g<h>i|j\u0001k' }));
    expect(t.fileName).toBe("a-b-c-d-e-f-g-h-i-j-k");
    expect(t.display).toContain("a/b");
    expect(t.display.startsWith("AWS · ")).toBe(true);
  });

  it("탭 이름이 기본값이 아니면 파일 이름에도 붙인다", () => {
    expect(attemptTitle(make("a", { sheetTabName: "문제은행" })).fileName).toBe(
      "실전 모의고사 1 · 문제은행",
    );
  });
});

describe("pickStartAttempt", () => {
  it("기록이 없거나 fingerprint가 다르거나 오답 풀이뿐이면 undefined", () => {
    expect(pickStartAttempt([], "fp")).toBeUndefined();
    expect(pickStartAttempt([make("a", { questionSetFingerprint: "x" })], "fp")).toBeUndefined();
    expect(pickStartAttempt([make("r", { retryOf: "a" })], "fp")).toBeUndefined();
  });

  it("진행 중이 있으면 updatedAt이 가장 최근인 진행 중 기록을 고른다", () => {
    const list = [
      sub("done", "2026-12-09T00:00:00Z"),
      make("p1", { updatedAt: "2026-12-02T00:00:00Z" }),
      make("p2", { updatedAt: "2026-12-05T00:00:00Z" }),
    ];
    expect(pickStartAttempt(list, "fp")?.id).toBe("p2");
  });

  it("모두 제출했으면 가장 최근 제출본을 고른다", () => {
    const list = [sub("a", "2026-12-01T00:00:00Z"), sub("b", "2026-12-08T00:00:00Z")];
    expect(pickStartAttempt(list, "fp")?.id).toBe("b");
  });
});

describe("listSubmittedRounds", () => {
  it("제출한 전체 풀이만 회차 순으로 돌려준다", () => {
    const list = [
      make("p"),
      sub("b", "2026-12-08T00:00:00Z"),
      sub("r", "2026-12-09T00:00:00Z", { retryOf: "a" }),
      sub("a", "2026-12-01T00:00:00Z"),
    ];
    expect(listSubmittedRounds(list, "s1", "0").map((r) => [r.round, r.attempt.id])).toEqual([
      [1, "a"],
      [2, "b"],
    ]);
  });
});

describe("roundResultsFor", () => {
  const q = (id: string): Question => ({
    id,
    sourceRow: 2,
    questionNumber: 1,
    difficulty: "EASY",
    type: "SINGLE",
    requiredAnswerCount: 1,
    text: "t",
    options: [],
    correctAnswers: ["A"],
    explanation: "",
  });
  const withAnswer = (id: string, qid: string, picked: string[], at: string) =>
    sub(id, at, {
      questionSnapshot: [q(qid)],
      progress: [
        { questionId: qid, selectedAnswers: picked, status: "ANSWERED", reviewMarked: false, updatedAt: at },
      ],
    });

  it("문제 ID가 같은 회차의 정오답과 고른 답을 돌려준다", () => {
    const rounds = listSubmittedRounds(
      [
        withAnswer("a", "q1", ["C"], "2026-12-01T00:00:00Z"),
        withAnswer("b", "q1", ["A"], "2026-12-02T00:00:00Z"),
        withAnswer("c", "other", ["A"], "2026-12-03T00:00:00Z"),
        withAnswer("d", "q1", [], "2026-12-04T00:00:00Z"),
      ],
      "s1",
      "0",
    );
    expect(roundResultsFor("q1", rounds)).toEqual([
      { round: 1, label: "오답", selected: ["C"] },
      { round: 2, label: "정답", selected: ["A"] },
      { round: 4, label: "미응답", selected: [] },
    ]);
  });
});
