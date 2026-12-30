/* eslint-disable @typescript-eslint/no-explicit-any */
import { useMemo, useState, useEffect } from "react";
import { RegistrationHandwriting } from "@/components/RegistrationHandwriting";
import { StickySearch } from "@/components/StickySearch";
import { registrationHandwritingApi } from "@/lib/registrationHandwritingApi";
import { useCollection } from "@/hooks/useFirestore";
import { type Worker, type ServiceUser, type CounselingRecord, type MatchingHistoryRecord, type DocumentMatchingHistoryEntry, WORKER_REJECTION_TYPES, EXPERIENCE_OPTIONS, SUPPORT_TYPES } from "@/types";
import { geocodeAddress } from "@/lib/kakao";
import { BulkUploadDialog } from "@/components/BulkUploadDialog";
import { PartialUpdateDialog, partialParsers } from "@/components/PartialUpdateDialog";
import { MultiEntitySelect } from "@/components/MultiEntitySelect";
import { useDuplicateNameCheck } from "@/hooks/useDuplicateNameCheck";
import { recordMatchingFailure, MATCHING_FAILURE_REASONS, MATCHING_FAILURE_SCORE_DELTA } from "@/lib/matchingFailure";
import {
  rowsToEntities,
  rowToWorker,
  upsertByNamePhoneBatch,
  type FieldKey,
  type ParsedSheet,
} from "@/lib/bulkUpload";
import { USERS_COLLECTION, WORKERS_COLLECTION, MATCHING_HISTORY_COLLECTION } from "@/lib/collectionNames";
import {
  buildUserArraysFromIds,
  formatUserList,
  syncWorkerToUsers,
} from "@/lib/assignments";
import { cascadeWorkerProfile } from "@/lib/cascadeSync";
import { deleteMatchingHistoryAndSync } from "@/lib/matchingHistorySync";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import {
  MobileDetailDialogBody,
  MobileDetailDialogContent,
  MobileDetailDialogFooter,
  MobileDetailDialogHeader,
} from "@/components/MobileDetailDialog";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import * as XLSX from "xlsx";
import { toast } from "@/hooks/use-toast";
import { Trash2, PhoneCall, Edit3 } from "lucide-react";
import { useSearchParams, useNavigate } from "react-router-dom";
import { WeeklySchedulePicker } from "@/components/WeeklySchedulePicker";
import { SearchableNameSelect } from "@/components/SearchableNameSelect";
import { AddHistoricalPeriod } from "@/components/AddHistoricalPeriod";
import { AddHistoricalMatch } from "@/components/AddHistoricalMatch";
import { WorkerScheduleOverview } from "@/components/WorkerScheduleOverview";
import { getWorkerServiceSchedules } from "@/lib/serviceSchedule";
import { formatScheduleSummary } from "@/lib/workBoard";
import { getComparableDateValue, getFormattedDuration } from "@/lib/utils";
import { isWithinRecentMonths } from "@/lib/dashboardStats";
import { getMissingHealthChecks, isCurrentYearHealthDate, type HealthCheckKind } from "@/lib/workerHealth";
import { preserveWorkerDateOnStatusChange } from "@/lib/workerDatePreservation";
import { collapseHandoverDuplicateMatches } from "@/lib/handoverHistory";
import { appendEmploymentTransition, ensureOpenEmploymentHistory, formatPeriodHistory, getWorkerOperationalStatus, getWorkerStatusBadges, isWorkerRetired, resolveWorkerContractStatus, prepareUserRecontract, prepareWorkerRehire } from "@/lib/statusLifecycle";
import { calculateAgeFromBirthDate, parseResidentNumber } from "@/lib/personIdentity";

const emptyWorker: Omit<Worker, "id" | "createdAt" | "updatedAt"> = {
  weeklySchedule: [],
  name: "", age: 0, birthDate: "", gender: "여성", phone: "", residentNumber: "", paymentId: "", residenceArea: "", preferredArea: "",
  address: "", experience: "경력없음", availableDays: "", availableHours: "",
  rejectionTypes: [], rejectedTasks: "", canDrive: false, animalAllergy: false,
  isForeigner: false, hasF4: false, hasF5: false, canSupportDiaper: false, canSupportAdults: false, canSupportMaleUsers: false, employedElsewhere: false,
  certificateNumber: "", certificateDate: "", contractStatus: "대기", serviceStartDate: "", serviceEndDate: null, retirementDate: "", resignationDate: "", psychiatricCheckDate: "", psychiatricCheckUnchecked: false, workplaceCheckDate: "", workplaceCheckUnchecked: false, notes: "",
  assignedUserIds: [], assignedUserNames: [], assignedUserPhones: [],
  supportTypes: [],
  certificates: [],
  receiptDate: "",
};

const WORKER_PARTIAL_UPDATE_FIELDS = [
  { key: "phone", label: "연락처", aliases: ["전화", "휴대폰", "새연락처"] },
  { key: "residentNumber", label: "주민등록번호", aliases: ["주민번호", "주민등록번호", "RRN"] },
  { key: "paymentId", label: "결제ID", aliases: ["결제 id", "결제아이디", "결제번호", "paymentId"] },
  { key: "gender", label: "성별", aliases: ["남녀", "지원사성별"] },
  { key: "age", label: "나이", aliases: ["연령", "만나이"], parse: partialParsers.number },
  { key: "birthDate", label: "생년월일", aliases: ["출생일", "생년월일자"], parse: partialParsers.date },
  { key: "residenceArea", label: "거주지역", aliases: ["거주지", "사는지역"] },
  { key: "preferredArea", label: "희망지역", aliases: ["업무희망지역", "근무희망지역"] },
  { key: "address", label: "주소", aliases: ["상세주소", "지원사주소"] },
  { key: "experience", label: "경력", aliases: ["경력사항", "근무경력"] },
  { key: "availableDays", label: "가능요일", aliases: ["업무가능요일", "근무가능요일"] },
  { key: "availableHours", label: "가능시간", aliases: ["업무가능시간", "근무가능시간"] },
  { key: "supportTypes", label: "업무가능항목", aliases: ["케어가능항목", "지원가능항목", "목욕가능"], parse: partialParsers.list },
  { key: "rejectionTypes", label: "거부유형", aliases: ["불가유형", "기피유형"], parse: partialParsers.list },
  { key: "rejectedTasks", label: "거부업무", aliases: ["불가업무", "기피업무"] },
  { key: "canDrive", label: "운전가능", aliases: ["운전", "차량운행"], parse: partialParsers.boolean },
  { key: "animalAllergy", label: "동물알레르기", aliases: ["반려동물알레르기", "애완동물알레르기"], parse: partialParsers.boolean },
  { key: "canSupportDiaper", label: "기저귀지원", aliases: ["기저귀가능"], parse: partialParsers.boolean },
  { key: "canSupportAdults", label: "성인지원", aliases: ["성인지원가능"], parse: partialParsers.boolean },
  { key: "canSupportMaleUsers", label: "남성이용자지원", aliases: ["남성지원가능"], parse: partialParsers.boolean },
  { key: "employedElsewhere", label: "타기관취업", aliases: ["타기관근무"], parse: partialParsers.boolean },
  { key: "isForeigner", label: "외국인", aliases: ["외국인여부"], parse: partialParsers.boolean },
  { key: "hasF4", label: "F4", aliases: ["F-4", "F4비자"], parse: partialParsers.boolean },
  { key: "hasF5", label: "F5", aliases: ["F-5", "F5비자"], parse: partialParsers.boolean },
  { key: "certificateNumber", label: "이수증번호", aliases: ["이수번호", "자격번호"] },
  { key: "certificateDate", label: "이수일자", aliases: ["이수일", "교육이수일"], parse: partialParsers.date },
  { key: "psychiatricCheckDate", label: "향정신성/마약검사일", aliases: ["향정신성/마약검사", "향정신성건강검진일", "향정신성 검진일", "향정신성검진일", "향정신성검진여부", "마약검사일", "마약검진일", "마약검사", "마약검진", "마약검사여부", "검진여부"], parse: partialParsers.examDate, allowBlank: true },
  { key: "psychiatricCheckUnchecked", label: "향정신성/마약미검진", aliases: ["마약검사미검진", "마약미검진"], parse: partialParsers.boolean },
  { key: "workplaceCheckDate", label: "직장검진일", aliases: ["직장검진", "직장 건강검진일", "직장건강검진일", "직장건강검진", "직장검진여부", "건강검진일", "건강검진", "직장검사일"], parse: partialParsers.examDate, allowBlank: true },
  { key: "workplaceCheckUnchecked", label: "직장검진미검진", aliases: ["직장미검진"], parse: partialParsers.boolean },
  { key: "contractStatus", label: "근무상태", aliases: ["상태", "지원사상태"] },
  { key: "serviceStartDate", label: "최초근무일", aliases: ["입사일", "근무시작일"], parse: partialParsers.date },
  { key: "serviceEndDate", label: "서비스종료일", aliases: ["매칭종료일", "담당종료일"], parse: partialParsers.date },
  { key: "retirementDate", label: "퇴사일", aliases: ["퇴사일자"], parse: partialParsers.date },
  { key: "resignationDate", label: "중단일", aliases: ["종결일", "해지일"], parse: partialParsers.date },
  { key: "receiptDate", label: "접수일", aliases: ["최초접수일", "등록일"], parse: partialParsers.date },
  { key: "certificates", label: "보유자격", aliases: ["자격증", "자격사항"], parse: partialParsers.list },
  { key: "notes", label: "비고", aliases: ["메모", "특이사항", "참고사항"] },
] as const;

const todayYmd = () => {
  const date = new Date();
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
};

const normalizeWorkerPartialUpdates = (updates: Partial<Worker>, current?: Worker): Partial<Worker> => {
  const patch: Partial<Worker> = { ...updates };
  const hasPsychiatricDate = Object.prototype.hasOwnProperty.call(updates, "psychiatricCheckDate");
  const hasWorkplaceDate = Object.prototype.hasOwnProperty.call(updates, "workplaceCheckDate");
  const hasPsychiatricUnchecked = Object.prototype.hasOwnProperty.call(updates, "psychiatricCheckUnchecked");
  const hasWorkplaceUnchecked = Object.prototype.hasOwnProperty.call(updates, "workplaceCheckUnchecked");

  if (hasPsychiatricDate) patch.psychiatricCheckUnchecked = !updates.psychiatricCheckDate;
  if (hasWorkplaceDate) patch.workplaceCheckUnchecked = !updates.workplaceCheckDate;
  if (hasPsychiatricUnchecked && updates.psychiatricCheckUnchecked === false && !updates.psychiatricCheckDate) {
    patch.psychiatricCheckDate = todayYmd();
  }
  if (hasWorkplaceUnchecked && updates.workplaceCheckUnchecked === false && !updates.workplaceCheckDate) {
    patch.workplaceCheckDate = todayYmd();
  }
  if (updates.psychiatricCheckUnchecked === true) patch.psychiatricCheckDate = "";
  if (updates.workplaceCheckUnchecked === true) patch.workplaceCheckDate = "";
  if (updates.gender) (patch as Partial<Worker> & { txtHSex?: string }).txtHSex = updates.gender;
  if (updates.contractStatus && current) {
    const assignedUserIds = (current.assignedUserIds || current.assigned_users || []).filter(Boolean);
    if (updates.contractStatus === "퇴사") {
      const retirementDate = updates.retirementDate || updates.resignationDate || todayYmd();
      patch.contractStatus = "퇴사";
      patch.retirementDate = retirementDate;
      patch.resignationDate = retirementDate;
      patch.waitingForMatch = false;
    } else {
      patch.contractStatus = assignedUserIds.length > 0 ? "근무중" : "대기";
      patch.retirementDate = "";
      patch.resignationDate = "";
      patch.waitingForMatch = assignedUserIds.length === 0;
      if (current.contractStatus === "퇴사" && !updates.serviceStartDate) patch.serviceStartDate = todayYmd();
    }
  }
  return patch;
};
const WORKER_PREVIEW_COLUMNS: { key: FieldKey; label: string }[] = [
  { key: "name", label: "이름" },
  { key: "residentNumber", label: "주민등록번호" },
  { key: "paymentId", label: "결제ID" },
  { key: "gender", label: "성별" },
  { key: "phone", label: "연락처" },
  { key: "age", label: "나이" },
  { key: "residenceArea", label: "거주지역" },
  { key: "preferredArea", label: "희망지역" },
  { key: "address", label: "주소" },
  { key: "experience", label: "경력" },
  { key: "contractStatus", label: "근무상태" },
  { key: "assignedUserName", label: "담당이용자" },
];

const DISPLAY_AS_OF_DATE = new Date(2026, 5, 2);

function parseDisplayDate(value: unknown): Date | null {
  const raw = String(value ?? "").trim();
  if (!raw) return null;

  const serial = Number(raw);
  if (Number.isFinite(serial) && serial > 20000 && serial < 80000) {
    const date = new Date(Math.round((serial - 25569) * 86400 * 1000));
    return Number.isNaN(date.getTime()) ? null : date;
  }

  const compact = raw.match(/^(\d{4})[-./\s]?(\d{1,2})[-./\s]?(\d{1,2})$/);
  if (compact) {
    const [, y, m, d] = compact;
    const date = new Date(Number(y), Number(m) - 1, Number(d));
    return Number.isNaN(date.getTime()) ? null : date;
  }

  const date = new Date(raw);
  return Number.isNaN(date.getTime()) ? null : date;
}

function calculateDisplayExperience(serviceStartDate: unknown, fallback: string): string {
  const start = parseDisplayDate(serviceStartDate);
  if (!start || start > DISPLAY_AS_OF_DATE) return fallback;

  let totalMonths =
    (DISPLAY_AS_OF_DATE.getFullYear() - start.getFullYear()) * 12 +
    (DISPLAY_AS_OF_DATE.getMonth() - start.getMonth());
  if (DISPLAY_AS_OF_DATE.getDate() < start.getDate()) totalMonths -= 1;
  if (totalMonths < 0) return fallback;
  if (totalMonths === 0) return "1개월 미만";

  const years = Math.floor(totalMonths / 12);
  const months = totalMonths % 12;
  if (years > 0 && months > 0) return `${years}년 ${months}개월`;
  if (years > 0) return `${years}년`;
  return `${months}개월`;
}

/** 화면 표시와 필터도 중앙 상태 규칙을 그대로 사용한다. */
function effectiveWorkerStatus(worker: Worker): string {
  const status = getWorkerOperationalStatus(worker);
  return status === "서비스 제공중" ? "근무중" : status;
}

function toDisplayWorker(worker: Worker & { id: string }): Worker & { id: string } {
  const hasServiceStartDate = String(worker.serviceStartDate ?? "").trim() !== "";
  return {
    ...worker,
    contractStatus: resolveWorkerContractStatus(worker),
    experience: hasServiceStartDate
      ? calculateDisplayExperience(worker.serviceStartDate, worker.experience || "경력없음")
      : worker.experience,
  };
}


function hasActiveWorkerMatching(user: ServiceUser, workerId?: string): boolean {
  if (!workerId) return false;
  const history = Array.isArray(user.matchingHistory) ? user.matchingHistory : [];
  if (history.some((entry) => entry.workerId === workerId && (entry.serviceEndDate === null || entry.serviceEndDate === ""))) {
    return true;
  }
  return (user.assignedHelperIds || []).includes(workerId);
}

function formatAssignedUsersPreview(worker: Worker, users: Array<ServiceUser & { id: string }>): string {
  const activeNames = users
    .filter((user) => hasActiveWorkerMatching(user, worker.id))
    .map((user) => String(user.name || "").trim())
    .filter(Boolean);
  const fallbackNames = (worker.assignedUserNames || []).map((name) => String(name || "").trim()).filter(Boolean);
  const names = Array.from(new Set(activeNames.length > 0 ? activeNames : fallbackNames));
  if (names.length > 1) return `1:다 (${names.join(", ")})`;
  if (names.length === 1) return names[0];
  return formatUserList(worker);
}
const joinNonEmpty = (items: unknown[], fallback = "미등록") => {
  const values = items.map((item) => String(item ?? "").trim()).filter(Boolean);
  return values.length > 0 ? values.join(" · ") : fallback;
};

