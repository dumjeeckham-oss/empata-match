export type GardenSeason = "spring" | "summer" | "autumn" | "winter";
export type GardenTime = "day" | "night";
export type GardenItemType = "flower" | "pot" | "tree" | "bench" | "pond" | "path" | "birdhouse" | "light" | "tea" | "butterfly" | "bird" | "firefly";

export type GardenItem = {
  id: string;
  type: GardenItemType;
  x: number;
  y: number;
  color?: string;
  size?: "small" | "large";
};

export type GardenState = { items: GardenItem[]; season: GardenSeason; time: GardenTime };

export const EMPTY_GARDEN: GardenState = { items: [], season: "spring", time: "day" };

export const gardenItemCatalog: Array<{ type: GardenItemType; label: string; emoji: string; category: string }> = [
  { type: "flower", label: "동백꽃", emoji: "🌺", category: "식물" },
  { type: "pot", label: "초록 화분", emoji: "🪴", category: "식물" },
  { type: "tree", label: "작은 나무", emoji: "🌳", category: "식물" },
  { type: "bench", label: "나무 벤치", emoji: "🪑", category: "장식" },
  { type: "pond", label: "작은 연못", emoji: "💧", category: "장식" },
  { type: "path", label: "돌길", emoji: "🪨", category: "장식" },
  { type: "birdhouse", label: "새집", emoji: "🏠", category: "장식" },
  { type: "light", label: "정원 조명", emoji: "🏮", category: "장식" },
  { type: "tea", label: "찻잔 테이블", emoji: "🍵", category: "장식" },
  { type: "butterfly", label: "나비", emoji: "🦋", category: "생명" },
  { type: "bird", label: "작은 새", emoji: "🐦", category: "생명" },
  { type: "firefly", label: "반딧불이", emoji: "✨", category: "생명" },
];

export const gardenFlowerColors = ["#D96B72", "#E8A0A5", "#FFF8EF"];
export const gardenSeasonLabels: Record<GardenSeason, string> = { spring: "봄", summer: "여름", autumn: "가을", winter: "겨울" };

export function getGardenItemLabel(type: GardenItemType): string {
  return gardenItemCatalog.find((item) => item.type === type)?.label || "장식";
}
