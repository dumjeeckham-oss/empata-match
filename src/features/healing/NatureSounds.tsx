import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Pause, Play, RotateCcw, Volume2, VolumeX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type SoundId = "rain" | "ocean" | "forest" | "fire" | "wind";
type SoundChoice = {
  id: SoundId;
  label: string;
  emoji: string;
  description: string;
  src: string;
  sourceLabel: string;
  creator: string;
  sourceUrl: string;
  license: string;
  licenseUrl: string;
};
const sounds: SoundChoice[] = [
  { id: "rain", label: "잔잔한 빗소리", emoji: "🌧️", description: "실제 녹음된 빗소리", src: "/audio/nature/rain.mp3", sourceLabel: "Public Domain · Wikimedia Commons", creator: "지다네", sourceUrl: "https://commons.wikimedia.org/wiki/File:Rain.ogg", license: "Public Domain", licenseUrl: "https://creativecommons.org/publicdomain/mark/1.0/" },
  { id: "ocean", label: "부드러운 파도", emoji: "🌊", description: "해안에서 녹음된 실제 파도 소리", src: "/audio/nature/ocean.mp3", sourceLabel: "CC BY 3.0 · Wikimedia Commons", creator: "Luftrum", sourceUrl: "https://commons.wikimedia.org/wiki/File:Oceanwavescrushing.ogg", license: "CC BY 3.0", licenseUrl: "https://creativecommons.org/licenses/by/3.0/" },
  { id: "forest", label: "숲속 분위기", emoji: "🌲", description: "새소리와 바람이 담긴 실제 숲 소리", src: "/audio/nature/forest.mp3", sourceLabel: "Public Domain · Wikimedia Commons", creator: "nille", sourceUrl: "https://commons.wikimedia.org/wiki/File:20090610_0_ambience.ogg", license: "Public Domain", licenseUrl: "https://creativecommons.org/publicdomain/mark/1.0/" },
  { id: "fire", label: "모닥불 분위기", emoji: "🔥", description: "야외 화로에서 녹음된 실제 불소리", src: "/audio/nature/fire.mp3", sourceLabel: "Public Domain · Wikimedia Commons", creator: "ezwa", sourceUrl: "https://commons.wikimedia.org/wiki/File:Dry_grass_burning_in_open_fireplace.ogg", license: "Public Domain", licenseUrl: "https://creativecommons.org/publicdomain/mark/1.0/" },
  { id: "wind", label: "산들바람", emoji: "🍃", description: "실제 공간에서 녹음된 바람 소리", src: "/audio/nature/wind.mp3", sourceLabel: "CC0 · Wikimedia Commons", creator: "Tvabutzku1234", sourceUrl: "https://commons.wikimedia.org/wiki/File:Howling_wind.ogg", license: "CC0 1.0", licenseUrl: "https://creativecommons.org/publicdomain/zero/1.0/" },
];
const presets: Array<{ label: string; ids: SoundId[] }> = [
  { label: "비 오는 오후", ids: ["rain", "wind"] },
  { label: "숲속 산책", ids: ["forest", "wind"] },
  { label: "바닷가 휴식", ids: ["ocean", "wind"] },
  { label: "따뜻한 저녁", ids: ["fire", "rain"] },
];
const durations = [0, 60, 180, 300, 600] as const;
type Duration = (typeof durations)[number];

function newAudio(src: string) {
  const audio = new Audio(src);
  audio.preload = "none";
  audio.loop = true;
  audio.setAttribute("playsinline", "");
  return audio;
}

