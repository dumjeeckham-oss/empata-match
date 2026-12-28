import { useMemo, useState } from "react";
import { ArrowRight, Check, ChevronDown, ChevronUp, Copy, LockKeyhole, RotateCcw, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useNavigate } from "react-router-dom";
import { dailyQuotes, formatKoreanDate, getPersonalDailyQuote } from "./dailyQuotes";
import { AvatarDisplay } from "./AvatarDisplay";
import { readAvatarConfig } from "./avatar";
import { useAuth } from "@/hooks/useAuth";
import "./dailyQuote.css";

export function DailyQuoteCard({ accountId }: { accountId?: string } = {}) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(true);
  const [offset, setOffset] = useState(0);
  const [copied, setCopied] = useState(false);
  const effectiveAccountId = accountId ?? user?.uid;
  const quote = useMemo(() => getPersonalDailyQuote(effectiveAccountId, new Date(), offset), [effectiveAccountId, offset]);
  const copyQuote = async () => { try { await navigator.clipboard?.writeText(`“${quote.text}” — ${quote.source}`); setCopied(true); window.setTimeout(() => setCopied(false), 1600); } catch { setCopied(false); } };
  return <section className="daily-quote-card" aria-label="오늘의 명언"><div className="daily-quote-avatar"><AvatarDisplay config={readAvatarConfig(effectiveAccountId)} size="small" /></div><div className="daily-quote-main"><div className="daily-quote-kicker"><Sparkles className="h-4 w-4" /> 나만의 오늘의 한마디</div><div className="flex flex-wrap items-center justify-between gap-2"><p className="daily-quote-date">{formatKoreanDate()}</p><Button variant="ghost" size="sm" className="daily-quote-collapse" onClick={() => setOpen((value) => !value)} aria-expanded={open}>{open ? <ChevronUp /> : <ChevronDown />}{open ? "접기" : "펼치기"}</Button></div>{open && <><blockquote className="daily-quote-text">“{quote.text}”</blockquote><div className="daily-quote-meta"><span>{quote.category}</span><span>{quote.author || quote.source}</span></div><details className="daily-quote-source"><summary>출처 보기</summary><p>{quote.sourceName} · {quote.license} · 콘텐츠 {quote.contentVersion}</p></details><div className="daily-quote-actions"><Button variant="outline" size="sm" onClick={() => { setOffset(0); setCopied(false); }} disabled={offset === 0}><RotateCcw /> 오늘의 명언</Button><Button variant="outline" size="sm" onClick={() => setOffset((value) => (value + 1) % dailyQuotes.length)}><Sparkles /> 다른 명언 보기</Button><Button variant="outline" size="sm" onClick={copyQuote}>{copied ? <Check /> : <Copy />}{copied ? "복사했어요" : "문구 복사"}</Button></div><Button className="daily-quote-link" onClick={() => navigate("/healing")}><LockKeyhole /> 동백 마음쉼터에서 잠깐 쉬어가기 <ArrowRight /></Button></>}</div></section>;
}
