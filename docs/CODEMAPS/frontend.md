<!-- Generated: 2026-12-15 | Files scanned: 81 | Token estimate: ~650 -->
# Frontend

## Routes (src/App.tsx)
```
/                               StartPage            로그인, Drive 연결
/folders/select                 TopFolderSelectPage  최상위 폴더 선택
/folders[/:folderId]            DriveBrowsePage      폴더·시트 목록, 탭별 기록 배지
/folders/:id/takeaways          FolderTakeawaysPage  폴더의 시험 정답 공식 모아보기
/folders/:id/random             RandomQuizPage       폴더 단위 랜덤 풀기 설정·이어 풀기
/sheets/:id/tabs                SheetTabSelectPage   탭 선택(유효 탭이 여럿일 때)
/sheets/:id/validate            SheetValidationPage  검증 결과, 풀이 시작·해설 갱신
/sheets/:id/keywords            KeywordsPage         `키워드` 탭 보기
/quiz/:attemptId                QuizPage             풀이, 정답 확인, 제출
/quiz/:attemptId/resume         ResumeSelectPage     이어 풀기 / 처음부터 / 새 회차
/quiz/:attemptId/submit         SubmitConfirmPage    제출 확인
/results/:attemptId             ResultsPage          점수, 회차 비교, 해설, 내보내기, 오답 다시 풀기
/history                        HistoryPage          전체 기록
/settings                       SettingsPage         폴더 재선택, 전체 삭제
```

## State
- `auth/AuthContext`: Drive 토큰 상태(connected/expired), Firebase 사용자
- `quiz/QuizContext`: 풀이 중 attempt, 디바운스 자동 저장, 숨김·종료 시 flush
- `pages/useFolderQuestions`: 폴더 읽기 상태, 다시 읽기 시 h1 포커스
- `app/useLatestRequest`: 늦게 온 응답 무시
- 테마: `app/ThemeModeContext` + localStorage

## Shared components
QuestionReview(구역별 해설) · RoundComparison · RetryWrongButton · QuestionNavigatorGrid ·
FolderReadStatus(LoadingProgress, SkippedNotice) · ErrorBanner(role=alert) ·
DriveReconnectNotice · AutosaveIndicator · StatTile · ProgressBar · PageContainer

## Quiz logic (src/quiz)
attemptActions(불변 업데이트) · grading · attemptRounds(회차, 랜덤 판별) · randomQuiz ·
takeaways · reviewSections · export(Markdown/JSON, 파일 이름) · navigation
