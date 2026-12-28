import { useMemo, useState } from "react";
import { Download, Search, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { useAuth } from "@/hooks/useAuth";
import { QUOTE_TARGET_COUNT, getQuoteRegistrySummary, searchQuotes, toReviewExport, validateQuoteCandidates, type QuoteCandidate } from "@/features/healing/quoteAdmin";

const QuoteAdmin = () => {
  const { role } = useAuth();
  const [query, setQuery] = useState("");
  const [candidateText, setCandidateText] = useState("");
  const [candidateCategory, setCandidateCategory] = useState("휴식과 회복");
  const [candidates, setCandidates] = useState<QuoteCandidate[]>([]);
  const summary = getQuoteRegistrySummary();
  const results = useMemo(() => searchQuotes(query).slice(0, 40), [query]);

  if (role !== "admin") return <Card><CardContent className="p-8 text-center">관리자 권한이 있는 계정만 명언 콘텐츠 관리 화면을 사용할 수 있습니다.</CardContent></Card>;

  const addCandidate = () => {
    const candidate: QuoteCandidate = { text: candidateText.trim(), category: candidateCategory, author: null, originalText: null, source: "동백 마음쉼터 · 자체 응원 문구", sourceName: "DONG100 자체 콘텐츠", license: "기관 자체 작성", contentType: "self-authored", active: false };
    if (validateQuoteCandidates([...candidates, candidate]).length > 0) return;
    setCandidates((items) => [...items, candidate]);
    setCandidateText("");
  };

  const downloadReview = () => {
    const blob = new Blob([toReviewExport(candidates)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "dong100-heal-quote-candidates.json";
    anchor.click();
    URL.revokeObjectURL(url);
  };

  return <div className="space-y-5"><div><p className="text-sm font-semibold text-primary">콘텐츠 운영 도구 · Firebase 신규 컬렉션 없음</p><h1 className="page-header mb-1">오늘의 명언 관리</h1><p className="text-sm text-muted-foreground">작성한 후보는 현재 세션에서만 검토하며, 운영 문구에 자동 반영하지 않습니다.</p></div><div className="grid gap-3 sm:grid-cols-4"><Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">현재 문구</p><strong className="text-2xl">{summary.total}</strong></CardContent></Card><Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">자체 작성</p><strong className="text-2xl">{summary.selfAuthored}</strong></CardContent></Card><Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">목표</p><strong className="text-2xl">{QUOTE_TARGET_COUNT}</strong></CardContent></Card><Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">후보</p><strong className="text-2xl">{candidates.length}</strong></CardContent></Card></div><Card><CardHeader><CardTitle>검토 후보 추가</CardTitle><CardDescription>출처가 확인되지 않은 유명인 명언은 추가하지 않습니다. 이 화면의 후보는 저장·배포되지 않습니다.</CardDescription></CardHeader><CardContent className="space-y-3"><Input value={candidateText} onChange={(event) => setCandidateText(event.target.value)} placeholder="자체 작성 응원 문구" aria-label="새 명언 후보" /><div className="flex flex-wrap gap-2"><Input className="max-w-xs" value={candidateCategory} onChange={(event) => setCandidateCategory(event.target.value)} aria-label="명언 카테고리" /><Button onClick={addCandidate} disabled={!candidateText.trim()}>후보 추가</Button><Button variant="outline" onClick={downloadReview} disabled={!candidates.length}><Download /> JSON 내보내기</Button></div>{candidates.length > 0 && <div className="space-y-2 rounded-lg bg-muted p-3">{candidates.map((candidate, index) => <p key={`${candidate.text}-${index}`} className="text-sm">{candidate.text} <Badge variant="outline">검토 대기</Badge></p>)}</div>}</CardContent></Card><Card><CardHeader><CardTitle>현재 문구 검색</CardTitle><CardDescription>버전 {summary.version} · 최근 갱신 {summary.registeredAt}</CardDescription></CardHeader><CardContent><div className="relative mb-4"><Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" /><Input className="pl-9" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="문구·카테고리·출처 검색" /></div><div className="max-h-[32rem] space-y-2 overflow-auto">{results.map((quote) => <div key={quote.id} className="rounded-lg border bg-card p-3"><p className="text-sm">“{quote.text}”</p><p className="mt-1 text-xs text-muted-foreground">{quote.category} · {quote.sourceName} · {quote.license}</p></div>)}</div></CardContent></Card><p className="flex items-start gap-2 text-xs text-muted-foreground"><ShieldCheck className="h-4 w-4 shrink-0" />콘텐츠 관리 화면은 감정 상태·이용 기록을 읽거나 저장하지 않습니다. 현재 운영 수량은 366개이며, 1,095개 목표 달성 전에는 완성으로 표시하지 않습니다.</p></div>;
};

export default QuoteAdmin;
