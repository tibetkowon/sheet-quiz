import { useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { Collapsible } from "@astryxdesign/core/Collapsible";
import { Heading } from "@astryxdesign/core/Heading";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { DriveReconnectNotice } from "../components/DriveReconnectNotice";
import { ErrorBanner } from "../components/ErrorBanner";
import { LoadingProgress, SkippedNotice } from "../components/FolderReadStatus";
import { PageContainer } from "../components/PageContainer";
import { groupTakeaways } from "../quiz/takeaways";
import type { FolderQuestions } from "../sheets/folderQuestions";
import { useFolderQuestions } from "./useFolderQuestions";

function TakeawayList({ result }: { result: FolderQuestions }) {
  const groups = useMemo(
    () => groupTakeaways(result.sheets.flatMap((sheet) => sheet.questions)),
    [result],
  );
  const [openCategories, setOpenCategories] = useState<ReadonlySet<string>>(() => new Set());
  const allOpen = groups.length > 0 && groups.every((g) => openCategories.has(g.category));

  const setOpen = (category: string, isOpen: boolean) =>
    setOpenCategories((prev) => {
      const next = new Set(prev);
      if (isOpen) next.add(category);
      else next.delete(category);
      return next;
    });

  if (groups.length === 0) {
    if (result.sheets.length === 0) return null;
    return (
      <Text as="p">
        읽은 파일에 핵심 키워드가 없습니다. 시트의 '핵심 키워드' 열에 '조건 ➡️ 정답' 형태로
        한 줄에 하나씩 채우면 여기에 모아 보여줍니다.
      </Text>
    );
  }

  return (
    <VStack gap={3} width="100%" align="stretch">
      <div>
        <Button
          label={allOpen ? "모두 접기" : "모두 펼치기"}
          size="sm"
          variant="secondary"
          onClick={() => setOpenCategories(allOpen ? new Set() : new Set(groups.map((g) => g.category)))}
        />
      </div>
      {groups.map(({ category, points }) => (
        <Card key={category} padding={3}>
          <Collapsible
            trigger={`${category} (${points.length}개)`}
            isOpen={openCategories.has(category)}
            onOpenChange={(isOpen) => setOpen(category, isOpen)}
          >
            <VStack as="ul" gap={0} paddingBlockStart={3}>
              {points.map((point, index) => (
                <li key={index} className="list-none border-t border-[var(--color-border)] py-3">
                  <Text as="p" display="block">
                    {point}
                  </Text>
                </li>
              ))}
            </VStack>
          </Collapsible>
        </Card>
      ))}
    </VStack>
  );
}

export default function FolderTakeawaysPage() {
  const { folderId } = useParams<{ folderId: string }>();
  const navigate = useNavigate();
  const { state, retry, needsReconnect, headingRef, hasRetried } = useFolderQuestions(folderId);

  if (needsReconnect) return <DriveReconnectNotice autoFocus={hasRetried} />;

  const skipped = state.kind === "done" ? state.result.skipped : [];

  return (
    <PageContainer maxWidth="42rem" className="break-keep [overflow-wrap:anywhere]">
      <VStack gap={4} align="start">
        <Button label="뒤로 가기" variant="ghost" size="sm" onClick={() => navigate(-1)} />
        <Heading level={1} ref={headingRef} tabIndex={-1}>시험 정답 공식</Heading>
        {state.kind === "loading" && <LoadingProgress progress={state.progress} />}
        {state.kind === "error" && <ErrorBanner message={state.message} onRetry={retry} />}
        {state.kind === "done" && (
          <VStack gap={4} width="100%" align="stretch">
            {skipped.length > 0 && <SkippedNotice skipped={skipped} onRetry={retry} />}
            {state.result.sheets.length === 0 && skipped.length === 0 ? (
              <Text as="p">이 폴더에 Sheet 파일이 없습니다.</Text>
            ) : (
              <TakeawayList result={state.result} />
            )}
          </VStack>
        )}
      </VStack>
    </PageContainer>
  );
}
