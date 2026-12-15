import { useState } from "react";
import { sendEmailVerification } from "firebase/auth";
import { Button } from "@/components/ui/button";
import type { User } from "@/lib/firebase";
import { registerStaffAccessRequest } from "@/lib/staffAccess";

export function AccessRequired({ user, logout }: { user: User; logout: () => Promise<void> }) {
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const verify = async () => {
    setBusy(true);
    try { await sendEmailVerification(user); setMessage("이메일 확인 링크를 보냈습니다. 링크를 연 뒤 다시 로그인해 주세요."); }
    catch { setMessage("확인 메일을 보내지 못했습니다. 잠시 후 다시 시도해 주세요."); }
    finally { setBusy(false); }
  };
  const retry = async () => {
    setBusy(true);
    try {
      const token = await user.getIdTokenResult(true);
      await registerStaffAccessRequest(user, token.claims);
      window.location.reload();
    } catch { setMessage("권한 요청을 확인하지 못했습니다. 연결 상태를 확인해 주세요."); }
    finally { setBusy(false); }
  };
  return <div className="min-h-screen flex items-center justify-center bg-muted p-4">
    <div className="w-full max-w-md rounded-lg border bg-card p-6 text-center shadow-sm">
      <h1 className="text-xl font-bold">접근 권한이 없습니다</h1>
      <p className="mt-2 text-sm text-muted-foreground">사회복지사 권한은 센터장 승인이 필요합니다. 이메일을 확인한 후 센터장에게 승인을 요청해 주세요.</p>
      <div className="mt-5 flex flex-wrap justify-center gap-2">
        {!user.emailVerified && <Button disabled={busy} onClick={() => void verify()}>이메일 확인 메일 보내기</Button>}
        <Button variant="outline" disabled={busy} onClick={() => void retry()}>권한 다시 확인</Button>
        <Button variant="outline" onClick={() => void logout()}>로그아웃</Button>
      </div>
      {message && <p role="status" className="mt-3 text-sm">{message}</p>}
    </div>
  </div>;
}
