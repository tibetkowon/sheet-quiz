import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { mockGoogleApis } from "./support/googleApiMock";

const SECOND_FILE = "실전 모의고사 2";

async function openAwsFolder(page: Page, sub?: string, secondFileName = SECOND_FILE) {
  await mockGoogleApis(page, sub, { secondFileName });
  await page.goto("/");
  await page.getByRole("button", { name: "Google Drive 연결" }).click();
  await page.getByRole("link", { name: "최상위 폴더 선택하러 가기" }).click();
  await page.getByText("자격증 문제은행").click();
  await page.getByRole("button", { name: "이 폴더를 문제은행 최상위 폴더로 선택" }).click();
  await page.getByText("AWS").click();
  await expect(page.getByText("실전 모의고사 1")).toBeVisible();
}

async function startRandom(page: Page) {
  await page.getByRole("button", { name: "랜덤 풀기" }).click();
  await expect(page).toHaveURL(/\/folders\/cert-1\/random$/);
  await expect(page.getByText("고른 시험의 문제 4개 · 안 푼 문제 4개")).toBeVisible();
  await page.getByRole("button", { name: "4문항 시작" }).click();
  await expect(page.getByText("문제 1 / 4")).toBeVisible();
}

test("두 파일을 섞어 풀고 결과의 출처를 본 뒤 틀린 문제를 다시 푼다", async ({ page }) => {
  await openAwsFolder(page);
  await startRandom(page);

  // 뽑히는 순서는 무작위라 문제 내용 대신 보기의 위치로 푼다. 첫 문제만 두 번째 보기(오답)를 고른다.
  await page.getByRole("radio").nth(1).check({ force: true });
  for (const n of [2, 3, 4]) {
    await page.getByRole("button", { name: "다음", exact: true }).click();
    await expect(page.getByText(`문제 ${n} / 4`)).toBeVisible();
    await page.getByRole("radio").first().check({ force: true });
  }
  await expect(page.getByText("저장됨")).toBeVisible();

  await page.getByRole("button", { name: "제출하기" }).click();
  await expect(page.getByText("제출하기 전에 확인하세요")).toBeVisible();
  await page.getByRole("button", { name: "제출하기" }).click();

  await expect(page.getByText("75%")).toBeVisible();
  await expect(page.getByText("3/4", { exact: true })).toBeVisible();

  // 한 번에 한 문제만 펼쳐지므로 문제마다 열어 출처를 모은다.
  const labels: string[] = [];
  for (const text of ["EC2란?", "S3란?", "VPC란?", "IAM이란?"]) {
    await page.getByText(text, { exact: true }).click();
    const source = page.getByText(/^출처: /);
    await expect(source).toHaveCount(1);
    labels.push((await source.textContent()) ?? "");
  }
  expect(labels).toEqual([
    "출처: 실전 모의고사 1 · 1번",
    "출처: 실전 모의고사 1 · 2번",
    `출처: ${SECOND_FILE} · 1번`,
    `출처: ${SECOND_FILE} · 2번`,
  ]);

  await page.getByRole("button", { name: "틀린 문제 다시 풀기 (1)" }).click();
  await expect(page).toHaveURL(/\/quiz\//);
  await expect(page.getByText("문제 1 / 1")).toBeVisible();
});

test("기기 A에서 시작한 랜덤 풀기를 기기 B에서 이어 푼다", async ({ browser }) => {
  const sub = `random-device-${Date.now()}`;
  const ctxA = await browser.newContext();
  const a = await ctxA.newPage();
  await openAwsFolder(a, sub);
  await startRandom(a);
  await a.getByRole("radio").first().check({ force: true });
  await a.getByRole("button", { name: "다음", exact: true }).click();
  await expect(a.getByText("문제 2 / 4")).toBeVisible();
  await expect(a.getByText("저장됨")).toBeVisible();

  const ctxB = await browser.newContext();
  const b = await ctxB.newPage();
  await mockGoogleApis(b, sub, { secondFileName: SECOND_FILE });
  await b.goto("/");
  await b.getByRole("button", { name: "Google Drive 연결" }).click();
  await expect(b).toHaveURL(/\/folders/);

  await expect(async () => {
    await b.goto("/history");
    await expect(b.getByText(/AWS · 랜덤 4문항/)).toBeVisible({ timeout: 2_000 });
    await b.getByRole("button", { name: /이어서 풀기/ }).click();
    await expect(b.getByText("문제 2 / 4")).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 20_000 });

  await ctxA.close();
  await ctxB.close();
});

test("375px에서 긴 파일 이름이 가로 스크롤을 만들지 않는다", async ({ page }) => {
  const longName = "아주긴시험파일이름".repeat(8);
  await page.setViewportSize({ width: 375, height: 667 });
  await openAwsFolder(page, undefined, longName);
  await page.getByRole("button", { name: "랜덤 풀기" }).click();
  await expect(page.getByText("고른 시험의 문제 4개 · 안 푼 문제 4개")).toBeVisible();

  const name = await page.getByText(longName, { exact: true }).boundingBox();
  expect(name).not.toBeNull();
  expect(name!.x + name!.width).toBeLessThanOrEqual(375 + 1);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(1);
});
