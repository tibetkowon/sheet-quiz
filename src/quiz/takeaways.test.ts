import { describe, expect, it } from "vitest";
import type { Question } from "../types/question";
import { groupTakeaways } from "./takeaways";

function q(category: string | undefined, keyPoints?: string[]): Question {
  return {
    id: "q",
    sourceRow: 2,
    questionNumber: 1,
    category,
    difficulty: "EASY",
    type: "SINGLE",
    requiredAnswerCount: 1,
    text: "t",
    options: [],
    correctAnswers: ["A"],
    explanation: "",
    keyPoints,
  };
}

describe("groupTakeaways", () => {
  it("returns an empty list for no questions or no key points", () => {
    expect(groupTakeaways([])).toEqual([]);
    expect(groupTakeaways([q("가"), q("나", [])])).toEqual([]);
  });

  it("groups by category in first-seen order", () => {
    const result = groupTakeaways([q("나", ["1"]), q("가", ["2"]), q("나", ["3"])]);
    expect(result).toEqual([
      { category: "나", points: ["1", "3"] },
      { category: "가", points: ["2"] },
    ]);
  });

  it("puts missing or blank categories last under 분류 없음", () => {
    const result = groupTakeaways([q(undefined, ["x"]), q("가", ["y"]), q("  ", ["z"])]);
    expect(result).toEqual([
      { category: "가", points: ["y"] },
      { category: "분류 없음", points: ["x", "z"] },
    ]);
  });

  it("merges points that differ only in whitespace within a category", () => {
    const result = groupTakeaways([q("가", ["A  ➡️\tB"]), q("가", [" A ➡️ B "]), q("나", ["A ➡️ B"])]);
    expect(result).toEqual([
      { category: "가", points: ["A ➡️ B"] },
      { category: "나", points: ["A ➡️ B"] },
    ]);
  });

  it("handles categories named like Object prototype keys", () => {
    const result = groupTakeaways([q("__proto__", ["a"]), q("constructor", ["b"])]);
    expect(result.map((g) => g.category)).toEqual(["__proto__", "constructor"]);
  });
});
