import { useEffect, useState } from "react";
import { Palette } from "lucide-react";
import { APP_THEMES, clearAppTheme, DEFAULT_APP_THEME, type AppThemeId, readAppTheme, saveAppTheme } from "@/lib/appThemes";
import { cn } from "@/lib/utils";

type AppThemePickerProps = {
  accountId?: string;
  theme?: AppThemeId;
  onThemeChange?: (theme: AppThemeId) => void;
};

const AppThemePicker = ({ accountId, theme: controlledTheme, onThemeChange }: AppThemePickerProps) => {
  const [theme, setTheme] = useState<AppThemeId>(() => readAppTheme(accountId));
  const selectedTheme = controlledTheme ?? theme;

  useEffect(() => {
    setTheme(readAppTheme(accountId));
  }, [accountId]);

  const changeTheme = (nextTheme: AppThemeId) => {
    setTheme(nextTheme);
    saveAppTheme(accountId, nextTheme);
    onThemeChange?.(nextTheme);
  };

  const resetTheme = () => {
    clearAppTheme(accountId);
    setTheme(DEFAULT_APP_THEME);
    onThemeChange?.(DEFAULT_APP_THEME);
  };

  return (
    <details className="app-theme-picker">
      <summary className="app-theme-trigger" aria-label="업무 화면 테마 선택">
        <Palette className="h-4 w-4" aria-hidden="true" />
        <span className="hidden sm:inline">화면 테마</span>
      </summary>
      <div className="app-theme-menu" role="group" aria-label="업무 화면 테마">
        <p className="app-theme-menu-title">업무 화면 분위기</p>
        {APP_THEMES.map((item) => (
          <button
            key={item.id}
            type="button"
            className={cn("app-theme-option", selectedTheme === item.id && "app-theme-option-selected")}
            onClick={() => changeTheme(item.id)}
            aria-pressed={selectedTheme === item.id}
          >
            <span className="app-theme-swatches" aria-hidden="true">
              <i style={{ backgroundColor: item.swatches[0] }} />
              <i style={{ backgroundColor: item.swatches[1] }} />
            </span>
            <span>
              <strong>{item.label}</strong>
              <small>{item.description}</small>
            </span>
          </button>
        ))}
        <button type="button" className="app-theme-reset" onClick={resetTheme}>
          기본 테마로 복원
        </button>
        <p className="app-theme-note">이 설정은 현재 브라우저에만 저장됩니다.</p>
      </div>
    </details>
  );
};

export default AppThemePicker;
