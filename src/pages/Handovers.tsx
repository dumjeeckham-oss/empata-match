/* eslint-disable @typescript-eslint/no-explicit-any */
import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useCollection } from "@/hooks/useFirestore";
import { canWorkerReceiveMatching, getWorkerOperationalStatus } from "@/lib/statusLifecycle";
import { type ServiceUser, type Worker, type HandoverDocument, type MatchingHistoryRecord, VOUCHER_HOURS } from "@/types";
import { HANDOVERS_COLLECTION, HANDOVER_STAFF_COLLECTION, USERS_COLLECTION, WORKERS_COLLECTION, MATCHING_HISTORY_COLLECTION } from "@/lib/collectionNames";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { SpellCheckButton } from "@/components/SpellCheckButton";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { toast } from "@/hooks/use-toast";
import { Timestamp, db } from "@/lib/firebase";
import { doc, runTransaction, serverTimestamp } from "firebase/firestore";
import { buildHelperArraysFromIds, syncUserToWorkers } from "@/lib/assignments";
import { buildHandoverDocumentHistory, findExistingMatchForHandover, getReusableHandoverText } from "@/lib/handoverHistory";
import { findHistoricalWorkers, resolveHistoricalWorker } from "@/lib/handoverBackfill";
import dongbaekLogo from "@/assets/dongbaek-logo.png";
import { formatVoucherTier } from "@/lib/userVoucher";
import { formatScheduleSummary } from "@/lib/workBoard";
import { StaffMediatedHandover } from "@/components/StaffMediatedHandover";
import { DEFAULT_HANDOVER_STAFF, mergeHandoverStaff, type HandoverStaff } from "@/lib/handoverStaff";
import { SearchableNameSelect } from "@/components/SearchableNameSelect";

import { Printer, X, Edit2, Trash2 } from "lucide-react";

function safeMsg(e: unknown): string {
  if (e instanceof Error) return e.message;
  return String(e);
}

function normalizePhone(phone: string): string {
  return (phone || "").replace(/\D/g, "");
}

function labelWithLast4(name: string, phone: string): string {
  const last4 = normalizePhone(phone).slice(-4);
  return last4 ? `${name}(${last4})` : name;
}

