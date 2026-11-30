import { useMemo, useState } from "react";
import { useCollection } from "@/hooks/useFirestore";
import { HANDOVER_STAFF_COLLECTION } from "@/lib/collectionNames";
import { mergeHandoverStaff, type HandoverStaff } from "@/lib/handoverStaff";
import { saveStaffIntake, saveStaffRelease } from "@/lib/staffHandoverApi";
import { isWorkerRetired } from "@/lib/statusLifecycle";
import { HandoverStaffDirectory } from "@/components/HandoverStaffDirectory";
import { SearchableNameSelect } from "@/components/SearchableNameSelect";
import { WeeklySchedulePicker } from "@/components/WeeklySchedulePicker";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/hooks/use-toast";
import type { HandoverDocument, MatchingHistoryRecord, ServiceUser, WeeklySchedule, Worker } from "@/types";

const todayLocal = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

export function StaffMediatedHandover({ users, workers, docs, matchingLogs, dataLoading, dataError }: { users: (ServiceUser & { id: string })[]; workers: (Worker & { id: string })[]; docs: (HandoverDocument & { id: string })[]; matchingLogs: (MatchingHistoryRecord & { id: string })[]; dataLoading: boolean; dataError: boolean }) {
  const { data: staffRaw, loading: staffLoading, error: staffError } = useCollection<HandoverStaff>(HANDOVER_STAFF_COLLECTION);
  const people = useMemo(() => mergeHandoverStaff(staffRaw || []), [staffRaw]);
  const activeStaff = people.filter((person) => person.active);
  const [mode, setMode] = useState<"intake" | "release">("intake");
  const [userId, setUserId] = useState("");
  const [workerId, setWorkerId] = useState("");
  const [staffId, setStaffId] = useState("");
  const [pendingId, setPendingId] = useState("");
  const [handoverDate, setHandoverDate] = useState(todayLocal);
  const [takeoverDate, setTakeoverDate] = useState(todayLocal);
  const [reason, setReason] = useState("");
  const [tasks, setTasks] = useState("");
  const [notes, setNotes] = useState("");
  const [schedule, setSchedule] = useState<WeeklySchedule[]>([]);
  const [saving, setSaving] = useState(false);
  const selectedUser = users.find((user) => user.id === userId);
  const staff = activeStaff.find((person) => person.id === staffId);
  const pending = docs.filter((item) => item.handoverKind === "staff_intake" && item.staffStage === "pending");
  const assignedIds = [...new Set([...(selectedUser?.assignedHelperIds || []), ...(selectedUser?.assigned_workers || [])])];
  const selectedPending = pending.find((item) => item.id === pendingId);
  const disabled = saving || dataLoading || Boolean(dataError) || staffLoading || Boolean(staffError);

  const selectPending = (id: string) => {
    setPendingId(id); setWorkerId("");
    const item = pending.find((record) => record.id === id);
    if (!item) return;
    setStaffId(activeStaff.some((person) => person.id === item.staffId) ? item.staffId || "" : "");
    setReason(item.reason || ""); setTasks(item.handoverTasks || ""); setNotes(item.notes || "");
    setSchedule(item.pendingServiceSchedule || []); setHandoverDate(todayLocal()); setTakeoverDate(todayLocal());
  };
  const save = async () => {
    if (disabled || !staff || !workerId) return;
    setSaving(true);
    try {
      const common = { staff, reason, tasks, notes, today: todayLocal() };
      if (mode === "intake") {
        if (!userId) throw new Error("이용자를 선택해주세요.");
        await saveStaffIntake({ ...common, userId, workerId, endDate: handoverDate, receivedDate: takeoverDate, matchingLogs });
        toast({ title: "전담인력 인수를 저장했습니다", description: "전임 서비스만 종료됐으며 후임 활동지원사는 아직 배정되지 않았습니다." });
        setUserId(""); setWorkerId(""); setStaffId(""); setReason(""); setTasks(""); setNotes("");
      } else {
        if (!pendingId) throw new Error("인계 대기 기록을 선택해주세요.");
        await saveStaffRelease({ ...common, pendingId, workerId, handoverDate, startDate: takeoverDate, schedule });
        toast({ title: "후임 활동지원사에게 인계했습니다", description: "후임 매칭과 양쪽 배정 이력이 반영됐습니다." });
        setPendingId(""); setWorkerId(""); setStaffId(""); setReason(""); setTasks(""); setNotes(""); setSchedule([]);
      }
    } catch (error) { toast({ title: "인계·인수서를 저장하지 못했습니다", description: error instanceof Error ? error.message : "다시 시도해주세요.", variant: "destructive" }); }
    finally { setSaving(false); }
  };
  return <Card className="no-print border-blue-300 bg-blue-50/40"><CardHeader><CardTitle className="text-base text-blue-900">전담인력이 중간에서 인계하는 경우</CardTitle></CardHeader><CardContent className="space-y-4">
    <p className="text-sm text-muted-foreground">① 전임 지원사에게서 전담인력이 인수하면 전임 서비스만 종료됩니다. ② 후임 지원사에게 인계할 때 매칭이 시작됩니다.</p>
    {staffLoading ? <p className="text-sm">전담인력 명단을 불러오는 중입니다.</p> : staffError ? <p className="text-sm text-destructive">전담인력 명단을 불러오지 못했습니다.</p> : <HandoverStaffDirectory people={people} />}
    {dataError && <p className="text-sm text-destructive">이용자 또는 활동지원사 정보를 불러오지 못했습니다. 다시 확인해주세요.</p>}
    <div className="flex flex-wrap gap-2"><Button type="button" variant={mode === "intake" ? "default" : "outline"} onClick={() => { setMode("intake"); setWorkerId(""); setStaffId(""); }}>① 전임 → 전담인력</Button><Button type="button" variant={mode === "release" ? "default" : "outline"} onClick={() => { setMode("release"); setWorkerId(""); setStaffId(""); }}>② 전담인력 → 후임 ({pending.length})</Button></div>
    {mode === "intake" ? <div className="grid gap-3 md:grid-cols-2">
      <div><Label>이용자 *</Label><SearchableNameSelect label="전담인수 이용자" value={userId} onValueChange={(id) => { setUserId(id); setWorkerId(""); }} options={users.map((user) => ({ id: user.id, name: user.name, detail: user.phone || "연락처 없음" }))} /></div>
      <div><Label>종료할 전임 활동지원사 *</Label><SearchableNameSelect label="종료할 전임 활동지원사" value={workerId} onValueChange={setWorkerId} options={workers.filter((worker) => assignedIds.includes(worker.id)).map((worker) => ({ id: worker.id, name: worker.name, detail: worker.phone || "연락처 없음" }))} /></div>
    </div> : <div className="grid gap-3 md:grid-cols-2">
      <div><Label>전담인력 인수 후 대기 기록 *</Label><SearchableNameSelect label="인계 대기 기록" value={pendingId} onValueChange={selectPending} options={pending.map((item) => ({ id: item.id, name: item.userName, detail: `${item.userPhone || "연락처 없음"} · ${item.prevWorkerName || "전임 미등록"} → ${item.staffName || "전담인력"} · ${item.takeoverDate}` }))} /></div>
      <div><Label>후임 활동지원사 *</Label><SearchableNameSelect label="후임 활동지원사" value={workerId} onValueChange={setWorkerId} options={workers.filter((worker) => !isWorkerRetired(worker)).map((worker) => ({ id: worker.id, name: worker.name, detail: worker.phone || "연락처 없음" }))} /></div>
    </div>}
    <div className="grid gap-3 md:grid-cols-3"><div><Label>{mode === "intake" ? "인수할 전담인력" : "후임에게 인계할 전담인력"} *</Label><SearchableNameSelect label="전담인력" value={staffId} onValueChange={setStaffId} options={activeStaff.map((person) => ({ id: person.id, name: person.name, detail: `${person.role}${activeStaff.filter((item) => item.name === person.name).length > 1 ? ` · ${person.id.slice(-4)}` : ""}` }))} /></div><div><Label>{mode === "intake" ? "전임 서비스 종료일" : "전담인력 인계일"} *</Label><Input aria-label={mode === "intake" ? "전임 서비스 종료일" : "전담인력 인계일"} type="date" max={todayLocal()} value={handoverDate} onChange={(e) => setHandoverDate(e.target.value)} /></div><div><Label>{mode === "intake" ? "전담인력 인수일" : "후임 서비스 시작일"} *</Label><Input aria-label={mode === "intake" ? "전담인력 인수일" : "후임 서비스 시작일"} type="date" max={todayLocal()} value={takeoverDate} onChange={(e) => setTakeoverDate(e.target.value)} /></div></div>
    {mode === "release" && selectedPending && <div className="space-y-2"><Label>후임 지원사의 실제 서비스 시간</Label><p className="text-xs text-muted-foreground">이전 시간표가 있으면 불러옵니다. 후임과 합의한 시간을 확인하고 수정해주세요.</p><WeeklySchedulePicker value={schedule} onChange={setSchedule} /></div>}
    <div><Label>인계 사유 *</Label><Textarea aria-label="인계 사유" value={reason} onChange={(e) => setReason(e.target.value)} /></div>
    <div><Label>인계 인수 업무사항</Label><Textarea value={tasks} onChange={(e) => setTasks(e.target.value)} /></div>
    <div><Label>서비스 제공 시 유의 사항 및 중요 문제점</Label><Textarea value={notes} onChange={(e) => setNotes(e.target.value)} /></div>
    <div className="flex justify-end"><Button type="button" disabled={disabled || !workerId || !staffId || (mode === "intake" ? !userId : !pendingId)} onClick={() => void save()}>{saving ? "저장 중..." : mode === "intake" ? "전담인력 인수 저장" : "후임 인계 및 매칭 저장"}</Button></div>
  </CardContent></Card>;
}
