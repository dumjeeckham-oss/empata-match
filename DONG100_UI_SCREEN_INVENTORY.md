# DONG100 UI Screen Inventory

이번 변경에서 공통 `Layout`이 감싸는 인증 화면 전반에 전역 토큰과 테마 선택기를 연결했다.

| 영역 | 경로 | 이번 적용 |
| --- | --- | --- |
| 대시보드 | `/` | 공통 테마, 기존 명언·공식 캐릭터 보존 |
| 업무 종합 | `/work-board` | 공통 테마 |
| 이용자·지원사 | `/users`, `/workers` | 공통 테마, 기존 데이터 흐름 보존 |
| 매칭·대체 | `/matching`, `/substitute-search` | 공통 테마, 기존 로직 보존 |
| 상담·문서 | `/counseling`, `/terminations`, `/handovers`, `/salary-changes` | 공통 테마, 인쇄 규칙 보존 |
| 행사·교육 | `/event-forms` | 공통 테마, 공개 폼 경로 분리 |
| KPI | `/kpi` | 권한과 기존 화면 보존 |
| 마음쉼터 | `/healing` | 업무 테마와 독립된 기존 Healing 테마 보존 |

세부 페이지별 인증 후 조작 검증은 인증 세션 확보 여부에 따라 별도 기록한다.
