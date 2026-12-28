import { gentleClosings, quoteSeeds } from "./quoteContent";

export const QUOTE_CONTENT_VERSION = "heal-quote-v1.0.0";
export const QUOTE_SOURCE = "동백 마음쉼터 · 자체 응원 문구";
export type QuoteReviewStatus = "approved" | "pending";
export type DailyQuote = {
  id: string;
  text: string;
  category: string;
  author: null;
  originalText: null;
  source: typeof QUOTE_SOURCE;
  sourceName: "DONG100 자체 콘텐츠";
  license: "기관 자체 작성";
  contentType: "self-authored";
  registeredAt: "2026-12-03";
  contentVersion: typeof QUOTE_CONTENT_VERSION;
  reviewStatus: QuoteReviewStatus;
  active: true;
};

export const dailyQuotes: DailyQuote[] = quoteSeeds.flatMap((seed, seedIndex) => gentleClosings.map((closing, closingIndex) => ({
  id: `heal-quote-${String(seedIndex * gentleClosings.length + closingIndex + 1).padStart(4, "0")}`,
  text: `${seed.text} ${closing}`,
  category: seed.category,
  author: null,
  originalText: null,
  source: QUOTE_SOURCE,
  sourceName: "DONG100 자체 콘텐츠",
  license: "기관 자체 작성",
  contentType: "self-authored",
  registeredAt: "2026-12-03",
  contentVersion: QUOTE_CONTENT_VERSION,
  reviewStatus: "approved",
  active: true,
})));

export const quoteContentRegistry = {
  version: QUOTE_CONTENT_VERSION,
  registeredAt: "2026-12-03",
  total: dailyQuotes.length,
  famousQuotes: 0,
  selfAuthored: dailyQuotes.length,
  pending: 0,
  active: dailyQuotes.length,
  sourcePolicy: "외부 출처 없이 기관 자체 작성 문구만 운영 노출",
};

function hashString(value: string): number {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function getKoreanDateKey(date: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
}

function dayNumberForKey(key: string): number {
  const [year, month, day] = key.split("-").map(Number);
  return Math.floor(Date.UTC(year, month - 1, day) / 86_400_000);
}

/** UID is a local deterministic salt only; it is never sent to a provider. */
export function getPersonalDailyQuote(accountId: string | undefined, date: Date = new Date(), offset = 0, quotes = dailyQuotes): DailyQuote {
  const safeQuotes = quotes.filter((quote) => quote.active && quote.reviewStatus === "approved");
  if (safeQuotes.length === 0) return dailyQuotes[0];
  const dayNumber = dayNumberForKey(getKoreanDateKey(date));
  const salt = hashString(accountId || "guest");
  const index = (Math.abs(dayNumber + salt + offset) % safeQuotes.length + safeQuotes.length) % safeQuotes.length;
  return safeQuotes[index];
}

export function getDailyQuote(date: Date = new Date()): DailyQuote {
  return getPersonalDailyQuote(undefined, date);
}

export function findQuoteById(id: string): DailyQuote | undefined { return dailyQuotes.find((quote) => quote.id === id); }
export function getDuplicateQuoteIds(quotes: DailyQuote[] = dailyQuotes): string[] {
  const seen = new Map<string, string>();
  return quotes.filter((quote) => { const previous = seen.get(quote.text); if (previous) return true; seen.set(quote.text, quote.id); return false; }).map((quote) => quote.id);
}
export function formatKoreanDate(date: Date = new Date()): string {
  return new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", year: "numeric", month: "long", day: "numeric", weekday: "long" }).format(date);
}
