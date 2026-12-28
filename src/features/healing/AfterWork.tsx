import { useState } from "react";
import { ArrowLeft, ArrowRight, Check, Heart, Wind } from "lucide-react";
import { Button } from "@/components/ui/button";

const steps = [
  { title: "오늘도 수고했어요", body: "돌봄을 이어온 오늘의 나에게 따뜻한 인사를 건네요." },
  { title: "오늘의 마음을 가볍게 돌아봐요", body: "좋았던 일도, 어려웠던 일도 지금은 판단하지 않고 바라봅니다." },
  { title: "오늘 나에게 고마웠던 점", body: "잠깐 쉬어 준 것, 도움을 요청한 것, 하루를 지나온 것 모두 충분해요." },
  { title: "내일로 미뤄도 되는 걱정", body: "지금 당장 해결하지 않아도 되는 걱정은 내일의 나에게 잠시 맡겨요." },
  { title: "숨을 한 번 고르고", body: "4초 동안 들이마시고 6초 동안 천천히 내쉬어 보세요." },
  { title: "이제 퇴근해도 괜찮아요", body: "오늘의 업무는 여기까지. 내일의 나에게 작은 여백을 남겨요." },
];

export function AfterWork() {
  const [step, setStep] = useState(0);
  const current = steps[step];
  return <section className="healing-card"><div className="flex items-start gap-3"><div className="rounded-full bg-[#e7dfef] p-3 text-[#816b9b]"><Heart /></div><div><p className="healing-eyebrow">HEAL-8 · 1~3분</p><h2 className="healing-title">오늘도 수고했어요</h2><p className="healing-muted">모든 단계는 건너뛰어도 괜찮아요. 이 화면의 내용은 종료하면 사라집니다.</p></div></div><div className="my-8 rounded-3xl bg-gradient-to-br from-[#fffdf9] to-[#f1dce2] p-8 text-center"><span className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-white text-2xl shadow-sm">{step === 4 ? <Wind className="mx-auto text-[#779582]" /> : step === steps.length - 1 ? <Check className="mx-auto text-[#a94c60]" /> : "🌺"}</span><p className="healing-eyebrow">{step + 1} / {steps.length}</p><h3 className="healing-title mt-2">{current.title}</h3><p className="mx-auto mt-3 max-w-lg text-sm leading-7 text-[#69544f]">{current.body}</p></div><div className="flex flex-wrap justify-between gap-2"><Button variant="ghost" onClick={() => setStep((step + steps.length - 1) % steps.length)} disabled={step === 0}><ArrowLeft /> 이전</Button><div className="flex gap-2"><Button variant="outline" onClick={() => setStep(steps.length - 1)}>건너뛰기</Button><Button onClick={() => setStep((step + 1) % steps.length)}>{step === steps.length - 1 ? "처음으로" : "다음"} <ArrowRight /></Button></div></div><p className="mt-5 text-center text-xs text-muted-foreground">감정·작성 내용·이용 기록은 저장하거나 전송하지 않습니다.</p></section>;
}
