import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useCollection } from "@/hooks/useFirestore";
import { useAuth } from "@/hooks/useAuth";
import { STAFF_ACCESS_COLLECTION, STAFF_ACCESS_REQUESTS_COLLECTION } from "@/lib/collectionNames";
import { setSocialWorkerAccess, type StaffAccessGrant, type StaffAccessRequest } from "@/lib/staffAccess";

export function StaffLoginAccess() {
  const { user, role } = useAuth();
  const requests = useCollection<StaffAccessRequest>(STAFF_ACCESS_REQUESTS_COLLECTION);
  const grants = useCollection<StaffAccessGrant>(STAFF_ACCESS_COLLECTION);
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");
  if (role !== "admin" || !user) return null;
  const actor = user;
  const change = async (uid: string, email: string, active: boolean) => {
    if (busy || !window.confirm(`${email} 계정의 사회복지사 권한을 ${active ? "승인" : "차단"}하시겠습니까?`)) return;
    setBusy(uid);
    setMessage("");
    try {
      await setSocialWorkerAccess(actor, uid, email, active);
      setMessage(active ? "사회복지사 권한을 승인했습니다." : "사회복지사 권한을 차단했습니다.");
    } catch {
      setMessage("권한을 저장하지 못했습니다. 연결 상태와 센터장 권한을 확인해 주세요.");
    } finally { setBusy(""); }
  };
  if (requests.loading || grants.loading) return <Card><CardContent className="p-4">로그인 권한 목록을 불러오는 중입니다.</CardContent></Card>;
  if (requests.error || grants.error) return <Card><CardContent className="p-4 text-destructive">로그인 권한 목록을 불러오지 못했습니다.</CardContent></Card>;
  const rows = [...(requests.data || [])].sort((a, b) => a.email.localeCompare(b.email));
  return <Card>
    <CardHeader><CardTitle>사회복지사 로그인 권한</CardTitle><CardDescription>직원이 로그인하면 요청이 표시됩니다. 이메일 확인 후 승인하거나 기존 권한을 차단할 수 있습니다. 센터장 권한은 여기서 변경하지 않습니다.</CardDescription></CardHeader>
    <CardContent className="space-y-3">
      {rows.length === 0 && <p className="text-sm text-muted-foreground">아직 로그인 요청이 없습니다. 직원이 앱에 한 번 로그인하도록 안내해 주세요.</p>}
      {rows.map((request) => {
        const grant = grants.data.find((item) => item.id === request.id);
        const active = grant?.active === true && grant.email === request.email;
        return <div key={request.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3">
          <div className="min-w-0"><p className="break-all font-medium">{request.email}</p>
            <p className="text-xs text-muted-foreground">{active ? "승인됨" : grant?.active === false ? "차단됨" : "웹 승인 설정 없음"} · {request.emailVerified ? "이메일 확인 완료" : "이메일 확인 필요"}</p>
          </div>
          <div className="flex gap-2">
            <Button size="sm" disabled={Boolean(busy) || active || !request.emailVerified} onClick={() => void change(request.id, request.email, true)}>승인</Button>
            <Button size="sm" variant="outline" disabled={Boolean(busy) || grant?.active === false} onClick={() => void change(request.id, request.email, false)}>차단</Button>
          </div>
        </div>;
      })}
      {message && <p role="status" className="text-sm">{message}</p>}
    </CardContent>
  </Card>;
}
