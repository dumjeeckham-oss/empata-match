import { useEffect, useMemo, useRef, useState } from "react";
import type { ClipboardEvent } from "react";
import { useSearchParams } from "react-router-dom";
import { useCollection } from "@/hooks/useFirestore";
import { HANDOVER_STAFF_COLLECTION, MATCHING_HISTORY_COLLECTION, SALARY_CHANGES_COLLECTION, USERS_COLLECTION, WORKERS_COLLECTION } from "@/lib/collectionNames";
import type { ContractHistoryEntry, MatchingHistoryRecord, SalaryChangeDocument, ServiceUser, VoucherChangeHistoryEntry, WeeklySchedule, Worker } from "@/types";
import { SUPPORT_TYPES, VOUCHER_HOURS } from "@/types";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SearchableNameSelect } from "@/components/SearchableNameSelect";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { SpellCheckButton } from "@/components/SpellCheckButton";
import { toast } from "@/hooks/use-toast";
import dongbaekLogo from "@/assets/dongbaek-logo.png";
import { formatVoucherTier, VOUCHER_INCOME_TYPES } from "@/lib/userVoucher";
import { mergeHandoverStaff, type HandoverStaff } from "@/lib/handoverStaff";
import { WeeklySchedulePicker, WEEKLY_SCHEDULE_COLORS } from "@/components/WeeklySchedulePicker";
import { formatServiceScheduleOverview } from "@/lib/serviceSchedule";
import { FormattedTextEditor, sanitizeFormattedHtml } from "@/components/FormattedTextEditor";

const today = new Date().toISOString().slice(0, 10);
const CONFIRMATIONS = ["활동지원 급여제공계획서 변경 등록", "이용자에게 급여제공계획서 변경 설명", "기타 등록"];
const CHANGE_SUPPORT_TYPES = SUPPORT_TYPES.filter((type) => type !== "목욕");

