// e2e/quiz-flow.spec.ts
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { mockGoogleApis } from "./support/googleApiMock";

test("검증 통과 → 풀이 시작 → 답변 선택 → 다음 문제 → 새로고침 후 이어풀기", async ({ page }) => {
  await mockGoogleApis(page);
  await page.goto("/");

  await page.getByRole("button", { name: "Google Drive 연결" }).click();
  await page.getByRole("link", { name: "최상위 폴더 선택하러 가기" }).click();
  await page.getByText("자격증 문제은행").click();
  await page.getByRole("button", { name: "이 폴더를 문제은행 최상위 폴더로 선택" }).click();
  await page.getByText("AWS").click();
  await page.getByText("실전 모의고사 1").click();

  await expect(page.getByText("검증 완료")).toBeVisible();
  await page.getByRole("button", { name: "풀이 시작" }).click();

  await expect(page.getByText("문제 1 / 2")).toBeVisible();
  await page.getByText("가상서버").click();
  await page.getByRole("button", { name: "다음", exact: true }).click();
  await expect(page.getByText("문제 2 / 2")).toBeVisible();
  await expect(page.getByText("저장됨")).toBeVisible();

  // A raw reload on /quiz/:attemptId silently continues where autosave left off —
  // no resume prompt, since the attempt is loaded straight from Firestore by URL
  // (the restored Firebase session is awaited first).
  await page.reload();
  await expect(page.getByText("문제 2 / 2")).toBeVisible();

  // Re-entering through the Sheet browse → validate → 풀이 시작 flow a second time,
  // now that progress exists, routes through the actual resume-prompt screen.
  // The top-level folder was already saved to Firestore on the first pass (keyed by
  // googleUserId, which the mock keeps stable), so DriveBrowsePage skips straight to
  // the certification folder list instead of showing "최상위 폴더 선택하러 가기" again.
  // The logo goes straight to /folders while signed in, where the in-progress attempt
  // shows up as a badge on the Sheet row.
  await page.getByText("풀이장").click();
  await page.getByText("AWS").click();
  await expect(page.getByRole("listitem").filter({ hasText: "실전 모의고사 1" })).toContainText(
    "풀이 중 1",
  );
  await page.getByText("실전 모의고사 1").click();
  await expect(page.getByText("검증 완료")).toBeVisible();
  await page.getByRole("button", { name: "풀이 시작" }).click();

  await expect(page.getByText(/답변 완료/)).toBeVisible();
  await page.getByRole("button", { name: "이어서 풀기" }).click();
  await expect(page.getByText("문제 2 / 2")).toBeVisible();
});

async function startAwsQuiz(page: Page) {
  await mockGoogleApis(page);
  await page.goto("/");
  await page.getByRole("button", { name: "Google Drive 연결" }).click();
  await page.getByRole("link", { name: "최상위 폴더 선택하러 가기" }).click();
  await page.getByText("자격증 문제은행").click();
  await page.getByRole("button", { name: "이 폴더를 문제은행 최상위 폴더로 선택" }).click();
  await page.getByText("AWS").click();
  await page.getByText("실전 모의고사 1").click();
  await expect(page.getByText("검증 완료")).toBeVisible();
  await page.getByRole("button", { name: "풀이 시작" }).click();
  await expect(page.getByText("문제 1 / 2")).toBeVisible();
}

test("답 선택 → 정답 확인 → 해설 → 새로고침 후 유지 → 제출 점수 일치", async ({ page }) => {
  await startAwsQuiz(page);

  await expect(page.getByRole("button", { name: "정답 확인" })).toHaveAttribute(
    "aria-disabled",
    "true",
  );
  await page.getByText("저장소").click();
  await page.getByRole("button", { name: "정답 확인" }).click();

  await expect(page.getByText("내 선택: B")).toBeVisible();
  for (const title of ["해설", "오답 분석", "시험 정답 공식", "추가 학습 키워드"]) {
    await expect(page.getByRole("button", { name: title, exact: true })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
  }
  await expect(page.getByText("B가 오답인 이유")).toBeVisible();
  await expect(page.getByText("정답인 이유", { exact: true })).toBeVisible();
  await expect(page.getByText("가상 서버 ➡️ EC2")).toBeVisible();
  await expect(page.getByRole("link", { name: /EC2/ }).first()).toHaveAttribute(
    "href",
    /google\.com\/search\?q=EC2/,
  );
  await expect(page.getByText("저장됨")).toBeVisible();

  await page.reload();
  await expect(page.getByText("내 선택: B")).toBeVisible();
  await expect(page.getByRole("button", { name: "정답 확인" })).toHaveCount(0);

  await page.getByRole("button", { name: "다음", exact: true }).click();
  await expect(page.getByText("문제 2 / 2")).toBeVisible();
  await page.getByText("객체스토리지").click();
  await expect(page.getByText("저장됨")).toBeVisible();

  await page.getByRole("button", { name: "제출하기" }).click();
  await expect(page.getByText("제출하기 전에 확인하세요")).toBeVisible();
  await page.getByRole("button", { name: "제출하기" }).click();

  await expect(page.getByText("50%")).toBeVisible();
  await expect(page.getByText("1/2", { exact: true })).toBeVisible();
});
