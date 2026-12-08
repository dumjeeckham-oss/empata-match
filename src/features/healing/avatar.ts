export type AvatarCategory = "hat" | "glasses" | "outfit" | "accessory" | "hand" | "expression" | "background" | "companion" | "effect";
export type AvatarItem = { id: string; label: string; category: AvatarCategory; visual: string; layer: number; assetStatus?: "temporary" | "official" };
export type AvatarTransform = { x: number; y: number; scale: number };
export type AvatarConfig = { name: string; items: Partial<Record<AvatarCategory, string>>; transforms: Record<string, AvatarTransform>; saved: boolean };

export const AVATAR_STORAGE_PREFIX = "dong100-healing-avatar-v1:";
export const AVATAR_UPDATED_EVENT = "dong100-avatar-updated";

const group = (category: AvatarCategory, layer: number, entries: Array<[string, string, string]>): AvatarItem[] => entries.map(([id, label, visual]) => ({ id, label, visual, category, layer, assetStatus: "temporary" }));

export const avatarItems: AvatarItem[] = [
  ...group("hat", 7, [["beret", "베레모", "🧢"], ["straw", "밀짚모자", "👒"], ["flower-crown", "꽃화관", "🌸"], ["pink-ribbon", "분홍 리본", "🎀"], ["lavender-ribbon", "보라 리본", "💜"], ["beanie", "털모자", "🧶"], ["santa", "산타모자", "🎅"], ["crown", "작은 왕관", "👑"]]),
  ...group("glasses", 6, [["round-glasses", "둥근 안경", "👓"], ["square-glasses", "사각 안경", "▣"], ["heart-glasses", "하트 안경", "💗"], ["sunglasses", "선글라스", "🕶️"], ["flower-glasses", "꽃 모양 안경", "🌼"]]),
  ...group("outfit", 4, [["pink-cardigan", "분홍 카디건", "🩷"], ["sage-cardigan", "세이지 카디건", "🌿"], ["gardener-apron", "정원사 앞치마", "🧑‍🌾"], ["cafe-apron", "카페 앞치마", "☕"], ["warm-scarf", "따뜻한 목도리", "🧣"], ["scarf", "스카프", "🧵"], ["cape", "작은 망토", "🪽"], ["winter-coat", "겨울 코트", "🧥"]]),
  ...group("accessory", 8, [["pink-headphones", "분홍 헤드폰", "🎧"], ["lavender-headphones", "라벤더 헤드폰", "🎧"], ["small-bag", "작은 가방", "👜"], ["flower-brooch", "꽃 브로치", "🌺"], ["heart-brooch", "하트 브로치", "💗"], ["hairpin", "머리핀", "📍"], ["star", "별 장식", "⭐"], ["butterfly-accessory", "나비 장식", "🦋"]]),
  ...group("hand", 9, [["coffee", "커피", "☕"], ["tea", "따뜻한 차", "🍵"], ["book", "책", "📖"], ["bouquet", "꽃다발", "💐"], ["heart", "하트", "💖"], ["watering-can", "물뿌리개", "🪴"], ["umbrella", "작은 우산", "☂️"], ["letter", "편지", "💌"]]),
  ...group("expression", 5, [["smile", "기본 미소", "😊"], ["wink", "윙크", "😉"], ["happy", "행복", "😄"], ["calm", "평온", "😌"], ["rest", "눈 감고 휴식", "😴"], ["cheer", "따뜻한 응원", "🤗"]]),
  ...group("background", 1, [["garden", "동백꽃 정원", "🌺"], ["forest", "숲속의 휴식", "🌿"], ["cafe", "따뜻한 카페", "☕"], ["lavender", "라벤더의 오후", "💜"], ["seaside", "바닷가", "🌊"], ["starlit", "별이 빛나는 밤", "🌌"], ["winter-garden", "눈 내리는 겨울 정원", "❄️"], ["sunny-window", "햇살 가득한 창가", "☀️"]]),
  ...group("companion", 10, [["butterfly", "나비", "🦋"], ["rabbit", "토끼", "🐇"], ["cat", "고양이", "🐈"], ["bird", "작은 새", "🐦"], ["puppy", "강아지", "🐶"]]),
  ...group("effect", 11, [["petals", "꽃잎", "🌸"], ["hearts", "작은 하트", "💕"], ["sunbeams", "햇살", "✨"], ["fireflies", "반딧불이", "🟡"], ["starlight", "별빛", "✦"], ["snowflakes", "눈송이", "❄️"]]),
];

export const avatarCategories: Array<{ id: AvatarCategory; label: string }> = [
  { id: "hat", label: "모자" }, { id: "glasses", label: "안경" }, { id: "outfit", label: "의상" }, { id: "accessory", label: "액세서리" }, { id: "hand", label: "손 소품" }, { id: "expression", label: "표정" }, { id: "background", label: "배경" }, { id: "companion", label: "동반 친구" }, { id: "effect", label: "장식 효과" },
];

const defaultTransforms: Record<Exclude<AvatarCategory, "background">, AvatarTransform> = {
  hat: { x: 50, y: 18, scale: 1 }, glasses: { x: 50, y: 42, scale: 1 }, outfit: { x: 36, y: 70, scale: 1 }, accessory: { x: 78, y: 30, scale: 1 }, hand: { x: 80, y: 65, scale: 1 }, expression: { x: 50, y: 42, scale: 1 }, companion: { x: 84, y: 78, scale: 1 }, effect: { x: 80, y: 18, scale: 1 },
};
export const getDefaultAvatarTransform = (category: AvatarCategory): AvatarTransform => defaultTransforms[category as Exclude<AvatarCategory, "background">] || { x: 50, y: 50, scale: 1 };
export const defaultAvatarConfig = (): AvatarConfig => ({ name: "나의 동백이", items: { background: "garden", expression: "smile" }, transforms: {}, saved: false });
export const getAvatarStorageKey = (accountId?: string) => `${AVATAR_STORAGE_PREFIX}${accountId || "guest"}`;
export function readAvatarConfig(accountId?: string): AvatarConfig { try { const raw = window.localStorage.getItem(getAvatarStorageKey(accountId)); if (!raw) return defaultAvatarConfig(); const parsed = JSON.parse(raw) as Partial<AvatarConfig>; return { ...defaultAvatarConfig(), ...parsed, items: { ...defaultAvatarConfig().items, ...(parsed.items || {}) }, transforms: { ...(parsed.transforms || {}) } }; } catch { return defaultAvatarConfig(); } }
export function saveAvatarConfig(accountId: string | undefined, config: AvatarConfig) { try { window.localStorage.setItem(getAvatarStorageKey(accountId), JSON.stringify({ name: config.name, items: config.items, transforms: config.transforms, saved: true })); window.dispatchEvent(new CustomEvent(AVATAR_UPDATED_EVENT)); } catch { /* session continues when storage is unavailable */ } }
export function clearAvatarConfig(accountId?: string) { try { window.localStorage.removeItem(getAvatarStorageKey(accountId)); window.dispatchEvent(new CustomEvent(AVATAR_UPDATED_EVENT)); } catch { /* optional storage */ } }
export const getAvatarItem = (category: AvatarCategory, id?: string) => avatarItems.find((item) => item.category === category && item.id === id);