export function NatureSounds() {
  const [selected, setSelected] = useState<SoundId[]>([]);
  const [playing, setPlaying] = useState(false);
  const [loading, setLoading] = useState(false);
  const [muted, setMuted] = useState(false);
  const [masterVolume, setMasterVolume] = useState(0.35);
  const [soundVolumes, setSoundVolumes] = useState<Record<SoundId, number>>({ rain: 1, ocean: 1, forest: 1, fire: 1, wind: 1 });
  const [duration, setDuration] = useState<Duration>(0);
  const [remaining, setRemaining] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const audioRef = useRef<Map<SoundId, HTMLAudioElement>>(new Map());
  const timerRef = useRef<number | null>(null);

  const selectedSounds = useMemo(() => selected.map((id) => sounds.find((sound) => sound.id === id)).filter((sound): sound is SoundChoice => Boolean(sound)), [selected]);

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) window.clearInterval(timerRef.current);
    timerRef.current = null;
  }, []);

  const stop = useCallback(() => {
    clearTimer();
    audioRef.current.forEach((audio) => {
      audio.pause();
      audio.currentTime = 0;
      audio.src = "";
      audio.load();
    });
    audioRef.current.clear();
    setPlaying(false);
    setLoading(false);
    setRemaining(0);
  }, [clearTimer]);

  useEffect(() => () => stop(), [stop]);

  useEffect(() => {
    audioRef.current.forEach((audio, soundId) => {
      audio.volume = muted ? 0 : Math.min(1, masterVolume * soundVolumes[soundId] / Math.max(1, selected.length));
    });
  }, [masterVolume, muted, selected.length, soundVolumes]);

  useEffect(() => {
    if (!playing || !duration) return undefined;
    setRemaining(duration);
    timerRef.current = window.setInterval(() => {
      setRemaining((value) => {
        if (value <= 1) {
          stop();
          return 0;
        }
        return value - 1;
      });
    }, 1000);
    return clearTimer;
  }, [clearTimer, duration, playing, stop]);

  const toggleSound = (id: SoundId) => {
    setError(null);
    setSelected((current) => current.includes(id) ? current.filter((value) => value !== id) : current.length >= 3 ? current : [...current, id]);
  };

  const start = () => {
    if (!selected.length || loading) return;
    setError(null);
    stop();
    const audios = selectedSounds.map((sound) => {
      const audio = newAudio(sound.src);
      audio.volume = muted ? 0 : Math.min(1, masterVolume * soundVolumes[sound.id] / selected.length);
      audioRef.current.set(sound.id, audio);
      return audio;
    });
    setLoading(true);
    const playAttempts = audios.map((audio) => audio.play());
    void Promise.allSettled(playAttempts).then((results) => {
      const failed = results.some((result) => result.status === "rejected");
      if (failed) {
        stop();
        setError("소리를 시작하지 못했습니다. 기기의 무음 모드와 브라우저 권한을 확인한 뒤 다시 눌러주세요.");
        return;
      }
      setLoading(false);
      setPlaying(true);
      if (duration) setRemaining(duration);
    });
  };

  return <div className="space-y-5">
    <div>
      <p className="healing-eyebrow">자연의 소리</p>
      <h2 className="healing-title">원하는 소리를 골라 천천히</h2>
      <p className="healing-muted">선택한 실제 음원만 기기에 불러옵니다. 시작 버튼을 누르기 전에는 소리가 나지 않아요.</p>
    </div>
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {sounds.map((sound) => <button key={sound.id} type="button" className={cn("healing-sound-card", selected.includes(sound.id) && "healing-sound-card-active")} onClick={() => toggleSound(sound.id)} aria-pressed={selected.includes(sound.id)}>
        <span className="text-3xl" aria-hidden="true">{sound.emoji}</span><span><strong>{sound.label}</strong><small>{sound.description}</small><small className="mt-1 opacity-70">{sound.sourceLabel}</small></span>
      </button>)}
    </div>
    {selectedSounds.length > 0 && <div className="healing-card !p-4 space-y-3"><p className="healing-eyebrow">소리별 음량</p>{selectedSounds.map((sound) => <label key={sound.id} className="flex items-center gap-3 text-sm text-[#35443B]"><span className="min-w-28">{sound.label}</span><input aria-label={`${sound.label} 음량`} className="min-w-0 flex-1" type="range" min="0" max="1" step="0.01" value={soundVolumes[sound.id]} onChange={(event) => setSoundVolumes((current) => ({ ...current, [sound.id]: Number(event.target.value) }))} /></label>)}</div>}
    <div className="healing-card !p-4"><p className="healing-eyebrow">추천 조합</p><div className="mt-2 flex flex-wrap gap-2">{presets.map((preset) => <Button key={preset.label} size="sm" variant="outline" onClick={() => { stop(); setError(null); setSelected(preset.ids); }}>{preset.label}</Button>)}</div></div>
    <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-[#dfe9ed] p-4">
      <Button onClick={playing ? stop : start} disabled={!selected.length || loading}>{playing ? <Pause /> : <Play />}{loading ? "불러오는 중…" : playing ? "일시정지·종료" : "재생"}</Button>
      <Button variant={muted ? "secondary" : "outline"} onClick={() => setMuted((value) => !value)}>{muted ? <VolumeX /> : <Volume2 />}{muted ? "무음" : "소리 켜짐"}</Button>
      <label className="flex items-center gap-2 text-sm text-[#35443B]">음량 <input aria-label="전체 음량" type="range" min="0" max="0.8" step="0.01" value={masterVolume} onChange={(event) => setMasterVolume(Number(event.target.value))} /></label>
      <label className="flex items-center gap-2 text-sm text-[#35443B]">타이머 <select aria-label="재생 타이머" className="rounded-lg border border-[#a8c3a0] bg-white px-2 py-1" value={duration} onChange={(event) => setDuration(Number(event.target.value) as Duration)}>{durations.map((value) => <option key={value} value={value}>{value === 0 ? "없음" : `${value / 60}분`}</option>)}</select></label>
      {playing && <span className="ml-auto text-sm font-bold text-[#315D4C]">{duration ? `${Math.floor(remaining / 60)}:${String(remaining % 60).padStart(2, "0")}` : "재생 중"}</span>}
      <Button variant="ghost" size="sm" onClick={() => { stop(); setSelected([]); setError(null); }}><RotateCcw /> 선택 해제</Button>
    </div>
    {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
    <details className="healing-card !p-4"><summary className="cursor-pointer font-semibold text-[#315D4C]">음원 출처 및 저작권</summary><div className="mt-3 space-y-3 text-xs leading-5 text-[#52645A]">{sounds.map((sound) => <p key={sound.id}><strong>{sound.label}</strong> · {sound.creator} · {sound.license}<br /><a className="underline" href={sound.sourceUrl} target="_blank" rel="noreferrer">원본 출처</a> · <a className="underline" href={sound.licenseUrl} target="_blank" rel="noreferrer">라이선스</a> · Wikimedia Commons 원본의 MP3 변환·편집본</p>)}</div></details>
    <p className="text-xs text-muted-foreground">최대 3개까지 조합할 수 있고, 화면을 나가거나 타이머가 끝나면 소리가 종료됩니다. 음원 선택과 재생 기록은 저장하지 않습니다.</p>
  </div>;
}
