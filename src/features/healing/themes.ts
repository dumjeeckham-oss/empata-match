export type HealingTheme = "garden" | "forest" | "cafe" | "lavender";

export const healingThemes = [
  { id: "garden", label: "동백꽃 정원", description: "로즈 핑크와 크림색", icon: "🌺" },
  { id: "forest", label: "숲속의 휴식", description: "세이지 그린과 햇살", icon: "🌿" },
  { id: "cafe", label: "따뜻한 카페", description: "베이지와 찻잔", icon: "🍵" },
  { id: "lavender", label: "라벤더의 오후", description: "부드러운 보라와 하늘", icon: "💜" },
] as const;

export const HEALING_THEME_STORAGE_KEY = "dong100-healing-theme-v1";

export function readHealingTheme(): HealingTheme {
  try {
    const value = window.localStorage.getItem(HEALING_THEME_STORAGE_KEY);
    return healingThemes.some((theme) => theme.id === value) ? value as HealingTheme : "garden";
  } catch {
    return "garden";
  }
}
