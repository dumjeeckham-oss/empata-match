import { useEffect, useRef, useState } from "react";
import { Pause, Play, RotateCcw, Volume2, VolumeX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type SoundId = "rain" | "ocean" | "forest" | "fire" | "wind";
type SoundChoice = { id: SoundId; label: string; emoji: string; description: string };
const sounds: SoundChoice[] = [
  { id: "rain", label: "잔잔한 빗소리", emoji: "🌧️", description: "작은 빗방울이 유리창을 두드리는 듯한 합성음" },
  { id: "ocean", label: "부드러운 파도", emoji: "🌊", description: "낮고 느린 파동으로 만든 합성음" },
  { id: "forest", label: "숲속 분위기", emoji: "🌲", description: "가볍게 흔들리는 숲의 결을 표현한 합성음" },
  { id: "fire", label: "모닥불 분위기", emoji: "🔥", description: "작은 불씨처럼 톡톡 끊기는 합성음" },
  { id: "wind", label: "산들바람", emoji: "🍃", description: "아주 낮은 바람결을 표현한 합성음" },
];
const presets: Array<{ label: string; ids: SoundId[] }> = [
  { label: "비 오는 오후", ids: ["rain", "wind"] }, { label: "숲속 산책", ids: ["forest", "wind"] }, { label: "바닷가 휴식", ids: ["ocean", "wind"] }, { label: "따뜻한 저녁", ids: ["fire", "rain"] },
];

type ActiveSource = { oscillator?: OscillatorNode; gain: GainNode; stop: () => void };

function makeSource(context: AudioContext, id: SoundId, volume: number): ActiveSource {
  const gain = context.createGain(); gain.gain.value = volume;
  const oscillator = context.createOscillator(); oscillator.type = id === "ocean" ? "sine" : "triangle"; oscillator.frequency.value = id === "ocean" ? 0.16 : id === "wind" ? 0.8 : id === "forest" ? 1.4 : id === "fire" ? 7 : 48;
  oscillator.connect(gain).connect(context.destination); oscillator.start();
  const wobble = context.createOscillator(); const wobbleGain = context.createGain(); wobble.frequency.value = id === "ocean" ? 0.08 : 0.35; wobbleGain.gain.value = id === "rain" ? 20 : 3; wobble.connect(wobbleGain).connect(oscillator.frequency); wobble.start();
  const stop = () => { try { oscillator.stop(); wobble.stop(); } catch { /* already stopped */ } };
  return { oscillator, gain, stop };
}

export function NatureSounds() {
  const [selected, setSelected] = useState<SoundId[]>([]); const [playing, setPlaying] = useState(false); const [muted, setMuted] = useState(false); const [masterVolume, setMasterVolume] = useState(0.08); const [duration, setDuration] = useState<0 | 60 | 180 | 300 | 600>(0); const [remaining, setRemaining] = useState(0); const context = useRef<AudioContext | null>(null); const sources = useRef<Map<SoundId, ActiveSource>>(new Map());
  const stop = () => { sources.current.forEach((source) => source.stop()); sources.current.clear(); setPlaying(false); setRemaining(0); };
  useEffect(() => () => { stop(); void context.current?.close(); context.current = null; }, []);
  useEffect(() => { if (!playing || !duration) return; setRemaining(duration); const timer = window.setInterval(() => setRemaining((value) => { if (value <= 1) { stop(); return 0; } return value - 1; }), 1000); return () => window.clearInterval(timer); }, [duration, playing]);
  useEffect(() => { sources.current.forEach((source) => { source.gain.gain.value = muted ? 0 : masterVolume / Math.max(1, selected.length); }); }, [masterVolume, muted, selected.length]);
  const toggleSound = (id: SoundId) => { setSelected((current) => current.includes(id) ? current.filter((value) => value !== id) : current.length >= 3 ? current : [...current, id]); };
  const start = () => { if (!selected.length) return; const audioContext = context.current || new AudioContext(); context.current = audioContext; selected.forEach((id) => { if (!sources.current.has(id)) sources.current.set(id, makeSource(audioContext, id, muted ? 0 : masterVolume / selected.length)); }); setPlaying(true); if (duration) setRemaining(duration); };
  return <div className="space-y-5"><div><p className="healing-eyebrow">자연의 소리</p><h2 className="healing-title">원하는 소리를 골라 천천히</h2><p className="healing-muted">이 화면은 외부 음원 없이 브라우저에서 만든 합성 자연음입니다. 시작 버튼을 누르기 전에는 소리가 나지 않아요.</p></div><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{sounds.map((sound) => <button key={sound.id} className={cn("healing-sound-card", selected.includes(sound.id) && "healing-sound-card-active")} onClick={() => toggleSound(sound.id)} aria-pressed={selected.includes(sound.id)}><span className="text-3xl">{sound.emoji}</span><span><strong>{sound.label}</strong><small>{sound.description}</small></span></button>)}</div><div className="healing-card !p-4"><p className="healing-eyebrow">추천 조합</p><div className="mt-2 flex flex-wrap gap-2">{presets.map((preset) => <Button key={preset.label} size="sm" variant="outline" onClick={() => { setSelected(preset.ids); }}>{preset.label}</Button>)}</div></div><div className="flex flex-wrap items-center gap-3 rounded-2xl bg-[#dfe9ed] p-4"><Button onClick={playing ? stop : start} disabled={!selected.length}>{playing ? <Pause /> : <Play />}{playing ? "일시정지·종료" : "재생"}</Button><Button variant={muted ? "secondary" : "outline"} onClick={() => setMuted((value) => !value)}>{muted ? <VolumeX /> : <Volume2 />}{muted ? "무음" : "소리 켜짐"}</Button><label className="flex items-center gap-2 text-sm text-[#35443B]">음량 <input type="range" min="0" max="0.2" step="0.01" value={masterVolume} onChange={(event) => setMasterVolume(Number(event.target.value))} /></label><label className="flex items-center gap-2 text-sm text-[#35443B]">타이머 <select className="rounded-lg border border-[#a8c3a0] bg-white px-2 py-1" value={duration} onChange={(event) => setDuration(Number(event.target.value) as typeof duration)}><option value={0}>없음</option><option value={60}>1분</option><option value={180}>3분</option><option value={300}>5분</option><option value={600}>10분</option></select></label>{playing && <span className="ml-auto text-sm font-bold text-[#315D4C]">{duration ? `${Math.floor(remaining / 60)}:${String(remaining % 60).padStart(2, "0")}` : "재생 중"}</span>}<Button variant="ghost" size="sm" onClick={() => { stop(); setSelected([]); }}><RotateCcw /> 선택 해제</Button></div><p className="text-xs text-muted-foreground">최대 3개까지 조합할 수 있고, 화면을 나가거나 타이머가 끝나면 소리가 종료됩니다.</p></div>;
}
