# 저장 실패 안내 · 결과 파일 이름 · 다시 읽기 포커스 Plan

**상태:** Gate 1 승인(2026-12-15). 구현·리뷰 완료, Gate 2 대기
**Goal:** 제출 직전 저장이 실패하면 이유를 알려준다. 내려받는 결과 파일 이름이 겹치지 않는다. '다시 읽기'를 눌러도 키보드 포커스가 사라지지 않는다.
**Spec:** `docs/superpowers/specs/2026-09-03-sheet-quiz-architecture-design.md`
**Tier:** small. PR 1개. 초안은 ECC `planner`가 썼다.

새 의존성, 새 컴포넌트, 데이터 모델·Firestore rules 변경은 없다.

## Task 1. 결과 파일 이름

**원인:** `src/quiz/export.ts`의 `resultFileName`. 랜덤 풀기는 분까지, 일반 시험의 오답 다시 풀기는 날짜까지만 쓴다. 그래서 같은 날 오답을 두 번 풀어도 이름이 같다.
**결정:** 둘 다 제출 시각을 초까지 쓴다(`실전 모의고사 1-오답다시풀기-2026-12-07-100000-result.md`).
**Files:** `src/app/formatDate.ts`, `src/quiz/export.ts`, 각 테스트, `README.md`, spec의 파일 이름 설명

- [x] RED: 같은 날 제출한 오답 풀이 두 건, 같은 분에 제출한 랜덤 풀기 두 건의 이름이 다르다. 콜론과 공백이 없다.
- [x] GREEN: 파일 이름용 시각 함수 하나를 추가하고 `resultFileName`의 분기를 없앤다. `formatIsoDateTime`(기록 화면이 사용)과 `-N회차-` 이름은 그대로 둔다.
- [x] README와 spec의 파일 이름 예시를 고친다.

## Task 2. 다시 읽기 후 포커스

**원인:** 누르면 `useFolderQuestions`가 상태를 `loading`으로 바꿔, 누른 버튼이 화면에서 사라진다. 시험 정답 공식과 랜덤 풀기 화면 모두 해당한다.
**결정:** 계속 남아 있는 화면 제목(h1)으로 포커스를 옮긴다. Astryx `Heading`은 `ref`와 `tabIndex`를 h1에 전달한다.
**Files:** `src/pages/useFolderQuestions.ts`, `FolderTakeawaysPage.tsx`, `RandomQuizPage.tsx`, `src/components/DriveReconnectNotice.tsx`, 테스트

- [x] RED(두 화면): '다시 읽기'와 '다시 시도'를 누르면 h1에 포커스가 있고 읽기가 끝나도 유지된다. 처음 열 때는 포커스를 옮기지 않는다.
- [x] RED: 다시 눌렀을 때 Drive 연결이 만료되어 다시 연결 화면으로 바뀌면 '드라이브 다시 연결' 버튼에 포커스가 간다. 처음부터 만료된 경우는 옮기지 않는다.
- [x] GREEN: 훅의 `retry`에서 포커스를 옮긴다(effect 없음). 다시 연결 안내에는 선택 prop 하나만 추가한다.

## Task 3. 제출 직전 저장 실패 안내

**원인:** `src/pages/QuizPage.tsx`의 `goSubmit`에 오류 처리가 없다. 저장이 실패하면(900KB 초과, 로그인 풀림, 기존 기록을 읽지 못함) 버튼을 눌러도 아무 일이 없다.
**결정:** 기존 화면들과 같은 `busyRef`/`error`/`ErrorBanner` 방식을 쓴다. 배너는 항상 보이도록 하단 고정 버튼 영역의 맨 위에 둔다. '제출하기'를 다시 누르면 재시도다.
**Files:** `src/pages/QuizPage.tsx`, `src/storage/attemptRepo.ts`, 각 테스트

- [x] RED(화면): 저장이 실패하면 풀이 화면에 남고 이유가 `role="alert"` 안에 보인다. 다시 눌러 성공하면 배너가 사라지고 제출 확인 화면으로 간다.
- [x] RED(저장): 기존 기록을 캐시와 서버에서 모두 읽지 못하면 한국어 안내로 실패하고 저장하지 않는다(지금은 영어 Firebase 문구가 그대로 나온다).
- [x] GREEN: 문구는 `saveAttempt` 한 곳에서 바꾼다. 같은 함수로 저장하는 다른 화면도 함께 고쳐진다. 원래 오류는 `console.error`로 남긴다.
- [x] 375px 화면을 캡처해 배너가 잘리지 않는지, 끝까지 내렸을 때 '정답 확인'이 가리지 않는지 본다. 375px은 여유가 15px뿐이고 lg는 가려질 수 있어, 오류가 있는 동안 본문 아래 여백을 늘렸다.
- [x] 같은 문구로 다시 실패하면 배너를 새로 그려 다시 읽힌다.

## 범위 밖

- 서버가 나중에 저장을 거부한 경우의 안내(`saveAttempt`는 오프라인에서도 풀 수 있게 서버 응답을 기다리지 않는다)
- 다른 화면의 '다시 시도' 포커스, Drive를 다시 연결하고 돌아온 뒤의 포커스
- 이전 회차를 읽지 못했을 때의 파일 이름(`파일이름-result.md`)
- 배너 닫기 버튼, 토스트, 공용 저장 오류 훅

## 검증

`typescript-reviewer`, `react-reviewer`, `a11y-architect`, `security-reviewer`(저장 경로 변경) 리뷰 후 `pnpm test`, `typecheck`, `lint`, `build`, `e2e`를 통과해야 한다.
확인할 화면: `/quiz/:id`, `/folders/:id/takeaways`, `/folders/:id/random`