export default function Handovers() {
  const { data: staffRaw, loading: staffLoading, error: staffError } = useCollection<HandoverStaff>(HANDOVER_STAFF_COLLECTION);
  const { data: usersRaw, update: updateUser, loading: usersLoading, error: usersError } = useCollection<ServiceUser>(USERS_COLLECTION);
  const { data: workersRaw, update: updateWorker, loading: workersLoading, error: workersError } = useCollection<Worker>(WORKERS_COLLECTION);
  const { data: docsRaw, add: addHandover, update: updateHandover, remove: removeHandover, loading, error: docsError } = useCollection<HandoverDocument>(HANDOVERS_COLLECTION);
  const users = usersRaw || [];
  const workers = workersRaw || [];
  const docs = docsRaw || [];
  const {
    data: matchingHistoryRaw,
    add: addMatchingHistory,
    update: updateMatchingHistory,
    loading: matchingLoading,
    error: matchingError,
  } = useCollection<MatchingHistoryRecord>(MATCHING_HISTORY_COLLECTION);
  const matchingLogs = matchingHistoryRaw || [];
  const [searchParams] = useSearchParams();



  const resolvedHistoryLink = useRef("");
  const manualHistoricalWorker = useRef(false);
  const [dateLookupEnabled, setDateLookupEnabled] = useState(false);
  const directHandoverSection = useRef<HTMLDetailsElement>(null);
  const [historyOnly, setHistoryOnly] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [staffTextEdit, setStaffTextEdit] = useState<{ id: string; originalTasks: string; originalNotes: string; tasks: string; notes: string; originalStaffId: string; staffId: string } | null>(null);
  const [staffTextSaving, setStaffTextSaving] = useState(false);
  const [userId, setUserId] = useState<string>("");
  const [nextWorkerId, setNextWorkerId] = useState<string>("");
  const [pendingSuccessorId, setPendingSuccessorId] = useState<string>("");
  const [selectedPrevWorkerId, setSelectedPrevWorkerId] = useState<string>("");
  const [prevSearchEditing, setPrevSearchEditing] = useState(false);
  
  const [handoverPersonName, setHandoverPersonName] = useState<string>("");
  const [handoverDate, setHandoverDate] = useState<string>(new Date().toISOString().slice(0, 10));
  const [takeoverPersonName, setTakeoverPersonName] = useState<string>("");
  const [takeoverDate, setTakeoverDate] = useState<string>(new Date().toISOString().slice(0, 10));
  const [reason, setReason] = useState<string>("");
  const [handoverTasks, setHandoverTasks] = useState<string>(""); // New field for handover tasks
  const [notes, setNotes] = useState<string>("");
  const [printDoc, setPrintDoc] = useState<HandoverDocument | null>(null);

  const selectedUser = useMemo(() => users.find((u) => u.id === userId), [users, userId]);
  const nextWorker = useMemo(() => workers.find((w) => w.id === nextWorkerId), [workers, nextWorkerId]);

  useEffect(() => {
    const handleWorkspaceSelection = (event: Event) => {
      const detail = (event as CustomEvent<{ newlyRegisteredWorkerId?: string }>).detail;
      if (detail?.newlyRegisteredWorkerId) setPendingSuccessorId(detail.newlyRegisteredWorkerId);
    };
    window.addEventListener("dong100:select-workspace", handleWorkspaceSelection);
    return () => window.removeEventListener("dong100:select-workspace", handleWorkspaceSelection);
  }, []);

  useEffect(() => {
    if (!pendingSuccessorId) return;
    const worker = workers.find((item) => item.id === pendingSuccessorId);
    if (!worker) return;
    setNextWorkerId(worker.id);
    setTakeoverPersonName(worker.name);
    setPendingSuccessorId("");
  }, [pendingSuccessorId, workers]);

  const openNewSuccessorRegistration = () => {
    window.dispatchEvent(new CustomEvent("dong100:open-workspace", {
      detail: { pathname: "/workers", search: "?handoverReturn=1", returnToCurrent: true },
    }));
    toast({ title: "새 작업 탭을 열었습니다", description: "활동지원사를 등록한 뒤 기존 인계인수서 작업 탭에서 이어서 작성하세요." });
  };

  const requestedOldWorkerId = searchParams.get("oldWorkerId") || searchParams.get("prevWorkerId") || "";
  const prevWorkerId = selectedPrevWorkerId || (prevSearchEditing ? "" : ((userId && userId === searchParams.get("userId") ? requestedOldWorkerId : "") || selectedUser?.assignedHelperIds?.[0] || selectedUser?.assigned_workers?.[0] || ""));
  const prevWorker = useMemo(() => {
    if (!selectedUser || prevSearchEditing) return undefined;
    if (prevWorkerId) {
      const byId = workers.find((w) => w.id === prevWorkerId);
      if (byId) return byId;
      return undefined;
    }
    const name = (selectedUser.assignedHelperNames?.[0] || "").trim();
    const phone = normalizePhone(selectedUser.assignedHelperPhones?.[0] || "");
    if (!name && !phone) return undefined;
    return workers.find((w) => {
      const wName = String(w?.name || "").trim();
      const wPhone = normalizePhone(w?.phone || "");
      if (name && phone) return wName === name && wPhone === phone;
      if (phone) return wPhone === phone;
      return wName === name;
    });
  }, [selectedUser, workers, prevWorkerId, prevSearchEditing]);

  useEffect(() => {
    if (!editingId && !prevSearchEditing) {
      if (prevWorker?.name) {
        setHandoverPersonName(prevWorker.name);
      } else {
        const fallbackName = prevWorkerId ? "" : (selectedUser?.assignedHelperNames?.[0] || "").trim();
        if (fallbackName) setHandoverPersonName(fallbackName);
      }
    }
  }, [selectedUser, prevWorker, prevWorkerId, editingId, prevSearchEditing]);

  useEffect(() => {
    if (loading || !userId || editingId) return;
    const previousText = getReusableHandoverText(docs, userId);
    setHandoverTasks(previousText.handoverTasks);
    setNotes(previousText.notes);
  }, [userId, docs, loading, editingId]);

  // 이용자/활동지원사 관리에서 담당자 교체 시 넘어온 값으로 자동 채움
  useEffect(() => {
    const qUserId = searchParams.get("userId") || "";
    const qNextWorkerId = searchParams.get("nextWorkerId") || "";
    const qEndDate = searchParams.get("endDate") || "";
    if (qUserId) { setUserId(qUserId); if (directHandoverSection.current) directHandoverSection.current.open = true; }
    if (requestedOldWorkerId) setSelectedPrevWorkerId(requestedOldWorkerId);
    if (qNextWorkerId) setNextWorkerId(qNextWorkerId);
    if (qEndDate) { setHandoverDate(qEndDate); if (searchParams.get("historyOnly") === "1") setTakeoverDate(qEndDate); }
    setHistoryOnly(searchParams.get("historyOnly") === "1");
    setDateLookupEnabled(false); manualHistoricalWorker.current = false;
    if (qUserId && !reason) setReason("담당 활동지원사 변경");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);


  // 구형 매칭 이력은 이름·전화번호가 유일하게 일치할 때만 전임자를 연결한다.
  useEffect(() => {
    const matchId = searchParams.get("matchId") || "";
    const requestedUser = searchParams.get("userId") || "";
    if (!matchId || matchingLoading || workersLoading || matchingError || workersError || resolvedHistoryLink.current === matchId || userId !== requestedUser) return;
    const record = matchingLogs.find((item) => item.id === matchId && item.userId === requestedUser);
    if (!record) return;
    const worker = resolveHistoricalWorker(record, workers);
    resolvedHistoryLink.current = matchId;
    setSelectedPrevWorkerId(worker?.id || "");
    setPrevSearchEditing(!worker);
    setHandoverPersonName(worker?.name || "");
  }, [searchParams, userId, matchingLoading, workersLoading, matchingError, workersError, matchingLogs, workers]);

  const dateLookup = useMemo(() => selectedUser && historyOnly && dateLookupEnabled
    ? findHistoricalWorkers(selectedUser, handoverDate, matchingLogs, workers)
    : { workers: [], unresolved: false }, [selectedUser, historyOnly, dateLookupEnabled, handoverDate, matchingLogs, workers]);

  useEffect(() => {
    if (!historyOnly || !dateLookupEnabled || !selectedUser || usersLoading || workersLoading || matchingLoading || usersError || workersError || matchingError || manualHistoricalWorker.current) return;
    const worker = !dateLookup.unresolved && dateLookup.workers.length === 1 ? dateLookup.workers[0] : undefined;
    setSelectedPrevWorkerId(worker?.id || "");
    setPrevSearchEditing(!worker);
    setHandoverPersonName(worker?.name || "");
  }, [historyOnly, dateLookupEnabled, selectedUser, dateLookup, usersLoading, workersLoading, matchingLoading, usersError, workersError, matchingError]);

  // 담당 변경 내역을 매칭 히스토리에 자동 기록 (전임 해제 + 후임 매칭)
  const recordHandoverHistory = async (
    user: ServiceUser & { id?: string },
    fromWorker: (Worker & { id?: string }) | undefined,
    toWorker: Worker & { id?: string },
    existingDocument?: HandoverDocument
  ) => {
    try {
      const note = `인계·인수서 작성 (${fromWorker?.name || "미배정"} → ${toWorker.name}) / 사유: ${reason.trim() || "-"}`;
      if (fromWorker?.id && fromWorker.id !== toWorker.id) {
        const releaseRecord: Omit<MatchingHistoryRecord, "id"> = {
          type: "해제",
          userId: user.id!,
          userName: user.name,
          userPhone: user.phone,
          workerId: fromWorker.id,
          workerName: fromWorker.name,
          workerPhone: fromWorker.phone,
          date: user.matchingHistory?.find((entry) => entry.workerId === fromWorker.id)?.serviceStartDate || user.serviceStartDate || handoverDate,
          endDate: handoverDate,
          serviceSchedule: fromWorker?.id ? user.assignmentSchedules?.[fromWorker.id] : undefined,
          notes: note,
        };
        const releaseCandidates = matchingLogs.filter((record) =>
          record.userId === releaseRecord.userId &&
          record.workerId === releaseRecord.workerId &&
          record.type === "해제" &&
          record.id
        );
        const existingRelease = (existingDocument?.handoverDate
          ? releaseCandidates.find((record) => record.endDate === existingDocument.handoverDate)
          : undefined)
          || releaseCandidates.find((record) => record.endDate === releaseRecord.endDate)
          || releaseCandidates.find((record) => String(record.notes || "").startsWith("인계·인수서 작성"));
        if (existingRelease?.id) await updateMatchingHistory(existingRelease.id, releaseRecord);
        else await addMatchingHistory(releaseRecord);
      }
      const matchingRecord: Omit<MatchingHistoryRecord, "id"> = {
        type: "매칭",
        userId: user.id!,
        userName: user.name,
        userPhone: user.phone,
        workerId: toWorker.id!,
        workerName: toWorker.name,
        workerPhone: toWorker.phone,
        date: takeoverDate,
        serviceSchedule: (fromWorker?.id ? user.assignmentSchedules?.[fromWorker.id] : undefined) || user.weeklySchedule || [],
        notes: note,
      };
      const generatedMatches = matchingLogs.filter((record) =>
        record.userId === user.id &&
        record.workerId === toWorker.id &&
        record.type === "매칭" &&
        !record.endDate &&
        record.id &&
        String(record.notes || "").startsWith("인계·인수서 작성")
      );
      const existingMatch = (existingDocument?.takeoverDate
        ? generatedMatches.find((record) => record.date === existingDocument.takeoverDate)
        : undefined) || generatedMatches[0] || findExistingMatchForHandover(matchingLogs, user.id!, toWorker.id!);
      if (existingMatch?.id) {
        await updateMatchingHistory(existingMatch.id, {
          ...matchingRecord,
          date: existingDocument?.takeoverDate === existingMatch.date ? matchingRecord.date : (existingMatch.date || matchingRecord.date),
        });
      } else {
        await addMatchingHistory(matchingRecord);
      }
    } catch (e) {
      console.error("매칭 히스토리 기록 실패:", e);
    }
  };


  const handleSave = async () => {
    try {
      if (!selectedUser?.id) {
        alert("❌ 저장 불가: 이용자(수급자)를 선택해주세요.");
        return;
      }
      if (!handoverPersonName.trim() || !handoverDate) {
        alert("❌ 저장 불가: 인계자 성명/인계일은 필수입니다.");
        return;
      }
      if (!nextWorker?.id) {
        alert("❌ 저장 불가: 후임 활동지원사를 검색한 뒤 목록에서 선택해주세요.");
        return;
      }
      if (!takeoverPersonName.trim() || !takeoverDate) {
        alert("❌ 저장 불가: 인수자 성명/인수일은 필수입니다.");
        return;
      }
      if (!reason.trim()) {
        alert("❌ 저장 불가: 인계 사유는 필수입니다.");
        return;
      }
      if (!historyOnly && nextWorker && !canWorkerReceiveMatching(nextWorker)) {
        alert("현재 인계에는 퇴사한 활동지원사를 배정할 수 없습니다. 과거 서류 작성이라면 과거 기록 보완을 선택해주세요.");
        return;
      }
      if (!prevWorker?.id) {
        alert("직접 인계할 전임 활동지원사를 선택해주세요. 전담인력이 인계하는 경우 위의 전담인력 인계 절차를 사용해주세요.");
        return;
      }
      if (takeoverPersonName.trim() !== nextWorker.name.trim() || (prevWorker && handoverPersonName.trim() !== prevWorker.name.trim())) {
        alert("전담인력이 중간에서 인계하는 경우 위의 '전임 → 전담인력' 또는 '전담인력 → 후임' 절차를 사용해주세요. 직접 인계는 선택한 활동지원사의 이름과 인계·인수자 이름이 같아야 합니다.");
        return;
      }

      if (historyOnly && takeoverDate < handoverDate) {
        alert("인수일은 인계일보다 빠를 수 없습니다.");
        return;
      }
      const sourceRecord = matchingLogs.find((item) => item.id === searchParams.get("matchId") && item.userId === selectedUser.id);
      const existingDoc = editingId ? docs.find((item) => item.id === editingId) : undefined;
      const existingSource = existingDoc?.userId === selectedUser.id && existingDoc.prevWorkerId === prevWorker.id ? existingDoc.sourceMatchingHistoryId : "";
      const sourceMatchingHistoryId = historyOnly && sourceRecord && resolveHistoricalWorker(sourceRecord, workers)?.id === prevWorker.id ? sourceRecord.id || "" : existingSource || "";

      const transferredSchedule = (prevWorker?.id ? selectedUser.assignmentSchedules?.[prevWorker.id] : undefined) || selectedUser.weeklySchedule || [];

      const updatedDocumentHistory = buildHandoverDocumentHistory({
        entries: selectedUser.matchingHistory,
        previousWorkerId: prevWorker?.id,
        nextWorker: { id: nextWorker.id, name: nextWorker.name, phone: nextWorker.phone },
        handoverDate,
        takeoverDate,
        reasonDetail: reason.trim(),
        serviceSchedule: transferredSchedule,
      });
      const correctedDocumentHistory = existingDoc
        ? updatedDocumentHistory.map((entry) => ({
          ...entry,
          serviceEndDate: entry.workerId === prevWorker?.id && entry.serviceEndDate === existingDoc.handoverDate ? handoverDate : entry.serviceEndDate,
          serviceStartDate: entry.workerId === nextWorker.id && entry.serviceStartDate === existingDoc.takeoverDate ? takeoverDate : entry.serviceStartDate,
        }))
        : updatedDocumentHistory;
      const newHelperIds = Array.from(new Set([
        ...(selectedUser.assignedHelperIds || []).filter((workerId) => workerId !== prevWorker?.id),
        nextWorker.id!,
      ]));
      const newHelperArrays = buildHelperArraysFromIds(newHelperIds, workers);
      const updatedAssignmentSchedules = { ...(selectedUser.assignmentSchedules || {}) };
      if (prevWorker?.id && prevWorker.id !== nextWorker.id) delete updatedAssignmentSchedules[prevWorker.id];
      updatedAssignmentSchedules[nextWorker.id!] = transferredSchedule;

      const payload: Omit<HandoverDocument, "id"> = {
        historicalRecordOnly: historyOnly,
        sourceMatchingHistoryId,
        userId: selectedUser.id!,
        userName: selectedUser.name,
        userPhone: selectedUser.phone,
        userAddress: selectedUser.address,
        voucherTier: selectedUser.voucherTier,
        voucherTierLabel: selectedUser.voucherTierLabel || "",
        voucherIncomeType: selectedUser.voucherIncomeType || "",
        disabilityType: selectedUser.disabilityType,
        reason: reason.trim(),
        handoverPersonName: handoverPersonName.trim(),
        handoverDate,
        takeoverPersonName: takeoverPersonName.trim(),
        takeoverDate,
        prevWorkerId: prevWorker?.id,
        prevWorkerName: prevWorker?.name,
        prevWorkerPhone: prevWorker?.phone,
        nextWorkerId: nextWorker.id!,
        nextWorkerName: nextWorker.name,
        nextWorkerPhone: nextWorker.phone,
        notes: notes.trim(),
        handoverTasks: handoverTasks.trim(),
        updatedAt: Timestamp.now(),
      };

      if (historyOnly) {
        // 과거 서류 보완은 현재 배정, 근무 상태, 매칭 이력을 변경하지 않는다.
        if (editingId) await updateHandover(editingId, payload);
        else await addHandover({ ...payload, createdAt: Timestamp.now() });
        toast({ title: "과거 인계·인수서를 저장했습니다", description: "현재 담당 배정과 활동지원사 상태는 유지됩니다." });
        resetForm();
        return;
      }

      if (editingId) {
        // 기존 인계·인수서 수정
        await updateHandover(editingId, payload);
        // 데이터 동기화 로직 (수정 시에도 담당 활동지원사 변경 반영)
        const prevHelperIds = selectedUser.assignedHelperIds ?? [];
        const updatedUserEdit: Partial<ServiceUser> = {
          assignedHelperIds: newHelperIds,
          assigned_workers: newHelperIds,
          assignedHelperNames: newHelperArrays.names,
          assignedHelperPhones: newHelperArrays.phones,
          matchingHistory: correctedDocumentHistory,
          assignmentSchedules: updatedAssignmentSchedules,
          contractStatus: "서비스중",
          resignationDate: "",
        };
        await updateUser(selectedUser.id!, updatedUserEdit as any);
        await syncUserToWorkers(
          selectedUser.id!,
          { name: selectedUser.name, phone: selectedUser.phone, assignedHelperIds: newHelperIds },
          workers as any,
          prevHelperIds,
          updateWorker as any
        );
        if (prevWorker?.id && prevWorker.id !== nextWorker.id) {
          const remainingIds = (prevWorker.assignedUserIds || []).filter((id) => id !== selectedUser.id);
          await updateWorker(prevWorker.id, {
            contractStatus: remainingIds.length > 0 ? "근무중" : "대기",
            waitingForMatch: remainingIds.length === 0,
            serviceEndDate: remainingIds.length === 0 ? handoverDate : null,
          });
        }
        await updateWorker(nextWorker.id, {
          contractStatus: "근무중",
          waitingForMatch: false,
          serviceEndDate: null,
          retirementDate: "",
          resignationDate: "",
        });
        await recordHandoverHistory(selectedUser, prevWorker, nextWorker, existingDoc);
        toast({ title: "업무 인계·인수서 수정 완료" });

      } else {
        (payload as any).createdAt = Timestamp.now();
        await addHandover(payload as any);
        
        // Update user assignment on edit as well
        const prevHelperIds = selectedUser.assignedHelperIds ?? [];
        const updatedUser: Partial<ServiceUser> = {
          assignedHelperIds: newHelperIds,
          assigned_workers: newHelperIds,
          assignedHelperNames: newHelperArrays.names,
          assignedHelperPhones: newHelperArrays.phones,
          matchingHistory: correctedDocumentHistory,
          assignmentSchedules: updatedAssignmentSchedules,
          contractStatus: "서비스중",
          resignationDate: "",
        };
        await updateUser(selectedUser.id!, updatedUser as any);
        await syncUserToWorkers(
          selectedUser.id!,
          { name: selectedUser.name, phone: selectedUser.phone, assignedHelperIds: newHelperIds },
          workers as any,
          prevHelperIds,
          updateWorker as any
        );
        if (prevWorker?.id && prevWorker.id !== nextWorker.id) {
          const remainingIds = (prevWorker.assignedUserIds || []).filter((id) => id !== selectedUser.id);
          await updateWorker(prevWorker.id, {
            contractStatus: remainingIds.length > 0 ? "근무중" : "대기",
            waitingForMatch: remainingIds.length === 0,
            serviceEndDate: remainingIds.length === 0 ? handoverDate : null,
          });
        }
        await updateWorker(nextWorker.id, {
          contractStatus: "근무중",
          waitingForMatch: false,
          serviceEndDate: null,
          retirementDate: "",
          resignationDate: "",
        });
        await recordHandoverHistory(selectedUser, prevWorker, nextWorker);



        toast({
          title: "업무 인계·인수서 저장 완료",
          description: `담당 활동지원사가 ${prevWorker?.name || "미배정"} → ${nextWorker.name}로 변경되었습니다.`,
        });
      }

      resetForm();
    } catch (e) {
      console.error("Handover save failed:", e);
      alert(`❌ 인계·인수서 저장 실패\n사유: ${safeMsg(e)}`);
    }
  };

  const handleEdit = (doc: HandoverDocument) => {
    if (doc.handoverKind) { toast({ title: "전담인력 인계 기록은 직접 수정할 수 없습니다", description: "연결된 서비스 이력을 보존하기 위해 담당자와 확인해주세요.", variant: "destructive" }); return; }
    if (directHandoverSection.current) directHandoverSection.current.open = true;
    setEditingId(doc.id);
    setHistoryOnly(Boolean(doc.historicalRecordOnly));
    setDateLookupEnabled(false); manualHistoricalWorker.current = false;
    setUserId(doc.userId);
    setNextWorkerId(doc.nextWorkerId);
    setHandoverPersonName(doc.handoverPersonName);
    setSelectedPrevWorkerId(doc.prevWorkerId || "");
    setPrevSearchEditing(false);
    setHandoverDate(doc.handoverDate);
    setTakeoverPersonName(doc.takeoverPersonName);
    setTakeoverDate(doc.takeoverDate);
    setReason(doc.reason);
    setNotes(doc.notes || "");
    setHandoverTasks(doc.handoverTasks || "");
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const saveStaffText = async () => {
    if (!staffTextEdit || staffTextSaving || staffLoading || staffError || matchingLoading || matchingError) return;
    const selected = mergeHandoverStaff(staffRaw || []).find((person) => person.id === staffTextEdit.staffId && person.active);
    if (!selected) { toast({ title: "전담인력을 선택해주세요", variant: "destructive" }); return; }
    const original = docs.find((item) => item.id === staffTextEdit.id);
    if (!original?.handoverKind) return;
    const changedStaff = selected.id !== staffTextEdit.originalStaffId || selected.name !== original.staffName || selected.role !== original.staffRole;
    const logNotes = original.handoverKind === "staff_intake" ? `전담인력에게 인계: ${original.staffName}` : `전담인력 ${original.staffName}에게서 인계`;
    const logs = changedStaff ? matchingLogs.filter((item) => item.userId === original.userId && item.workerId === (original.handoverKind === "staff_intake" ? original.prevWorkerId : original.nextWorkerId) && item.type === (original.handoverKind === "staff_intake" ? "해제" : "매칭") && (original.handoverKind === "staff_intake" ? item.endDate === original.handoverDate : item.date === original.takeoverDate) && item.notes === logNotes && item.id) : [];
    if (changedStaff && logs.length !== 1) { toast({ title: "전담인력을 수정하지 못했습니다", description: "연결된 매칭 이력을 정확히 확인할 수 없습니다. 이력 목록을 확인해주세요.", variant: "destructive" }); return; }
    setStaffTextSaving(true);
    try {
      await runTransaction(db, async (tx) => {
        const ref = doc(db, HANDOVERS_COLLECTION, staffTextEdit.id);
        const staffRef = doc(db, HANDOVER_STAFF_COLLECTION, selected.id);
        const [snapshot, staffSnapshot, logSnapshot] = await Promise.all([tx.get(ref), tx.get(staffRef), changedStaff ? tx.get(doc(db, MATCHING_HISTORY_COLLECTION, logs[0].id!)) : Promise.resolve(null)]);
        const current = snapshot.data();
        const currentStaff = staffSnapshot.exists() ? staffSnapshot.data() : DEFAULT_HANDOVER_STAFF.find((item) => item.id === selected.id);
        if (!snapshot.exists() || !current?.handoverKind || current.staffId !== staffTextEdit.originalStaffId || (current.handoverTasks || "") !== staffTextEdit.originalTasks || (current.notes || "") !== staffTextEdit.originalNotes) throw new Error("기록이 변경되었습니다. 화면을 새로고침하고 다시 확인해주세요.");
        if (!currentStaff || currentStaff.active === false || currentStaff.deleted === true || currentStaff.name !== selected.name || currentStaff.role !== selected.role) throw new Error("전담인력 명단이 변경되었습니다. 다시 선택해주세요.");
        if (changedStaff && (!logSnapshot?.exists() || logSnapshot.data()?.notes !== logNotes || logSnapshot.data()?.userId !== original.userId || logSnapshot.data()?.workerId !== (original.handoverKind === "staff_intake" ? original.prevWorkerId : original.nextWorkerId) || (original.handoverKind === "staff_intake" ? logSnapshot.data()?.endDate !== original.handoverDate : logSnapshot.data()?.date !== original.takeoverDate))) throw new Error("연결된 매칭 이력이 변경되었습니다. 다시 확인해주세요.");
        const label = `${selected.role} ${selected.name}`;
        tx.update(ref, { handoverTasks: staffTextEdit.tasks.trim(), notes: staffTextEdit.notes.trim(), staffId: selected.id, staffName: selected.name, staffRole: selected.role, ...(current.handoverKind === "staff_intake" ? { takeoverPersonName: label } : { handoverPersonName: label }), updatedAt: serverTimestamp() });
        if (changedStaff && logSnapshot) tx.update(logSnapshot.ref, { notes: original.handoverKind === "staff_intake" ? `전담인력에게 인계: ${selected.name}` : `전담인력 ${selected.name}에게서 인계`, updatedAt: serverTimestamp() });
      });
      setStaffTextEdit(null);
      toast({ title: "전담인력 인계 내용을 수정했습니다", description: "연결된 매칭 이력에도 반영했습니다." });
    } catch (error) { toast({ title: "인계 내용을 수정하지 못했습니다", description: safeMsg(error), variant: "destructive" }); }
    finally { setStaffTextSaving(false); }
  };

  const handleDelete = async (id: string) => {
    if (docs.find((doc) => doc.id === id)?.handoverKind) { toast({ title: "연결된 인계 기록은 직접 삭제할 수 없습니다", description: "서비스 이력과 연결된 문서입니다.", variant: "destructive" }); return; }
    if (!confirm("정말 삭제하시겠습니까?")) return;
    try {
      await removeHandover(id);
      toast({ title: "삭제 완료" });
    } catch (e) {
      alert("삭제 실패: " + safeMsg(e));
    }
  };

  const resetForm = () => {
    setEditingId(null);
    setHistoryOnly(false);
    setDateLookupEnabled(false); manualHistoricalWorker.current = false;
    setUserId("");
    setNextWorkerId("");
    setHandoverPersonName("");
    setSelectedPrevWorkerId("");
    setPrevSearchEditing(false);
    setHandoverDate(new Date().toISOString().slice(0, 10));
    setTakeoverPersonName("");
    setTakeoverDate(new Date().toISOString().slice(0, 10));
    setReason("");
    setHandoverTasks("");
    setNotes("");
  };

  const handlePrint = (doc: HandoverDocument) => {
    // 별도 브라우저 창을 열지 않고 현재 화면의 숨겨진 프레임에서 인쇄한다.
    const frame = document.createElement("iframe");
    frame.setAttribute("aria-hidden", "true");
    frame.title = "인계인수서 인쇄";
    Object.assign(frame.style, { position: "fixed", width: "0", height: "0", border: "0", opacity: "0" });
    document.body.appendChild(frame);
    const printWindow = frame.contentWindow;
    if (!printWindow) {
      frame.remove();
      toast({ title: "인쇄 화면을 준비하지 못했습니다", description: "다시 시도해주세요.", variant: "destructive" });
      return;
    }
    const cleanup = () => { frame.remove(); setPrintDoc(null); };
    printWindow.addEventListener("afterprint", cleanup, { once: true });
    setPrintDoc(doc);
    setTimeout(async () => {
      try {
      const source = document.querySelector(".handover-print-sheet");
      if (!source || !frame.isConnected) {
        cleanup();
        toast({ title: "인쇄 양식을 준비하지 못했습니다", description: "다시 시도해주세요.", variant: "destructive" });
        return;
      }
      const target = printWindow.document;
      target.title = "업무 인계·인수서";
      const stylesReady = Array.from(document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]')).map((link) => new Promise<void>((resolve) => {
        const copy = target.createElement("link");
        copy.rel = "stylesheet";
        copy.href = link.href;
        copy.onload = () => resolve();
        copy.onerror = () => resolve();
        target.head.appendChild(copy);
        setTimeout(resolve, 3000);
      }));
      document.querySelectorAll("head style").forEach((style) => target.head.appendChild(style.cloneNode(true)));
      const style = target.createElement("style");
      style.textContent = `
        @page { size: A4 portrait; margin: 15mm 12mm; }
        html, body { width: auto !important; min-height: 0 !important; margin: 0 !important; padding: 0 !important; background: white; }
        *, *::before, *::after { box-sizing: border-box; }
        .handover-print-page { width: 186mm; height: 257mm; display: flex; flex-direction: column; break-inside: avoid; page-break-inside: avoid; }
        .handover-print-content { width: 186mm; flex: 0 0 auto; display: flex; justify-content: center; }
        .handover-print-sheet { width: 186mm; flex: 0 0 auto; color: #000; font-family: 'Malgun Gothic','Dotum',sans-serif; font-size: 10px; line-height: 1.25; }
        .handover-print-sheet > * { flex-shrink: 0; }
        .handover-print-sheet table { border-collapse: collapse; width: 100%; table-layout: fixed; }
        .handover-print-sheet th, .handover-print-sheet td { border: 1px solid #000; padding: 1.4mm 1.8mm; vertical-align: middle; overflow-wrap: anywhere; }
        .handover-print-sheet th { background: #f2f2f2 !important; font-weight: 700; text-align: center; }
        .handover-print-sheet .print-textbox { height: 45mm; white-space: pre-wrap; vertical-align: middle; }
        .handover-print-sheet .print-important { height: 40mm; white-space: pre-wrap; vertical-align: middle; }
        .handover-print-logo { margin-top: auto; padding-top: 3mm; text-align: center; flex-shrink: 0; }
        .handover-print-page table, .handover-print-page tr { break-inside: auto !important; page-break-inside: auto !important; }
      `;
      target.head.appendChild(style);
      const sheet = source.cloneNode(true) as HTMLElement;
      const logo = sheet.querySelector<HTMLElement>(".handover-print-logo");
      if (!logo) {
        cleanup();
        toast({ title: "인쇄 양식을 준비하지 못했습니다", description: "다시 시도해주세요.", variant: "destructive" });
        return;
      }
      logo.remove();
      const page = target.createElement("div");
      page.className = "handover-print-page";
      const content = target.createElement("div");
      content.className = "handover-print-content";
      content.appendChild(sheet);
      page.append(content, logo);
      target.body.appendChild(page);
      await Promise.all(stylesReady);
      await target.fonts.ready;
      await Promise.all(Array.from(target.images).map((image) => image.decode().catch(() => undefined)));
      const availableHeight = Math.max(1, page.clientHeight - logo.offsetHeight - 3 * 96 / 25.4);
      if (sheet.getBoundingClientRect().height > availableHeight) {
        let minimum = 0.02;
        let maximum = 1;
        const resize = (scale: number) => {
          sheet.style.zoom = String(scale);
          sheet.style.width = `${186 / scale}mm`;
        };
        resize(minimum);
        if (sheet.getBoundingClientRect().height > availableHeight) {
          cleanup();
          toast({ title: "인쇄 양식을 한 장에 맞출 수 없습니다", description: "인계 내용을 나누어 작성한 뒤 다시 시도해주세요.", variant: "destructive" });
          return;
        }
        for (let i = 0; i < 14; i += 1) {
          const candidate = (minimum + maximum) / 2;
          resize(candidate);
          if (sheet.getBoundingClientRect().height <= availableHeight) minimum = candidate;
          else maximum = candidate;
        }
        resize(minimum);
      }
      printWindow.focus();
      printWindow.print();
      } catch (error) {
        cleanup();
        toast({ title: "인쇄 양식을 준비하지 못했습니다", description: error instanceof Error ? error.message : "다시 시도해주세요.", variant: "destructive" });
      }
    }, 150);
  };

  const sortedDocs = useMemo(() => {
    return [...docs].sort((a, b) => (b.handoverDate || "").localeCompare(a.handoverDate || ""));
  }, [docs]);

  const getUserForDoc = (doc: HandoverDocument) => users.find((u) => u.id === doc.userId);

  const getHandoverSupportSummary = (doc: HandoverDocument) => {
    const user = getUserForDoc(doc);
    return user?.supportTypes?.length ? user.supportTypes.join(", ") : "신체, 가사, 사회";
  };

  const getHandoverVoucherHours = (doc: HandoverDocument) => {
    const user = getUserForDoc(doc);
    const tier = user?.voucherTier || doc.voucherTier;
    return VOUCHER_HOURS[tier] ? `${VOUCHER_HOURS[tier]}시간` : "—";
  };

  return (
    <div className="space-y-6">
      {/* 인쇄용 영역 */}
      {printDoc && (
        <div className="handover-print-container hidden print:block fixed inset-0 bg-white z-[9999] overflow-auto">
          <style>{`
            @page { size: A4 portrait; margin: 15mm 12mm 15mm 12mm; }
            @media print {
              html, body { width: 210mm; min-height: 297mm; margin: 0 !important; padding: 0 !important; }
              *, *::before, *::after { box-sizing: border-box !important; }
              .handover-print-container { position: static !important; overflow: visible !important; }
              .handover-print-sheet {
                width: 186mm;
                min-height: 267mm;
                display: flex;
                flex-direction: column;
                color: #000;
                font-family: 'Malgun Gothic', 'Dotum', sans-serif;
                font-size: 10px;
                line-height: 1.25;
              }
              .handover-print-sheet table { border-collapse: collapse; width: 100%; table-layout: fixed; }
              .handover-print-sheet th, .handover-print-sheet td { border: 1px solid #000; padding: 1.4mm 1.8mm; vertical-align: middle; }
              .handover-print-sheet th { background: #f2f2f2 !important; font-weight: 700; text-align: center; }
              .handover-print-sheet > * { flex-shrink: 0; }
              .handover-print-sheet .print-textbox { height: 45mm; white-space: pre-wrap; overflow-wrap: anywhere; vertical-align: middle; }
              .handover-print-sheet .print-important { height: 40mm; white-space: pre-wrap; overflow-wrap: anywhere; vertical-align: middle; }
              .handover-print-sheet table { break-inside: auto; page-break-inside: auto; }
              .handover-print-sheet tr { break-inside: auto; page-break-inside: auto; }
              .handover-print-sheet .handover-print-logo { margin-top: auto; padding-top: 4mm; break-inside: avoid; page-break-inside: avoid; }
            }
          `}</style>
          <div className="handover-print-sheet">
            <h1 className="text-2xl font-bold text-center mb-4 underline decoration-double underline-offset-8">업무 인계 · 인수서</h1>

            <h2 className="text-base font-bold mb-2">1. 인적사항</h2>
            <table className="mb-3">
              <tbody>
                <tr>
                  <th>인계자</th>
                  <td>{printDoc.handoverPersonName}</td>
                  <th>인계일</th>
                  <td>{printDoc.handoverDate}</td>
                </tr>
                <tr>
                  <th>인수자</th>
                  <td>{printDoc.takeoverPersonName}</td>
                  <th>인수일</th>
                  <td>{printDoc.takeoverDate}</td>
                </tr>
                <tr>
                  <th>인계사유</th>
                  <td colSpan={3}>{printDoc.reason || "—"}</td>
                </tr>
              </tbody>
            </table>

            <h2 className="text-base font-bold mb-2">수급자(이용자) 정보</h2>
            <table className="mb-3">
              <tbody>
                <tr>
                  <th>이름</th>
                  <td>{printDoc.userName}</td>
                  <th>성별</th>
                  <td>{getUserForDoc(printDoc)?.gender || "—"}</td>
                  <th>나이</th>
                  <td>{getUserForDoc(printDoc)?.age ? `${getUserForDoc(printDoc)?.age}세` : "—"}</td>
                </tr>
                <tr>
                  <th>연락처</th>
                  <td>{printDoc.userPhone || "—"}</td>
                  <th>주소</th>
                  <td colSpan={3}>{printDoc.userAddress || getUserForDoc(printDoc)?.address || "—"}</td>
                </tr>
              </tbody>
            </table>

            <h2 className="text-base font-bold mb-2">2. 인계 인수 업무사항</h2>
            <table className="mb-3">
              <tbody>
                <tr>
                  <th>바우처 구간</th>
                  <td>{formatVoucherTier({ voucherTier: printDoc.voucherTier, voucherTierLabel: printDoc.voucherTierLabel, voucherIncomeType: printDoc.voucherIncomeType })}</td>
                  <th>시간</th>
                  <td>{getHandoverVoucherHours(printDoc)}</td>
                </tr>
                <tr>
                  <th>장애유형</th>
                  <td>{printDoc.disabilityType || "—"}</td>
                  <th>급여제공 내용</th>
                  <td>{getHandoverSupportSummary(printDoc)}</td>
                </tr>
                <tr>
                  <th>인계 인수 업무 내용</th>
                  <td colSpan={3} className="print-textbox">{printDoc.handoverTasks || "—"}</td>
                </tr>
                <tr>
                  <th>서비스 제공시 유의 사항 및 중요 문제점</th>
                  <td colSpan={3} className="print-important">{printDoc.notes || "—"}</td>
                </tr>
              </tbody>
            </table>

            <div className="mt-4 text-center text-sm">
              위와 같이 업무 인계 · 인수를 확인합니다.
            </div>
            <div className="mt-3 text-center text-sm">
              {new Date().getFullYear()}년 {new Date().getMonth() + 1}월 {new Date().getDate()}일
            </div>
            <div className="mt-6 grid grid-cols-3 gap-6 text-center text-xs">
              <div>
                <p className="mb-2 font-bold">인계자</p>
                <div className="h-12 border border-black flex items-center justify-center relative">
                  <span>{printDoc.handoverPersonName}</span><span className="absolute right-2 bottom-1">(인)</span>
                </div>
              </div>
              <div>
                <p className="mb-2 font-bold">인수자</p>
                <div className="h-12 border border-black flex items-center justify-center relative">
                  <span>{printDoc.takeoverPersonName}</span><span className="absolute right-2 bottom-1">(인)</span>
                </div>
              </div>
              <div>
                <p className="mb-2 font-bold">확인</p>
                <div className="h-12 border border-black flex items-center justify-center relative">
                  <span className="absolute right-2 bottom-1">(인)</span>
                </div>
              </div>
            </div>
            <div className="handover-print-logo text-center">
              <img src={dongbaekLogo} alt="동백" className="mx-auto h-12 w-auto object-contain" />
            </div>
          </div>
          <button 
            onClick={() => setPrintDoc(null)} 
            className="print:hidden fixed top-4 right-4 bg-primary text-white p-2 rounded-full shadow-lg"
          >
            <X size={24} />
          </button>
        </div>
      )}
      <div className="flex items-center justify-between no-print">
        <h1 className="page-header mb-0">업무 인계·인수서</h1>
        <Badge variant="secondary">{sortedDocs.length}건</Badge>
      </div>

      <details className="no-print rounded-lg border-2 border-blue-300 bg-blue-50/40">
        <summary className="cursor-pointer px-4 py-3 font-semibold text-blue-900">전담인력 인계인수 작성 · 누르면 펼치기/접기</summary>
        <div className="px-2 pb-2"><StaffMediatedHandover addHistorical={addHandover} users={users} workers={workers} docs={docs} matchingLogs={matchingLogs} dataLoading={usersLoading || workersLoading || loading || matchingLoading} dataError={Boolean(usersError || workersError || docsError || matchingError)} /></div>
      </details>

      <details ref={directHandoverSection} className="no-print rounded-lg border-2 border-amber-300 bg-amber-50/40">
        <summary className="cursor-pointer px-4 py-3 font-semibold text-amber-900">활동지원사 간 인계인수 작성 · 누르면 펼치기/접기</summary>
      <Card className="no-print border-amber-200">
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle className="text-base text-amber-900">
            🟠 {editingId ? "직접 인계·인수서 수정" : "활동지원사 간 직접 인계·인수서"}
          </CardTitle>
          {editingId && (
            <Button variant="ghost" size="sm" onClick={resetForm}>
              <X className="w-4 h-4 mr-1" /> 취소
            </Button>
          )}
        </CardHeader>
        <CardContent className="space-y-4">
          <label className="flex items-start gap-2 rounded-md border bg-amber-50 p-3 text-sm"><input type="checkbox" checked={historyOnly} disabled={Boolean(editingId)} onChange={(event) => { setHistoryOnly(event.target.checked); setDateLookupEnabled(event.target.checked); manualHistoricalWorker.current = false; if (event.target.checked) { setSelectedPrevWorkerId(""); setPrevSearchEditing(true); setHandoverPersonName(""); } if (!event.target.checked && nextWorker && !canWorkerReceiveMatching(nextWorker)) { setNextWorkerId(""); setTakeoverPersonName(""); } }} /><span><strong>과거 인계인수서 기록 보완</strong><br />서류만 저장하며 현재 담당 배정과 근무 상태는 변경하지 않습니다. 퇴사한 활동지원사도 선택할 수 있습니다.</span></label>
          <div className="grid grid-cols-1 gap-4">
            <div>
              <Label>이용자(수급자) 선택 *</Label>
              <div className="mt-1">
                <SearchableNameSelect label="인계인수서 이용자" value={userId} onValueChange={(id) => { setUserId(id); setSelectedPrevWorkerId(""); setPrevSearchEditing(historyOnly); setHandoverPersonName(""); if (historyOnly) { manualHistoricalWorker.current = false; setDateLookupEnabled(true); } }} options={users.map((user) => ({ id: user.id, name: user.name, detail: user.phone || "연락처 없음" }))} />
              </div>
            </div>
          </div>

          {selectedUser && (
            <div className="border rounded-md p-3 bg-muted/30 text-sm space-y-1">
              <div className="font-semibold">수급자 인적사항(자동 불러오기)</div>
              <div>성명: {selectedUser?.name || "—"}</div>
              <div>연락처: {selectedUser?.phone || "—"}</div>
              <div className="truncate">주소: {selectedUser?.address || "—"}</div>
              <div>바우처구간: {selectedUser ? formatVoucherTier(selectedUser) : "—"}</div>
              <div>장애유형: {selectedUser?.disabilityType || "—"}</div>
              <div className="pt-1 text-xs text-muted-foreground">
                현재 담당(전임): {prevWorker ? labelWithLast4(prevWorker?.name || "이름없음", prevWorker?.phone || "") : "미배정"}
              </div>
              <div className="text-xs text-muted-foreground">기존 서비스 시간: {formatScheduleSummary(prevWorkerId ? selectedUser.assignmentSchedules?.[prevWorkerId] : undefined, selectedUser.requiredDays, selectedUser.requiredHours)}</div>
            </div>
          )}


          <datalist id="handover-person-options">
            {workers.map((worker) => <option key={`worker-${worker.id}`} value={worker.name} />)}
          </datalist>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label>인계자(전임 활동지원사) *</Label>
              <SearchableNameSelect label="인계자 활동지원사" value={prevWorker?.id || ""} onValueChange={(id) => { if (historyOnly) manualHistoricalWorker.current = true; setPrevSearchEditing(!id); setSelectedPrevWorkerId(id); setHandoverPersonName(workers.find((worker) => worker.id === id)?.name || ""); }} options={workers.map((worker) => ({ id: worker.id, name: worker.name, detail: worker.phone || "연락처 없음" }))} placeholder="퇴사자 포함 이름 또는 연락처 검색" />
              <Input list="handover-person-options" value={handoverPersonName} onChange={(e) => setHandoverPersonName(e.target.value)} placeholder="선택한 전임 활동지원사 이름" />
              <p className="text-xs text-muted-foreground">퇴사한 활동지원사도 이름·연락처로 검색됩니다.</p>
            </div>
            <div>
              <Label>{historyOnly ? "종료일(인계일) *" : "인계일 *"}</Label>
              <Input aria-label={historyOnly ? "과거 서비스 종료일" : "인계일"} type="date" value={handoverDate} onChange={(e) => { setHandoverDate(e.target.value); if (historyOnly) { manualHistoricalWorker.current = false; setSelectedPrevWorkerId(""); setPrevSearchEditing(true); setHandoverPersonName(""); setDateLookupEnabled(true); } }} />
              {historyOnly && dateLookupEnabled && selectedUser && !usersLoading && !workersLoading && !matchingLoading && <div className="mt-1 text-xs text-muted-foreground" role="status">{usersError || workersError || matchingError ? "이력을 불러오지 못했습니다. 다시 확인해주세요." : dateLookup.unresolved ? "일치하는 이력의 담당자를 정확히 확인할 수 없습니다. 전임 활동지원사를 직접 선택해주세요." : dateLookup.workers.length === 1 ? `해당 기간의 활동지원사: ${dateLookup.workers[0].name}` : dateLookup.workers.length > 1 ? "해당 날짜에 여러 활동지원사가 있습니다. 인계자를 직접 선택해주세요." : "해당 날짜에 확인된 서비스 이력이 없습니다. 전임 활동지원사를 직접 선택해주세요."}</div>}
              {historyOnly && dateLookupEnabled && dateLookup.workers.length > 1 && <div className="mt-2 flex flex-wrap gap-1">{dateLookup.workers.map((worker) => <Button type="button" variant="outline" size="sm" key={worker.id} onClick={() => { manualHistoricalWorker.current = true; setPrevSearchEditing(false); setSelectedPrevWorkerId(worker.id); setHandoverPersonName(worker.name); }}>{worker.name} {worker.phone ? `(${worker.phone})` : ""}</Button>)}</div>}
            </div>
            <div>
              <Label>인수자(후임 활동지원사) 검색 및 선택 *</Label>
              <SearchableNameSelect label="인수자 후임 활동지원사" value={nextWorkerId} onValueChange={(id) => { setNextWorkerId(id); setTakeoverPersonName(workers.find((worker) => worker.id === id)?.name || ""); }} options={workers.filter((worker) => historyOnly || canWorkerReceiveMatching(worker)).map((worker) => ({ id: worker.id, name: worker.name, detail: `${worker.phone || "연락처 없음"} · ${getWorkerOperationalStatus(worker)}` }))} placeholder="활동지원사 이름 또는 연락처 검색 후 선택" />
              {!editingId && !historyOnly && (
                <Button type="button" variant="outline" size="sm" className="mt-2" onClick={openNewSuccessorRegistration}>＋ 후임 활동지원사 신규등록</Button>
              )}
              {!editingId && !historyOnly && <p className="mt-1 text-xs text-muted-foreground">등록 화면은 새 작업 탭에서 열리며, 등록 후 이 인계인수서 탭에서 이어서 작성할 수 있습니다.</p>}
            </div>
            <div>
              <Label>인수일 *</Label>
              <Input type="date" value={takeoverDate} onChange={(e) => setTakeoverDate(e.target.value)} />
            </div>
          </div>

          <div className="flex flex-col">
            <Label>인계사유 *</Label>
            <Textarea value={reason} onChange={(e) => setReason(e.target.value)} placeholder="예: 담당 활동지원사 변경, 개인사정, 기관변경 등" />
            <SpellCheckButton value={reason} onApply={setReason} />
          </div>
          <div className="flex flex-col">
            <Label>인계 인수 업무사항</Label>
            <Textarea value={handoverTasks} onChange={(e) => setHandoverTasks(e.target.value)} placeholder="장문의 업무 내용 입력" />
            <SpellCheckButton value={handoverTasks} onApply={setHandoverTasks} />
          </div>

          <div>
            <Label>서비스 제공시 유의 사항 및 중요 문제점</Label>
            <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} />
            <SpellCheckButton value={notes} onApply={setNotes} />
          </div>

          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={resetForm} disabled={loading}>초기화</Button>
            <Button onClick={handleSave} disabled={loading}>{editingId ? "수정 저장" : "신규 저장"}</Button>
          </div>
        </CardContent>
      </Card>
      </details>

      <Card className="no-print">
        <CardHeader>
          <CardTitle className="text-base">작성 내역</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {sortedDocs.length === 0 ? (
            <p className="text-sm text-muted-foreground">작성된 인계·인수서가 없습니다.</p>
          ) : (
            <div className="max-h-[60vh] min-h-32 overflow-y-auto divide-y border rounded-md" tabIndex={0} role="region" aria-label="작성 완료된 인계인수 목록">
              {sortedDocs.map((d) => (
                <div key={d.id} className={`p-3 text-sm flex flex-col gap-2 border-l-4 ${d.handoverKind ? "border-blue-500 bg-blue-50" : "border-amber-500 bg-amber-50"}`}>
                  <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-1">
                    <div className="font-medium"><span className={`mr-2 inline-block rounded px-2 py-1 text-xs font-bold ${d.handoverKind ? "bg-blue-700 text-white" : "bg-amber-700 text-white"}`}>{d.handoverKind ? "전담인력 인계" : "활동지원사 간 인계"}</span>{d?.userName || "이름없음"} ({d?.userPhone || "-"}) {d.historicalRecordOnly && <Badge variant="secondary">과거 기록 보완</Badge>}</div>
                    <div className="text-muted-foreground">{d?.handoverDate || "-"} · {d?.reason || "-"}</div>
                  </div>
                  <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-2">
                    <div className="text-xs text-muted-foreground">
                      {d.handoverKind ? <>인계: {d.handoverPersonName} → {d.takeoverPersonName} {d.handoverKind === "staff_intake" && !d.historicalRecordOnly && (d.staffStage === "pending" ? "(후임 인계 대기)" : "(후임 인계 완료)")}</> : <>담당 변경: {d?.prevWorkerName ? labelWithLast4(d.prevWorkerName, d?.prevWorkerPhone || "") : "미배정"} → {d?.nextWorkerName ? labelWithLast4(d.nextWorkerName, d?.nextWorkerPhone || "") : "—"}</>}
                    </div>
                    <div className="flex items-center gap-2">
                      <Button variant="outline" size="sm" onClick={() => handlePrint(d)}>
                        <Printer className="w-4 h-4 mr-1" /> 인쇄
                      </Button>
                      {d.handoverKind && <Button variant="outline" size="sm" onClick={() => setStaffTextEdit({ id: d.id, originalTasks: d.handoverTasks || "", originalNotes: d.notes || "", tasks: d.handoverTasks || "", notes: d.notes || "", originalStaffId: d.staffId || "", staffId: d.staffId || "" })}><Edit2 className="w-4 h-4 mr-1" /> 수정</Button>}
                      {!d.handoverKind && <Button variant="outline" size="sm" onClick={() => handleEdit(d)}>
                        <Edit2 className="w-4 h-4 mr-1" /> 수정
                      </Button>}
                      {!d.handoverKind && <Button variant="ghost" size="sm" className="text-destructive hover:text-destructive" onClick={() => handleDelete(d.id)}>
                        <Trash2 className="w-4 h-4" />
                      </Button>}
                    </div>
                  </div>
                  {staffTextEdit?.id === d.id && <div className="space-y-2 rounded-md border bg-white p-3">
                    <p className="text-xs text-muted-foreground">전담인력과 업무 내용을 수정합니다. 활동지원사와 서비스 날짜는 연결된 이력을 확인한 뒤 수정해야 합니다.</p>
                    <Label>전담인력</Label>
                    <SearchableNameSelect label="수정할 전담인력" value={staffTextEdit.staffId} onValueChange={(id) => setStaffTextEdit({ ...staffTextEdit, staffId: id })} options={mergeHandoverStaff(staffRaw || []).filter((person) => person.active).map((person) => ({ id: person.id, name: person.name, detail: person.role }))} />
                    <Label htmlFor={`staff-tasks-${d.id}`}>인계 인수 업무사항</Label>
                    <Textarea id={`staff-tasks-${d.id}`} value={staffTextEdit.tasks} onChange={(event) => setStaffTextEdit({ ...staffTextEdit, tasks: event.target.value })} />
                    <Label htmlFor={`staff-notes-${d.id}`}>유의사항 및 중요 문제점</Label>
                    <Textarea id={`staff-notes-${d.id}`} value={staffTextEdit.notes} onChange={(event) => setStaffTextEdit({ ...staffTextEdit, notes: event.target.value })} />
                    <div className="flex gap-2"><Button type="button" disabled={staffTextSaving} onClick={() => void saveStaffText()}>저장</Button><Button type="button" variant="outline" disabled={staffTextSaving} onClick={() => setStaffTextEdit(null)}>취소</Button></div>
                  </div>}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
