import { beforeEach, describe, expect, it } from "vitest";
import { APP_THEMES, clearAppTheme, DEFAULT_APP_THEME, readAppTheme, saveAppTheme } from "@/lib/appThemes";

describe("DONG100 업무 화면 테마", () => {
  beforeEach(() => window.localStorage.clear());

  it("provides the six requested app themes", () => {
    expect(APP_THEMES).toHaveLength(6);
    expect(new Set(APP_THEMES.map((theme) => theme.id)).size).toBe(6);
  });

  it("keeps optional browser storage separated by account", () => {
    saveAppTheme("account-a", "sage-garden");
    saveAppTheme("account-b", "comfortable-night");
    expect(readAppTheme("account-a")).toBe("sage-garden");
    expect(readAppTheme("account-b")).toBe("comfortable-night");
    expect(readAppTheme("account-c")).toBe(DEFAULT_APP_THEME);
    clearAppTheme("account-a");
    expect(readAppTheme("account-a")).toBe(DEFAULT_APP_THEME);
  });

  it("falls back safely when storage contains an unknown value", () => {
    window.localStorage.setItem("dongbaek.app-theme.v1:account-a", "not-a-theme");
    expect(readAppTheme("account-a")).toBe(DEFAULT_APP_THEME);
  });
});
