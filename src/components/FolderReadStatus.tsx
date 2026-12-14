import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import type { FolderQuestions, FolderReadProgress } from "../sheets/folderQuestions";
import { ProgressBar } from "./ProgressBar";

export function LoadingProgress({ progress }: { progress: FolderReadProgress | null }) {
  const percent = progress && progress.total > 0 ? (progress.done / progress.total) * 100 : 0;
  return (
    <VStack gap={3} align="start" width="100%">
      <ProgressBar percent={percent} label="파일 읽기 진행률" />
      {/* 안내문은 이 한 영역에서만 읽어 준다. */}
      <div role="status" aria-live="polite">
        <Text as="p" display="block">
          {progress ? `${progress.done}/${progress.total}개 파일 읽는 중` : "폴더를 확인하는 중"}
        </Text>
        {progress?.isWaiting && (
          <Text as="p" display="block" color="secondary">
            Google 요청 한도 때문에 잠시 기다리는 중입니다. 곧 이어서 읽습니다.
          </Text>
        )}
      </div>
    </VStack>
  );
}

export function SkippedNotice({
  skipped,
  onRetry,
}: {
  skipped: FolderQuestions["skipped"];
  onRetry: () => void;
}) {
  return (
    <Card padding={3}>
      <VStack gap={2} align="stretch">
        <Text weight="semibold" as="p" display="block">
          {`${skipped.length}개 파일을 제외했습니다`}
        </Text>
        <VStack as="ul" gap={1}>
          {skipped.map(({ name, reason }, index) => (
            <li key={index} className="list-none">
              <Text as="span">{`${name}: ${reason}`}</Text>
            </li>
          ))}
        </VStack>
        <div>
          <Button label="다시 읽기" size="sm" onClick={onRetry} />
        </div>
      </VStack>
    </Card>
  );
}
