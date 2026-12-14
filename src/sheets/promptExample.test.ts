import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createInitialProgress } from "../types/progress";
import { parseSheetRows } from "./parseQuestions";
import { validateQuestions } from "./validateQuestions";

const CONTEXT = { sheetName: "문제은행", spreadsheetId: "sheet-1", sheetTabId: "tab-1" };
// attemptRepo가 저장을 거부하는 크기.
const MAX_ATTEMPT_BYTES = 900_000;

const lines = readFileSync(
  resolve(process.cwd(), "docs/ai-question-generation-prompt.md"),
  "utf8",
).split("\n");
const header = lines.find((line) => line.trim().startsWith("번호 | 분류"))!.trim().split(" | ");
const exampleStart = lines.findIndex((line) => line.startsWith("[작성 예시"));
const exampleLines = lines.slice(exampleStart + 1, lines.indexOf("", exampleStart));
const example = header.map(
  (name) => exampleLines.find((line) => line.startsWith(`- ${name}: `))?.slice(name.length + 4) ?? "",
);

function validate(rows: string[][]) {
  const parsed = parseSheetRows([header, ...rows]);
  return validateQuestions(parsed.headerIndex, parsed.rows, CONTEXT);
}

describe("문제 생성 프롬프트", () => {
  it("작성 예시가 오류와 경고 없이 새 해설 양식으로 읽힌다", () => {
    const { questions, issues } = validate([example]);

    expect(header).toHaveLength(21);
    expect(example.filter(Boolean)).toHaveLength(exampleLines.length);
    expect(issues).toEqual([]);
    expect(questions[0].explanation.split("\n").map((line) => line.split(":")[0])).toEqual([
      "문제 이해",
      "조건 분석",
      "정답인 이유",
    ]);
    expect(questions[0].options.filter((o) => !o.explanation).map((o) => o.key)).toEqual(
      questions[0].correctAnswers,
    );
    expect(questions[0].keyPoints).toHaveLength(2);
    expect(questions[0].relatedTopics).toHaveLength(2);
  });

  it("글자 수 상한을 채운 100문항 기록이 저장 한도를 넘지 않는다", () => {
    const limits: Record<string, number> = { 문제: 300, 해설: 600, "핵심 키워드": 100, "관련 주제": 100 };
    const rows = Array.from({ length: 100 }, (_, i) =>
      header.map((name, column) => {
        if (name === "번호") return String(i + 1);
        if (/^보기 [A-F]$/.test(name)) return "가".repeat(100);
        if (/^보기 [A-F] 해설$/.test(name)) return "가".repeat(80);
        return name in limits ? "가".repeat(limits[name]) : example[column];
      }),
    );
    const { questions } = validate(rows);
    const now = new Date().toISOString();
    const progress = questions.map((q) => ({
      ...createInitialProgress(q.id),
      selectedAnswers: ["A", "B", "C", "D", "E", "F"],
      firstViewedAt: now,
      answeredAt: now,
      checkedAt: now,
    }));

    expect(questions).toHaveLength(100);
    const bytes = new Blob([JSON.stringify({ questionSnapshot: questions, progress })]).size;
    expect(bytes).toBeLessThan(MAX_ATTEMPT_BYTES * 0.95);
  });
});
