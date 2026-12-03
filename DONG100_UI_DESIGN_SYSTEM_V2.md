# DONG100 UI-DESIGN-V2

## 목적

동백 상담관리 앱의 업무 화면을 따뜻하고 전문적인 사회복지 업무 도구로 정리한다. 이번 적용은 공통 레이아웃의 시각 언어와 접근성 기반을 고도화하며, 상담·매칭·KPI·Firebase 데이터 계약은 변경하지 않는다.

## 핵심 토큰

기본 테마는 동백 장미를 사용한다.

| 역할 | 값 |
| --- | --- |
| Primary | `#A94C60` |
| Primary Soft | `#F1DCE2` |
| Secondary | `#779582` |
| Background | `#F8F5F0` |
| Surface | `#FFFDF9` |
| Lavender | `#E7DFEF` |
| Text Primary | `#35433F` |
| Text Secondary | `#69544F` |

CSS 변수는 `src/index.css`의 `.app-layout` 범위에서 Tailwind 색상 변수로 적용된다. Healing의 독립 테마 변수는 `.healing-shell` 내부 동작을 유지한다.

## 적용 범위

- 공통 인증 레이아웃의 배경, 표면, 테두리, 포커스 링, 모바일 여백
- 계정별 선택형 업무 화면 테마 6종
- 테마 선택기는 실제 `Layout` 헤더에서 사용할 수 있으며 localStorage만 사용한다.
- `prefers-reduced-motion` 존중
- 모바일 가로 스크롤 방지와 테이블 내부 스크롤 원칙 유지

## 보호 원칙

신규 Firestore 읽기·쓰기, Auth/Rules/Functions 변경, 운영 배포, 외부 분석 도구를 추가하지 않는다. 테마 저장값은 외형 설정일 뿐 감정·상담·업무 데이터와 분리된다.
