# DONG100 HEAL-RELEASE-1B 후보 보고서

## 후보 식별 및 보호

- 후보 브랜치: `codex/heal-release-candidate`
- 후보 커밋: 본 문서가 포함된 최종 로컬 커밋이며 SHA는 최종 보고에서 기록한다.
- 기준 `origin/main`: `ab21e1c21227d61d539f1b0538cd917e584b4526`
- 원본 개발 브랜치: `codex/heal-0-3`
- 원본 작업공간 HEAD: `50a5c16`
- 원본 dirty 상태: 현재 `git status --short` 224행. 원본 변경은 삭제·reset·clean·stash·일괄 복사하지 않았다.
- 선별 통합 worktree: `empata-match-release-audit`
- 운영 배포, main push, Firebase/Auth/Rules/Functions 변경은 수행하지 않았다.

후보 커밋은 `origin/main` clean worktree에서 HEAL·UI 범위만 선별한 로컬 후보이다. 원본 작업공간은 후보 커밋에 포함하지 않았다.

## 포함 범위

- 마음쉼터 lazy route 및 HEAL-0~8 콘텐츠
- 동백정원·힐링 놀이터·자연의 소리
- 나만의 동백이 아바타 레이어와 선택적 브라우저 저장
- 오늘의 명언 카드와 관리자 명언 관리 화면
- 4종 앱 테마 선택기와 관련 scoped 디자인 토큰
- 공식 동백 캐릭터 웹용 투명 PNG 자산
- 직접 영향 테스트 및 HEAL/UI 문서

후보 커밋은 65개 파일, 2,070 insertions, 3 deletions이다. Firebase Rules/Indexes, Functions, workflow, `package.json`, `vite.config.ts`, `tmp/**`, `kpi-supervision/**`는 포함하지 않았다.

## 검증 결과

### 직접 영향 범위

- TypeScript `npx tsc --noEmit -p tsconfig.app.json`: PASS
- HEAL/UI 선택 테스트: 6 files / 17 tests PASS
- 직접 영향 ESLint: 0 errors. `src/index.css`는 ESLint 설정상 ignored warning만 발생
- Vite production build: PASS

### 전체 회귀

- 95 test files: 73 passed, 4 failed, 18 skipped
- 464 passed, 6 failed, 135 skipped / 605 total
- skipped 테스트는 Emulator/Auth 의존 항목이며 PASS로 합산하지 않았다.
- 실패 4개 파일의 6개 테스트는 후보 변경이 아닌 기준선 문제다.
  - `counselingHandwritingPolicy.test.ts`: 원격 main의 Rules fixture와 기대 artifact 불일치
  - `handwritingReleaseCompatibility.test.ts`, `selectiveRcCompatibility.test.ts`: 동일 Rules SHA baseline 불일치
  - `voucherIncomeUi.test.tsx`: 원격 main 기준 salary-change UI fixture 실패
- 후보 범위에서 Firebase Rules와 업무 salary UI를 수정하지 않았으므로, 이 실패를 후보 기능 PASS로 표시하지 않는다. 배포 승인 전 기준선 정리가 필요하다.

### 번들 및 자산

- 초기 JS: `788.72 kB`
- 초기 CSS: `99.40 kB`
- Healing lazy chunk: `61.30 kB`
- QuoteAdmin lazy chunk: `5.01 kB`
- 공식 캐릭터 투명 PNG: `229.10 kB`
- Vite가 500 kB 초과 chunk 경고를 출력했으며 기존 초기 번들 영향 검토 대상으로 남긴다.
- `npm ci --ignore-scripts --legacy-peer-deps` 후 npm audit 경고 58건(26 moderate, 28 high, 4 critical)을 확인했으나 의존성 자동 수정은 하지 않았다.

## 브라우저 및 인증 상태

- 이전 격리 Chromium에서 HEAL-7/8 및 테마 컴포넌트 조작은 확인되었다.
- 이번 후보 worktree에서 실제 Firebase 인증 세션을 사용한 통합 검증은 수행하지 않았다.
- 운영 인증 우회, 실제 운영 계정·토큰 사용, 테스트 하네스의 운영 번들 포함은 없다.
- 따라서 대시보드·정원·아바타·게임의 실제 인증 후 화면 연결은 `AUTH INTEGRATION PENDING`으로 남긴다.

## 개인정보·비용·운영 안전

- 아바타·정원 설정은 선택적 localStorage 사용만 허용하고 감정·마음일기·스트레스·이용 통계·게임 이력은 저장하지 않는다.
- 후보 신규 Firestore 읽기·쓰기는 없다.
- 외부 분석 도구, 유료 API, 외부 이미지 URL, 운영 배포는 사용하지 않았다.
- 로컬 저장은 공용 PC에서 완전한 개인정보 보관함이 아님을 화면에 안내한다.

## 미완료 및 제한

