import { beforeEach, describe, expect, it } from "vitest";
import { avatarItems, clearAvatarConfig, defaultAvatarConfig, getAvatarStorageKey, readAvatarConfig, saveAvatarConfig } from "@/features/healing/avatar";

describe("HEAL avatar", () => {
  beforeEach(() => window.localStorage.clear());

  it("registers the requested 62 selectable items", () => {
    expect(avatarItems).toHaveLength(62);
    expect(new Set(avatarItems.map((item) => item.id)).size).toBe(62);
    expect(avatarItems.every((item) => item.assetStatus === "temporary")).toBe(true);
  });

  it("keeps optional browser storage separated by account", () => {
    const config = { ...defaultAvatarConfig(), name: "봄이", items: { ...defaultAvatarConfig().items, hat: "flower-crown" }, saved: false };
    saveAvatarConfig("account-a", config);
    expect(readAvatarConfig("account-a").name).toBe("봄이");
    expect(readAvatarConfig("account-b").name).toBe("나의 동백이");
    expect(window.localStorage.getItem(getAvatarStorageKey("account-a"))).toContain("flower-crown");
    clearAvatarConfig("account-a");
    expect(readAvatarConfig("account-a").name).toBe("나의 동백이");
  });
});