function pasteWithoutQuotes<T extends HTMLInputElement | HTMLTextAreaElement>(event: ClipboardEvent<T>, updateValue: (value: string) => void) {
  event.preventDefault();
  const field = event.currentTarget;
  const pastedText = event.clipboardData.getData("text").replace(/\r\n?/g, "\n").replace(/["“”]/g, "");
  const start = field.selectionStart ?? field.value.length;
  const end = field.selectionEnd ?? start;
  const nextValue = field.value.slice(0, start) + pastedText + field.value.slice(end);
  updateValue(nextValue);
  requestAnimationFrame(() => field.setSelectionRange(start + pastedText.length, start + pastedText.length));
}

function hasRecordedSchedule(documentItem: SalaryChangeDocument): boolean {
  return Boolean(documentItem.requiredWorkerId && documentItem.requiredSchedule?.some((day) => day.slots.length > 0));
}

function getUserContractPeriods(user: ServiceUser): ContractHistoryEntry[] {
  const periods = [...(user.contractHistory || [])];
  const hasOpenPeriod = periods.some((period) => !period.endDate);
  if (user.contractStatus === "서비스중" && !hasOpenPeriod && user.serviceStartDate) {
    periods.push({ id: `contract-${user.serviceStartDate}`, startDate: user.serviceStartDate, endDate: null, status: "서비스중" });
  } else if (!periods.length && user.serviceStartDate) {
    periods.push({ id: `contract-${user.serviceStartDate}`, startDate: user.serviceStartDate, endDate: user.resignationDate || null, status: user.contractStatus === "계약해지" ? "계약해지" : "서비스중" });
  }
  return periods;
}

function getCurrentContractPeriod(user: ServiceUser): ContractHistoryEntry | undefined {
  if (user.contractStatus !== "서비스중") return undefined;
  return getUserContractPeriods(user)
    .filter((period) => !period.endDate)
    .sort((a, b) => String(b.startDate || "").localeCompare(String(a.startDate || "")))[0];
}

function getContractPeriodForDate(user: ServiceUser, date: string): ContractHistoryEntry | undefined {
  if (!date) return undefined;
  return getUserContractPeriods(user)
    .filter((period) => period.startDate <= date && (!period.endDate || date <= period.endDate))
    .sort((a, b) => String(b.startDate || "").localeCompare(String(a.startDate || "")))[0];
}

function getDocumentContractPeriodId(documentItem: SalaryChangeDocument, user: ServiceUser): string {
  return documentItem.contractPeriodId || getContractPeriodForDate(user, documentItem.effectiveDate)?.id || "";
}

function latestFirst(a: SalaryChangeDocument, b: SalaryChangeDocument): number {
  return String(b.effectiveDate || "").localeCompare(String(a.effectiveDate || ""))
    || String(b.writtenDate || "").localeCompare(String(a.writtenDate || ""));
}

function getWorkerIdsForServiceDate(user: ServiceUser, date: string): string[] {
  const historicalIds = (user.matchingHistory || [])
    .filter((entry) => entry.workerId && entry.serviceStartDate <= date && (!entry.serviceEndDate || date <= entry.serviceEndDate))
    .map((entry) => entry.workerId);
  const currentPeriod = getCurrentContractPeriod(user);
  const datePeriod = getContractPeriodForDate(user, date);
  const currentlyAssignedIds = currentPeriod?.id && datePeriod?.id === currentPeriod.id
    ? [...(user.assignedHelperIds || []), ...(user.assigned_workers || [])]
    : [];
  return [...new Set([...historicalIds, ...currentlyAssignedIds].filter(Boolean))];
}

function getPreviousSalaryDocument(
  documents: (SalaryChangeDocument & { id?: string })[],
  user: ServiceUser,
  period: ContractHistoryEntry | undefined,
  date: string,
  excludingId?: string | null,
): (SalaryChangeDocument & { id?: string }) | undefined {
  if (!period?.id) return undefined;
  return documents
    .filter((item) => item.userId === user.id && item.id !== excludingId && getDocumentContractPeriodId(item, user) === period.id && item.effectiveDate < date)
    .sort(latestFirst)[0];
}

function getVoucherHistoryForContractPeriod(
  user: ServiceUser,
  documents: (SalaryChangeDocument & { id?: string })[],
  period: ContractHistoryEntry | undefined,
): VoucherChangeHistoryEntry[] {
  if (!period?.id) return [];
  return (user.voucherChangeHistory || []).filter((entry) => {
    const linkedDocument = documents.find((documentItem) => documentItem.id === entry.documentId);
    return linkedDocument
      ? getDocumentContractPeriodId(linkedDocument, user) === period.id
      : getContractPeriodForDate(user, entry.changeDate)?.id === period.id;
  });
}

function scheduleSignature(schedule: WeeklySchedule[] | undefined): string {
  const dayOrder: WeeklySchedule["day"][] = ["월", "화", "수", "목", "금", "토", "일"];
  return JSON.stringify([...(schedule || [])]
    .sort((a, b) => dayOrder.indexOf(a.day) - dayOrder.indexOf(b.day))
    .map((day) => ({ day: day.day, slots: [...day.slots].sort((a, b) => a - b), alternativeSlots: [...(day.alternativeSlots || [])].sort((a, b) => a - b) })));
}

type Draft = {
  previousTier: number;
  previousTierLabel: string;
  previousIncomeType: string;
  previousHours: number;
  previousProvinceAdditionalHours: number;
  nextProvinceAdditionalHours: number;
  previousProvinceAdditionalName: string;
  nextProvinceAdditionalName: string;
  previousCityAdditionalHours: number;
  nextCityAdditionalHours: number;
  previousCityAdditionalName: string;
  nextCityAdditionalName: string;
  nextTier: number;
  nextTierLabel: string;
  nextIncomeType: string;
  nextHours: number;
  counselingNotes: string;
  changeReason: string;
  currentSupportDetail: string;
  nextSupportTypes: string[];
  nextSupportDetail: string;
  confirmations: string[];
  effectiveDate: string;
  staffName: string;
  staffId: string;
  writtenDate: string;
  requiredWorkerId: string;
  requiredSchedule: WeeklySchedule[];
  scheduleNote: string;
};

const emptyDraft: Draft = {
  previousTier: 1,
  previousTierLabel: "",
  previousIncomeType: "",
  previousHours: VOUCHER_HOURS[1],
  previousProvinceAdditionalHours: 0,
  nextProvinceAdditionalHours: 0,
  previousProvinceAdditionalName: "",
  nextProvinceAdditionalName: "",
  previousCityAdditionalHours: 0,
  nextCityAdditionalHours: 0,
  previousCityAdditionalName: "",
  nextCityAdditionalName: "",
  nextTier: 1,
  nextTierLabel: "",
  nextIncomeType: "",
  nextHours: VOUCHER_HOURS[1],
  counselingNotes: "",
  changeReason: "",
  currentSupportDetail: "",
  nextSupportTypes: [],
  nextSupportDetail: "",
  confirmations: [],
  effectiveDate: today,
  staffName: "",
  staffId: "",
  writtenDate: today,
  requiredWorkerId: "",
  requiredSchedule: [],
  scheduleNote: "",
};

export default function SalaryChanges() {
  const [searchParams] = useSearchParams();
  const { data: usersRaw, update: updateUser, loading, error } = useCollection<ServiceUser>(USERS_COLLECTION);
  const { data: documentsRaw, add: addDocument, update: updateDocument, remove: removeDocument, loading: documentsLoading } = useCollection<SalaryChangeDocument>(SALARY_CHANGES_COLLECTION);
  const { data: staffRaw, loading: staffLoading, error: staffError } = useCollection<HandoverStaff>(HANDOVER_STAFF_COLLECTION);
  const { data: workersRaw, loading: workersLoading, error: workersError, update: updateWorker } = useCollection<Worker>(WORKERS_COLLECTION);
  const { data: matchingRaw, loading: matchingLoading, error: matchingError, update: updateMatching } = useCollection<MatchingHistoryRecord>(MATCHING_HISTORY_COLLECTION);
  const users = useMemo(() => usersRaw || [], [usersRaw]);
  const documents = useMemo(() => documentsRaw || [], [documentsRaw]);
  const staff = mergeHandoverStaff(staffRaw || []).filter((person) => person.active);
  const workers = useMemo(() => workersRaw || [], [workersRaw]);
  const matchingRecords = useMemo(() => matchingRaw || [], [matchingRaw]);
  const printRef = useRef<HTMLElement>(null);
  const [selectedUserId, setSelectedUserId] = useState(searchParams.get("userId") || "");
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [started, setStarted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [editingDocumentId, setEditingDocumentId] = useState<string | null>(null);
  const [documentSearch, setDocumentSearch] = useState("");
  const [pendingPrint, setPendingPrint] = useState<{ id: string; request: number } | null>(null);
  const scheduleReconcileKey = useRef("");

  useEffect(() => {
    if (loading || documentsLoading || workersLoading || matchingLoading || workersError || matchingError || error || saving || !selectedUserId) return;
    const user = users.find((item) => item.id === selectedUserId);
    if (!user) return;
    const currentContractPeriod = getCurrentContractPeriod(user);
    if (!currentContractPeriod?.id) return;
    const currentWorkerIds = [...new Set([...(user.assignedHelperIds || []), ...(user.assigned_workers || [])])]
      .filter((id) => workers.some((worker) => worker.id === id && worker.contractStatus !== "퇴사"));

    const currentPeriodDocuments = documents.filter((item) => item.userId === selectedUserId
      && getDocumentContractPeriodId(item, user) === currentContractPeriod.id);
    const latestVoucherDocument = [...currentPeriodDocuments].sort(latestFirst)[0];
    const candidates = currentPeriodDocuments
      .filter((item) => currentWorkerIds.includes(item.requiredWorkerId || "") && hasRecordedSchedule(item))
      .sort(latestFirst);
    const latestScheduleByWorker = new Map<string, SalaryChangeDocument>();
    for (const item of candidates) {
      const workerId = item.requiredWorkerId;
      if (workerId && !latestScheduleByWorker.has(workerId)) latestScheduleByWorker.set(workerId, item);
    }
    const currentSignature = currentWorkerIds.map((workerId) => `${workerId}:${scheduleSignature(user.assignmentSchedules?.[workerId])}:${scheduleSignature(currentWorkerIds.length === 1 ? user.weeklySchedule : undefined)}`).join("|");
    const voucherSignature = latestVoucherDocument ? `${latestVoucherDocument.id}:${latestVoucherDocument.effectiveDate}:${latestVoucherDocument.nextTier}:${latestVoucherDocument.nextIncomeType}:${latestVoucherDocument.nextHours}:${latestVoucherDocument.nextProvinceAdditionalName}:${latestVoucherDocument.nextProvinceAdditionalHours}:${latestVoucherDocument.nextCityAdditionalName}:${latestVoucherDocument.nextCityAdditionalHours}:${latestVoucherDocument.nextSupportTypes.join(",")}` : "";
    const key = `${selectedUserId}:${currentContractPeriod.id}:${currentSignature}:${voucherSignature}:${[...latestScheduleByWorker].map(([workerId, item]) => `${workerId}:${item.id}:${item.effectiveDate}:${scheduleSignature(item.requiredSchedule)}`).join("|")}`;
    if (scheduleReconcileKey.current === key) return;
    scheduleReconcileKey.current = key;

    void (async () => {
      const nextAssignmentSchedules = { ...(user.assignmentSchedules || {}) };
      let schedulesChanged = false;
      for (const [workerId, item] of latestScheduleByWorker) {
        const schedule = item.requiredSchedule;
        if (!schedule || scheduleSignature(nextAssignmentSchedules[workerId]) === scheduleSignature(schedule)) continue;
        nextAssignmentSchedules[workerId] = schedule;
        schedulesChanged = true;
      }

      const nextUserMatchingHistory = (user.matchingHistory || []).map((entry) => {
        const schedule = latestScheduleByWorker.get(entry.workerId)?.requiredSchedule;
        return schedule && !entry.serviceEndDate && scheduleSignature(entry.serviceSchedule) !== scheduleSignature(schedule)
          ? { ...entry, serviceSchedule: schedule, updatedAt: new Date().toISOString() }
          : entry;
      });
      const userHistoryChanged = nextUserMatchingHistory.some((entry, index) => entry !== user.matchingHistory?.[index]);
      const voucherChanged = Boolean(latestVoucherDocument && (
        user.voucherTier !== latestVoucherDocument.nextTier
        || (user.voucherTierLabel || "") !== (latestVoucherDocument.nextTier === 0 ? latestVoucherDocument.nextTierLabel || "" : "")
        || (user.voucherIncomeType || "") !== (latestVoucherDocument.nextIncomeType || "")
        || Number(user.voucherHours || 0) !== Number(latestVoucherDocument.nextHours || 0)
        || (latestVoucherDocument.nextProvinceAdditionalHours != null && Number(user.provinceAdditionalHours || 0) !== Number(latestVoucherDocument.nextProvinceAdditionalHours))
        || (latestVoucherDocument.nextProvinceAdditionalName != null && (user.provinceAdditionalName || "") !== latestVoucherDocument.nextProvinceAdditionalName)
        || (latestVoucherDocument.nextCityAdditionalHours != null && Number(user.cityAdditionalHours || 0) !== Number(latestVoucherDocument.nextCityAdditionalHours))
        || (latestVoucherDocument.nextCityAdditionalName != null && (user.cityAdditionalName || "") !== latestVoucherDocument.nextCityAdditionalName)
        || JSON.stringify([...(user.supportTypes || [])].sort()) !== JSON.stringify([...(latestVoucherDocument.nextSupportTypes || [])].sort())
      ));
      if (schedulesChanged || userHistoryChanged || voucherChanged) {
        await updateUser(selectedUserId, {
          ...(schedulesChanged ? {
            assignmentSchedules: nextAssignmentSchedules,
            ...(currentWorkerIds.length === 1 && nextAssignmentSchedules[currentWorkerIds[0]] ? { weeklySchedule: nextAssignmentSchedules[currentWorkerIds[0]] } : {}),
          } : {}),
          ...(userHistoryChanged ? { matchingHistory: nextUserMatchingHistory } : {}),
          ...(voucherChanged && latestVoucherDocument ? {
            voucherTier: latestVoucherDocument.nextTier,
            voucherTierLabel: latestVoucherDocument.nextTier === 0 ? latestVoucherDocument.nextTierLabel || "" : "",
            voucherIncomeType: latestVoucherDocument.nextIncomeType || "",
            voucherHours: latestVoucherDocument.nextHours,
            ...(latestVoucherDocument.nextProvinceAdditionalHours != null || latestVoucherDocument.nextCityAdditionalHours != null ? {
              provinceAdditionalHours: Number(latestVoucherDocument.nextProvinceAdditionalHours || 0),
              provinceAdditionalName: latestVoucherDocument.nextProvinceAdditionalName || "",
              cityAdditionalHours: Number(latestVoucherDocument.nextCityAdditionalHours || 0),
              cityAdditionalName: latestVoucherDocument.nextCityAdditionalName || "",
              additionalHours: Number(latestVoucherDocument.nextProvinceAdditionalHours || 0) + Number(latestVoucherDocument.nextCityAdditionalHours || 0),
            } : {}),
            supportTypes: latestVoucherDocument.nextSupportTypes || [],
          } : {}),
        });
      }

      for (const [workerId, item] of latestScheduleByWorker) {
        const schedule = item.requiredSchedule;
        if (!schedule) continue;
        const worker = workers.find((candidate) => candidate.id === workerId);
        if (worker?.id) {
          const activeServiceDates = new Set((user.matchingHistory || [])
            .filter((entry) => entry.workerId === workerId && !entry.serviceEndDate)
            .map((entry) => entry.serviceStartDate));
          const nextWorkerHistory = (worker.matchingHistory || []).map((entry) => activeServiceDates.has(entry.serviceStartDate)
            && !entry.serviceEndDate && scheduleSignature(entry.serviceSchedule) !== scheduleSignature(schedule)
            ? { ...entry, serviceSchedule: schedule, updatedAt: new Date().toISOString() }
            : entry);
          if (nextWorkerHistory.some((entry, index) => entry !== worker.matchingHistory?.[index])) {
            await updateWorker(worker.id, { matchingHistory: nextWorkerHistory });
          }
        }
        const activeLogs = matchingRecords.filter((record) => record.userId === selectedUserId && record.workerId === workerId && record.type === "매칭" && !record.endDate
          && scheduleSignature(record.serviceSchedule) !== scheduleSignature(schedule));
        await Promise.all(activeLogs.map((record) => record.id ? updateMatching(record.id, { serviceSchedule: schedule }) : Promise.resolve()));
      }
      if (schedulesChanged || userHistoryChanged || voucherChanged) {
        toast({ title: "현재 계약 정보 정리 완료", description: "현재 계약 회차의 최근 급여변경 기록으로 바우처와 이용자·활동지원사 일정을 맞췄습니다." });
      }
    })().catch((reconcileError) => {
      scheduleReconcileKey.current = "";
      console.error("Salary schedule reconciliation failed:", reconcileError);
      toast({ title: "현재 서비스 시간을 정리하지 못했습니다.", description: "이용자와 매칭 정보를 확인한 뒤 다시 시도해 주세요.", variant: "destructive" });
    });
  }, [documents, documentsLoading, error, loading, matchingError, matchingLoading, matchingRecords, saving, selectedUserId, updateMatching, updateUser, updateWorker, users, workers, workersError, workersLoading]);

  useEffect(() => {
    const fitForPrint = () => {
      const element = printRef.current;
      if (!element) return;
      const availableHeightPx = 281 * 96 / 25.4;
      const previousHeight = element.style.height;
      element.style.height = "auto";
      const contentHeightPx = element.scrollHeight;
      const scale = Math.min(1, (availableHeightPx * 0.9) / Math.max(contentHeightPx, 1));
      if (previousHeight) element.style.height = previousHeight;
      else element.style.removeProperty("height");
      element.style.setProperty("--salary-print-scale", String(scale));
    };
    const resetAfterPrint = () => printRef.current?.style.removeProperty("--salary-print-scale");
    window.addEventListener("beforeprint", fitForPrint);
    window.addEventListener("afterprint", resetAfterPrint);
    return () => {
      window.removeEventListener("beforeprint", fitForPrint);
      window.removeEventListener("afterprint", resetAfterPrint);
    };
  }, []);

  useEffect(() => {
    if (!pendingPrint || !started || editingDocumentId !== pendingPrint.id) return;
    const timer = window.setTimeout(() => {
      window.print();
      setPendingPrint(null);
    }, 120);
    return () => window.clearTimeout(timer);
  }, [pendingPrint, started, editingDocumentId]);

  if (loading || documentsLoading || workersLoading || matchingLoading) return <div className="flex min-h-[280px] items-center justify-center text-muted-foreground">이용자와 매칭 정보를 불러오는 중입니다...</div>;
  if (error || workersError || matchingError) return <div className="rounded-lg border border-destructive/30 p-4 text-destructive">{error || workersError || matchingError}</div>;

  const selectedUser = users.find((user) => user.id === selectedUserId);
  const assignedWorkerIds = [...new Set([...(selectedUser?.assignedHelperIds || []), ...(selectedUser?.assigned_workers || [])])];
  const eligibleWorkerIds = selectedUser ? getWorkerIdsForServiceDate(selectedUser, draft.effectiveDate) : [];
  const editingDocument = documents.find((item) => item.id === editingDocumentId);
  const draftContractPeriod = selectedUser ? getContractPeriodForDate(selectedUser, draft.effectiveDate) : undefined;
  const eligibleWorkerSchedules = selectedUser ? eligibleWorkerIds.map((workerId) => {
    const workerIndex = eligibleWorkerIds.indexOf(workerId);
    const worker = workers.find((item) => item.id === workerId);
    const matchingRecord = [...matchingRecords]
      .filter((record) => record.userId === selectedUser.id && record.workerId === workerId && record.type === "매칭"
        && record.date <= draft.effectiveDate && (!record.endDate || record.endDate >= draft.effectiveDate))
      .sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")))[0];
    const salaryRecord = documents
      .filter((item) => item.userId === selectedUser.id && item.requiredWorkerId === workerId
        && item.id !== editingDocumentId && item.effectiveDate <= draft.effectiveDate
        && (!draftContractPeriod?.id || getDocumentContractPeriodId(item, selectedUser) === draftContractPeriod.id)
        && hasRecordedSchedule(item))
      .sort(latestFirst)[0];
    const schedule = matchingRecord?.serviceSchedule
      || salaryRecord?.requiredSchedule
      || selectedUser.assignmentSchedules?.[workerId]
      || (eligibleWorkerIds.length === 1 ? selectedUser.weeklySchedule : undefined);
    return {
      id: workerId,
      name: worker?.name || matchingRecord?.workerName || selectedUser.assignedHelperNames?.[assignedWorkerIds.indexOf(workerId)] || "이름 확인 필요",
      schedule,
      workerIndex,
    };
  }) : [];
  const query = documentSearch.trim().toLocaleLowerCase();
  const filteredDocuments = [...documents]
    .filter((item) => !query || [item.userName, item.userPhone, item.effectiveDate, item.staffName, item.nextTier, item.nextTierLabel, item.nextIncomeType]
      .some((value) => String(value ?? "").toLocaleLowerCase().includes(query)))
    .sort((a, b) => String(b.effectiveDate || "").localeCompare(String(a.effectiveDate || "")));

  const startChange = () => {
    if (!selectedUser) {
      toast({ title: "이용자를 먼저 선택해 주세요.", variant: "destructive" });
      return;
    }
    if (!window.confirm("급여변경 사유서를 작성하시겠습니까?")) return;
    setDraft({
      ...emptyDraft,
      previousTier: selectedUser.voucherTier,
      previousTierLabel: selectedUser.voucherTierLabel || "",
      previousIncomeType: selectedUser.voucherIncomeType || "",
      previousHours: Number(selectedUser.voucherHours || VOUCHER_HOURS[selectedUser.voucherTier] || 0),
      nextTier: selectedUser.voucherTier,
      nextTierLabel: selectedUser.voucherTierLabel || "",
      nextIncomeType: selectedUser.voucherIncomeType || "",
      nextHours: Number(selectedUser.voucherHours || VOUCHER_HOURS[selectedUser.voucherTier] || 0),
      previousProvinceAdditionalHours: Number(selectedUser.provinceAdditionalHours ?? 0),
      nextProvinceAdditionalHours: Number(selectedUser.provinceAdditionalHours ?? 0),
      previousProvinceAdditionalName: selectedUser.provinceAdditionalName || "",
      nextProvinceAdditionalName: selectedUser.provinceAdditionalName || "",
      previousCityAdditionalHours: Number(selectedUser.cityAdditionalHours ?? 0),
      nextCityAdditionalHours: Number(selectedUser.cityAdditionalHours ?? 0),
      previousCityAdditionalName: selectedUser.cityAdditionalName || "",
      nextCityAdditionalName: selectedUser.cityAdditionalName || "",
      nextSupportTypes: (selectedUser.supportTypes || []).filter((type) => type !== "목욕"),
      currentSupportDetail: (selectedUser.supportTypes || []).join("\n"),
      staffId: "",
      effectiveDate: today,
      writtenDate: today,
      requiredWorkerId: (selectedUser.assignedHelperIds || selectedUser.assigned_workers || [])[0] || "",
      requiredSchedule: (() => {
        const workerId = (selectedUser.assignedHelperIds || selectedUser.assigned_workers || [])[0];
        return workerId ? selectedUser.assignmentSchedules?.[workerId] || ((selectedUser.assignedHelperIds || selectedUser.assigned_workers || []).length === 1 ? selectedUser.weeklySchedule || [] : []) : [];
      })(),
    });
    setEditingDocumentId(null);
    setStarted(true);
  };


  const openDocument = (documentItem: SalaryChangeDocument & { id: string }) => {
    setSelectedUserId(documentItem.userId);
    setDraft({
      previousTier: documentItem.previousTier,
      previousTierLabel: documentItem.previousTierLabel || "",
      previousIncomeType: documentItem.previousIncomeType || "",
      previousHours: documentItem.previousHours,
      previousProvinceAdditionalHours: Number(documentItem.previousProvinceAdditionalHours ?? users.find((user) => user.id === documentItem.userId)?.provinceAdditionalHours ?? 0),
      nextProvinceAdditionalHours: Number(documentItem.nextProvinceAdditionalHours ?? users.find((user) => user.id === documentItem.userId)?.provinceAdditionalHours ?? 0),
      previousProvinceAdditionalName: documentItem.previousProvinceAdditionalName ?? users.find((user) => user.id === documentItem.userId)?.provinceAdditionalName ?? "",
      nextProvinceAdditionalName: documentItem.nextProvinceAdditionalName ?? users.find((user) => user.id === documentItem.userId)?.provinceAdditionalName ?? "",
      previousCityAdditionalHours: Number(documentItem.previousCityAdditionalHours ?? users.find((user) => user.id === documentItem.userId)?.cityAdditionalHours ?? 0),
      nextCityAdditionalHours: Number(documentItem.nextCityAdditionalHours ?? users.find((user) => user.id === documentItem.userId)?.cityAdditionalHours ?? 0),
      previousCityAdditionalName: documentItem.previousCityAdditionalName ?? users.find((user) => user.id === documentItem.userId)?.cityAdditionalName ?? "",
      nextCityAdditionalName: documentItem.nextCityAdditionalName ?? users.find((user) => user.id === documentItem.userId)?.cityAdditionalName ?? "",
      nextTier: documentItem.nextTier,
      nextTierLabel: documentItem.nextTierLabel || "",
      nextIncomeType: documentItem.nextIncomeType ?? users.find((user) => user.id === documentItem.userId)?.voucherIncomeType ?? "",
      nextHours: documentItem.nextHours,
      counselingNotes: documentItem.counselingNotes,
      changeReason: documentItem.changeReason,
      currentSupportDetail: documentItem.previousSupportDetail ?? (documentItem.previousSupportTypes || []).join("\n"),
      nextSupportTypes: (documentItem.nextSupportTypes || []).filter((type) => type !== "목욕"),
      nextSupportDetail: documentItem.nextSupportDetail || "",
      confirmations: [...documentItem.confirmationItems],
      effectiveDate: documentItem.effectiveDate,
      staffName: documentItem.staffName,
      staffId: documentItem.staffId || staff.find((person) => person.name === documentItem.staffName)?.id || "",
      writtenDate: documentItem.writtenDate,
      requiredWorkerId: documentItem.requiredWorkerId || "",
      requiredSchedule: documentItem.requiredSchedule || [],
      scheduleNote: documentItem.scheduleNote || "",
    });
    setEditingDocumentId(documentItem.id);
    setStarted(true);
  };
  const toggleSupport = (value: string) => {
    setDraft((previous) => ({
      ...previous,
      nextSupportTypes: previous.nextSupportTypes.includes(value)
        ? previous.nextSupportTypes.filter((item) => item !== value)
        : [...previous.nextSupportTypes, value],
    }));
  };

  const toggleConfirmation = (value: string) => {
    setDraft((previous) => ({
      ...previous,
      confirmations: previous.confirmations.includes(value)
        ? previous.confirmations.filter((item) => item !== value)
        : [...previous.confirmations, value],
    }));
  };

  const save = async () => {
    if (!selectedUser?.id) return;
    if (!draft.effectiveDate || !draft.changeReason.trim()) {
      const target = document.getElementById(!draft.effectiveDate ? "salary-effective-date" : "salary-change-reason");
      target?.scrollIntoView({ behavior: "smooth", block: "center" });
      (target as HTMLElement | null)?.focus();
      toast({ title: "저장할 수 없습니다.", description: !draft.effectiveDate ? "급여변경 적용일을 입력해 주세요." : "급여변경 사유를 입력해 주세요.", variant: "destructive" });
      return;
    }
    if (staffLoading || staffError) {
      toast({ title: "담당자 명단을 확인할 수 없습니다.", description: "전담인력 정보를 다시 불러온 뒤 저장해 주세요.", variant: "destructive" });
      return;
    }
    if (workersLoading || workersError || matchingLoading || matchingError) {
      toast({ title: "매칭 정보를 확인할 수 없습니다.", description: "활동지원사와 매칭 이력을 다시 불러온 뒤 저장해 주세요.", variant: "destructive" });
      return;
    }
    if (draft.requiredWorkerId && !eligibleWorkerIds.includes(draft.requiredWorkerId)) {
      toast({ title: "적용일의 활동지원사를 확인해 주세요.", description: "선택한 날짜에 서비스 중이었던 활동지원사만 이 일정에 연결할 수 있습니다.", variant: "destructive" });
      return;
    }
    if (draft.requiredWorkerId && !draft.requiredSchedule.some((day) => day.slots.length > 0)) {
      toast({ title: "필요 요일 및 시간을 입력해 주세요.", description: "선택한 활동지원사의 일정표에서 시간을 선택해 주세요.", variant: "destructive" });
      return;
    }
    const selectedStaff = staff.find((person) => person.id === draft.staffId);
    if (!selectedStaff && !editingDocument?.staffName) {
      toast({ title: "담당자를 선택해 주세요.", variant: "destructive" });
      return;
    }
    setSaving(true);
    try {
      const nextSupportTypes = draft.nextSupportTypes.filter((type) => type !== "목욕");
      const targetContractPeriod = getContractPeriodForDate(selectedUser, draft.effectiveDate);
      const currentContractPeriod = getCurrentContractPeriod(selectedUser);
      const previousSalaryDocument = getPreviousSalaryDocument(documents, selectedUser, targetContractPeriod, draft.effectiveDate, editingDocumentId);
      const laterSalaryDocument = targetContractPeriod?.id ? documents
        .filter((item) => item.userId === selectedUser.id && item.id !== editingDocumentId && getDocumentContractPeriodId(item, selectedUser) === targetContractPeriod.id && item.effectiveDate > draft.effectiveDate)
        .sort((a, b) => String(a.effectiveDate || "").localeCompare(String(b.effectiveDate || "")))[0] : undefined;
      const canUseCurrentValuesAsPrevious = Boolean(targetContractPeriod?.id && targetContractPeriod.id === currentContractPeriod?.id);
      const previousTier = draft.previousTier;
      const previousTierLabel = draft.previousTierLabel;
      const previousIncomeType = draft.previousIncomeType;
      const previousHours = draft.previousHours;
      const previousSupportTypes = previousSalaryDocument?.nextSupportTypes ?? editingDocument?.previousSupportTypes ?? (canUseCurrentValuesAsPrevious ? selectedUser.supportTypes || [] : laterSalaryDocument?.previousSupportTypes || []);
      const previousSupportDetail = draft.currentSupportDetail;
      const payload: SalaryChangeDocument = {
        userId: selectedUser.id,
        userName: selectedUser.name,
        userPhone: selectedUser.phone,
        birthDate: selectedUser.birthDate,
        gender: selectedUser.gender,
        disabilityType: selectedUser.disabilityType,
        secondaryDisabilityType: selectedUser.secondaryDisabilityType,
        disabilityDegree: selectedUser.disabilityDegree,
        address: selectedUser.address,
        previousTier,
        previousTierLabel,
        previousIncomeType,
        previousHours,
        previousProvinceAdditionalHours: draft.previousProvinceAdditionalHours,
        nextProvinceAdditionalHours: draft.nextProvinceAdditionalHours,
        previousProvinceAdditionalName: draft.previousProvinceAdditionalName,
        nextProvinceAdditionalName: draft.nextProvinceAdditionalName,
        previousCityAdditionalHours: draft.previousCityAdditionalHours,
        nextCityAdditionalHours: draft.nextCityAdditionalHours,
        previousCityAdditionalName: draft.previousCityAdditionalName,
        nextCityAdditionalName: draft.nextCityAdditionalName,
        nextTier: draft.nextTier,
        nextTierLabel: draft.nextTierLabel || "",
        nextIncomeType: draft.nextIncomeType,
        nextHours: draft.nextHours,
        requiredWorkerId: draft.requiredWorkerId || undefined,
        requiredWorkerName: workers.find((worker) => worker.id === draft.requiredWorkerId)?.name,
        requiredSchedule: draft.requiredWorkerId ? draft.requiredSchedule : undefined,
        scheduleNote: draft.scheduleNote.trim() || undefined,
        contractPeriodId: targetContractPeriod?.id || editingDocument?.contractPeriodId,
        contractPeriodStartDate: targetContractPeriod?.startDate || editingDocument?.contractPeriodStartDate,
        contractPeriodEndDate: targetContractPeriod?.endDate ?? editingDocument?.contractPeriodEndDate,
        counselingNotes: draft.counselingNotes,
        changeReason: draft.changeReason,
        previousSupportTypes,
        previousSupportDetail,
        nextSupportTypes,
        nextSupportDetail: draft.nextSupportDetail || undefined,
        confirmationItems: draft.confirmations,
        effectiveDate: draft.effectiveDate,
        staffName: selectedStaff?.name || editingDocument?.staffName || draft.staffName,
        staffId: selectedStaff?.id || editingDocument?.staffId,
        writtenDate: draft.writtenDate,
      };
      let documentId = editingDocumentId;
      if (editingDocumentId) {
        await updateDocument(editingDocumentId, payload);
      } else {
        const ref = await addDocument(payload);
        documentId = ref.id;
        setEditingDocumentId(ref.id);
      }
      const documentsAfterSave = [...documents.filter((item) => item.id !== documentId && item.userId === selectedUser.id), { ...payload, id: documentId }];
      const currentPeriodDocuments = currentContractPeriod?.id
        ? documentsAfterSave.filter((item) => getDocumentContractPeriodId(item, selectedUser) === currentContractPeriod.id)
        : [];
      const latestCurrentVoucherDocument = [...currentPeriodDocuments].sort(latestFirst)[0];
      const scheduleCandidates = targetContractPeriod?.id && targetContractPeriod.id === currentContractPeriod?.id
        ? currentPeriodDocuments.filter((item) => assignedWorkerIds.includes(item.requiredWorkerId || "") && hasRecordedSchedule(item)).sort(latestFirst)
        : [];
      const latestScheduleByWorker = new Map<string, SalaryChangeDocument & { id?: string }>();
      for (const item of scheduleCandidates) {
        const workerId = item.requiredWorkerId;
        if (workerId && !latestScheduleByWorker.has(workerId)) latestScheduleByWorker.set(workerId, item);
      }
      const previousHistory = editingDocumentId ? (selectedUser.voucherChangeHistory || []).find((item) => item.documentId === editingDocumentId) : undefined;
      const history: VoucherChangeHistoryEntry = {
        id: previousHistory?.id || "voucher-" + Date.now(),
        documentId: documentId || undefined,
        changeDate: draft.effectiveDate,
        previousTier,
        previousTierLabel,
        previousIncomeType,
        previousHours,
        previousProvinceAdditionalHours: draft.previousProvinceAdditionalHours,
        nextProvinceAdditionalHours: draft.nextProvinceAdditionalHours,
        previousProvinceAdditionalName: draft.previousProvinceAdditionalName,
        nextProvinceAdditionalName: draft.nextProvinceAdditionalName,
        previousCityAdditionalHours: draft.previousCityAdditionalHours,
        nextCityAdditionalHours: draft.nextCityAdditionalHours,
        previousCityAdditionalName: draft.previousCityAdditionalName,
        nextCityAdditionalName: draft.nextCityAdditionalName,
        nextTier: draft.nextTier,
        nextTierLabel: draft.nextTierLabel || "",
        nextIncomeType: draft.nextIncomeType,
        nextHours: draft.nextHours,
        previousSupportTypes,
        nextSupportTypes,
      };
      const nextAssignmentSchedules = { ...(selectedUser.assignmentSchedules || {}) };
      for (const [workerId, item] of latestScheduleByWorker) {
        if (item.requiredSchedule) nextAssignmentSchedules[workerId] = item.requiredSchedule;
      }
      const nextUserMatchingHistory = latestScheduleByWorker.size
        ? (selectedUser.matchingHistory || []).map((entry) => {
          const schedule = latestScheduleByWorker.get(entry.workerId)?.requiredSchedule;
          return schedule && !entry.serviceEndDate ? { ...entry, serviceSchedule: schedule, updatedAt: new Date().toISOString() } : entry;
        })
        : selectedUser.matchingHistory;
      await updateUser(selectedUser.id, {
        ...(latestCurrentVoucherDocument ? {
          voucherTier: latestCurrentVoucherDocument.nextTier,
          voucherTierLabel: latestCurrentVoucherDocument.nextTier === 0 ? latestCurrentVoucherDocument.nextTierLabel || "" : "",
          voucherIncomeType: latestCurrentVoucherDocument.nextIncomeType || "",
          voucherHours: latestCurrentVoucherDocument.nextHours,
          ...(latestCurrentVoucherDocument.nextProvinceAdditionalHours != null || latestCurrentVoucherDocument.nextCityAdditionalHours != null ? {
            provinceAdditionalHours: Number(latestCurrentVoucherDocument.nextProvinceAdditionalHours || 0),
            provinceAdditionalName: latestCurrentVoucherDocument.nextProvinceAdditionalName || "",
            cityAdditionalHours: Number(latestCurrentVoucherDocument.nextCityAdditionalHours || 0),
            cityAdditionalName: latestCurrentVoucherDocument.nextCityAdditionalName || "",
            additionalHours: Number(latestCurrentVoucherDocument.nextProvinceAdditionalHours || 0) + Number(latestCurrentVoucherDocument.nextCityAdditionalHours || 0),
          } : {}),
          supportTypes: latestCurrentVoucherDocument.nextSupportTypes || [],
        } : {}),
        ...(latestScheduleByWorker.size ? {
          assignmentSchedules: nextAssignmentSchedules,
          ...(assignedWorkerIds.length === 1 && nextAssignmentSchedules[assignedWorkerIds[0]] ? { weeklySchedule: nextAssignmentSchedules[assignedWorkerIds[0]] } : {}),
          matchingHistory: nextUserMatchingHistory,
        } : {}),
        voucherChangeHistory: previousHistory
          ? (selectedUser.voucherChangeHistory || []).map((item) => item.documentId === editingDocumentId ? history : item)
          : [...(selectedUser.voucherChangeHistory || []), history],
      });
      for (const [workerId, item] of latestScheduleByWorker) {
        const appliedSchedule = item.requiredSchedule;
        if (!appliedSchedule) continue;
        const chosenWorker = workers.find((worker) => worker.id === workerId);
        if (chosenWorker?.id) {
          const activeServiceDates = new Set((selectedUser.matchingHistory || [])
            .filter((entry) => entry.workerId === workerId && !entry.serviceEndDate)
            .map((entry) => entry.serviceStartDate));
          const nextWorkerHistory = (chosenWorker.matchingHistory || []).map((entry) => activeServiceDates.has(entry.serviceStartDate) && !entry.serviceEndDate
            ? { ...entry, serviceSchedule: appliedSchedule, updatedAt: new Date().toISOString() }
            : entry);
          await updateWorker(chosenWorker.id, { matchingHistory: nextWorkerHistory });
        }
        const activeLogs = matchingRecords.filter((record) => record.userId === selectedUser.id && record.workerId === workerId && record.type === "매칭" && !record.endDate);
        await Promise.all(activeLogs.map((record) => record.id ? updateMatching(record.id, { serviceSchedule: appliedSchedule }) : Promise.resolve()));
      }
      const latestEffectiveDate = [...latestScheduleByWorker.values()].map((item) => item.effectiveDate).sort().at(-1);
      const scheduleMessage = latestScheduleByWorker.size
        ? `${latestEffectiveDate} 적용 일정을 현재 계약의 이용자·활동지원사 정보에 반영했습니다.`
        : targetContractPeriod?.id !== currentContractPeriod?.id ? "이전 계약의 기록으로 저장했으며 현재 계약 정보는 변경하지 않았습니다." : draft.requiredWorkerId ? "일정 기록을 저장했습니다." : "일정 기록 없이 저장했습니다.";
      toast({ title: editingDocumentId ? "급여변경 사유서 수정 완료" : "급여변경 사유서 저장 완료", description: scheduleMessage });
    } catch (saveError) {
      console.error(saveError);
      toast({ title: "저장 실패", description: "네트워크와 입력 내용을 확인한 뒤 다시 시도해 주세요.", variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  const deleteDocument = async (documentItem: SalaryChangeDocument & { id: string }) => {
    if (!window.confirm(`${documentItem.userName || "이용자"}님의 ${documentItem.effectiveDate || "적용일 미등록"} 급여변경사유서를 삭제할까요?\n연결된 급여변경 이력도 함께 정리됩니다.`)) return;
    setSaving(true);
    try {
      const targetUser = users.find((user) => user.id === documentItem.userId);
      if (targetUser?.id) {
        await updateUser(targetUser.id, {
          voucherChangeHistory: (targetUser.voucherChangeHistory || []).filter((item) => item.documentId !== documentItem.id),
        });
      }
      await removeDocument(documentItem.id);
      if (editingDocumentId === documentItem.id) {
        setEditingDocumentId(null);
        setStarted(false);
        setDraft(emptyDraft);
        setPendingPrint(null);
      }
      toast({ title: "급여변경사유서를 삭제했습니다.", description: "현재 일정은 남은 기록 중 적용일이 가장 최근인 값으로 다시 확인됩니다." });
    } catch (deleteError) {
      console.error(deleteError);
      toast({ title: "삭제하지 못했습니다.", description: "기록을 새로고침한 뒤 다시 시도해 주세요.", variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  const currentTierForDraft = formatVoucherTier({ voucherTier: draft.previousTier, voucherTierLabel: draft.previousTierLabel, voucherIncomeType: draft.previousIncomeType }, "이력 미등록");
  const currentHours = draft.previousHours;
  const nextTier = formatVoucherTier({ voucherTier: draft.nextTier, voucherTierLabel: draft.nextTier === 0 ? draft.nextTierLabel : "", voucherIncomeType: draft.nextIncomeType }, "직접 입력 구간");

  return (
    <div className="space-y-5">
      <style>{'@media print { @page { size: A4 portrait; margin: 8mm; } body * { visibility: hidden; } .salary-print, .salary-print * { visibility: visible; } .salary-print { position: absolute; top: 0; left: 50%; width: 194mm; height: 281mm; display: flex; flex-direction: column; padding: 0 !important; margin: 0 !important; box-sizing: border-box; font-size: 9pt; line-height: 1.18; transform: translateX(-50%) scale(var(--salary-print-scale, 1)); transform-origin: top center; } .salary-print header { flex: 0 0 auto; margin-bottom: 2mm !important; } .salary-print h2 { font-size: 19pt; } .salary-print table { flex: 1 1 auto; height: 100%; table-layout: fixed; font-size: 9pt; line-height: 1.2; } .salary-print tbody { height: 100%; } .salary-print tbody tr:nth-child(1) { height: 6%; } .salary-print tbody tr:nth-child(2) { height: 6%; } .salary-print tbody tr:nth-child(3) { height: 6%; } .salary-print tbody tr:nth-child(4) { height: 8%; } .salary-print tbody tr:nth-child(5) { height: 8%; } .salary-print tbody tr:nth-child(6) { height: 18%; } .salary-print tbody tr:nth-child(7) { height: 8%; } .salary-print tbody tr:nth-child(8) { height: 9%; } .salary-print tbody tr:nth-child(9) { height: 9%; } .salary-print tbody tr:nth-child(10) { height: 12%; } .salary-print tbody tr:nth-child(11) { height: 7%; } .salary-print tbody tr:nth-child(-n+3) td, .salary-print tbody tr:nth-child(-n+3) th { text-align: center; } .salary-print td, .salary-print th { vertical-align: middle; padding: 1.5mm !important; } .salary-print table, .salary-print tr, .salary-print td, .salary-print th { break-inside: avoid; page-break-inside: avoid; } .salary-print .salary-signature { flex: 0 0 auto; margin-top: 3mm !important; } .salary-print .salary-logo { flex: 0 0 auto; margin-top: 3mm !important; height: 12mm !important; } .no-print { display: none !important; } }'}</style>
      <div className="no-print flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">급여변경 사유서</h1>
          <p className="text-sm text-muted-foreground">이용자를 선택하고 변경 이력을 추가하면 A4 서식과 기본정보가 함께 저장됩니다.</p>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <div className="min-w-60">
            <Label>이용자</Label>
            <SearchableNameSelect label="급여변경 이용자" value={selectedUserId} onValueChange={(value) => { setSelectedUserId(value); setStarted(false); }} options={users.map((user) => ({ id: user.id, name: user.name, detail: user.phone || "연락처 없음" }))} />
          </div>
          <Button onClick={startChange}>바우처 변경 이력 추가</Button>
          <Button variant="outline" disabled={!started} onClick={() => window.print()}>A4 인쇄</Button>
        </div>
      </div>

      {!started || !selectedUser ? (
        <div className="no-print rounded-lg border border-dashed p-12 text-center text-muted-foreground">이용자를 선택한 뒤 바우처 변경 이력 추가를 눌러 주세요.</div>
      ) : (
        <>
          <div className="no-print grid gap-4 rounded-lg border bg-card p-4 md:grid-cols-2">
            <p className="text-xs text-muted-foreground md:col-span-2">과거 계약의 변경 전 구간·시간 기록이 없으면 실제 당시 값으로 직접 지정하세요. 변경 전 값은 이용자관리의 바우처 변경 이력에 남고, 현재 이용자 정보에는 적용일이 가장 최근인 사유서의 변경 후 값이 표시됩니다. 예: 15구간에서 14구간으로 변경.</p>
            <div className="md:col-span-2 grid gap-3 md:grid-cols-2">
              <section className="space-y-3 rounded-md border bg-muted/20 p-3" aria-label="변경 전 구간 및 소득 입력">
                <h2 className="text-sm font-semibold">변경 전</h2>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div><Label>구간</Label><Select value={String(draft.previousTier)} onValueChange={(value) => { const previousTier = Number(value); setDraft((item) => ({ ...item, previousTier, previousTierLabel: previousTier === 0 ? item.previousTierLabel : "", previousHours: VOUCHER_HOURS[previousTier] || item.previousHours })); }}><SelectTrigger aria-label="변경 전 구간"><SelectValue /></SelectTrigger><SelectContent>{Object.keys(VOUCHER_HOURS).map((value) => <SelectItem key={value} value={value}>{value}구간</SelectItem>)}<SelectItem value="0">직접 입력 / 이력 미등록</SelectItem></SelectContent></Select></div>
                  <div><Label>소득구간</Label><Select value={VOUCHER_INCOME_TYPES.find((item) => item === draft.previousIncomeType || item[0] === draft.previousIncomeType) || "none"} onValueChange={(value) => setDraft((item) => ({ ...item, previousIncomeType: value === "none" ? "" : value }))}><SelectTrigger aria-label="변경 전 소득구간"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="none">미등록</SelectItem>{VOUCHER_INCOME_TYPES.map((value) => <SelectItem key={value} value={value}>{value}</SelectItem>)}</SelectContent></Select></div>
                  <div><Label>시간</Label><Input aria-label="변경 전 시간" type="number" min={0} value={draft.previousHours} onChange={(event) => setDraft((item) => ({ ...item, previousHours: Number(event.target.value) || 0 }))} /></div>
                  {draft.previousTier === 0 && <div><Label>구간명</Label><Input aria-label="변경 전 구간명" value={draft.previousTierLabel} onChange={(event) => setDraft((item) => ({ ...item, previousTierLabel: event.target.value }))} placeholder="이력 미등록이면 확인해 입력하세요." /></div>}
                </div>
              </section>
              <section className="space-y-3 rounded-md border border-primary/30 bg-primary/5 p-3" aria-label="변경 후 구간 및 소득 입력">
                <h2 className="text-sm font-semibold text-primary">변경 후</h2>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div><Label>구간</Label><Select value={String(draft.nextTier)} onValueChange={(value) => setDraft((item) => ({ ...item, nextTier: Number(value), nextTierLabel: Number(value) === 0 ? item.nextTierLabel : "", nextHours: VOUCHER_HOURS[Number(value)] || item.nextHours }))}><SelectTrigger aria-label="변경 후 구간"><SelectValue /></SelectTrigger><SelectContent>{Object.keys(VOUCHER_HOURS).map((value) => <SelectItem key={value} value={value}>{value}구간</SelectItem>)}<SelectItem value="0">직접 입력</SelectItem></SelectContent></Select></div>
                  <div><Label>소득구간</Label><Select value={VOUCHER_INCOME_TYPES.find((item) => item === draft.nextIncomeType || item[0] === draft.nextIncomeType) || "none"} onValueChange={(value) => setDraft((item) => ({ ...item, nextIncomeType: value === "none" ? "" : value }))}><SelectTrigger aria-label="변경 후 소득구간"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="none">미등록</SelectItem>{VOUCHER_INCOME_TYPES.map((value) => <SelectItem key={value} value={value}>{value}</SelectItem>)}</SelectContent></Select></div>
                  <div><Label>시간</Label><Input aria-label="변경 후 시간" type="number" min={0} value={draft.nextHours} onChange={(event) => setDraft((item) => ({ ...item, nextHours: Number(event.target.value) || 0 }))} /></div>
                  {draft.nextTier === 0 && <div><Label>구간명</Label><Input aria-label="변경 후 구간명" value={draft.nextTierLabel} onChange={(event) => setDraft((item) => ({ ...item, nextTierLabel: event.target.value }))} /> </div>}
                </div>
              </section>
            </div>
            <div><Label>변경 전 시도 추가지원 (시간)</Label><Input aria-label="변경 전 시도 추가지원 시간" type="number" min={0} value={draft.previousProvinceAdditionalHours} onChange={(event) => setDraft((item) => ({ ...item, previousProvinceAdditionalHours: Number(event.target.value) || 0 }))} /></div>
            <div><Label>변경 후 시도 추가지원 (시간)</Label><Input aria-label="변경 후 시도 추가지원 시간" type="number" min={0} value={draft.nextProvinceAdditionalHours} onChange={(event) => setDraft((item) => ({ ...item, nextProvinceAdditionalHours: Number(event.target.value) || 0 }))} /></div>
            <div><Label>변경 전 시군구 추가지원 (시간)</Label><Input aria-label="변경 전 시군구 추가지원 시간" type="number" min={0} value={draft.previousCityAdditionalHours} onChange={(event) => setDraft((item) => ({ ...item, previousCityAdditionalHours: Number(event.target.value) || 0 }))} /></div>
            <div><Label>변경 후 시군구 추가지원 (시간)</Label><Input aria-label="변경 후 시군구 추가지원 시간" type="number" min={0} value={draft.nextCityAdditionalHours} onChange={(event) => setDraft((item) => ({ ...item, nextCityAdditionalHours: Number(event.target.value) || 0 }))} /></div>
            <div><Label>변경 전 시도 추가지원 명칭</Label><Input aria-label="변경 전 시도 추가지원 명칭" value={draft.previousProvinceAdditionalName} onChange={(event) => setDraft((item) => ({ ...item, previousProvinceAdditionalName: event.target.value }))} /></div>
            <div><Label>변경 후 시도 추가지원 명칭</Label><Input aria-label="변경 후 시도 추가지원 명칭" value={draft.nextProvinceAdditionalName} onChange={(event) => setDraft((item) => ({ ...item, nextProvinceAdditionalName: event.target.value }))} /></div>
            <div><Label>변경 전 시군구 추가지원 명칭</Label><Input aria-label="변경 전 시군구 추가지원 명칭" value={draft.previousCityAdditionalName} onChange={(event) => setDraft((item) => ({ ...item, previousCityAdditionalName: event.target.value }))} /></div>
            <div><Label>변경 후 시군구 추가지원 명칭</Label><Input aria-label="변경 후 시군구 추가지원 명칭" value={draft.nextCityAdditionalName} onChange={(event) => setDraft((item) => ({ ...item, nextCityAdditionalName: event.target.value }))} /></div>
            <div>
              <Label>급여변경 적용일</Label>
              <Input id="salary-effective-date" type="date" value={draft.effectiveDate} onChange={(event) => {
                const effectiveDate = event.target.value;
                const workerIds = getWorkerIdsForServiceDate(selectedUser, effectiveDate);
                  const period = getContractPeriodForDate(selectedUser, effectiveDate);
                  const previousDoc = getPreviousSalaryDocument(documents, selectedUser, period, effectiveDate, editingDocumentId);
                  const nextDoc = period?.id ? documents
                    .filter((item) => item.userId === selectedUser.id && item.id !== editingDocumentId && getDocumentContractPeriodId(item, selectedUser) === period.id && item.effectiveDate > effectiveDate)
                    .sort((a, b) => String(a.effectiveDate || "").localeCompare(String(b.effectiveDate || "")))[0] : undefined;
                  const isCurrentPeriod = Boolean(period?.id && period.id === getCurrentContractPeriod(selectedUser)?.id);
                  const periodVoucherHistory = getVoucherHistoryForContractPeriod(selectedUser, documents, period);
                  const sameDateVoucherHistory = periodVoucherHistory.find((entry) => entry.changeDate === effectiveDate);
                  const previousVoucherHistory = periodVoucherHistory.filter((entry) => entry.changeDate < effectiveDate).sort((a, b) => b.changeDate.localeCompare(a.changeDate))[0];
                  const nextVoucherHistory = periodVoucherHistory.filter((entry) => entry.changeDate > effectiveDate).sort((a, b) => a.changeDate.localeCompare(b.changeDate))[0];
                  const editingSamePeriod = Boolean(editingDocument && getDocumentContractPeriodId(editingDocument, selectedUser) === period?.id);
                  const currentSupportDetail = previousDoc?.nextSupportDetail
                    ?? (editingDocument && getDocumentContractPeriodId(editingDocument, selectedUser) === period?.id ? editingDocument.previousSupportDetail || "" : undefined)
                    ?? (isCurrentPeriod ? (selectedUser.supportTypes || []).join("\n") : nextDoc?.previousSupportDetail || "");
                setDraft((item) => {
                  const workerId = workerIds.includes(item.requiredWorkerId) ? item.requiredWorkerId : workerIds[0] || "";
                  const historicalEntry = selectedUser.matchingHistory?.find((entry) => entry.workerId === workerId && entry.serviceStartDate <= effectiveDate && (!entry.serviceEndDate || effectiveDate <= entry.serviceEndDate));
                    const periodScheduleDocument = documents
                      .filter((documentItem) => documentItem.userId === selectedUser.id && documentItem.requiredWorkerId === workerId
                        && documentItem.id !== editingDocumentId && getDocumentContractPeriodId(documentItem, selectedUser) === period?.id
                        && documentItem.effectiveDate <= effectiveDate && hasRecordedSchedule(documentItem))
                      .sort(latestFirst)[0];
                    const editingSchedule = editingDocument && editingDocument.requiredWorkerId === workerId
                      && getDocumentContractPeriodId(editingDocument, selectedUser) === period?.id ? editingDocument.requiredSchedule : undefined;
                  const requiredSchedule = historicalEntry?.serviceSchedule
                      || periodScheduleDocument?.requiredSchedule
                      || editingSchedule
                      || (isCurrentPeriod ? selectedUser.assignmentSchedules?.[workerId] : undefined)
                      || (isCurrentPeriod && workerIds.length === 1 ? selectedUser.weeklySchedule || [] : [])
                      || [];
                    const previousTier = previousDoc?.nextTier ?? sameDateVoucherHistory?.previousTier ?? previousVoucherHistory?.nextTier
                      ?? (editingSamePeriod ? editingDocument?.previousTier : undefined)
                      ?? (isCurrentPeriod ? selectedUser.voucherTier : nextDoc?.previousTier ?? nextVoucherHistory?.previousTier ?? 0);
                    const previousTierLabel = previousDoc?.nextTierLabel ?? sameDateVoucherHistory?.previousTierLabel ?? previousVoucherHistory?.nextTierLabel
                      ?? (editingSamePeriod ? editingDocument?.previousTierLabel : undefined)
                      ?? (isCurrentPeriod ? selectedUser.voucherTierLabel || "" : nextDoc?.previousTierLabel ?? nextVoucherHistory?.previousTierLabel ?? "이력 미등록");
                    const previousIncomeType = previousDoc?.nextIncomeType ?? sameDateVoucherHistory?.previousIncomeType ?? previousVoucherHistory?.nextIncomeType
                      ?? (editingSamePeriod ? editingDocument?.previousIncomeType : undefined)
                      ?? (isCurrentPeriod ? selectedUser.voucherIncomeType || "" : nextDoc?.previousIncomeType ?? nextVoucherHistory?.previousIncomeType ?? "");
                    const previousHours = previousDoc?.nextHours ?? sameDateVoucherHistory?.previousHours ?? previousVoucherHistory?.nextHours
                      ?? (editingSamePeriod ? editingDocument?.previousHours : undefined)
                      ?? (isCurrentPeriod ? Number(selectedUser.voucherHours || VOUCHER_HOURS[selectedUser.voucherTier] || 0) : nextDoc?.previousHours ?? nextVoucherHistory?.previousHours ?? 0);
                    const previousProvinceAdditionalHours = previousDoc?.nextProvinceAdditionalHours ?? sameDateVoucherHistory?.previousProvinceAdditionalHours ?? previousVoucherHistory?.nextProvinceAdditionalHours
                      ?? (editingSamePeriod ? editingDocument?.previousProvinceAdditionalHours : undefined)
                      ?? (isCurrentPeriod ? selectedUser.provinceAdditionalHours ?? 0 : nextDoc?.previousProvinceAdditionalHours ?? nextVoucherHistory?.previousProvinceAdditionalHours ?? 0);
                    const previousCityAdditionalHours = previousDoc?.nextCityAdditionalHours ?? sameDateVoucherHistory?.previousCityAdditionalHours ?? previousVoucherHistory?.nextCityAdditionalHours
                      ?? (editingSamePeriod ? editingDocument?.previousCityAdditionalHours : undefined)
                      ?? (isCurrentPeriod ? selectedUser.cityAdditionalHours ?? 0 : nextDoc?.previousCityAdditionalHours ?? nextVoucherHistory?.previousCityAdditionalHours ?? 0);
                    const previousProvinceAdditionalName = previousDoc?.nextProvinceAdditionalName ?? sameDateVoucherHistory?.previousProvinceAdditionalName ?? previousVoucherHistory?.nextProvinceAdditionalName
                      ?? (editingSamePeriod ? editingDocument?.previousProvinceAdditionalName : undefined)
                      ?? (isCurrentPeriod ? selectedUser.provinceAdditionalName || "" : nextDoc?.previousProvinceAdditionalName ?? nextVoucherHistory?.previousProvinceAdditionalName ?? "");
                    const previousCityAdditionalName = previousDoc?.nextCityAdditionalName ?? sameDateVoucherHistory?.previousCityAdditionalName ?? previousVoucherHistory?.nextCityAdditionalName
                      ?? (editingSamePeriod ? editingDocument?.previousCityAdditionalName : undefined)
                      ?? (isCurrentPeriod ? selectedUser.cityAdditionalName || "" : nextDoc?.previousCityAdditionalName ?? nextVoucherHistory?.previousCityAdditionalName ?? "");
                    return { ...item, effectiveDate, requiredWorkerId: workerId, requiredSchedule, currentSupportDetail, previousTier, previousTierLabel: previousTierLabel || "", previousIncomeType: previousIncomeType || "", previousHours, previousProvinceAdditionalHours: Number(previousProvinceAdditionalHours), nextProvinceAdditionalHours: item.nextProvinceAdditionalHours ?? Number(previousProvinceAdditionalHours), previousProvinceAdditionalName, nextProvinceAdditionalName: item.nextProvinceAdditionalName || previousProvinceAdditionalName, previousCityAdditionalHours: Number(previousCityAdditionalHours), nextCityAdditionalHours: item.nextCityAdditionalHours ?? Number(previousCityAdditionalHours), previousCityAdditionalName, nextCityAdditionalName: item.nextCityAdditionalName || previousCityAdditionalName };
                });
              }} />
              <p className="mt-1 text-xs text-muted-foreground">{draftContractPeriod ? `적용 계약기간: ${draftContractPeriod.startDate} ~ ${draftContractPeriod.endDate || "현재"}. 과거 계약 기록은 현재 계약 정보에 반영되지 않습니다.` : "적용일에 해당하는 계약기간을 찾지 못했습니다. 현재 계약 정보는 변경되지 않습니다."}</p>
            </div>
            <div className="md:col-span-2 rounded-md border p-3">
              <Label>변경 후 필요 요일 및 시간</Label>
              <p className="mt-1 text-xs text-muted-foreground">담당 활동지원사를 선택하고 시간표를 수정하면 이용자 정보와 해당 지원사의 담당 이용자 시간표에 함께 반영됩니다.</p>
              {eligibleWorkerSchedules.length > 1 && <div className="mt-3 rounded-md border bg-muted/10 p-3">
                <p className="mb-2 text-sm font-medium">적용일 기준 담당 활동지원사별 실제 서비스 시간</p>
                <WeeklySchedulePicker
                  value={[]}
                  onChange={() => undefined}
                  readOnly
                  comparisonSchedules={eligibleWorkerSchedules.map(({ id, name, schedule }) => ({ id, name, schedule }))}
                />
              </div>}
              <div className="mt-2 max-w-md">
                <SearchableNameSelect
                  label="일정을 적용할 담당 활동지원사"
                  value={draft.requiredWorkerId}
                  onValueChange={(workerId) => {
                    const currentSchedule = workerId
                      ? selectedUser.assignmentSchedules?.[workerId] || (assignedWorkerIds.length === 1 ? selectedUser.weeklySchedule || [] : [])
                      : [];
                    setDraft((item) => ({ ...item, requiredWorkerId: workerId, requiredSchedule: currentSchedule }));
                  }}
                  options={eligibleWorkerIds.map((workerId) => {
                    const worker = workers.find((item) => item.id === workerId);
                    const historyEntry = selectedUser.matchingHistory?.find((entry) => entry.workerId === workerId);
                    return { id: workerId, name: worker?.name || historyEntry?.workerName || selectedUser.assignedHelperNames?.[assignedWorkerIds.indexOf(workerId)] || "이름 확인 필요", detail: worker?.phone || historyEntry?.workerPhone || "적용일 당시 활동지원사" };
                  })}
                />
              </div>
              {draft.requiredWorkerId ? <div className="mt-3">
                <p className="mb-2 text-sm font-medium" style={{ color: WEEKLY_SCHEDULE_COLORS[Math.max(0, eligibleWorkerIds.indexOf(draft.requiredWorkerId)) % WEEKLY_SCHEDULE_COLORS.length].cell }}>
                  <span className={`mr-1.5 inline-block h-2.5 w-2.5 rounded-full ${WEEKLY_SCHEDULE_COLORS[Math.max(0, eligibleWorkerIds.indexOf(draft.requiredWorkerId)) % WEEKLY_SCHEDULE_COLORS.length].dot}`} />
                  {workers.find((worker) => worker.id === draft.requiredWorkerId)?.name || "선택한 활동지원사"} 변경 후 시간 입력
                </p>
                <WeeklySchedulePicker value={draft.requiredSchedule} onChange={(requiredSchedule) => setDraft((item) => ({ ...item, requiredSchedule }))} />
              </div> : <p className="mt-2 text-sm text-muted-foreground">현재 담당 활동지원사를 선택하면 요일과 시간을 입력할 수 있습니다.</p>}
              <div className="mt-3"><Label htmlFor="salary-schedule-note">필요 요일 및 시간 의견</Label><Textarea id="salary-schedule-note" value={draft.scheduleNote} onChange={(event) => setDraft((item) => ({ ...item, scheduleNote: event.target.value }))} onPaste={(event) => pasteWithoutQuotes(event, (scheduleNote) => setDraft((item) => ({ ...item, scheduleNote })))} placeholder="필요 요일 및 시간에 대한 의견을 입력하세요. 작성한 의견은 출력물에 표시됩니다." /></div>
            </div>
            <div className="md:col-span-2"><Label>상담내역</Label><Textarea value={draft.counselingNotes} onChange={(event) => setDraft((item) => ({ ...item, counselingNotes: event.target.value }))} onPaste={(event) => pasteWithoutQuotes(event, (value) => setDraft((item) => ({ ...item, counselingNotes: value })))} /><SpellCheckButton value={draft.counselingNotes} onApply={(value) => setDraft((item) => ({ ...item, counselingNotes: value }))} /></div>
            <div className="md:col-span-2"><Label>급여변경 사유</Label><Textarea id="salary-change-reason" value={draft.changeReason} onChange={(event) => setDraft((item) => ({ ...item, changeReason: event.target.value }))} onPaste={(event) => pasteWithoutQuotes(event, (value) => setDraft((item) => ({ ...item, changeReason: value })))} /><SpellCheckButton value={draft.changeReason} onApply={(value) => setDraft((item) => ({ ...item, changeReason: value }))} /></div>
            <div className="md:col-span-2"><Label>급여제공 현재내역</Label><FormattedTextEditor label="급여제공 현재내역" value={draft.currentSupportDetail} onChange={(currentSupportDetail) => setDraft((item) => ({ ...item, currentSupportDetail }))} placeholder="현재 제공 중인 급여 내용을 입력하거나 붙여넣으세요." /></div>
            <div className="md:col-span-2"><Label>변경 후 지원종류</Label><div className="flex flex-wrap gap-3">{CHANGE_SUPPORT_TYPES.map((type) => <label key={type} className="flex items-center gap-2"><Checkbox checked={draft.nextSupportTypes.includes(type)} onCheckedChange={() => toggleSupport(type)} />{type}</label>)}</div><Label className="mt-2 block">급여제공 변경내역</Label><FormattedTextEditor label="급여제공 변경내역" value={draft.nextSupportDetail} onChange={(nextSupportDetail) => setDraft((item) => ({ ...item, nextSupportDetail }))} placeholder="변경 내용을 입력하거나 붙여넣으세요." /></div>
            <div><Label>담당자(현재 전담인력)</Label><Select value={draft.staffId || "none"} onValueChange={(id) => setDraft((item) => ({ ...item, staffId: id === "none" ? "" : id }))} disabled={staffLoading || Boolean(staffError)}><SelectTrigger aria-label="담당자(현재 전담인력)"><SelectValue placeholder={staffLoading ? "명단 불러오는 중" : "전담인력 선택"} /></SelectTrigger><SelectContent><SelectItem value="none">선택해 주세요</SelectItem>{staff.map((person) => <SelectItem key={person.id} value={person.id}>{person.role} {person.name}</SelectItem>)}</SelectContent></Select>{staffLoading && <p className="mt-1 text-xs text-muted-foreground">현재 전담인력 명단을 불러오고 있습니다.</p>}{staffError && <p className="mt-1 text-xs text-destructive">전담인력 명단을 불러오지 못했습니다. 다시 접속한 뒤 확인해 주세요.</p>}</div>
            <div><Label>작성일자</Label><Input type="date" value={draft.writtenDate} onChange={(event) => setDraft((item) => ({ ...item, writtenDate: event.target.value }))} /></div>
            <div className="md:col-span-2 flex flex-wrap gap-3">{CONFIRMATIONS.map((item) => <label key={item} className="flex items-center gap-2"><Checkbox checked={draft.confirmations.includes(item)} onCheckedChange={() => toggleConfirmation(item)} />{item}</label>)}</div>
            <div className="md:col-span-2 flex justify-end"><Button disabled={saving} onClick={save}>{saving ? "저장 중..." : "저장 및 이용자 정보 반영"}</Button></div>
          </div>

          <article ref={printRef} className="salary-print mx-auto w-full max-w-[794px] bg-white p-5 text-black shadow">
            <header className="mb-4 grid grid-cols-[1fr_84px] items-stretch gap-4">
              <h2 className="flex items-center justify-center text-center text-2xl font-bold underline">급여변경 사유서 【상담내역포함】</h2>
              <div className="grid grid-rows-2 border border-black text-center"><div className="border-b border-black p-2 text-xs">센터장</div><div /></div>
            </header>
            <table className="w-full border-collapse text-[12px] leading-relaxed">
              <tbody>
            <tr className="text-center"><th className="w-20 border border-black p-2" rowSpan={3}>이용자<br/>기본정보</th><th className="border border-black p-2">성명</th><td className="border border-black p-2">{selectedUser.name}</td><th className="border border-black p-2">생년월일</th><td className="border border-black p-2">{selectedUser.birthDate || "-"}</td><th className="border border-black p-2">성별</th><td className="border border-black p-2">{selectedUser.gender}</td></tr>
                <tr className="text-center"><th className="border border-black p-2">연락처</th><td className="border border-black p-2">{selectedUser.phone}</td><th className="border border-black p-2">장애유형</th><td className="border border-black p-2">{[selectedUser.disabilityType, selectedUser.secondaryDisabilityType].filter(Boolean).join(" / ")}</td><th className="border border-black p-2">장애정도</th><td className="border border-black p-2">{selectedUser.disabilityDegree || "-"}</td></tr>
                <tr className="text-center"><th className="border border-black p-2">주소</th><td className="border border-black p-2" colSpan={5}>{selectedUser.address || "-"}</td></tr>
                <tr><th className="border border-black p-2">서비스<br/>구간(시간)</th><th className="border border-black p-2">현재</th><td className="border border-black p-2" colSpan={2}>{currentTierForDraft} / {currentHours}시간<br/>{draft.previousProvinceAdditionalName || "시도 추가지원"} {draft.previousProvinceAdditionalHours}시간 · {draft.previousCityAdditionalName || "시군구 추가지원"} {draft.previousCityAdditionalHours}시간</td><th className="border border-black p-2">변경 후</th><td className="border border-black p-2" colSpan={2}>{nextTier} / {draft.nextHours}시간<br/>{draft.nextProvinceAdditionalName || "시도 추가지원"} {draft.nextProvinceAdditionalHours}시간 · {draft.nextCityAdditionalName || "시군구 추가지원"} {draft.nextCityAdditionalHours}시간</td></tr>
                <tr><th className="border border-black p-2">필요 요일<br/>및 시간</th><td className="whitespace-pre-wrap border border-black p-2" colSpan={6}>
                  {eligibleWorkerSchedules.length > 1 ? <div className="space-y-1">{eligibleWorkerSchedules.map((entry) => {
                    const isChangedWorker = entry.id === draft.requiredWorkerId;
                    const schedule = isChangedWorker ? draft.requiredSchedule : entry.schedule;
                    const color = WEEKLY_SCHEDULE_COLORS[entry.workerIndex % WEEKLY_SCHEDULE_COLORS.length];
                    return <div key={entry.id}><span className="font-bold" style={{ color: color.cell }}>● {entry.name}{isChangedWorker ? " (변경 후)" : ""}</span>　{formatServiceScheduleOverview(schedule)}</div>;
                  })}</div> : draft.requiredWorkerId ? <><span className="font-bold" style={{ color: WEEKLY_SCHEDULE_COLORS[Math.max(0, eligibleWorkerIds.indexOf(draft.requiredWorkerId)) % WEEKLY_SCHEDULE_COLORS.length].cell }}>● {workers.find((worker) => worker.id === draft.requiredWorkerId)?.name || "활동지원사"} (변경 후)</span><br />{formatServiceScheduleOverview(draft.requiredSchedule)}</> : "-"}
                  {draft.scheduleNote.trim() && <div className="mt-2 border-t border-dashed border-black pt-1 text-left"><strong>의견:</strong> <span className="whitespace-pre-wrap">{draft.scheduleNote}</span></div>}
                </td></tr>
                <tr><th className="border border-black p-2">상담내역</th><td className="min-h-24 whitespace-pre-wrap border border-black p-2" colSpan={6}>{draft.counselingNotes || " "}</td></tr>
                <tr><th className="border border-black p-2">급여변경사유</th><td className="min-h-16 whitespace-pre-wrap border border-black p-2" colSpan={6}>{draft.changeReason || " "}</td></tr>
                <tr><th className="border border-black p-2">급여제공<br/>현재내역</th><td className="whitespace-pre-wrap border border-black p-2" colSpan={6}><div dangerouslySetInnerHTML={{ __html: sanitizeFormattedHtml(draft.currentSupportDetail) || "-" }} /></td></tr>
                <tr><th className="border border-black p-2">급여제공<br/>변경내역</th><td className="whitespace-pre-wrap border border-black p-2 text-red-600" colSpan={6}><div>{draft.nextSupportTypes.join(", ")}</div>{draft.nextSupportDetail && <div dangerouslySetInnerHTML={{ __html: sanitizeFormattedHtml(draft.nextSupportDetail) }} />}</td></tr>
                <tr><th className="border border-black p-2">확인 사항</th><td className="border border-black p-2" colSpan={6}>{CONFIRMATIONS.map((item) => <div key={item}>{draft.confirmations.includes(item) ? "☑" : "☐"} {item}</div>)}</td></tr>
                <tr><th className="border border-black p-2">급여변경<br/>적용일</th><td className="border border-black p-2" colSpan={6}>{draft.effectiveDate} 부터</td></tr>
              </tbody>
            </table>
            <div className="salary-signature mt-4 text-center">담당자(전담관리인력): {staff.find((person) => person.id === draft.staffId)?.name || editingDocument?.staffName || "　　　　　　"} (서명)</div>
            <div className="mt-3 text-center">{draft.writtenDate}</div>
            <img src={dongbaekLogo} alt="부천의료복지사회적협동조합 동백 장애인활동지원센터" className="salary-logo mx-auto mt-4 h-12 w-auto max-w-full object-contain" />
          </article>
        </>
      )}

      <section className="no-print rounded-lg border bg-card p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-semibold">작성 완료된 급여변경사유서 ({filteredDocuments.length}건)</h2>
            <p className="mt-1 text-xs text-muted-foreground">이용자나 연락처, 적용일, 담당자, 변경 구간으로 검색하고 각 기록을 수정·삭제할 수 있습니다.</p>
          </div>
          <Input aria-label="완료된 급여변경사유서 검색" className="w-full sm:max-w-xs" placeholder="이용자 이름·적용일 검색" value={documentSearch} onChange={(event) => setDocumentSearch(event.target.value)} />
        </div>
        {filteredDocuments.length === 0 ? (
          <p className="rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground">{documents.length ? "검색 결과가 없습니다." : "작성 완료된 급여변경사유서가 없습니다."}</p>
        ) : (
          <div className="max-h-[60vh] min-h-32 overflow-y-auto divide-y rounded-md border" tabIndex={0} role="region" aria-label="작성 완료된 급여변경사유서 목록">
            {filteredDocuments.map((item) => (
              <div key={item.id} className={`flex flex-col gap-2 border-l-4 p-3 text-sm md:flex-row md:items-center md:justify-between ${editingDocumentId === item.id ? "border-primary bg-primary/5" : "border-muted-foreground/30"}`}>
                <div>
                  <div className="font-medium">{item.userName || "이용자 이름 없음"} · {item.effectiveDate || "적용일 미등록"}</div>
                  <div className="mt-1 text-xs text-muted-foreground">{formatVoucherTier({ voucherTier: item.nextTier, voucherTierLabel: item.nextTierLabel, voucherIncomeType: item.nextIncomeType })} / {item.nextHours || 0}시간 · 시도 추가지원 {item.nextProvinceAdditionalHours ?? "미등록"}시간 · 시군구 추가지원 {item.nextCityAdditionalHours ?? "미등록"}시간 · 담당자 {item.staffName || "미등록"}</div>
                </div>
                <div className="flex shrink-0 gap-2">
                  <Button type="button" variant="outline" size="sm" onClick={() => openDocument(item)}>수정</Button>
                  <Button type="button" variant="outline" size="sm" onClick={() => { openDocument(item); setPendingPrint({ id: item.id, request: Date.now() }); }}>인쇄</Button>
                  <Button type="button" variant="destructive" size="sm" disabled={saving} onClick={() => void deleteDocument(item)}>삭제</Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
