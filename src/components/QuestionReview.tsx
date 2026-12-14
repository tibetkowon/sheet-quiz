import type { ReactNode } from "react";
import { Badge } from "@astryxdesign/core/Badge";
import { Card } from "@astryxdesign/core/Card";
import { Collapsible } from "@astryxdesign/core/Collapsible";
import { Link } from "@astryxdesign/core/Link";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import type { QuestionGradeResult } from "../quiz/grading";
import type { Question } from "../types/question";
import {
  EXPLANATION_HEADINGS,
  REVIEW_SECTION,
  splitKeyword,
  wrongOptionTitle,
} from "../quiz/reviewSections";

const NEW_TAB_LABEL = "(새 탭에서 열림)";

function searchUrl(keyword: string): string {
  return `https://www.google.com/search?q=${encodeURIComponent(keyword)}`;
}

function ReviewSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card variant="muted" padding={3}>
      <Collapsible trigger={<Text weight="semibold">{title}</Text>}>
        <div className="pt-3">{children}</div>
      </Collapsible>
    </Card>
  );
}

function ExplanationLine({ line }: { line: string }) {
  const heading = EXPLANATION_HEADINGS.find((name) => line.startsWith(`${name}:`));
  if (!heading) {
    return (
      <Text as="p" className="whitespace-pre-line">
        {line}
      </Text>
    );
  }
  return (
    <VStack gap={1}>
      <Text weight="semibold" as="div" display="block">
        {heading}
      </Text>
      <Text as="p" className="whitespace-pre-line">
        {line.slice(heading.length + 1).trim()}
      </Text>
    </VStack>
  );
}

function OptionBadges({
  isCorrectOption,
  isSelected,
  isMissed,
}: {
  isCorrectOption: boolean;
  isSelected: boolean;
  isMissed: boolean;
}) {
  return (
    <>
      {isCorrectOption && <Badge variant="success" label={isMissed ? "놓친 정답" : "정답"} />}
      {isSelected && <Badge variant={isCorrectOption ? "success" : "error"} label="내 선택" />}
    </>
  );
}

function OptionList({ question, grade }: { question: Question; grade: QuestionGradeResult }) {
  return (
    <ul className="m-0 flex list-none flex-col gap-2 p-0">
      {question.options.map((option) => {
        const isCorrectOption = grade.correctAnswers.includes(option.key);
        const isSelected = grade.selectedAnswers.includes(option.key);
        return (
          <li key={option.key}>
            <Card padding={3} variant={isCorrectOption ? "green" : isSelected ? "red" : "default"}>
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <Text type="code">{option.key}</Text>
                <Text className="min-w-0">{option.text}</Text>
                <OptionBadges
                  isCorrectOption={isCorrectOption}
                  isSelected={isSelected}
                  isMissed={
                    question.type === "MULTIPLE" &&
                    grade.isAnswered &&
                    isCorrectOption &&
                    !isSelected
                  }
                />
              </div>
            </Card>
          </li>
        );
      })}
    </ul>
  );
}

function Keyword({ item }: { item: string }) {
  const { keyword, description } = splitKeyword(item);
  return (
    <li>
      <Link href={searchUrl(keyword)} isExternalLink newTabLabel={NEW_TAB_LABEL}>
        {keyword}
      </Link>
      {description && (
        <Text as="p" display="block">
          {description}
        </Text>
      )}
    </li>
  );
}

export function QuestionReview({
  question,
  grade,
}: {
  question: Question;
  grade: QuestionGradeResult;
}) {
  const result = !grade.isAnswered
    ? ({ variant: "neutral", label: "미응답" } as const)
    : grade.isCorrect
      ? ({ variant: "success", label: "정답" } as const)
      : ({ variant: "error", label: "오답" } as const);

  const explanationLines = question.explanation.split("\n").filter((line) => line.trim());
  const correctOptionNotes = question.options.filter(
    (option) => grade.correctAnswers.includes(option.key) && option.explanation,
  );
  const wrongOptionNotes = question.options.filter(
    (option) => !grade.correctAnswers.includes(option.key) && option.explanation,
  );
  const keyPoints = question.keyPoints ?? [];
  const relatedTopics = question.relatedTopics ?? [];
  const sourceUrl = question.sourceUrl;
  const hasLinkableSource = sourceUrl !== undefined && /^https?:\/\//.test(sourceUrl);

  return (
    <VStack gap={3} paddingBlockStart={3} className="min-w-0 break-keep">
      <div
        tabIndex={-1}
        data-review-result
        className="flex min-w-0 flex-wrap items-center gap-2 outline-none"
      >
        <Badge variant={result.variant} label={result.label} />
        <Text>정답: {grade.correctAnswers.join(", ")}</Text>
        <Text>
          내 선택: {grade.selectedAnswers.length > 0 ? grade.selectedAnswers.join(", ") : "없음"}
        </Text>
      </div>

      {question.sourceLabel && (
        <Text type="supporting" as="p" display="block">
          {`출처: ${question.sourceLabel}`}
        </Text>
      )}

      <OptionList question={question} grade={grade} />

      {(explanationLines.length > 0 || correctOptionNotes.length > 0) && (
        <ReviewSection title={REVIEW_SECTION.explanation}>
          <VStack gap={2}>
            {explanationLines.map((line, index) => (
              <ExplanationLine key={index} line={line} />
            ))}
            {correctOptionNotes.map((option) => (
              <Text key={option.key} as="p" className="whitespace-pre-line">
                {`${option.key}. ${option.explanation}`}
              </Text>
            ))}
          </VStack>
        </ReviewSection>
      )}

      {wrongOptionNotes.length > 0 && (
        <ReviewSection title={REVIEW_SECTION.wrongOptions}>
          <VStack gap={2}>
            {wrongOptionNotes.map((option) => (
              <VStack key={option.key} gap={1}>
                <Text weight="semibold" as="div" display="block">
                  {wrongOptionTitle(option.key)}
                </Text>
                <Text as="p" className="whitespace-pre-line">
                  {option.explanation}
                </Text>
              </VStack>
            ))}
          </VStack>
        </ReviewSection>
      )}

      {keyPoints.length > 0 && (
        <ReviewSection title={REVIEW_SECTION.keyPoints}>
          <ol aria-label={REVIEW_SECTION.keyPoints} className="m-0 list-decimal pl-5">
            {keyPoints.map((point, index) => (
              <li key={index}>
                <Text>{point}</Text>
              </li>
            ))}
          </ol>
        </ReviewSection>
      )}

      {(relatedTopics.length > 0 || sourceUrl) && (
        <ReviewSection title={REVIEW_SECTION.related}>
          <VStack gap={2}>
            {relatedTopics.length > 0 && (
              <ul className="m-0 flex list-none flex-col gap-2 p-0">
                {relatedTopics.map((item, index) => (
                  <Keyword key={index} item={item} />
                ))}
              </ul>
            )}
            {sourceUrl &&
              (hasLinkableSource ? (
                <div className="break-all">
                  <Link href={sourceUrl} isExternalLink newTabLabel={NEW_TAB_LABEL}>
                    {sourceUrl}
                  </Link>
                </div>
              ) : (
                <Text type="supporting" as="p">
                  {sourceUrl}
                </Text>
              ))}
          </VStack>
        </ReviewSection>
      )}
    </VStack>
  );
}
