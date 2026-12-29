import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { auth, db, doc, getDoc, firebaseConfig, usingFirebaseEmulators } from "@/lib/firebase";

type CheckState = "idle" | "checking" | "success" | "failed";

export default function AttendanceSecurityCheck() {
  const [state, setState] = useState<CheckState>("idle");
  const [message, setMessage] = useState("로컬 관리자 세션으로 읽기 전용 권한을 확인하세요.");
  const [diagnostics, setDiagnostics] = useState<string[]>([]);

  if (!import.meta.env.DEV && window.location.hostname !== "localhost" && window.location.hostname !== "127.0.0.1") {
    return <Card><CardContent className="p-6">이 화면은 로컬 검증 환경에서만 사용할 수 있습니다.</CardContent></Card>;
  }

  const check = async () => {
    const user = auth.currentUser;
    setDiagnostics([`Firebase 프로젝트: ${firebaseConfig.projectId}`, `Firebase Emulator: ${usingFirebaseEmulators ? "사용 중" : "사용 안 함"}`]);
    if (firebaseConfig.projectId !== "dong100-51735") { setState("failed"); setMessage("검증 중단: 운영 Firebase 프로젝트 ID가 일치하지 않습니다."); return; }
    if (usingFirebaseEmulators) { setState("failed"); setMessage("검증 중단: Firebase Emulator가 활성화되어 있습니다."); return; }
    if (!user) { setState("failed"); setMessage("관리자 로그인이 필요합니다."); return; }
    setState("checking");
    setMessage("Firestore staffAccess 문서를 읽기 전용으로 확인하는 중입니다.");
    try {
      const tokenResult = await user.getIdTokenResult(true);
      const role = typeof tokenResult.claims.role === "string" ? tokenResult.claims.role : "없음";
      setDiagnostics(current => [...current, `로그인 이메일: ${user.email || "없음"}`, `UID: ${user.uid}`, `role claim: ${role}`, `email_verified: ${user.emailVerified ? "true" : "false"}`]);
      const snapshot = await getDoc(doc(db, "staffAccess", user.uid));
      const data = snapshot.exists() ? snapshot.data() as { active?: boolean; email?: string } : null;
      const emailMatches = data?.email?.trim().toLowerCase() === user.email?.trim().toLowerCase();
      setDiagnostics(current => [...current, `staffAccess 문서: ${data ? "존재" : "없음"}`, `active: ${data?.active === true ? "true" : "false"}`, `문서 이메일 일치: ${emailMatches ? "true" : "false"}`]);
      if (role !== "admin") {
        setState("failed"); setMessage(`검증 실패: role claim이 admin이 아닙니다 (${role}).`); return;
      }
      if (!data || data.active !== true || !emailMatches) {
        setState("failed");
        setMessage(!data ? "검증 실패: staffAccess 문서가 없습니다." : data.active !== true ? "검증 실패: 관리자 권한이 비활성 상태입니다." : "검증 실패: 이메일이 일치하지 않습니다.");
        return;
      }
      setState("success");
      setMessage("권한 검증 성공: 활성 상태·이메일·UID가 일치합니다.");
    } catch (error) {
      setState("failed");
      const code = error && typeof error === "object" && "code" in error ? String((error as { code?: unknown }).code) : "unknown";
      const detail = error instanceof Error ? error.message : "Firestore 읽기 요청에 실패했습니다.";
      setMessage(`검증 실패 [${code}]: ${detail}`);
    }
  };

  return <Card className="mx-auto max-w-xl"><CardHeader><CardTitle>로컬 관리자 권한 검증</CardTitle></CardHeader><CardContent className="space-y-4"><p className="text-sm text-muted-foreground">운영 데이터를 수정하지 않고 현재 로그인 계정의 staffAccess 문서만 조회합니다.</p><Button size="lg" onClick={() => void check()} disabled={state === "checking"}>{state === "checking" ? "확인 중…" : "권한 확인"}</Button><p role={state === "failed" ? "alert" : "status"} className={state === "success" ? "font-bold text-green-700" : state === "failed" ? "font-bold text-destructive" : "text-muted-foreground"}>{message}</p>{diagnostics.length > 0 && <dl className="rounded-md bg-muted p-3 text-sm">{diagnostics.map(item => <div key={item} className="break-all py-1">{item}</div>)}</dl>}</CardContent></Card>;
}
