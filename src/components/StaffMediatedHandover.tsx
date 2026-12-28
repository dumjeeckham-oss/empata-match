import { useMemo, useState } from "react";
import { useCollection } from "@/hooks/useFirestore";
import { Timestamp } from "@/lib/firebase";
import { HANDOVER_STAFF_COLLECTION } from "@/lib/collectionNames";
import { mergeHandoverStaff, type HandoverStaff } from "@/lib/handoverStaff";
import { saveStaffIntake, saveStaffRelease } from "@/lib/staffHandoverApi";
import { getReusableHandoverText } from "@/lib/handoverHistory";
import { canWorkerReceiveMatching, getWorkerOperationalStatus, isWorkerRetired } from "@/lib/statusLifecycle";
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

export function StaffMediatedHandover({ users, workers, docs, matchingLogs, dataLoading, dataError, addHistorical }: { addHistorical: (record: Omit<HandoverDocument, "id">) => Promise<unknown>; users: (ServiceUser & { id: string })[]; workers: (Worker & { id: string })[]; docs: (HandoverDocument & { id: string })[]; matchingLogs: (MatchingHistoryRecord & { id: string })[]; dataLoading: boolean; dataError: boolean }) {
  const { data: staffRaw, loading: staffLoading, error: staffError } = useCollection<HandoverStaff>(HANDOVER_STAFF_COLLECTION);
  const people = useMemo(() => mergeHandoverStaff(staffRaw || []), [staffRaw]);
  const activeStaff = people.filter((person) => person.active);
  const [mode, setMode] = useState<"intake" | "release">("intake");
  const [historicalOnly, setHistoricalOnly] = useState(false);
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
  const selectableStaff = historicalOnly ? people : activeStaff;
  const staff = selectableStaff.find((person) => person.id === staffId);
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
  const selectUser = (id: string) => {
    setUserId(id);
    setWorkerId("");
    const previousText = getReusableHandoverText(docs, id);
    setTasks(previousText.handoverTasks);
    setNotes(previousText.notes);
  };
  const save = async () => {
    if (disabled || !staff || !workerId) return;
    setSaving(true);
    try {
      const common = { staff, reason, tasks, notes, today: todayLocal() };
      if (historicalOnly) {
        const worker = workers.find((item) => item.id === workerId);
        if (!selectedUser || !worker) throw new Error("이용자와 당시 활동지원사를 선택해주세요.");
        if (!reason.trim()) throw new Error("인계 사유를 입력해주세요.");
        if (!handoverDate || !takeoverDate || handoverDate > todayLocal() || takeoverDate > todayLocal() || takeoverDate < handoverDate) throw new Error("인계일과 인수일의 순서를 확인해주세요.");
        const staffLabel = `${staff.role} ${staff.name}`;
        await addHistorical({ userId: selectedUser.id, userName: selectedUser.name || "", userPhone: selectedUser.phone || "", userAddress: selectedUser.address || "", voucherTier: selectedUser.voucherTier || 1, voucherTierLabel: selectedUser.voucherTierLabel || "", voucherIncomeType: selectedUser.voucherIncomeType || "", disabilityType: selectedUser.disabilityType || "", reason: reason.trim(), handoverTasks: tasks.trim(), notes: notes.trim(), handoverDate, takeoverDate, handoverPersonName: mode === "intake" ? worker.name : staffLabel, takeoverPersonName: mode === "intake" ? staffLabel : worker.name, handoverKind: mode === "intake" ? "staff_intake" : "staff_to_worker", historicalRecordOnly: true, staffId: staff.id, staffName: staff.name, staffRole: staff.role, ...(mode === "intake" ? { prevWorkerId: worker.id, prevWorkerName: worker.name, prevWorkerPhone: worker.phone || "" } : { nextWorkerId: worker.id, nextWorkerName: worker.name, nextWorkerPhone: worker.phone || "" }), createdAt: Timestamp.now(), updatedAt: Timestamp.now() });
        toast({ title: "과거 전담인력 인계인수서를 저장했습니다", description: "현재 담당 배정과 활동지원사 상태는 유지됩니다." });
        setUserId(""); setWorkerId(""); setStaffId(""); setReason(""); setTasks(""); setNotes("");
        return;
      }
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
    <label className="flex items-start gap-2 rounded-md border bg-amber-50 p-3 text-sm"><input type="checkbox" checked={historicalOnly} onChange={(event) => { setHistoricalOnly(event.target.checked); setUserId(""); setWorkerId(""); setStaffId(""); setPendingId(""); setTasks(""); setNotes(""); }} /><span><strong>과거 인계인수서 기록 보완</strong><br />퇴사한 활동지원사도 검색할 수 있으며, 서류만 저장하고 현재 배정과 근무 상태는 변경하지 않습니다.</span></label>
    <div className="flex flex-wrap gap-2"><Button type="button" variant={mode === "intake" ? "default" : "outline"} onClick={() => { setMode("intake"); setWorkerId(""); setStaffId(""); }}>① 전임 → 전담인력</Button><Button type="button" variant={mode === "release" ? "default" : "outline"} onClick={() => { setMode("release"); setWorkerId(""); setStaffId(""); }}>② 전담인력 → 후임 ({pending.length})</Button></div>
    {historicalOnly ? <div className="grid gap-3 md:grid-cols-2">
      <div><Label>이용자 *</Label><SearchableNameSelect label="과거 전담인계 이용자" value={userId} onValueChange={selectUser} options={users.map((user) => ({ id: user.id, name: user.name, detail: user.phone || "연락처 없음" }))} /></div>
      <div><Label>{mode === "intake" ? "당시 전임 활동지원사" : "당시 후임 활동지원사"} *</Label><SearchableNameSelect label="과거 전담인계 활동지원사" value={workerId} onValueChange={setWorkerId} options={workers.map((worker) => ({ id: worker.id, name: worker.name, detail: `${worker.phone || "연락처 없음"}${isWorkerRetired(worker) ? " · 퇴사" : ""}` }))} /></div>
    </div> : mode === "intake" ? <div className="grid gap-3 md:grid-cols-2">
      <div><Label>이용자 *</Label><SearchableNameSelect label="전담인수 이용자" value={userId} onValueChange={selectUser} options={users.map((user) => ({ id: user.id, name: user.name, detail: user.phone || "연락처 없음" }))} /></div>
      <div><Label>종료할 전임 활동지원사 *</Label><SearchableNameSelect label="종료할 전임 활동지원사" value={workerId} onValueChange={setWorkerId} options={workers.filter((worker) => assignedIds.includes(worker.id)).map((worker) => ({ id: worker.id, name: worker.name, detail: worker.phone || "연락처 없음" }))} /></div>
    </div> : <div className="grid gap-3 md:grid-cols-2">
      <div><Label>전담인력 인수 후 대기 기록 *</Label><SearchableNameSelect label="인계 대기 기록" value={pendingId} onValueChange={selectPending} options={pending.map((item) => ({ id: item.id, name: item.userName, detail: `${item.userPhone || "연락처 없음"} · ${item.prevWorkerName || "전임 미등록"} → ${item.staffName || "전담인력"} · ${item.takeoverDate}` }))} /></div>
      <div><Label>후임 활동지원사 *</Label><SearchableNameSelect label="후임 활동지원사" value={workerId} onValueChange={setWorkerId} options={workers.filter((worker) => canWorkerReceiveMatching(worker)).map((worker) => ({ id: worker.id, name: worker.name, detail: `${worker.phone || "연락처 없음"} · ${getWorkerOperationalStatus(worker)}` }))} /></div>
    </div>}
    <div className="grid gap-3 md:grid-cols-3"><div><Label>{mode === "intake" ? "인수할 전담인력" : "후임에게 인계할 전담인력"} *</Label><SearchableNameSelect label="전담인력" value={staffId} onValueChange={setStaffId} options={selectableStaff.map((person) => ({ id: person.id, name: person.name, detail: `${person.role}${person.active ? "" : " · 비활성"}${selectableStaff.filter((item) => item.name === person.name).length > 1 ? ` · ${person.id.slice(-4)}` : ""}` }))} /></div><div><Label>{mode === "intake" ? "전임 서비스 종료일" : "전담인력 인계일"} *</Label><Input aria-label={mode === "intake" ? "전임 서비스 종료일" : "전담인력 인계일"} type="date" max={todayLocal()} value={handoverDate} onChange={(e) => setHandoverDate(e.target.value)} /></div><div><Label>{mode === "intake" ? "전담인력 인수일" : "후임 서비스 시작일"} *</Label><Input aria-label={mode === "intake" ? "전담인력 인수일" : "후임 서비스 시작일"} type="date" max={todayLocal()} value={takeoverDate} onChange={(e) => setTakeoverDate(e.target.value)} /></div></div>
    {!historicalOnly && mode === "release" && selectedPending && <div className="space-y-2"><Label>후임 지원사의 실제 서비스 시간</Label><p className="text-xs text-muted-foreground">이전 시간표가 있으면 불러옵니다. 후임과 합의한 시간을 확인하고 수정해주세요.</p><WeeklySchedulePicker value={schedule} onChange={setSchedule} /></div>}
    <div><Label>인계 사유 *</Label><Textarea aria-label="인계 사유" value={reason} onChange={(e) => setReason(e.target.value)} /></div>
    <div><Label>인계 인수 업무사항</Label><Textarea value={tasks} onChange={(e) => setTasks(e.target.value)} /></div>
    <div><Label>서비스 제공 시 유의 사항 및 중요 문제점</Label><Textarea value={notes} onChange={(e) => setNotes(e.target.value)} /></div>
    <div className="flex justify-end"><Button type="button" disabled={disabled || !workerId || !staffId || (historicalOnly ? !userId : mode === "intake" ? !userId : !pendingId)} onClick={() => void save()}>{saving ? "저장 중..." : historicalOnly ? "과거 인계인수서 저장" : mode === "intake" ? "전담인력 인수 저장" : "후임 인계 및 매칭 저장"}</Button></div>
  </CardContent></Card>;
}
