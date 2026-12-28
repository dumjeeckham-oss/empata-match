import { useMemo, useState } from "react";
import { ArrowRight, Check, Heart, RotateCcw, ShieldCheck, Wind } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const situations = ["반복되는 민원", "이용자와의 갈등", "활동지원사와의 갈등", "매칭 실패", "갑작스러운 서비스 중단", "감정적으로 힘들었던 통화", "업무량 증가", "기타 힘든 상황"];
const boundaries = ["모든 문제를 혼자 해결하지 않아도 된다.", "타인의 감정을 모두 책임질 필요가 없다.", "도움을 요청하는 것도 전문성이다.", "업무시간과 개인시간을 구분할 수 있다.", "무리한 요구에 정중하게 경계를 설정할 수 있다.", "휴식은 업무에 대한 보상이 아니라 필요한 시간이다."];
const achievements = ["오늘 어려운 일을 하나 해결했어요.", "필요한 도움을 요청했어요.", "동료와 함께 문제를 해결했어요.", "잠깐이라도 나를 위한 시간을 가졌어요.", "완벽하지 않아도 최선을 다했어요.", "오늘 하루를 무사히 보냈어요."];
const energyQuestions = ["최근 충분히 쉬고 있나요?", "업무가 끝난 뒤에도 긴장이 지속되나요?", "감정적으로 지친 느낌이 있나요?", "일상에서 즐거움을 느낄 시간이 있나요?", "도움을 요청할 사람이 있나요?"];

export function CarePrograms() {
  const [situation, setSituation] = useState(situations[0]);
  const [achievement, setAchievement] = useState<string | null>(null);
  const [energyIndex, setEnergyIndex] = useState(0);
  const [energyAnswer, setEnergyAnswer] = useState<"yes" | "sometimes" | "no" | null>(null);
  const energyQuestion = energyQuestions[energyIndex];
  const careCopy = useMemo(() => situation === "기타 힘든 상황" ? "이름이나 사건의 세부 내용 없이, 지금 느끼는 무게만 잠깐 바라봐도 괜찮아요." : `${situation}을 겪은 당신의 마음이 무거웠을 수 있어요. 업무 상황과 나의 존재를 잠시 분리해 보세요.`, [situation]);
  return <div className="space-y-5">
    <section className="healing-card"><div className="flex items-start gap-3"><div className="rounded-full bg-[#f1dce2] p-3 text-[#a94c60]"><Heart /></div><div><p className="healing-eyebrow">HEAL-7 · 사회복지사 마음돌봄</p><h2 className="healing-title">나를 돌보는 시간</h2><p className="healing-muted">업무의 무게를 잠시 내려놓고, 지금의 나를 돌보는 짧은 시간을 가져요.</p></div></div></section>
    <section className="healing-card"><p className="healing-eyebrow">힘들었던 상담 이후</p><h3 className="healing-title text-xl">어떤 상황 뒤에 마음이 무거워졌나요?</h3><div className="mt-4 grid gap-2 sm:grid-cols-2">{situations.map((item) => <button key={item} className={cn("healing-choice text-left", situation === item && "healing-choice-active")} onClick={() => setSituation(item)}>{item}</button>)}</div><div className="mt-5 rounded-2xl bg-[#f8f5f0] p-5"><p className="text-sm leading-7 text-[#69544f]">{careCopy}</p><div className="mt-4 flex flex-wrap gap-2"><span className="inline-flex items-center gap-1 rounded-full bg-white px-3 py-1 text-xs"><Wind className="h-3 w-3" /> 4초 들이마시고 6초 내쉬기</span><span className="inline-flex items-center gap-1 rounded-full bg-white px-3 py-1 text-xs"><Check className="h-3 w-3" /> 지금 할 수 있는 작은 돌봄: 물 한 잔</span></div></div></section>
    <div className="grid gap-5 lg:grid-cols-2"><section className="healing-card"><p className="healing-eyebrow">나를 지키는 경계</p><h3 className="healing-title text-xl">이 문장을 오늘의 나에게 건네요.</h3><div className="mt-4 space-y-2">{boundaries.map((item) => <div key={item} className="healing-help-item"><ShieldCheck className="h-4 w-4 shrink-0" />{item}</div>)}</div></section><section className="healing-card"><p className="healing-eyebrow">오늘의 작은 성취</p><h3 className="healing-title text-xl">오늘의 나를 한 가지 칭찬해 주세요.</h3><div className="mt-4 space-y-2">{achievements.map((item) => <button key={item} className={cn("healing-choice w-full text-left", achievement === item && "healing-choice-active")} onClick={() => setAchievement(item)}>{item}</button>)}</div>{achievement && <p className="mt-4 rounded-xl bg-[#f1dce2] p-3 text-sm text-[#69544f]" role="status">{achievement} 이 기록은 저장되지 않아요.</p>}</section></div>
    <section className="healing-card"><p className="healing-eyebrow">마음 에너지 점검 · 비진단형</p><h3 className="healing-title text-xl">{energyQuestion}</h3><p className="healing-muted">진단이나 평가가 아니라, 오늘 나에게 필요한 돌봄을 알아차리는 질문이에요.</p><div className="mt-4 flex flex-wrap gap-2">{([["yes", "그런 편이에요"], ["sometimes", "가끔 그래요"], ["no", "아니요"]] as const).map(([value, label]) => <Button key={value} variant={energyAnswer === value ? "default" : "outline"} onClick={() => setEnergyAnswer(value)}>{label}</Button>)}</div><div className="mt-4 flex items-center justify-between gap-2"><Button variant="ghost" size="sm" onClick={() => { setEnergyIndex((energyIndex + energyQuestions.length - 1) % energyQuestions.length); setEnergyAnswer(null); }}><RotateCcw /> 다시 보기</Button><Button variant="outline" size="sm" onClick={() => { setEnergyIndex((energyIndex + 1) % energyQuestions.length); setEnergyAnswer(null); }}>다음 질문 <ArrowRight /></Button></div><p className="mt-3 text-xs text-muted-foreground">현재 화면에서만 머물며 저장·전송·평가에 사용되지 않습니다.</p></section>
  </div>;
}
