import { Check, Palette } from "lucide-react";
import { healingThemes, type HealingTheme } from "./themes";
import "./themePicker.css";

type Props = { theme: HealingTheme; remember: boolean; onChange: (theme: HealingTheme, remember: boolean) => void };

export function ThemePicker({ theme, remember, onChange }: Props) {
  return <details className="healing-theme-picker">
    <summary><Palette className="h-4 w-4" /> 분위기 바꾸기</summary>
    <div className="healing-theme-panel">
      <p className="healing-theme-panel-title">나에게 맞는 쉼의 분위기</p>
      <div className="healing-theme-options" role="group" aria-label="마음쉼터 테마">
        {healingThemes.map((item) => <button type="button" key={item.id} className={`healing-theme-option ${theme === item.id ? "healing-theme-option-active" : ""}`} onClick={() => onChange(item.id, remember)} aria-pressed={theme === item.id}><span aria-hidden="true">{item.icon}</span><span><strong>{item.label}</strong><small>{item.description}</small></span>{theme === item.id && <Check className="h-4 w-4" />}</button>)}
      </div>
      <label className="healing-theme-remember"><input type="checkbox" checked={remember} onChange={(event) => onChange(theme, event.target.checked)} /> 이 테마를 이 브라우저에 기억하기</label>
      <p className="healing-theme-storage-note">테마만 브라우저에 저장됩니다. 감정과 작성 내용은 저장하지 않아요.</p>
    </div>
  </details>;
}
