<!-- Generated: 2026-12-15 | Files scanned: 81 | Token estimate: ~450 -->
# Data

## Firestore (rules: 본인 users/{uid}/** 만 읽기·쓰기)
```
users/{uid}/attempts/{attemptId}   StudyAttempt
users/{uid}/topFolder/{googleUserId}  TopFolderSelection
```

## StudyAttempt (src/types/studyAttempt.ts)
id, googleUserId, spreadsheetId, spreadsheetName, sheetTabId, sheetTabName,
parentFolderId, certificationFolderName, questionSetFingerprint, sourceModifiedTime,
lastViewedIndex, startedAt, updatedAt, submittedAt?, progress[], result?,
questionSnapshot?, retryOf?

- 랜덤 풀기: spreadsheetId = sheetTabId = `random:폴더ID`, 문제에 `sourceLabel`
- 오답 다시 풀기: `retryOf` = 원본 ID, 회차에 세지 않음
- QuestionProgress: selectedAnswers, status(UNSEEN/ANSWERED/SKIPPED), reviewMarked, checkedAt?
- 쓰기 규칙: `shouldWriteAttempt`가 제출본을 미제출본으로 덮지 않음
- 크기: JSON 900KB 초과 시 `saveAttempt`가 거부

## Google Sheet 입력 (spec §8)
문제 탭: 분류, 난이도, 유형, 문제, 보기 A~F, 정답, 해설, 보기별 해설, 핵심 키워드,
관련 주제, 참고 URL, 상태 등(한글/영어 헤더). `키워드` 탭: 영역, 키워드, 설명.
`¶`는 줄바꿈. fingerprint는 번호·본문·상황·보기·정답만 본다(해설 변경은 같은 기록).

## Local
- sessionStorage: Drive access token
- localStorage: 테마, 옛 기록 이전 완료 표시
- IndexedDB `sheet-quiz`: 옛 기록(이전 전용)
