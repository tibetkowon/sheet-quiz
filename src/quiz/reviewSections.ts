// 해설 화면(QuestionReview)과 Markdown 내보내기가 같은 구역 이름과 해석 규칙을 쓰도록 모아 둔다.
export const REVIEW_SECTION = {
  explanation: "해설",
  wrongOptions: "오답 분석",
  keyPoints: "시험 정답 공식",
  related: "추가 학습 키워드",
} as const;

export const EXPLANATION_HEADINGS = ["문제 이해", "조건 분석", "정답인 이유"];

export function wrongOptionTitle(key: string): string {
  return `${key}가 오답인 이유`;
}

// '키워드: 설명' 항목을 나눈다. 콜론이 없으면 설명은 빈 문자열이다.
export function splitKeyword(item: string): { keyword: string; description: string } {
  const colon = item.indexOf(":");
  return {
    keyword: (colon === -1 ? item : item.slice(0, colon)).trim(),
    description: colon === -1 ? "" : item.slice(colon + 1).trim(),
  };
}
