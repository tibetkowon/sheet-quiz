// e2e/results-flow.spec.ts
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { mockGoogleApis } from "./support/googleApiMock";

test("문제풀이 → 제출 확인 → 제출 → 결과 확인", async ({ page }) => {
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
  await page.getByText("객체스토리지").click();
  await expect(page.getByText("저장됨")).toBeVisible();

  await page.getByRole("button", { name: "제출하기" }).click();
  await expect(page.getByText("제출하기 전에 확인하세요")).toBeVisible();
  await page.getByRole("button", { name: "제출하기" }).click();

  await expect(page.getByText("100%")).toBeVisible();
  await expect(page.getByText("2/2")).toBeVisible();
});

async function openSheetAndStart(page: Page) {
  await page.getByText("AWS").click();
  await page.getByText("실전 모의고사 1").click();
  await expect(page.getByText("검증 완료")).toBeVisible();
  await page.getByRole("button", { name: "풀이 시작" }).click();
}

async function connectAndStart(page: Page) {
  await mockGoogleApis(page);
  await page.goto("/");
  await page.getByRole("button", { name: "Google Drive 연결" }).click();
  await page.getByRole("link", { name: "최상위 폴더 선택하러 가기" }).click();
  await page.getByText("자격증 문제은행").click();
  await page.getByRole("button", { name: "이 폴더를 문제은행 최상위 폴더로 선택" }).click();
  await openSheetAndStart(page);
  await expect(page.getByText("문제 1 / 2")).toBeVisible();
}

// 1번은 firstPick, 2번은 secondPick을 골라 제출한다.
async function answerAndSubmit(page: Page, firstPick: string, secondPick: string) {
  await page.getByText(firstPick).click();
  await page.getByRole("button", { name: "다음", exact: true }).click();
  await expect(page.getByText("문제 2 / 2")).toBeVisible();
  await page.getByText(secondPick).click();
  await expect(page.getByText("저장됨")).toBeVisible();
  // 375px에서 emulator 경고 배너가 하단 버튼을 가린다.
  await page.evaluate(() => document.querySelector(".firebase-emulator-warning")?.remove());
  await page.getByRole("button", { name: "제출하기" }).click();
  await page.getByRole("button", { name: "제출하기" }).click();
}

test("1문제 오답 → 제출 → 틀린 문제 다시 풀기 → 제출 → 원본 점수 유지", async ({ page }) => {
  await connectAndStart(page);
  await answerAndSubmit(page, "저장소", "객체스토리지");
  await expect(page.getByText("50%")).toBeVisible();

  await page.getByRole("button", { name: "틀린 문제 다시 풀기 (1)" }).click();
  await expect(page.getByText("문제 1 / 1")).toBeVisible();
  await page.getByText("가상서버").click();
  await expect(page.getByText("저장됨")).toBeVisible();
  await page.getByRole("button", { name: "제출하기" }).click();
  await page.getByRole("button", { name: "제출하기" }).click();

  await expect(page.getByText("100%")).toBeVisible();
  await expect(page.getByText(/오답 다시 풀기 1문항/)).toBeVisible();
  await expect(page.getByRole("heading", { name: "회차 비교" })).toHaveCount(0);

  await page.getByRole("link", { name: "원본 결과 보기" }).click();
  await expect(page.getByText("50%")).toBeVisible();
  await expect(page.getByText("1/2", { exact: true })).toBeVisible();
});

test("시트 재진입 → 새 회차 → 제출 → 두 회차 점수 표시 (375px에서 잘리지 않음)", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await connectAndStart(page);
  await answerAndSubmit(page, "가상서버", "객체스토리지");
  await expect(page.getByText("100%")).toBeVisible();

  await page.getByText("풀이장").click();
  await openSheetAndStart(page);
  await page.getByRole("button", { name: "새 회차로 풀기" }).click();
  await expect(page.getByText("문제 1 / 2")).toBeVisible();
  await answerAndSubmit(page, "저장소", "객체스토리지");

  await expect(page.getByText("50%").first()).toBeVisible();
  const comparison = page.getByRole("heading", { name: "회차 비교" });
  await expect(comparison).toBeVisible();
  const first = page.getByText(/^1회차 · \d{4}-\d{2}-\d{2} · 100% \(2\/2\)$/);
  const second = page.getByText(/^2회차 · \d{4}-\d{2}-\d{2} · 50% \(1\/2\)$/);
  await expect(first).toBeVisible();
  await expect(second).toBeVisible();
  await expect(page.getByRole("link", { name: "1회차 결과 보기" })).toBeVisible();

  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(1);
  const viewport = page.viewportSize()!;
  for (const row of [first, second, page.getByRole("link", { name: "1회차 결과 보기" })]) {
    const box = await row.boundingBox();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(viewport.width);
  }
});
