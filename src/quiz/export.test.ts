import { describe, expect, it } from "vitest";
import { buildResultJson, buildResultMarkdown, resultFileName } from "./export";
import { listSubmittedRounds } from "./attemptRounds";
import type { Question } from "../types/question";
import type { StudyAttempt } from "../types/studyAttempt";

const questions: Question[] = [
  {
    id: "q1",
    sourceRow: 2,
    questionNumber: 1,
    category: "컴퓨팅",
    difficulty: "EASY",
    type: "SINGLE",
    requiredAnswerCount: 1,
    text: "가상서버 문제",
    options: [
      { key: "A", text: "EC2" },
      { key: "B", text: "S3" },
    ],
    correctAnswers: ["A"],
    explanation: "EC2가 정답입니다.",
  },
  {
    id: "q2",
    sourceRow: 3,
    questionNumber: 2,
    category: "스토리지",
    difficulty: "MEDIUM",
    type: "SINGLE",
    requiredAnswerCount: 1,
    text: "객체스토리지 문제",
    options: [
      { key: "A", text: "EBS" },
      { key: "B", text: "S3" },
    ],
    correctAnswers: ["B"],
    explanation: "S3가 정답입니다.",
  },
];

function makeAttempt(overrides: Partial<StudyAttempt> = {}): StudyAttempt {
  return {
    id: "attempt-1",
    googleUserId: "user-1",
    spreadsheetId: "sheet-1",
    spreadsheetName: "실전 모의고사 1",
    sheetTabId: "0",
    sheetTabName: "1회차",
    parentFolderId: "cert-1",
    certificationFolderName: "AWS",
    questionSetFingerprint: "fp-1",
    sourceModifiedTime: "2026-09-01T00:00:00.000Z",
    lastViewedIndex: 0,
    startedAt: "2026-09-04T00:00:00.000Z",
    updatedAt: "2026-09-04T00:00:00.000Z",
    submittedAt: "2026-09-04T01:00:00.000Z",
    progress: [
      { questionId: "q1", selectedAnswers: ["A"], status: "ANSWERED", reviewMarked: false, updatedAt: "2026-09-04T00:30:00.000Z" },
      { questionId: "q2", selectedAnswers: ["A"], status: "ANSWERED", reviewMarked: false, updatedAt: "2026-09-04T00:31:00.000Z" },
    ],
    ...overrides,
  };
}

describe("buildResultMarkdown", () => {

  it("진행 기록과 제출 시각이 없으면 미응답과 미제출로 내보냅니다", () => {
    const md = buildResultMarkdown(makeAttempt({ progress: [], submittedAt: undefined }), questions);
    expect(md).toContain("점수: 0% (0/2)");
    expect(md).toContain("오답: 0 · 미응답: 2");
    expect(md).toContain("제출 시각: 미제출");
    expect(md).toContain("1. 가상서버 문제 (미응답)");
    expect(md).toContain("- ✔ A. EC2");
    expect(md).toContain("- - B. S3");
  });

  it("오답 선택과 실제 정답의 표시를 구분합니다", () => {
    const md = buildResultMarkdown(makeAttempt(), questions);
    expect(md).toContain("- ✘ A. EBS");
    expect(md).toContain("- ✔ B. S3");
  });

  it("includes the score summary line", () => {
    const md = buildResultMarkdown(makeAttempt(), questions);
    expect(md).toContain("점수: 50% (1/2)");
  });

  it("marks the correct question as 정답 and the wrong one as 오답", () => {
    const md = buildResultMarkdown(makeAttempt(), questions);
    expect(md).toContain("1. 가상서버 문제 (정답)");
    expect(md).toContain("2. 객체스토리지 문제 (오답)");
  });

  it("includes each option's explanation-bearing question explanation text", () => {
    const md = buildResultMarkdown(makeAttempt(), questions);
    expect(md).toContain("EC2가 정답입니다.");
    expect(md).toContain("S3가 정답입니다.");
  });
});

