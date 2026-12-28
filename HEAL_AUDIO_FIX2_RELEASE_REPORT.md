# HEAL-AUDIO-FIX2-RELEASE 보고서

## 범위

실제 MP3 자연음 5종과 `HTMLAudioElement` 재생 방식을 최신 운영 `main`에 선별 통합한다. 기존 상담·매칭·Firebase·STAFF-AUTH 기능은 범위에서 제외한다.

## 적용 음원

| 기능 | 파일 | 라이선스 | 출처 |
|---|---|---|---|
| 잔잔한 빗소리 | `rain.mp3` | Public Domain | [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Rain.ogg) |
| 부드러운 파도 | `ocean.mp3` | CC BY 3.0 | [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Oceanwavescrushing.ogg) |
| 숲속 분위기 | `forest.mp3` | Public Domain | [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:20090610_0_ambience.ogg) |
| 모닥불 분위기 | `fire.mp3` | Public Domain | [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Dry_grass_burning_in_open_fireplace.ogg) |
| 산들바람 | `wind.mp3` | CC0 1.0 | [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Howling_wind.ogg) |

모닥불은 배경음악이 포함된 기존 후보를 제외하고, 야외 화로의 실제 불소리 Public Domain 원본으로 교체했다. 앱 화면에는 제작자, 원본 링크, 라이선스 링크 및 Wikimedia Commons 원본의 MP3 변환·편집본이라는 안내를 제공한다.

## 기술 검증

- 자연음 단위 테스트: 2 passed
- TypeScript: PASS
- 직접 영향 ESLint: PASS
- Vite Production Build: 배포 worktree에서 재검증 예정
- Chromium: 로컬 후보에서 5개 카드, 사용자 조작 후 재생, 재생 상태, 화면 이탈 정리 확인
- 모바일: 반응형·터치 가능한 DOM 및 오디오 호출 계약을 Chromium viewport에서 확인; 실제 Android/iPhone 기기 청취는 미실시
- 실제 사람이 듣는 음질: 미검증

## 자산 용량·해시

총 용량: 8,975,596 bytes (약 8.56 MiB)

상세 크기와 SHA-256은 `HEAL_AUDIO_ASSET_REGISTRY.md`에 기록한다.

## 배포 증거

- 기준 원격 main: `7bf42d6ce573fa7616b74506c2b6d6fad9c527eb`
- 릴리스 커밋: 배포 후 기록
- 통합 main SHA: 배포 후 기록
- GitHub Actions Run ID: 배포 후 기록
- Pages 배포 확인: 배포 후 기록
- 운영 MP3 5종 HTTP/MIME 확인: 배포 후 기록

## 보호 조건

- Firebase/Auth/Rules/Functions 변경 없음
- 자연음 재생 기록·감정정보·이용 통계 서버 저장 없음
- 신규 유료 서비스·유료 음원·Blaze 전환 없음
- STAFF-AUTH 독립 도구 및 기존 dirty 작업 보존

## 최종 판정

배포 완료 후 실제 모바일 기기 청취 확인이 남아 있으면 `HEAL-AUDIO-FIX2 LIVE DEPLOYED — USER LISTENING VALIDATION PENDING`으로 판정한다.
