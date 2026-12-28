import { dailyQuotes, type DailyQuote, quoteContentRegistry } from "./dailyQuotes";

export type QuoteCandidate = Omit<DailyQuote, "id" | "registeredAt" | "contentVersion" | "reviewStatus" | "active"> & { id?: string; reviewStatus?: "pending" | "approved"; active?: boolean };
export const QUOTE_TARGET_COUNT = 1095;

export function getQuoteRegistrySummary(quotes: DailyQuote[] = dailyQuotes) {
  return { ...quoteContentRegistry, total: quotes.length, active: quotes.filter((quote) => quote.active).length, pending: quotes.filter((quote) => quote.reviewStatus === "pending").length, duplicateIds: getDuplicateQuoteIds(quotes) };
}

export function searchQuotes(query: string, quotes: DailyQuote[] = dailyQuotes): DailyQuote[] {
  const normalized = query.trim().toLocaleLowerCase("ko-KR");
  if (!normalized) return quotes;
  return quotes.filter((quote) => [quote.text, quote.category, quote.sourceName, quote.author || ""].some((value) => value.toLocaleLowerCase("ko-KR").includes(normalized)));
}

export function getDuplicateQuoteIds(quotes: DailyQuote[]): string[] {
  const seen = new Set<string>();
  return quotes.filter((quote) => { if (seen.has(quote.text)) return true; seen.add(quote.text); return false; }).map((quote) => quote.id);
}

export function validateQuoteCandidates(candidates: QuoteCandidate[]): string[] {
  const errors: string[] = [];
  const texts = new Set(dailyQuotes.map((quote) => quote.text));
  candidates.forEach((candidate, index) => {
    if (!candidate.text.trim()) errors.push(`후보 ${index + 1}: 문구가 비어 있습니다.`);
    if (texts.has(candidate.text)) errors.push(`후보 ${index + 1}: 기존 문구와 정확히 중복됩니다.`);
    if (candidate.contentType === "self-authored" && candidate.author) errors.push(`후보 ${index + 1}: 자체 문구에 저자를 표시할 수 없습니다.`);
    if (candidate.contentType !== "self-authored" && !candidate.sourceName) errors.push(`후보 ${index + 1}: 외부 문구는 출처 확인이 필요합니다.`);
  });
  return errors;
}

export function toReviewExport(candidates: QuoteCandidate[]): string { return JSON.stringify({ schema: "dong100-heal-quote-candidate-v1", target: QUOTE_TARGET_COUNT, candidates }, null, 2); }
