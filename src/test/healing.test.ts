import { describe, expect, it } from "vitest";
import { encouragements, getDailyEncouragement, getTimeGreeting, moodOptions, recommendations } from "@/features/healing/content";
import { getBreathPhase, getRecommendedMoodCopy, getRemainingSeconds } from "@/features/healing/healing";

describe("DONG100-HEAL content", () => {
  it("has the required five optional moods and at least 100 encouragement cards", () => {
    expect(moodOptions).toHaveLength(5);
    expect(encouragements.length).toBeGreaterThanOrEqual(100);
  });

  it("keeps recommendations tied to each mood", () => {
    for (const mood of moodOptions) expect(recommendations[mood.id].length).toBeGreaterThan(0);
    expect(getRecommendedMoodCopy(null)).toContain("고르지 않아도");
  });

  it("selects time-of-day greetings and a deterministic daily card", () => {
    expect(getTimeGreeting(9).title).toContain("아침");
    expect(getTimeGreeting(15).title).toContain("잘하고");
    const date = new Date("2026-12-03T09:00:00+09:00");
    expect(getDailyEncouragement(date)).toBe(getDailyEncouragement(date));
  });
});

describe("DONG100-HEAL timers", () => {
  it("uses the gentle 4-in and 6-out rhythm without holding breath", () => {
    expect(getBreathPhase(0)).toBe("inhale");
    expect(getBreathPhase(3.9)).toBe("inhale");
    expect(getBreathPhase(4)).toBe("exhale");
    expect(getBreathPhase(8)).toBe("exhale");
    expect(getBreathPhase(10)).toBe("inhale");
  });

  it("never returns a negative remaining time", () => {
    expect(getRemainingSeconds(60, 1_000, 31_001)).toBe(30);
    expect(getRemainingSeconds(60, 1_000, 100_000)).toBe(0);
    expect(getRemainingSeconds(60, null, 100_000)).toBe(60);
  });
});
