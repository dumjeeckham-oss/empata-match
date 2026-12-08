import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, ArrowRight, Check, Clock3, Copy, Eye, Heart, Leaf, LockKeyhole, Pause, Play, RotateCcw, Send, ShieldCheck, Sparkles, Wind, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { getBreathPhase, getRecommendedMoodCopy, getRemainingSeconds } from "@/features/healing/healing";
import { encouragements, getDailyEncouragement, getTimeGreeting, moodOptions, recommendations, stretchCards, type HealingMood } from "@/features/healing/content";
import { Garden } from "@/features/healing/Garden";
import { Games } from "@/features/healing/Games";
import { NatureSounds } from "@/features/healing/NatureSounds";
import { CarePrograms } from "@/features/healing/CarePrograms";
import { AfterWork } from "@/features/healing/AfterWork";
import { AvatarDisplay } from "@/features/healing/AvatarDisplay";
import { AvatarStudio } from "@/features/healing/AvatarStudio";
import { readAvatarConfig, type AvatarConfig } from "@/features/healing/avatar";
import { useAuth } from "@/hooks/useAuth";
import { ThemePicker } from "@/features/healing/ThemePicker";
import { HEALING_THEME_STORAGE_KEY, readHealingTheme, type HealingTheme } from "@/features/healing/themes";
import "@/features/healing/styles.css";

type HealingTab = "home" | "rest" | "release" | "thanks" | "help" | "garden" | "play" | "sound" | "avatar" | "care" | "after-work";

const tabLabels: Record<HealingTab, string> = { home: "마음쉼터 홈", rest: "잠깐의 휴식", care: "나를 돌보는 시간", "after-work": "오늘도 수고했어요", release: "마음 비우기", garden: "나의 동백정원", play: "힐링 놀이터", sound: "자연의 소리", avatar: "나만의 동백이", thanks: "마음 전하기", help: "도움받기" };

function formatTime(seconds: number) {
  return `${Math.floor(seconds / 60).toString().padStart(2, "0")}:${(seconds % 60).toString().padStart(2, "0")}`;
}

function speakHealingMessage(message: string) {
  if (typeof window === "undefined" || !("speechSynthesis" in window) || !("SpeechSynthesisUtterance" in window)) return;
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(message);
  utterance.lang = "ko-KR";
  utterance.rate = 0.95;
  utterance.volume = 0.8;
  window.speechSynthesis.speak(utterance);
}

function useSessionTimer(totalSeconds: number, onDone?: () => void) {
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [pausedAt, setPausedAt] = useState<number | null>(null);
  const [remaining, setRemaining] = useState(totalSeconds);
  useEffect(() => {
    setRemaining(totalSeconds);
    setStartedAt(null);
    setPausedAt(null);
  }, [totalSeconds]);
  useEffect(() => {
    if (startedAt === null || pausedAt !== null) return;
    const timer = window.setInterval(() => {
      const next = getRemainingSeconds(totalSeconds, startedAt, Date.now());
      setRemaining(next);
      if (next === 0) { setStartedAt(null); onDone?.(); }
    }, 250);
    return () => window.clearInterval(timer);
  }, [onDone, pausedAt, startedAt, totalSeconds]);
  return {
    remaining,
    running: startedAt !== null && pausedAt === null,
    start: () => { setStartedAt(Date.now() - (totalSeconds - remaining) * 1000); setPausedAt(null); },
    pause: () => setPausedAt(Date.now()),
    reset: () => { setStartedAt(null); setPausedAt(null); setRemaining(totalSeconds); },
  };
}

function QuietCard({ children, className }: { children: React.ReactNode; className?: string }) {
  return <section className={cn("healing-card", className)}>{children}</section>;
}