const yesNo = (value: unknown) => (value ? "예" : "아니오");
const currentYear = new Date().getFullYear();
const formatExamStatus = (date?: string, unchecked?: boolean) => {
  const value = String(date || "").trim();
  if (unchecked) return value ? `${value} (미검진 지정)` : "미검진";
  if (!value) return "미검진";
  return isCurrentYearHealthDate(value, currentYear) ? value : `${value} (금년도 미검진)`;
};
const WorkerManagement = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const { data: workersRaw, add, update, remove, loading, error: workersError } = useCollection<Worker>(WORKERS_COLLECTION);
  const { data: usersRaw, add: addUser, update: updateUser, loading: usersLoading, error: usersError } = useCollection<ServiceUser>(USERS_COLLECTION);
  const { data: counselingRecords } = useCollection<CounselingRecord>("counseling");
  const { data: matchingHistory, add: addMatchingHistory, update: updateMatchingHistory, remove: removeMatchingHistory } = useCollection<MatchingHistoryRecord>(MATCHING_HISTORY_COLLECTION);

  // undefined 방어벽 — 데이터가 준비되지 않았을 때도 filter/map/find 에러 방지
  const workers = workersRaw || [];
  const users = usersRaw || [];
  const counselingLogs = counselingRecords || [];
  const matchingLogs = matchingHistory || [];

  const displayWorkers = useMemo(() => workers.map(toDisplayWorker), [workers]);
  const [form, setForm] = useState(emptyWorker);
  const [registrationDraftId, setRegistrationDraftId] = useState(() => crypto.randomUUID());
  const [editingId, setEditingId] = useState<string | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [detailTarget, setDetailTarget] = useState<(Worker & { id: string }) | null>(null);
  const [workerTransitionTarget, setWorkerTransitionTarget] = useState<(Worker & { id: string }) | null>(null);
  const [workerTransitionDate, setWorkerTransitionDate] = useState(new Date().toISOString().slice(0, 10));

  const handleResidentNumberChange = (residentNumber: string) => {
    const details = parseResidentNumber(residentNumber);
    setForm((current) => details
      ? { ...current, residentNumber, birthDate: details.birthDate, gender: details.gender, age: details.age }
      : { ...current, residentNumber });
  };

  const handleBirthDateChange = (birthDate: string) => {
    setForm((current) => ({ ...current, birthDate, age: calculateAgeFromBirthDate(birthDate) }));
  };

  useEffect(() => {
    const details = parseResidentNumber(form.residentNumber || "");
    if (!details) return;
    setForm((current) => {
      if (current.birthDate === details.birthDate && current.gender === details.gender && current.age === details.age) return current;
      return { ...current, birthDate: details.birthDate, gender: details.gender, age: details.age };
    });
  }, [form.residentNumber]);

  useEffect(() => {
    if (!detailTarget?.id) return;
    const fresh = displayWorkers.find((worker) => worker.id === detailTarget.id);
    if (fresh) setDetailTarget(fresh);
  }, [displayWorkers, detailTarget?.id]);
  const [expandedCounselId, setExpandedCounselId] = useState<string | null>(null);
  const [expandedMatchId, setExpandedMatchId] = useState<string | null>(null);
  const [matchHistoryForm, setMatchHistoryForm] = useState<{type: string; userId: string; userName: string; userPhone: string; workerId: string; date: string; endDate: string; attemptDate: string; attemptResult: string; failureReason: string; notes: string} | null>(null);
  const [editingMatchHistoryId, setEditingMatchHistoryId] = useState<string | null>(null);
  const [matchHistoryDialogOpen, setMatchHistoryDialogOpen] = useState(false);
  const [newUserMode, setNewUserMode] = useState(false);
  const [newlyCreatedUser, setNewlyCreatedUser] = useState<(ServiceUser & { id: string }) | null>(null);
  const [newUserDraft, setNewUserDraft] = useState({ name: "", phone: "", serviceStartDate: new Date().toISOString().slice(0, 10) });
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [supportFilter, setSupportFilter] = useState<string>("all");
  const [geocoding, setGeocoding] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<(Worker & { id: string }) | null>(null);
  const [summaryModal, setSummaryModal] = useState<{
    title: string;
    rows: Array<{ id: string; name: string; date: string; status: string; note: string; workerId?: string }>;
  } | null>(null);
  // 퇴사 시 매칭된 이용자 상태 후속 처리
  const [cascadeTarget, setCascadeTarget] = useState<{
    workerName: string;
    users: (ServiceUser & { id: string })[];
  } | null>(null);
  const [cascadeAction, setCascadeAction] = useState<"유지" | "대기" | "계약해지" | "인계인수">("유지");
  const [cascadeDate, setCascadeDate] = useState(new Date().toISOString().slice(0, 10));
  const navigate = useNavigate();

  // 기존 담당 이용자를 다른 이용자로 교체할 때 인계·인수서 작성을 먼저 요구
  const [handoverGate, setHandoverGate] = useState<{
    workerId: string;
    workerName: string;
    prevUserNames: string;
    prevUserId: string;
  } | null>(null);


  const applyCascade = async () => {
    if (!cascadeTarget) return;
    const targets = cascadeTarget.users;
    setCascadeTarget(null);
    if (cascadeAction === "유지") return;
    if (cascadeAction === "인계인수") {
      const first = targets[0];
      navigate(`/handovers${first ? `?userId=${first.id}` : ""}`);
      return;
    }
    for (const u of targets) {
      if (cascadeAction === "계약해지") {
        await updateUser(u.id, { contractStatus: "계약해지", resignationDate: cascadeDate });
      } else {
        await updateUser(u.id, { contractStatus: "대기", resignationDate: "" });
      }
    }
    toast({
      title: cascadeAction === "계약해지" ? "이용자 계약해지 처리 완료" : "이용자 대기 처리 완료",
      description: `${targets.length}명 상태를 변경했습니다.`,
    });
  };





  // 업무별 가능/거부: 기본값은 둘 다 미체크(미정)
  const [explicitOks, setExplicitOks] = useState<Set<string>>(new Set());

  const { checking: nameChecking, duplicates: nameDuplicates } = useDuplicateNameCheck(form.name, workers, editingId);

  useEffect(() => {
    const filter = searchParams.get("status");
    if (filter) {
      setStatusFilter(filter);
    }
  }, [searchParams]);

  useEffect(() => {
    if (loading) return;
    const detailId = searchParams.get("detailId");
    if (!detailId) return;
    const target = displayWorkers.find((worker) => worker.id === detailId);
    if (target) openDetail(target);
  }, [displayWorkers, loading, searchParams]);

  useEffect(() => {
    if (loading || dialogOpen) return;
    const draftId = searchParams.get("draftId");
    if (!draftId) return;
    const draft = workers.find((worker) => worker.id === draftId && worker.contractStatus === "작성중");
    if (!draft) return;
    startEdit(draft);
    // draftId는 문서를 여는 일회성 진입점이다. 주소에 남겨두면 닫은 직후
    // 이 effect가 다시 실행되어 같은 편집창이 재오픈되는 문제가 생긴다.
    const nextParams = new URLSearchParams(searchParams);
    nextParams.delete("draftId");
    setSearchParams(nextParams, { replace: true });
  }, [dialogOpen, loading, searchParams, setSearchParams, workers]);

  useEffect(() => {
    if (loading || dialogOpen || searchParams.get("handoverReturn") !== "1") return;
    setForm(emptyWorker);
    setRegistrationDraftId(crypto.randomUUID());
    setEditingId(null);
    setExplicitOks(new Set());
    setDialogOpen(true);
    // 진입용 플래그는 창을 연 즉시 제거한다. 저장 후 복귀에 필요한 탭 번호만 유지해
    // 닫기/취소와 React 상태 갱신 순서가 겹쳐도 등록창이 다시 열리지 않게 한다.
    const nextParams = new URLSearchParams(searchParams);
    nextParams.delete("handoverReturn");
    setSearchParams(nextParams, { replace: true });
  }, [dialogOpen, loading, searchParams, setSearchParams]);

  const closeWorkerDialog = () => {
    setDialogOpen(false);
    if (!searchParams.has("handoverReturn") && !searchParams.has("handoverReturnTab")) return;
    const nextParams = new URLSearchParams(searchParams);
    nextParams.delete("handoverReturn");
    nextParams.delete("handoverReturnTab");
    setSearchParams(nextParams, { replace: true });
  };

  const handleAutoGeocode = async (address: string) => {
    if (!address || (form.lat && form.lng)) return;
    setGeocoding(true);
    const result = await geocodeAddress(address);
    if (result) {
      setForm((f) => ({ ...f, lat: result.lat, lng: result.lng }));
      toast({ title: "자동 주소 변환 완료" });
    }
    setGeocoding(false);
  };

  const handleGeocode = async () => {
    if (!form.address) return;
    setGeocoding(true);
    const result = await geocodeAddress(form.address);
    if (result) {
      setForm((f) => ({ ...f, lat: result.lat, lng: result.lng }));
      toast({ title: "주소 변환 완료" });
    } else {
      toast({ title: "주소 변환 실패", variant: "destructive" });
    }
    setGeocoding(false);
  };

  const geocodeIfNeeded = async (item: Omit<Worker, "id" | "createdAt" | "updatedAt">) => {
    const copy = { ...item };
    if (copy.address && !copy.lat) {
      const geo = await geocodeAddress(copy.address);
      if (geo) {
        copy.lat = geo.lat;
        copy.lng = geo.lng;
      }
    }
    return copy;
  };

  const handleSave = async () => {
    if (!form.name || !form.phone) {
      const fieldId = !form.name ? "worker-name" : "worker-phone";
      const field = document.getElementById(fieldId);
      field?.scrollIntoView({ behavior: "smooth", block: "center" });
      (field as HTMLElement | null)?.focus();
      toast({ title: "필수 항목을 입력해주세요", variant: "destructive" });
      return;
    }
    if (!form.lat && form.address) await handleGeocode();

    const existingWorker = editingId ? workers.find((worker) => worker.id === editingId) : undefined;
    const uniqueUserIds = Array.from(new Set(form.assignedUserIds || []));
    const arrays = buildUserArraysFromIds(uniqueUserIds, users);
    const selectedUserStartDates = arrays.ids
      .map((userId) => users.find((user) => user.id === userId)?.serviceStartDate?.trim() || "")
      .filter(Boolean)
      .sort();
    const linkedUserMissingReceipt = arrays.ids
      .map((userId) => users.find((user) => user.id === userId))
      .find((user) => user && !user.receiptDate?.trim());
    if (arrays.ids.length && linkedUserMissingReceipt) {
      toast({ title: "이용자 최초 접수일이 필요합니다", description: `${linkedUserMissingReceipt.name} 이용자의 최초 접수일을 먼저 등록한 뒤 담당 이용자로 지정해주세요.`, variant: "destructive" });
      return;
    }
    const today = new Date().toISOString().slice(0, 10);
    const wasRetired = Boolean(existingWorker && isWorkerRetired(existingWorker, today));
    const addedAfterRetirement = wasRetired && arrays.ids.length > 0;
    const requestedRetirement = form.contractStatus === "퇴사" && !addedAfterRetirement;

    if (form.employedElsewhere && arrays.ids.length > 0) {
      toast({ title: "타기관 취업 처리 불가", description: "담당 이용자 배정을 먼저 종료해 주세요.", variant: "destructive" });
      return;
    }

    if (requestedRetirement && arrays.ids.length > 0) {
      if (existingWorker?.id) setWorkerTransitionTarget(existingWorker);
      toast({
        title: "담당 이용자 서비스 종료가 먼저 필요합니다",
        description: "인계인수서 또는 종결승인서를 저장한 뒤 퇴사 처리해 주세요.",
        variant: "destructive",
      });
      return;
    }

    const isRehire = wasRetired && !requestedRetirement;
    const requestedStartDate = preserveWorkerDateOnStatusChange(form.serviceStartDate, existingWorker?.serviceStartDate, false) || selectedUserStartDates[0] || "";
    const nextStartDate = isRehire && (!requestedStartDate || requestedStartDate === existingWorker?.serviceStartDate)
      ? today
      : requestedStartDate;
    if ((arrays.ids.length > 0 || form.contractStatus === "근무중") && !nextStartDate) {
      toast({ title: "최초 근무일이 필요합니다", description: "담당 이용자를 지정해 서비스 제공중으로 저장하려면 최초 근무일을 입력해주세요.", variant: "destructive" });
      document.getElementById("worker-service-start-date")?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    let rehirePatch: Partial<Worker> = {};
    if (isRehire && existingWorker) {
      if (!window.confirm(`${nextStartDate}부터 활동지원사를 재입사 처리하시겠습니까? 기존 퇴사 이력은 보존됩니다.`)) return;
      try { rehirePatch = prepareWorkerRehire(existingWorker, nextStartDate); }
      catch (error) { toast({ title: "재입사 날짜를 확인해주세요", description: error instanceof Error ? error.message : "근무 이력을 확인해주세요.", variant: "destructive" }); return; }
    }
    const recontractPatches = new Map<string, Partial<ServiceUser>>();
    const assignmentStartDate = isRehire ? nextStartDate : today;
    for (const userId of arrays.ids) {
      const user = users.find((item) => item.id === userId);
      if (!user || user.contractStatus !== "계약해지") continue;
      if (!window.confirm(`${user.name} 이용자를 ${assignmentStartDate}부터 재계약하시겠습니까? 기존 계약 이력은 보존됩니다.`)) return;
      try { recontractPatches.set(userId, prepareUserRecontract(user, assignmentStartDate)); }
      catch (error) { toast({ title: "재계약 날짜를 확인해주세요", description: error instanceof Error ? error.message : "계약 이력을 확인해주세요.", variant: "destructive" }); return; }
    }
    const nextRetirementDate = requestedRetirement
      ? form.retirementDate || form.resignationDate || today
      : "";
    const nextContractStatus: Worker["contractStatus"] = requestedRetirement
      ? "퇴사"
      : form.employedElsewhere
        ? "대기"
      : arrays.ids.length > 0
        ? "근무중"
        : "대기";
    const statusChanged = Boolean(existingWorker && existingWorker.contractStatus !== nextContractStatus);
    const historyWorker = {
      ...(existingWorker || form),
      contractStatus: nextContractStatus,
      employedElsewhere: Boolean(form.employedElsewhere),
      serviceStartDate: nextStartDate,
      retirementDate: nextRetirementDate,
      resignationDate: nextRetirementDate,
    } as Worker;

    const payload = {
      ...form,
      contractStatus: nextContractStatus,
      assignedUserIds: arrays.ids,
      assigned_users: arrays.ids,
      assignedUserNames: arrays.names,
      assignedUserPhones: arrays.phones,
      txtHSex: form.gender,
      receiptDate: preserveWorkerDateOnStatusChange(form.receiptDate, existingWorker?.receiptDate, statusChanged) || today,
      certificateDate: preserveWorkerDateOnStatusChange(form.certificateDate, existingWorker?.certificateDate, statusChanged),
      serviceStartDate: nextStartDate,
      serviceEndDate: isRehire ? null : form.serviceEndDate,
      psychiatricCheckDate: form.psychiatricCheckUnchecked ? "" : preserveWorkerDateOnStatusChange(form.psychiatricCheckDate, existingWorker?.psychiatricCheckDate, statusChanged),
      workplaceCheckDate: form.workplaceCheckUnchecked ? "" : preserveWorkerDateOnStatusChange(form.workplaceCheckDate, existingWorker?.workplaceCheckDate, statusChanged),
      retirementDate: nextRetirementDate,
      resignationDate: nextRetirementDate,
      waitingForMatch: !requestedRetirement && !form.employedElsewhere && arrays.ids.length === 0,
      employmentHistory: existingWorker
        ? (isRehire ? rehirePatch.employmentHistory : requestedRetirement
          ? appendEmploymentTransition(existingWorker, nextRetirementDate)
          : ensureOpenEmploymentHistory(historyWorker))
        : [],
    };

    const prevUserIds = editingId
      ? workers.find((w) => w.id === editingId)?.assignedUserIds ?? []
      : [];

    // 기존 담당 이용자를 다른 이용자로 교체하는 경우 → 인계·인수서 작성 후에만 수정 가능
    if (editingId) {
      const removedUsers = prevUserIds.filter((id) => !arrays.ids.includes(id));
      const addedUsers = arrays.ids.filter((id) => !prevUserIds.includes(id));
      if (removedUsers.length > 0 && addedUsers.length > 0) {
        setHandoverGate({
          workerId: editingId,
          workerName: form.name,
          prevUserId: removedUsers[0],
          prevUserNames: removedUsers
            .map((id) => users.find((u) => u.id === id)?.name || id)
            .join(", "),
        });
        return;
      }
    }



    let savedId = editingId;
    const duplicateName = workers.find((w) =>
      w.name === form.name && w.id !== editingId && w.phone !== form.phone
    );
    if (duplicateName) {
      toast({
        title: "동명이인 주의",
        description: `${form.name} 이름이 이미 등록된 활동지원사가 있습니다. 연락처를 확인하세요.`,
        variant: "destructive",
      });
    }

    if (editingId) {
      const previous = workers.find((w) => w.id === editingId);
      const changedFields = [
        previous?.name !== payload.name ? "이름" : "",
        previous?.phone !== payload.phone ? "전화번호" : "",
        previous?.address !== payload.address ? "주소" : "",
      ].filter(Boolean);
      if (changedFields.length > 0 && !confirm(
        `${changedFields.join(", ")} 변경 내용을 연결된 이용자, 매칭 이력, 인계인수서, 종결확인서, 상담기록에도 함께 반영합니다. 계속하시겠습니까?`,
      )) {
        return;
      }
      await update(editingId, payload);
      let cascadedCount = 0;
      if (changedFields.length > 0) {
        cascadedCount = await cascadeWorkerProfile(
          editingId,
          { name: payload.name, phone: payload.phone, address: payload.address },
          { name: previous?.name || "", phone: previous?.phone || "", address: previous?.address || "" },
        );
      }
      toast({
        title: isRehire ? "재입사 처리 완료" : "수정 완료",
        description: changedFields.length > 0
          ? `연결된 ${cascadedCount}개 데이터에도 변경 내용을 반영했습니다.`
          : isRehire
            ? "입사일을 갱신하고 재직중 + 대기 상태로 전환했습니다."
            : nextContractStatus === "대기" && form.contractStatus === "근무중"
              ? "담당 이용자가 없어 대기 상태로 저장했습니다."
              : undefined,
      });
    } else {
      const ref = await registrationHandwritingApi.register("활동지원사", registrationDraftId, payload as Record<string, unknown>);
      savedId = ref.id;
      toast({ title: searchParams.get("handoverReturnTab") ? "후임 활동지원사 등록 완료" : "등록 완료" });
    }
    if (savedId) {
      await syncWorkerToUsers(savedId, payload, users, prevUserIds, updateUser);
      for (const [userId, recontractPatch] of recontractPatches) await updateUser(userId, recontractPatch);
      for (const userId of arrays.ids) {
        const user = users.find((item) => item.id === userId);
        if (!user) continue;
        const recontractPatch = recontractPatches.get(userId);
        if (!recontractPatch && (["계약해지", "타기관 계약", "보류"].includes(String(user.contractStatus || "")) || user.terminationReason?.trim())) continue;
        const userPatch: Partial<ServiceUser> = {
          ...recontractPatch,
          contractStatus: "서비스중",
          serviceStartDate: recontractPatch?.serviceStartDate?.trim() || user.serviceStartDate?.trim() || payload.serviceStartDate,
        };
        await updateUser(userId, userPatch);
        Object.assign(user, userPatch);
      }
      // 매칭 히스토리 자동 기록
      const prevSetW = new Set(prevUserIds);
      const nextSetW = new Set(arrays.ids);
      for (const uid of nextSetW) {
        if (!prevSetW.has(uid)) {
          const u = users.find((x) => x.id === uid);
          if (u) {
            await addMatchingHistory({
              type: "매칭",
              userId: u.id,
              userName: u.name,
              userPhone: u.phone,
              workerId: savedId,
              workerName: payload.name,
              workerPhone: payload.phone,
              date: recontractPatches.has(uid) ? assignmentStartDate : payload.serviceStartDate || new Date().toISOString().slice(0, 10),
              notes: "이용자 배정",
            } as any);
          }
        }
      }
      for (const uid of prevSetW) {
        if (!nextSetW.has(uid)) {
          const u = users.find((x) => x.id === uid);
          if (u) {
            await addMatchingHistory({
              type: "해제",
              userId: u.id,
              userName: u.name,
              userPhone: u.phone,
              workerId: savedId,
              workerName: payload.name,
              workerPhone: payload.phone,
              date: new Date().toISOString().slice(0, 10),
              notes: "이용자 배정 해제",
            } as any);
          }
        }
      }
      // 이용자 계약상태 자동 전환: 배정 → "서비스중", 해제 → 남은 담당자가 없으면 "대기"
      const nextSet = new Set(arrays.ids);
      const touched = new Set([...prevUserIds, ...arrays.ids]);
      for (const userId of touched) {
        const target = users.find((u) => u.id === userId);
        if (!target) continue;
        if (target.terminationReason?.trim()) continue;
        // 직접 지정한 상태는 자동 전환하지 않음 (연결 관계는 그대로 유지)
        if (["계약해지", "타기관 계약", "보류"].includes(String(target.contractStatus || ""))) continue;

        if (nextSet.has(userId)) {
          if (!target.contractStatus || target.contractStatus === "대기") {
            await updateUser(userId, { contractStatus: "서비스중" });
            target.contractStatus = "서비스중";
          }
        } else if (!(target.assignedHelperIds ?? []).length && target.contractStatus === "서비스중") {
          await updateUser(userId, { contractStatus: "작성중" });
          target.contractStatus = "작성중";
        }
      }
    }

    // 퇴사로 전환된 경우, 매칭되어 있던 이용자 후속 처리를 확인
    if (payload.contractStatus === "퇴사") {
      const linked = arrays.ids
        .map((id) => users.find((u) => u.id === id))
        .filter((u): u is ServiceUser & { id: string } => !!u && u.contractStatus !== "계약해지");
      if (linked.length > 0) {
        setCascadeAction("유지");
        setCascadeDate(payload.resignationDate || new Date().toISOString().slice(0, 10));
        setCascadeTarget({ workerName: payload.name, users: linked });
      }
    }

    const handoverReturnTab = searchParams.get("handoverReturnTab");
    if (!editingId && savedId && handoverReturnTab && Number.isFinite(Number(handoverReturnTab))) {
      const nextParams = new URLSearchParams(searchParams);
      nextParams.delete("handoverReturn");
      nextParams.delete("handoverReturnTab");
      setSearchParams(nextParams, { replace: true });
      window.dispatchEvent(new CustomEvent("dong100:select-workspace", {
        detail: { tabId: Number(handoverReturnTab), newlyRegisteredWorkerId: savedId },
      }));
    }



    setForm(emptyWorker);
    setExplicitOks(new Set());
    setEditingId(null);
    setDialogOpen(false);
  };

  const handleTemporarySave = async () => {
    const uniqueUserIds = Array.from(new Set(form.assignedUserIds || []));
    const arrays = buildUserArraysFromIds(uniqueUserIds, users);
    const payload = {
      ...form,
      contractStatus: "작성중" as const,
      assignedUserIds: arrays.ids,
      assigned_users: arrays.ids,
      assignedUserNames: arrays.names,
      assignedUserPhones: arrays.phones,
      txtHSex: form.gender,
      waitingForMatch: true,
    };
    if (editingId) {
      await update(editingId, payload);
    } else {
      const created = await add(payload);
      setEditingId(created.id);
    }
    setForm((current) => ({ ...current, ...payload }));
    setDialogOpen(false);
    toast({ title: "임시저장했습니다", description: "상단의 임시저장 서류에서 다시 열어 작성할 수 있습니다." });
  };

  const handleDelete = async () => {
    if (!deleteTarget?.id) return;
    const prevUserIds = deleteTarget.assignedUserIds || [];
    await syncWorkerToUsers(
      deleteTarget.id,
      { name: deleteTarget.name, phone: deleteTarget.phone, assignedUserIds: [] },
      users,
      prevUserIds,
      updateUser
    );
    for (const log of matchingLogs.filter((record) => record.workerId === deleteTarget.id && record.id)) {
      await removeMatchingHistory(log.id as string);
    }
    await remove(deleteTarget.id);
    toast({ title: "삭제 완료", description: `${deleteTarget.name} 님의 정보와 연결된 매칭 이력을 정리했습니다.` });
    setDeleteTarget(null);
  };

  const handleBulkConfirm = async (items: Omit<Worker, "id" | "createdAt" | "updatedAt">[]) => {
    try {
      console.log("[WorkerManagement] bulk confirm start:", items.length);
      return await upsertByNamePhoneBatch({
        collectionName: WORKERS_COLLECTION,
        items,
        existing: workers,
        beforeSave: geocodeIfNeeded,
        onSaved: async (workerId, item, isUpdate) => {
          if (!item.assignedUserIds?.length) return;
          const prev = isUpdate
            ? workers.find((w) => w.id === workerId)?.assignedUserIds ?? []
            : [];
          await syncWorkerToUsers(workerId, item, users, prev, updateUser);
        },
      });
    } catch (e: any) {
      console.error("[WorkerManagement] 업로드 확정 처리 중 치명적 에러:", e);
      alert(
        `❌ 업로드 준비 중 오류 발생!\n` +
          `이 단계에서 코드가 멈췄습니다: 활동지원사 업로드 확정(handleBulkConfirm)\n` +
          `사유: ${e?.message ?? String(e)}\n` +
          (e?.stack ? `\n[stack]\n${e.stack}` : "")
      );
      throw e;
    }
  };

  const mapWorkerRows = (sheet: ParsedSheet) => {
    try {
      console.log("[WorkerManagement] mapWorkerRows start");
      return rowsToEntities(sheet, (row, headerMap) => {
        const entity = rowToWorker(row, headerMap, users);
        if (!entity.name && !entity.phone) return null;
        return entity;
      });
    } catch (e: any) {
      console.error("[WorkerManagement] 엑셀 파싱/매핑 중 치명적 에러:", e);
      alert(
        `❌ 업로드 준비 중 오류 발생!\n` +
          `이 단계에서 코드가 멈췄습니다: 활동지원사 엑셀 매핑(mapWorkerRows)\n` +
          `사유: ${e?.message ?? String(e)}\n` +
          (e?.stack ? `\n[stack]\n${e.stack}` : "")
      );
      return [];
    }
  };

  const getWorkerPreviewValue = (item: Omit<Worker, "id">, key: FieldKey): string => {
    const map: Record<string, string | number | boolean> = {
      name: item.name,
      residentNumber: item.residentNumber || "",
      paymentId: item.paymentId || "",
      gender: item.gender,
      phone: item.phone,
      age: item.age,
      residenceArea: item.residenceArea,
      preferredArea: item.preferredArea,
      address: item.address,
      experience: item.experience,
      contractStatus: item.contractStatus,
      receiptDate: item.receiptDate,
      assignedUserName: item.assignedUserNames?.join(", "),
    };
    return String(map[key] ?? "");
  };

  const openDetail = (worker: Worker & { id: string }) => {
    setDetailTarget(worker);
    setExpandedCounselId(null);
    setExpandedMatchId(null);
  };

  const startEdit = (w: Worker & { id: string }) => {
    const source = workers.find((worker) => worker.id === w.id) ?? w;
    setForm({
      ...source,
      assignedUserIds: source.assignedUserIds ?? [],
      assignedUserNames: source.assignedUserNames ?? [],
      assignedUserPhones: source.assignedUserPhones ?? [],
    });
    // 수정 시: 거부에 없고 worker에 명시된 가능 항목이 있으면 복원 (레거시 호환)
    const oks = new Set<string>();
    WORKER_REJECTION_TYPES.forEach(t => {
      if (!source.rejectionTypes?.includes(t)) oks.add(t.replace("거부", "가능"));
    });
    setExplicitOks(oks);
    setEditingId(source.id);
    setDialogOpen(true);
  };


  const openWorkerSummaryModal = (kind: "joined" | "resigned" | "working" | "waiting" | "handover" | "counseling" | "health") => {
    const makeWorkerRow = (worker: Worker & { id: string }, date: string, note: string) => ({
      id: `${kind}-${worker.id}`,
      name: worker.name,
      date,
      status: effectiveWorkerStatus(worker),
      note,
      workerId: worker.id,
    });
    let title = "";
    let rows: Array<{ id: string; name: string; date: string; status: string; note: string; workerId?: string }> = [];

    if (kind === "health") {
      rows = displayWorkers
        .filter((worker) => effectiveWorkerStatus(worker) === "근무중")
        .filter((worker) => getMissingHealthChecks(worker, currentYear).length > 0)
        .sort((a, b) => String(a.name || "").localeCompare(String(b.name || ""), "ko"))
        .map((worker) => makeWorkerRow(worker, `${currentYear}년`, `연락처 ${worker.phone || "미등록"} · 향정신성/마약 ${formatExamStatus(worker.psychiatricCheckDate, worker.psychiatricCheckUnchecked)} · 직장 ${formatExamStatus(worker.workplaceCheckDate, worker.workplaceCheckUnchecked)} · 전화/문자 안내 필요`));
      title = `${currentYear}년 근무중 건강검진 미검진자 명단 (총 ${rows.length}명)`;
    } else if (kind === "joined") {
      rows = displayWorkers
        .filter((worker) => effectiveWorkerStatus(worker) === "근무중")
        .filter((worker) => isWithinRecentMonths(worker.serviceStartDate))
        .map((worker) => makeWorkerRow(worker, worker.serviceStartDate || "미등록", worker.phone || "연락처 없음"));
      title = `최근 3개월 입사자 명단 (총 ${rows.length}명)`;
    } else if (kind === "resigned") {
      rows = displayWorkers
        .filter((worker) => effectiveWorkerStatus(worker) === "퇴사" || isWithinRecentMonths(worker.retirementDate || worker.resignationDate))
        .map((worker) => makeWorkerRow(worker, worker.retirementDate || worker.resignationDate || "미등록", worker.notes || "퇴사 사유 미등록"));
      title = `퇴사자 명단 (총 ${rows.length}명)`;
    } else if (kind === "working") {
      rows = displayWorkers
        .filter((worker) => effectiveWorkerStatus(worker) === "근무중")
        .map((worker) => makeWorkerRow(worker, worker.serviceStartDate || "미등록", `담당: ${(worker.assignedUserNames || []).join(", ") || "담당 이용자 없음"}`));
      title = `현재 근무 중 활동지원사 명단 (총 ${rows.length}명)`;
    } else if (kind === "waiting") {
      rows = displayWorkers
        .filter((worker) => effectiveWorkerStatus(worker) === "대기" && !(worker.assignedUserIds || []).length)
        .map((worker) => makeWorkerRow(worker, worker.receiptDate || worker.serviceEndDate || "미등록", worker.preferredArea || "희망지역 미등록"));
      title = `현재 매칭 대기 활동지원사 명단 (총 ${rows.length}명)`;
    } else if (kind === "handover") {
      rows = matchingLogs
        .filter((log) => isWithinRecentMonths(log.date) && (log.reason === "인계" || String(log.notes || log.reasonDetail || "").includes("인계") || String(log.notes || log.reasonDetail || "").includes("교체")))
        .map((log) => ({
          id: `handover-${log.id || log.workerId}-${log.userId}`,
          name: log.workerName,
          date: log.date,
          status: log.reason || log.type,
          note: `${log.userName || "이용자 미등록"} · ${log.notes || log.reasonDetail || "상세 없음"}`,
          workerId: log.workerId,
        }));
      title = `최근 지원사 기준 인계인수 명단 (총 ${rows.length}건)`;
    } else {
      rows = counselingLogs
        .filter((record) => record.targetType === "활동지원사" && isWithinRecentMonths(record.date))
        .map((record) => ({
          id: `counsel-${record.id || record.targetId}-${record.date}`,
          name: record.targetName,
          date: record.date,
          status: record.result || record.category || "상담",
          note: record.content || "상담/보고 내용 없음",
          workerId: record.targetId,
        }));
      title = `최근 상담/고충/보고 명단 (총 ${rows.length}건)`;
    }

    setSummaryModal({ title, rows });
  };

  const isHealthSummary = summaryModal?.title.includes("건강검진") ?? false;
  const getHealthCopyRows = (kind: HealthCheckKind) => (summaryModal?.rows || []).flatMap((row) => {
    const worker = displayWorkers.find((item) => item.id === row.workerId);
    if (!worker || !getMissingHealthChecks(worker, currentYear).includes(kind)) return [];
    return [{ name: worker.name, phone: worker.phone || "", workerId: worker.id }];
  });

  const copyHealthCheckRows = async (kind: HealthCheckKind) => {
    const label = kind === "workplace" ? "직장검진" : "향정신성/마약검사";
    const rows = getHealthCopyRows(kind);
    const text = rows.map((row) => `${row.name}\t${row.phone}`).join("\n");
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      toast({ title: `${label} 미검진자 ${rows.length}명 복사 완료`, description: "이름과 연락처를 탭 구분 형식으로 복사했습니다." });
    } catch {
      toast({ title: "복사 실패", description: "표 영역을 드래그해 Ctrl+C로 복사해 주세요.", variant: "destructive" });
    }
  };
  const openSummaryWorker = (workerId?: string) => {
    if (!workerId) return;
    const target = displayWorkers.find((worker) => worker.id === workerId);
    if (target) openDetail(target);
  };
  const downloadExcel = () => {
    const data = getFiltered().map((w) => ({
      이름: w.name, 주민등록번호: w.residentNumber || "", 결제ID: w.paymentId || "", 나이: w.age, 성별: w.gender, 연락처: w.phone,
      거주지역: w.residenceArea, 희망지역: w.preferredArea, 주소: w.address,
      경력: w.experience, 근무가능요일: w.availableDays, 근무가능시간: w.availableHours,
      거부업무: w.rejectionTypes?.join(","), 거부업무상세: w.rejectedTasks,
      운전가능: w.canDrive ? "예" : "아니오", 동물알러지: w.animalAllergy ? "예" : "아니오",
      이수증번호: w.certificateNumber, 이수일자: w.certificateDate || "", 근무상태: w.contractStatus,
      담당이용자: w.assignedUserNames?.join(", "), 최초접수일: w.receiptDate,
      최초근무일: w.serviceStartDate, 퇴사일: w.retirementDate || w.resignationDate, 서비스종료일: w.serviceEndDate || "", "향정신성/마약검사일": w.psychiatricCheckDate || "", "향정신성/마약미검진": w.psychiatricCheckUnchecked ? "예" : "아니오", 직장검진일: w.workplaceCheckDate || "", 직장검진미검진: w.workplaceCheckUnchecked ? "예" : "아니오", 비고: w.notes,
    }));
    const ws = XLSX.utils.json_to_sheet(data);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "활동지원사목록");
    XLSX.writeFile(wb, `활동지원사목록_${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  const getUserHistoryLabel = (worker: Worker & { id: string }): string => {
    const seen = new Set<string>();
    const names: string[] = [];
    const chronological = matchingLogs
      .filter((record) => record.workerId === worker.id && record.type !== "시도" && !!record.userName)
      .sort((a, b) => getComparableDateValue((a as any).startDate || a.date).localeCompare(getComparableDateValue((b as any).startDate || b.date)));

    for (const record of chronological) {
      const key = record.userId || record.userName.trim();
      if (!key || seen.has(key)) continue;
      seen.add(key);
      names.push(record.userName.trim());
    }
    (worker.assignedUserNames || []).forEach((name, index) => {
      const key = worker.assignedUserIds?.[index] || name.trim();
      if (!key || seen.has(key)) return;
      seen.add(key);
      names.push(name.trim());
    });
    return names.filter(Boolean).join(" → ") || "없음";
  };

  const downloadTemplate = () => {
    const template = [{
      이름: "", 주민등록번호: "", 결제ID: "", 나이: "", 성별: "여성", 연락처: "", 거주지역: "", 희망지역: "", 주소: "",
      경력: "경력없음", 근무가능요일: "월,화,수", 근무가능시간: "09:00-18:00",
      거부업무: "", 거부업무상세: "", 운전가능: "예", 동물알러지: "아니오",
      이수증번호: "", 근무상태: "대기", 담당이용자: "홍길동, 김영희", 최초근무일: "", 퇴사일: "", 비고: "",
    }];
    const ws = XLSX.utils.json_to_sheet(template);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "업로드양식");
    XLSX.writeFile(wb, "활동지원사_업로드양식.xlsx");
  };

  const selectedCounselingLogs = useMemo(() => {
    if (!detailTarget) return [];
    return counselingLogs
      .filter((record) => record.targetType === "활동지원사" && record.targetId === detailTarget.id)
      .sort((a, b) => getComparableDateValue(b.date).localeCompare(getComparableDateValue(a.date)));
  }, [counselingLogs, detailTarget]);

  const selectedMatchingLogs = useMemo(() => {
    if (!detailTarget) return [];
    return collapseHandoverDuplicateMatches(matchingLogs
      .filter((record) => record.workerId === detailTarget.id)
      .sort((a, b) => getComparableDateValue(b.date).localeCompare(getComparableDateValue(a.date))));
  }, [matchingLogs, detailTarget]);

  const getFiltered = () => {
    return (displayWorkers || []).filter((w) => {
      const matchesName = String(w.name || "").includes(search);
      const matchesPhone = String(w.phone || "").includes(search);
      // 매칭된 이용자 이름/연락처로도 검색 가능
      const matchesUser =
        (w.assignedUserNames || []).some((n) => String(n || "").includes(search)) ||
        (w.assignedUserPhones || []).some((p) => String(p || "").includes(search));
      const matchSearch = !search || matchesName || matchesPhone || matchesUser;

      const status = effectiveWorkerStatus(w);

      // 대기중 필터: 미배정 활동지원사만 표시
      if (statusFilter === "대기") {
        const isUnmatched = !w.assignedUserIds || w.assignedUserIds.length === 0;
        return matchSearch && status === "대기" && isUnmatched;
      }

      const matchStatus = statusFilter === "all" || status === statusFilter;
      const matchSupport = supportFilter === "all" || (w.supportTypes || []).includes(supportFilter);
      return matchSearch && matchStatus && matchSupport;
    }).sort((a, b) => {
      const statusOrder: Record<string, number> = { 근무중: 0, 대기: 1, 퇴사: 2 };
      const statusDifference = (statusOrder[effectiveWorkerStatus(a)] ?? 99) - (statusOrder[effectiveWorkerStatus(b)] ?? 99);
      if (statusDifference !== 0) return statusDifference;
      return String(a.name || "").localeCompare(String(b.name || ""), "ko", { numeric: true, sensitivity: "base" });
    });
  };

  const filtered = getFiltered();
  const resignedCount = displayWorkers.filter((w) => effectiveWorkerStatus(w) === "퇴사").length;
  const workingCount = displayWorkers.filter((w) => effectiveWorkerStatus(w) === "근무중").length;
  const waitingCount = displayWorkers.filter((w) => effectiveWorkerStatus(w) === "대기").length;
  const healthSummary = useMemo(() => {
    const workingWorkers = displayWorkers.filter((worker) => effectiveWorkerStatus(worker) === "근무중");
    return {
      working: workingWorkers.length,
      workplace: workingWorkers.filter((worker) => getMissingHealthChecks(worker, currentYear).includes("workplace")).length,
      psychiatric: workingWorkers.filter((worker) => getMissingHealthChecks(worker, currentYear).includes("psychiatric")).length,
    };
  }, [displayWorkers]);

  const workerSummary = useMemo(() => {
    const recentJoined = displayWorkers.filter((w) => effectiveWorkerStatus(w) === "근무중" && isWithinRecentMonths(w.serviceStartDate)).length;
    const recentResigned = displayWorkers.filter((w) => isWithinRecentMonths(w.retirementDate || w.resignationDate)).length;
    const waiting = displayWorkers.filter((w) => effectiveWorkerStatus(w) === "대기").length;
    const working = displayWorkers.filter((w) => effectiveWorkerStatus(w) === "근무중").length;
    const handoverEvents = matchingLogs.filter((log) =>
      isWithinRecentMonths(log.date) &&
      (log.reason === "인계" || String(log.notes || log.reasonDetail || "").includes("인계") || String(log.notes || log.reasonDetail || "").includes("교체"))
    ).length;
    const counselingIssues = counselingLogs.filter((record) =>
      record.targetType === "활동지원사" &&
      isWithinRecentMonths(record.date) &&
      (["고충", "보고", "모니터링"].some((word) => String(record.category || record.content || "").includes(word)) || true)
    ).length;
    return { recentJoined, recentResigned, waiting, working, handoverEvents, counselingIssues };
  }, [displayWorkers, matchingLogs, counselingLogs]);

  // ── 로딩 가드: 데이터가 완전히 로드될 때까지 안전하게 대기 ──
  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[300px]">
        <div className="text-center">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto mb-4" />
          <p className="text-muted-foreground">활동지원사 데이터를 안전하게 불러오는 중입니다...</p>
        </div>
      </div>
    );
  }

  const toggleRejection = (value: string) => {
    setForm((f) => ({
      ...f,
      rejectionTypes: f.rejectionTypes.includes(value) ? f.rejectionTypes.filter((v) => v !== value) : [...f.rejectionTypes, value],
    }));
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between mb-6">
        <h1 className="page-header mb-0">활동지원사 관리</h1>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={downloadTemplate}>📥 업로드양식</Button>
          <BulkUploadDialog
            title="활동지원사 일괄 업로드"
            mapRows={mapWorkerRows}
            onConfirm={handleBulkConfirm}
            previewColumns={WORKER_PREVIEW_COLUMNS}
            getPreviewValue={getWorkerPreviewValue}
          />
          <Button variant="outline" size="sm" onClick={downloadExcel}>📊 엑셀 다운로드</Button>
          <PartialUpdateDialog<Worker & { id: string }> title="활동지원사 일괄 정보 업데이트" existing={workers} fields={WORKER_PARTIAL_UPDATE_FIELDS as any} onUpdate={(id, updates) => update(id, normalizeWorkerPartialUpdates(updates, workers.find((worker) => worker.id === id)))} />
          <Button variant="outline" size="sm" onClick={() => openWorkerSummaryModal("health")}>미검진자 모아보기</Button>
          <RegistrationHandwriting targetType="활동지원사" pendingOnly />
          <Dialog open={dialogOpen} onOpenChange={(open) => { if (open) setDialogOpen(true); else closeWorkerDialog(); }}>
            <DialogTrigger asChild>
              <Button onClick={() => { setRegistrationDraftId(crypto.randomUUID()); setForm(emptyWorker); setEditingId(null); setExplicitOks(new Set()); }}>+ 신규등록</Button>
            </DialogTrigger>
            <DialogContent className="max-w-5xl w-[96vw] max-h-[92vh] overflow-y-auto" onPointerDownOutside={(event) => event.preventDefault()}>
              <DialogHeader>
                <DialogTitle>{editingId ? "활동지원사 수정" : "활동지원사 신규등록"}</DialogTitle>
              </DialogHeader>
              {!editingId && <RegistrationHandwriting targetType="활동지원사" draftId={registrationDraftId} />}
              <div className="space-y-6">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <Label>이름 *</Label>
                    <Input id="worker-name" value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} />
                    {nameChecking ? (
                      <p className="text-xs text-muted-foreground mt-1">동명이인 확인 중...</p>
                    ) : nameDuplicates.length > 0 ? (
                      <p className="text-xs text-destructive mt-1">
                        ⚠️ 동명이인 {nameDuplicates.length}명 존재: {nameDuplicates.map((d) => d.phone || "연락처 없음").join(", ")}
                      </p>
                    ) : null}
                  </div>
                  <div><Label>연락처 *</Label><Input id="worker-phone" value={form.phone} onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))} placeholder="010-0000-0000" /></div>
                  <div>
                    <Label>성별</Label>
                    <Select value={form.gender} onValueChange={(v) => setForm((f) => ({ ...f, gender: v }))}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent><SelectItem value="남성">남성</SelectItem><SelectItem value="여성">여성</SelectItem></SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label>나이 (출생연도 입력가능)</Label>
                    <Input
                      type="number"
                      value={form.age || ""}
                      onChange={(e) => {
                        let val = Number(e.target.value);
                        if (val > 1900) val = new Date().getFullYear() - val;
                        setForm((f) => ({ ...f, age: val }));
                      }}
                    />
                  </div>
                  <div><Label>생년월일</Label><Input type="date" value={form.birthDate || ""} onChange={(e) => handleBirthDateChange(e.target.value)} /></div>
                </div>

                <div className="space-y-2">
                  <Label>지원 가능 종류</Label>
                  <div className="flex flex-wrap gap-4">
                    {SUPPORT_TYPES.map((t) => (
                      <div key={t} className="flex items-center space-x-2">
                        <Checkbox
                          id={`support-${t}`}
                          checked={form.supportTypes?.includes(t)}
                          onCheckedChange={(checked) => {
                            setForm((f) => ({
                              ...f,
                              supportTypes: checked
                                ? [...(f.supportTypes || []), t]
                                : (f.supportTypes || []).filter((v) => v !== t),
                            }));
                          }}
                        />
                        <label htmlFor={`support-${t}`} className="text-sm">{t}</label>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <Label>희망 활동 시간 및 요일 (드래그하여 선택)</Label>
                  <WeeklySchedulePicker value={form.weeklySchedule} onChange={(s) => setForm((f) => ({ ...f, weeklySchedule: s }))} />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="col-span-2">
                    <Label>주소</Label>
                    <div className="flex gap-2">
                      <Input value={form.address} onChange={(e) => setForm((f) => ({ ...f, address: e.target.value }))} onBlur={(e) => handleAutoGeocode(e.target.value)} />
                      <Button variant="outline" size="sm" onClick={handleGeocode} disabled={geocoding}>{geocoding ? "변환중..." : "좌표변환"}</Button>
                    </div>
                  </div>
                  <div><Label>거주지역</Label><Input value={form.residenceArea} onChange={(e) => setForm((f) => ({ ...f, residenceArea: e.target.value }))} placeholder="예: 구로구" /></div>
                  <div><Label>희망지역</Label><Input value={form.preferredArea} onChange={(e) => setForm((f) => ({ ...f, preferredArea: e.target.value }))} placeholder="예: 구로구, 금천구" /></div>
                </div>

                <div className="space-y-2">
                  <Label>업무별 가능/거부 여부</Label>
                  <div className="grid grid-cols-2 md:grid-cols-3 gap-x-6 gap-y-3 p-3 bg-muted/30 rounded-lg">
                    {WORKER_REJECTION_TYPES.map((type) => {
                      const okKey = type.replace("거부", "가능");
                      const isOk = explicitOks.has(okKey);
                      const isRejected = form.rejectionTypes.includes(type);
                      return (
                      <div key={type} className="flex flex-col space-y-1">
                        <span className="text-xs font-medium text-muted-foreground">{type.replace("거부", "")}</span>
                        <div className="flex items-center space-x-4">
                          <div className="flex items-center space-x-1">
                            <Checkbox 
                              id={`${type}-ok`} 
                              checked={isOk}
                              onCheckedChange={(checked) => {
                                if (checked) {
                                  setExplicitOks(prev => new Set(prev).add(okKey));
                                  setForm(f => ({ ...f, rejectionTypes: f.rejectionTypes.filter(v => v !== type), ...(type === "기저귀거부" ? { canSupportDiaper: true } : {}), ...(type === "성인거부" ? { canSupportAdults: true } : {}), ...(type === "남성거부" ? { canSupportMaleUsers: true } : {}) }));
                                } else {
                                  setExplicitOks(prev => { const s = new Set(prev); s.delete(okKey); return s; });
                                }
                              }}
                            />
                            <Label htmlFor={`${type}-ok`} className="text-xs font-normal cursor-pointer">가능</Label>
                          </div>
                          <div className="flex items-center space-x-1">
                            <Checkbox 
                              id={`${type}-no`} 
                              checked={isRejected}
                              onCheckedChange={(checked) => {
                                if (checked && !form.rejectionTypes.includes(type)) {
                                  setForm(f => ({ ...f, rejectionTypes: [...f.rejectionTypes, type], ...(type === "기저귀거부" ? { canSupportDiaper: false } : {}), ...(type === "성인거부" ? { canSupportAdults: false } : {}), ...(type === "남성거부" ? { canSupportMaleUsers: false } : {}) }));
                                  setExplicitOks(prev => { const s = new Set(prev); s.delete(okKey); return s; });
                                }
                              }}
                            />
                            <Label htmlFor={`${type}-no`} className="text-xs font-normal text-destructive cursor-pointer">거부</Label>
                          </div>
                        </div>
                      </div>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-2">
                  <Label>추가 정보</Label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div><Label>주민등록번호</Label><Input value={form.residentNumber || ""} onChange={(e) => handleResidentNumberChange(e.target.value)} placeholder="000000-0000000" autoComplete="off" /></div>
                    <div><Label>결제ID</Label><Input value={form.paymentId || ""} onChange={(e) => setForm((f) => ({ ...f, paymentId: e.target.value }))} placeholder="결제 ID" /></div>
                    <div className="flex items-center space-x-2"><Checkbox id="isForeigner" checked={form.isForeigner} onCheckedChange={(checked) => setForm((f) => ({ ...f, isForeigner: !!checked }))} /><Label htmlFor="isForeigner">외국인</Label></div>
                    <div className="flex items-center space-x-2"><Checkbox id="hasF4" checked={form.hasF4} onCheckedChange={(checked) => setForm((f) => ({ ...f, hasF4: !!checked }))} /><Label htmlFor="hasF4">F4 여부</Label></div>
                    <div className="flex items-center space-x-2"><Checkbox id="hasF5" checked={form.hasF5} onCheckedChange={(checked) => setForm((f) => ({ ...f, hasF5: !!checked }))} /><Label htmlFor="hasF5">F5 여부</Label></div>
                    <div className="flex items-center space-x-2"><Checkbox id="canDrive" checked={form.canDrive} onCheckedChange={(checked) => setForm((f) => ({ ...f, canDrive: !!checked }))} /><Label htmlFor="canDrive">운전가능</Label></div>
                    <div className="flex items-center space-x-2"><Checkbox id="animalAllergy" checked={form.animalAllergy} onCheckedChange={(checked) => setForm((f) => ({ ...f, animalAllergy: !!checked }))} /><Label htmlFor="animalAllergy">동물알러지</Label></div>
                    <div className="flex items-center space-x-2"><Checkbox id="canSupportDiaper" checked={!!form.canSupportDiaper} onCheckedChange={(checked) => setForm((f) => ({ ...f, canSupportDiaper: !!checked }))} /><Label htmlFor="canSupportDiaper">기저귀 지원 가능</Label></div>
                    <div className="flex items-center space-x-2"><Checkbox id="canSupportAdults" checked={!!form.canSupportAdults} onCheckedChange={(checked) => setForm((f) => ({ ...f, canSupportAdults: !!checked }))} /><Label htmlFor="canSupportAdults">성인 이용자 지원 가능</Label></div>
                    <div className="flex items-center space-x-2"><Checkbox id="canSupportMaleUsers" checked={!!form.canSupportMaleUsers} onCheckedChange={(checked) => setForm((f) => ({ ...f, canSupportMaleUsers: !!checked }))} /><Label htmlFor="canSupportMaleUsers">남성 이용자 지원 가능</Label></div>
                  </div>
                </div>

                <div className="space-y-2">
                  <Label>건강검진 관리</Label>
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    <div className="space-y-2 rounded-md border p-3">
                      <Label>향정신성/마약검사일</Label>
                      <Input type="date" value={form.psychiatricCheckDate || ""} disabled={!!form.psychiatricCheckUnchecked} onChange={(e) => setForm((f) => ({ ...f, psychiatricCheckDate: e.target.value }))} />
                      <div className="flex items-center gap-2"><Checkbox id="psychiatric-unchecked" checked={!!form.psychiatricCheckUnchecked} onCheckedChange={(checked) => setForm((f) => ({ ...f, psychiatricCheckUnchecked: !!checked, psychiatricCheckDate: checked ? "" : f.psychiatricCheckDate }))} /><Label htmlFor="psychiatric-unchecked" className="text-sm font-normal">미검진</Label></div>
                    </div>
                    <div className="space-y-2 rounded-md border p-3">
                      <Label>직장검진일</Label>
                      <Input type="date" value={form.workplaceCheckDate || ""} disabled={!!form.workplaceCheckUnchecked} onChange={(e) => setForm((f) => ({ ...f, workplaceCheckDate: e.target.value }))} />
                      <div className="flex items-center gap-2"><Checkbox id="workplace-unchecked" checked={!!form.workplaceCheckUnchecked} onCheckedChange={(checked) => setForm((f) => ({ ...f, workplaceCheckUnchecked: !!checked, workplaceCheckDate: checked ? "" : f.workplaceCheckDate }))} /><Label htmlFor="workplace-unchecked" className="text-sm font-normal">미검진</Label></div>
                    </div>
                  </div>
                </div>
                <div className="space-y-2">
                  <Label>경력</Label>
                  <Select value={form.experience} onValueChange={(v) => setForm((f) => ({ ...f, experience: v }))}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>{EXPERIENCE_OPTIONS.map((opt) => <SelectItem key={opt} value={opt}>{opt}</SelectItem>)}</SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label>보유 자격증 (콤마로 구분)</Label>
                  <Input
                    value={form.certificates?.join(", ") || ""}
                    onChange={(e) => setForm((f) => ({ ...f, certificates: e.target.value.split(",").map((s) => s.trim()).filter(Boolean) }))}
                    placeholder="요양보호사, 사회복지사 등"
                  />
                </div>

                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <div><Label>이수증번호</Label><Input value={form.certificateNumber || ""} onChange={(e) => setForm((f) => ({ ...f, certificateNumber: e.target.value }))} placeholder="이수증 번호" /></div>
                  <div><Label>이수일자</Label><Input type="date" value={form.certificateDate || ""} onChange={(e) => setForm((f) => ({ ...f, certificateDate: e.target.value }))} /></div>
                </div>

                <div className="space-y-2">
                  <Label>특이사항</Label>
                  <Textarea value={form.notes} onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))} />
                </div>

                <div className="border-t pt-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div><Label>최초 접수일</Label><Input type="date" value={form.receiptDate} onChange={(e) => setForm((f) => ({ ...f, receiptDate: e.target.value }))} /></div>
                  <div>
                    <Label>근무상태</Label>
                    <Select
                      value={form.contractStatus}
                      onValueChange={(v) =>
                        setForm((f) => ({
                          ...f,
                          contractStatus: v as any,
                          retirementDate:
                            v === "퇴사"
                              ? f.retirementDate || f.resignationDate || new Date().toISOString().slice(0, 10)
                              : "",
                          resignationDate:
                            v === "퇴사"
                              ? f.resignationDate || f.retirementDate || new Date().toISOString().slice(0, 10)
                              : "",
                        }))
                      }
                    >
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent><SelectItem value="근무중">서비스 제공중 (담당 이용자 필요)</SelectItem><SelectItem value="대기">대기 / 재입사 대기</SelectItem><SelectItem value="변경">변경</SelectItem><SelectItem value="퇴사">퇴사</SelectItem><SelectItem value="작성중">작성중</SelectItem></SelectContent>
                    </Select>
                  </div>
                  <div><Label>최초 근무일 {form.assignedUserIds?.length ? "*" : ""}</Label><Input id="worker-service-start-date" type="date" value={form.serviceStartDate} onChange={(e) => setForm((f) => ({ ...f, serviceStartDate: e.target.value }))} /></div>
                  <div className="flex items-center gap-2 rounded-md border p-3"><Checkbox id="employedElsewhere" checked={!!form.employedElsewhere} onCheckedChange={(checked) => setForm((f) => ({ ...f, employedElsewhere: !!checked, contractStatus: checked ? "대기" : f.contractStatus }))} /><Label htmlFor="employedElsewhere">타기관 취업(검색·매칭 제외)</Label></div>
                  {form.contractStatus === "퇴사" && (
                    <div>
                      <Label>퇴사일</Label>
                      <Input type="date" value={form.retirementDate || form.resignationDate} onChange={(e) => setForm((f) => ({ ...f, retirementDate: e.target.value, resignationDate: e.target.value }))} />
                    </div>
                  )}

                  <div className="col-span-2">
                    <Label>담당 이용자 (N:M)</Label>
                    <MultiEntitySelect
                      label="담당 이용자"
                      options={users.map((u) => ({ id: u.id || "", label: u.name, sublabel: String(u.phone || "") }))}
                      selectedIds={form.assignedUserIds || []}
                      onChange={(ids) => setForm((f) => ({
                        ...f,
                        assignedUserIds: ids,
                        contractStatus: ids.length ? "근무중" : f.contractStatus === "근무중" ? "대기" : f.contractStatus,
                        serviceStartDate: f.serviceStartDate || (ids.length ? users.find((user) => user.id === ids[0])?.serviceStartDate || "" : ""),
                      }))}
                      placeholder="이용자 선택..."
                    />
                  </div>
                </div>
              </div>
              <div className="sticky bottom-0 z-10 -mx-6 mt-6 flex justify-end gap-2 border-t bg-background/95 px-6 py-3 backdrop-blur">
                <Button variant="outline" onClick={closeWorkerDialog}>취소</Button>
                <Button variant="outline" onClick={() => void handleTemporarySave().catch((saveError) => { console.error(saveError); toast({ title: "임시저장 실패", description: "네트워크 상태를 확인해 주세요.", variant: "destructive" }); })}>임시저장</Button>
                <Button onClick={() => void handleSave().catch((saveError) => { console.error(saveError); const field = document.getElementById(!form.name ? "worker-name" : "worker-phone"); field?.scrollIntoView({ behavior: "smooth", block: "center" }); (field as HTMLElement | null)?.focus(); toast({ title: "활동지원사 저장 실패", description: "입력값과 네트워크 상태를 확인해 주세요.", variant: "destructive" }); })}>저장</Button>
              </div>
            </DialogContent>
          </Dialog>
        </div>
      </div>

      <Card className="border-amber-200 bg-amber-50/40">
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div><CardTitle className="text-base">건강검진 현황</CardTitle><p className="mt-1 text-xs text-muted-foreground">현재 근무중 활동지원사 {healthSummary.working}명 기준 · {currentYear}년</p></div>
            <Button variant="outline" size="sm" onClick={() => openWorkerSummaryModal("health")}>미검진자 상세보기</Button>
          </div>
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <button type="button" onClick={() => openWorkerSummaryModal("health")} className="rounded-lg border bg-background p-3 text-left transition hover:shadow-md">
            <p className="text-xs text-muted-foreground">직장검진 미검진</p><p className="text-2xl font-bold text-amber-700">{healthSummary.workplace}명</p><p className="text-xs text-muted-foreground">명단을 열어 연락처 확인·복사</p>
          </button>
          <button type="button" onClick={() => openWorkerSummaryModal("health")} className="rounded-lg border bg-background p-3 text-left transition hover:shadow-md">
            <p className="text-xs text-muted-foreground">향정신성/마약검사 미검진</p><p className="text-2xl font-bold text-amber-700">{healthSummary.psychiatric}명</p><p className="text-xs text-muted-foreground">명단을 열어 연락처 확인·복사</p>
          </button>
        </CardContent>
      </Card>


      <div className="space-y-6">
        <section className="space-y-4">
          <StickySearch><Card className="shadow-sm">
            <CardHeader className="pb-3">
              <CardTitle className="text-base">전체 활동지원사 명단 ({filtered.length}명)</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <Input placeholder="이름·연락처 또는 담당 이용자로 검색..." value={search} onChange={(e) => setSearch(e.target.value)} />
              <div className="flex flex-col gap-4 md:flex-row md:items-end">
                <div className="flex-1 space-y-1.5">
                  <Label className="text-[10px] text-muted-foreground uppercase tracking-wider ml-1">상태 필터</Label>
                  <Tabs value={statusFilter} onValueChange={setStatusFilter} className="w-full overflow-x-auto">
                    <TabsList className="min-w-max">
                      <TabsTrigger value="all" className="text-xs">전체 {displayWorkers.length}</TabsTrigger>
                      <TabsTrigger value="근무중" className="text-xs">재직중 {workingCount}</TabsTrigger>
                      <TabsTrigger value="대기" className="text-xs">대기 {waitingCount}</TabsTrigger>
                      <TabsTrigger value="퇴사" className="text-xs">퇴사 {resignedCount}</TabsTrigger>
                    </TabsList>
                  </Tabs>
                </div>
                <div className="flex-1 space-y-1.5">
                  <Label className="text-[10px] text-muted-foreground uppercase tracking-wider ml-1">지원 가능 종류 필터</Label>
                  <Tabs value={supportFilter} onValueChange={setSupportFilter} className="w-full overflow-x-auto">
                    <TabsList className="min-w-max">
                      <TabsTrigger value="all" className="text-xs">전체</TabsTrigger>
                      {SUPPORT_TYPES.filter((t) => t !== "목욕").map(t => (
                        <TabsTrigger key={t} value={t} className="text-xs">{t}</TabsTrigger>
                      ))}
                    </TabsList>
                  </Tabs>
                </div>
              </div>
            </CardContent>
          </Card></StickySearch>

          {filtered.length === 0 ? (
            <Card>
              <CardContent className="py-10 text-center text-sm text-muted-foreground">
                <p>검색된 활동지원사가 없습니다.</p>
                {search.trim() && !workers.some((worker) => worker.name.trim().toLocaleLowerCase() === search.trim().toLocaleLowerCase()) && <Button className="mt-3" onClick={() => { setRegistrationDraftId(crypto.randomUUID()); setForm({ ...emptyWorker, name: search.trim() }); setEditingId(null); setExplicitOks(new Set()); setDialogOpen(true); }}>‘{search.trim()}’ 활동지원사 신규등록</Button>}
              </CardContent>
            </Card>
          ) : (
            <Card className="overflow-hidden">
              <CardContent className="p-0">
                <div className="hidden max-h-[calc(100dvh-310px)] min-h-[360px] max-w-full overflow-auto [scrollbar-gutter:stable] md:block">
                  <table className="w-full min-w-[2400px] border-collapse text-xs" aria-label="전체 활동지원사 목록">
                    <thead className="sticky top-0 z-20 bg-muted/95 text-foreground shadow-sm backdrop-blur">
                      <tr>{["번호", "활동지원사", "상태", "성별", "나이", "연락처", "입사일", "퇴사일", "거주지역", "희망지역", "주소", "경력", "지원가능", "근무가능요일", "근무가능시간", "담당 이용자", "이용자 이력", "이수증번호", "이수일자", "직장검진", "향정신성/마약검사", "최초접수", "운전", "외국인/F4/F5", "작업"].map((label) => <th key={label} className="whitespace-nowrap border-b border-r px-3 py-2 text-left font-semibold last:border-r-0">{label}</th>)}</tr>
                    </thead>
                    <tbody>
                      {filtered.map((w, index) => {
                        const assignedUsers = formatAssignedUsersPreview(w, users);
                        const visa = [w.isForeigner ? "외국인" : "", w.hasF4 ? "F4" : "", w.hasF5 ? "F5" : ""].filter(Boolean).join("/") || "-";
                        const cell = (value: unknown, className = "") => <td className={`whitespace-nowrap border-b border-r px-3 py-2 align-middle last:border-r-0 ${className}`}>{String(value ?? "").trim() || "-"}</td>;
                        return <tr key={w.id} className="cursor-pointer hover:bg-muted/40" onClick={() => openDetail(w as any)}>
                          {cell(index + 1, "text-muted-foreground")}
                          <td className="whitespace-nowrap border-b border-r px-3 py-2 font-semibold text-primary last:border-r-0">{w.name || "미등록"}</td>
                          <td className="border-b border-r px-3 py-2 last:border-r-0"><div className="flex flex-wrap gap-1">{getWorkerStatusBadges(w).map((badge) => <Badge key={badge.label} className={badge.className}>{badge.label}</Badge>)}</div></td>
                          {cell(w.gender)}{cell(`${w.age || 0}세`)}
                          <td className="whitespace-nowrap border-b border-r px-3 py-2 last:border-r-0"><a href={`tel:${w.phone}`} className="inline-flex items-center gap-1 text-primary hover:underline" onClick={(e) => e.stopPropagation()}><PhoneCall className="h-3 w-3" />{w.phone || "미등록"}</a></td>
                          {cell(w.serviceStartDate)}{cell(w.retirementDate || w.resignationDate)}{cell(w.residenceArea)}{cell(w.preferredArea)}{cell(w.address, "max-w-[280px] truncate")}{cell(w.experience)}{cell(joinNonEmpty(w.supportTypes || []))}{cell(w.availableDays)}{cell(w.availableHours)}{cell(assignedUsers, "max-w-[220px] truncate")}{cell(getUserHistoryLabel(w), "max-w-[220px] truncate")}{cell(w.certificateNumber)}{cell(w.certificateDate)}{cell(w.workplaceCheckUnchecked ? "미검진" : w.workplaceCheckDate)}{cell(w.psychiatricCheckUnchecked ? "미검진" : w.psychiatricCheckDate)}{cell(w.receiptDate)}{cell(w.canDrive ? "가능" : "불가")}{cell(visa)}
                          <td className="whitespace-nowrap border-b px-3 py-2 last:border-r-0" onClick={(e) => e.stopPropagation()}><div className="flex items-center gap-2"><button type="button" onClick={() => startEdit(w as any)} className="text-primary hover:text-primary/90" aria-label="수정"><Edit3 className="h-4 w-4" /></button><button type="button" onClick={() => setDeleteTarget(w as any)} className="text-destructive hover:text-destructive/90" aria-label="삭제"><Trash2 className="h-4 w-4" /></button></div></td>
                        </tr>;
                      })}
                    </tbody>
                  </table>
                </div>
                <div className="divide-y md:hidden">{filtered.map((w) => <div key={w.id} className="cursor-pointer space-y-3 p-4 hover:bg-muted/30" onClick={() => openDetail(w as any)}><div className="flex items-start justify-between gap-3"><div><p className="font-semibold text-primary">{w.name || "미등록"}</p><p className="text-xs text-muted-foreground"><span>{w.gender || "-"} · {w.age || 0}세 · </span><a href={`tel:${w.phone}`} className="inline-flex items-center gap-1 text-primary hover:underline" onClick={(event) => event.stopPropagation()}><PhoneCall className="h-3 w-3 shrink-0" />{w.phone || "연락처 미등록"}</a></p></div><div className="flex flex-wrap justify-end gap-1">{getWorkerStatusBadges(w).map((badge) => <Badge key={badge.label} className={badge.className}>{badge.label}</Badge>)}</div></div><div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs"><span>입사일: {w.serviceStartDate || "-"}</span><span>퇴사일: {w.retirementDate || w.resignationDate || "-"}</span><span>지원가능: {joinNonEmpty(w.supportTypes || [])}</span><span>담당 이용자: {formatAssignedUsersPreview(w, users)}</span><span>직장검진: {w.workplaceCheckUnchecked ? "미검진" : w.workplaceCheckDate || "-"}</span><span>마약검사: {w.psychiatricCheckUnchecked ? "미검진" : w.psychiatricCheckDate || "-"}</span></div><div className="flex justify-end gap-2" onClick={(e) => e.stopPropagation()}><Button size="sm" variant="outline" onClick={() => startEdit(w as any)}><Edit3 className="mr-1 h-3 w-3" />수정</Button><Button size="sm" variant="outline" className="text-destructive" onClick={() => setDeleteTarget(w as any)}><Trash2 className="mr-1 h-3 w-3" />삭제</Button></div></div>)}</div>
              </CardContent>
            </Card>
          )}
        </section>

        <aside className="grid gap-4 xl:grid-cols-2">
          <Card className="border-primary/20">
            <CardHeader className="pb-3">
              <CardTitle className="text-base">활동지원사 현황 요약 대시보드</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
                <button type="button" onClick={() => openWorkerSummaryModal("joined")} className="rounded-lg border bg-muted/30 p-3 text-left transition hover:shadow-md cursor-pointer">
                  <p className="text-xs text-muted-foreground">3개월 신규 입사</p>
                  <p className="text-2xl font-bold text-primary">{workerSummary.recentJoined}</p>
                </button>
                <button type="button" onClick={() => openWorkerSummaryModal("resigned")} className="rounded-lg border bg-muted/30 p-3 text-left transition hover:shadow-md cursor-pointer">
                  <p className="text-xs text-muted-foreground">3개월 퇴사</p>
                  <p className="text-2xl font-bold text-destructive">{workerSummary.recentResigned}</p>
                </button>
                <button type="button" onClick={() => openWorkerSummaryModal("working")} className="rounded-lg border bg-muted/30 p-3 text-left transition hover:shadow-md cursor-pointer">
                  <p className="text-xs text-muted-foreground">현재 근무 중</p>
                  <p className="text-2xl font-bold">{workerSummary.working}</p>
                </button>
                <button type="button" onClick={() => openWorkerSummaryModal("waiting")} className="rounded-lg border bg-muted/30 p-3 text-left transition hover:shadow-md cursor-pointer">
                  <p className="text-xs text-muted-foreground">현재 대기</p>
                  <p className="text-2xl font-bold">{workerSummary.waiting}</p>
                </button>
                <button type="button" onClick={() => openWorkerSummaryModal("handover")} className="rounded-lg border bg-muted/30 p-3 text-left transition hover:shadow-md cursor-pointer">
                  <p className="text-xs text-muted-foreground">인계/변경</p>
                  <p className="text-2xl font-bold text-primary">{workerSummary.handoverEvents}</p>
                </button>
                <button type="button" onClick={() => openWorkerSummaryModal("counseling")} className="rounded-lg border bg-muted/30 p-3 text-left transition hover:shadow-md cursor-pointer">
                  <p className="text-xs text-muted-foreground">상담/보고</p>
                  <p className="text-2xl font-bold">{workerSummary.counselingIssues}</p>
                </button>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">{summaryModal?.title || "선택된 현황 상세 명단"}</CardTitle>
            </CardHeader>
            <CardContent>
              {!summaryModal ? (
                <p className="py-8 text-center text-sm text-muted-foreground">상단 현황 카드를 선택하면 조건별 명단이 표시됩니다.</p>
              ) : summaryModal.rows.length === 0 ? (
                <p className="py-8 text-center text-sm text-muted-foreground">해당 조건에 해당하는 대상자가 없습니다.</p>
              ) : (
                <div className="space-y-3">
                  {isHealthSummary && (
                    <div className="grid gap-3 lg:grid-cols-2">
                      {(["workplace", "psychiatric"] as HealthCheckKind[]).map((kind) => {
                        const rows = getHealthCopyRows(kind);
                        const label = kind === "workplace" ? "직장검진" : "향정신성/마약검사";
                        return <div key={kind} className="space-y-2 rounded-md border bg-muted/20 p-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="text-sm font-semibold">{label} 미검진자 <Badge variant="secondary">{rows.length}명</Badge></p>
                            <Button size="sm" variant="outline" disabled={!rows.length} onClick={() => void copyHealthCheckRows(kind)}>{label} 명단 복사</Button>
                          </div>
                          <div className="max-h-64 overflow-auto rounded border bg-background">
                            <table className="w-full border-collapse text-xs">
                              <thead className="sticky top-0 bg-muted"><tr><th className="border p-2 text-left">이름</th><th className="border p-2 text-left">연락처</th></tr></thead>
                              <tbody>{rows.length ? rows.map((row) => <tr key={`${kind}-${row.workerId}`} className="cursor-pointer hover:bg-muted/40" onClick={() => openSummaryWorker(row.workerId)}><td className="border p-2 font-medium">{row.name}</td><td className="border p-2">{row.phone || "미등록"}</td></tr>) : <tr><td colSpan={2} className="p-5 text-center text-muted-foreground">해당 미검진자가 없습니다.</td></tr>}</tbody>
                            </table>
                          </div>
                        </div>;
                      })}
                    </div>
                  )}
                  <div className="max-h-[520px] overflow-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b text-left text-muted-foreground">
                        <th className="py-2 pr-3">이름</th>
                        <th className="py-2 pr-3">주요 일자</th>
                        <th className="py-2 pr-3">상태</th>
                        <th className="py-2 pr-3">비고/사유</th>
                        <th className="py-2 text-right">바로가기</th>
                      </tr>
                    </thead>
                    <tbody>
                      {summaryModal.rows.map((row) => (
                        <tr key={row.id} className="border-b hover:bg-muted/40 cursor-pointer" onClick={() => openSummaryWorker(row.workerId)}>
                          <td className="py-2 pr-3 font-medium">{row.name}</td>
                          <td className="py-2 pr-3 whitespace-nowrap">{row.date || "미등록"}</td>
                          <td className="py-2 pr-3"><Badge variant={row.status.includes("퇴사") ? "destructive" : row.status.includes("대기") ? "secondary" : "default"}>{row.status}</Badge></td>
                          <td className="py-2 pr-3 max-w-[260px] truncate">{row.note || "-"}</td>
                          <td className="py-2 text-right"><Button size="sm" variant="outline" onClick={(e) => { e.stopPropagation(); openSummaryWorker(row.workerId); }}>상세</Button></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </aside>
      </div>
      <AlertDialog open={!!deleteTarget} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>정말 삭제하시겠습니까?</AlertDialogTitle>
            <AlertDialogDescription>
              정말 이 기록(또는 인원)을 삭제하시겠습니까? 연결된 매칭 이력도 함께 정리됩니다.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>취소</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete} className="bg-destructive text-destructive-foreground">삭제</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={!!cascadeTarget} onOpenChange={(open) => !open && setCascadeTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>담당 이용자 상태도 변경할까요?</AlertDialogTitle>
            <AlertDialogDescription>
              {cascadeTarget?.workerName} 활동지원사가 퇴사로 변경되었습니다. 담당하던 이용자
              ({cascadeTarget?.users.map((u) => u.name).join(", ")})를 어떻게 처리할까요?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="space-y-3">
            <div className="space-y-2">
              <Label>처리 방법</Label>
              <Select value={cascadeAction} onValueChange={(v) => setCascadeAction(v as typeof cascadeAction)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="유지">그대로 유지</SelectItem>
                  <SelectItem value="대기">대기로 변경</SelectItem>
                  <SelectItem value="계약해지">계약해지로 변경</SelectItem>
                  <SelectItem value="인계인수">인계인수서 작성</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {cascadeAction === "계약해지" && (
              <div className="space-y-2">
                <Label>계약 해지일</Label>
                <Input type="date" value={cascadeDate} onChange={(e) => setCascadeDate(e.target.value)} />
              </div>
            )}
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setCascadeTarget(null)}>나중에</AlertDialogCancel>
            <AlertDialogAction onClick={applyCascade}>적용</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={!!handoverGate} onOpenChange={(open) => !open && setHandoverGate(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>인계·인수서 작성이 필요합니다</AlertDialogTitle>
            <AlertDialogDescription>
              {handoverGate?.workerName} 활동지원사의 담당 이용자({handoverGate?.prevUserNames})를 다른
              이용자로 변경하려고 합니다. 인계·인수서를 먼저 작성해야 담당 변경이 저장됩니다.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setHandoverGate(null)}>취소</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (!handoverGate) return;
                const params = new URLSearchParams({
                  userId: handoverGate.prevUserId,
                  prevWorkerId: handoverGate.workerId,
                });
                setHandoverGate(null);
                setDialogOpen(false);
                navigate(`/handovers?${params.toString()}`);
              }}
            >
              인계·인수서 작성으로 이동
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>



      <AlertDialog open={!!workerTransitionTarget} onOpenChange={(open) => !open && setWorkerTransitionTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>퇴사/대기 전환</AlertDialogTitle>
            <AlertDialogDescription>
              담당 이용자가 있으면 먼저 인계인수서 또는 종결승인서를 저장해야 배정과 서비스 이력이 안전하게 종료됩니다.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="space-y-3">
            <div><Label>전환 기준일</Label><Input type="date" value={workerTransitionDate} onChange={(event) => setWorkerTransitionDate(event.target.value)} /></div>
            {(workerTransitionTarget?.assignedUserIds || []).length > 0 ? (
              <div className="space-y-2 rounded-lg border border-orange-200 bg-orange-50 p-3">
                <p className="text-sm font-medium text-orange-800">담당 이용자 문서를 먼저 작성해 주세요.</p>
                {(workerTransitionTarget?.assignedUserIds || []).map((userId) => {
                  const user = users.find((item) => item.id === userId);
                  if (!user) return null;
                  return <div key={userId} className="flex flex-wrap items-center justify-between gap-2 rounded bg-white p-2">
                    <span className="text-sm">{user.name}</span>
                    <div className="flex gap-2">
                      <Button size="sm" variant="outline" onClick={() => { setWorkerTransitionTarget(null); setDetailTarget(null); navigate("/handovers?userId=" + encodeURIComponent(userId) + "&prevWorkerId=" + encodeURIComponent(workerTransitionTarget?.id || "")); }}>인계인수서 작성</Button>
                      <Button size="sm" variant="outline" onClick={() => { setWorkerTransitionTarget(null); setDetailTarget(null); navigate("/terminations?userId=" + encodeURIComponent(userId) + "&action=termination&endDate=" + encodeURIComponent(workerTransitionDate)); }}>종결승인서 작성</Button>
                    </div>
                  </div>;
                })}
              </div>
            ) : (
              <div className="grid gap-2">
                <Button variant="outline" className="border-orange-300 text-orange-700" onClick={async () => {
                  if (!workerTransitionTarget) return;
                  const rehire = isWorkerRetired(workerTransitionTarget, workerTransitionDate);
                  const nextStartDate = rehire ? workerTransitionDate : workerTransitionTarget.serviceStartDate;
                  const nextWorker = { ...workerTransitionTarget, contractStatus: "대기" as const, serviceStartDate: nextStartDate, retirementDate: "", resignationDate: "" };
                  await update(workerTransitionTarget.id, {
                    contractStatus: "대기",
                    waitingForMatch: true,
                    serviceStartDate: nextStartDate,
                    serviceEndDate: workerTransitionDate,
                    retirementDate: "",
                    resignationDate: "",
                    employmentHistory: ensureOpenEmploymentHistory(nextWorker),
                  });
                  setWorkerTransitionTarget(null);
                  toast({ title: rehire ? "재입사 후 대기 상태로 전환했습니다." : "재직중 + 대기 상태로 전환했습니다." });
                }}>{workerTransitionTarget && isWorkerRetired(workerTransitionTarget, workerTransitionDate) ? "재입사 후 대기 전환" : "매칭 필요 대기상태 전환"}</Button>
                <Button variant="destructive" onClick={async () => {
                  if (!workerTransitionTarget) return;
                  await update(workerTransitionTarget.id, { contractStatus: "퇴사", waitingForMatch: false, serviceEndDate: workerTransitionDate, retirementDate: workerTransitionDate, resignationDate: workerTransitionDate, employmentHistory: appendEmploymentTransition(workerTransitionTarget, workerTransitionDate) });
                  setWorkerTransitionTarget(null);
                  toast({ title: "퇴사 처리를 완료했습니다." });
                }}>퇴사 처리</Button>
              </div>
            )}
          </div>
          <AlertDialogFooter><AlertDialogCancel>닫기</AlertDialogCancel></AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <Dialog open={!!detailTarget} onOpenChange={(open) => !open && setDetailTarget(null)}>
        <MobileDetailDialogContent onPointerDownOutside={(event) => event.preventDefault()}>
          <MobileDetailDialogHeader>
            <DialogTitle>{detailTarget ? `${detailTarget.name} 상세 정보` : "활동지원사 상세"}</DialogTitle>
          </MobileDetailDialogHeader>
          {detailTarget && (
            <>
              <MobileDetailDialogBody>
                <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/20 p-3">
                <div className="flex flex-wrap gap-1">
                  {getWorkerStatusBadges(detailTarget).map((badge) => <Badge key={badge.label} className={badge.className}>{badge.label}</Badge>)}
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="outline"
                    onClick={async () => {
                      if (!confirm("현재 이름·연락처·주소를 연결된 이용자와 모든 이력 문서에 다시 동기화하시겠습니까?")) return;
                      try {
                        const updatedCount = await cascadeWorkerProfile(detailTarget.id, {
                          name: detailTarget.name,
                          phone: detailTarget.phone,
                          address: detailTarget.address,
                        });
                        toast({ title: "연관 정보 동기화 완료", description: `${updatedCount}개 연결 데이터에 현재 정보를 반영했습니다.` });
                      } catch (error) {
                        console.error("Worker profile repair failed:", error);
                        toast({ title: "연관 정보 동기화 실패", description: "네트워크 연결을 확인한 뒤 다시 시도해주세요.", variant: "destructive" });
                      }
                    }}
                  >
                    연관 정보 다시 동기화
                  </Button>
                  <Button variant="outline" onClick={() => { setWorkerTransitionDate(new Date().toISOString().slice(0, 10)); setWorkerTransitionTarget(detailTarget); }}>퇴사/대기 전환</Button>
                </div>
              </div>
              <div className="bg-muted/30 rounded-lg p-4 space-y-3">
                <span className="text-sm font-bold text-primary block border-b pb-1 mb-2">업무별 가능/거부 현황</span>
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
                  {WORKER_REJECTION_TYPES.map((type) => {
                    const isRejected = detailTarget.rejectionTypes?.includes(type);
                    return (
                      <div key={type} className={`flex items-center justify-between px-2 py-1.5 rounded border ${isRejected ? 'bg-red-50/50 border-red-100' : 'bg-green-50/50 border-green-100'}`}>
                        <span className="text-[11px] font-medium">{type.replace("거부", "")}</span>
                        <Badge variant={isRejected ? "destructive" : "default"} className={`text-[9px] h-4 px-1 ${!isRejected && 'bg-green-600'}`}>
                          {isRejected ? "거부" : "가능"}
                        </Badge>
                      </div>
                    );
                  })}
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <p className="text-sm text-muted-foreground">이름</p>
                  <p className="font-medium">{detailTarget.name}</p>
                </div>
                <div className="space-y-2">
                  <p className="text-sm text-muted-foreground">최초 접수일</p>
                  <p className="font-medium">{detailTarget.receiptDate || "미등록"}</p>
                </div>
                <div className="space-y-2">
                  <p className="text-sm text-muted-foreground">재직/서비스 상태</p>
                  <p className="font-medium">{detailTarget.employedElsewhere ? "타기관 취업 · 검색/매칭 제외" : getWorkerStatusBadges(detailTarget).map((badge) => badge.label).join(" + ")}</p>
                </div>
                <div className="space-y-2">
                  <p className="text-sm text-muted-foreground">담당 이용자</p>
                  <p className="font-medium">{formatUserList(detailTarget) || "없음"}</p>
                </div>
              </div>
              <Card>
                <CardHeader>
                  <CardTitle className="text-sm font-semibold">입력 정보 상세</CardTitle>
                </CardHeader>
                <CardContent className="space-y-5">
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                    <div><p className="text-sm text-muted-foreground">성별 / 나이</p><p className="font-medium">{joinNonEmpty([detailTarget.gender, detailTarget.age ? `${detailTarget.age}세` : ""])}</p></div>
                    <div><p className="text-sm text-muted-foreground">연락처</p><p className="font-medium">{detailTarget.phone || "미등록"}</p></div>
                    <div><p className="text-sm text-muted-foreground">경력</p><p className="font-medium">{detailTarget.experience || "미등록"}</p></div>
                    <div><p className="text-sm text-muted-foreground">거주지역</p><p className="font-medium">{detailTarget.residenceArea || "미등록"}</p></div>
                    <div><p className="text-sm text-muted-foreground">희망지역</p><p className="font-medium">{detailTarget.preferredArea || "미등록"}</p></div>
                    <div><p className="text-sm text-muted-foreground">지원 가능 종류</p><p className="font-medium">{joinNonEmpty(detailTarget.supportTypes || [])}</p></div>
                    <div className="md:col-span-2"><p className="text-sm text-muted-foreground">주소</p><p className="font-medium">{detailTarget.address || "미등록"}</p></div>
                    <div><p className="text-sm text-muted-foreground">운전 / 동물알러지</p><p className="font-medium">운전 {yesNo(detailTarget.canDrive)} · 동물알러지 {yesNo(detailTarget.animalAllergy)}</p></div>
                    <div><p className="text-sm text-muted-foreground">외국인 / 체류</p><p className="font-medium">{joinNonEmpty([detailTarget.isForeigner ? "외국인" : "", detailTarget.hasF4 ? "F4" : "", detailTarget.hasF5 ? "F5" : ""])}</p></div>
                    <div><p className="text-sm text-muted-foreground">자격증</p><p className="font-medium">{joinNonEmpty(detailTarget.certificates || [])}</p></div>
                    <div><p className="text-sm text-muted-foreground">이수증번호</p><p className="font-medium">{detailTarget.certificateNumber || "미등록"}</p></div>
                    <div><p className="text-sm text-muted-foreground">이수일자</p><p className="font-medium">{detailTarget.certificateDate || "미등록"}</p></div>
                    <div><p className="text-sm text-muted-foreground">근무 시작 / 퇴사일</p><p className="font-medium">{joinNonEmpty([detailTarget.serviceStartDate, detailTarget.retirementDate || detailTarget.resignationDate])}</p></div>
                    <div><p className="text-sm text-muted-foreground">향정신성/마약검사</p><p className="font-medium">{formatExamStatus(detailTarget.psychiatricCheckDate, detailTarget.psychiatricCheckUnchecked)}</p></div>
                    <div><p className="text-sm text-muted-foreground">직장검진</p><p className="font-medium">{formatExamStatus(detailTarget.workplaceCheckDate, detailTarget.workplaceCheckUnchecked)}</p></div>
                  </div>
                  <div>
                    {usersLoading ? <p className="text-sm text-muted-foreground">활동시간을 불러오는 중입니다.</p> : usersError ? <p className="text-sm text-destructive">이용자 정보를 불러오지 못했습니다.</p> : <WorkerScheduleOverview worker={detailTarget} users={users} />}
                    {getWorkerServiceSchedules(detailTarget, users).length > 0 && <details className="mt-3"><summary className="cursor-pointer text-sm text-muted-foreground">지원사가 희망한 시간 별도로 보기</summary><div className="mt-2"><WeeklySchedulePicker value={detailTarget.weeklySchedule} onChange={() => undefined} readOnly /></div></details>}
                  </div>
                  <div>
                    <p className="text-sm text-muted-foreground">특이사항</p>
                    <p className="whitespace-pre-wrap rounded-md bg-muted/30 p-3 text-sm">{detailTarget.notes || "미등록"}</p>
                  </div>
                </CardContent>
              </Card>
              <Card>
                <CardHeader><CardTitle className="text-sm font-semibold">이용자별 실제 서비스 제공시간</CardTitle></CardHeader>
                <CardContent className="space-y-3">
                  <p className="text-xs text-muted-foreground">이용자에게 등록한 지원사별 시간이 표시됩니다. 희망 활동 시간과 구분됩니다.</p>
                  {usersLoading ? <p className="text-sm text-muted-foreground">이용자 정보를 불러오는 중입니다.</p>
                    : usersError ? <p className="text-sm text-destructive">이용자 정보를 불러오지 못했습니다. 다시 확인해주세요.</p>
                    : (() => {
                      const schedules = getWorkerServiceSchedules(detailTarget, users);
                      return schedules.length === 0 ? <p className="text-sm text-muted-foreground">현재 배정된 이용자가 없습니다.</p> : schedules.map((item) => (
                        <div key={item.userId} className="rounded-md border bg-muted/20 p-3">
                          <p className="font-medium">{item.name}</p>
                          {!item.linked ? <p className="mt-1 text-sm text-destructive">이용자와 활동지원사의 배정 정보가 일치하는지 확인해주세요.</p> : <>
                            {item.source === "legacy" && <p className="mt-1 text-xs text-muted-foreground">기존 이용자 시간표 (지원사별 시간 미등록)</p>}
                            <p className="mt-1 text-sm text-muted-foreground">{formatScheduleSummary(item.schedule)}</p>
                            {item.schedule && item.schedule.length > 0 && <details className="mt-2"><summary className="cursor-pointer text-sm">시간표 보기</summary><div className="mt-2"><WeeklySchedulePicker value={item.schedule} onChange={() => undefined} readOnly /></div></details>}
                          </>}
                        </div>
                      ));
                    })()}
                </CardContent>
              </Card>
              <Card>
                <CardHeader><CardTitle className="text-sm font-semibold">입퇴사 이력 (History)</CardTitle></CardHeader>
                <CardContent className="space-y-2">
                  <AddHistoricalPeriod key={detailTarget.id} id={detailTarget.id} kind="worker" onSaved={(patch) => setDetailTarget((current) => current?.id === detailTarget.id ? { ...current, ...patch } as Worker & { id: string } : current)} />
                  {formatPeriodHistory(
                    ensureOpenEmploymentHistory(detailTarget).length > 0
                      ? ensureOpenEmploymentHistory(detailTarget)
                      : [{ startDate: detailTarget.serviceStartDate || detailTarget.receiptDate, endDate: detailTarget.retirementDate || detailTarget.resignationDate || null, status: effectiveWorkerStatus(detailTarget), reason: effectiveWorkerStatus(detailTarget) === "퇴사" ? "퇴사" : "" }],
                    "재직중",
                  ).map((line) => <p key={line} className="rounded-md border-l-4 border-blue-500 bg-muted/30 px-3 py-2 text-sm">{line}</p>)}
                </CardContent>
              </Card>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <Card>
                  <CardHeader>
                    <CardTitle className="text-sm font-semibold">📝 상담 이력 ({selectedCounselingLogs.length}건)</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    {selectedCounselingLogs.length === 0 ? (
                      <p className="text-sm text-muted-foreground">기록된 상담 이력이 없습니다.</p>
                    ) : (
                      selectedCounselingLogs.map((record) => (
                        <div key={record.id || `${record.date}-${record.counselorName}`} className="border rounded-lg p-3 hover:bg-muted cursor-pointer" onClick={() => setExpandedCounselId(expandedCounselId === record.id ? null : record.id)}>
                          <div className="flex justify-between items-start gap-3">
                            <div>
                              <p className="font-semibold">{record.date} · {record.category}</p>
                              <p className="text-sm text-muted-foreground">{record.counselorName || "상담사 미등록"}</p>
                            </div>
                            <span className="text-xs text-muted-foreground">{expandedCounselId === record.id ? "접기" : "펼치기"}</span>
                          </div>
                          {expandedCounselId === record.id && (
                            <div className="mt-3 text-sm whitespace-pre-wrap">{record.content}</div>
                          )}
                        </div>
                      ))
                    )}
                  </CardContent>
                </Card>

                                <Card>
                  <CardHeader className="flex flex-row items-center justify-between space-y-0">
                    <CardTitle className="text-sm font-semibold">📋 매칭 이력 ({selectedMatchingLogs.length}건)</CardTitle>
                    <Button size="sm" variant="outline" onClick={() => {
                      setMatchHistoryForm({type: "매칭", userId: "", userName: "", userPhone: "", workerId: detailTarget?.id || "", date: new Date().toISOString().slice(0,10), endDate: "", attemptDate: new Date().toISOString().slice(0,10), attemptResult: "", failureReason: "기타", notes: ""});
                      setEditingMatchHistoryId(null);
                      setNewlyCreatedUser(null);
                      setNewUserMode(false);
                      setMatchHistoryDialogOpen(true);
                    }}>＋ 기록 추가</Button>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <AddHistoricalMatch key={detailTarget.id} workerId={detailTarget.id} users={users} workers={workers} />
                    {selectedMatchingLogs.length === 0 ? (
                      <p className="text-sm text-muted-foreground">기록된 매칭 이력이 없습니다.</p>
                    ) : (
                      selectedMatchingLogs.map((match) => (
                        <div key={match.id || [match.date, match.userId].join("-")} className="border rounded-lg p-3 hover:bg-muted">
                          <div className="flex justify-between items-start gap-3">
                            <div className="cursor-pointer flex-1" onClick={() => setExpandedMatchId(expandedMatchId === match.id ? null : match.id)}>
                              <p className="font-semibold">{match.date}{match.endDate ? ` ~ ${match.endDate}` : ""} · {match.type}</p>
                              <p className="text-sm text-muted-foreground">{match.userName} · {match.userPhone}</p>
                            </div>
                            <div className="flex gap-1">
                              <Button size="sm" variant="ghost" onClick={(e) => { e.stopPropagation(); setMatchHistoryForm({type: match.type, userId: match.userId, userName: match.userName, userPhone: match.userPhone, workerId: match.workerId, date: match.date, endDate: match.endDate || "", attemptDate: match.attemptDate || match.date, attemptResult: match.attemptResult || match.notes || "", failureReason: match.failureReason || "기타", notes: match.notes || ""}); setEditingMatchHistoryId(match.id || null); setMatchHistoryDialogOpen(true); }}>✏️</Button>
                              {match.id && <Button size="sm" variant="ghost" onClick={async (e) => { e.stopPropagation(); if (match.endDate) { toast({ title: "종료된 매칭은 이용자 상세에서 취소해주세요", description: "활동지원사별 서비스 기간의 매칭 등록 취소를 사용하면 현재 배정을 보존합니다.", variant: "destructive" }); return; } if (!confirm("정말 이 기록(또는 인원)을 삭제하시겠습니까? 연결된 매칭 이력도 함께 정리됩니다.")) return; await deleteMatchingHistoryAndSync({ ...match, id: match.id }); toast({ title: "매칭 이력 삭제 및 배정 정보 동기화 완료" }); }}>삭제</Button>}
                            </div>
                          </div>
                          {expandedMatchId === match.id && (
                            <div className="mt-3 text-sm whitespace-pre-wrap">{match.attemptResult || match.notes || "상세 없음"}</div>
                          )}
                        </div>
                      ))
                    )}
                  </CardContent>
                </Card>
              </div>

                </div>
              </MobileDetailDialogBody>
              <MobileDetailDialogFooter>
                <Button variant="destructive" onClick={() => { if (detailTarget) { setDeleteTarget(detailTarget); setDetailTarget(null); } }}>삭제</Button>
                <Button variant="outline" onClick={() => detailTarget && startEdit(detailTarget)}>수정</Button>
                <Button onClick={() => setDetailTarget(null)}>닫기</Button>
              </MobileDetailDialogFooter>
            </>
          )}
        </MobileDetailDialogContent>
      </Dialog>
      
            {/* 매칭 히스토리 추가/수정 다이얼로그 */}
            <Dialog open={matchHistoryDialogOpen} onOpenChange={setMatchHistoryDialogOpen}>
              <DialogContent className="max-w-3xl w-[95vw]" onPointerDownOutside={(event) => event.preventDefault()}>
                <DialogHeader>
                  <DialogTitle>{editingMatchHistoryId ? "매칭 이력 수정" : "매칭 이력 추가"}</DialogTitle>
                </DialogHeader>
                <div className="space-y-3">
                  <div>
                    <label className="text-sm font-medium">구분</label>
                    <Select value={matchHistoryForm?.type || "매칭"} onValueChange={(v) => matchHistoryForm && setMatchHistoryForm({...matchHistoryForm, type: v})}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="매칭">매칭 (배정)</SelectItem>
                        <SelectItem value="해제">해제</SelectItem>
                        <SelectItem value="시도">시도 (진행중)</SelectItem>
                        <SelectItem value="실패">실패 (거부/불일치)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <label className="text-sm font-medium">이용자</label>
                    <SearchableNameSelect label="매칭 이력 이용자" value={matchHistoryForm?.userId || ""} onValueChange={(v) => {
                      if (!matchHistoryForm) return;
                      const u = users.find(x => x.id === v);
                      setNewUserMode(false);
                      setNewlyCreatedUser(null);
                      setMatchHistoryForm({...matchHistoryForm, userId: v, userName: u?.name || "", userPhone: u?.phone || ""});
                    }} options={users.map((u) => ({ id: u.id, name: u.name, detail: u.phone || "연락처 없음" }))} />
                    {!editingMatchHistoryId && <Button type="button" size="sm" variant="outline" className="mt-2" onClick={() => setNewUserMode((current) => !current)}>
                      {newUserMode ? "기존 이용자 선택" : "+ 신규 이용자 등록"}
                    </Button>}
                    {newUserMode && (
                      <div className="mt-3 space-y-3 rounded-md border border-primary/30 bg-primary/5 p-3">
                        <p className="text-sm font-semibold">새 이용자 등록 후 매칭 계속하기</p>
                        <p className="text-xs text-muted-foreground">이름과 연락처를 등록하면 현재 매칭이력 입력창에서 바로 선택됩니다.</p>
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                          <div><Label>이용자명 *</Label><Input value={newUserDraft.name} onChange={(e) => setNewUserDraft((current) => ({ ...current, name: e.target.value }))} placeholder="이용자 이름" /></div>
                          <div><Label>연락처</Label><Input value={newUserDraft.phone} onChange={(e) => setNewUserDraft((current) => ({ ...current, phone: e.target.value }))} placeholder="010-0000-0000" /></div>
                          <div><Label>서비스 시작일</Label><Input type="date" value={newUserDraft.serviceStartDate} onChange={(e) => setNewUserDraft((current) => ({ ...current, serviceStartDate: e.target.value }))} /></div>
                        </div>
                        <Button type="button" size="sm" disabled={!newUserDraft.name.trim()} onClick={async () => {
                          const name = newUserDraft.name.trim();
                          const phone = newUserDraft.phone.trim();
                          const duplicate = users.find((user) => user.name.trim() === name && phone && user.phone.trim() === phone);
                          if (duplicate?.id) {
                            setMatchHistoryForm((current) => current ? { ...current, userId: duplicate.id, userName: duplicate.name, userPhone: duplicate.phone } : current);
                            setNewlyCreatedUser(null);
                            setNewUserMode(false);
                            toast({ title: "기존 이용자를 선택했습니다", description: "매칭 정보를 이어서 저장해주세요." });
                            return;
                          }
                          if (!matchHistoryForm || !detailTarget?.id) return;
                          try {
                            const payload = {
                              name,
                              age: 0,
                              gender: "",
                              txtUSex: "",
                              phone,
                              isOwnPhone: true,
                              disabilityType: "",
                              voucherTier: 0,
                              voucherHours: 0,
                              additionalHours: 0,
                              provinceAdditionalHours: 0,
                              cityAdditionalHours: 0,
                              requiredDays: "",
                              requiredHours: "",
                              weeklySchedule: [],
                              assignmentSchedules: {},
                              supportTypes: [],
                              environmentTags: [],
                              familyMembers: "",
                              address: "",
                              hasPet: false,
                              livingWith: "",
                              movementNote: "",
                              houseworkNote: "",
                              needsVehicle: false,
                              usesDiaper: false,
                              preferredWorkerTraits: "",
                              notes: "",
                              contractStatus: "대기" as const,
                              serviceStartDate: newUserDraft.serviceStartDate,
                              resignationDate: "",
                              guardianName: "",
                              guardianRelation: "",
                              guardianPhone: "",
                              terminationReason: "",
                              txtUMemostop: "",
                              assignedHelperIds: [],
                              assigned_workers: [],
                              assignedHelperNames: [],
                              assignedHelperPhones: [],
                              receiptDate: newUserDraft.serviceStartDate,
                              matchingHistory: [],
                            } satisfies Omit<ServiceUser, "id" | "createdAt" | "updatedAt">;
                            const created = await addUser(payload);
                            setNewlyCreatedUser({ ...payload, id: created.id });
                            setMatchHistoryForm((current) => current ? { ...current, userId: created.id, userName: name, userPhone: phone } : current);
                            setNewUserMode(false);
                            setNewUserDraft({ name: "", phone: "", serviceStartDate: new Date().toISOString().slice(0, 10) });
                            toast({ title: "이용자 신규등록 완료", description: "매칭 시작일과 비고를 확인한 뒤 저장해주세요." });
                          } catch (error) {
                            toast({ title: "이용자 신규등록 실패", description: error instanceof Error ? error.message : "다시 시도해주세요.", variant: "destructive" });
                          }
                        }}>등록 후 매칭 계속하기</Button>
                      </div>
                    )}
                  </div>
                  {matchHistoryForm?.type === "시도" || matchHistoryForm?.type === "실패" ? (
                    <div className="space-y-3 rounded-md border p-3">
                      <div>
                        <label className="text-sm font-medium">매칭시도일</label>
                        <Input type="date" value={matchHistoryForm.attemptDate} onChange={(e) => setMatchHistoryForm({...matchHistoryForm, attemptDate: e.target.value})} />
                      </div>
                      {matchHistoryForm.type === "실패" && (
                        <div>
                          <label className="text-sm font-medium">매칭 실패 원인</label>
                          <Select value={matchHistoryForm.failureReason} onValueChange={(failureReason) => setMatchHistoryForm({ ...matchHistoryForm, failureReason })}>
                            <SelectTrigger><SelectValue /></SelectTrigger>
                            <SelectContent>{MATCHING_FAILURE_REASONS.map((reason) => <SelectItem key={reason} value={reason}>{reason}</SelectItem>)}</SelectContent>
                          </Select>
                          <p className="mt-1 text-xs text-muted-foreground">저장하면 해당 조합의 거부점수에 {MATCHING_FAILURE_SCORE_DELTA}점이 누적되어 다음 추천점수에서 차감됩니다.</p>
                        </div>
                      )}
                      <div>
                        <label className="text-sm font-medium">매칭시도의 결과</label>
                        <Textarea placeholder="연락 결과, 거절 사유, 다음 조치 등을 입력" value={matchHistoryForm.attemptResult} onChange={(e) => setMatchHistoryForm({...matchHistoryForm, attemptResult: e.target.value})} />
                      </div>
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-2">
                      <div><label className="text-sm font-medium">시작일</label><Input type="date" value={matchHistoryForm?.date || ""} onChange={(e) => matchHistoryForm && setMatchHistoryForm({...matchHistoryForm, date: e.target.value})} /></div>
                      <div><label className="text-sm font-medium">종료일</label><Input type="date" value={matchHistoryForm?.endDate || ""} onChange={(e) => matchHistoryForm && setMatchHistoryForm({...matchHistoryForm, endDate: e.target.value, type: e.target.value ? "해제" : matchHistoryForm.type})} /></div>
                    </div>
                  )}
                  <div>
                    <label className="text-sm font-medium">비고</label>
                    <Input placeholder="비고 입력" value={matchHistoryForm?.notes || ""} onChange={(e) => matchHistoryForm && setMatchHistoryForm({...matchHistoryForm, notes: e.target.value})} />
                  </div>
                </div>
                <div className="flex justify-end gap-2">
                  <Button variant="outline" onClick={() => setMatchHistoryDialogOpen(false)}>취소</Button>
                  <Button disabled={!matchHistoryForm?.userId || ((matchHistoryForm?.type === "시도" || matchHistoryForm?.type === "실패") ? !matchHistoryForm?.attemptDate || !matchHistoryForm?.attemptResult.trim() : !matchHistoryForm?.date)} onClick={async () => {
                    if (!matchHistoryForm || !detailTarget) return;
                    const selectedUser = users.find((user) => user.id === matchHistoryForm.userId) || newlyCreatedUser;
                    if (!selectedUser?.id) return;
                    const isAttempt = matchHistoryForm.type === "시도" || matchHistoryForm.type === "실패";
                    const previousLog = editingMatchHistoryId ? matchingLogs.find((record) => record.id === editingMatchHistoryId) : undefined;
                    if (previousLog && (previousLog.endDate || previousLog.type === "해제")) {
                      toast({ title: "종료된 매칭 기간은 이용자 상세에서 수정해주세요", description: "이용자의 활동지원사별 서비스 기간에서 수정하면 현재 배정을 보호합니다.", variant: "destructive" });
                      return;
                    }
                    if (!isAttempt && matchHistoryForm.endDate && matchHistoryForm.endDate < matchHistoryForm.date) {
                      toast({ title: "서비스 종료일을 확인해주세요", description: "종료일은 시작일보다 빠를 수 없습니다.", variant: "destructive" });
                      return;
                    }
                    const isEnded = !isAttempt && (!!matchHistoryForm.endDate || matchHistoryForm.type === "해제");
                    if (!editingMatchHistoryId && isEnded && (matchHistoryForm.endDate || matchHistoryForm.date) < new Date().toLocaleDateString("sv-SE")) {
                      toast({ title: "과거 매칭은 별도로 추가해주세요", description: "매칭 이력의 '과거 매칭 이력 추가'를 사용하면 현재 배정과 시간표가 유지됩니다.", variant: "destructive" });
                      return;
                    }
                    let rehirePatch: Partial<Worker> = {};
                    let recontractPatch: Partial<ServiceUser> = {};
                    if (!isAttempt && !isEnded && isWorkerRetired(detailTarget)) {
                      if (!window.confirm(`${matchHistoryForm.date}부터 활동지원사를 재입사 처리하시겠습니까? 기존 퇴사 이력은 보존됩니다.`)) return;
                      try { rehirePatch = prepareWorkerRehire(detailTarget, matchHistoryForm.date); }
                      catch (error) { toast({ title: "재입사 날짜를 확인해주세요", description: error instanceof Error ? error.message : "근무 이력을 확인해주세요.", variant: "destructive" }); return; }
                    }
                    if (!isAttempt && !isEnded && selectedUser.contractStatus === "계약해지") {
                      if (!window.confirm(`${selectedUser.name} 이용자를 ${matchHistoryForm.date}부터 재계약하시겠습니까? 기존 계약 종료 이력은 보존됩니다.`)) return;
                      try { recontractPatch = prepareUserRecontract(selectedUser, matchHistoryForm.date); }
                      catch (error) { toast({ title: "재계약 날짜를 확인해주세요", description: error instanceof Error ? error.message : "계약 이력을 확인해주세요.", variant: "destructive" }); return; }
                    }
                    const otherActiveHelperIds = (selectedUser.assignedHelperIds || []).filter((id) => id !== detailTarget.id);
                    if (!isAttempt && !isEnded && otherActiveHelperIds.length > 0) {
                      toast({
                        title: "1:다 매칭은 이용자 화면에서 등록해주세요",
                        description: "지원사별 서비스 시간을 입력하고 중복 검사를 통과해야 저장할 수 있습니다.",
                        variant: "destructive",
                      });
                      return;
                    }
                    const eventDate = isAttempt ? matchHistoryForm.attemptDate : matchHistoryForm.date;
                    const payload: Partial<MatchingHistoryRecord> = {
                      type: isEnded ? "해제" : matchHistoryForm.type as MatchingHistoryRecord["type"],
                      userId: selectedUser.id,
                      userName: selectedUser.name || "",
                      userPhone: selectedUser.phone || "",
                      workerId: detailTarget.id,
                      workerName: detailTarget.name,
                      workerPhone: detailTarget.phone,
                      date: eventDate,
                      endDate: isAttempt ? undefined : matchHistoryForm.endDate || undefined,
                      attemptDate: isAttempt ? matchHistoryForm.attemptDate : undefined,
                      attemptResult: isAttempt ? matchHistoryForm.attemptResult : undefined,
                      status: matchHistoryForm.type === "실패" ? "매칭 실패" : matchHistoryForm.type === "시도" ? "매칭 시도중" : isEnded ? undefined : "매칭 완료",
                      failureReason: matchHistoryForm.type === "실패" ? matchHistoryForm.failureReason : undefined,
                      rejectionScoreDelta: matchHistoryForm.type === "실패" ? MATCHING_FAILURE_SCORE_DELTA : undefined,
                      notes: matchHistoryForm.notes || (isAttempt ? matchHistoryForm.attemptResult : undefined),
                    };
                    if (editingMatchHistoryId) {
                      await updateMatchingHistory(editingMatchHistoryId, payload);
                      toast({ title: "매칭 이력 수정 완료" });
                    } else if (matchHistoryForm.type === "실패") {
                      await recordMatchingFailure(payload as MatchingHistoryRecord, selectedUser, detailTarget);
                      toast({ title: "매칭 실패 반영 완료", description: "공용 이력과 양쪽 거부점수가 한 번에 저장되어 향후 추천 적합도에서 차감됩니다." });
                    } else {
                      await addMatchingHistory(payload as MatchingHistoryRecord);
                      toast({ title: "매칭 이력 추가 완료" });
                    }

                    if (!isAttempt) {
                      const previousUserIds = detailTarget.assignedUserIds ?? detailTarget.assigned_users ?? [];
                      const nextUserIds = isEnded
                        ? previousUserIds.filter((id) => id !== selectedUser.id)
                        : Array.from(new Set([...previousUserIds, selectedUser.id]));
                      const arrays = buildUserArraysFromIds(nextUserIds, users);
                      const workerPayload: Partial<Worker> = {
                        ...rehirePatch,
                        assignedUserIds: arrays.ids,
                        assigned_users: arrays.ids,
                        assignedUserNames: arrays.names,
                        assignedUserPhones: arrays.phones,
                        contractStatus: arrays.ids.length > 0 ? "근무중" : "대기",
                        serviceStartDate: isEnded ? detailTarget.serviceStartDate : matchHistoryForm.date,
                        serviceEndDate: isEnded ? matchHistoryForm.endDate || matchHistoryForm.date : null,
                      };
                      await update(detailTarget.id, workerPayload);
                      await syncWorkerToUsers(detailTarget.id, { ...detailTarget, ...workerPayload }, users, previousUserIds, updateUser);
                      const remainingHelperIds = isEnded
                        ? (selectedUser.assignedHelperIds || []).filter((id) => id !== detailTarget.id)
                        : Array.from(new Set([...(selectedUser.assignedHelperIds || []), detailTarget.id]));
                      const existingDocumentEntries = Array.isArray(selectedUser.matchingHistory)
                        ? selectedUser.matchingHistory.filter((entry) => entry.workerId !== detailTarget.id || (entry.serviceEndDate && entry.serviceStartDate !== matchHistoryForm.date))
                        : [];
                      const documentEntry: DocumentMatchingHistoryEntry = {
                        id: editingMatchHistoryId || `${detailTarget.id}-${matchHistoryForm.date}`,
                        workerId: detailTarget.id,
                        workerName: detailTarget.name,
                        workerPhone: detailTarget.phone,
                        serviceStartDate: matchHistoryForm.date,
                        serviceEndDate: isEnded ? matchHistoryForm.endDate || matchHistoryForm.date : null,
                        reason: isEnded ? "종료" : "추가",
                        reasonDetail: matchHistoryForm.notes || "",
                        updatedAt: new Date().toISOString(),
                      };
                      await updateUser(selectedUser.id, {
                        matchingHistory: [...existingDocumentEntries, documentEntry],
                        contractStatus: remainingHelperIds.length > 0 ? "서비스중" : "대기",
                        serviceStartDate: isEnded ? selectedUser.serviceStartDate : matchHistoryForm.date,
                        ...recontractPatch,
                      });
                      setDetailTarget({ ...detailTarget, ...workerPayload });
                    }
                    setMatchHistoryDialogOpen(false);
                    setMatchHistoryForm(null);
                    setNewlyCreatedUser(null);
                    setNewUserMode(false);
                  }}>저장</Button>
                </div>
              </DialogContent>
            </Dialog>
    </div>
  );
};

export default WorkerManagement;
