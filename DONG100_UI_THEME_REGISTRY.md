# DONG100 UI Theme Registry

| ID | 이름 | 분위기 | 저장 |
| --- | --- | --- | --- |
| `camellia-rose` | 동백 장미 | 따뜻한 기본 화면 | 계정별 브라우저 선택 |
| `sage-garden` | 세이지 정원 | 자연스럽고 차분함 | 계정별 브라우저 선택 |
| `lavender-bloom` | 라벤더 오후 | 부드러운 보랏빛 | 계정별 브라우저 선택 |
| `cozy-cafe` | 따뜻한 카페 | 포근한 브라운 | 계정별 브라우저 선택 |
| `clean-office` | 편안한 오피스 | 맑고 집중도 높은 청록 | 계정별 브라우저 선택 |
| `comfortable-night` | 편안한 밤 | 저휘도 다크 화면 | 계정별 브라우저 선택 |

구현은 `src/lib/appThemes.ts`, `src/components/AppThemePicker.tsx`, `src/index.css`에 있다. 저장 키는 `dongbaek.app-theme.v1:<accountId>`이며 감정 상태나 사용 이력은 저장하지 않는다. 마음쉼터의 기존 4개 테마는 별도 체계다.
