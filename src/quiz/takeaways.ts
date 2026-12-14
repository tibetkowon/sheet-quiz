import type { Question } from "../types/question";

export interface TakeawayGroup {
  category: string;
  points: string[];
}

export const NO_CATEGORY_LABEL = "분류 없음";

const collapse = (text: string) => text.replace(/\s+/g, " ").trim();

// 분류별로 핵심 키워드를 모은다. 같은 분류 안에서 공백만 다른 문구는 한 번만 보여준다.
export function groupTakeaways(questions: Question[]): TakeawayGroup[] {
  const groups = new Map<string, { points: string[]; seen: Set<string> }>();
  for (const question of questions) {
    const category = collapse(question.category ?? "") || NO_CATEGORY_LABEL;
    for (const raw of question.keyPoints ?? []) {
      const point = collapse(raw);
      if (!point) continue;
      let group = groups.get(category);
      if (!group) {
        group = { points: [], seen: new Set() };
        groups.set(category, group);
      }
      if (group.seen.has(point)) continue;
      group.seen.add(point);
      group.points.push(point);
    }
  }
  const result = [...groups].map(([category, { points }]) => ({ category, points }));
  return [
    ...result.filter((g) => g.category !== NO_CATEGORY_LABEL),
    ...result.filter((g) => g.category === NO_CATEGORY_LABEL),
  ];
}