function Breathing({ reducedMotion }: { reducedMotion: boolean }) {
  const [minutes, setMinutes] = useState(1);
  const [sound, setSound] = useState(false);
  const timer = useSessionTimer(minutes * 60);
  const elapsed = minutes * 60 - timer.remaining;
  const phase = getBreathPhase(elapsed);
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><p className="healing-eyebrow">편안한 호흡</p><h2 className="healing-title">내 속도로 천천히</h2><p className="healing-muted">숨을 참지 않고, 4초 들이마시고 6초 내쉬어 보세요.</p></div>
        <div className="flex gap-2" role="group" aria-label="호흡 시간 선택">{[1, 3, 5].map((value) => <Button key={value} variant={minutes === value ? "default" : "outline"} size="sm" onClick={() => setMinutes(value)}>{value}분</Button>)}</div>
      </div>
      <div className="healing-breath-stage">
        <div className={cn("healing-breath-orb", phase === "inhale" ? "healing-breath-in" : "healing-breath-out", reducedMotion && "healing-reduced-motion")} aria-live="polite"><Wind className="h-7 w-7" /><strong>{timer.running ? (phase === "inhale" ? "들이마셔요" : "내쉬어요") : "준비되면 시작해요"}</strong><span>{formatTime(timer.remaining)}</span></div>
      </div>
      <div className="flex flex-wrap justify-center gap-2"><Button onClick={timer.running ? timer.pause : timer.start}>{timer.running ? <Pause /> : <Play />}{timer.running ? "잠시 멈춤" : "시작"}</Button><Button variant="outline" onClick={timer.reset}><RotateCcw /> 다시 시작</Button><Button variant={sound ? "secondary" : "outline"} onClick={() => setSound((value) => !value)} aria-pressed={sound}>{sound ? "잔잔한 음 켜짐" : "음원 끄기"}</Button></div>
      <p className="text-center text-xs text-muted-foreground">어지럽거나 불편하면 바로 멈추고 평소 호흡으로 돌아가세요.</p>
    </div>
  );
}

export function Rest({ reducedMotion, onRelease }: { reducedMotion: boolean; onRelease: () => void }) {
  const [mode, setMode] = useState<"breath" | "stretch" | "eyes">("breath");
  const [stretchIndex, setStretchIndex] = useState(0);
  const announceEyeDone = useCallback(() => speakHealingMessage("눈 휴식이 끝났어요. 천천히 눈을 뜨고 준비되면 화면을 다시 바라보세요."), []);
  const eyeTimer = useSessionTimer(20, announceEyeDone);
  const stretch = stretchCards[stretchIndex];
  useEffect(() => () => { window.speechSynthesis?.cancel(); }, []);
  useEffect(() => {
    if (mode !== "eyes") {
      window.speechSynthesis?.cancel();
      return;
    }
    if (eyeTimer.running && [15, 10, 5, 4, 3, 2, 1].includes(eyeTimer.remaining)) speakHealingMessage(`${eyeTimer.remaining}초 남았어요.`);
  }, [eyeTimer.remaining, eyeTimer.running, mode]);
  const startEyes = () => {
    speakHealingMessage("눈을 감고 편안히 쉬세요. 20초 동안 남은 시간을 음성으로 알려드릴게요.");
    eyeTimer.start();
  };
  const pauseEyes = () => {
    eyeTimer.pause();
    speakHealingMessage("잠시 멈췄어요. 다시 시작하면 남은 시간을 이어서 알려드릴게요.");
  };
  const resetEyes = () => {
    window.speechSynthesis?.cancel();
    eyeTimer.reset();
  };
  return <QuietCard><div className="mb-5 flex flex-wrap gap-2">{[["breath", "편안한 호흡"], ["stretch", "사무실 스트레칭"], ["eyes", "눈 휴식 20초"]].map(([value, label]) => <Button key={value} size="sm" variant={mode === value ? "default" : "outline"} onClick={() => setMode(value as typeof mode)}>{label}</Button>)}</div>
    {mode === "breath" && <Breathing reducedMotion={reducedMotion} />}
    {mode === "stretch" && <div className="space-y-5"><div><p className="healing-eyebrow">{stretch.duration} · 통증 없는 범위에서</p><h2 className="healing-title">{stretch.title}</h2></div><ol className="healing-step-list">{stretch.steps.map((step) => <li key={step}><span><Check className="h-4 w-4" /></span>{step}</li>)}</ol><div className="flex justify-between gap-2"><Button variant="outline" onClick={() => setStretchIndex((stretchIndex + stretchCards.length - 1) % stretchCards.length)}><ArrowLeft /> 이전 동작</Button><Button onClick={() => setStretchIndex((stretchIndex + 1) % stretchCards.length)}>다음 동작 <ArrowRight /></Button></div></div>}
    {mode === "eyes" && <div className={cn("healing-eyes-stage", eyeTimer.running && "healing-eyes-stage-resting")} role="status" aria-live="polite"><Eye className="h-10 w-10" aria-hidden="true" /><h2 className="healing-title">{eyeTimer.running ? "눈을 감고 쉬어요" : "화면에서 잠깐 눈을 떼요"}</h2><p className="healing-muted">{eyeTimer.running ? "화면을 보지 않아도 음성으로 남은 시간을 알려드려요." : "시작을 누른 뒤 눈을 감고 편안히 쉬어보세요."}</p><strong className="text-3xl text-[#315D4C]">{eyeTimer.remaining}초</strong><div className="flex justify-center gap-2"><Button onClick={eyeTimer.running ? pauseEyes : startEyes}>{eyeTimer.running ? "잠시 멈춤" : "시작"}</Button><Button variant="outline" onClick={resetEyes}>다시 시작</Button></div><p className="text-xs text-muted-foreground">음성 안내를 원하지 않으면 기기의 미디어 음량을 낮춰주세요.</p></div>}
    <button className="healing-soft-link mt-6" onClick={onRelease}>마음에 남은 이야기도 잠깐 내려놓아 볼까요? <ArrowRight className="h-4 w-4" /></button>
  </QuietCard>;
}

