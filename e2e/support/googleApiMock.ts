import { randomUUID } from "node:crypto";
import type { Page } from "@playwright/test";

interface MockTokenClientConfig {
  callback: (response: { access_token: string; expires_in: number }) => void;
}

// Emulator는 같은 sub(와 같은 email)를 같은 사용자로 묶으므로 병렬 테스트끼리 섞이지 않게 테스트마다 고유 sub·email을 쓴다.
export async function mockGoogleApis(
  page: Page,
  sub = `mock-user-${randomUUID()}`,
  // secondFileName을 주면 AWS 폴더에 두 번째 시험 파일(sheet-2)이 생긴다. 다른 spec은 영향이 없다.
  options: { extraKeyPoint?: string; secondFileName?: string } = {},
) {
  await page.addInitScript(() => {
    (window as unknown as { google: unknown }).google = {
      accounts: {
        oauth2: {
          initTokenClient: (config: MockTokenClientConfig) => ({
            requestAccessToken: () => {
              config.callback({ access_token: "mock-access-token", expires_in: 3600 });
            },
          }),
        },
      },
    };
  });

  await page.route("https://www.googleapis.com/oauth2/v3/userinfo", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ sub, email: `${sub}@example.com` }),
    }),
  );

  await page.route("https://www.googleapis.com/drive/v3/files*", (route) => {
    const url = route.request().url();
    const isRoot = url.includes("%27root%27+in+parents");
    const isSpreadsheetQuery = url.includes("google-apps.spreadsheet");

    if (isSpreadsheetQuery) {
      const files = url.includes("%27cert-1%27+in+parents")
        ? [
            { id: "sheet-1", name: "실전 모의고사 1", modifiedTime: "2026-09-01T00:00:00.000Z" },
            ...(options.secondFileName
              ? [{ id: "sheet-2", name: options.secondFileName, modifiedTime: "2026-09-02T00:00:00.000Z" }]
              : []),
          ]
        : [];
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ files }),
      });
      return;
    }

    const files = isRoot
      ? [{ id: "top-1", name: "자격증 문제은행", modifiedTime: "2026-09-01T00:00:00.000Z" }]
      : url.includes("%27top-1%27+in+parents")
        ? [
            { id: "cert-1", name: "AWS", modifiedTime: "2026-09-01T00:00:00.000Z" },
            { id: "cert-2", name: "SQLD", modifiedTime: "2026-08-01T00:00:00.000Z" },
          ]
        : [];
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ files }),
    });
  });

  await page.route("https://sheets.googleapis.com/v4/spreadsheets/sheet-1?*", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        sheets: [
          { properties: { sheetId: 1, title: "키워드" } },
          { properties: { sheetId: 0, title: "문제은행" } },
        ],
      }),
    }),
  );

  await page.route("https://sheets.googleapis.com/v4/spreadsheets/sheet-1/values/*", (route) => {
    const path = decodeURIComponent(new URL(route.request().url()).pathname);
    const values = path.endsWith("/values/'키워드'")
      ? [
          ["영역", "키워드", "설명"],
          ["컴퓨팅", "EC2", "가상 서버"],
          ["스토리지", "S3", "객체 스토리지"],
        ]
      : [
          [
            "번호",
            "분류",
            "난이도",
            "유형",
            "문제",
            "보기 A",
            "보기 B",
            "보기 C",
            "보기 D",
            "정답",
            "해설",
            "보기 B 해설",
            "핵심 키워드",
            "관련 주제",
            "참고 URL",
          ],
          [
            "1",
            "컴퓨팅",
            "MEDIUM",
            "SINGLE",
            "EC2란?",
            "가상서버",
            "저장소",
            "네트워크",
            "DB",
            "A",
            "문제 이해: EC2의 정의를 묻는다 ¶ 조건 분석: 서버를 빌려 쓴다는 문구에서 B, C, D가 탈락한다 ¶ 정답인 이유: EC2는 가상서버다 " +
              "가".repeat(60),
            "(저장소는 S3) EC2는 저장소가 아니다",
            "가상 서버 ➡️ EC2 ¶ 객체 저장 ➡️ S3" +
              (options.extraKeyPoint ? ` ¶ ${options.extraKeyPoint}` : ""),
            "EC2: 인스턴스 유형 ¶ Auto Scaling: 확장 정책",
            "https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/" +
              "very-long-path-segment-".repeat(8),
          ],
          [
            "2",
            "스토리지",
            "EASY",
            "SINGLE",
            "S3란?",
            "객체스토리지",
            "블록스토리지",
            "DB",
            "큐",
            "A",
            "해설2",
            "",
            "",
            "",
            "",
          ],
        ];
    return route.fulfill({ json: { values } });
  });

  if (options.secondFileName) {
    await page.route("https://sheets.googleapis.com/v4/spreadsheets/sheet-2?*", (route) =>
      route.fulfill({
        json: { sheets: [{ properties: { sheetId: 0, title: "문제은행" } }] },
      }),
    );
    await page.route("https://sheets.googleapis.com/v4/spreadsheets/sheet-2/values/*", (route) =>
      route.fulfill({
        json: {
          values: [
            ["번호", "분류", "난이도", "유형", "문제", "보기 A", "보기 B", "보기 C", "보기 D", "정답", "해설"],
            ["1", "네트워크", "EASY", "SINGLE", "VPC란?", "가상 네트워크", "저장소", "DB", "큐", "A", "해설3"],
            ["2", "보안", "EASY", "SINGLE", "IAM이란?", "접근 관리", "저장소", "DB", "큐", "A", "해설4"],
          ],
        },
      }),
    );
  }

  return sub;
}