- 정식 3D 꾸미기 소품·표정 자산은 확보되지 않아 임시 스타일과 구분한다.
- 유명인 명언·자동 갱신 workflow는 운영 활성화하지 않았다.
- 실제 Firebase 인증 후 전체 화면과 실제 오디오 청취 품질은 미검증이다.
- 전체 회귀 6개 실패가 해소되기 전에는 운영 배포 후보를 승인할 수 없다.

## 판정

`HEAL-RELEASE-1B CANDIDATE COMMITTED — AUTH INTEGRATION PENDING`

후보 커밋은 로컬에 확정했으나, 실제 인증 통합 검증과 기준선 회귀 6건 정리가 남아 있어 현재 상태는 운영 배포 승인 전 단계이다.

---

# HEAL-RELEASE-1C 보완 검증

## FIX-A 회귀 비교

기준 커밋 `ab21e1c21227d61d539f1b0538cd917e584b4526`과 후보 `2a85f922303ed6d4857c58c9b96d017810f307d5`를 각각 clean worktree에서 Node/npm lockfile 기준과 Vitest 3.2.4, 단일 worker, 동일 테스트 명령으로 실행했다. 두 기준 모두 동일한 6개 실패를 재현했다.

| 테스트 | 기준 결과 | 후보 결과 | 원인 판정 | 수정 |
|---|---:|---:|---|---|
| `counselingHandwritingPolicy.test.ts` — `candidate는 전용 match와 wildcard 제외만 추가하고 나머지 Rules를 그대로 보존한다` | FAIL | FAIL | `production-firestore.rules`와 후보 fixture 복원 결과 불일치. 후보 변경 파일에는 해당 테스트/Rules가 없음. `BASELINE_EXISTING_FAILURE` | 없음 |
| `counselingHandwritingPolicy.test.ts` — `V2는 counseling/handwriting match와 두 wildcard 제외 외 기존 Rules를 그대로 보존한다` | FAIL | FAIL | 동일한 Rules fixture 비교 불일치. `BASELINE_EXISTING_FAILURE` | 없음 |
| `handwritingReleaseCompatibility.test.ts` — `release Rules artifact is the verified V2 and preserves the exact production rollback` | FAIL | FAIL | 기대 SHA `5D7418D1948883ACA400F6BBBCAE027D9FD77A337CA3AAB7EA2869E1A8999487`, 실제 fixture SHA `FEEAD1BFCE6CE2FBCFB7CD9A519F6EC1CA7381E2F98293D82ACC45CCDEFBC890`. 후보는 Rules를 변경하지 않음. `BASELINE_EXISTING_FAILURE` | 없음 |
| `selectiveRcCompatibility.test.ts` — `RC compatibility uses the exact production Safe Delete V2 Rules` | FAIL | FAIL | 동일한 실제 Safe Delete V2 SHA `FEEAD1BFCE6CE2FBCFB7CD9A519F6EC1CA7381E2F98293D82ACC45CCDEFBC890`와 기대 SHA `5D7418D1948883ACA400F6BBBCAE027D9FD77A337CA3AAB7EA2869E1A8999487`의 불일치. `BASELINE_EXISTING_FAILURE` | 없음 |
| `voucherIncomeUi.test.tsx` — `현재와 변경 후 소득구간을 출력하고 저장한다` | FAIL | FAIL | `documentAdd` spy 호출 횟수 0. 후보는 salary UI와 해당 테스트를 변경하지 않음. `BASELINE_EXISTING_FAILURE` | 없음 |
| `voucherIncomeUi.test.tsx` — `이전 사유서를 수정해도 당시의 변경 전 구간을 보존한다` | FAIL | FAIL | `/2025-01-01 · 가상 이용자/` accessible button을 찾지 못함. 후보는 salary UI와 해당 테스트를 변경하지 않음. `BASELINE_EXISTING_FAILURE` | 없음 |

이번 후보 diff에는 6개 실패 테스트 파일, `firestore.rules`, `package.json`, `vite.config.ts`가 포함되지 않았다. 테스트 삭제·skip·기대값 변경·운영 Rules 변경은 하지 않았다. 따라서 신규 회귀 0건이며, 기준선 실패는 배포 전 별도 정리가 필요하다.

## FIX-B 업무 화면 디자인 포함 여부

- `src/lib/appThemes.ts`에 업무 테마 6종이 실제 정의되어 있다: 동백 장미, 세이지 정원, 라벤더 오후, 따뜻한 카페, 편안한 오피스, 편안한 밤.
- `src/components/AppThemePicker.tsx`가 Layout 헤더에 연결되어 있고 각 테마를 실제 선택할 수 있다.
- `src/components/Layout.tsx`가 `app-theme-*` 클래스를 최상위 업무 layout에 적용하므로 Dashboard, 이용자·활동지원사·상담·매칭·대체인력·행사·KPI 등 업무 Route에 CSS 변수가 상속된다.
- UID별 localStorage key로 계정별 분리되며, 새로고침 복원·계정 전환 재독립·storage 실패 fallback을 코드와 테스트로 확인했다.
- 이번 보완에서 누락된 “기본 테마 복원” 버튼을 `AppThemePicker`에 추가했다. 복원 시 해당 UID 저장값을 삭제하고 기본 테마로 즉시 전환한다.
- `:focus-visible`, 모바일 메뉴 위치, `prefers-reduced-motion`, 편안한 밤 테마의 foreground/muted/border 대비 토큰이 포함되어 있다.
- 마음쉼터의 4종 테마는 `healing-theme-*`로 별도 관리되며 업무 테마와 독립된다.

