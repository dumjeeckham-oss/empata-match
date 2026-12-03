export type AppThemeId =
  | "camellia-rose"
  | "sage-garden"
  | "lavender-bloom"
  | "cozy-cafe"
  | "clean-office"
  | "comfortable-night";

export type AppTheme = {
  id: AppThemeId;
  label: string;
  description: string;
  swatches: [string, string];
};

export const APP_THEMES: AppTheme[] = [
  { id: "camellia-rose", label: "동백 장미", description: "따뜻한 동백꽃의 기본 테마", swatches: ["#A94C60", "#F1DCE2"] },
  { id: "sage-garden", label: "세이지 정원", description: "초록 식물처럼 차분한 테마", swatches: ["#668875", "#E3EEE5"] },
  { id: "lavender-bloom", label: "라벤더 오후", description: "부드럽고 고요한 보랏빛 테마", swatches: ["#816B9B", "#E7DFEF"] },
  { id: "cozy-cafe", label: "따뜻한 카페", description: "차 한 잔처럼 포근한 테마", swatches: ["#A16A4A", "#F1E4D7"] },
  { id: "clean-office", label: "편안한 오피스", description: "업무 집중을 돕는 맑은 테마", swatches: ["#397A92", "#DDECF1"] },
  { id: "comfortable-night", label: "편안한 밤", description: "눈부심을 낮춘 어두운 테마", swatches: ["#C98A9B", "#252938"] },
];

export const DEFAULT_APP_THEME: AppThemeId = "camellia-rose";
export const APP_THEME_STORAGE_PREFIX = "dongbaek.app-theme.v1";

const storageKey = (accountId?: string) => `${APP_THEME_STORAGE_PREFIX}:${accountId || "session"}`;

export const isAppThemeId = (value: string | null): value is AppThemeId => APP_THEMES.some((theme) => theme.id === value);

export const readAppTheme = (accountId?: string): AppThemeId => {
  try {
    const value = window.localStorage.getItem(storageKey(accountId));
    return isAppThemeId(value) ? value : DEFAULT_APP_THEME;
  } catch {
    return DEFAULT_APP_THEME;
  }
};

export const saveAppTheme = (accountId: string | undefined, theme: AppThemeId) => {
  try {
    window.localStorage.setItem(storageKey(accountId), theme);
  } catch {
    // Private browsing or disabled storage must not stop the UI from working.
  }
};

export const clearAppTheme = (accountId?: string) => {
  try {
    window.localStorage.removeItem(storageKey(accountId));
  } catch {
    // Best-effort cleanup only.
  }
};
