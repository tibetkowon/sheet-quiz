# 해설 구조화 · 즉시 채점 · 회독 · 모아보기 · 랜덤 풀기 Plan

**상태:** Gate 1 승인(2026-12-14). Phase A 머지(#11), Phase B 머지(#12), Phase C 머지(#13). Phase D 머지(#14). 파일 생성 프롬프트의 실제 결과와 배포 화면은 사용자가 확인함(2026-12-15). 완료
**Goal:** 문제를 풀면서 바로 채점하고 구조화된 해설을 본다. 틀린 문제만 다시 풀 수 있고, 회차별 점수와 답이 남는다. 시험 정답 공식을 모아 보고, 같은 폴더의 여러 파일을 섞어 풀 수 있다.
**Spec:** `docs/superpowers/specs/2026-09-03-sheet-quiz-architecture-design.md`
**Tier:** large. PR 4개를 A → B → C → D 순서로 머지한다.
**배경:** hapjeongner.com과 비교해 나온 개선이다. 초안은 ECC `planner`가 쓰고, `dev-team`(PM·아키텍트·개발·QA) 점검을 반영했다.

**사용 방식(사용자 확인, 2026-12-14):** 모의고사 하나가 스프레드시트 파일 하나다. 탭을 나눠 쓴 적이 없다. 자격증별로 폴더를 나누면(지금은 폴더를 나누지 않았고, 나누는 방법을 안내함) 모아보기와 랜덤 풀기는 폴더 단위로 한다. 탭을 여러 개 쓰는 파일도 계속 동작해야 한다.

새 의존성, AI 호출, Firestore rules 변경은 없다.

## 1. 코드에서 확인한 사실

| 사실 | 위치 | 영향 |
|---|---|---|
| fingerprint는 번호·본문·상황·보기·정답만 본다 | `src/sheets/fingerprint.ts` | 해설만 고치면 기존 기록에 옛 해설이 계속 보인다 |
| `keyPoints`, `relatedTopics`, `sourceUrl`은 파싱만 하고 화면에 쓰지 않는다 | `src/sheets/validateQuestions.ts` | 표시만 추가하면 된다 |
| 핵심 키워드는 쉼표로만 나눈다 | 같은 파일 | `A ➡️ DynamoDB, EFS, S3`가 조각난다 |
| `markHeld`는 고른 답을 비운다 | `src/quiz/attemptActions.ts` | 확인한 문제에서 '나중에 풀기'도 막아야 한다 |
| `startQuiz`는 고정 ID 하나만 조회한다 | `src/pages/SheetValidationPage.tsx` | 2회차가 진행 중이어도 찾지 못한다 |
| `QuizProvider`는 열기만 해도 자동 저장하고, `shouldWriteAttempt`는 제출본 저장을 허용한다 | `src/quiz/QuizContext.tsx`, `src/storage/attemptRepo.ts` | 제출본은 Provider를 띄우기 전에 결과로 보내야 한다 |
| '처음부터 다시 풀기'는 제출본의 점수와 답을 덮어쓴다 | `src/pages/ResumeSelectPage.tsx` | 회차마다 새 문서가 필요하다 |
| JSON이 900KB를 넘으면 저장을 거부한다 | `src/storage/attemptRepo.ts` | 해설을 늘리면 탭당 문항 수를 줄여야 한다 |
| 기록 화면, Markdown 제목, 내려받는 파일 이름은 스프레드시트 파일 이름 없이 탭 이름을 쓴다 | `HistoryPage.tsx`, `src/quiz/export.ts`, `ResultsPage.tsx` | 파일마다 탭이 하나면 여러 시험이 `AWS · 시트1`로 똑같이 보인다(Task B5) |
| Astryx `Link`는 `javascript:` 등을 막고 `isExternalLink`가 새 탭과 `rel`을 처리한다 | `pnpm exec astryx component Link` | 별도 URL 모듈을 만들지 않는다 |

**미확인:** 실제 시트의 문서 크기, 새 프롬프트로 만든 결과를 붙여넣었을 때의 동작(Task A5). 테스트와 빌드는 계획 단계에서 실행하지 않았다.

## 2. 핵심 결정

| # | 결정 | 버린 대안과 이유 |
|---|---|---|
| 1 | 정답을 확인한 문제는 그 회차에서 답을 잠근다. 선택과 '나중에 풀기'를 막고 '다시 볼 문제' 표시만 허용한다 | 변경 허용: 정답을 보고 고친 답이 점수에 들어간다 |
| 2 | '해설 보기'를 '정답 확인'으로 바꾼다. 확인 전에는 해설을 DOM에 만들지 않는다 | 보기별 해설만 숨기기: '정답인 이유' 문단이 정답을 드러낸다 |
| 3 | '정답 확인'은 보기 바로 아래에 둔다. 필요한 개수를 골라야 활성화된다 | 하단 바 6번째 버튼: 모바일 본문을 더 가린다 |
| 4 | 확인하지 않고 끝까지 풀어 제출하는 기존 모의고사 흐름은 그대로 둔다. 모드 선택은 만들지 않는다 | 학습/시험 모드 설정: 버튼을 안 누르면 되므로 필요 없다 |
| 5 | '풀이 시작' 때 기존 기록의 해설 필드만 문제 ID로 갱신한다. 실패하면 기존 해설로 계속 푼다 | fingerprint에 해설 포함: 오타만 고쳐도 진행 기록이 끊긴다 |
| 6 | 새 회차는 새 문서다. 1회차는 기존 ID, 이후는 `기존 ID:시작시각(ms)` | 문서 안 회차 배열: 900KB에 걸린다. `:r2` 순번: 두 기기가 같은 번호를 만들 수 있다 |
| 7 | 회차 번호는 저장하지 않는다. 제출한 전체 풀이를 `submittedAt` 순으로 세고, 진행 중인 것은 `다음 번호 + 진행 중`으로 쓴다 | 시작 순: 중도 포기도 회독이 된다 |
| 8 | 오답 다시 풀기는 `retryOf`로 구분하고 회차에서 뺀다. 미응답도 포함한다(spec §10에서 오답 처리) | 회차에 포함: 5문항 100%와 50문항 70%가 나란히 비교된다 |
| 9 | 제출본은 읽기 전용이다. 예외는 결정 5의 해설 필드 갱신뿐이며 답과 점수는 바뀌지 않는다 | 제출본 갱신 금지: 새 회차와 결과 화면에 옛 해설이 남는다 |

**팀 점검에서 갈린 점**
- 아키텍트와 QA는 제출본의 해설도 갱신하지 말자고 했다. 해설은 점수에 영향이 없고, 막으면 보강한 해설을 다시 볼 수 없어 결정 9로 정했다.
- 초안은 C와 D를 조건부로 뒀다. PM·개발·QA가 요구 누락이라고 지적해 확정 범위로 바꾸고 순서만 뒤로 뒀다.

## 3. 데이터 모델

```ts
// src/types/progress.ts (A)
checkedAt?: string; // '정답 확인'을 누른 시각. 있으면 이 회차에서 답을 바꿀 수 없다.

// src/types/studyAttempt.ts (B)
retryOf?: string; // 오답 다시 풀기의 원본 attempt id. 없으면 전체 풀이.
```

둘 다 optional이라 기존 문서는 마이그레이션 없이 읽힌다.

**고칠 spec 절:** §7(새 필드), §8.1(해설 양식, 키워드 구분), §9(탭당 문항 수, 회차별 문서, 제출본 읽기 전용), §10(즉시 채점과 잠금), §6(`attemptId` 형식), §6(C), §6·§7(D).

---

## 4. Phase A: 해설 구조화 + 즉시 채점 (PR 1)

### 해설 화면 순서

1. 정답/오답/미응답, 정답과 내 선택
2. 보기 목록(정답·선택함을 글자로도 표시)
3. **해설**: `문제 이해`, `조건 분석`, `정답인 이유`를 각각 소제목으로 표시
4. **오답 분석**: 오답 보기마다 `B가 오답인 이유`와 설명
5. **시험 정답 공식**: `조건 ➡️ 정답` 번호 목록(`keyPoints`)
6. **추가 학습 키워드**: 키워드와 한 줄 설명(`relatedTopics`), 직접 채운 `sourceUrl`

3~6은 제목이 뚜렷한 별도 구역이다. 접을 수 있고 기본은 모두 펼친다(사용자 요청: 합정너처럼 구역 구분).

- 해설에서 `문제 이해:`, `조건 분석:`, `정답인 이유:`로 시작하는 줄만 소제목으로 바꾼다. 없는 옛 해설은 본문 그대로 보여준다.
- 정답 보기에 쓴 해설은 오답 분석이 아니라 해설 구역 끝에 보여준다. 기존 시트의 내용이 사라지지 않게 하려는 것이다.
- 추가 학습 키워드는 `키워드: 설명`으로 쓰고, 키워드에 Google 검색 링크를 건다. AI가 만든 주소를 쓰지 않으므로 없는 페이지로 가지 않는다. 검색어는 `encodeURIComponent`로 넣는다.

내용이 없는 구역은 제목도 그리지 않는다.

### Task A1: 핵심 키워드 구분 규칙

**Files:** `src/sheets/validateQuestions.ts`(+test)

먼저 해설, 보기별 해설, 핵심 키워드, 관련 주제의 `¶`를 줄바꿈으로 바꾼다(이유는 Task A5). 그다음 셀에 줄바꿈이나 `➡`가 있으면 줄바꿈으로만, 둘 다 없으면 쉼표로 나눈다. `➡` 조건은 공식이 한 줄뿐일 때 조각나지 않게 하려는 것이다.

- [ ] RED: `"가 ¶ 나"` 해설 → `"가\n나"` / `¶`로 나눈 공식 두 개 → 2개
- [ ] RED: `"EC2, S3"` → 2개 / 공식 두 줄 → 2개(쉼표 유지) / 공식 한 줄 → 1개 / `\r\n`·빈 줄·공백 정리 / 빈 셀 → `undefined` / 관련 주제도 같은 규칙
- [ ] GREEN: 중복된 split 두 곳을 파일 안 `splitList` 하나로 합친다.

### Task A2: 공용 해설 컴포넌트

**Files:** `src/components/QuestionReview.tsx`(신규, +test), `src/pages/ResultsPage.tsx`(+test)

`QuestionReview({ question, grade })`는 기존 `gradeQuestion` 결과를 받는다.

- [ ] RED: 소제목 세 개 인식, 일부만 있거나 없는 해설은 원문 유지 / 오답 분석에 정답 보기 없음 / 정답 보기 해설은 해설 구역에 표시 / 키워드의 설명 유무와 특수문자 검색어 / 구역별 접기와 기본 펼침
- [ ] RED: 위 구역 순서 / 선택 필드가 없는 옛 문제에 빈 제목 없음 / 해설에 `whitespace-pre-line` / 복수 정답에서 맞은 선택·틀린 선택·놓친 정답 구분
- [ ] RED: `http(s)://`로 시작하는 `sourceUrl`만 `Link isExternalLink`로, 나머지는 글자로 표시
- [ ] GREEN: `ResultsPage`의 펼친 내용을 교체한다. 접힌 문제를 DOM에 두지 않는 조건은 유지한다.

### Task A3: 정답 확인과 답 잠금

**Files:** `src/types/progress.ts`, `src/quiz/attemptActions.ts`, `src/quiz/QuizContext.tsx`, `src/pages/QuizPage.tsx`(각 +test)

- [ ] RED(액션): `checkAnswer`가 `checkedAt` 기록 / 답이 없거나 이미 확인했으면 같은 객체 반환 / 확인 후 단일 선택·복수 토글·보류는 변화 없음 / '다시 볼 문제'는 동작 / `restartAttempt`는 `checkedAt`을 지우고 `startedAt`을 새로 기록
- [ ] RED(화면): 확인 전 DOM에 정답·해설·시험 정답 공식 없음 / 필요한 개수를 고르기 전 `aria-disabled="true"` / 확인하면 보기 입력이 `QuestionReview`로 바뀜 / 다른 문제를 다녀오거나 다시 열어도 유지 / 확인한 문제의 '나중에 풀기'는 `aria-disabled="true"` / 확인 없이 제출 가능 / 하단 버튼은 5개 그대로
- [ ] GREEN: 잠금은 `attemptActions`에 둔다. 저장은 기존 자동 저장을 쓴다. `showExplanation` 상태와 effect를 지우고 기존 '해설 보기' 테스트를 교체한다.
- [ ] 확인하면 누른 버튼이 사라지므로 포커스를 결과 영역(`tabIndex={-1}`)으로 옮긴다. 이미 확인한 문제로 이동할 때는 옮기지 않는다.

문제 목록(번호판)의 색은 바꾸지 않는다. 지금은 답변·보류·다시 볼 문제 상태를 뜻해 정답/오답 색과 섞이면 헷갈린다.

### Task A4: 기존 기록의 해설 갱신

**Files:** `src/quiz/attemptActions.ts`, `src/pages/SheetValidationPage.tsx`(각 +test)

`refreshExplanations(attempt, questions)`는 문제 ID가 같은 항목의 해설, 보기별 해설, `keyPoints`, `relatedTopics`, `sourceUrl`만 바꾼다.

- [ ] RED(함수): 답·확인 상태·결과·`updatedAt`·문제 순서 유지 / 보기 key로 맞춤 / 시트에서 지운 값은 지움 / 바뀐 것이 없으면 같은 객체 반환
- [ ] RED(화면): '풀이 시작'을 누르면 같은 기록에 새 해설 저장 / 900KB 초과 등으로 저장이 실패해도 기존 기록으로 이동
- [ ] GREEN: `startQuiz`의 `existing` 분기에서 이동 전에 호출한다.

**한계:** 새 해설은 폴더 → 시트 → '풀이 시작'을 거쳐야 보인다. 결과 화면은 시트를 다시 읽지 않는다.

### Task A5: 문제 생성 프롬프트와 시트 양식

**Files:** `docs/ai-question-generation-prompt.md`, `README.md`, spec §8.1·§9

**시트의 열은 바뀌지 않는다.** 기존 시트도 그대로 열리고, 비어 있는 항목은 화면에서 구역째 숨긴다. 바뀌는 것은 `해설`, `보기별 해설`, `핵심 키워드`, `관련 주제` 칸에 쓰는 방식이다.

프롬프트 결과는 채팅 화면에서 드래그해 시트에 붙여넣는다. 셀 안에 실제 줄바꿈이 있으면 행이 갈라질 수 있어, AI는 줄바꿈 자리에 `¶`를 쓰고 앱이 줄바꿈으로 바꿔 보여준다. 직접 입력할 때는 셀 안 줄바꿈을 써도 된다.

| 프롬프트 항목 | 지금 | 바꿀 내용 |
|---|---|---|
| 줄바꿈 | 모든 칸에서 금지 | 실제 줄바꿈은 계속 금지. `해설`과 `핵심 키워드`·`관련 주제`에서만 구분에 ` ¶ `를 쓴다 |
| 해설 | 정답의 근거 | `문제 이해: … ¶ 조건 분석: … ¶ 정답인 이유: …` 세 문단. 조건 분석은 지문 문구를 인용하고 탈락하는 보기를 적는다 |
| 보기별 해설 | "가능하면" | **오답 보기는 모두** 채운다. `(핵심 한마디) 설명`으로 쓴다. 정답 보기는 `정답인 이유`와 겹치므로 비운다 |
| 핵심 키워드 | 쉼표로 나눈 단어 | `조건 ➡️ 정답` 1~3개를 ` ¶ `로 나눈다 |
| 관련 주제 | 쉼표로 나눈 단어 | `키워드: 확인할 점` 1~3개를 ` ¶ `로 나눈다 |
| 글자 수 | 해설 300자, 키워드+주제 100자 | 해설 600자, 키워드+주제 200자 |
| 한 파일(문제 탭 하나) | 150문항 이하 | 100문항 이하. 더 만들 때는 새 탭이 아니라 새 파일을 만들도록 안내를 바꾼다 |
| 한 번에 생성 | 150문항 이하 | 20문항 권장. 해설이 길어져 응답이 중간에 잘리기 쉽다 |
| 이어 붙이기 | 시작 번호만 바꿈 | 두 번째부터는 결과의 헤더 행을 빼고 붙인다고 안내 |
| 참고 URL | 출력하지 않음 | 그대로. AI가 없는 주소를 지어낼 수 있어 직접 채운 경우에만 표시한다 |

- [ ] 위 표대로 프롬프트와 사용법을 고치고, 프롬프트 안에 완성된 예시 1행을 넣는다.
- [ ] 예시 행을 테스트 데이터로 써서 `parseQuestions` → `validateQuestions`를 오류 없이 통과하고 세 문단, 공식 개수가 맞는지 확인한다.
- [ ] 글자 수 상한을 꽉 채운 100문항 JSON의 크기를 테스트로 재서 상한을 확정한다(문항당 약 7.2KB 추정, 한도 900KB). 이미 만든 150문항 탭은 실제 크기가 한도 이하면 그대로 쓴다.
- [ ] 기존 시트의 해설을 새 양식으로 보강하는 짧은 프롬프트를 추가한다. 번호, 본문, 보기, 정답은 바꾸지 않게 한다(바꾸면 fingerprint가 달라져 새 기록이 된다).
- [ ] 새 프롬프트로 만든 실제 결과 1회분을 시트에 붙여넣어 확인한다.

`키워드` 탭 프롬프트는 바꾸지 않는다. 새 프롬프트는 Phase A가 배포된 뒤에 쓴다. 그 전에는 앱이 `¶`를 글자 그대로 보여준다.

### Task A6: e2e

**Files:** `e2e/support/googleApiMock.ts`, `e2e/quiz-flow.spec.ts`, `e2e/mobile-overflow.spec.ts`

- [ ] 답 선택 → 정답 확인 → 해설 → 새로고침 후 유지 → 제출 점수 일치
- [ ] 375px에서 긴 해설과 긴 URL에도 가로 스크롤 없음

**확인할 화면:** `/quiz/:attemptId`, `/results/:attemptId`
**리뷰어:** `typescript-reviewer`, `react-reviewer`, `a11y-architect`, `security-reviewer`(`sourceUrl`)

---

## 5. Phase B: 회독 기록 + 오답 다시 풀기 (PR 2)

### 시작 규칙

'풀이 시작'은 같은 탭·같은 fingerprint의 기록에서 `retryOf`가 있는 것을 빼고 찾는다.

1. 진행 중인 회차가 있으면 가장 최근 것을 이어 푼다.
2. 모두 제출했으면 이어 풀기 화면에서 '결과 보기 / 새 회차로 풀기'를 고른다.
3. 기록이 없으면 기존 ID로 1회차를 만든다.

진행 중 회차의 '처음부터 다시 풀기'는 지금처럼 같은 문서를 초기화한다. 포기한 회차가 쌓이지 않게 하려는 것이다.

### 기존 화면이 받는 영향

| 소비처 | 변화 |
|---|---|
| `SheetValidationPage`, `ResumeSelectPage` | 위 시작 규칙 |
| `QuizPage`, `SubmitConfirmPage` | 제출본이면 결과로 `replace` 이동 |
| `ResultsPage` | 회차 비교, 틀린 문제 다시 풀기 |
| `HistoryPage` | `2회차` 또는 `오답 다시 풀기 5문항` 표시, 버튼 이름에도 포함 |
| 폴더 배지(`summarizeAttemptsBySheet`) | 오답 다시 풀기 제외 |
| `export.ts` | 회차별 파일, 이전 회차 요약 포함(Task B5) |
| `SettingsPage` 전체 삭제, `migrateLocalData` | 변경 없음 |

### Task B1: 새 attempt와 회차 계산

**Files:** `src/types/studyAttempt.ts`, `src/quiz/attemptActions.ts`, `src/quiz/attemptRounds.ts`(신규)(각 +test)

- [ ] RED: 새 attempt는 다른 ID이고 원본은 그대로 / 답·확인·결과·제출 시각 초기화 / 스냅샷과 진행 상태가 넘긴 문제와 일치 / 오답 풀이에서 시작한 새 전체 회차에는 `retryOf` 없음
- [ ] RED: 탭별로 제출본을 `submittedAt` 순으로 번호 부여 / `retryOf` 제외 / 진행 중은 다음 번호 / 입력을 바꾸지 않음

### Task B2: 저장소

**Files:** `src/storage/attemptRepo.ts`, `src/test/fakeRepos.ts`와 관련 테스트

- [ ] `listAttemptsByTab(googleUserId, spreadsheetId, sheetTabId)` 추가: 동등 조건만 쓰고 `withTimeout` 적용
- [ ] 쓰는 곳이 없어진 `allowSubmittedOverwrite` 삭제. 제출본을 미제출 상태로 덮지 않는 테스트는 유지

### Task B3: 시작·이어 풀기·읽기 전용

**Files:** `SheetValidationPage.tsx`, `ResumeSelectPage.tsx`, `QuizPage.tsx`, `SubmitConfirmPage.tsx`(각 +test), `src/pages/latestRequest.test.tsx`

- [ ] RED: 1회차 제출 + 2회차 진행 중 → 2회차 / 오답 풀이만 진행 중 → 고르지 않음 / 조회 실패 → 새 문서를 만들지 않고 오류 표시
- [ ] RED: '새 회차로 풀기' → 새 문서 생성, 이전 문서 그대로
- [ ] RED: 제출본으로 `/quiz/:id`, `/quiz/:id/submit` 직접 접근 → 저장 없이 결과로 이동
- [ ] RED: 이어 풀기 화면에서 저장 실패 → `ErrorBanner`와 버튼 복구(지금은 '초기화 중…'에 멈춘다)
- [ ] 제출 후 결과 이동도 `replace`로 바꾼다.

### Task B4: 결과 화면

**Files:** `src/pages/ResultsPage.tsx`(+test), `src/components/RoundComparison.tsx`(신규, +test)

`ResultsPage`가 이미 308줄이므로 회차 비교는 별도 컴포넌트로 나눈다.

- [ ] 회차 비교: 번호·날짜·점수·정답 수와 결과 링크. 1회차뿐이면 숨김. fingerprint가 다르면 '문제 구성이 다름' 표시. 조회 실패 시 현재 결과는 유지하고 안내
- [ ] 펼친 문제에 다른 회차의 정답/오답과 고른 답을 표시(문제 ID가 같은 것만)
- [ ] `틀린 문제 다시 풀기 (N)`: 오답+미응답만 새 attempt로 생성 / 0개면 숨김 / 같은 원본의 진행 중 풀이가 있으면 이어감 / 두 번 눌러도 하나만 생성 / 실패 시 오류 표시

### Task B5: 기록·배지·내보내기

**Files:** `HistoryPage.tsx`, `sheetAttemptStatus.ts`, `export.ts`(각 +test)

- [ ] 이름 표시: `attemptTitle(attempt)`를 `src/quiz/`에 만들어 기록, 이어 풀기, 결과, Markdown 제목, 내려받는 파일 이름에 함께 쓴다. 값은 파일 이름이고, 탭 이름이 `시트1`·`Sheet1` 같은 기본값이 아닐 때만 ` · 탭 이름`을 붙인다. 파일 이름에 쓸 수 없는 문자(`/` 등)는 `-`로 바꾼다. 기존 기록에도 `spreadsheetName`이 저장돼 있어 바로 적용된다.
- [ ] RED: 같은 폴더의 두 파일이 모두 `시트1` 탭이어도 기록 이름이 다름 / 탭 이름이 기본값이 아니면 함께 표시
- [ ] 위 영향 표대로 바꾼다. 같은 탭의 여러 기록에서 버튼의 접근 가능한 이름이 겹치지 않는지 테스트한다.

**내보내기:** 파일은 회차마다 하나다. 지금은 파일 이름이 `탭이름-result.md`로 고정이라 파일과 회차를 구분할 수 없고, 정답(✔)만 표시해 놓친 정답과 맞힌 정답이 똑같이 보인다.

```
파일: 실전 모의고사 1-2회차-result.md

# AWS · 실전 모의고사 1 · 2회차
- 점수: 80% (16/20)
## 회차 비교
- 1회차 · 2026-12-07 · 60% (12/20)
- 2회차 · 2026-12-14 · 80% (16/20) ← 이 파일
## 문제별 결과
### 8. 문제 본문 (오답)
- 내 선택: B · 정답: A
- 이전 회차: 1회차 오답(C)
(보기, 해설, 오답 분석, 시험 정답 공식, 추가 학습 키워드)
```

- [ ] RED: 파일 이름과 제목에 회차 / 비교에는 이 회차까지의 제출본만 / 내 선택과 정답을 따로 표시 / 해설의 줄바꿈 유지 / 화면과 같은 구역 제목 사용, 빈 값은 생략
- [ ] RED: 1회차뿐이면 회차 비교와 이전 회차 줄 없음 / 이전 회차 조회에 실패하면 이 회차만으로 내려받기 가능
- [ ] RED: 오답 다시 풀기는 `파일이름-오답다시풀기-날짜-result.md`이고 회차 비교에 넣지 않음
- [ ] JSON은 파일 이름 규칙을 같이 쓰고 `round`, `retryOf`, 문제별 보기별 해설과 `keyPoints`를 추가한다. 기존 필드는 유지한다. 이전 회차 기록은 넣지 않는다.

### Task B6: e2e와 문서

**Files:** `e2e/results-flow.spec.ts`, `e2e/mobile-overflow.spec.ts`, `README.md`, spec

- [ ] 1문제 오답 → 제출 → 틀린 문제 다시 풀기 → 원본 점수 유지
- [ ] 시트 재진입 → 새 회차 → 제출 → 두 회차 점수 표시

**확인할 화면:** `/sheets/:spreadsheetId/validate`, `/quiz/:attemptId/resume`, `/results/:attemptId`, `/history`, `/folders`
**리뷰어:** `typescript-reviewer`, `react-reviewer`, `a11y-architect`, `security-reviewer`(Firestore 저장 경로)

---

## 6. Phase C: 시험 정답 공식 모아보기 (PR 3)

폴더 화면에 `시험 정답 공식` 버튼을 두고 새 경로 `/folders/:folderId/takeaways`로 간다. 폴더에 바로 들어 있는 모든 시트 파일의 `keyPoints`를 모아 분류별로 보여준다. Firestore에는 저장하지 않는다. 기존 `키워드` 화면은 바꾸지 않는다.

**폴더 읽기(C와 D가 함께 씀):** `listSheetFiles` → 파일마다 `listSheetTabs` → `pickQuestionTab`(자동 선택된 탭, 여러 탭이면 후보 전부) → `getSheetValues` → `validateQuestions`. 하위 폴더는 읽지 않는다.

- [x] 폴더 읽기 함수(+test): 검증 오류가 있거나 읽지 못한 파일은 빼고 이름을 알린다. 일부가 실패해도 나머지는 보여준다. 401이면 재연결 안내
- [x] Sheets API는 파일마다 2번 호출한다. 동시에 몰리지 않게 나눠 읽고 진행 상황(`3/8개 파일`)을 보여준다. 호출 한도 초과(429)는 안내와 재시도로 처리한다. 실제 한도는 착수할 때 공식 문서로 확인한다.
- [x] 분류별로 묶고 같은 문구를 합치는 순수 함수(+test)
- [x] 정답이 드러날 수 있으므로 기본은 접어 둔다. `모두 펼치기`를 둔다.
- [x] 폴더 화면: 시트 파일이 있을 때만 버튼 표시
- [x] e2e, README, spec §6

**착수 전 확인:** 시트의 핵심 키워드가 `조건 ➡️ 정답` 형식으로 채워져 있어야 쓸모가 있다.
**확인할 화면:** `/folders/:folderId` → `/folders/:folderId/takeaways`
**리뷰어:** `typescript-reviewer`, `react-reviewer`, `a11y-architect`, `security-reviewer`(Drive·Sheets API)

## 7. Phase D: 폴더 단위 랜덤 풀기 (PR 4)

**상세 계획 작성:** 2026-12-14(Phase C 머지 뒤). Gate 1 승인(2026-12-14).

폴더 화면의 `랜덤 풀기` 버튼에서 새 경로 `/folders/:folderId/random`으로 간다. Phase C의 폴더 읽기를 그대로 쓴다. 섞을 파일을 고르고(기본은 전부), 10/20/50문항(기본 20)과 '안 푼 문제만'(기본 꺼짐)을 고른다. 문제가 모자라면 있는 만큼 푼다. 파일이 하나뿐이어도 동작한다.

### 저장 방식

새 필드는 `Question.sourceLabel?` 하나다. 나머지는 기존 `StudyAttempt` 필드를 쓴다.

| 필드 | 값 |
|---|---|
| `id` | `createAttemptId(사용자, random:폴더ID, random:폴더ID, fingerprint)` + `:시작시각(ms)` |
| `spreadsheetId`, `sheetTabId` | `random:폴더ID`. 실제 파일 ID와 겹치지 않아 파일별 배지에 섞이지 않는다 |
| `spreadsheetName` / `sheetTabName` | `랜덤 N문항`(실제로 뽑은 수) / 빈 문자열 |
| `parentFolderId`, `certificationFolderName` | 폴더 ID, 폴더 화면에서 넘긴 폴더 이름(주소로 직접 열면 빈 문자열) |
| `questionSnapshot` | 뽑은 순서대로. `questionNumber`는 1부터 다시 매기고 `id`는 유지한다 |
| `questionSnapshot[].sourceLabel` | `실전 모의고사 1 · 8번`. 번호를 다시 매기므로 이것이 없으면 원본 시트에서 문제를 찾을 수 없다 |

랜덤 풀기인지는 `spreadsheetId`가 `random:`으로 시작하는지로 판단하는 함수 하나(`isRandomAttempt`)로만 확인한다.

**안 푼 문제:** 정답 확인을 했거나 제출한 기록에서 답을 고른 적이 없는 문제. 오답 다시 풀기와 랜덤 풀기의 답도 푼 것으로 친다. 본문이나 번호를 고친 문제는 새 문제로 본다. 기록을 삭제하면 그 기록으로만 푼 문제는 다시 '안 푼 문제'가 된다.

### 기존 화면이 받는 영향

| 위치 | 지금 그대로 두면 | 처리 |
|---|---|---|
| `computeRounds` | 매번 다른 문제인데 1회차, 2회차로 센다 | 랜덤 풀기는 뺀다 |
| `HistoryPage.roundLabel` | 회차가 없어 `rounds.get(id)!.round`에서 **화면이 깨진다** | 랜덤 풀기는 회차 없이 표시 |
| `resultFileName` | 모든 랜덤 결과가 `랜덤 20문항-result.md`로 같아진다 | 제출 날짜와 시각을 붙인다 |
| `ResumeSelectPage`의 '새 회차로 풀기' | 랜덤 풀기에는 회차가 없다 | 숨긴다 |
| `ResultsPage` | 회차 비교와 다른 회차는 회차가 비면 이미 표시하지 않는다 | 변경 없음. 테스트로 고정 |
| `RetryWrongButton`, `createNewAttempt` | 원본 구성 요소로 ID를 만들어 그대로 동작한다 | 변경 없음. 테스트로 고정 |
| 파일별 배지 | `random:` ID는 파일 목록에 없다 | 변경 없음. 테스트로 고정 |

### Task D1: 추출과 안 푼 문제 (`src/quiz/randomQuiz.ts` +test)

- [x] `pickRandom(questions, count, random)`: 중복 없는 무작위 추출. 난수 함수를 넘겨받는다. 문항 부족, 0문항, 원본 배열을 바꾸지 않는지 테스트
- [x] `answeredQuestionIds(attempts)`: 위 정의대로. 진행 중이고 확인하지 않은 답은 넣지 않는다
- [x] `createRandomAttempt(...)`: 위 표대로 만든다. 같은 번호의 문제를 여러 파일에서 뽑아도 번호가 1..N인지, 문제 `id`가 유지되는지 테스트

### Task D2: 폴더 읽기 화면 부품 공유

- [x] `FolderTakeawaysPage`의 읽기 상태(진행률, 중단, 401, 다시 읽기)를 `useFolderQuestions(folderId)`로 옮기고, 진행률과 제외 안내를 공용 컴포넌트로 뺀다. 기존 테스트는 고치지 않고 그대로 통과해야 한다

### Task D3: 설정 화면 (`src/pages/RandomQuizPage.tsx` +test)

- [x] 파일 선택(`CheckboxList`, 파일마다 문항 수), 문항 수(`RadioList`), '안 푼 문제만'. 풀 수 있는 문제가 없는 파일은 목록에서 뺀다
- [x] 선택이 바뀔 때마다 `고른 시험의 문제 130개 · 안 푼 문제 42개`를 보여준다. 모자라면 시작 버튼이 실제 개수를 쓴다(`7문항 시작`). 0문항이면 비활성화하고 이유를 알린다
- [x] 풀이 기록을 읽지 못하면 '안 푼 문제만'만 막고 안내한다. 전체에서 뽑기는 계속 할 수 있다
- [x] 이 폴더에 진행 중인 랜덤 풀기가 있으면 `이어서 풀기`를 위에 보여준다(오답 다시 풀기 제외). 새로 시작해도 기존 기록은 남는다
- [x] 두 번 눌러도 기록이 하나만 생긴다. 저장에 실패하면 화면에 남아 오류를 보여준다

### Task D4: 폴더 화면과 라우트

- [x] 시트 파일이 있을 때만 `랜덤 풀기` 버튼 표시. 폴더 이름을 함께 넘긴다. `/folders`(최상위)에서도 동작

### Task D5: 기록·결과·내보내기

- [x] 위 영향 표의 처리. 랜덤 기록이 있는 기록 화면이 깨지지 않는 테스트를 먼저 쓴다
- [x] 출처(`sourceLabel`)를 채점 후 해설 영역(`QuestionReview`)과 Markdown·JSON에 표시. 풀이 중에는 보이지 않는다

### Task D6: e2e와 문서

- [x] e2e: 파일 2개에서 생성 → 풀이 → 제출 → 결과의 출처 → 오답 다시 풀기. 다른 기기에서 이어 풀기. 375px에서 설정 화면의 긴 파일 이름
- [x] README, spec §6(라우트)·§7(`sourceLabel`, `random:` ID)·§9(회차 제외)

**범위 밖:** 여러 폴더 섞기, 분류·난이도별 비율 맞추기, 보기 순서 섞기, 시간 제한, 파일을 복사해 생긴 같은 문제 합치기.
**확인할 화면:** `/folders/:folderId`, `/folders/:folderId/random`, `/quiz/:attemptId`, `/results/:attemptId`, `/history`
**리뷰어:** `typescript-reviewer`, `react-reviewer`, `a11y-architect`, `security-reviewer`

**위험:** 파일 하나에 2번씩 읽으므로 시험이 30개쯤이면 한도에 걸려 최대 1분 기다린다(Phase C와 같음). 문제는 전체에서 고르게 뽑으므로 문항이 많은 시험의 문제가 더 자주 나온다. 랜덤 풀기 기록의 해설은 만든 시점 그대로다(시트에서 해설을 고쳐도 갱신되지 않는다).

---

## 8. 공통 검증

`pnpm test`, `pnpm typecheck`, `pnpm lint`, `pnpm build`, `pnpm e2e`가 모두 통과해야 PASS다.

- Task마다 실패하는 테스트를 먼저 쓴다.
- `/ecc:orch-review` → `ecc:verification-loop` → 확인할 화면 안내 → Gate 2(커밋 확인) 순서로 진행한다.

## 9. 위험

| 위험 | 대책 |
|---|---|
| 긴 해설로 900KB 초과 | 새 파일 100문항, 크기 실측, 갱신 실패 시 기존 해설로 계속 |
| 실수로 정답 확인을 눌러 답이 잠김 | 필요한 개수를 골라야 활성화. 다음 회차나 오답 다시 풀기에서 다시 푼다 |
| 두 기기가 같은 기록을 동시에 저장 | 기존 last-write-wins 한계 그대로. 확인 상태가 되돌아갈 수 있다 |
| 두 기기가 동시에 새 회차 시작 | 진행 중 회차가 둘 생길 수 있다. 제출 기록은 사라지지 않고 기록 화면에서 지울 수 있다 |
| 회차마다 스냅샷이 복제되어 목록 조회가 커짐 | 탭 화면은 탭별 조회만 쓴다. 실제로 느려지면 별도 계획으로 다룬다 |
| B 이전에 덮어쓴 기록 | 복구할 수 없다. 현재 남은 기록이 1회차가 된다 |

## 10. 범위 밖

시트 새 열, 영어 원문 병기, 용어 각주, 시험 후기·공지·다국어·세피아 모드, 회차 그래프, 간격 반복 복습.

## 11. Gate 1에서 확정한 것 (2026-12-14)

1. 정답 확인 후 답을 잠그고, 확인 전 '해설 보기'를 없앤다.
2. 새 파일을 100문항 이하로 줄이고 해설을 600자까지 늘린다.
3. 랜덤 풀기와 공식 모아보기는 폴더 단위로 한다.
