import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import { DriveApiError } from "../drive/driveApiError";
import * as driveClient from "../drive/driveClient";
import * as sheetsClient from "./sheetsClient";
import { SheetsApiError } from "./sheetsClient";
import { readFolderQuestions } from "./folderQuestions";

const HEADER = ["번호", "분류", "난이도", "유형", "문제", "보기 A", "보기 B", "보기 C", "보기 D", "정답", "해설", "핵심 키워드"];

function validRows(points = "가 ➡️ A"): string[][] {
  return [HEADER, ["1", "분류1", "EASY", "SINGLE", "문제?", "a", "b", "c", "d", "A", "해설", points]];
}

const file = (id: string) => ({ id, name: `파일 ${id}`, modifiedTime: "2026-01-01T00:00:00Z" });
const tab = (title: string, sheetId = 0) => ({ sheetId, title });

describe("readFolderQuestions", () => {
  let listFiles: MockInstance<typeof driveClient.listSheetFiles>;
  let listTabs: MockInstance<typeof sheetsClient.listSheetTabs>;
  let getValues: MockInstance<typeof sheetsClient.getSheetValues>;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(Math, "random").mockReturnValue(0);
    listFiles = vi.spyOn(driveClient, "listSheetFiles");
    listTabs = vi.spyOn(sheetsClient, "listSheetTabs");
    getValues = vi.spyOn(sheetsClient, "getSheetValues");
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("reads each file's question tab sequentially and validates with the tab context", async () => {
    listFiles.mockResolvedValue([file("a"), file("b")]);
    listTabs.mockResolvedValue([tab("키워드", 1), tab("문제은행", 7)]);
    getValues.mockResolvedValue(validRows());
    const onProgress = vi.fn();

    const result = await readFolderQuestions("tok", "folder", { onProgress });

    expect(listFiles).toHaveBeenCalledWith("tok", "folder");
    expect(getValues).toHaveBeenCalledWith("tok", "a", "문제은행");
    expect(result.skipped).toEqual([]);
    expect(result.sheets.map((s) => [s.file.id, s.tab.title])).toEqual([
      ["a", "문제은행"],
      ["b", "문제은행"],
    ]);
    expect(result.sheets[0].questions[0].id).toContain("a");
    expect(result.sheets[0].questions[0].keyPoints).toEqual(["가 ➡️ A"]);
    expect(onProgress.mock.calls.map(([p]) => [p.done, p.total, p.isWaiting])).toEqual([
      [0, 2, false],
      [1, 2, false],
      [2, 2, false],
    ]);
  });

  it("returns empty results for an empty folder", async () => {
    listFiles.mockResolvedValue([]);
    expect(await readFolderQuestions("tok", "folder")).toEqual({ sheets: [], skipped: [] });
  });

  it("reads every candidate tab when no tab is auto-selected", async () => {
    listFiles.mockResolvedValue([file("a")]);
    listTabs.mockResolvedValue([tab("1회", 1), tab("2회", 2)]);
    getValues.mockResolvedValue(validRows());

    const result = await readFolderQuestions("tok", "folder");

    expect(result.sheets.map((s) => s.tab.title)).toEqual(["1회", "2회"]);
  });

  it("skips a tab with an error issue whole and names the tab when others are kept", async () => {
    listFiles.mockResolvedValue([file("a")]);
    listTabs.mockResolvedValue([tab("1회", 1), tab("2회", 2)]);
    getValues
      .mockResolvedValueOnce(validRows())
      .mockResolvedValueOnce([HEADER, ["1", "", "EASY", "SINGLE", "", "a", "b", "c", "d", "A", "해설", ""]]);

    const result = await readFolderQuestions("tok", "folder");

    expect(result.sheets.map((s) => s.tab.title)).toEqual(["1회"]);
    expect(result.skipped).toHaveLength(1);
    expect(result.skipped[0].name).toBe("파일 a (2회)");
    expect(result.skipped[0].reason).not.toBe("");
  });

  it("uses only the file name when a single-tab file is skipped", async () => {
    listFiles.mockResolvedValue([file("a")]);
    listTabs.mockResolvedValue([tab("문제은행")]);
    getValues.mockResolvedValue([["엉뚱한", "헤더"]]);

    const result = await readFolderQuestions("tok", "folder");

    expect(result.sheets).toEqual([]);
    expect(result.skipped.map((s) => s.name)).toEqual(["파일 a"]);
  });

  it("keeps a valid tab with zero questions without a skipped entry", async () => {
    listFiles.mockResolvedValue([file("a")]);
    listTabs.mockResolvedValue([tab("문제은행")]);
    getValues.mockResolvedValue([HEADER]);

    const result = await readFolderQuestions("tok", "folder");

    expect(result.skipped).toEqual([]);
    expect(result.sheets[0].questions).toEqual([]);
  });

  it("skips a file with no question tab", async () => {
    listFiles.mockResolvedValue([file("a")]);
    listTabs.mockResolvedValue([tab("키워드")]);

    const result = await readFolderQuestions("tok", "folder");

    expect(result.skipped).toEqual([{ name: "파일 a", reason: "문제 탭을 찾지 못했습니다." }]);
    expect(getValues).not.toHaveBeenCalled();
  });

  it("skips a file that fails to read and continues with the rest", async () => {
    listFiles.mockResolvedValue([file("a"), file("b")]);
    listTabs.mockRejectedValueOnce(new SheetsApiError(403, "x")).mockResolvedValue([tab("문제은행")]);
    getValues.mockResolvedValue(validRows());

    const result = await readFolderQuestions("tok", "folder");

    expect(result.skipped).toEqual([{ name: "파일 a", reason: "파일을 읽지 못했습니다." }]);
    expect(result.sheets.map((s) => s.file.id)).toEqual(["b"]);
  });

  it("rethrows a 401 from Sheets immediately", async () => {
    listFiles.mockResolvedValue([file("a"), file("b")]);
    listTabs.mockResolvedValue([tab("문제은행")]);
    getValues.mockRejectedValue(new SheetsApiError(401, "expired"));

    await expect(readFolderQuestions("tok", "folder")).rejects.toMatchObject({ status: 401 });
    expect(listTabs).toHaveBeenCalledTimes(1);
  });

  it("rethrows a Drive failure from listing files", async () => {
    listFiles.mockRejectedValue(new DriveApiError(401, "expired"));
    await expect(readFolderQuestions("tok", "folder")).rejects.toMatchObject({ status: 401 });
  });

  it("backs off on 429 and then succeeds", async () => {
    listFiles.mockResolvedValue([file("a")]);
    listTabs.mockRejectedValueOnce(new SheetsApiError(429, "q")).mockResolvedValue([tab("문제은행")]);
    getValues.mockResolvedValue(validRows());
    const onProgress = vi.fn();

    const promise = readFolderQuestions("tok", "folder", { onProgress });
    await vi.advanceTimersByTimeAsync(0);
    expect(listTabs).toHaveBeenCalledTimes(1);
    expect(onProgress).toHaveBeenCalledWith({ done: 0, total: 1, isWaiting: true });
    await vi.advanceTimersByTimeAsync(999);
    expect(listTabs).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    const result = await promise;

    expect(listTabs).toHaveBeenCalledTimes(2);
    expect(result.sheets).toHaveLength(1);
    expect(onProgress).toHaveBeenLastCalledWith({ done: 1, total: 1, isWaiting: false });
  });

  it("gives up after waits of 1,2,4,8,16,32 seconds and skips this and the remaining files", async () => {
    listFiles.mockResolvedValue([file("a"), file("b"), file("c")]);
    listTabs.mockResolvedValueOnce([tab("문제은행")]);
    getValues.mockResolvedValueOnce(validRows());
    listTabs.mockRejectedValue(new SheetsApiError(429, "q"));

    const promise = readFolderQuestions("tok", "folder");
    await vi.advanceTimersByTimeAsync(63_000);
    const result = await promise;

    expect(listTabs).toHaveBeenCalledTimes(1 + 7);
    expect(result.sheets.map((s) => s.file.id)).toEqual(["a"]);
    expect(result.skipped.map((s) => s.name)).toEqual(["파일 b", "파일 c"]);
    expect(result.skipped[0].reason).toContain("요청 한도");
    expect(vi.getTimerCount()).toBe(0);
  });

  it("stops requests and clears timers when aborted during a backoff wait", async () => {
    listFiles.mockResolvedValue([file("a"), file("b")]);
    listTabs.mockRejectedValue(new SheetsApiError(429, "q"));
    const controller = new AbortController();

    const promise = readFolderQuestions("tok", "folder", { signal: controller.signal });
    const assertion = expect(promise).rejects.toMatchObject({ name: "AbortError" });
    await vi.advanceTimersByTimeAsync(0);
    controller.abort();
    await assertion;

    expect(vi.getTimerCount()).toBe(0);
    await vi.advanceTimersByTimeAsync(120_000);
    expect(listTabs).toHaveBeenCalledTimes(1);
  });

  it("does not call the API when already aborted", async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(
      readFolderQuestions("tok", "folder", { signal: controller.signal }),
    ).rejects.toMatchObject({ name: "AbortError" });
    expect(listFiles).not.toHaveBeenCalled();
  });

  it("stops between files when aborted", async () => {
    listFiles.mockResolvedValue([file("a"), file("b")]);
    const controller = new AbortController();
    listTabs.mockImplementation(async () => {
      controller.abort();
      return [tab("문제은행")];
    });
    getValues.mockResolvedValue(validRows());

    await expect(
      readFolderQuestions("tok", "folder", { signal: controller.signal }),
    ).rejects.toMatchObject({ name: "AbortError" });
    expect(listTabs).toHaveBeenCalledTimes(1);
    expect(getValues).not.toHaveBeenCalled();
  });
});