## FIX-C 실제 화면 범위

공통 Layout·로그인 스타일·Dashboard 명언 카드·마음쉼터 구성은 코드와 production build로 확인했다. 업무 Route 전체 목록은 App/Layout에 등록되어 있으나, 실제 인증 세션으로 각 화면을 조작하는 Chromium 검증은 이번 실행에서 수행하지 못했다. 따라서 로그인, Dashboard, 이용자, 활동지원사, 상담, 매칭, 대체인력, 후보자 비교, 손글씨, 행사·교육, 입력폼, 결과 조회, 설정 화면은 `AUTHENTICATED BROWSER NOT RUN`으로 구분한다. 이미 적용된 공통 테마를 반복 디자인하지 않았고, 확인된 누락인 테마 복원 UI만 보완했다.

## FIX-D 인증·권한 경계

- 비로그인 상태는 `AuthenticatedApp`에서 Login으로 분기되어 보호 Route가 렌더링되지 않는다.
- Firebase ID token claim이 `admin` 또는 `social_worker`가 아니면 업무 Layout에 진입하지 않는다.
- `/healing`은 두 허용 역할이 이용할 수 있다.
- `/healing/quotes`는 `QuoteAdmin` 내부에서 `role === "admin"`이 아니면 관리 화면 대신 권한 안내를 표시한다.
- KPI 메뉴의 기존 `admin || social_worker` 경계를 유지했다.
- 실제 Firebase 관리자/사회복지사 계정 및 로그아웃 후 브라우저 smoke test는 인증 세션 부재로 미검증이다. 합성 역할 단위 테스트와 코드 경계만 확인했으며 운영 인증 우회는 추가하지 않았다.

## FIX-E 개인정보

감정 체크인, 마음 비우기, 직무 상황, 에너지 점검, 퇴근 마음 정리, 게임·힐링 이용 기록은 React 메모리 상태로만 사용된다. 신규 Firestore 호출이나 외부 분석·UID 전송 경로는 후보 기능에 없다. localStorage는 테마·아바타·정원 설정에만 사용되며, 화면 안내 문구가 감정 데이터 비저장 정책과 일치한다.

## FIX-F 운영 기능 보호

후보 diff는 업무 화면의 기존 데이터 로직·Firebase Rules·Functions·workflow를 변경하지 않았다. `git diff ab21e1c..HEAD --name-only` 기준 실패 관련 업무 테스트, Rules, `package.json`, `vite.config.ts`가 후보에 없으며, 기존 상담·매칭·손글씨·행사·급여·KPI 코드의 후보 변경은 업무 테마/Layout 연결과 Dashboard 명언 카드 삽입 범위로 제한된다.

## FIX-G/H 최종 상태

- 후보 기능 보완 커밋: `999e336d19331191224937ac123e945a552a16e5` (`fix: add work theme reset control`)
- 이 보고서 갱신 후 최종 HEAD는 최종 보고에서 확인한다.
- 기준 `origin/main`: `ab21e1c21227d61d539f1b0538cd917e584b4526`
- 원격 main은 동일 SHA이며 push하지 않았다.
- GitHub Pages workflow는 `main` push에만 실행되므로 이번 로컬 커밋으로 실행되지 않았다. 실행 횟수 0회이며 Actions 비용 보호 상태는 GitHub 계정·조직 설정에 접근하지 않아 미확인이다.
- 기존 운영 Pages SHA는 이전 확인값 `ab21e1c21227d61d539f1b0538cd917e584b4526` 기준이며, 이번 단계에서 운영 URL·Pages를 변경하지 않았다.
- 후보 worktree는 보고서 커밋 후 clean 상태로 확인한다. 원본 `codex/heal-0-3` dirty 224행은 보존했다.

## HEAL-RELEASE-1C 판정

`HEAL-RELEASE-1C CONDITIONAL READY — LIVE AUTH SMOKE TEST PENDING`

신규 회귀는 비교 검증에서 확인되지 않았고, 업무 테마 6종과 마음쉼터 테마 4종이 포함되었다. 다만 기준선 6개 실패는 그대로 남아 있고 실제 Firebase 인증 관리자/사회복지사 smoke test를 수행하지 않았으므로, 운영 배포 승인은 라이브 인증 확인과 기준선 실패의 별도 해소·승인 뒤로 제한한다.
