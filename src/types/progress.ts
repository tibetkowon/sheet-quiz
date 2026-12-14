export type QuestionAnswerStatus = "UNSEEN" | "ANSWERED" | "SKIPPED";

export interface QuestionProgress {
  questionId: string;
  selectedAnswers: string[];
  status: QuestionAnswerStatus;
  reviewMarked: boolean;
  personalMemo?: string;
  firstViewedAt?: string;
  answeredAt?: string;
  // '정답 확인'을 누른 시각. 있으면 이 회차에서 답을 바꿀 수 없다.
  checkedAt?: string;
  updatedAt: string;
}

export function createInitialProgress(questionId: string): QuestionProgress {
  return {
    questionId,
    selectedAnswers: [],
    status: "UNSEEN",
    reviewMarked: false,
    updatedAt: new Date().toISOString(),
  };
}
