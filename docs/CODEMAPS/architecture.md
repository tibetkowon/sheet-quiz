<!-- Generated: 2026-12-15 | Files scanned: 81 | Token estimate: ~450 -->
# Architecture

개인용 자격증 학습 SPA. 자체 서버 없음, 런타임 AI 호출 없음. 최종 기준은
`docs/superpowers/specs/2026-09-03-sheet-quiz-architecture-design.md`.

## Data flow
```
Google Drive (폴더·Sheets 파일, 읽기 전용)
   │ GIS access token (sessionStorage, 최대 1시간)
   ▼
drive/driveClient ─► sheets/sheetsClient ─► parseQuestions ─► validateQuestions
                                                │
                     questionSnapshot + fingerprint
                                                ▼
pages (React Router) ─► quiz/QuizContext (자동 저장 600ms) ─► storage/attemptRepo
                                                               │
                                       Firestore users/{uid}/attempts/{id}
                                       (오프라인 캐시, last-write-wins)
```

## Boundaries
- `auth/`: Google Identity(Drive 토큰) + Firebase Auth(기록 소유자)
- `drive/`, `sheets/`: Google API 호출, 시트 파싱·검증, 폴더 단위 읽기(`folderQuestions`, 429 백오프)
- `quiz/`: 순수 로직(채점, 회차, 랜덤 뽑기, 내보내기)과 풀이 상태(`QuizContext`)
- `storage/`: Firestore 저장소, IndexedDB는 옛 기록 이전 전용(`migrateLocalData`)
- `pages/`, `components/`: Astryx UI, Tailwind는 레이아웃만

## Key decisions
- 시험 하나 = 스프레드시트 파일 하나. 묶음 기능(정답 공식, 랜덤)은 폴더 단위
- 기록 ID: 기본키(사용자+시트+탭+fingerprint), 이후 회차·오답·랜덤은 `:시작시각(ms)`
- 기록 문서 900KB 초과는 저장 거부(파일당 100문항 권장)
- PWA(vite-plugin-pwa, autoUpdate), 배포는 Vercel 정적 호스팅