export function Release() {
  const [text, setText] = useState("");
  const [animation, setAnimation] = useState("꽃잎으로 흩어지기");
  const [released, setReleased] = useState(false);
  const release = () => { setReleased(true); setText(""); window.setTimeout(() => setReleased(false), 1800); };
  return <QuietCard className="relative overflow-hidden"><div className="mb-5 flex items-start justify-between gap-4"><div><p className="healing-eyebrow">감정 쓰레기통</p><h2 className="healing-title">오늘 마음에 남은 이야기가 있나요?</h2><p className="healing-muted">누구에게도 보여주지 않아도 괜찮습니다. 이곳에 잠시 내려놓고 가세요.</p></div><Heart className="h-8 w-8 text-[#D96B72]" /></div><Textarea value={text} onChange={(event) => setText(event.target.value)} placeholder="이름, 연락처 등 개인정보는 적지 말아주세요." className="min-h-40 resize-none border-[#dfe9ed] bg-[#fbfaf5]" aria-label="마음 비우기 내용" /><div className="mt-4 flex flex-wrap items-center justify-between gap-3"><div className="flex flex-wrap gap-2">{["종이 찢기", "바람에 날려 보내기", "꽃잎으로 흩어지기", "휴지통에 버리기"].map((item) => <button key={item} className={cn("healing-choice", animation === item && "healing-choice-active")} onClick={() => setAnimation(item)}>{item}</button>)}</div><div className="flex gap-2"><Button variant="outline" onClick={() => setText("")} disabled={!text}>지우기</Button><Button onClick={release} disabled={!text}>내려놓기 <Send /></Button></div></div><p className="mt-4 text-xs text-muted-foreground">작성 내용은 이 화면의 메모리에만 머물며 저장·전송·분석되지 않습니다. 화면을 나가면 초기화됩니다.</p>{released && <div className="healing-release-message" role="status"><Sparkles /> 마음을 잠시 내려놓았어요.</div>}</QuietCard>;
}

