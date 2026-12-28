import { useRef, useState } from "react";
import { getAvatarItem, getDefaultAvatarTransform, type AvatarConfig, type AvatarTransform } from "./avatar";
import characterImage from "@/assets/dongbaek-character-transparent.png";
import "./avatar.css";

// The official character image already contains the face and expression.
// Do not place temporary emoji expressions over it: they shift the face and
// make the official character look misaligned. Expression choices remain
// configurable until dedicated face assets are available, but are not drawn.
const layerCategories = ["background", "outfit", "glasses", "hat", "accessory", "hand", "companion", "effect"] as const;

export function AvatarDisplay({ config, size = "large", editable = false, selectedItemId, onSelectItem, onTransformChange }: { config: AvatarConfig; size?: "small" | "large"; editable?: boolean; selectedItemId?: string; onSelectItem?: (id: string) => void; onTransformChange?: (id: string, transform: AvatarTransform) => void }) {
  const stageRef = useRef<HTMLDivElement>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const background = getAvatarItem("background", config.items.background);
  const moveItem = (event: React.PointerEvent<HTMLSpanElement>, id: string) => {
    if (!editable || draggingId !== id || !stageRef.current || !onTransformChange) return;
    const rect = stageRef.current.getBoundingClientRect();
    const current = config.transforms[id] || getDefaultAvatarTransform(getAvatarItem("hat", id)?.category || getAvatarItem("glasses", id)?.category || getAvatarItem("outfit", id)?.category || getAvatarItem("accessory", id)?.category || getAvatarItem("hand", id)?.category || getAvatarItem("expression", id)?.category || getAvatarItem("companion", id)?.category || "effect");
    onTransformChange(id, { ...current, x: Math.max(4, Math.min(96, ((event.clientX - rect.left) / rect.width) * 100)), y: Math.max(4, Math.min(92, ((event.clientY - rect.top) / rect.height) * 100)) });
  };
  return <div ref={stageRef} className={`avatar-stage avatar-stage-${size} avatar-bg-${background?.id || "garden"} ${editable ? "avatar-stage-editable" : ""}`} aria-label={`${config.name} 미리보기`}>
    <div className="avatar-stage-label">{background?.visual} {background?.label}</div>
    <img className="avatar-base" src={characterImage} alt="공식 동백 캐릭터" />
    {layerCategories.filter((category) => category !== "background").map((category) => { const item = getAvatarItem(category, config.items[category]); if (!item) return null; const transform = config.transforms[item.id] || getDefaultAvatarTransform(category); return <span key={category} className={`avatar-layer avatar-layer-${category} ${editable && selectedItemId === item.id ? "avatar-layer-editable-selected" : ""}`} title={item.label} aria-label={`${item.label} 레이어`} style={editable ? { left: `${transform.x}%`, top: `${transform.y}%`, transform: `translate(-50%, -50%) scale(${transform.scale})` } : undefined} onClick={editable ? (event) => { event.stopPropagation(); onSelectItem?.(item.id); } : undefined} onPointerDown={editable ? (event) => { event.currentTarget.setPointerCapture(event.pointerId); setDraggingId(item.id); onSelectItem?.(item.id); } : undefined} onPointerMove={editable ? (event) => moveItem(event, item.id) : undefined} onPointerUp={editable ? () => setDraggingId(null) : undefined}>{item.visual}</span>; })}
    <span className="avatar-name">{config.name}</span>
  </div>;
}
