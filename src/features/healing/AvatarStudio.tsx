import { useMemo, useState } from "react";
import { RotateCcw, Save, ShieldCheck, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AvatarDisplay } from "./AvatarDisplay";
import { avatarCategories, avatarItems, clearAvatarConfig, defaultAvatarConfig, saveAvatarConfig, type AvatarCategory, type AvatarConfig } from "./avatar";
import "./avatar.css";

export function AvatarStudio({ accountId, initialConfig, onSaved }: { accountId?: string; initialConfig?: AvatarConfig; onSaved?: (config: AvatarConfig) => void }) {
  const [config, setConfig] = useState<AvatarConfig>(() => initialConfig || defaultAvatarConfig());
  const [category, setCategory] = useState<AvatarCategory>("hat");
  const items = useMemo(() => avatarItems.filter((item) => item.category === category), [category]);
  const selected = config.items[category];
  const toggle = (id: string) => setConfig((current) => ({ ...current, items: { ...current.items, [category]: current.items[category] === id ? undefined : id } }));
  const reset = () => setConfig(defaultAvatarConfig());
  const save = () => { saveAvatarConfig(accountId, config); const next = { ...config, saved: true }; setConfig(next); onSaved?.(next); };
  return <section className="avatar-studio" aria-label="나만의 동백이 꾸미기"><div className="avatar-studio-header"><div><p className="healing-eyebrow">나만의 동백이</p><h2 className="healing-title">오늘의 동백이를 꾸며볼까요?</h2><p className="healing-muted">모든 기본 아이템을 자유롭게 사용할 수 있어요. 꾸미기는 업무 평가와 무관합니다.</p></div><ShieldCheck className="avatar-privacy-icon" /></div><div className="avatar-studio-layout"><div className="avatar-preview-panel"><AvatarDisplay config={config} /><label className="avatar-name-field">아바타 이름<input value={config.name} maxLength={24} onChange={(event) => setConfig((current) => ({ ...current, name: event.target.value }))} /></label></div><div className="avatar-options-panel"><div className="avatar-category-tabs" role="tablist" aria-label="아바타 아이템 분류">{avatarCategories.map((item) => <button key={item.id} type="button" role="tab" aria-selected={category === item.id} className={category === item.id ? "avatar-category-active" : ""} onClick={() => setCategory(item.id)}>{item.label}</button>)}</div><div className="avatar-item-grid">{items.map((item) => <button type="button" key={item.id} className={`avatar-item-card ${selected === item.id ? "avatar-item-selected" : ""}`} onClick={() => toggle(item.id)} aria-pressed={selected === item.id}><span className="avatar-item-visual">{item.visual}</span><strong>{item.label}</strong><small>{item.assetStatus === "temporary" ? "스타일 시안" : "공식 자산"}</small></button>)}</div>{category === "expression" && <p className="avatar-asset-note">현재 공식 원본은 한 가지 얼굴 표정만 제공합니다. 표정 선택은 설정으로 저장되며, 별도 얼굴 자산 확보 전까지 원본 얼굴 위에 겹쳐 그리지 않습니다.</p>}</div></div><div className="avatar-studio-actions"><p><span>저장 범위:</span> 이름과 꾸미기 선택만 현재 브라우저에 저장됩니다.</p><div><Button variant="outline" onClick={reset}><RotateCcw /> 초기화</Button><Button variant="outline" onClick={() => { clearAvatarConfig(accountId); reset(); }}><Trash2 /> 저장 기록 삭제</Button><Button onClick={save}><Save /> 저장하기</Button></div></div></section>;
}
