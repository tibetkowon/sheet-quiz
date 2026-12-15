<!-- Generated: 2026-12-15 | Files scanned: 81 | Token estimate: ~300 -->
# Dependencies

## External services
- Google Identity Services: Drive 토큰(`drive.readonly`, `spreadsheets.readonly`)
- Google Drive API v3: 폴더·파일 목록
- Google Sheets API v4: 탭 메타, 값 읽기(UNFORMATTED_VALUE)
- Firebase Auth + Firestore: 로그인 유지, 기록 동기화
- Vercel: 정적 호스팅

## Runtime packages
react 19 · react-router-dom 6 · firebase 13 · @astryxdesign/core + theme-neutral ·
@stylexjs/stylex · lucide-react · idb

## Tooling
Vite · TypeScript strict · Tailwind 3(레이아웃만) · vite-plugin-pwa · Vitest + Testing Library ·
Playwright + Firebase Emulator(auth, firestore) · ESLint 9

## Constraints
새 의존성 추가 금지(zod 포함). 런타임 AI 호출 없음. Firestore 외 DB 없음.