export function Home({ mood, setMood, onSelectTab, reducedMotion, avatarConfig }: { mood: HealingMood | null; setMood: (mood: HealingMood) => void; onSelectTab: (tab: HealingTab) => void; reducedMotion: boolean; avatarConfig: AvatarConfig }) {
  const greeting = useMemo(() => getTimeGreeting(new Date().getHours()), []);
  const [encouragementIndex, setEncouragementIndex] = useState(() => encouragements.indexOf(getDailyEncouragement()));
  const recommendation = mood ? recommendations[mood] : [];
  return <div className="space-y-5"><div className="healing-hero"><div><p className="healing-eyebrow">DONG100-HEAL · 동백 마음쉼터</p><h1>{greeting.title}</h1><p>{greeting.message}</p><p className="mt-4 text-sm text-[#315D4C]/80">돌봄을 실천하는 당신에게도 돌봄이 필요합니다.</p><p className="mt-2 text-sm text-[#315D4C]/80">{avatarConfig.name}가 오늘도 반갑게 맞이해요.</p></div><AvatarDisplay config={avatarConfig} size="small" /></div><QuietCard><div className="flex items-start justify-between gap-3"><div><p className="healing-eyebrow">오늘의 마음 체크인 <span className="font-normal normal-case tracking-normal">(선택)</span></p><h2 className="healing-title">지금 내 마음은 어떤가요?</h2><p className="healing-muted">선택하지 않아도 마음쉼터의 모든 기능을 이용할 수 있어요.</p></div><Leaf className="h-7 w-7 text-[#315D4C]" /></div><div className="mt-5 grid grid-cols-5 gap-2 max-sm:grid-cols-2">{moodOptions.map((option) => <button key={option.id} className={cn("healing-mood", mood === option.id && "healing-mood-active")} onClick={() => setMood(option.id)} aria-pressed={mood === option.id}><span>{option.emoji}</span><strong>{option.label}</strong><small>{option.tone}</small></button>)}</div><p className="mt-4 text-sm text-[#315D4C]" aria-live="polite">{getRecommendedMoodCopy(mood)}</p><p className="healing-privacy-note">나의 마음 상태는 센터장에게 전달되지 않아요.</p>{recommendation.length > 0 && <div className="mt-4 grid gap-3 sm:grid-cols-2">{recommendation.map((item) => <button key={item.label} className="healing-recommend" onClick={() => onSelectTab(item.tab as HealingTab)}><span><strong>{item.label}</strong><small>{item.description}</small></span><ArrowRight className="h-4 w-4 shrink-0" /></button>)}</div>}</QuietCard><div className="grid gap-4 sm:grid-cols-2"><QuietCard><div className="flex items-center gap-3"><Clock3 className="h-6 w-6 text-[#D96B72]" /><div><p className="healing-eyebrow">빠른 휴식</p><h2 className="healing-title text-xl">지금 필요한 만큼</h2></div></div><div className="mt-4 flex flex-wrap gap-2"><Button onClick={() => onSelectTab("rest")}>1분 호흡</Button><Button variant="outline" onClick={() => onSelectTab("rest")}>3분 휴식</Button><Button variant="outline" onClick={() => onSelectTab("release")}>마음 비우기</Button></div></QuietCard><QuietCard className="healing-quote"><p className="healing-eyebrow">오늘의 응원</p><blockquote>“{encouragements[encouragementIndex < 0 ? 0 : encouragementIndex]}”</blockquote><Button variant="ghost" size="sm" onClick={() => setEncouragementIndex((encouragementIndex + 1) % encouragements.length)}>다른 카드 보기 <ArrowRight /></Button></QuietCard></div><div className="healing-feature-grid" aria-label="마음쉼터 바로가기"><button onClick={() => onSelectTab("care")}><strong>🌿 나를 돌보는 시간</strong><span>업무 뒤 마음을 가볍게 돌보기</span></button><button onClick={() => onSelectTab("after-work")}><strong>🌙 오늘도 수고했어요</strong><span>퇴근 전 1~3분 마음 정리</span></button><button onClick={() => onSelectTab("avatar")}><strong>🌺 나만의 동백이</strong><span>나만의 캐릭터를 꾸미고 이름 짓기</span></button><button onClick={() => onSelectTab("garden")}><strong>🌺 나의 동백정원</strong><span>꽃을 심고 잠깐 가꾸어 보기</span></button><button onClick={() => onSelectTab("play")}><strong>🎨 힐링 놀이터</strong><span>가볍게 즐기는 여섯 가지 놀이</span></button><button onClick={() => onSelectTab("sound")}><strong>🌧️ 자연의 소리</strong><span>오늘의 배경 소리를 골라 듣기</span></button></div><p className="text-center text-xs text-muted-foreground">{reducedMotion ? "애니메이션 감소가 켜져 있어요." : "잠깐 머물다, 준비되면 업무 화면으로 돌아가세요."}</p></div>;
}

