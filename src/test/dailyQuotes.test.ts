import { describe, expect, it } from "vitest";
import { dailyQuotes, formatKoreanDate, getDailyQuote, getDuplicateQuoteIds, getKoreanDateKey, getPersonalDailyQuote, quoteContentRegistry } from "@/features/healing/dailyQuotes";

describe("daily healing quotes", () => {
  it("contains 366 self-authored entries with a source label", () => {
    expect(dailyQuotes).toHaveLength(366);
    expect(new Set(dailyQuotes.map((quote) => quote.text)).size).toBe(366);
    expect(dailyQuotes.every((quote) => quote.source.includes("자체 응원 문구"))).toBe(true);
    expect(dailyQuotes.every((quote) => quote.reviewStatus === "approved" && quote.active)).toBe(true);
    expect(quoteContentRegistry.selfAuthored).toBe(366);
    expect(getDuplicateQuoteIds()).toHaveLength(0);
  });

  it("is stable for the same Asia/Seoul day", () => {
    const beforeMidnightUtc = new Date("2026-12-02T23:30:00.000Z");
    const afterMidnightUtc = new Date("2026-12-03T00:30:00.000Z");
    expect(getKoreanDateKey(beforeMidnightUtc)).toBe("2026-12-03");
    expect(getDailyQuote(beforeMidnightUtc)).toEqual(getDailyQuote(new Date("2026-12-03T08:00:00+09:00")));
    expect(getKoreanDateKey(afterMidnightUtc)).toBe("2026-12-03");
    expect(formatKoreanDate(beforeMidnightUtc)).toContain("2026년 12월 3일");
  });

  it("selects deterministically per account without using emotion or usage data", () => {
    const date = new Date("2026-12-03T08:00:00+09:00");
    expect(getPersonalDailyQuote("account-a", date)).toEqual(getPersonalDailyQuote("account-a", date));
    expect(getPersonalDailyQuote("account-a", date).id).not.toBe(getPersonalDailyQuote("account-a", new Date("2026-12-04T08:00:00+09:00")).id);
    expect(getPersonalDailyQuote("account-a", date, 0).id).not.toBe(getPersonalDailyQuote("account-a", date, 1).id);
  });
});
