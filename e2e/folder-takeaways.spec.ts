import { expect, test } from "@playwright/test";
import { mockGoogleApis } from "./support/googleApiMock";

const LONG_POINT = `긴 조건 ➡️ ${"VeryLongAnswerWithoutSpaces".repeat(8)}`;

test.beforeEach(async ({ page }) => {
  await mockGoogleApis(page, undefined, { extraKeyPoint: LONG_POINT });
  await page.goto("/");
  await page.getByRole("button", { name: "Google Drive 연결" }).click();
  await page.getByRole("link", { name: "최상위 폴더 선택하러 가기" }).click();
  await page.getByText("자격증 문제은행").click();
  await page.getByRole("button", { name: "이 폴더를 문제은행 최상위 폴더로 선택" }).click();
  await page.getByText("AWS").click();
  await expect(page.getByText("실전 모의고사 1")).toBeVisible();
});

test("폴더의 시험 정답 공식을 접힌 채로 열고 펼친 뒤 폴더로 돌아온다", async ({ page }) => {
  await page.getByRole("button", { name: "시험 정답 공식" }).click();

  await expect(page).toHaveURL(/\/folders\/cert-1\/takeaways$/);
  await expect(page.getByRole("heading", { name: "시험 정답 공식" })).toBeVisible();
  const category = page.getByRole("button", { name: "컴퓨팅 (3개)" });
  await expect(category).toHaveAttribute("aria-expanded", "false");

  await page.getByRole("button", { name: "모두 펼치기" }).click();
  await expect(category).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByText("가상 서버 ➡️ EC2")).toBeVisible();
  await expect(page.getByText("객체 저장 ➡️ S3")).toBeVisible();
  await expect(page.getByRole("button", { name: "모두 접기" })).toBeVisible();

  await page.getByRole("button", { name: "뒤로 가기" }).click();
  await expect(page).toHaveURL(/\/folders\/cert-1$/);
  await expect(page.getByRole("navigation", { name: "현재 위치" })).toContainText("자격증 문제은행");
  await expect(page.getByRole("navigation", { name: "현재 위치" })).toContainText("AWS");
  await expect(page.getByText("실전 모의고사 1")).toBeVisible();
});

test("375px에서 긴 공식이 카드 안에서 줄바꿈된다", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await page.getByRole("button", { name: "시험 정답 공식" }).click();
  await page.getByRole("button", { name: "모두 펼치기" }).click();

  const point = page.getByText(LONG_POINT);
  await expect(point).toBeVisible();
  const trigger = await page.getByRole("button", { name: "컴퓨팅 (3개)" }).boundingBox();
  const text = await point.boundingBox();
  expect(trigger).not.toBeNull();
  expect(text).not.toBeNull();
  expect(text!.x).toBeGreaterThanOrEqual(trigger!.x - 1);
  expect(text!.x + text!.width).toBeLessThanOrEqual(trigger!.x + trigger!.width + 1);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(1);
});