describe("buildResultJson", () => {

  it("특수문자와 줄바꿈을 손실 없이 JSON으로 왕복합니다", () => {
    const text = '따옴표 "문제"\\경로\n다음 줄\t<&> 😀';
    const parsed = JSON.parse(buildResultJson(makeAttempt({ progress: [], submittedAt: undefined }), [
      { ...questions[0], text, explanation: text, category: undefined },
    ]));
    expect(parsed.submittedAt).toBeNull();
    expect(parsed.questions).toEqual([{
      questionNumber: 1,
      text,
      category: null,
      difficulty: "EASY",
      selectedAnswers: [],
      correctAnswers: ["A"],
      isCorrect: false,
      explanation: text,
      options: [
        { key: "A", text: "EC2", explanation: null },
        { key: "B", text: "S3", explanation: null },
      ],
      keyPoints: [],
    }]);
    expect(parsed.result.unansweredCount).toBe(1);
  });

  it("저장된 집계가 오래되어도 현재 답변으로 결과를 계산합니다", () => {
    const attempt = makeAttempt({
      result: { scorePercent: 100, correctCount: 2, incorrectCount: 0, unansweredCount: 0, categoryStats: [], difficultyStats: [] },
    });
    const parsed = JSON.parse(buildResultJson(attempt, questions));
    expect(parsed.result.scorePercent).toBe(50);
    expect(attempt.result?.scorePercent).toBe(100);
  });

  it("produces valid JSON with score and per-question grading", () => {
    const json = buildResultJson(makeAttempt(), questions);
    const parsed = JSON.parse(json);

    expect(parsed.result.scorePercent).toBe(50);
    expect(parsed.questions).toHaveLength(2);
    expect(parsed.questions[0]).toMatchObject({
      questionNumber: 1,
      isCorrect: true,
      selectedAnswers: ["A"],
      correctAnswers: ["A"],
    });
    expect(parsed.questions[1]).toMatchObject({
      questionNumber: 2,
      isCorrect: false,
    });
  });
});

const rich: Question = {
  ...questions[1],
  explanation: "문제 이해: 첫 줄\n조건 분석: 둘째 줄",
  options: [
    { key: "A", text: "EBS", explanation: "블록 스토리지다" },
    { key: "B", text: "S3", explanation: "객체 스토리지가 정답이다" },
  ],
  keyPoints: ["객체 저장 ➡️ S3"],
  relatedTopics: ["S3: 스토리지 클래스"],
  sourceUrl: "https://example.com/s3",
};

function answered(id: string, picks: [string, string], at: string, extra: Partial<StudyAttempt> = {}) {
  return makeAttempt({
    id,
    submittedAt: at,
    updatedAt: at,
    sheetTabName: "시트1",
    progress: [
      { questionId: "q1", selectedAnswers: [picks[0]], status: "ANSWERED", reviewMarked: false, updatedAt: at },
      { questionId: "q2", selectedAnswers: [picks[1]], status: "ANSWERED", reviewMarked: false, updatedAt: at },
    ],
    questionSnapshot: [questions[0], rich],
    ...extra,
  });
}

