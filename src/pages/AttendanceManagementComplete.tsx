import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useCollection } from "@/hooks/useFirestore";
import { auth } from "@/lib/firebase";
import { WORKERS_COLLECTION } from "@/lib/collectionNames";
import { AttendanceRateSettings } from "@/components/AttendanceRateSettings";

type Worker = { id: string; name?: string; phone?: string; email?: string };
type AttendanceStatus = { worker?: { attendance_enabled?: number; firebase_uid?: string | null; active?: number } | null; pendingInvitations?: number };
type Row = { record_id: string; service_date_kst: string; started_at_utc: string; ended_at_utc: string | null; actualMinutes: number; generalMinutes: number; premiumActualMinutes: number; premiumMinutes: number; extensionMinutes: number; overEightHours: boolean };
type Totals = { actualMinutes: number; generalMinutes: number; premiumActualMinutes: number; premiumMinutes: number; extensionMinutes: number; monthlyLimitMinutes: number; remainingMinutes: number; overMonthlyLimit: boolean };
const empty: Totals = { actualMinutes: 0, generalMinutes: 0, premiumActualMinutes: 0, premiumMinutes: 0, extensionMinutes: 0, monthlyLimitMinutes: 2400, remainingMinutes: 2400, overMonthlyLimit: false };
const fmt = (m: number) => `${Math.floor(m / 60)}시간 ${m % 60}분`;
const time = (v: string | null) => v ? new Date(v).toLocaleTimeString("ko-KR", { timeZone: "Asia/Seoul", hour: "2-digit", minute: "2-digit" }) : "진행 중";

async function request(path: string) {
  const token = await auth.currentUser?.getIdToken();
  if (!token) throw new Error("관리자 로그인이 필요합니다.");
  const response = await fetch(`${(import.meta.env.VITE_ATTENDANCE_API_URL || "").replace(/\/+$/, "")}${path}`, { headers: { authorization: `Bearer ${token}` } });
  const body = await response.json();
  if (!response.ok) throw new Error(body.error || "근무관리 API 요청에 실패했습니다.");
  return body;
}

export default function AttendanceManagementComplete() {
  const { data, loading, error } = useCollection<Worker>(WORKERS_COLLECTION);
  const workers = data || [];
  const [query, setQuery] = useState("");
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));
  const [selected, setSelected] = useState<Worker | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [totals, setTotals] = useState<Totals>(empty);
  const [message, setMessage] = useState("");
  const [statuses, setStatuses] = useState<Record<string, AttendanceStatus>>({});
  const approvedWorkers = useMemo(() => workers.filter(w => {
    const status = statuses[w.id];
    return status?.worker?.active === 1 && status.worker.attendance_enabled === 1 && Boolean(status.worker.firebase_uid);
  }), [workers, statuses]);
  const filtered = useMemo(() => approvedWorkers.filter(w => `${w.name || ""} ${w.phone || ""} ${w.email || ""}`.toLowerCase().includes(query.toLowerCase())), [approvedWorkers, query]);
  useEffect(() => {
    if (!workers.length) return;
    void Promise.all(workers.map(async worker => {
      try { return [worker.id, await request(`/admin/workers/status?workerId=${encodeURIComponent(worker.id)}`)] as const; }
      catch { return [worker.id, { worker: null, pendingInvitations: 0 }] as const; }
    })).then(entries => setStatuses(Object.fromEntries(entries)));
  }, [workers]);
  const select = async (worker: Worker) => { setSelected(worker); setMessage(""); try { const result = await request(`/attendance/month?workerId=${encodeURIComponent(worker.id)}&month=${month}`); setRows(result.records || []); setTotals(result.totals || empty); } catch (e) { setMessage(e instanceof Error ? e.message : "근무현황을 불러오지 못했습니다."); } };
  const percent = Math.round((totals.premiumMinutes / totals.monthlyLimitMinutes) * 100);
  return <div className="space-y-4"><Card><CardHeader><CardTitle>활동지원사 근무관리</CardTitle></CardHeader><CardContent className="space-y-4"><div className="rounded-lg border-2 border-primary/20 bg-primary/5 p-4"><p className="text-sm font-bold text-muted-foreground">월 배정시간</p><p className="text-3xl font-extrabold">{fmt(totals.premiumMinutes)} / 40시간</p><p>사용률 {percent}% · 잔여 {fmt(totals.remainingMinutes)}</p>{totals.overMonthlyLimit && <p className="font-bold text-destructive">40시간 초과 기록입니다. 원본 기록은 보존됩니다.</p>}</div><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"><div className="rounded bg-muted p-3">실제 근무<br/><strong>{fmt(totals.actualMinutes)}</strong></div><div className="rounded bg-muted p-3">일반 근무<br/><strong>{fmt(totals.generalMinutes)}</strong></div><div className="rounded bg-muted p-3">야간·휴일 가산 대상<br/><strong>{fmt(totals.premiumActualMinutes)}</strong></div><div className="rounded bg-muted p-3">연장 근무<br/><strong>{fmt(totals.extensionMinutes)}</strong><small className="block">가산 기준 관리자 확인</small></div></div><div className="flex gap-2"><Input placeholder="활동지원사 검색" value={query} onChange={e => setQuery(e.target.value)} /><Input type="month" value={month} onChange={e => setMonth(e.target.value)} /></div>{loading && <p>활동지원사 명단을 불러오는 중입니다.</p>}{error && <p className="text-destructive">활동지원사 조회 실패: {error}</p>}<div className="grid gap-2 sm:grid-cols-3">{filtered.map(w => { const status = statuses[w.id]; const approved = status?.worker?.active === 1 && status.worker.attendance_enabled === 1 && Boolean(status.worker.firebase_uid); const pending = !approved && (status?.pendingInvitations || 0) > 0; return <Button key={w.id} className="h-auto min-h-14 justify-between gap-2 text-left" variant={selected?.id === w.id ? "default" : "outline"} onClick={() => void select(w)}><span>{w.name || w.id}</span><span className={approved ? "rounded bg-green-100 px-2 py-1 text-xs font-bold text-green-800" : pending ? "rounded bg-amber-100 px-2 py-1 text-xs font-bold text-amber-800" : "rounded bg-muted px-2 py-1 text-xs"}>{approved ? "승인 완료" : pending ? "초대 대기" : "미지정"}</span></Button>; })}</div>{message && <p className="font-bold text-destructive">{message}</p>}{selected && <div className="overflow-x-auto"><h2 className="mb-2 text-xl font-bold">{selected.name || selected.id} · {month}</h2><table className="w-full min-w-[850px] text-sm"><thead><tr className="border-b"><th>날짜</th><th>요일</th><th>시작</th><th>종료</th><th>실제</th><th>일반</th><th>가산 대상</th><th>가산 포함</th><th>연장</th></tr></thead><tbody>{rows.map(r => <tr key={r.record_id} className="border-b"><td>{r.service_date_kst}</td><td>{new Intl.DateTimeFormat("ko-KR", { weekday: "short", timeZone: "Asia/Seoul" }).format(new Date(`${r.service_date_kst}T12:00:00+09:00`))}</td><td>{time(r.started_at_utc)}</td><td>{time(r.ended_at_utc)}</td><td>{fmt(r.actualMinutes)}</td><td>{fmt(r.generalMinutes)}</td><td>{fmt(r.premiumActualMinutes)}</td><td>{fmt(r.premiumMinutes)}</td><td>{fmt(r.extensionMinutes)}{r.overEightHours && " ⚠"}</td></tr>)}</tbody></table></div>}</CardContent></Card></div>;
}