export function Thanks() {
  const [message, setMessage] = useState("오늘 도와주셔서 감사합니다.");
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(message);
      } else {
        const helper = document.createElement("textarea");
        helper.value = message;
        helper.setAttribute("readonly", "true");
        helper.style.position = "fixed";
        helper.style.opacity = "0";
        document.body.appendChild(helper);
        helper.select();
        const copiedByFallback = document.execCommand("copy");
        helper.remove();
        if (!copiedByFallback) throw new Error("Clipboard copy unavailable");
      }
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  };
  return <QuietCard><p className="healing-eyebrow">감사 카드 만들기</p><h2 className="healing-title">고마운 마음을 따뜻하게 전해요</h2><p className="healing-muted">초기 버전에서는 직접 복사해서 원하는 곳에 전할 수 있어요.</p><div className="mt-5 grid gap-2 sm:grid-cols-2">{["오늘 도와주셔서 감사합니다.", "덕분에 어려운 업무를 잘 마쳤어요.", "함께 일할 수 있어서 든든합니다.", "오늘도 수고 많으셨습니다.", "잠깐 쉬어가도 괜찮아요."].map((item) => <button key={item} className={cn("healing-choice text-left", message === item && "healing-choice-active")} onClick={() => setMessage(item)}>{item}</button>)}</div><div className="mt-5 rounded-2xl bg-[#f5e1df] p-5 text-center text-lg text-[#315D4C]">{message}</div><Button className="mt-4" onClick={copy}><Copy /> {copied ? "복사했어요" : "문구 복사"}</Button></QuietCard>;
}

export function Help() {
  return <QuietCard><div className="flex items-start gap-3"><div className="rounded-full bg-[#dfe9ed] p-3 text-[#315D4C]"><Heart /></div><div><p className="healing-eyebrow">도움받기</p><h2 className="healing-title">혼자 감당하지 않아도 괜찮아요</h2><p className="healing-muted">마음쉼터는 전문적인 상담이나 조직의 책임을 대신하지 않습니다. 필요한 지원을 함께 찾아보세요.</p></div></div><div className="mt-5 grid gap-3 sm:grid-cols-2">{["업무량 조절을 요청하기", "동료에게 도움 요청하기", "슈퍼비전 활용하기", "어려운 민원 공동 대응하기", "충분한 휴식과 휴가 사용하기", "전문적인 심리상담 이용하기"].map((item) => <div key={item} className="healing-help-item"><Check className="h-4 w-4" />{item}</div>)}</div><p className="mt-5 rounded-xl bg-[#f2e6cf] p-4 text-sm leading-6 text-[#35443B]">지금 당장 안전이 걱정되거나 감당하기 어려운 위기라면, 가까운 사람과 전문기관에 즉시 도움을 요청하세요. 마음쉼터는 자동으로 관리자에게 알리지 않습니다.</p></QuietCard>;
}