describe("회차가 있는 내보내기", () => {
  const first = answered("a", ["B", "A"], "2026-12-07T10:00:00");
  const second = answered("b", ["A", "A"], "2026-12-14T10:00:00");
  const third = answered("c", ["A", "B"], "2026-12-21T10:00:00");
  const rounds = listSubmittedRounds([third, first, second], "sheet-1", "0");
  const md = buildResultMarkdown(second, second.questionSnapshot!, rounds);

  it("제목에 회차를 넣고 이 회차까지의 제출본만 비교한다", () => {
    expect(md).toContain("# AWS · 실전 모의고사 1 · 2회차");
    expect(md).toContain("## 회차 비교");
    expect(md).toContain("- 1회차 · 2026-12-07 · 0% (0/2)");
    expect(md).toContain("- 2회차 · 2026-12-14 · 50% (1/2) ← 이 파일");
    expect(md).not.toContain("3회차");
  });

  it("내 선택과 정답을 따로 쓰고 이전 회차 결과를 보여준다", () => {
    expect(md).toContain("- 내 선택: A · 정답: B");
    expect(md).toContain("- 이전 회차: 1회차 오답(A)");
    expect(md).toContain("- 이전 회차: 1회차 오답(B)");
  });

  it("화면과 같은 구역 제목으로 쓰고 해설의 줄바꿈을 유지한다", () => {
    expect(md).toContain("#### 해설\n문제 이해: 첫 줄\n\n조건 분석: 둘째 줄");
    expect(md).toContain("B. 객체 스토리지가 정답이다");
    expect(md).toContain("#### 오답 분석\n- A가 오답인 이유: 블록 스토리지다");
    expect(md).toContain("#### 시험 정답 공식\n1. 객체 저장 ➡️ S3");
    expect(md).toContain("#### 추가 학습 키워드\n- S3: 스토리지 클래스");
    expect(md).toContain("https://example.com/s3");
  });

  it("빈 구역은 제목도 쓰지 않는다", () => {
    expect(md.match(/#### 시험 정답 공식/g)).toHaveLength(1);
    expect(md.match(/#### 오답 분석/g)).toHaveLength(1);
  });

  it("1회차뿐이면 회차 비교와 이전 회차 줄이 없다", () => {
    const only = buildResultMarkdown(first, first.questionSnapshot!, listSubmittedRounds([first], "sheet-1", "0"));
    expect(only).toContain("# AWS · 실전 모의고사 1 · 1회차");
    expect(only).not.toContain("## 회차 비교");
    expect(only).not.toContain("이전 회차");
  });

  it("이전 회차를 읽지 못하면(rounds 없음) 이 회차만으로 내보낸다", () => {
    const alone = buildResultMarkdown(second, second.questionSnapshot!);
    expect(alone).toContain("# AWS · 실전 모의고사 1\n");
    expect(alone).not.toContain("회차 비교");
    expect(alone).toContain("점수: 50% (1/2)");
  });

  it("오답 다시 풀기는 회차 비교 없이 오답 다시 풀기로 표시한다", () => {
    const retry = answered("r", ["A", "A"], "2026-12-15T10:00:00", { retryOf: "a" });
    const text = buildResultMarkdown(retry, retry.questionSnapshot!, rounds);
    expect(text).toContain("# AWS · 실전 모의고사 1 · 오답 다시 풀기 2문항");
    expect(text).not.toContain("회차 비교");
    expect(text).not.toContain("이전 회차");
  });

  it("JSON에 round, retryOf, 보기 해설, keyPoints를 넣는다", () => {
    const parsed = JSON.parse(buildResultJson(second, second.questionSnapshot!, rounds));
    expect(parsed.round).toBe(2);
    expect(parsed.retryOf).toBeNull();
    expect(parsed.questions[1].keyPoints).toEqual(["객체 저장 ➡️ S3"]);
    expect(parsed.questions[1].options[0]).toEqual({ key: "A", text: "EBS", explanation: "블록 스토리지다" });
    expect(parsed.result.scorePercent).toBe(50);
    const retry = answered("r", ["A", "A"], "2026-12-15T10:00:00", { retryOf: "a" });
    const retryJson = JSON.parse(buildResultJson(retry, retry.questionSnapshot!, rounds));
    expect(retryJson.round).toBeNull();
    expect(retryJson.retryOf).toBe("a");
  });
});

describe("resultFileName", () => {
  it("회차, 오답 다시 풀기, 회차 미상에 따라 이름을 정한다", () => {
    const base = answered("a", ["A", "A"], "2026-12-07T10:00:00");
    expect(resultFileName(base, 2, "md")).toBe("실전 모의고사 1-2회차-result.md");
    expect(resultFileName(base, undefined, "json")).toBe("실전 모의고사 1-result.json");
    const retry = { ...base, retryOf: "x" };
    expect(resultFileName(retry, 2, "md")).toBe("실전 모의고사 1-오답다시풀기-2026-12-07-100000-result.md");
    expect(resultFileName({ ...retry, submittedAt: "2026-12-07T10:00:05" }, 2, "md")).not.toBe(
      resultFileName(retry, 2, "md"),
    );
  });

  it("파일 이름에 쓸 수 없는 문자를 바꾼다", () => {
    const base = answered("a", ["A", "A"], "2026-12-07T10:00:00", { spreadsheetName: "A/B:C" });
    expect(resultFileName(base, 1, "md")).toBe("A-B-C-1회차-result.md");
  });
});

describe("랜덤 풀기 내보내기", () => {
  const labeled: Question[] = questions.map((q, i) => ({ ...q, sourceLabel: `시험 ${i + 1} · ${i + 8}번` }));
  const random = (overrides: Partial<StudyAttempt> = {}) =>
    makeAttempt({
      spreadsheetId: "random:cert-1",
      sheetTabId: "random:cert-1",
      spreadsheetName: "랜덤 2문항",
      sheetTabName: "",
      submittedAt: "2026-12-14T09:05:00",
      ...overrides,
    });

  it("파일 이름에 날짜와 시각이 들어가고 콜론이 없다", () => {
    const a = resultFileName(random(), undefined, "md");
    expect(a).toBe("랜덤 2문항-2026-12-14-090500-result.md");
    const b = resultFileName(random({ submittedAt: "2026-12-14T09:05:30" }), undefined, "json");
    expect(b).not.toBe(a.replace(".md", ".json"));
    expect(`${a}${b}`).not.toMatch(/[:/]/);
  });

  it("랜덤 풀기의 오답 다시 풀기도 시각을 넣는다", () => {
    expect(resultFileName(random({ retryOf: "x" }), undefined, "md")).toBe(
      "랜덤 2문항-오답다시풀기-2026-12-14-090500-result.md",
    );
  });

  it("Markdown과 JSON에 출처를 넣고 출처가 없는 문제는 생략한다", () => {
    const md = buildResultMarkdown(random(), labeled);
    expect(md).toContain("- 출처: 시험 1 · 8번");
    expect(md).toContain("- 출처: 시험 2 · 9번");
    expect(md).not.toContain("회차");
    expect(buildResultMarkdown(makeAttempt(), questions)).not.toContain("출처");
    const json = JSON.parse(buildResultJson(random(), labeled));
    expect(json.questions[0].sourceLabel).toBe("시험 1 · 8번");
    expect(json.questions[0].questionNumber).toBe(1);
    expect(JSON.parse(buildResultJson(makeAttempt(), questions)).questions[0]).not.toHaveProperty("sourceLabel");
  });
});
