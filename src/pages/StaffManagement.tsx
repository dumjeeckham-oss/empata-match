import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { HandoverStaffDirectory } from "@/components/HandoverStaffDirectory";
import { StaffLoginAccess } from "@/components/StaffLoginAccess";
import { useAuth } from "@/hooks/useAuth";
import { useCollection } from "@/hooks/useFirestore";
import { HANDOVER_STAFF_COLLECTION } from "@/lib/collectionNames";
import { mergeHandoverStaff, type HandoverStaff } from "@/lib/handoverStaff";

export default function StaffManagement() {
  const { role } = useAuth();
  const { data: staffRaw, loading, error } = useCollection<HandoverStaff>(HANDOVER_STAFF_COLLECTION);
  const staff = staffRaw || [];

  if (role !== "admin") {
    return <Card><CardContent className="p-8 text-center">센터장 권한이 있는 계정만 전담인력을 관리할 수 있습니다.</CardContent></Card>;
  }
  if (loading) return <div className="p-6" role="status">전담인력 명단을 불러오는 중입니다.</div>;
  if (error) return <Card><CardContent className="p-6 text-sm text-destructive">전담인력 명단을 불러오지 못했습니다. 로그인 권한과 연결 상태를 확인해 주세요.</CardContent></Card>;

  const people = mergeHandoverStaff(staff);
  return <div className="mx-auto max-w-4xl space-y-5">
    <div>
      <p className="text-sm font-semibold text-primary">센터장 전용</p>
      <h1 className="page-header mb-1">전담인력 관리</h1>
      <p className="text-sm text-muted-foreground">전담인력 명단을 추가하고 재직 상태를 관리합니다. 이미 작성된 인계·인수서 기록은 보존됩니다.</p>
    </div>
    <Card>
      <CardHeader><CardTitle>전담인력 명단</CardTitle><CardDescription>퇴사자는 비활성화하고, 잘못 추가한 항목은 명단에서 삭제할 수 있습니다.</CardDescription></CardHeader>
      <CardContent><HandoverStaffDirectory people={people} defaultOpen /></CardContent>
    </Card>
    <StaffLoginAccess />
  </div>;
}
