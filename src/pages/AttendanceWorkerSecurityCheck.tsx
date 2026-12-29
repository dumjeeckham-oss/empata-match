import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { auth, firebaseConfig, usingFirebaseEmulators } from "@/lib/firebase";

export default function AttendanceWorkerSecurityCheck() {
  const [workerId, setWorkerId] = useState(""); const [busy, setBusy] = useState(false); const [message, setMessage] = useState("운영 Worker의 읽기 전용 관리자 API를 확인하세요."); const [details, setDetails] = useState<string[]>([]);
  const check = async () => {
    const user = auth.currentUser; setDetails([`Firebase 프로젝트: ${firebaseConfig.projectId}`, `Firebase Emulator: ${usingFirebaseEmulators ? "사용 중" : "사용 안 함"}`]);
    if (firebaseConfig.projectId !== "dong100-51735" || usingFirebaseEmulators) { setMessage("검증 중단: 운영 Firebase 프로젝트 또는 Emulator 설정이 올바르지 않습니다."); return; }
    if (!user) { setMessage("관리자 로그인이 필요합니다."); return; }
    if (!workerId.trim()) { setMessage("조회할 활동지원사 고유 ID를 입력하세요."); return; }
    setBusy(true); setMessage("운영 Worker API를 확인하는 중입니다.");
    try { const token = await user.getIdTokenResult(true); const api = import.meta.env.VITE_ATTENDANCE_API_URL; const response = await fetch(`${api}/admin/workers/status?workerId=${encodeURIComponent(workerId.trim())}`, { headers: { authorization: `Bearer ${await user.getIdToken()}` } }); const body = await response.json().catch(() => ({})); setDetails(current => [...current, `UID: ${user.uid}`, `role claim: ${String(token.claims.role || "없음")}`, `Worker 응답: ${response.status}`, `오류: ${body.error || "없음"}`]); setMessage(response.ok ? "권한 검증 성공: Firebase 관리자 인증과 D1 권한을 통과했습니다." : `검증 실패: ${body.error || `HTTP ${response.status}`}`); } catch (error) { setMessage(`검증 실패: ${error instanceof Error ? error.message : "API 요청 오류"}`); } finally { setBusy(false); }
  };
  return <Card className="mx-auto max-w-xl"><CardHeader><CardTitle>운영 Worker 관리자 권한 검증</CardTitle></CardHeader><CardContent className="space-y-4"><p className="text-sm text-muted-foreground">Firebase 로그인 토큰으로 운영 Worker의 읽기 전용 API를 호출합니다.</p><input className="w-full rounded-md border bg-background p-3" placeholder="활동지원사 고유 ID" value={workerId} onChange={e => setWorkerId(e.target.value)} /><Button size="lg" onClick={() => void check()} disabled={busy}>{busy ? "확인 중…" : "권한 확인"}</Button><p role="status" className="font-bold">{message}</p>{details.length > 0 && <div className="rounded-md bg-muted p-3 text-sm">{details.map(item => <div key={item}>{item}</div>)}</div>}</CardContent></Card>;
}
