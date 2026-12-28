import { describe, expect, it } from "vitest";
import { getQuoteRegistrySummary, QUOTE_TARGET_COUNT, searchQuotes, toReviewExport, validateQuoteCandidates } from "@/features/healing/quoteAdmin";
import { dailyQuotes } from "@/features/healing/dailyQuotes";

describe("HEAL-QUOTE content review utilities", () => {
  it("reports the current approved registry without pretending to meet the target", () => {
    const summary = getQuoteRegistrySummary();
    expect(summary.total).toBe(dailyQuotes.length);
    expect(summary.total).toBeLessThan(QUOTE_TARGET_COUNT);
    expect(summary.duplicateIds).toEqual([]);
  });

  it("searches locally and rejects exact duplicates", () => {
    expect(searchQuotes("휴식").length).toBeGreaterThan(0);
    expect(validateQuoteCandidates([{ ...dailyQuotes[0], id: undefined, reviewStatus: "pending", active: false }]).join(" ")).toContain("기존 문구와 정확히 중복됩니다.");
    expect(toReviewExport([])).toContain("dong100-heal-quote-candidate-v1");
  });
});
