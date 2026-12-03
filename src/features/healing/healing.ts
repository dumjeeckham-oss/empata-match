import type { HealingMood } from "./content";

export const BREATH_PATTERN = { inhaleSeconds: 4, exhaleSeconds: 6 } as const;

export function getBreathPhase(elapsedSeconds: number): "inhale" | "exhale" {
  const cycleSeconds = BREATH_PATTERN.inhaleSeconds + BREATH_PATTERN.exhaleSeconds;
  return Math.max(0, elapsedSeconds) % cycleSeconds < BREATH_PATTERN.inhaleSeconds ? "inhale" : "exhale";
}

export function getRecommendedMoodCopy(mood: HealingMood | null): string {
  if (mood === "hard") return "지금은 쉬어도 괜찮아요. 혼자 감당하지 않아도 됩니다.";
  if (mood === "tired") return "애쓴 마음을 잠깐 내려놓고, 내 호흡을 돌아봐요.";
  if (mood === "good") return "좋은 마음을 천천히 음미하며 오늘을 이어가요.";
  if (mood === "okay") return "괜찮은 지금, 작은 회복 하나를 골라보세요.";
  if (mood === "flat") return "특별한 답을 찾지 않아도 괜찮아요. 잠깐 멈춰도 돼요.";
  return "오늘의 마음을 고르지 않아도 모든 휴식 기능을 이용할 수 있어요.";
}

export function getRemainingSeconds(totalSeconds: number, startedAt: number | null, now: number): number {
  if (startedAt === null) return totalSeconds;
  return Math.max(0, totalSeconds - Math.floor((now - startedAt) / 1000));
}
