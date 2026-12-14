export type Difficulty = "EASY" | "MEDIUM" | "HARD";
export type QuestionType = "SINGLE" | "MULTIPLE";

export interface QuestionOption {
  key: string;
  text: string;
  explanation?: string;
}

export interface Question {
  id: string;
  sourceRow: number;
  questionNumber: number;
  category?: string;
  difficulty: Difficulty;
  type: QuestionType;
  requiredAnswerCount: number;
  scenario?: string;
  text: string;
  options: QuestionOption[];
  correctAnswers: string[];
  explanation: string;
  keyPoints?: string[];
  relatedTopics?: string[];
  sourceUrl?: string;
  // 랜덤 풀기에서 번호를 다시 매기기 전의 출처(예: `실전 모의고사 1 · 8번`).
  sourceLabel?: string;
}
