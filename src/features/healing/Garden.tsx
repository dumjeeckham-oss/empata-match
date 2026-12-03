import { useEffect, useMemo, useRef, useState } from "react";
import { Moon, Move, RotateCcw, Save, Sun, Trash2, TreePine } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { EMPTY_GARDEN, gardenFlowerColors, gardenItemCatalog, gardenSeasonLabels, type GardenItem, type GardenItemType, type GardenSeason, type GardenState } from "./types";

const gardenStoragePrefix = "dong100-healing-garden-v1";

function readGarden(storageKey: string | null): GardenState {
  if (!storageKey) return EMPTY_GARDEN;
  try {
    const saved = window.localStorage.getItem(storageKey);
    if (!saved) return EMPTY_GARDEN;
    const parsed = JSON.parse(saved) as GardenState;
    return { ...EMPTY_GARDEN, ...parsed, items: Array.isArray(parsed.items) ? parsed.items : [] };
  } catch { return EMPTY_GARDEN; }
}

export function Garden({ accountId }: { accountId?: string }) {
  const storageKey = accountId ? `${gardenStoragePrefix}:${accountId}` : null;
  const [garden, setGarden] = useState<GardenState>(() => readGarden(storageKey));
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedType, setSelectedType] = useState<GardenItemType>("flower");
  const [selectedColor, setSelectedColor] = useState(gardenFlowerColors[0]);
  const [storageEnabled, setStorageEnabled] = useState(false);
  const [watered, setWatered] = useState<string[]>([]);
  const canvasRef = useRef<HTMLDivElement>(null);

  useEffect(() => { setGarden(readGarden(storageKey)); setSelectedId(null); setStorageEnabled(false); }, [storageKey]);
  const selectedItem = garden.items.find((item) => item.id === selectedId);
  const currentCatalog = gardenItemCatalog.find((item) => item.type === selectedType);
  const selectedCatalog = useMemo(() => gardenItemCatalog.find((item) => item.type === selectedItem?.type), [selectedItem]);

  const addItem = (type: GardenItemType) => {
    const id = `${type}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const item: GardenItem = { id, type, x: 50, y: 52, color: type === "flower" ? selectedColor : undefined, size: "small" };
    setGarden((current) => ({ ...current, items: [...current.items, item] }));
    setSelectedId(id);
  };
  const updateSelected = (changes: Partial<GardenItem>) => setGarden((current) => ({ ...current, items: current.items.map((item) => item.id === selectedId ? { ...item, ...changes } : item) }));
  const moveTo = (x: number, y: number) => { if (selectedId) updateSelected({ x, y }); };
  const deleteSelected = () => { if (selectedId) { setGarden((current) => ({ ...current, items: current.items.filter((item) => item.id !== selectedId) })); setSelectedId(null); } };
  const reset = () => { setGarden(EMPTY_GARDEN); setSelectedId(null); setWatered([]); if (storageKey) window.localStorage.removeItem(storageKey); };
  const save = () => { if (!storageKey) return; try { window.localStorage.setItem(storageKey, JSON.stringify(garden)); setStorageEnabled(true); } catch { setStorageEnabled(false); } };
  const clearSaved = () => { if (storageKey) window.localStorage.removeItem(storageKey); setStorageEnabled(false); };
  const onCanvasClick = (event: React.MouseEvent<HTMLDivElement>) => { const rect = event.currentTarget.getBoundingClientRect(); moveTo(Math.round(((event.clientX - rect.left) / rect.width) * 100), Math.round(((event.clientY - rect.top) / rect.height) * 100)); };
  const onDrop = (event: React.DragEvent<HTMLDivElement>) => { event.preventDefault(); const type = event.dataTransfer.getData("text/garden-type") as GardenItemType; if (type) addItem(type); };

  return <div className="space-y-4"><div className="flex flex-wrap items-start justify-between gap-3"><div><p className="healing-eyebrow">나의 동백정원</p><h2 className="healing-title">작은 마음의 정원을 가꿔요</h2><p className="healing-muted">장식을 고른 뒤 정원을 누르면 원하는 곳에 놓입니다. 점수와 순위는 없어요.</p></div><div className="flex flex-wrap gap-2"><Button variant="outline" size="sm" onClick={reset}><RotateCcw /> 초기화</Button>{storageKey && <><Button variant="outline" size="sm" onClick={save}><Save /> {storageEnabled ? "저장됨" : "이 브라우저에 저장"}</Button>{storageEnabled && <Button variant="ghost" size="sm" onClick={clearSaved}>저장 삭제</Button>}</>}</div></div>
    <div className="healing-garden-toolbar"><div className="flex flex-wrap items-center gap-2"><span className="healing-toolbar-label">시간</span><Button size="sm" variant={garden.time === "day" ? "secondary" : "outline"} onClick={() => setGarden((current) => ({ ...current, time: "day" }))}><Sun /> 낮</Button><Button size="sm" variant={garden.time === "night" ? "secondary" : "outline"} onClick={() => setGarden((current) => ({ ...current, time: "night" }))}><Moon /> 밤</Button></div><div className="flex flex-wrap items-center gap-2"><span className="healing-toolbar-label">계절</span>{(Object.keys(gardenSeasonLabels) as GardenSeason[]).map((season) => <Button key={season} size="sm" variant={garden.season === season ? "secondary" : "outline"} onClick={() => setGarden((current) => ({ ...current, season }))}>{gardenSeasonLabels[season]}</Button>)}</div></div>
    <div ref={canvasRef} className={cn("healing-garden-canvas", `healing-garden-${garden.season}`, garden.time === "night" && "healing-garden-night")} onClick={onCanvasClick} onDragOver={(event) => event.preventDefault()} onDrop={onDrop} aria-label="동백정원 배치 공간"><div className="healing-garden-sun" /><div className="healing-garden-path" /><div className="healing-garden-water" />{garden.items.map((item) => { const catalog = gardenItemCatalog.find((entry) => entry.type === item.type); return <button key={item.id} draggable className={cn("healing-garden-item", selectedId === item.id && "healing-garden-item-selected", item.size === "large" && "healing-garden-item-large")} style={{ left: `${item.x}%`, top: `${item.y}%`, ...(item.type === "flower" ? { color: item.color } : {}) }} onClick={(event) => { event.stopPropagation(); setSelectedId(item.id); }} onDragStart={(event) => { setSelectedId(item.id); event.dataTransfer.setData("text/garden-id", item.id); }} onDragEnd={(event) => { const rect = canvasRef.current?.getBoundingClientRect(); if (!rect || !selectedId) return; moveTo(Math.round(((event.clientX - rect.left) / rect.width) * 100), Math.round(((event.clientY - rect.top) / rect.height) * 100)); }} aria-label={`${catalog?.label || "장식"}${watered.includes(item.id) ? " 물을 줌" : ""}`}>{catalog?.emoji || "🌿"}{watered.includes(item.id) && <span className="healing-water-drop">💧</span>}</button>; })}<div className="healing-garden-sign"><TreePine /> 동백 마음쉼터</div></div>
    <div className="grid gap-4 lg:grid-cols-[1fr_18rem]"><div className="healing-garden-palette"><div className="flex items-center justify-between gap-2"><div><p className="healing-eyebrow">장식 고르기</p><p className="healing-muted text-sm">드래그하거나 버튼을 눌러 추가하세요.</p></div><Move className="h-5 w-5 text-[#315D4C]" /></div><div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-4 xl:grid-cols-6">{gardenItemCatalog.map((item) => <button key={item.type} draggable className={cn("healing-garden-catalog", selectedType === item.type && "healing-choice-active")} onClick={() => { setSelectedType(item.type); addItem(item.type); }} onDragStart={(event) => event.dataTransfer.setData("text/garden-type", item.type)}><span>{item.emoji}</span><small>{item.label}</small></button>)}</div><div className="mt-3 flex flex-wrap items-center gap-2"><span className="healing-toolbar-label">동백꽃 색</span>{gardenFlowerColors.map((color) => <button key={color} aria-label={`꽃 색상 ${color}`} className={cn("healing-garden-color", selectedColor === color && "healing-garden-color-selected")} style={{ backgroundColor: color }} onClick={() => { setSelectedColor(color); if (selectedItem?.type === "flower") updateSelected({ color }); }} />)}</div></div><div className="healing-card !p-4"><p className="healing-eyebrow">선택한 장식</p><p className="mt-1 font-bold text-[#315D4C]">{selectedCatalog?.label || currentCatalog?.label || "아직 선택하지 않았어요"}</p>{selectedId && <div className="mt-3 flex flex-wrap gap-2"><Button size="sm" variant="secondary" onClick={() => setWatered((current) => current.includes(selectedId) ? current : [...current, selectedId])}>물 주기</Button><Button size="sm" variant="outline" onClick={() => updateSelected({ size: selectedItem?.size === "large" ? "small" : "large" })}>크기 바꾸기</Button><Button size="sm" variant="outline" onClick={deleteSelected}><Trash2 /> 삭제</Button></div>}<p className="mt-3 text-xs leading-5 text-muted-foreground">{storageKey ? "저장은 선택 사항이며 이 계정의 브라우저 키에만 저장됩니다." : "로그인 계정이 확인될 때까지 세션에서만 유지됩니다."}</p></div></div></div>;
}
