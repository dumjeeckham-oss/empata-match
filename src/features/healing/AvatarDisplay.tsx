import { getAvatarItem, type AvatarConfig } from "./avatar";
import characterImage from "@/assets/dongbaek-character-transparent.png";
import "./avatar.css";

// The official character asset already contains its face. Keep expression choices
// in the config/UI, but do not draw temporary emoji layers over the official face.
const layerCategories = ["background", "outfit", "glasses", "hat", "accessory", "hand", "companion", "effect"] as const;

export function AvatarDisplay({ config, size = "large" }: { config: AvatarConfig; size?: "small" | "large" }) {
  const background = getAvatarItem("background", config.items.background);
  return <div className={`avatar-stage avatar-stage-${size} avatar-bg-${background?.id || "garden"}`} aria-label={`${config.name} 미리보기`}>
    <div className="avatar-stage-label">{background?.visual} {background?.label}</div>
    <img className="avatar-base" src={characterImage} alt="공식 동백 캐릭터" />
    {layerCategories.filter((category) => category !== "background").map((category) => { const item = getAvatarItem(category, config.items[category]); return item ? <span key={category} className={`avatar-layer avatar-layer-${category}`} title={item.label} aria-hidden="true">{item.visual}</span> : null; })}
    <span className="avatar-name">{config.name}</span>
  </div>;
}
