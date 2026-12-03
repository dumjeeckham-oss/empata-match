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
