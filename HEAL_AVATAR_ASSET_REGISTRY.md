# HEAL-AVATAR 자산 Registry

## 공식 자산

| 파일 | 역할 | 상태 |
|---|---|---|
| `design-assets/healing/dongbaek-character-original.png` | 사용자 제공 원본 보존 | 공식 원본 |
| `design-assets/healing/dongbaek-character-transparent.png` | 외부 흰 배경 제거 파생본 | 웹용 파생 |
| `src/assets/dongbaek-character-transparent.png` | 앱 번들용 512px 파생본 | 웹 연결 |

원본 PNG: 1260×1254, SHA-256 `1E5378F586437CCF4AD626717E9136A594578A0AD65D040E082F22BB50388EAA`. 투명 파생본: 1254×1254, SHA-256 `EBD3378ECF62B463C9E138EDFC326F281617C7C8FFC9FBF73DC116C37E4A5F29`. 128px·256px·512px PNG도 함께 생성했다. WebP 인코더가 없는 현재 환경에서는 확장자를 위조하지 않고 PNG로 보존했다.

## 아이템 Registry

`src/features/healing/avatar.ts`의 `avatarItems`가 9개 분류, 62개 ID, 표시 레이어 순서를 관리한다. 현재 각 아이템은 임시 스타일 시안이며, 이름만 등록된 미작동 아이템은 없다. 실제 3D 이미지 자산으로 교체할 때 `visual`, 위치, 크기, 레이어 속성을 이 Registry에서 확장한다.