export default function Healing() {
  const { user, role } = useAuth();
  const [tab, setTab] = useState<HealingTab>("home");
  const [mood, setMood] = useState<HealingMood | null>(null);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [theme, setTheme] = useState<HealingTheme>(() => readHealingTheme());
  const [rememberTheme, setRememberTheme] = useState(() => { try { return window.localStorage.getItem(HEALING_THEME_STORAGE_KEY) !== null; } catch { return false; } });
  const [avatarConfig, setAvatarConfig] = useState(() => readAvatarConfig(user?.uid));
  const releaseRef = useRef<HTMLDivElement>(null);
  useEffect(() => { const media = window.matchMedia("(prefers-reduced-motion: reduce)"); setReducedMotion(media.matches); }, []);
  useEffect(() => { setAvatarConfig(readAvatarConfig(user?.uid)); }, [user?.uid]);
  const selectTab = (next: HealingTab) => { setTab(next); window.requestAnimationFrame(() => releaseRef.current?.scrollIntoView({ behavior: reducedMotion ? "auto" : "smooth", block: "start" })); };
  const changeTheme = (next: HealingTheme, remember: boolean) => { setTheme(next); setRememberTheme(remember); try { if (remember) window.localStorage.setItem(HEALING_THEME_STORAGE_KEY, next); else window.localStorage.removeItem(HEALING_THEME_STORAGE_KEY); } catch { /* storage is optional */ } };
  return <div className={`healing-shell healing-theme-${theme}`} ref={releaseRef}><div className="mb-5 flex flex-wrap items-center justify-between gap-3"><div><p className="healing-eyebrow">나를 돌보는 작은 정원</p><h1 className="healing-page-title">동백 마음쉼터</h1></div><div className="flex items-center gap-2"><ThemePicker theme={theme} remember={rememberTheme} onChange={changeTheme} /><label className="healing-toggle"><input type="checkbox" checked={reducedMotion} onChange={(event) => setReducedMotion(event.target.checked)} /> <span>애니메이션 감소</span></label>{role === "admin" && <Button asChild variant="ghost" size="sm"><Link to="/healing/quotes">명언 관리</Link></Button>}<Button variant="outline" size="sm" onClick={() => window.history.back()}><X /> 업무로 돌아가기</Button></div></div><div className="healing-privacy-banner"><ShieldCheck className="h-5 w-5" /><div><strong>오롯이 나만을 위한 공간이에요.</strong><span>센터장에게 여러분의 마음 상태나 작성한 내용이 전달되지 않습니다. 감정 선택과 작성 내용은 서버에 저장하거나 전송하지 않으며, 인사평가와 업무 실적에도 반영되지 않습니다.</span></div><LockKeyhole className="ml-auto hidden h-4 w-4 shrink-0 sm:block" /></div><nav className="healing-tabs" aria-label="마음쉼터 메뉴">{(Object.keys(tabLabels) as HealingTab[]).map((item) => <button key={item} className={cn(tab === item && "healing-tab-active")} onClick={() => setTab(item)} aria-current={tab === item ? "page" : undefined}>{tabLabels[item]}</button>)}</nav><main className="mt-5">{tab === "home" && <Home mood={mood} setMood={setMood} onSelectTab={selectTab} reducedMotion={reducedMotion} avatarConfig={avatarConfig} />}{tab === "rest" && <Rest reducedMotion={reducedMotion} onRelease={() => selectTab("release")} />}{tab === "care" && <CarePrograms />}{tab === "after-work" && <AfterWork />}{tab === "release" && <Release />}{tab === "avatar" && <QuietCard><AvatarStudio accountId={user?.uid} initialConfig={avatarConfig} onSaved={setAvatarConfig} /></QuietCard>}{tab === "garden" && <QuietCard><div className="garden-avatar-intro"><AvatarDisplay config={avatarConfig} size="small" /><span>{avatarConfig.name}와 함께 정원을 가꾸어 보세요.</span></div><Garden accountId={user?.uid} /></QuietCard>}{tab === "play" && <QuietCard><Games reducedMotion={reducedMotion} /></QuietCard>}{tab === "sound" && <QuietCard><NatureSounds /></QuietCard>}{tab === "thanks" && <Thanks />}{tab === "help" && <Help />}</main><footer className="mt-8 flex flex-wrap items-center justify-between gap-2 border-t border-[#dfe9ed] pt-4 text-xs text-muted-foreground"><span>개인 감정·이용 기록을 수집하지 않습니다.</span><span>동백 마음쉼터 · HEAL-AVATAR</span></footer></div>;
}
