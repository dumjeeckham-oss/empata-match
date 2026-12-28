/* eslint-disable @typescript-eslint/no-explicit-any */
import { useEffect, useState, useMemo } from "react";
import { useSearchParams, useNavigate } from "react-router-dom";
import { RegistrationHandwriting } from "@/components/RegistrationHandwriting";
import { StickySearch } from "@/components/StickySearch";
import { registrationHandwritingApi } from "@/lib/registrationHandwritingApi";
import { useCollection } from "@/hooks/useFirestore";
import { type ServiceUser, type Worker, type CounselingRecord, type MatchingHistoryRecord, type HandoverDocument, type DocumentMatchingHistoryEntry, type MatchingHistoryReason, type WeeklySchedule, DISABILITY_TYPES, SUPPORT_TYPES, ENVIRONMENT_TAGS, VOUCHER_HOURS, TERMINATION_REASONS } from "@/types";
import { geocodeAddress } from "@/lib/kakao";
import { BulkUploadDialog } from "@/components/BulkUploadDialog";
import { PartialUpdateDialog, partialParsers } from "@/components/PartialUpdateDialog";
import { MultiEntitySelect } from "@/components/MultiEntitySelect";
import {
  rowsToEntities,
  rowToServiceUser,
  upsertByNamePhoneBatch,
  makeUniqueKey,
  type FieldKey,
  type ParsedSheet,
} from "@/lib/bulkUpload";
import { USERS_COLLECTION, WORKERS_COLLECTION, MATCHING_HISTORY_COLLECTION, COUNSELING_COLLECTION, HANDOVERS_COLLECTION } from "@/lib/collectionNames";
import { cascadeUserProfile } from "@/lib/cascadeSync";
import { deleteMatchingHistoryAndSync } from "@/lib/matchingHistorySync";
import {
  buildHelperArraysFromIds,
  formatHelperList,
  normalizeServiceUser,
  syncUserToWorkers,
} from "@/lib/assignments";
import { Button } from "@/components/ui/button";
import { ToastAction } from "@/components/ui/toast";
import { Input } from "@/components/ui/input";
import { DatePartsInput } from "@/components/DatePartsInput";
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
import { WeeklySchedulePicker, WEEKLY_SCHEDULE_COLORS } from "@/components/WeeklySchedulePicker";
import { SearchableNameSelect } from "@/components/SearchableNameSelect";
import { AddHistoricalPeriod } from "@/components/AddHistoricalPeriod";
import { AddHistoricalMatch } from "@/components/AddHistoricalMatch";
import { chronologicalPeriods } from "@/lib/historicalPeriods";
import { Alert, AlertTitle, AlertDescription } from "@/components/ui/alert";
import { getComparableDateValue, getFormattedDuration } from "@/lib/utils";
import { isWithinRecentMonths } from "@/lib/dashboardStats";
import { formatVoucherTier, parseVoucherIncomeType, preserveVoucherIncome, VOUCHER_INCOME_TYPES } from "@/lib/userVoucher";
import { buildServiceProviderHistorySegments, getFirstServiceStartDate, isRecontractedUser } from "@/lib/serviceHistory";
import { formatRequiredVoucherGap } from "@/lib/serviceHours";
import { findAssignmentScheduleConflict, formatUserServiceScheduleOverview, getMissingAssignmentScheduleIds, hasServiceSchedule, updateAssignmentSchedule } from "@/lib/serviceSchedule";
import { formatScheduleSummary } from "@/lib/workBoard";
import { collapseHandoverDuplicateMatches } from "@/lib/handoverHistory";
import { contractPeriodRevision, correctContractPeriod, ensureOpenContractHistory, getUserStatusBadgeClass, getWorkerStatusBadges, isWorkerRetired, prepareUserRecontract, prepareWorkerRehire } from "@/lib/statusLifecycle";
import { hasFailureWithoutSuccess, recordMatchingFailure, MATCHING_FAILURE_REASONS, MATCHING_FAILURE_SCORE_DELTA } from "@/lib/matchingFailure";
import { useDuplicateNameCheck } from "@/hooks/useDuplicateNameCheck";
import { collection, doc, getDocs, query, where, runTransaction, serverTimestamp } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { calculateAgeFromBirthDate, parseResidentNumber } from "@/lib/personIdentity";
import { correctedPeriodLog, isValidServicePeriod } from "@/lib/servicePeriodCorrection";

function normalizePhone(phone: string): string {
  return (phone || "").replace(/\D/g, "");
}

function labelWithLast4(name: string, phone?: string): string {
  const last4 = normalizePhone(phone || "").slice(-4);
  return last4 ? `${name}(${last4})` : name;
}

/** 화면 표시용 계약상태: 계약해지일 또는 중단사유가 있으면 항상 "계약해지" 목록으로 이동 */
function effectiveUserStatus(user: ServiceUser): string {
  const raw = String(user.contractStatus || "").trim();
  if (raw === "계약해지" || raw === "타기관 계약" || raw === "보류" || raw === "대기" || raw === "작성중") return raw;
  const hasResign = String(user.resignationDate ?? "").trim() !== "";
  const hasReason = String(user.terminationReason ?? user.txtUMemostop ?? "").trim() !== "";
  if (hasResign || hasReason) return "계약해지";
  const helperCount = (user.assignedHelperIds ?? user.assigned_workers ?? []).filter(Boolean).length;
  if (raw === "서비스중" && helperCount === 0) return "작성중";
  if (raw === "서비스중" && helperCount > 0) return "서비스중";
  return String(user.serviceStartDate ?? "").trim() && helperCount > 0 ? "서비스중" : "대기";
}

const emptyUser: Omit<ServiceUser, "id" | "createdAt" | "updatedAt"> = {
  weeklySchedule: [],

  name: "", age: 0, gender: "남성", phone: "", residentNumber: "", isOwnPhone: true, phoneOwnerRelation: "", phoneOwnerName: "", disabilityType: "", secondaryDisabilityType: "", birthDate: "", disabilityDegree: "", voucherTier: 1, voucherTierLabel: "", voucherIncomeType: "", voucherHours: VOUCHER_HOURS[1], additionalHours: 0, provinceAdditionalHours: 0, provinceAdditionalName: "", cityAdditionalHours: 0, cityAdditionalName: "",
  requiredDays: "", requiredHours: "", supportTypes: [], environmentTags: [],
  familyMembers: "", address: "", preferredWorkerTraits: "", notes: "",
  contractStatus: "대기", serviceStartDate: "", resignationDate: "", guardianName: "", guardianRelation: "", guardianPhone: "",
  terminationReason: "", assignedHelperIds: [], assignedHelperNames: [], assignedHelperPhones: [], isPreMatched: false,
  hasPet: false,
  livingWith: "",
  needsVehicle: false,
  usesDiaper: false,
  needsAftercare: false,
  wantsWeekendSupport: false,
  needsSchoolSupport: false,
  femaleOnly: false,
  maleOnly: false,
  receiptDate: "", matchingHistory: [], assignmentSchedules: {},
};

type MultiMatchCleanupAction = {
  mode: "end" | "handover";
  endDate: string;
  workerStatus: "대기" | "퇴사";
};

type MatchingPeriodDraft = {
  serviceStartDate: string;
  serviceEndDate: string;
  isCurrent: boolean;
  workerStatus: "대기" | "퇴사";
  reason: MatchingHistoryReason;
  reasonDetail: string;
};

const MATCH_REASON_OPTIONS: MatchingHistoryReason[] = ["교체", "추가", "종료", "인계"];

const joinNonEmpty = (items: unknown[], fallback = "미등록") => {
  const values = items.map((item) => String(item ?? "").trim()).filter(Boolean);
  return values.length > 0 ? values.join(" · ") : fallback;
};

const yesNo = (value: unknown) => (value ? "예" : "아니오");
const BUCHEON_DONG_PATTERN = /(원미|심곡|상|중|송내|소사|역곡|괴안|범박|옥길|도당|약대|춘의|여월|작동|고강|원종|오정|삼정|내동|대장|대산|소사본|심곡본|중동|상동|원미동|심곡동|송내동|역곡동|괴안동|범박동|옥길동|도당동|약대동|춘의동|여월동|작동|고강동|원종동|오정동|삼정동|내동|대장동)$/;

const toNumber = (value: unknown): number => {
  const number = Number(String(value ?? "").replace(/[^0-9.]/g, ""));
  return Number.isFinite(number) ? number : 0;
};

const getVoucherBaseHours = (user: Pick<ServiceUser, "voucherTier" | "voucherHours">): number => {
  const manual = toNumber(user.voucherHours);
  return manual > 0 ? manual : VOUCHER_HOURS[user.voucherTier] || 0;
};

type AdditionalHoursSource = Pick<ServiceUser, "additionalHours" | "provinceAdditionalHours" | "cityAdditionalHours">;

const getProvinceAdditionalHours = (user: AdditionalHoursSource): number => toNumber(user.provinceAdditionalHours);
const getCityAdditionalHours = (user: AdditionalHoursSource): number => toNumber(user.cityAdditionalHours);

/** 시도 + 시군구 추가시간 합계 (구분 입력이 없는 기존 데이터는 기존 추가시간 사용) */
const getAdditionalHours = (user: AdditionalHoursSource): number => {
  const split = getProvinceAdditionalHours(user) + getCityAdditionalHours(user);
  return split > 0 ? split : toNumber(user.additionalHours);
};

const formatVoucherHours = (user: Pick<ServiceUser, "voucherTier" | "voucherHours"> & AdditionalHoursSource): string => {
  const base = getVoucherBaseHours(user);
  const province = getProvinceAdditionalHours(user);
  const city = getCityAdditionalHours(user);
  const extra = getAdditionalHours(user);
  const detail = province > 0 || city > 0
    ? `${base}시간 + 시도 ${province}시간 + 시군구 ${city}시간`
    : `${base}시간 + ${extra}시간`;
  return `${base + extra}시간 (${detail})`;
};

const formatUserContact = (user: Pick<ServiceUser, "phone" | "isOwnPhone" | "phoneOwnerRelation" | "phoneOwnerName">): string => {
  const phone = String(user.phone || "").trim() || "연락처 없음";
  if (user.isOwnPhone !== false) return `${phone} (본인)`;
  const relation = String(user.phoneOwnerRelation || "관계 미등록").trim();
  const owner = String(user.phoneOwnerName || "").trim();
  return `${phone} (${relation}${owner ? `: ${owner}` : ""})`;
};

const withBucheonAddressPrefix = (address: string): string => {
  const trimmed = String(address || "").trim();
  if (!trimmed || /부천시|경기도|서울|인천|시\s|군\s|구\s/.test(trimmed)) return trimmed;
  if (BUCHEON_DONG_PATTERN.test(trimmed.replace(/\s+/g, "")) || /동(\s|$)/.test(trimmed)) {
    return `경기도 부천시 ${trimmed}`;
  }
  return trimmed;
};
const USER_PARTIAL_UPDATE_FIELDS = [
  { key: "phone", label: "연락처", aliases: ["전화", "휴대폰", "새연락처"] },
  { key: "residentNumber", label: "주민등록번호", aliases: ["주민번호", "주민등록번호", "RRN"] },
  { key: "isOwnPhone", label: "연락처본인", aliases: ["본인여부", "연락처본인여부", "본인"], parse: partialParsers.boolean },
  { key: "phoneOwnerRelation", label: "연락처관계", aliases: ["관계", "관계/소유자", "보호자관계"] },
  { key: "phoneOwnerName", label: "연락처소유자", aliases: ["연락처주체", "소유자", "보호자명"] },
  { key: "gender", label: "성별", aliases: ["남녀", "이용자성별"] },
  { key: "age", label: "나이", aliases: ["연령", "만나이"], parse: partialParsers.number },
  { key: "disabilityType", label: "장애유형", aliases: ["장애", "장애명"] },
  { key: "voucherTier", label: "바우처구간", aliases: ["활동지원구간", "구간"], parse: partialParsers.number },
  { key: "voucherIncomeType", label: "소득구간", aliases: ["소득유형", "소득구분", "소득등급"], parse: parseVoucherIncomeType },
  { key: "voucherTierLabel", label: "바우처구간명", aliases: ["직접입력구간", "구간명", "바우처구간명"] },
  { key: "voucherHours", label: "바우처시간", aliases: ["월바우처시간", "기본시간", "월지원시간"], parse: partialParsers.number },
  { key: "additionalHours", label: "추가시간", aliases: ["추가 시간", "부가시간"], parse: partialParsers.number },
  { key: "provinceAdditionalHours", label: "시도 추가시간", aliases: ["시도추가시간", "시도시간"], parse: partialParsers.number },
  { key: "cityAdditionalHours", label: "시군구 추가시간", aliases: ["시군구추가시간", "시군구시간"], parse: partialParsers.number },
  { key: "receiptDate", label: "최초접수일", aliases: ["접수일", "신규접수일"], parse: partialParsers.date },
  { key: "serviceStartDate", label: "최초서비스제공일", aliases: ["서비스시작일", "계약일", "시작일"], parse: partialParsers.date },
  { key: "resignationDate", label: "해지일", aliases: ["종결일", "계약해지일", "서비스종료일"], parse: partialParsers.date },
  { key: "contractStatus", label: "이용상태", aliases: ["계약상태", "상태"] },
  { key: "terminationReason", label: "해지사유", aliases: ["종결사유", "중단사유", "계약해지사유"] },
  { key: "guardianName", label: "보호자이름", aliases: ["보호자명"] },
  { key: "guardianRelation", label: "보호자관계", aliases: ["보호자 관계"] },
  { key: "guardianPhone", label: "보호자연락처", aliases: ["보호자전화", "보호자휴대폰"] },
  { key: "address", label: "주소", aliases: ["거주지", "이용자주소"] },
  { key: "familyMembers", label: "동거가족", aliases: ["가족구성", "거주자"] },
  { key: "livingWith", label: "거주형태", aliases: ["거주 형태", "생활형태"] },
  { key: "requiredDays", label: "필요요일", aliases: ["희망요일", "이용요일"] },
  { key: "requiredHours", label: "필요시간", aliases: ["희망시간", "이용시간"] },
  { key: "supportTypes", label: "급여제공내용", aliases: ["지원유형", "서비스내용", "필요서비스"], parse: partialParsers.list },
  { key: "environmentTags", label: "환경태그", aliases: ["환경", "특이환경"], parse: partialParsers.list },
  { key: "preferredWorkerTraits", label: "희망지원사조건", aliases: ["희망조건", "지원사조건"] },
  { key: "hasPet", label: "반려동물", aliases: ["애완동물", "펫"], parse: partialParsers.boolean },
  { key: "needsVehicle", label: "차량필요", aliases: ["차량지원", "자차필요"], parse: partialParsers.boolean },
  { key: "usesDiaper", label: "기저귀사용", aliases: ["기저귀", "배변지원"], parse: partialParsers.boolean },
  { key: "needsAftercare", label: "하교후지원", aliases: ["방과후지원", "하원지원"], parse: partialParsers.boolean },
  { key: "wantsWeekendSupport", label: "주말지원", aliases: ["주말", "토일지원"], parse: partialParsers.boolean },
  { key: "needsSchoolSupport", label: "학교내지원", aliases: ["학교내 지원", "학교지원"], parse: partialParsers.boolean },
  { key: "femaleOnly", label: "여성지원사만", aliases: ["여성만", "여자지원사"], parse: partialParsers.boolean },
  { key: "maleOnly", label: "남성지원사만", aliases: ["남성만", "남자지원사"], parse: partialParsers.boolean },
  { key: "notes", label: "비고", aliases: ["메모", "특이사항", "참고사항"] },
] as const;
const USER_PREVIEW_COLUMNS: { key: FieldKey; label: string }[] = [
  { key: "name", label: "이름" },
  { key: "residentNumber", label: "주민등록번호" },
  { key: "gender", label: "성별" },
  { key: "phone", label: "연락처" },
  { key: "age", label: "나이" },
  { key: "disabilityType", label: "장애유형" },
  { key: "voucherTier", label: "바우처구간" },
  { key: "voucherIncomeType", label: "소득구간" },
  { key: "address", label: "주소" },
  { key: "assignedHelperName", label: "담당지원사" },
  { key: "assignedHelperPhone", label: "담당지원사연락처" },
  { key: "contractStatus", label: "계약상태" },
  { key: "terminationReason", label: "중단사유" },
  { key: "smoking", label: "흡연" },
];

const UserManagement = () => {
  const [searchParams] = useSearchParams();
  const { data: usersRaw, add, update, remove, loading, error: usersError } = useCollection<ServiceUser>(USERS_COLLECTION);
  const { data: workersRaw, add: addWorker, update: updateWorker } = useCollection<Worker>(WORKERS_COLLECTION);
  const { data: counselingRecords } = useCollection<CounselingRecord>(COUNSELING_COLLECTION);
  const { data: matchingHistory, add: addMatchingHistory, update: updateMatchingHistory, remove: removeMatchingHistory } = useCollection<MatchingHistoryRecord>(MATCHING_HISTORY_COLLECTION);
  const { data: handoverDocsRaw } = useCollection<HandoverDocument>(HANDOVERS_COLLECTION);

  // undefined 방어벽 — 데이터가 준비되지 않았을 때도 filter/map/find 에러 방지
  const users = usersRaw || [];
  const workers = workersRaw || [];
  const counselingLogs = counselingRecords || [];
  const matchingLogs = matchingHistory || [];
  const handoverDocs = handoverDocsRaw || [];

  const [form, setForm] = useState(emptyUser);
  const [registrationDraftId, setRegistrationDraftId] = useState(() => crypto.randomUUID());
  const [ageInput, setAgeInput] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [detailTarget, setDetailTarget] = useState<(ServiceUser & { id: string }) | null>(null);
  const [contractPeriodEdit, setContractPeriodEdit] = useState<{ userId: string; index: number; start: string; end: string } | null>(null);
  const [contractPeriodSaving, setContractPeriodSaving] = useState(false);
  const [terminationFlowTarget, setTerminationFlowTarget] = useState<(ServiceUser & { id: string }) | null>(null);
  const [expandedCounselId, setExpandedCounselId] = useState<string | null>(null);
  const [expandedMatchId, setExpandedMatchId] = useState<string | null>(null);
  const [matchHistoryForm, setMatchHistoryForm] = useState<{type: string; workerId: string; workerName: string; workerPhone: string; date: string; endDate: string; attemptDate: string; attemptResult: string; failureReason: string; reason: MatchingHistoryReason; reasonDetail: string; notes: string; serviceSchedule: WeeklySchedule[]} | null>(null);
  const [editingMatchHistoryId, setEditingMatchHistoryId] = useState<string | null>(null);
  const [matchHistoryDialogOpen, setMatchHistoryDialogOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [geocoding, setGeocoding] = useState(false);
  const [isCustomVoucher, setIsCustomVoucher] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<(ServiceUser & { id: string }) | null>(null);
  const [quickWorkerOpen, setQuickWorkerOpen] = useState(false);

  const handleResidentNumberChange = (residentNumber: string) => {
    const details = parseResidentNumber(residentNumber);
    setForm((current) => details
      ? { ...current, residentNumber, birthDate: details.birthDate, gender: details.gender, age: details.age }
      : { ...current, residentNumber });
    if (details) setAgeInput(String(details.age));
  };

  const handleBirthDateChange = (birthDate: string) => {
    const age = calculateAgeFromBirthDate(birthDate);
    setForm((current) => ({ ...current, birthDate, age }));
    setAgeInput(age > 0 ? String(age) : "");
  };

  useEffect(() => {
    const details = parseResidentNumber(form.residentNumber || "");
    if (!details) return;
    setForm((current) => {
      if (current.birthDate === details.birthDate && current.gender === details.gender && current.age === details.age) return current;
      return { ...current, birthDate: details.birthDate, gender: details.gender, age: details.age };
    });
    setAgeInput(String(details.age));
  }, [form.residentNumber]);
  const [quickWorkerForm, setQuickWorkerForm] = useState<Omit<Worker, "id" | "createdAt" | "updatedAt">>({
    name: "",
    age: 0,
    gender: "여성",
    phone: "",
    residenceArea: "",
    preferredArea: "",
    address: "",
    experience: "경력없음",
    availableDays: "",
    availableHours: "",
    rejectionTypes: [],
    rejectedTasks: "",
    canDrive: false,
    animalAllergy: false,
    isForeigner: false,
    hasF4: false,
    hasF5: false,
    certificateNumber: "",
    contractStatus: "대기",
    serviceStartDate: "",
    serviceEndDate: null,
    retirementDate: "",
    resignationDate: "",
    notes: "이용자 등록 중 빠른 등록",
    assignedUserIds: [],
    assignedUserNames: [],
    assignedUserPhones: [],
    supportTypes: [],
    certificates: [],
    receiptDate: "",
  });
  const [pendingProfileSync, setPendingProfileSync] = useState<{
    id: string;
    changedFields: string[];
    snapshot: { name: string; phone: string; address: string; voucherTier: number; disabilityType: string };
  } | null>(null);
  const [pendingOverwrite, setPendingOverwrite] = useState<{
    existingId: string;
    payload: Omit<ServiceUser, "id" | "createdAt" | "updatedAt">;
  } | null>(null);
  const [bulkConflicts, setBulkConflicts] = useState<string[] | null>(null);
  const [pendingBulkItems, setPendingBulkItems] = useState<
    Omit<ServiceUser, "id" | "createdAt" | "updatedAt">[] | null
  >(null);
  const [bulkConflictPreview, setBulkConflictPreview] = useState<
    Array<{
      id: string;
      itemKey: string;
      label: string;
      existingName?: string;
      action: "overwrite" | "skip";
    }>
  >([]);

  // 계약해지 시 매칭된 활동지원사 상태 후속 처리
  const [cascadeTarget, setCascadeTarget] = useState<{
    userName: string;
    workers: (Worker & { id: string })[];
  } | null>(null);
  const [cascadeAction, setCascadeAction] = useState<"유지" | "대기" | "퇴사">("유지");
  const [cascadeDate, setCascadeDate] = useState(new Date().toISOString().slice(0, 10));
  const navigate = useNavigate();

  // 기존 매칭 활동지원사를 다른 활동지원사로 교체할 때 인계·인수서 작성을 먼저 요구
  const [handoverGate, setHandoverGate] = useState<{
    userId: string;
    userName: string;
    prevWorkerNames: string;
    nextWorkerId: string;
    nextWorkerName: string;
    payload: Omit<ServiceUser, "id" | "createdAt" | "updatedAt">;
    prevHelperIds: string[];
    addedHelperIds: string[];
  } | null>(null);
  const [handoverMode, setHandoverMode] = useState<"end" | "handover">("end");
  const [handoverEndDate, setHandoverEndDate] = useState(new Date().toISOString().slice(0, 10));
  const [handoverNote, setHandoverNote] = useState("");
  const [handoverWorkerStatus, setHandoverWorkerStatus] = useState<"대기" | "퇴사">("대기");
  const [cleanupTarget, setCleanupTarget] = useState<(ServiceUser & { id: string }) | null>(null);
  const [cleanupActions, setCleanupActions] = useState<Record<string, MultiMatchCleanupAction>>({});
  const [matchingPeriodDrafts, setMatchingPeriodDrafts] = useState<Record<string, MatchingPeriodDraft>>({});
  const [periodEdit, setPeriodEdit] = useState<{ userId: string; entry: DocumentMatchingHistoryEntry; start: string; end: string } | null>(null);
  const [periodSaving, setPeriodSaving] = useState(false);
  const [workerServiceEndMigrationDone, setWorkerServiceEndMigrationDone] = useState(false);
  const [serviceCloseTarget, setServiceCloseTarget] = useState<{ user: ServiceUser & { id: string }; entry: DocumentMatchingHistoryEntry } | null>(null);
  const [serviceCloseForm, setServiceCloseForm] = useState<{ endDate: string; workerStatus: "대기" | "퇴사"; reason: MatchingHistoryReason; reasonDetail: string }>({
    endDate: new Date().toISOString().slice(0, 10),
    workerStatus: "대기",
    reason: "종료",
    reasonDetail: "",
  });
  const [postServiceEndTarget, setPostServiceEndTarget] = useState<{
    userId: string;
    workerId: string;
    endDate: string;
    nextWorkerId?: string;
  } | null>(null);
  const [summaryModal, setSummaryModal] = useState<{
    kind: "contracts" | "terminations" | "waiting" | "handover" | "counseling";
    title: string;
    rows: Array<{ id: string; name: string; date: string; dateLabel?: string; status: string; note: string; userId?: string }>;
  } | null>(null);


  const applyCascade = async () => {
    if (!cascadeTarget) return;
    const targets = cascadeTarget.workers;
    setCascadeTarget(null);
    if (cascadeAction === "유지") return;
    for (const w of targets) {
      if (cascadeAction === "퇴사") {
        await updateWorker(w.id, { contractStatus: "퇴사", retirementDate: cascadeDate, resignationDate: cascadeDate, waitingForMatch: false });
      } else {
        await updateWorker(w.id, { contractStatus: "대기", waitingForMatch: true, retirementDate: "", resignationDate: "" });
      }
    }
    toast({
      title: cascadeAction === "퇴사" ? "활동지원사 퇴사 처리 완료" : "활동지원사 대기 처리 완료",
      description: `${targets.length}명 상태를 변경했습니다.`,
    });
  };

  const { checking: nameChecking, duplicates: nameDuplicates } = useDuplicateNameCheck(form.name, users, editingId);


  const parseAgeInput = (val: string): number => {
    const clean = val.trim();
    if (!clean) return 0;
    
    const num = Number(clean);
    if (!Number.isNaN(num) && num > 0) {
      if (num >= 1900) {
        const currentYear = new Date().getFullYear();
        return Math.max(0, currentYear - num);
      }
      return num;
    }

    const digits = clean.replace(/\D/g, "");
    if (!digits) return 0;

    const currentYear = new Date().getFullYear();

    if (digits.length === 4) {
      const y = Number(digits);
      if (y >= 1900 && y <= currentYear) {
        return currentYear - y;
      }
    }

    if (digits.length === 6) {
      const yy = Number(digits.slice(0, 2));
      const y = yy < 30 ? 2000 + yy : 1900 + yy;
      return Math.max(0, currentYear - y);
    }

    if (digits.length === 8) {
      const y = Number(digits.slice(0, 4));
      if (y >= 1900 && y <= currentYear) {
        return currentYear - y;
      }
    }

    if (digits.length <= 2) {
      return Number(digits);
    }

    const parsedNum = Number(digits);
    if (!Number.isNaN(parsedNum) && parsedNum > 0) {
      if (parsedNum >= 1900) {
        return Math.max(0, currentYear - parsedNum);
      }
      return parsedNum;
    }
    return 0;
  };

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
    const target = (usersRaw || []).find((user) => user.id === detailId);
    if (target) openDetail(target);
  }, [loading, searchParams, usersRaw]);

  const handleAutoGeocode = async (address: string) => {
    const normalizedAddress = withBucheonAddressPrefix(address);
    if (normalizedAddress !== address) {
      setForm((f) => ({ ...f, address: normalizedAddress, lat: undefined, lng: undefined }));
    }
    if (!normalizedAddress || (form.lat && form.lng && normalizedAddress === form.address)) return;
    setGeocoding(true);
    const result = await geocodeAddress(normalizedAddress);
    if (result) {
      setForm((f) => ({ ...f, lat: result.lat, lng: result.lng }));
      toast({ title: "자동 주소 변환 완료", description: `위도: ${result.lat.toFixed(4)}, 경도: ${result.lng.toFixed(4)}` });
    }
    setGeocoding(false);
  };

  const handleGeocode = async () => {
    if (!form.address) return;
    setGeocoding(true);
    const result = await geocodeAddress(form.address);
    if (result) {
      setForm((f) => ({ ...f, lat: result.lat, lng: result.lng }));
      toast({ title: "주소 변환 완료", description: `위도: ${result.lat.toFixed(4)}, 경도: ${result.lng.toFixed(4)}` });
    } else {
      toast({ title: "주소 변환 실패", description: "주소를 다시 확인해주세요.", variant: "destructive" });
    }
    setGeocoding(false);
  };

  const geocodeIfNeeded = async (item: Omit<ServiceUser, "id" | "createdAt" | "updatedAt">) => {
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

  const getIdentityFallbackContext = (item: { name?: string; phone?: string; age?: number; receiptDate?: string }) => {
    return [item.age ? String(item.age) : "", item.receiptDate ? String(item.receiptDate) : ""]
      .filter(Boolean)
      .join("::");
  };

  const handleSave = async () => {
    if (document.querySelector('[data-date-invalid="true"]')) {
      toast({ title: "날짜를 확인해주세요", description: "연도, 월, 일을 모두 올바르게 입력하거나 날짜를 비워주세요.", variant: "destructive" });
      return;
    }
    if (!form.name || !form.phone) {
      const fieldId = !form.name ? "user-name" : "user-phone";
      const field = document.getElementById(fieldId);
      field?.scrollIntoView({ behavior: "smooth", block: "center" });
      (field as HTMLElement | null)?.focus();
      toast({ title: "필수 항목을 입력해주세요", variant: "destructive" });
      return;
    }
    if (form.serviceStartDate && !form.receiptDate) {
      toast({
        title: "최초 접수일이 필요합니다",
        description: "최초 서비스제공일을 입력하려면 최초 접수일을 먼저 기록해주세요.",
        variant: "destructive",
      });
      return;
    }
    if (!form.lat && form.address) await handleGeocode();


    const uniqueHelperIds = Array.from(new Set(form.assignedHelperIds || []));
    const isActiveAssignment = uniqueHelperIds.length > 0 && !["계약해지", "타기관 계약", "보류"].includes(form.contractStatus) && !form.terminationReason?.trim();
    if (isActiveAssignment && !form.receiptDate?.trim()) {
      toast({ title: "최초 접수일이 필요합니다", description: "담당 활동지원사를 배정해 서비스중으로 저장하려면 최초 접수일을 입력해주세요.", variant: "destructive" });
      document.querySelector('[role="group"][aria-label="최초 접수일"]')?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    if (isActiveAssignment && !form.serviceStartDate?.trim()) {
      toast({ title: "최초 서비스제공일이 필요합니다", description: "담당 활동지원사와 서비스 시작일을 확인해 입력해주세요.", variant: "destructive" });
      document.querySelector('[role="group"][aria-label="최초 서비스제공일"]')?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    const assignmentSchedules = { ...(form.assignmentSchedules || {}) };
    if (uniqueHelperIds.length === 1 && hasServiceSchedule(form.weeklySchedule)) {
      assignmentSchedules[uniqueHelperIds[0]] = form.weeklySchedule || [];
    }
    const missingScheduleIds = getMissingAssignmentScheduleIds(uniqueHelperIds, assignmentSchedules);
    if (missingScheduleIds.length > 0) {
      const names = missingScheduleIds.map((id) => workers.find((worker) => worker.id === id)?.name || id).join(", ");
      toast({
        title: "지원사별 서비스 시간을 입력해주세요",
        description: `1:다 매칭은 모든 지원사의 담당 요일·시간이 필요합니다. 미입력: ${names}`,
        variant: "destructive",
      });
      return;
    }
    const scheduleConflict = findAssignmentScheduleConflict(uniqueHelperIds, assignmentSchedules);
    if (scheduleConflict) {
      const first = workers.find((worker) => worker.id === scheduleConflict.firstWorkerId)?.name || scheduleConflict.firstWorkerId;
      const second = workers.find((worker) => worker.id === scheduleConflict.secondWorkerId)?.name || scheduleConflict.secondWorkerId;
      toast({
        title: "서비스 제공시간이 겹칩니다",
        description: `${first} / ${second} · ${scheduleConflict.day}요일 ${scheduleConflict.startTime}~${scheduleConflict.endTime}. 시간을 조정한 뒤 저장해주세요.`,
        variant: "destructive",
      });
      return;
    }
    const arrays = buildHelperArraysFromIds(uniqueHelperIds, workers);
    const payload: Omit<ServiceUser, "id" | "createdAt" | "updatedAt"> = {
      ...form,
      assignedHelperIds: arrays.ids,
      assigned_workers: arrays.ids,
      assignedHelperNames: arrays.names,
      assignedHelperPhones: arrays.phones,
      assignmentSchedules: Object.fromEntries(uniqueHelperIds.map((id) => [id, assignmentSchedules[id] || []])),
      matchingHistory: (form.matchingHistory || []).map((entry) => {
        const currentSchedule = !entry.serviceEndDate ? assignmentSchedules[entry.workerId] : undefined;
        return currentSchedule ? { ...entry, serviceSchedule: currentSchedule, updatedAt: new Date().toISOString() } : entry;
      }),
      txtUSex: form.gender,
      txtUMemostop: form.terminationReason,
      receiptDate: form.receiptDate || new Date().toISOString().slice(0, 10),
      voucherHours: getVoucherBaseHours(form),
      provinceAdditionalHours: getProvinceAdditionalHours(form),
      cityAdditionalHours: getCityAdditionalHours(form),
      additionalHours: getAdditionalHours(form),
    };
    // 계약해지/타기관 계약/보류는 사용자가 직접 지정한 상태이므로 자동 전환하지 않음
    // (담당 활동지원사 연결은 삭제하지 않고 그대로 유지 → 이력이 끊기지 않음)
    if (payload.contractStatus === "계약해지") {
      payload.txtUMemostop = payload.terminationReason;
      payload.resignationDate = payload.resignationDate || new Date().toISOString().slice(0, 10);
    } else if (payload.contractStatus === "타기관 계약" || payload.contractStatus === "보류") {
      // 그대로 유지
    } else if (payload.terminationReason?.trim()) {
      payload.contractStatus = "계약해지";
      payload.txtUMemostop = payload.terminationReason;
      payload.resignationDate = payload.resignationDate || new Date().toISOString().slice(0, 10);
    } else {
      payload.resignationDate = "";
      const attemptedService = payload.contractStatus === "서비스중" || !!payload.serviceStartDate?.trim();
      if (arrays.ids.length === 0 && attemptedService) {
        payload.contractStatus = "작성중";
        toast({
          title: "상태가 작성중으로 변경됩니다",
          description: "담당 활동지원사가 없는 경우 서비스중 상태로 설정할 수 없습니다. '작성중' 상태로 전환됩니다.",
        });
      } else {
        payload.contractStatus = payload.serviceStartDate?.trim() && arrays.ids.length > 0 ? "서비스중" : payload.contractStatus === "작성중" ? "작성중" : "대기";
      }
    }
    const existingUser = editingId ? users.find((user) => user.id === editingId) : undefined;
    if (payload.contractStatus === "계약해지" && payload.serviceStartDate && payload.resignationDate && payload.serviceStartDate > payload.resignationDate) {
      toast({ title: "계약 날짜를 확인해주세요", description: "계약 시작일은 종료일보다 늦을 수 없습니다. 상세정보의 계약 이력에서 기간을 수정해주세요.", variant: "destructive" });
      return;
    }
    if (existingUser && (payload.serviceStartDate !== existingUser.serviceStartDate || (payload.contractStatus === "계약해지" && payload.resignationDate !== existingUser.resignationDate))) {
      const history = existingUser.contractHistory || [];
      const candidates = history.map((entry, index) => (!entry.endDate && existingUser.contractStatus === "서비스중") || (existingUser.contractStatus === "계약해지" && entry.endDate === existingUser.resignationDate) ? index : -1).filter((index) => index >= 0);
      if (history.length && candidates.length !== 1) {
        toast({ title: "계약 이력을 확인해주세요", description: "수정할 계약 기간을 하나로 확인할 수 없습니다. 상세정보의 계약 이력을 먼저 확인해주세요.", variant: "destructive" });
        return;
      }
      if (history.length || existingUser.contractStatus === "계약해지" || existingUser.contractStatus === "서비스중") {
        try { Object.assign(payload, correctContractPeriod(existingUser, candidates[0] ?? 0, payload.serviceStartDate || "", payload.contractStatus === "계약해지" ? payload.resignationDate || "" : "")); }
        catch (error) { toast({ title: "계약 날짜를 확인해주세요", description: error instanceof Error ? error.message : "계약 이력을 확인해주세요.", variant: "destructive" }); return; }
      }
    }
    const addedForRecontract = existingUser && effectiveUserStatus(existingUser) === "계약해지" && arrays.ids.length > 0;
    if (existingUser && addedForRecontract) {
      const today = new Date().toISOString().slice(0, 10);
      const startDate = form.serviceStartDate && form.serviceStartDate !== existingUser.serviceStartDate && form.serviceStartDate >= existingUser.resignationDate ? form.serviceStartDate : today;
      if (!window.confirm(`계약해지된 이용자입니다. ${startDate}부터 재계약하고 활동지원사를 배정하시겠습니까? 기존 계약 종료 이력은 보존됩니다.`)) return;
      try { Object.assign(payload, prepareUserRecontract(existingUser, startDate)); }
      catch (error) { toast({ title: "재계약 날짜를 확인해주세요", description: error instanceof Error ? error.message : "계약 이력을 확인해주세요.", variant: "destructive" }); return; }
    }
    if (existingUser && payload.contractStatus === "계약해지" && effectiveUserStatus(existingUser) !== "계약해지") {
      setDialogOpen(false);
      setTerminationFlowTarget(existingUser);
      toast({
        title: "종결승인서 작성이 필요합니다",
        description: "종결승인서를 최종 저장해야 계약해지와 담당 지원사 서비스 종료가 함께 반영됩니다.",
      });
      return;
    }
    payload.contractHistory = ensureOpenContractHistory(payload as ServiceUser);

    const prevHelperIds = editingId
      ? users.find((u) => u.id === editingId)?.assignedHelperIds ?? []
      : [];

    // 기존 담당 활동지원사를 다른 활동지원사로 교체하는 경우 → 인계·인수서 작성 후에만 수정 가능
    if (editingId) {
      const removed = prevHelperIds.filter((id) => !arrays.ids.includes(id));
      const added = arrays.ids.filter((id) => !prevHelperIds.includes(id));
      if (prevHelperIds.length > 0 && added.length > 0) {
        const nextWorker = workers.find((w) => w.id === added[0]);
        setHandoverMode("end");
        setHandoverEndDate(new Date().toISOString().slice(0, 10));
        setHandoverNote("");
        setHandoverGate({
          userId: editingId,
          userName: form.name,
          prevWorkerNames: prevHelperIds
            .map((id) => workers.find((w) => w.id === id)?.name || id)
            .join(", "),
          nextWorkerId: added[0],
          nextWorkerName: nextWorker?.name || "",
          payload,
          prevHelperIds,
          addedHelperIds: added,
        });
        return;
      }
    }



    let savedId = editingId;
    const duplicateName = users.find((u) =>
      u.name === form.name && u.id !== editingId && u.phone !== form.phone
    );
    if (duplicateName) {
      toast({
        title: "동명이인 주의",
        description: `${form.name} 이름이 이미 등록된 이용자가 있습니다. 연락처를 확인하세요.`,
        variant: "destructive",
      });
    }

    if (editingId) {
      const previous = users.find((u) => u.id === editingId);
      const changedFields = [
        previous?.name !== payload.name ? "이름" : "",
        previous?.phone !== payload.phone ? "전화번호" : "",
        previous?.address !== payload.address ? "주소" : "",
      ].filter(Boolean);
      await update(editingId, payload);
      if (changedFields.length > 0) {
        setPendingProfileSync({
          id: editingId,
          changedFields,
          snapshot: {
            name: payload.name,
            phone: payload.phone,
            address: payload.address,
            voucherTier: payload.voucherTier,
            disabilityType: payload.disabilityType,
          },
        });
      }
      toast({ title: "수정 완료" });
    } else {
      const key = makeUniqueKey(form.name, form.phone, getIdentityFallbackContext(form));
      const existing = users.find((u) => makeUniqueKey(u.name, u.phone, getIdentityFallbackContext(u as any)) === key);
      if (existing?.id) {
        // require explicit confirmation before overwriting existing record
        setPendingOverwrite({ existingId: existing.id, payload });
        return;
      }
      const ref = await registrationHandwritingApi.register("이용자", registrationDraftId, payload as Record<string, unknown>);
      savedId = ref.id;
      toast({ title: "등록 완료" });
    }
    if (savedId) {
      await syncUserToWorkers(savedId, payload, workers, prevHelperIds, updateWorker);
      const currentEntriesByWorker = new Map<string, DocumentMatchingHistoryEntry>();
      for (const entry of [...getDocumentMatchingEntries({ ...payload, id: savedId } as ServiceUser & { id: string })]
        .filter((item) => !item.serviceEndDate && arrays.ids.includes(item.workerId))
        .sort((a, b) => getComparableDateValue(b.serviceStartDate).localeCompare(getComparableDateValue(a.serviceStartDate)))) {
        if (!currentEntriesByWorker.has(entry.workerId)) currentEntriesByWorker.set(entry.workerId, entry);
      }
      const matchingScheduleUpdates = [...currentEntriesByWorker.entries()].flatMap(([workerId, entry]) => {
        const serviceSchedule = payload.assignmentSchedules?.[workerId];
        if (!serviceSchedule) return [];
        const candidates = matchingLogs.filter((record) => record.userId === savedId && record.workerId === workerId && record.type === "매칭" && !record.endDate);
        const startDateMatches = candidates.filter((record) => record.date === entry.serviceStartDate);
        const targets = startDateMatches.length ? startDateMatches : [...candidates].sort((a, b) => getComparableDateValue(b.date).localeCompare(getComparableDateValue(a.date))).slice(0, 1);
        return targets.filter((record) => record.id).map((record) => updateMatchingHistory(record.id!, { serviceSchedule }));
      });
      await Promise.all(matchingScheduleUpdates);
      if (isActiveAssignment) {
        for (const workerId of arrays.ids) {
          const worker = workers.find((item) => item.id === workerId);
          if (!worker) continue;
          const workerPatch: Partial<Worker> = { contractStatus: "근무중", serviceEndDate: null, waitingForMatch: false };
          if (!worker.serviceStartDate?.trim()) workerPatch.serviceStartDate = payload.serviceStartDate;
          await updateWorker(workerId, workerPatch);
          Object.assign(worker, workerPatch);
        }
      }
      // 매칭 히스토리 자동 기록
      const prevSet = new Set(prevHelperIds);
      const nextSet = new Set(payload.assignedHelperIds || []);
      for (const wid of nextSet) {
        if (!prevSet.has(wid)) {
          const w = workers.find((x) => x.id === wid);
          if (w) {
            await addMatchingHistory({
              type: "매칭",
              userId: savedId,
              userName: payload.name,
              userPhone: payload.phone,
              workerId: w.id,
              workerName: w.name,
              workerPhone: w.phone,
              date: payload.serviceStartDate || new Date().toISOString().slice(0, 10),
              serviceSchedule: payload.assignmentSchedules?.[wid] || [],
              notes: "활동지원사 배정",
            } as any);
          }
        }
      }
      for (const wid of prevSet) {
        if (!nextSet.has(wid)) {
          const w = workers.find((x) => x.id === wid);
          if (w) {
            await addMatchingHistory({
              type: "해제",
              userId: savedId,
              userName: payload.name,
              userPhone: payload.phone,
              workerId: w.id,
              workerName: w.name,
              workerPhone: w.phone,
              date: new Date().toISOString().slice(0, 10),
              notes: "활동지원사 배정 해제",
            } as any);
          }
        }
      }
    }
    // 계약해지로 전환된 경우, 매칭되어 있던 활동지원사 후속 처리를 확인
    if (payload.contractStatus === "계약해지") {
      const linked = (payload.assignedHelperIds || [])
        .map((id) => workers.find((w) => w.id === id))
        .filter((w): w is Worker & { id: string } => !!w && !isWorkerRetired(w));
      if (linked.length > 0) {
        setCascadeAction("유지");
        setCascadeDate(payload.resignationDate || new Date().toISOString().slice(0, 10));
        setCascadeTarget({ userName: payload.name, workers: linked });
      }
    }

    setForm(emptyUser);
    setAgeInput("");
    setEditingId(null);
    setDialogOpen(false);
  };

  const finalizeHandoverSave = async () => {
    if (!handoverGate) return;
    if (!handoverEndDate) {
      toast({ title: "기존 지원사의 서비스 종료일을 입력해주세요", variant: "destructive" });
      return;
    }
    if (handoverMode === "handover" && !handoverNote.trim()) {
      toast({ title: "인계인수서 내용을 입력해주세요", variant: "destructive" });
      return;
    }

    const activeAddedIds = handoverGate.addedHelperIds.slice(-1);
    const arrays = buildHelperArraysFromIds(activeAddedIds, workers);
    const handoverUser = users.find((u) => u.id === handoverGate.userId);
    const handoverBaseHistory = handoverUser ? getDocumentMatchingEntries(handoverUser) : [];
    if (handoverBaseHistory.some((entry) => handoverGate.prevHelperIds.includes(entry.workerId) && entry.serviceStartDate && handoverEndDate < entry.serviceStartDate)) {
      toast({ title: "서비스 종료일을 확인해주세요", description: "종료일은 시작일보다 빠를 수 없습니다.", variant: "destructive" });
      return;
    }
    const startDateForHandover = handoverGate.payload.serviceStartDate || new Date().toISOString().slice(0, 10);
    const handoverHistoryByWorker = new Map<string, DocumentMatchingHistoryEntry>();
    for (const entry of handoverBaseHistory) {
      handoverHistoryByWorker.set(entry.workerId, {
        ...entry,
        serviceEndDate: handoverGate.prevHelperIds.includes(entry.workerId) ? handoverEndDate : entry.serviceEndDate,
        reason: handoverGate.prevHelperIds.includes(entry.workerId) ? (handoverMode === "handover" ? "인계" : "종료") : entry.reason,
        reasonDetail: handoverGate.prevHelperIds.includes(entry.workerId) ? handoverNote : entry.reasonDetail,
        updatedAt: new Date().toISOString(),
      });
    }
    for (const workerId of activeAddedIds) {
      const worker = workers.find((w) => w.id === workerId);
      if (!worker) continue;
      handoverHistoryByWorker.set(workerId, {
        id: handoverHistoryByWorker.get(workerId)?.id || `${workerId}-${Date.now()}`,
        workerId,
        workerName: worker.name,
        workerPhone: worker.phone,
        serviceStartDate: startDateForHandover,
        serviceEndDate: null,
        reason: handoverMode === "handover" ? "인계" : "교체",
        reasonDetail: handoverNote,
        updatedAt: new Date().toISOString(),
      });
    }
    const finalPayload: Omit<ServiceUser, "id" | "createdAt" | "updatedAt"> = {
      ...handoverGate.payload,
      assignedHelperIds: arrays.ids,
      assigned_workers: arrays.ids,
      assignedHelperNames: arrays.names,
      assignedHelperPhones: arrays.phones,
      matchingHistory: Array.from(handoverHistoryByWorker.values()),
    };

    await update(handoverGate.userId, finalPayload);
    await syncUserToWorkers(handoverGate.userId, finalPayload, workers, handoverGate.prevHelperIds, updateWorker);

    if (handoverMode === "end") {
      for (const workerId of handoverGate.prevHelperIds) {
        if (handoverGate.addedHelperIds.includes(workerId)) continue;
        await updateWorker(workerId, {
          contractStatus: handoverWorkerStatus,
          serviceEndDate: handoverEndDate,
          retirementDate: handoverWorkerStatus === "퇴사" ? handoverEndDate : "",
          resignationDate: handoverWorkerStatus === "퇴사" ? handoverEndDate : "",
        });
      }
    }

    for (const workerId of activeAddedIds) {
      const worker = workers.find((w) => w.id === workerId);
      if (!worker) continue;
      await updateWorker(workerId, { contractStatus: "근무중", serviceStartDate: startDateForHandover, serviceEndDate: null, retirementDate: "", resignationDate: "" });
      await addMatchingHistory({
        type: "매칭",
        userId: handoverGate.userId,
        userName: finalPayload.name,
        userPhone: finalPayload.phone,
        workerId: worker.id,
        workerName: worker.name,
        workerPhone: worker.phone,
        date: finalPayload.serviceStartDate || new Date().toISOString().slice(0, 10),
        notes: handoverMode === "handover" ? `인계인수 교체: ${handoverNote}` : "기존 지원사 종료 후 신규 매칭",
      } as any);
    }

    for (const workerId of handoverGate.prevHelperIds) {
      if (activeAddedIds.includes(workerId)) continue;
      const worker = workers.find((w) => w.id === workerId);
      if (!worker) continue;
      await addMatchingHistory({
        type: "해제",
        userId: handoverGate.userId,
        userName: finalPayload.name,
        userPhone: finalPayload.phone,
        workerId: worker.id,
        workerName: worker.name,
        workerPhone: worker.phone,
        date: finalPayload.serviceStartDate || new Date().toISOString().slice(0, 10),
        endDate: handoverEndDate,
        notes: handoverMode === "handover" ? `인계인수 교체 종료: ${handoverNote}` : `기존 지원사 종료 처리 (${handoverWorkerStatus})`,
      } as any);
    }

    toast({ title: handoverMode === "handover" ? "인계인수 교체 완료" : "기존 지원사 종료 후 매칭 완료" });
    setHandoverGate(null);
    setHandoverNote("");
    setHandoverWorkerStatus("대기");
    setForm(emptyUser);
    setAgeInput("");
    setEditingId(null);
    setDialogOpen(false);
  };

  const openCleanupDialog = (user: ServiceUser & { id: string }) => {
    const today = new Date().toISOString().slice(0, 10);
    const actions = Object.fromEntries(
      (user.assignedHelperIds || []).map((workerId) => [workerId, { mode: "end" as const, endDate: today, workerStatus: "대기" as const }])
    );
    setCleanupTarget(user);
    setCleanupActions(actions);
  };

  const updateCleanupAction = (workerId: string, patch: Partial<MultiMatchCleanupAction>) => {
    setCleanupActions((prev) => ({
      ...prev,
      [workerId]: { ...(prev[workerId] || { mode: "end", endDate: new Date().toISOString().slice(0, 10), workerStatus: "대기" }), ...patch },
    }));
  };

  const cleanupWorkerAssignment = async (workerId: string) => {
    if (!cleanupTarget) return;
    const action = cleanupActions[workerId];
    const worker = workers.find((w) => w.id === workerId);
    if (!worker || !action) return;

    if (action.mode === "handover") {
      setCleanupTarget(null);
      navigate(`/handovers?${new URLSearchParams({ userId: cleanupTarget.id, prevWorkerId: worker.id }).toString()}`);
      return;
    }

    if (!action.endDate) {
      toast({ title: "서비스 종료일을 입력해주세요", variant: "destructive" });
      return;
    }
    const existingPeriod = getDocumentMatchingEntries(cleanupTarget).find((entry) => entry.workerId === workerId && !entry.serviceEndDate);
    if (existingPeriod?.serviceStartDate && action.endDate < existingPeriod.serviceStartDate) {
      toast({ title: "서비스 종료일을 확인해주세요", description: "종료일은 시작일보다 빠를 수 없습니다.", variant: "destructive" });
      return;
    }

    const nextIds = (cleanupTarget.assignedHelperIds || []).filter((id) => id !== workerId);
    const arrays = buildHelperArraysFromIds(nextIds, workers);
    const payload: Partial<ServiceUser> = {
      assignedHelperIds: arrays.ids,
      assigned_workers: arrays.ids,
      assignedHelperNames: arrays.names,
      assignedHelperPhones: arrays.phones,
    };
    await update(cleanupTarget.id, payload);
    await syncUserToWorkers(cleanupTarget.id, { ...cleanupTarget, ...payload }, workers, cleanupTarget.assignedHelperIds || [], updateWorker);
    await updateWorker(workerId, {
      contractStatus: action.workerStatus,
      serviceEndDate: action.endDate,
      retirementDate: action.workerStatus === "퇴사" ? action.endDate : "",
      resignationDate: action.workerStatus === "퇴사" ? action.endDate : "",
    });
    await addMatchingHistory({
      type: "해제",
      userId: cleanupTarget.id,
      userName: cleanupTarget.name,
      userPhone: cleanupTarget.phone,
      workerId: worker.id,
      workerName: worker.name,
      workerPhone: worker.phone,
      date: cleanupTarget.serviceStartDate || new Date().toISOString().slice(0, 10),
      endDate: action.endDate,
      notes: `1:다 매칭 정돈 - 종료 처리 (${action.workerStatus})`,
    } as any);

    const updatedTarget = { ...cleanupTarget, ...payload } as ServiceUser & { id: string };
    setCleanupTarget(updatedTarget.assignedHelperIds.length > 1 ? updatedTarget : null);
    if (detailTarget?.id === cleanupTarget.id) setDetailTarget(updatedTarget);
    toast({ title: "1:다 매칭 정돈 완료", description: `${worker.name} 지원사를 담당 목록에서 제외했습니다.` });
  };
  const confirmPendingOverwrite = async (proceed: boolean) => {
    if (!pendingOverwrite) return;
    const { existingId, payload } = pendingOverwrite;
    setPendingOverwrite(null);
    if (!proceed) {
      // create new record instead of overwriting
      const ref = await registrationHandwritingApi.register("이용자", registrationDraftId, payload as Record<string, unknown>);
      toast({ title: "신규 등록 완료 (덮어쓰기 거부)" });
      if (ref?.id) {
        await syncUserToWorkers(ref.id, payload, workers, [], updateWorker);
      }
      return;
    }
    await update(existingId, payload);
    toast({ title: "기존 데이터 덮어쓰기 완료" });
    await syncUserToWorkers(existingId, payload, workers, [], updateWorker);
  };

  const handleDelete = async () => {
    if (!deleteTarget?.id) return;
    const prevHelperIds = deleteTarget.assignedHelperIds || [];
    await syncUserToWorkers(
      deleteTarget.id,
      { name: deleteTarget.name, phone: deleteTarget.phone, assignedHelperIds: [] },
      workers,
      prevHelperIds,
      updateWorker
    );
    for (const log of matchingLogs.filter((record) => record.userId === deleteTarget.id && record.id)) {
      await removeMatchingHistory(log.id as string);
    }
    await remove(deleteTarget.id);
    toast({ title: "삭제 완료", description: `${deleteTarget.name} 님의 정보와 연결된 매칭 이력을 정리했습니다.` });
    setDeleteTarget(null);
  };

  const handleQuickWorkerSave = async () => {
    if (!quickWorkerForm.name.trim() || !quickWorkerForm.phone.trim()) {
      toast({ title: "입력 확인", description: "활동지원사 이름과 연락처를 입력해 주세요.", variant: "destructive" });
      return;
    }
    const startDate = quickWorkerForm.serviceStartDate || form.serviceStartDate || new Date().toISOString().slice(0, 10);
    const payload: Omit<Worker, "id" | "createdAt" | "updatedAt"> = {
      ...quickWorkerForm,
      name: quickWorkerForm.name.trim(),
      phone: quickWorkerForm.phone.trim(),
      serviceStartDate: startDate,
      contractStatus: "근무중",
    };
    const ref = await addWorker(payload as Omit<Worker, "id">);
    const newWorkerId = ref.id;
    setForm((f) => ({
      ...f,
      serviceStartDate: f.serviceStartDate || startDate,
      assignedHelperIds: Array.from(new Set([...(f.assignedHelperIds || []), newWorkerId])),
    }));
    setQuickWorkerForm((f) => ({ ...f, name: "", phone: "", address: "", residenceArea: "", preferredArea: "", serviceStartDate: "" }));
    setQuickWorkerOpen(false);
    toast({ title: "활동지원사 등록 완료", description: `${payload.name} 님을 담당 활동지원사로 선택했습니다.` });
  };

  const handleBulkConfirm = async (items: Omit<ServiceUser, "id" | "createdAt" | "updatedAt">[]) => {
    try {
      console.log("[UserManagement] bulk confirm start:", items.length);
      // detect conflicts by composite key
      const existingKeys = new Set(
        users.map((u) => makeUniqueKey(u.name, u.phone, getIdentityFallbackContext(u as any)))
      );
      const conflictEntries = items
        .map((it) => {
          const key = makeUniqueKey(it.name, it.phone, getIdentityFallbackContext(it as any));
          if (!existingKeys.has(key)) return null;
          const existing = users.find((u) => makeUniqueKey(u.name, u.phone, getIdentityFallbackContext(u as any)) === key);
          return {
            id: `${key}-${Math.random().toString(36).slice(2,8)}`,
            itemKey: key,
            label: `${it.name || "이름 없음"}${it.phone ? ` (${it.phone})` : ""}`,
            existingName: existing?.name,
            action: "skip" as const,
          };
        })
        .filter(Boolean) as Array<{
          id: string;
          itemKey: string;
          label: string;
          existingName?: string;
          action: "overwrite" | "skip";
        }>;

      if (conflictEntries.length > 0) {
        setBulkConflicts(Array.from(new Set(conflictEntries.map((entry) => entry.itemKey))));
        setPendingBulkItems(items);
        setBulkConflictPreview(conflictEntries);
        return null;
      }

      return await upsertByNamePhoneBatch({
        collectionName: USERS_COLLECTION,
        items,
        existing: users,
        beforeSave: geocodeIfNeeded,
        onSaved: async (userId, item, isUpdate) => {
          if (!item.assignedHelperIds?.length) return;
          const prev = isUpdate
            ? users.find((u) => u.id === userId)?.assignedHelperIds ?? []
            : [];
          await syncUserToWorkers(userId, item, workers, prev, updateWorker);
        },
      });
    } catch (e: any) {
      console.error("[UserManagement] 업로드 확정 처리 중 치명적 에러:", e);
      alert(
        `❌ 업로드 준비 중 오류 발생!\n` +
          `이 단계에서 코드가 멈췄습니다: 이용자 업로드 확정(handleBulkConfirm)\n` +
          `사유: ${e?.message ?? String(e)}\n` +
          (e?.stack ? `\n[stack]\n${e.stack}` : "")
      );
      throw e;
    }
  };

  const confirmBulkOverwrite = async (proceed: boolean) => {
    if (!bulkConflicts) return;
    setBulkConflicts(null);
    const items = pendingBulkItems;
    setPendingBulkItems(null);
    setBulkConflictPreview([]);
    if (!proceed || !items) return;
    try {
      let inserted = 0;
      let updated = 0;
      let skipped = 0;
      const conflictMap = new Map(bulkConflictPreview.map((entry) => [entry.itemKey, entry]));

      for (const item of items) {
        const itemKey = makeUniqueKey(item.name, item.phone, getIdentityFallbackContext(item as any));
        const conflict = conflictMap.get(itemKey);
        if (conflict?.action === "skip") {
          skipped += 1;
          continue;
        }

        const payload = await geocodeIfNeeded(item);
        const existing = users.find((u) => makeUniqueKey(u.name, u.phone, getIdentityFallbackContext(u as any)) === itemKey);
        if (existing?.id) {
          // 이전 업로드 양식의 빈 소득구간은 기존 값을 지우지 않는다.
          const updatePayload = { ...payload, voucherIncomeType: preserveVoucherIncome(payload.voucherIncomeType, existing.voucherIncomeType) };
          await update(existing.id, updatePayload as Omit<ServiceUser, "id" | "createdAt" | "updatedAt">);
          updated += 1;
          await syncUserToWorkers(existing.id, updatePayload as Omit<ServiceUser, "id" | "createdAt" | "updatedAt">, workers, existing.assignedHelperIds ?? [], updateWorker);
        } else {
          const ref = await add(payload as Omit<ServiceUser, "id">);
          inserted += 1;
          await syncUserToWorkers(ref.id, payload as Omit<ServiceUser, "id" | "createdAt" | "updatedAt">, workers, [], updateWorker);
        }
      }

      toast({
        title: "일괄 업로드 완료",
        description: `신규 ${inserted}건 · 수정 ${updated}건 · 건너뜀 ${skipped}건`,
      });
      return { inserted, updated, skipped };
    } catch (e) {
      console.error("bulk overwrite error", e);
    }
  };

  const mapUserRows = (sheet: ParsedSheet) => {
    try {
      console.log("[UserManagement] mapUserRows start");
      return rowsToEntities(sheet, (row, headerMap) => {
        const entity = rowToServiceUser(row, headerMap, workers);
        if (!entity.name && !entity.phone) return null;
        if (entity.voucherIncomeType && users.some((user) => makeUniqueKey(user.name, user.phone, getIdentityFallbackContext(user as any)) === makeUniqueKey(entity.name, entity.phone, getIdentityFallbackContext(entity as any)))) {
          throw new Error("기존 이용자의 소득구간은 다른 정보가 덮어쓰이지 않도록 ‘일괄 정보 업데이트 (Excel/CSV)’에서 입력해주세요.");
        }
        return entity;
      });
    } catch (e: any) {
      console.error("[UserManagement] 엑셀 파싱/매핑 중 치명적 에러:", e);
      alert(
        `❌ 업로드 준비 중 오류 발생!\n` +
          `이 단계에서 코드가 멈췄습니다: 이용자 엑셀 매핑(mapUserRows)\n` +
          `사유: ${e?.message ?? String(e)}\n` +
          (e?.stack ? `\n[stack]\n${e.stack}` : "")
      );
      return [];
    }
  };

  const getUserPreviewValue = (item: Omit<ServiceUser, "id">, key: FieldKey): string => {
    const map: Record<string, string | number> = {
      name: item.name,
      residentNumber: item.residentNumber || "",
      gender: item.gender,
      phone: item.phone,
      age: item.age,
      disabilityType: item.disabilityType,
      voucherTier: item.voucherTier,
      voucherIncomeType: item.voucherIncomeType || "",
      address: item.address,
      assignedHelperName: item.assignedHelperNames?.join(", "),
      assignedHelperPhone: item.assignedHelperPhones?.join(", "),
      contractStatus: item.contractStatus,
      terminationReason: item.terminationReason,
      smoking: item.environmentTags?.includes("흡연") ? "예" : "아니오",
    };
    return String(map[key] ?? "");
  };

  const getDocumentMatchingEntries = (user: ServiceUser & { id: string }): DocumentMatchingHistoryEntry[] => {
    const byWorker = new Map<string, DocumentMatchingHistoryEntry>();
    const today = new Date().toISOString().slice(0, 10);

    for (const entry of user.matchingHistory || []) {
      if (hasFailureWithoutSuccess(matchingLogs, user.id, entry.workerId, entry.serviceStartDate)) continue;
      if (!entry.workerId) continue;
      const worker = workers.find((w) => w.id === entry.workerId);
      byWorker.set(entry.workerId, {
        id: entry.id || `${entry.workerId}-${entry.serviceStartDate || today}`,
        workerId: entry.workerId,
        workerName: entry.workerName || worker?.name || "",
        workerPhone: entry.workerPhone || worker?.phone || "",
        serviceStartDate: entry.serviceStartDate || user.serviceStartDate || today,
        serviceEndDate: entry.serviceEndDate ?? null,
        reason: entry.reason || "추가",
        reasonDetail: entry.reasonDetail || "",
        updatedAt: entry.updatedAt,
      });
    }

    const logsByWorker = new Map<string, MatchingHistoryRecord & { id?: string }>();
    for (const log of matchingLogs
      .filter((record) => record.userId === user.id && !!record.workerId && record.type === "매칭")
      .sort((a, b) => getComparableDateValue(b.date).localeCompare(getComparableDateValue(a.date)))) {
      if (log.workerId && !logsByWorker.has(log.workerId)) logsByWorker.set(log.workerId, log);
    }

    for (const workerId of user.assignedHelperIds || []) {
      const worker = workers.find((w) => w.id === workerId);
      const existing = byWorker.get(workerId);
      const matchingLog = logsByWorker.get(workerId);
      const inferredStartDate = existing?.serviceStartDate || matchingLog?.date || user.serviceStartDate || today;
      if (hasFailureWithoutSuccess(matchingLogs, user.id, workerId, inferredStartDate)) continue;
      const existingEnded = existing && existing.serviceEndDate !== null && existing.serviceEndDate !== "";
      byWorker.set(workerId, {
        id: existing?.id || `${workerId}-${user.serviceStartDate || today}`,
        workerId,
        workerName: existing?.workerName || worker?.name || user.assignedHelperNames?.[(user.assignedHelperIds || []).indexOf(workerId)] || "",
        workerPhone: existing?.workerPhone || worker?.phone || user.assignedHelperPhones?.[(user.assignedHelperIds || []).indexOf(workerId)] || "",
        serviceStartDate: existing?.serviceStartDate || matchingLog?.date || user.serviceStartDate || today,
        serviceEndDate: existingEnded ? existing.serviceEndDate : matchingLog?.endDate || null,
        reason: existing?.reason || matchingLog?.reason || "추가",
        reasonDetail: existing?.reasonDetail || matchingLog?.reasonDetail || matchingLog?.notes || "",
        updatedAt: existing?.updatedAt,
      });
    }

    for (const log of matchingLogs.filter((record) => record.userId === user.id && record.type === "매칭")) {
      if (!log.workerId || byWorker.has(log.workerId)) continue;
      byWorker.set(log.workerId, {
        id: log.id || `${log.workerId}-${log.date || today}`,
        workerId: log.workerId,
        workerName: log.workerName,
        workerPhone: log.workerPhone,
        serviceStartDate: log.date || today,
        serviceEndDate: log.endDate || (log.type === "해제" ? today : null),
        reason: log.reason || (log.type === "해제" ? "종료" : "추가"),
        reasonDetail: log.reasonDetail || log.notes || "",
        updatedAt: undefined,
      });
    }

    const latestEndByWorker = new Map<string, string>();
    for (const log of matchingLogs.filter((record) => record.userId === user.id && !!record.workerId && (record.type === "해제" || !!record.endDate))) {
      const endDate = log.endDate || log.date;
      if (!endDate || !log.workerId) continue;
      const current = latestEndByWorker.get(log.workerId);
      if (!current || getComparableDateValue(endDate) > getComparableDateValue(current)) latestEndByWorker.set(log.workerId, endDate);
    }
    for (const [workerId, entry] of byWorker.entries()) {
      const recordedEnd = latestEndByWorker.get(workerId);
      const fallbackEnd = user.contractStatus === "계약해지" ? user.resignationDate : undefined;
      const effectiveEnd = recordedEnd && getComparableDateValue(recordedEnd) >= getComparableDateValue(entry.serviceStartDate)
        ? recordedEnd
        : fallbackEnd && getComparableDateValue(fallbackEnd) >= getComparableDateValue(entry.serviceStartDate)
          ? fallbackEnd
          : entry.serviceEndDate;
      if (effectiveEnd !== entry.serviceEndDate) byWorker.set(workerId, { ...entry, serviceEndDate: effectiveEnd || null });
    }
    return Array.from(byWorker.values()).sort((a, b) => {
      const activeDiff = Number(a.serviceEndDate !== null) - Number(b.serviceEndDate !== null);
      if (activeDiff !== 0) return activeDiff;
      return getComparableDateValue(b.serviceStartDate).localeCompare(getComparableDateValue(a.serviceStartDate));
    });
  };


  const getAllMatchingEntries = (user: ServiceUser & { id: string }): DocumentMatchingHistoryEntry[] => {
    const stored = (user.matchingHistory || []).map((entry) => ({ ...entry, serviceEndDate: entry.serviceEndDate ?? null, workerName: entry.workerName || workers.find((worker) => worker.id === entry.workerId)?.name || "", workerPhone: entry.workerPhone || workers.find((worker) => worker.id === entry.workerId)?.phone || "" }));
    const derived = getDocumentMatchingEntries(user).filter((entry) => !stored.some((item) => item.workerId === entry.workerId));
    return [...stored, ...derived];
  };

  const getCurrentMatchingEntry = (user: ServiceUser & { id: string }): DocumentMatchingHistoryEntry | null => {
    const active = getDocumentMatchingEntries(user)
      .filter((entry) => entry.serviceEndDate === null || entry.serviceEndDate === "")
      .sort((a, b) => getComparableDateValue(b.serviceStartDate).localeCompare(getComparableDateValue(a.serviceStartDate)));
    return active[0] || null;
  };

  const formatCurrentHelper = (user: ServiceUser & { id: string }): string => {
    const current = getCurrentMatchingEntry(user);
    if (!current) return "";
    const last4 = String(current.workerPhone || "").replace(/\D/g, "").slice(-4);
    return last4 ? `${current.workerName}(${last4})` : current.workerName;
  };

  const renderHelperHistory = (user: ServiceUser & { id: string }) => {
    const segments = buildServiceProviderHistorySegments(
      getAllMatchingEntries(user),
    );
    if (!segments.length) return <span>없음</span>;
    return (
      <span className="inline-flex flex-wrap items-center gap-1 align-middle">
        {segments.map((segment, index) => (
          <span key={`${segment.key}-${segment.startDate}`} className="inline-flex items-center gap-1">
            {index > 0 && <span className="font-semibold text-muted-foreground">→</span>}
            <span className={segment.isCurrent
              ? "inline-flex items-center gap-1 rounded-md border border-emerald-300 bg-emerald-50 px-1.5 py-0.5 font-bold text-emerald-800 shadow-sm"
              : "inline-flex items-center"
            }>
              {segment.label}
              {segment.isCurrent && (
                <span className="rounded-full bg-emerald-600 px-1.5 py-0.5 text-[10px] font-bold leading-none text-white">
                  현재
                </span>
              )}
            </span>
          </span>
        ))}
      </span>
    );
  };
  const resetMatchingPeriodDrafts = (user: ServiceUser & { id: string }) => {
    const next = Object.fromEntries(
      getDocumentMatchingEntries(user).map((entry) => [
        entry.workerId,
        {
          serviceStartDate: entry.serviceStartDate || "",
          serviceEndDate: entry.serviceEndDate || "",
          isCurrent: entry.serviceEndDate === null || entry.serviceEndDate === "",
          workerStatus: "대기" as const,
          reason: entry.reason || "추가",
          reasonDetail: entry.reasonDetail || "",
        },
      ])
    );
    setMatchingPeriodDrafts(next);
  };

  const openServiceCloseDialog = (user: ServiceUser & { id: string }, entry: DocumentMatchingHistoryEntry) => {
    const draft = matchingPeriodDrafts[entry.workerId];
    setServiceCloseTarget({ user, entry });
    setServiceCloseForm({
      endDate: draft?.serviceEndDate || entry.serviceEndDate || new Date().toISOString().slice(0, 10),
      workerStatus: draft?.workerStatus || "대기",
      reason: "종료",
      reasonDetail: draft?.reasonDetail || "",
    });
  };

  const openSuccessorHandover = (user: ServiceUser & { id: string }, entry: DocumentMatchingHistoryEntry) => {
    if (!entry.workerId || !entry.serviceEndDate) return;
    const query = new URLSearchParams({ userId: user.id, oldWorkerId: entry.workerId, endDate: entry.serviceEndDate });
    navigate(`/handover/new?${query.toString()}`);
  };

  const finalizeServiceClose = async () => {
    if (!serviceCloseTarget) return;
    if (!serviceCloseForm.endDate) {
      toast({ title: "서비스 종료일을 입력해주세요", variant: "destructive" });
      return;
    }
    const { user, entry } = serviceCloseTarget;
    if (entry.serviceStartDate && serviceCloseForm.endDate < entry.serviceStartDate) {
      toast({ title: "서비스 종료일을 확인해주세요", description: "종료일은 시작일보다 빠를 수 없습니다.", variant: "destructive" });
      return;
    }
    const worker = workers.find((w) => w.id === entry.workerId);
    if (!worker) return;

    const existingEntries = getDocumentMatchingEntries(user);
    const closedEntry: DocumentMatchingHistoryEntry = {
      ...entry,
      workerName: worker.name,
      workerPhone: worker.phone,
      serviceStartDate: entry.serviceStartDate || user.serviceStartDate || new Date().toISOString().slice(0, 10),
      serviceEndDate: serviceCloseForm.endDate,
      reason: serviceCloseForm.reason,
      reasonDetail: serviceCloseForm.reasonDetail,
      updatedAt: new Date().toISOString(),
    };
    const nextHistory = [
      ...existingEntries.filter((item) => item.workerId !== entry.workerId),
      closedEntry,
    ];
    const nextActiveIds = nextHistory
      .filter((item) => item.workerId !== entry.workerId && (item.serviceEndDate === null || item.serviceEndDate === ""))
      .sort((a, b) => getComparableDateValue(b.serviceStartDate).localeCompare(getComparableDateValue(a.serviceStartDate)))
      .slice(0, 1)
      .map((item) => item.workerId);
    const arrays = buildHelperArraysFromIds(nextActiveIds, workers);
    const payload: Partial<ServiceUser> = {
      assignedHelperIds: arrays.ids,
      assigned_workers: arrays.ids,
      assignedHelperNames: arrays.names,
      assignedHelperPhones: arrays.phones,
      matchingHistory: nextHistory,
      contractStatus: user.contractStatus === "계약해지" || user.contractStatus === "타기관 계약" || user.contractStatus === "보류"
        ? user.contractStatus
        : arrays.ids.length > 0
          ? "서비스중"
          : "작성중",
    };

    await update(user.id, payload);
    await syncUserToWorkers(user.id, { ...user, ...payload }, workers, user.assignedHelperIds || [], updateWorker);
    await updateWorker(entry.workerId, {
      contractStatus: serviceCloseForm.workerStatus,
      serviceEndDate: serviceCloseForm.endDate,
      retirementDate: serviceCloseForm.workerStatus === "퇴사" ? serviceCloseForm.endDate : "",
      resignationDate: serviceCloseForm.workerStatus === "퇴사" ? serviceCloseForm.endDate : "",
    });
    await addMatchingHistory({
      type: "해제",
      userId: user.id,
      userName: user.name,
      userPhone: user.phone,
      workerId: entry.workerId,
      workerName: worker.name,
      workerPhone: worker.phone,
      date: closedEntry.serviceStartDate,
      endDate: serviceCloseForm.endDate,
      reason: serviceCloseForm.reason,
      reasonDetail: serviceCloseForm.reasonDetail,
      notes: serviceCloseForm.reasonDetail || serviceCloseForm.reason,
    } as any);

    const updatedUser = { ...user, ...payload } as ServiceUser & { id: string };
    if (detailTarget?.id === user.id) setDetailTarget(updatedUser);
    if (editingId === user.id) setForm((prev) => ({ ...prev, ...payload }));
    resetMatchingPeriodDrafts(updatedUser);
    setServiceCloseTarget(null);
    setPostServiceEndTarget({
      userId: user.id,
      workerId: entry.workerId,
      endDate: serviceCloseForm.endDate,
    });
    toast({ title: "서비스 종료/교체 처리 완료", description: `${worker.name} 지원사를 현재 담당에서 제외했습니다.` });
  };
  const showPeriodError = (title: string, description: string, targetId: string) => {
    const showTarget = () => {
      const target = document.getElementById(targetId);
      if (!target) return;
      target.scrollIntoView({ behavior: "smooth", block: "center" });
      target.classList.add("ring-2", "ring-red-500", "ring-offset-2", "rounded-md");
      target.querySelector<HTMLInputElement>("input")?.focus({ preventScroll: true });
      window.setTimeout(() => target.classList.remove("ring-2", "ring-red-500", "ring-offset-2", "rounded-md"), 5000);
    };
    toast({
      title, description, variant: "destructive", className: "cursor-pointer",
      onClick: (event) => { if (!(event.target instanceof Element) || !event.target.closest("button")) showTarget(); },
      action: <ToastAction altText="수정할 위치 보기" onClick={showTarget}>위치 보기</ToastAction>,
    });
  };
  const savePeriodCorrection = async () => {
    if (!periodEdit || periodSaving) return;
    const { userId, entry, start, end } = periodEdit;
    if (!isValidServicePeriod(start, end)) {
      showPeriodError("서비스 기간을 확인해주세요", "시작일을 입력하고 종료일이 시작일보다 빠르지 않도록 해주세요.", "matching-period-editor");
      return;
    }
    setPeriodSaving(true);
    try {
      const matches = await getDocs(query(collection(db, MATCHING_HISTORY_COLLECTION), where("userId", "==", userId)));
      const relevant = matches.docs.filter((snapshot) => {
        const log = snapshot.data();
        return log.periodCorrectionVoided !== true && log.workerId === entry.workerId && (log.type === "매칭" || log.type === "해제") && log.date === entry.serviceStartDate;
      });
      const matching = relevant.filter((snapshot) => snapshot.data().type === "매칭");
      const closing = relevant.filter((snapshot) => snapshot.data().type === "해제");
      const ambiguousClosing = entry.serviceEndDate && matches.docs.some((snapshot) => {
        const log = snapshot.data();
        return log.periodCorrectionVoided !== true && log.workerId === entry.workerId && log.type === "해제" && log.endDate === entry.serviceEndDate && log.date !== entry.serviceStartDate;
      });
      if (matching.length > 1 || closing.length > 1 || relevant.length === 0 || ambiguousClosing || (entry.serviceEndDate && closing.some((snapshot) => snapshot.data().endDate && snapshot.data().endDate !== entry.serviceEndDate))) {
        throw new Error("연결된 매칭 이력을 하나의 기간으로 확인할 수 없습니다. 이력 목록을 확인해주세요.");
      }
      const userRef = doc(db, USERS_COLLECTION, userId);
      const workerRef = doc(db, WORKERS_COLLECTION, entry.workerId);
      const savedUserPatch = await runTransaction(db, async (transaction) => {
        const [userSnapshot, workerSnapshot, ...logSnapshots] = await Promise.all([
          transaction.get(userRef), transaction.get(workerRef), ...relevant.map((snapshot) => transaction.get(snapshot.ref)),
        ]);
        if (!userSnapshot.exists() || !workerSnapshot.exists()) throw new Error("이용자 또는 활동지원사 정보를 찾을 수 없습니다.");
        if (logSnapshots.some((snapshot, index) => !snapshot.exists() || snapshot.data()?.date !== relevant[index].data().date || snapshot.data()?.endDate !== relevant[index].data().endDate)) throw new Error("이력이 다른 곳에서 변경되었습니다. 새로고침 후 다시 시도해주세요.");
        const history = Array.isArray(userSnapshot.data().matchingHistory) ? userSnapshot.data().matchingHistory as DocumentMatchingHistoryEntry[] : [];
        const indices = history.map((item, index) => item.workerId === entry.workerId && item.serviceStartDate === entry.serviceStartDate ? index : -1).filter((index) => index >= 0);
        if (indices.length > 1) throw new Error("같은 기간의 이력이 여러 개여서 자동 수정할 수 없습니다.");
        const nextEntry = { ...(indices.length ? history[indices[0]] : entry), serviceStartDate: start, serviceEndDate: end || null, updatedAt: new Date().toISOString() };
        const nextHistory = indices.length ? history.map((item, index) => index === indices[0] ? nextEntry : item) : [...history, nextEntry];
        const workerHistory = Array.isArray(workerSnapshot.data().matchingHistory) ? workerSnapshot.data().matchingHistory as DocumentMatchingHistoryEntry[] : [];
        const workerEntries = workerHistory.filter((item) => item.id === entry.id && item.serviceStartDate === entry.serviceStartDate);
        if (workerEntries.length > 1) throw new Error("활동지원사 이력에 같은 기록이 여러 개여서 자동 수정할 수 없습니다.");
        const userData = userSnapshot.data() as ServiceUser;
        const workerData = workerSnapshot.data() as Worker;
        const wasActive = !entry.serviceEndDate;
        const isActive = !end;
        const userPatch: Record<string, unknown> = { matchingHistory: nextHistory, updatedAt: serverTimestamp() };
        const workerPatch: Record<string, unknown> = { updatedAt: serverTimestamp() };
        if (wasActive !== isActive) {
          const helperIds = [...(userData.assignedHelperIds || userData.assigned_workers || [])];
          const userIds = [...(workerData.assignedUserIds || workerData.assigned_users || [])];
          const helperNames = [...(userData.assignedHelperNames || [])];
          const helperPhones = [...(userData.assignedHelperPhones || [])];
          const userNames = [...(workerData.assignedUserNames || [])];
          const userPhones = [...(workerData.assignedUserPhones || [])];
          const helperIndex = helperIds.indexOf(entry.workerId);
          const userIndex = userIds.indexOf(userId);
          if ((helperIndex >= 0) !== (userIndex >= 0) || (isActive && helperIndex >= 0) || (!isActive && helperIndex < 0)) throw new Error("현재 배정 정보와 기간 이력이 일치하지 않습니다. 담당 배정을 먼저 확인해주세요.");
          while (helperNames.length < helperIds.length) helperNames.push("");
          while (helperPhones.length < helperIds.length) helperPhones.push("");
          while (userNames.length < userIds.length) userNames.push("");
          while (userPhones.length < userIds.length) userPhones.push("");
          if (isActive) {
            if (isWorkerRetired(workerData) || ["계약해지", "타기관 계약", "보류"].includes(userData.contractStatus)) throw new Error("퇴사 지원사 또는 종결·보류 이용자는 바로 재배정할 수 없습니다. 상태를 먼저 확인해주세요.");
            const nextIds = Array.from(new Set([...helperIds, entry.workerId]));
            const schedules = { ...(userData.assignmentSchedules || {}), [entry.workerId]: entry.serviceSchedule || userData.assignmentSchedules?.[entry.workerId] || [] };
            if (nextIds.length > 1 && (getMissingAssignmentScheduleIds(nextIds, schedules).length || findAssignmentScheduleConflict(nextIds, schedules))) throw new Error("담당 지원사의 서비스 시간 누락 또는 중복이 있습니다. 시간표를 먼저 확인해주세요.");
            if (helperIndex < 0) { helperIds.push(entry.workerId); helperNames.push(workerData.name || entry.workerName); helperPhones.push(workerData.phone || entry.workerPhone); }
            if (userIndex < 0) { userIds.push(userId); userNames.push(userData.name || ""); userPhones.push(userData.phone || ""); }
            userPatch.assignmentSchedules = schedules;
          } else {
            if (helperIndex >= 0) { helperIds.splice(helperIndex, 1); helperNames.splice(helperIndex, 1); helperPhones.splice(helperIndex, 1); }
            if (userIndex >= 0) { userIds.splice(userIndex, 1); userNames.splice(userIndex, 1); userPhones.splice(userIndex, 1); }
            const schedules = { ...(userData.assignmentSchedules || {}) };
            delete schedules[entry.workerId];
            userPatch.assignmentSchedules = schedules;
          }
          Object.assign(userPatch, { assignedHelperIds: helperIds, assigned_workers: helperIds, assignedHelperNames: helperNames, assignedHelperPhones: helperPhones });
          if (!["계약해지", "타기관 계약", "보류"].includes(userData.contractStatus)) userPatch.contractStatus = helperIds.length ? "서비스중" : "대기";
          Object.assign(workerPatch, { assignedUserIds: userIds, assigned_users: userIds, assignedUserNames: userNames, assignedUserPhones: userPhones });
          if (!isWorkerRetired(workerData)) Object.assign(workerPatch, { contractStatus: userIds.length ? "근무중" : "대기", waitingForMatch: userIds.length === 0, serviceEndDate: userIds.length ? null : end || null });
        }
        if (workerEntries.length === 1) workerPatch.matchingHistory = workerHistory.map((item) => item === workerEntries[0] ? { ...item, serviceStartDate: start, serviceEndDate: end || null, updatedAt: nextEntry.updatedAt } : item);
        transaction.update(userRef, userPatch);
        if (Object.keys(workerPatch).length > 1) transaction.update(workerRef, workerPatch);
        for (const snapshot of logSnapshots) {
          const log = snapshot.data()!;
          transaction.update(snapshot.ref, { ...correctedPeriodLog(log.type, start, end, matching.length > 0, closing.length > 0, log.endDate), updatedAt: serverTimestamp() });
        }
        return { ...userPatch, updatedAt: undefined } as Partial<ServiceUser>;
      });
      setDetailTarget((current) => current?.id === userId ? { ...current, ...savedUserPatch } : current);
      if (editingId === userId) setForm((current) => ({ ...current, ...savedUserPatch }));
      setPeriodEdit(null);
      toast({ title: "서비스 기간 수정 완료", description: "이용자와 활동지원사의 공통 매칭 이력에 반영했습니다." });
    } catch (error) {
      showPeriodError("서비스 기간을 수정하지 못했습니다", error instanceof Error ? error.message : "다시 시도해주세요.", "matching-period-editor");
    } finally {
      setPeriodSaving(false);
    }
  };

  const cancelMatchingRegistration = async (user: ServiceUser & { id: string }, entry: DocumentMatchingHistoryEntry) => {
    if (periodSaving) return;
    if (!window.confirm(`${entry.workerName || "활동지원사"}의 ${entry.serviceStartDate || "시작일 미등록"} 매칭 등록을 취소하시겠습니까?\n이용자와 활동지원사 양쪽에서 해당 연결을 정리합니다. 활동지원사와 이용자 자체는 삭제되지 않습니다.`)) return;
    setPeriodSaving(true);
    try {
      const result = await getDocs(query(collection(db, MATCHING_HISTORY_COLLECTION), where("userId", "==", user.id)));
      const related = result.docs.filter((snapshot) => {
        const data = snapshot.data();
        return data.periodCorrectionVoided !== true && data.workerId === entry.workerId && (data.type === "매칭" || data.type === "해제") && data.date === entry.serviceStartDate;
      });
      if (related.length > 2 || related.filter((item) => item.data().type === "매칭").length > 1 || related.filter((item) => item.data().type === "해제").length > 1) throw new Error("동일한 기간의 매칭 이력이 여러 개여서 자동 취소할 수 없습니다.");
      const userRef = doc(db, USERS_COLLECTION, user.id);
      const workerRef = doc(db, WORKERS_COLLECTION, entry.workerId);
      const patch = await runTransaction(db, async (transaction) => {
        const [userDoc, workerDoc, ...logs] = await Promise.all([transaction.get(userRef), transaction.get(workerRef), ...related.map((item) => transaction.get(item.ref))]);
        if (!userDoc.exists() || !workerDoc.exists()) throw new Error("이용자 또는 활동지원사 정보를 찾을 수 없습니다.");
        if (logs.some((item, index) => !item.exists() || item.data()?.date !== related[index].data().date || item.data()?.type !== related[index].data().type || item.data()?.periodCorrectionVoided === true)) throw new Error("이력이 변경되었습니다. 새로고침 후 다시 시도해주세요.");
        const userData = userDoc.data() as ServiceUser;
        const workerData = workerDoc.data() as Worker;
        const history = Array.isArray(userData.matchingHistory) ? userData.matchingHistory : [];
        const target = history.filter((item) => item.workerId === entry.workerId && item.serviceStartDate === entry.serviceStartDate);
        if (target.length > 1 || (target.length === 0 && related.length === 0)) throw new Error("취소할 매칭을 정확하게 확인할 수 없습니다. 새로고침 후 다시 시도해주세요.");
        const otherActive = history.some((item) => item.workerId === entry.workerId && item.serviceStartDate !== entry.serviceStartDate && !item.serviceEndDate);
        const isActive = !entry.serviceEndDate;
        if (isActive && otherActive) throw new Error("같은 지원사에 다른 진행 중인 이력이 있어 자동 취소할 수 없습니다.");
        const nextHistory = history.filter((item) => !(item.workerId === entry.workerId && item.serviceStartDate === entry.serviceStartDate));
        const userPatch: Record<string, unknown> = { matchingHistory: nextHistory, updatedAt: serverTimestamp() };
        const workerPatch: Record<string, unknown> = { updatedAt: serverTimestamp() };
        if (isActive) {
          const ids = [...(userData.assignedHelperIds || userData.assigned_workers || [])];
          const userIds = [...(workerData.assignedUserIds || workerData.assigned_users || [])];
          const helperIndex = ids.indexOf(entry.workerId);
          const userIndex = userIds.indexOf(user.id);
          if ((helperIndex >= 0) !== (userIndex >= 0)) throw new Error("양쪽의 현재 배정 정보가 일치하지 않습니다. 배정 정보를 먼저 확인해주세요.");
          if (helperIndex >= 0) {
            const names = [...(userData.assignedHelperNames || [])];
            const phones = [...(userData.assignedHelperPhones || [])];
            const userNames = [...(workerData.assignedUserNames || [])];
            const userPhones = [...(workerData.assignedUserPhones || [])];
            ids.splice(helperIndex, 1); names.splice(helperIndex, 1); phones.splice(helperIndex, 1);
            userIds.splice(userIndex, 1); userNames.splice(userIndex, 1); userPhones.splice(userIndex, 1);
            const schedules = { ...(userData.assignmentSchedules || {}) }; delete schedules[entry.workerId];
            Object.assign(userPatch, { assignedHelperIds: ids, assigned_workers: ids, assignedHelperNames: names, assignedHelperPhones: phones, assignmentSchedules: schedules });
            if (!["계약해지", "타기관 계약", "보류"].includes(userData.contractStatus)) userPatch.contractStatus = ids.length ? "서비스중" : "대기";
            Object.assign(workerPatch, { assignedUserIds: userIds, assigned_users: userIds, assignedUserNames: userNames, assignedUserPhones: userPhones });
            if (!isWorkerRetired(workerData)) Object.assign(workerPatch, { contractStatus: userIds.length ? "근무중" : "대기", waitingForMatch: userIds.length === 0 });
          }
        }
        const workerHistory = Array.isArray(workerData.matchingHistory) ? workerData.matchingHistory : [];
        const matchingWorkerEntries = workerHistory.filter((item) => item.id === entry.id && item.serviceStartDate === entry.serviceStartDate);
        if (matchingWorkerEntries.length > 1) throw new Error("활동지원사 이력이 중복되어 자동 취소할 수 없습니다.");
        if (matchingWorkerEntries.length === 1) workerPatch.matchingHistory = workerHistory.filter((item) => item !== matchingWorkerEntries[0]);
        transaction.update(userRef, userPatch);
        if (Object.keys(workerPatch).length > 1) transaction.update(workerRef, workerPatch);
        for (const log of logs) transaction.update(log.ref, { periodCorrectionVoided: true, updatedAt: serverTimestamp() });
        return { ...userPatch, updatedAt: undefined } as Partial<ServiceUser>;
      });
      setDetailTarget((current) => current?.id === user.id ? { ...current, ...patch } : current);
      if (editingId === user.id) setForm((current) => ({ ...current, ...patch }));
      setPeriodEdit(null);
      toast({ title: "매칭 등록 취소 완료", description: "다시 등록하려면 매칭 이력의 ‘기록 추가’를 이용해주세요." });
    } catch (error) {
      toast({ title: "매칭 등록을 취소하지 못했습니다", description: error instanceof Error ? error.message : "다시 시도해주세요.", variant: "destructive" });
    } finally {
      setPeriodSaving(false);
    }
  };

  const renderMatchingPeriodEditor = (user: ServiceUser & { id: string }) => {
    const entries = getAllMatchingEntries(user)
      .sort((a, b) => getComparableDateValue(b.serviceStartDate).localeCompare(getComparableDateValue(a.serviceStartDate)));
    if (entries.length === 0) return <p className="text-sm text-muted-foreground">연결된 활동지원사가 없습니다.</p>;
    return (
      <div className="space-y-3">
        <p className="text-xs text-muted-foreground">기간 수정은 이용자와 활동지원사의 매칭 이력에 함께 반영됩니다.</p>
        {entries.map((entry) => {
          const isCurrent = entry.serviceEndDate === null || entry.serviceEndDate === "";
          return (
            <div key={`${entry.workerId}-${entry.serviceStartDate}`} className="rounded-lg border p-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="font-medium">{entry.workerName || entry.workerId}</p>
                  <p className="text-xs text-muted-foreground">{entry.workerPhone || "연락처 없음"}</p>
                  <p className="mt-2 text-sm">{entry.serviceStartDate || "시작일 미등록"} ~ {isCurrent ? "서비스 중" : entry.serviceEndDate}</p>
                  {(entry.reason || entry.reasonDetail) && <p className="mt-1 text-xs text-muted-foreground">{[entry.reason, entry.reasonDetail].filter(Boolean).join(" · ")}</p>}
                </div>
                <div className="flex flex-col items-end gap-2">
                  <Badge variant={isCurrent ? "default" : "secondary"}>{isCurrent ? "서비스 중" : "종료 이력"}</Badge>
                  <Button size="sm" variant="outline" type="button" onClick={() => setPeriodEdit({ userId: user.id, entry, start: entry.serviceStartDate || "", end: entry.serviceEndDate || "" })}>기간 수정</Button>
                  <Button size="sm" variant="outline" type="button" disabled={periodSaving} onClick={() => void cancelMatchingRegistration(user, entry)}>매칭 등록 취소</Button>
                  {isCurrent && <Button size="sm" variant="outline" onClick={() => openServiceCloseDialog(user, entry)}>서비스 종료/교체</Button>}
                  {!isCurrent && entry.serviceEndDate && <Button size="sm" variant="outline" onClick={() => openSuccessorHandover(user, entry)}>후임 인계인수 작성</Button>}
                </div>
              </div>
              {periodEdit?.userId === user.id && periodEdit.entry.workerId === entry.workerId && periodEdit.entry.serviceStartDate === entry.serviceStartDate && (
                <div id="matching-period-editor" className="mt-3 flex flex-wrap items-end gap-3 border-t pt-3">
                  <div><Label>시작일</Label><Input type="date" value={periodEdit.start} onChange={(event) => setPeriodEdit((current) => current && { ...current, start: event.target.value })} /></div>
                  <div><Label>종료일 (비우면 서비스 중)</Label><Input type="date" min={periodEdit.start || undefined} value={periodEdit.end} onChange={(event) => setPeriodEdit((current) => current && { ...current, end: event.target.value })} /></div>
                  <Button type="button" size="sm" disabled={periodSaving} onClick={() => void savePeriodCorrection()}>기간 저장</Button>
                  <Button type="button" size="sm" variant="outline" disabled={periodSaving} onClick={() => setPeriodEdit(null)}>취소</Button>
                </div>
              )}
            </div>
          );
        })}
      </div>
    );
  };
  const saveContractPeriod = async () => {
    if (!detailTarget || !contractPeriodEdit || contractPeriodEdit.userId !== detailTarget.id || contractPeriodSaving) return;
    const user = detailTarget;
    const draft = contractPeriodEdit;
    try {
      correctContractPeriod(user, draft.index, draft.start, draft.end);
      const oldEnd = user.contractHistory?.[draft.index]?.endDate || (!user.contractHistory?.length ? user.resignationDate : "");
      if (oldEnd && !draft.end && !window.confirm("이 계약을 진행 중인 재계약으로 정정하시겠습니까? 이전 계약 이력은 유지되며, 활동지원사는 정정 후 매칭 이력에서 배정해야 합니다.")) return;
      setContractPeriodSaving(true);
      const patch = await runTransaction(db, async (transaction) => {
        const ref = doc(db, USERS_COLLECTION, user.id);
        const snapshot = await transaction.get(ref);
        if (!snapshot.exists()) throw new Error("이용자를 찾을 수 없습니다.");
        const raw = snapshot.data();
        const latest = { ...raw, ...normalizeServiceUser(raw) } as ServiceUser;
        if (contractPeriodRevision(latest) !== contractPeriodRevision(user)) throw new Error("계약 정보가 다른 곳에서 변경되었습니다. 화면을 다시 열어 확인해주세요.");
        const next = correctContractPeriod(latest, draft.index, draft.start, draft.end);
        transaction.update(ref, { ...next, updatedAt: serverTimestamp() });
        return next;
      });
      setDetailTarget((current) => current?.id === user.id ? { ...current, ...patch } : current);
      setContractPeriodEdit(null);
      toast({ title: "계약 기간을 수정했습니다", description: oldEnd && !draft.end ? "진행 중인 계약으로 정정했습니다. 활동지원사를 매칭 이력에서 배정해주세요." : "매칭 기간과 종결승인서 내용은 별도로 확인해주세요." });
    } catch (error) {
      showPeriodError("계약 기간을 수정하지 못했습니다", error instanceof Error ? error.message : "다시 시도해주세요.", "contract-period-editor");
    } finally { setContractPeriodSaving(false); }
  };

  const openDetail = (user: ServiceUser & { id: string }) => {
    setDetailTarget(user);
    setContractPeriodEdit(null);
    setExpandedCounselId(null);
    setExpandedMatchId(null);
  };

  const startEdit = (user: ServiceUser & { id: string }) => {
    setForm({
      ...user,
      terminationReason: user.terminationReason || "",
      assignedHelperIds: user.assignedHelperIds ?? [],
      assignedHelperNames: user.assignedHelperNames ?? [],
      assignedHelperPhones: user.assignedHelperPhones ?? [],
    });
    setAgeInput(user.age ? String(user.age) : "");
    setEditingId(user.id);
    setDialogOpen(true);
  };


  const openUserSummaryModal = (kind: "contracts" | "terminations" | "waiting" | "handover" | "counseling") => {
    const helperText = (user: ServiceUser & { id: string }) => formatCurrentHelper(user) || formatHelperList(user) || "담당자 없음";
    const makeUserRow = (user: ServiceUser & { id: string }, date: string, note: string, dateLabel?: string) => ({
      id: `${kind}-${user.id}`,
      name: user.name,
      date,
      dateLabel,
      status: effectiveUserStatus(user),
      note,
      userId: user.id,
    });

    let title = "";
    let rows: Array<{ id: string; name: string; date: string; dateLabel?: string; status: string; note: string; userId?: string }> = [];

    if (kind === "contracts") {
      rows = users
        .filter((user) => {
          if (effectiveUserStatus(user) !== "서비스중") return false;
          const currentPeriodStart = (user.contractHistory || [])
            .filter((entry) => !entry.endDate && entry.status === "서비스중")
            .sort((a, b) => getComparableDateValue(b.startDate).localeCompare(getComparableDateValue(a.startDate)))[0]?.startDate;
          return isWithinRecentMonths(currentPeriodStart || user.serviceStartDate);
        })
        .map((user) => {
          const currentPeriodStart = (user.contractHistory || [])
            .filter((entry) => !entry.endDate && entry.status === "서비스중")
            .sort((a, b) => getComparableDateValue(b.startDate).localeCompare(getComparableDateValue(a.startDate)))[0]?.startDate;
          return makeUserRow(user, user.serviceStartDate || "미등록", helperText(user), "최초 서비스");
        });
      title = `최근 3개월 신규 계약 중 서비스중 (총 ${rows.length}명)`;
    } else if (kind === "terminations") {
      rows = users
        .filter((user) => effectiveUserStatus(user) === "계약해지" || isWithinRecentMonths(user.resignationDate))
        .map((user) => makeUserRow(user, user.resignationDate || "미등록", user.terminationReason || user.txtUMemostop || "해지 사유 미등록"));
      title = `해지/종결 이용자 명단 (총 ${rows.length}명)`;
    } else if (kind === "waiting") {
      rows = users
        .filter((user) => effectiveUserStatus(user) === "대기" && !(user.assignedHelperIds ?? user.assigned_workers ?? []).length)
        .sort((a, b) => getComparableDateValue(b.receiptDate || b.createdAt).localeCompare(getComparableDateValue(a.receiptDate || a.createdAt)))
        .map((user) => {
          const endedMatchDates = [
            ...matchingLogs
              .filter((log) => log.userId === user.id && (log.type === "해제" || Boolean(log.endDate)))
              .map((log) => log.endDate || log.date),
            ...(user.matchingHistory || []).map((entry) => entry.serviceEndDate || ""),
          ].filter(Boolean).sort((a, b) => getComparableDateValue(b).localeCompare(getComparableDateValue(a)));
          const endedMatchDate = endedMatchDates[0];
          const displayDate = endedMatchDate || user.receiptDate || "미등록";
          return makeUserRow(
            user,
            displayDate,
            [user.requiredDays, user.requiredHours, user.preferredWorkerTraits].filter(Boolean).join(" · ") || "희망 조건 미등록",
            endedMatchDate ? "매칭 종료" : "접수",
          );
        });
      title = `현재 담당 활동지원사 매칭 대기 (총 ${rows.length}명)`;
    } else if (kind === "handover") {
      rows = matchingLogs
        .filter((log) => isWithinRecentMonths(log.date) && (log.reason === "인계" || String(log.notes || log.reasonDetail || "").includes("인계") || String(log.notes || log.reasonDetail || "").includes("교체")))
        .map((log) => ({
          id: `handover-${log.id || log.userId}-${log.workerId}`,
          name: log.userName,
          date: log.date,
          status: log.reason || log.type,
          note: `${log.workerName || "지원사 미등록"} · ${log.notes || log.reasonDetail || "상세 없음"}`,
          userId: log.userId,
        }));
      title = `최근 3개월 인계인수/변경 명단 (총 ${rows.length}건)`;
    } else {
      rows = counselingLogs
        .filter((record) => record.targetType === "이용자" && isWithinRecentMonths(record.date))
        .map((record) => ({
          id: `counsel-${record.id || record.targetId}-${record.date}`,
          name: record.targetName,
          date: record.date,
          status: record.result || record.category || "상담",
          note: record.content || "상담 내용 없음",
          userId: record.targetId,
        }));
      title = `최근 이용자/보호자 상담 기록 (총 ${rows.length}건)`;
    }

    setSummaryModal({ kind, title, rows });
  };

  const openSummaryUser = (userId?: string) => {
    if (!userId) return;
    const target = users.find((user) => user.id === userId);
    if (target) openDetail(target);
  };
  const downloadExcel = () => {
    const filtered = getFilteredUsers();
    const data = filtered.map((u) => ({
      이름: u.name, 주민등록번호: u.residentNumber || "", 나이: u.age, 성별: u.gender, 연락처: u.phone, 연락처본인: u.isOwnPhone !== false ? "예" : "아니오", 연락처관계: u.phoneOwnerRelation || "", 연락처소유자: u.phoneOwnerName || "",
      장애유형: u.disabilityType, 바우처구간: u.voucherTier, 소득구간: u.voucherIncomeType || "", 바우처구간명: u.voucherTierLabel || "",
      "월바우처시간": getVoucherBaseHours(u),
      "시도추가시간": getProvinceAdditionalHours(u),
      "시군구추가시간": getCityAdditionalHours(u),
      "합산시간": getVoucherBaseHours(u) + getAdditionalHours(u),
      필요요일: u.requiredDays, 필요시간: u.requiredHours,
      지원유형: u.supportTypes?.join(","), 환경태그: u.environmentTags?.join(","), 흡연: u.environmentTags?.includes("흡연") ? "예" : "아니오",
      가족구성원: u.familyMembers, 주소: u.address, 선호도: u.preferredWorkerTraits,
      담당활동지원사: u.assignedHelperNames?.join(", "), 담당지원사연락처: u.assignedHelperPhones?.join(", "),
      계약상태: u.contractStatus, 중단사유: u.terminationReason, 계약해지날짜: u.resignationDate,
      최초서비스제공일: u.serviceStartDate,
      보호자이름: u.guardianName, 보호자관계: u.guardianRelation, 보호자연락처: u.guardianPhone,
      비고: u.notes,
    }));
    const ws = XLSX.utils.json_to_sheet(data);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "이용자목록");
    XLSX.writeFile(wb, `이용자목록_${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  const downloadTemplate = () => {
    const template = [{
      이름: "", 주민등록번호: "", 나이: "", 성별: "남성", 연락처: "", 장애유형: "", 바우처구간: 1, 소득구간: "", 바우처구간명: "",
      필요요일: "월,화,수", 필요시간: "09:00-12:00", 지원유형: "사회지원", 환경태그: "", 흡연: "아니오",
      가족구성원: "", 주소: "", 선호도: "", 담당활동지원사: "홍길동, 김철수", 담당지원사연락처: "",
      계약상태: "서비스중", 중단사유: "", 계약해지날짜: "", 최초서비스제공일: "2025-01-01",
      보호자이름: "", 보호자관계: "", 보호자연락처: "", 비고: "",
    }];
    const ws = XLSX.utils.json_to_sheet(template);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "업로드양식");
    XLSX.writeFile(wb, "이용자_업로드양식.xlsx");
  };

  const selectedCounselingLogs = useMemo(() => {
    if (!detailTarget) return [];
    return counselingLogs
      .filter((record) => record.targetType === "이용자" && record.targetId === detailTarget.id)
      .sort((a, b) => getComparableDateValue(b.date).localeCompare(getComparableDateValue(a.date)));
  }, [counselingLogs, detailTarget]);

  const selectedMatchingLogs = useMemo(() => {
    if (!detailTarget) return [];
    return collapseHandoverDuplicateMatches(matchingLogs
      .filter((record) => record.userId === detailTarget.id)
      .sort((a, b) => getComparableDateValue(b.date).localeCompare(getComparableDateValue(a.date))));
  }, [matchingLogs, detailTarget]);
  const selectedHandoverDocs = useMemo(() => {
    if (!detailTarget) return [];
    return handoverDocs.filter((doc) => doc.userId === detailTarget.id);
  }, [handoverDocs, detailTarget]);

  const getHandoverForMatch = (match: MatchingHistoryRecord) => {
    return selectedHandoverDocs.find((doc) =>
      doc.userId === match.userId &&
      ((!!match.id && doc.sourceMatchingHistoryId === match.id) || (!!match.workerId && (doc.prevWorkerId === match.workerId || doc.nextWorkerId === match.workerId))) &&
      (!match.endDate || doc.handoverDate === match.endDate || doc.takeoverDate === match.endDate || doc.handoverDate === match.date || doc.takeoverDate === match.date)
    );
  };

  const openHandoverFromMatch = (match: MatchingHistoryRecord) => {
    const params = new URLSearchParams({
      userId: match.userId,
      oldWorkerId: match.workerId || "",
      matchId: match.id || "",
      historyOnly: "1",
      endDate: match.endDate || match.date,
    });
    navigate(`/handovers?${params.toString()}`);
  };

  const getFilteredUsers = () => {
    const matchingUsers = users.filter((u) => {
      const matchesName = String(u.name || "").includes(search);
      const matchesPhone = String(u.phone || "").includes(search);
      // 매칭된 활동지원사 이름/연락처로도 검색 가능
      const matchesHelper =
        (u.assignedHelperNames || []).some((n) => String(n || "").includes(search)) ||
        (u.assignedHelperPhones || []).some((p) => String(p || "").includes(search));
      const matchSearch = !search || matchesName || matchesPhone || matchesHelper;

      const status = effectiveUserStatus(u);

      // 대기중 필터: 미배정 사용자만 표시
      if (statusFilter === "대기") {
        const isUnmatched = !u.assignedHelperIds || u.assignedHelperIds.length === 0;
        return matchSearch && status === "대기" && isUnmatched;
      }

      const matchStatus = statusFilter === "all" || status === statusFilter;
      return matchSearch && matchStatus;
    });
    if (statusFilter !== "대기") return matchingUsers;
    return matchingUsers.sort((a, b) =>
      getComparableDateValue(b.receiptDate || b.createdAt).localeCompare(getComparableDateValue(a.receiptDate || a.createdAt))
    );
  };

  const filtered = getFilteredUsers();
  const terminatedCount = users.filter((u) => effectiveUserStatus(u) === "계약해지").length;
  const activeCount = users.filter((u) => effectiveUserStatus(u) === "서비스중").length;
  const waitingCount = users.filter((u) => effectiveUserStatus(u) === "대기").length;

  const userSummary = useMemo(() => {
    const recentContracts = users.filter((user) => {
      if (effectiveUserStatus(user) !== "서비스중") return false;
      const currentPeriodStart = (user.contractHistory || [])
        .filter((entry) => !entry.endDate && entry.status === "서비스중")
        .sort((a, b) => getComparableDateValue(b.startDate).localeCompare(getComparableDateValue(a.startDate)))[0]?.startDate;
      return isWithinRecentMonths(currentPeriodStart || user.serviceStartDate);
    }).length;
    const recentTerminations = users.filter((u) => isWithinRecentMonths(u.resignationDate)).length;
    const waiting = users.filter((user) => effectiveUserStatus(user) === "대기" && !(user.assignedHelperIds ?? user.assigned_workers ?? []).length).length;
    const handoverEvents = matchingLogs.filter((log) =>
      isWithinRecentMonths(log.date) &&
      (log.reason === "인계" || String(log.notes || log.reasonDetail || "").includes("인계") || String(log.notes || log.reasonDetail || "").includes("교체"))
    ).length;
    const recentCounseling = counselingLogs.filter((record) => record.targetType === "이용자" && isWithinRecentMonths(record.date)).length;
    const unresolvedCounseling = counselingLogs.filter((record) =>
      record.targetType === "이용자" &&
      isWithinRecentMonths(record.date) &&
      (!record.result || String(record.result).includes("미처리"))
    ).length;
    return { recentContracts, recentTerminations, waiting, handoverEvents, recentCounseling, unresolvedCounseling };
  }, [users, matchingLogs, counselingLogs]);

  // ── 로딩 가드: 데이터가 완전히 로드될 때까지 안전하게 대기 ──
  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[300px]">
        <div className="text-center">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto mb-4" />
          <p className="text-muted-foreground">이용자 데이터를 안전하게 불러오는 중입니다...</p>
        </div>
      </div>
    );
  }

  const toggleArrayField = (field: "supportTypes" | "environmentTags", value: string) => {
    setForm((f) => ({
      ...f,
      [field]: f[field].includes(value) ? f[field].filter((v) => v !== value) : [...f[field], value],
    }));
  };

  return (
    <div>
      <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between mb-6">
        <h1 className="page-header mb-0">이용자 관리</h1>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={downloadTemplate}>📥 업로드양식</Button>
          <BulkUploadDialog
            title="이용자 일괄 업로드"
            mapRows={mapUserRows}
            onConfirm={handleBulkConfirm}
            previewColumns={USER_PREVIEW_COLUMNS}
            getPreviewValue={getUserPreviewValue}
          />
          <Button variant="outline" size="sm" onClick={downloadExcel}>📊 엑셀 다운로드</Button>
          <Button variant="outline" size="sm" onClick={() => navigate("/waiting-ledger")}>📋 대기 매칭대장 미리보기</Button>
          <PartialUpdateDialog<ServiceUser & { id: string }> title="이용자 일괄 정보 업데이트" existing={users} fields={USER_PARTIAL_UPDATE_FIELDS as any} onUpdate={(id, updates) => update(id, { ...updates, ...(updates.gender ? { txtUSex: updates.gender } : {}), ...(updates.terminationReason ? { txtUMemostop: updates.terminationReason } : {}) })} />
          <RegistrationHandwriting targetType="이용자" pendingOnly />
          <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
            <DialogTrigger asChild>
              <Button onClick={() => { setRegistrationDraftId(crypto.randomUUID()); setForm(emptyUser); setAgeInput(""); setEditingId(null); }}>+ 신규등록</Button>
            </DialogTrigger>
            <DialogContent className="max-w-5xl w-[96vw] max-h-[92vh] overflow-y-auto" onPointerDownOutside={(event) => event.preventDefault()}>
              <DialogHeader>
                <DialogTitle>{editingId ? "이용자 수정" : "이용자 신규등록"}</DialogTitle>
              </DialogHeader>
              {!editingId && <RegistrationHandwriting targetType="이용자" draftId={registrationDraftId} />}
              <div className="space-y-6">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <Label>이름 *</Label>
                    <Input id="user-name" value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} />
                    {nameChecking ? (
                      <p className="text-xs text-muted-foreground mt-1">동명이인 확인 중...</p>
                    ) : nameDuplicates.length > 0 ? (
                      <p className="text-xs text-destructive mt-1">
                        ⚠️ 동명이인 {nameDuplicates.length}명 존재: {nameDuplicates.map((d) => d.phone || "연락처 없음").join(", ")}
                      </p>
                    ) : null}
                  </div>
                  <div className="space-y-2"><Label>연락처 *</Label><Input id="user-phone" value={form.phone} onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))} placeholder="010-0000-0000" /><div className="flex items-center gap-2"><Checkbox id="user-phone-self" checked={form.isOwnPhone !== false} onCheckedChange={(checked) => setForm((f) => ({ ...f, isOwnPhone: !!checked, phoneOwnerRelation: checked ? "" : f.phoneOwnerRelation, phoneOwnerName: checked ? "" : f.phoneOwnerName }))} /><Label htmlFor="user-phone-self" className="text-sm font-normal">본인</Label></div></div>
                   <div><Label>주민등록번호</Label><Input value={form.residentNumber || ""} onChange={(e) => handleResidentNumberChange(e.target.value)} placeholder="000000-0000000" autoComplete="off" /></div>
                  {form.isOwnPhone === false && (<><div><Label>연락처 관계</Label><Input value={form.phoneOwnerRelation || ""} onChange={(e) => setForm((f) => ({ ...f, phoneOwnerRelation: e.target.value }))} placeholder="보호자, 자녀, 배우자 등" /></div><div><Label>연락처 소유자</Label><Input value={form.phoneOwnerName || ""} onChange={(e) => setForm((f) => ({ ...f, phoneOwnerName: e.target.value }))} placeholder="예: 홍길동" /></div></>)}
                  <div>
                    <Label>나이 (생년 또는 생년월일 입력 시 자동변환)</Label>
                    <Input 
                      placeholder="예: 25, 1995, 950504" 
                      value={ageInput} 
                      onChange={(e) => {
                        const val = e.target.value;
                        setAgeInput(val);
                        const clean = val.trim();
                        if (!clean) {
                          setForm((f) => ({ ...f, age: 0 }));
                          return;
                        }
                        const digits = clean.replace(/\D/g, "");
                        const currentYear = new Date().getFullYear();
                        let calculatedAge = 0;
                        let valid = false;

                        if (digits.length <= 2 && Number(digits) > 0) {
                          calculatedAge = Number(digits);
                          valid = true;
                        } else if (digits.length === 4) {
                          const y = Number(digits);
                          if (y >= 1900 && y <= currentYear) {
                            calculatedAge = currentYear - y;
                            valid = true;
                          }
                        } else if (digits.length === 6) {
                          const yy = Number(digits.slice(0, 2));
                          const y = yy < 30 ? 2000 + yy : 1900 + yy;
                          calculatedAge = currentYear - y;
                          valid = true;
                        } else if (digits.length === 8) {
                          const y = Number(digits.slice(0, 4));
                          if (y >= 1900 && y <= currentYear) {
                            calculatedAge = currentYear - y;
                            valid = true;
                          }
                        }

                        if (valid) {
                          setForm((f) => ({ ...f, age: calculatedAge }));
                        }
                      }}
                      onBlur={() => {
                        const calculatedAge = parseAgeInput(ageInput);
                        setForm((f) => ({ ...f, age: calculatedAge }));
                        setAgeInput(calculatedAge > 0 ? String(calculatedAge) : "");
                      }}
                    />
                  </div>
                  <div>
                    <Label>성별</Label>
                    <Select value={form.gender} onValueChange={(v) => setForm((f) => ({ ...f, gender: v }))}>
                      <SelectTrigger><SelectValue placeholder="선택..." /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="남성">남성</SelectItem>
                        <SelectItem value="여성">여성</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div><Label>장애유형</Label>
                    <Select value={form.disabilityType} onValueChange={(v) => setForm((f) => ({ ...f, disabilityType: v }))}>
                      <SelectTrigger><SelectValue placeholder="선택..." /></SelectTrigger>
                      <SelectContent>
                        {DISABILITY_TYPES.map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                  <div><Label>추가 장애유형</Label>
                    <Select value={form.secondaryDisabilityType || "none"} onValueChange={(v) => setForm((f) => ({ ...f, secondaryDisabilityType: v === "none" ? "" : v }))}>
                      <SelectTrigger><SelectValue placeholder="선택..." /></SelectTrigger>
                      <SelectContent><SelectItem value="none">없음</SelectItem>{DISABILITY_TYPES.map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent>
                    </Select>
                  </div>
                   <div><Label>생년월일</Label><DatePartsInput label="생년월일" value={form.birthDate || ""} onChange={handleBirthDateChange} /></div>
                  <div><Label>장애정도</Label><Input value={form.disabilityDegree || ""} onChange={(e) => setForm((f) => ({ ...f, disabilityDegree: e.target.value }))} placeholder="예: 중증" /></div>                  <div><Label>바우처 등급</Label>
                    <Select value={String(form.voucherTier)} onValueChange={(v) => setForm((f) => ({ ...f, voucherTier: Number(v), voucherTierLabel: Number(v) === 0 ? f.voucherTierLabel || "" : "", voucherHours: VOUCHER_HOURS[Number(v)] || f.voucherHours || 0 }))}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {Object.keys(VOUCHER_HOURS).map(v => <SelectItem key={v} value={v}>{v}구간 ({VOUCHER_HOURS[Number(v)]}시간)</SelectItem>)}
                        <SelectItem value="0">기타 (시간 직접 입력)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div><Label>소득구간</Label>
                    <Select value={VOUCHER_INCOME_TYPES.find((item) => item === form.voucherIncomeType || item[0] === form.voucherIncomeType) || "none"} onValueChange={(value) => setForm((f) => ({ ...f, voucherIncomeType: value === "none" ? "" : value }))}>
                      <SelectTrigger aria-label="소득구간"><SelectValue placeholder="선택" /></SelectTrigger>
                      <SelectContent><SelectItem value="none">미등록</SelectItem>{VOUCHER_INCOME_TYPES.map((item) => <SelectItem key={item} value={item}>{item}</SelectItem>)}</SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label>{form.voucherTier === 0 ? "기타 시간 직접 입력" : "바우처 기본시간"}</Label>
                    <Input type="number" min={0} value={form.voucherHours ?? VOUCHER_HOURS[form.voucherTier] ?? 0} onChange={(e) => setForm((f) => ({ ...f, voucherHours: Number(e.target.value) || 0 }))} />
                    {form.voucherTier === 0 && (
                      <div className="mt-2 space-y-1"><Label>바우처 구간명 직접 입력</Label><Input value={form.voucherTierLabel || ""} onChange={(e) => setForm((f) => ({ ...f, voucherTierLabel: e.target.value }))} placeholder="예: 특례 구간, 별도 지원 구간" /><p className="text-xs text-muted-foreground">입력한 구간명과 기본시간이 이용자 목록·상세 화면에 함께 표시됩니다.</p></div>
                    )}
                  </div>
                  <div>
                    <Label>시도 추가지원 명칭</Label>
                    <Input aria-label="시도 추가지원 명칭" value={form.provinceAdditionalName || ""} onChange={(e) => setForm((f) => ({ ...f, provinceAdditionalName: e.target.value }))} placeholder="예: 시도 추가지원" />
                    <Label className="mt-2 block">시도 추가지원 시간 (직접 입력)</Label>
                    <Input
                      type="number"
                      min={0}
                      value={form.provinceAdditionalHours ?? 0}
                      onFocus={(event) => event.currentTarget.select()}
                      onChange={(e) => setForm((f) => ({ ...f, provinceAdditionalHours: toNumber(e.target.value) }))}
                    />
                  </div>
                  <div>
                    <Label>시군구 추가지원 명칭</Label>
                    <Input aria-label="시군구 추가지원 명칭" value={form.cityAdditionalName || ""} onChange={(e) => setForm((f) => ({ ...f, cityAdditionalName: e.target.value }))} placeholder="예: 시군구 추가지원" />
                    <Label className="mt-2 block">시군구 추가지원 시간 (직접 입력)</Label>
                    <Input
                      type="number"
                      min={0}
                      value={form.cityAdditionalHours ?? 0}
                      onFocus={(event) => event.currentTarget.select()}
                      onChange={(e) => setForm((f) => ({ ...f, cityAdditionalHours: toNumber(e.target.value) }))}
                    />
                  </div>
                  <div className="col-span-2 rounded-md border bg-muted/30 px-3 py-2 text-sm font-medium">
                    합산시간: {formatVoucherHours(form)}
                  </div>
                </div>

                <div className="space-y-2">
                  <Label>지원 종류</Label>
                  <div className="flex flex-wrap gap-4">
                    {SUPPORT_TYPES.filter((t) => t !== "목욕").map(t => (
                      <div key={t} className="flex items-center space-x-2">
                        <Checkbox id={`support-${t}`} checked={form.supportTypes.includes(t)} onCheckedChange={() => toggleArrayField("supportTypes", t)} />
                        <label htmlFor={`support-${t}`} className="text-sm">{t}</label>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <Label>추가 요청 사항</Label>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="flex items-center space-x-2"><Checkbox id="needsBathSupport" checked={form.supportTypes.includes("목욕")} onCheckedChange={() => toggleArrayField("supportTypes", "목욕")} /><label htmlFor="needsBathSupport" className="text-sm">목욕 지원</label></div>
                    <div className="flex items-center space-x-2"><Checkbox id="needsAftercare" checked={form.needsAftercare} onCheckedChange={(checked) => setForm((f) => ({ ...f, needsAftercare: !!checked }))} /><label htmlFor="needsAftercare" className="text-sm">배변뒤처리 필요</label></div>
                    <div className="flex items-center space-x-2"><Checkbox id="wantsWeekendSupport" checked={form.wantsWeekendSupport} onCheckedChange={(checked) => setForm((f) => ({ ...f, wantsWeekendSupport: !!checked }))} /><label htmlFor="wantsWeekendSupport" className="text-sm">주말지원 희망</label></div>
                    <div className="flex items-center space-x-2"><Checkbox id="femaleOnly" checked={form.femaleOnly} onCheckedChange={(checked) => setForm((f) => ({ ...f, femaleOnly: !!checked }))} /><label htmlFor="femaleOnly" className="text-sm">여성만 원함</label></div>
                    <div className="flex items-center space-x-2"><Checkbox id="maleOnly" checked={form.maleOnly} onCheckedChange={(checked) => setForm((f) => ({ ...f, maleOnly: !!checked }))} /><label htmlFor="maleOnly" className="text-sm">남성만 원함</label></div>
                    <div className="flex items-center space-x-2"><Checkbox id="needsSchoolSupport" checked={form.needsSchoolSupport} onCheckedChange={(checked) => setForm((f) => ({ ...f, needsSchoolSupport: !!checked }))} /><label htmlFor="needsSchoolSupport" className="text-sm">학교내 지원</label></div>
                  </div>
                </div>

                <div className="space-y-2">
                  <Label>필요 요일 및 시간 (드래그하여 선택)</Label>
                  <WeeklySchedulePicker value={form.weeklySchedule} onChange={(s) => setForm((f) => ({
                    ...f,
                    weeklySchedule: s,
                    ...(f.assignedHelperIds?.length === 1 ? { assignmentSchedules: updateAssignmentSchedule(f.assignmentSchedules, f.assignedHelperIds[0], s) } : {}),
                  }))} />
                  <div className="rounded-lg border border-primary/30 bg-primary/5 px-3 py-2 text-sm font-semibold text-foreground" aria-live="polite">
                    {formatRequiredVoucherGap(form)}
                  </div>
                  <p className="text-xs text-muted-foreground">선택한 주간 시간 × 월 4주를 기준으로 자동 계산합니다.</p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="col-span-2">
                    <Label>주소</Label>
                    <div className="flex gap-2">
                      <Input value={form.address} onChange={(e) => setForm((f) => ({ ...f, address: e.target.value, lat: undefined, lng: undefined }))} onBlur={(e) => handleAutoGeocode(e.target.value)} placeholder="예: 원미동 → 경기도 부천시 원미동" />
                      <Button variant="outline" size="sm" onClick={handleGeocode} disabled={geocoding}>{geocoding ? "변환중..." : "좌표변환"}</Button>
                    </div>
                  </div>
                  <div><Label>거주자</Label><Input value={form.livingWith} onChange={(e) => setForm((f) => ({ ...f, livingWith: e.target.value }))} placeholder="예: 독거, 부모님 등" /></div>
                  <div className="flex items-center space-x-2 h-full pt-6"><Checkbox id="livingAlone" checked={form.livingWith === "독거"} onCheckedChange={(checked) => setForm((f) => ({ ...f, livingWith: checked ? "독거" : "" }))} /><Label htmlFor="livingAlone">독거 (혼자 살음)</Label></div>
                  <div className="flex items-center space-x-4 h-full pt-6">
                    <div className="flex items-center space-x-2">
                      <Checkbox id="hasPet" checked={form.hasPet} onCheckedChange={(checked) => setForm(f => ({ ...f, hasPet: !!checked }))} />
                      <Label htmlFor="hasPet">반려동물 여부</Label>
                    </div>
                    <div className="flex items-center space-x-2">
                      <Checkbox id="needsVehicle" checked={form.needsVehicle} onCheckedChange={(checked) => setForm(f => ({ ...f, needsVehicle: !!checked }))} />
                      <Label htmlFor="needsVehicle">차량 필요</Label>
                    </div>
                    <div className="flex items-center space-x-2">
                      <Checkbox id="usesDiaper" checked={form.usesDiaper} onCheckedChange={(checked) => setForm(f => ({ ...f, usesDiaper: !!checked }))} />
                      <Label htmlFor="usesDiaper">기저귀 사용</Label>
                    </div>
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center gap-2">
                    <Checkbox
                      id="smoking"
                      checked={form.environmentTags.includes("흡연")}
                      onCheckedChange={(checked) => setForm((f) => ({
                        ...f,
                        environmentTags: checked
                          ? Array.from(new Set([...f.environmentTags, "흡연"]))
                          : f.environmentTags.filter((tag) => tag !== "흡연"),
                      }))}
                    />
                    <Label htmlFor="smoking" className="font-normal">흡연</Label>
                  </div>
                  <Label>이동 시 유의점</Label>
                  <Textarea value={form.movementNote} onChange={(e) => setForm(f => ({ ...f, movementNote: e.target.value }))} />
                </div>
                <div className="space-y-2">
                  <Label>가사 지원 시 유의점</Label>
                  <Textarea value={form.houseworkNote} onChange={(e) => setForm(f => ({ ...f, houseworkNote: e.target.value }))} />
                </div>
                <div className="space-y-2">
                  <Label>희망 활동지원사 (선호도)</Label>
                  <Textarea value={form.preferredWorkerTraits} onChange={(e) => setForm(f => ({ ...f, preferredWorkerTraits: e.target.value }))} />
                </div>
                <div className="space-y-2">
                  <Label>특이사항</Label>
                  <Textarea value={form.notes} onChange={(e) => setForm(f => ({ ...f, notes: e.target.value }))} />
                </div>

                <div className="border-t pt-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <Label>계약상태</Label>
                    <Select
                      value={form.contractStatus}
                      onValueChange={(v) =>
                        setForm((f) => ({
                          ...f,
                          contractStatus: v as any,
                          resignationDate:
                            v === "계약해지"
                              ? f.resignationDate || new Date().toISOString().slice(0, 10)
                              : "",
                        }))
                      }
                    >
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="서비스중">서비스중</SelectItem>
                        <SelectItem value="작성중">작성중</SelectItem>
                        <SelectItem value="대기">대기</SelectItem>
                        <SelectItem value="계약해지">계약해지</SelectItem>
                        <SelectItem value="타기관 계약">타기관 계약</SelectItem>
                        <SelectItem value="보류">보류</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label>최초 접수일 *</Label>
                    <DatePartsInput label="최초 접수일" value={form.receiptDate} onChange={(value) => setForm((f) => ({ ...f, receiptDate: value }))} />
                  </div>
                  <div>
                    <Label>최초 서비스제공일 *</Label>
                    <DatePartsInput
                      label="최초 서비스제공일"
                      value={form.serviceStartDate}
                      onChange={(value) =>
                        setForm((f) => ({
                          ...f,
                          serviceStartDate: value,
                          contractStatus:
                            f.contractStatus === "계약해지" || f.contractStatus === "타기관 계약" || f.contractStatus === "보류"
                              ? f.contractStatus
                              : value
                                ? "서비스중"
                                : "대기",
                        }))
                      }
                    />
                    {form.serviceStartDate && !form.receiptDate && (
                      <p className="text-xs text-destructive mt-1">
                        ⚠ 최초 서비스제공일을 입력하려면 최초 접수일을 먼저 기록해야 합니다.
                      </p>
                    )}
                  </div>
                  {form.contractStatus === "계약해지" && (
                    <>
                      <div>
                        <Label>계약 해지일</Label>
                        <DatePartsInput label="계약 해지일" value={form.resignationDate} onChange={(value) => setForm((f) => ({ ...f, resignationDate: value }))} />
                      </div>
                      <div>
                        <Label>중단/해지 사유</Label>
                        <Input value={form.terminationReason} onChange={(e) => setForm((f) => ({ ...f, terminationReason: e.target.value }))} placeholder="사유 입력" />
                      </div>
                    </>
                  )}

                  <div className="col-span-2">
                    <Label>담당 활동지원사 (N:M)</Label>
                    <MultiEntitySelect
                      label="담당 활동지원사"
                      options={workers.filter((w) => !isWorkerRetired(w) || (form.assignedHelperIds || []).includes(w.id || "")).map((w) => ({ id: w.id || "", label: w.name, sublabel: String(w.phone || "") }))}
                      selectedIds={form.assignedHelperIds || []}
                      onChange={(ids) => setForm((f) => ({
                        ...f,
                        assignedHelperIds: ids,
                        contractStatus: ids.length && !["계약해지", "타기관 계약", "보류"].includes(f.contractStatus)
                          ? "서비스중"
                          : !ids.length && f.contractStatus === "서비스중" ? "대기" : f.contractStatus,
                        serviceStartDate: f.serviceStartDate || (ids.length === 1 ? workers.find((worker) => worker.id === ids[0])?.serviceStartDate || "" : ""),
                      }))}
                      placeholder="지원사 선택..."
                    />
                    {(form.assignedHelperIds || []).length > 0 && (
                      <div className="mt-3 space-y-3 rounded-lg border bg-muted/20 p-3">
                        <div>
                          <p className="text-sm font-semibold">지원사별 실제 서비스 제공시간</p>
                          <p className="text-xs text-muted-foreground">1:다 매칭은 모든 지원사의 시간을 입력해야 하며, 겹치는 시간은 저장할 수 없습니다.</p>
                        </div>
                        {(form.assignedHelperIds || []).map((workerId) => {
                          const worker = workers.find((item) => item.id === workerId);
                          const schedule = form.assignmentSchedules?.[workerId] || ((form.assignedHelperIds || []).length === 1 ? form.weeklySchedule || [] : []);
                          return (
                            <div key={workerId} className="space-y-2 rounded-md border bg-background p-3">
                              <p className="font-medium">{worker?.name || workerId} <span className="text-xs font-normal text-muted-foreground">{worker?.phone || ""}</span></p>
                              <WeeklySchedulePicker
                                value={schedule}
                                onChange={(nextSchedule) => setForm((current) => ({
                                  ...current,
                                  weeklySchedule: (current.assignedHelperIds || []).length === 1 ? nextSchedule : current.weeklySchedule,
                                  assignmentSchedules: updateAssignmentSchedule(current.assignmentSchedules, workerId, nextSchedule),
                                }))}
                              />
                            </div>
                          );
                        })}
                      </div>
                    )}
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="mt-2"
                      onClick={() => {
                        setQuickWorkerForm((f) => ({ ...f, serviceStartDate: form.serviceStartDate || new Date().toISOString().slice(0, 10) }));
                        setQuickWorkerOpen(true);
                      }}
                    >
                      + 신규 활동지원사 등록
                    </Button>
                    <div className="mt-3 flex items-start gap-2 rounded-md border bg-muted/30 px-3 py-2">
                      <Checkbox
                        id="pre-matched"
                        checked={form.isPreMatched === true}
                        onCheckedChange={(checked) => setForm((f) => ({ ...f, isPreMatched: checked === true }))}
                      />
                      <div className="space-y-0.5">
                        <label htmlFor="pre-matched" className="text-sm font-medium">사전매칭</label>
                        <p className="text-xs text-muted-foreground">기관 매칭이 아니라 이용자와 활동지원사가 이미 매칭된 상태로 계약한 경우에만 체크하세요.</p>
                      </div>
                    </div>
                  </div>
                  {editingId && (
                    <div className="col-span-2 space-y-3">
                      <div>
                        <Label>활동지원사별 서비스 기간</Label>
                        <p className="text-xs text-muted-foreground mt-1">지원사별 시작일/종료일을 저장하면 현재 담당과 과거 이력이 자동으로 분리됩니다.</p>
                      </div>
                      {renderMatchingPeriodEditor({ ...form, id: editingId })}
                    </div>
                  )}
                </div>
              </div>
              <div className="sticky bottom-0 z-10 -mx-6 mt-6 flex justify-end gap-2 border-t bg-background/95 px-6 py-3 backdrop-blur">
                <Button variant="outline" onClick={() => setDialogOpen(false)}>취소</Button>
                <Button onClick={() => void handleSave().catch((saveError) => { console.error(saveError); const field = document.getElementById(!form.name ? "user-name" : "user-phone"); field?.scrollIntoView({ behavior: "smooth", block: "center" }); (field as HTMLElement | null)?.focus(); toast({ title: "이용자 저장 실패", description: "입력값과 네트워크 상태를 확인해 주세요.", variant: "destructive" }); })}>저장</Button>
              </div>
            </DialogContent>
          </Dialog>
          <Dialog open={quickWorkerOpen} onOpenChange={setQuickWorkerOpen}>
                          <DialogContent className="max-w-3xl w-[95vw]" onPointerDownOutside={(event) => event.preventDefault()}>
              <DialogHeader>
                <DialogTitle>신규 활동지원사 빠른 등록</DialogTitle>
              </DialogHeader>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div>
                  <Label>이름 *</Label>
                  <Input value={quickWorkerForm.name} onChange={(e) => setQuickWorkerForm((f) => ({ ...f, name: e.target.value }))} />
                </div>
                <div>
                  <Label>연락처 *</Label>
                  <Input value={quickWorkerForm.phone} onChange={(e) => setQuickWorkerForm((f) => ({ ...f, phone: e.target.value }))} placeholder="010-0000-0000" />
                </div>
                <div>
                  <Label>성별</Label>
                  <Select value={quickWorkerForm.gender} onValueChange={(v) => setQuickWorkerForm((f) => ({ ...f, gender: v }))}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="여성">여성</SelectItem>
                      <SelectItem value="남성">남성</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label>서비스 시작일</Label>
                  <Input type="date" value={quickWorkerForm.serviceStartDate} onChange={(e) => setQuickWorkerForm((f) => ({ ...f, serviceStartDate: e.target.value }))} />
                </div>
                <div className="md:col-span-2">
                  <Label>주소</Label>
                  <Input value={quickWorkerForm.address} onChange={(e) => setQuickWorkerForm((f) => ({ ...f, address: e.target.value }))} />
                </div>
                <div>
                  <Label>거주지역</Label>
                  <Input value={quickWorkerForm.residenceArea} onChange={(e) => setQuickWorkerForm((f) => ({ ...f, residenceArea: e.target.value }))} />
                </div>
                <div>
                  <Label>희망지역</Label>
                  <Input value={quickWorkerForm.preferredArea} onChange={(e) => setQuickWorkerForm((f) => ({ ...f, preferredArea: e.target.value }))} />
                </div>
              </div>
              <div className="sticky bottom-0 z-10 -mx-6 mt-6 flex justify-end gap-2 border-t bg-background/95 px-6 py-3 backdrop-blur">
                <Button variant="outline" onClick={() => setQuickWorkerOpen(false)}>취소</Button>
                <Button onClick={handleQuickWorkerSave}>등록 후 선택</Button>
              </div>
            </DialogContent>
          </Dialog>
        </div>
      </div>


      <div className="grid grid-cols-1 gap-6 xl:grid-cols-5 xl:items-start">
        <section className="space-y-4 xl:col-span-3">
          <StickySearch><Card className="shadow-sm">
            <CardHeader className="pb-3">
              <CardTitle className="text-base">전체 이용자 명단 ({filtered.length}명)</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <Input placeholder="이름·연락처 또는 담당 활동지원사로 검색..." value={search} onChange={(e) => setSearch(e.target.value)} />
              <Tabs value={statusFilter} onValueChange={setStatusFilter} className="w-full overflow-x-auto">
                <TabsList className="min-w-max">
                  <TabsTrigger value="all">전체 {users.length}</TabsTrigger>
                  <TabsTrigger value="서비스중">서비스중 {activeCount}</TabsTrigger>
                  <TabsTrigger value="대기">대기 {waitingCount}</TabsTrigger>
                  <TabsTrigger value="계약해지">계약해지 {terminatedCount}</TabsTrigger>
                </TabsList>
              </Tabs>
            </CardContent>
          </Card></StickySearch>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {filtered.length === 0 ? (
              <Card className="md:col-span-2">
                <CardContent className="py-10 text-center text-sm text-muted-foreground">
                  <p>검색된 이용자가 없습니다.</p>
                  {search.trim() && !users.some((user) => user.name.trim().toLocaleLowerCase() === search.trim().toLocaleLowerCase()) && <Button className="mt-3" onClick={() => { setRegistrationDraftId(crypto.randomUUID()); setForm({ ...emptyUser, name: search.trim() }); setAgeInput(""); setEditingId(null); setDialogOpen(true); }}>‘{search.trim()}’ 이용자 신규등록</Button>}
                </CardContent>
              </Card>
            ) : (
              filtered.map((user) => (
                <Card key={user.id} className="stat-card group">
                  <CardContent className="p-4 cursor-pointer" onClick={() => openDetail(user as any)}>
                    <div className="flex justify-between items-start mb-2">
                      <div>
                        <span className="font-bold text-lg">{user.name}</span>
                        <span className="text-sm text-muted-foreground ml-2">{user.gender} · {user.age}세</span>
                      </div>
                      <div className="flex items-center gap-2">                        <Badge className={getUserStatusBadgeClass(effectiveUserStatus(user))}>
                          {effectiveUserStatus(user)}
                        </Badge>

                        <button
                          type="button"
                          onClick={(e) => { e.stopPropagation(); startEdit(user as any); }}
                          className="text-primary hover:text-primary/90"
                          aria-label="수정"
                        >
                          <Edit3 className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => { e.stopPropagation(); setDeleteTarget(user as any); }}
                          className="text-destructive hover:text-destructive/90"
                          aria-label="삭제"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                    <div className="space-y-1 text-sm">
                      <p>
                        <span className="text-muted-foreground">연락처:</span>{" "}
                        <a 
                          href={`tel:${user.phone}`} 
                          className="text-primary hover:underline inline-flex items-center gap-1"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <PhoneCall className="w-3 h-3" />
                          {formatUserContact(user)}
                        </a>
                      </p>
                      <p><span className="text-muted-foreground">장애유형:</span> {[user.disabilityType, user.secondaryDisabilityType].filter(Boolean).join(" / ")}</p>
                      <p className="break-words"><span className="text-muted-foreground">주소:</span> {user.address || "미등록"}</p>
                      <p><span className="text-muted-foreground">바우처 시간:</span> {formatVoucherHours(user)} ({formatVoucherTier(user)})</p>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        <span><span className="text-muted-foreground">최초접수:</span> {user.receiptDate || "미등록"}</span>
                        <span className="inline-flex flex-wrap items-center gap-1">
                          <span className="text-muted-foreground">최초 서비스제공일:</span>
                          <span>{getFirstServiceStartDate(user) || "미등록"}</span>
                          {getFirstServiceStartDate(user) && (
                            <Badge
                              variant="outline"
                              className={isRecontractedUser(user)
                                ? "border-blue-300 bg-blue-50 text-blue-700"
                                : "border-slate-300 bg-slate-50 text-slate-600"
                              }
                            >
                              {isRecontractedUser(user) ? "재계약 이력 있음" : "재계약 없음"}
                            </Badge>
                          )}
                        </span>
                      </div>
                      <p><span className="text-muted-foreground">서비스 기간:</span> {user.serviceStartDate ? (effectiveUserStatus(user) === "서비스중" ? "총 " + getFormattedDuration(user.serviceStartDate) + "째 서비스 중" : user.serviceStartDate + " ~ " + (user.resignationDate || "종료일 미등록") + " (" + effectiveUserStatus(user) + ")") : "미등록"}</p>
                      <p><span className="text-muted-foreground">서비스 제공시간:</span> {formatUserServiceScheduleOverview(user)}</p>
                      <div className="flex flex-wrap items-center gap-1">
                        <span className="text-muted-foreground">담당지원사 이력:</span>
                        {renderHelperHistory(user)}
                      </div>
                      {(user.assignedHelperIds?.length || 0) > 1 && (
                        <Button
                          size="sm"
                          variant="destructive"
                          className="mt-2 h-8"
                          onClick={(e) => { e.stopPropagation(); openCleanupDialog(user as ServiceUser & { id: string }); }}
                        >
                          ⚠️ 1:다 매칭 정돈
                        </Button>
                      )}
                      {user.contractStatus === "계약해지" && user.resignationDate && (
                        <p className="text-destructive"><span className="text-muted-foreground">해지일:</span> {user.resignationDate}</p>
                      )}
                    </div>
                  </CardContent>
                </Card>
              ))
            )}
          </div>
        </section>

        <aside className="space-y-4 xl:col-span-2 xl:sticky xl:top-32">
          <Card className="border-primary/20">
            <CardHeader className="pb-3">
              <CardTitle className="text-base">이용자 현황 요약 대시보드</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
                <button type="button" onClick={() => openUserSummaryModal("contracts")} className="rounded-lg border bg-muted/30 p-3 text-left transition hover:shadow-md cursor-pointer">
                  <p className="text-xs text-muted-foreground">3개월 신규 계약</p>
                  <p className="text-2xl font-bold text-primary">{userSummary.recentContracts}</p>
                </button>
                <button type="button" onClick={() => openUserSummaryModal("terminations")} className="rounded-lg border bg-muted/30 p-3 text-left transition hover:shadow-md cursor-pointer">
                  <p className="text-xs text-muted-foreground">3개월 서비스 해지</p>
                  <p className="text-2xl font-bold text-destructive">{userSummary.recentTerminations}</p>
                </button>
                <button type="button" onClick={() => openUserSummaryModal("waiting")} className="rounded-lg border bg-muted/30 p-3 text-left transition hover:shadow-md cursor-pointer">
                  <p className="text-xs text-muted-foreground">현재 대기자</p>
                  <p className="text-2xl font-bold">{userSummary.waiting}</p>
                </button>
                <button type="button" onClick={() => openUserSummaryModal("handover")} className="rounded-lg border bg-muted/30 p-3 text-left transition hover:shadow-md cursor-pointer">
                  <p className="text-xs text-muted-foreground">인계/변경</p>
                  <p className="text-2xl font-bold text-primary">{userSummary.handoverEvents}</p>
                </button>
                <button type="button" onClick={() => openUserSummaryModal("counseling")} className="rounded-lg border bg-muted/30 p-3 text-left transition hover:shadow-md cursor-pointer">
                  <p className="text-xs text-muted-foreground">이용자 상담</p>
                  <p className="text-2xl font-bold">{userSummary.recentCounseling}</p>
                </button>
                <button type="button" onClick={() => openUserSummaryModal("counseling")} className="rounded-lg border bg-muted/30 p-3 text-left transition hover:shadow-md cursor-pointer">
                  <p className="text-xs text-muted-foreground">미처리 상담</p>
                  <p className="text-2xl font-bold text-destructive">{userSummary.unresolvedCounseling}</p>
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
              ) : summaryModal.kind === "contracts" || summaryModal.kind === "waiting" ? (
                <div className="max-h-64 w-full space-y-1 overflow-y-auto py-2 pr-1">
                  {summaryModal.rows.map((row) => (
                    <button key={row.id} type="button" title={[row.name, row.note].filter(Boolean).join(" · ")} onClick={() => openSummaryUser(row.userId)} className="flex w-full items-center justify-between gap-3 rounded-md border bg-muted/30 px-3 py-2 text-left text-sm transition hover:bg-muted">
                      <span className="flex min-w-0 flex-wrap items-center gap-2"><span className="truncate font-medium">{row.name}</span>{summaryModal.kind === "contracts" && row.note && <span className="max-w-full truncate rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">담당 {row.note}</span>}</span>
                      <span className="shrink-0 text-xs text-muted-foreground">{row.dateLabel ? `${row.dateLabel} ` : ""}{row.date}</span>
                    </button>
                  ))}
                </div>
              ) : (
                <div className="max-h-[520px] overflow-auto">
                  <table className="w-full min-w-[620px] table-fixed text-sm">
                    <thead>
                      <tr className="border-b text-left text-muted-foreground">
                        <th className="w-[88px] py-2 pr-3">이름</th>
                        <th className="w-[112px] py-2 pr-3">주요 일자</th>
                        <th className="w-[150px] py-2 pr-3">상태</th>
                        <th className="w-[190px] py-2 pr-3">비고/사유</th>
                        <th className="w-[80px] py-2 text-right">바로가기</th>
                      </tr>
                    </thead>
                    <tbody>
                      {summaryModal.rows.map((row) => (
                        <tr key={row.id} className="border-b hover:bg-muted/40 cursor-pointer" onClick={() => openSummaryUser(row.userId)}>
                          <td className="py-2 pr-3 font-medium">{row.name}</td>
                          <td className="py-2 pr-3 whitespace-nowrap">{row.date || "미등록"}</td>
                          <td className="py-2 pr-3"><Badge className="whitespace-normal break-keep text-left leading-relaxed" variant={row.status.includes("해지") ? "destructive" : row.status.includes("대기") ? "secondary" : "default"}>{row.status}</Badge></td>
                          <td className="py-2 pr-3 break-keep">{row.note || "-"}</td>
                          <td className="py-2 text-right"><Button size="sm" variant="outline" onClick={(e) => { e.stopPropagation(); openSummaryUser(row.userId); }}>상세</Button></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </aside>
      </div>
      <AlertDialog open={!!postServiceEndTarget} onOpenChange={(open) => !open && setPostServiceEndTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>서비스 종료 후 다음 작업을 선택해 주세요</AlertDialogTitle>
            <AlertDialogDescription>
              담당 활동지원사의 서비스 종료일이 입력되었습니다. 진행할 후속 절차를 선택하세요.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="grid gap-3 py-2">
            <Button variant="outline" className="h-auto justify-start py-3 text-left" onClick={async () => {
              if (!postServiceEndTarget) return;
              await update(postServiceEndTarget.userId, { contractStatus: "대기" });
              if (detailTarget?.id === postServiceEndTarget.userId) {
                setDetailTarget((prev) => prev ? { ...prev, contractStatus: "대기" } : prev);
              }
              setPostServiceEndTarget(null);
              toast({ title: "대기 상태 전환 완료", description: "이용자를 매칭 대기 상태로 변경했습니다." });
            }}>
              ⏳ 대기 상태 전환
            </Button>
            <Button variant="outline" className="h-auto justify-start py-3 text-left" onClick={async () => {
              if (!postServiceEndTarget) return;
              const target = postServiceEndTarget;
              await update(target.userId, {
                contractStatus: "계약해지",
                resignationDate: target.endDate,
              });
              setPostServiceEndTarget(null);
              navigate(`/termination/new?userId=${encodeURIComponent(target.userId)}&endDate=${encodeURIComponent(target.endDate)}`);
            }}>
              📄 종결승인서 작성
            </Button>
            <Button variant="outline" className="h-auto justify-start py-3 text-left" onClick={() => {
              if (!postServiceEndTarget) return;
              const target = postServiceEndTarget;
              setPostServiceEndTarget(null);
              navigate(`/handover/new?userId=${encodeURIComponent(target.userId)}&oldWorkerId=${encodeURIComponent(target.workerId)}${target.nextWorkerId ? `&nextWorkerId=${encodeURIComponent(target.nextWorkerId)}` : ""}&endDate=${encodeURIComponent(target.endDate)}`);
            }}>
              🔄 인계인수서 작성
            </Button>
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setPostServiceEndTarget(null)}>닫기/취소</AlertDialogCancel>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={!!pendingProfileSync} onOpenChange={(open) => !open && setPendingProfileSync(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>연관 데이터 일괄 업데이트</AlertDialogTitle>
            <AlertDialogDescription>
              정보 변경({pendingProfileSync?.changedFields.join(", ")})이 감지되었습니다. 변경된 내용을 이 이용자와 연결된 모든 매칭 이력, 인계인수서, 종결확인서, 상담기록에도 일괄 반영하시겠습니까?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setPendingProfileSync(null)}>아니요</AlertDialogCancel>
            <AlertDialogAction onClick={async () => {
              if (!pendingProfileSync) return;
              const updatedCount = await cascadeUserProfile(pendingProfileSync.id, pendingProfileSync.snapshot);
              setPendingProfileSync(null);
              toast({ title: "연관 데이터 업데이트 완료", description: `${updatedCount}개 연결 문서에 변경 내용을 반영했습니다.` });
            }}>
              확인/승인
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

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

      <AlertDialog open={!!pendingOverwrite} onOpenChange={(open) => !open && setPendingOverwrite(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>기존 데이터 덮어쓰기 확인</AlertDialogTitle>
            <AlertDialogDescription>
              동일한 이름+연락처의 이용자가 이미 존재합니다. 기존 데이터를 덮어쓰시겠습니까? (아니오 선택 시 신규로 저장됩니다)
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => confirmPendingOverwrite(false)}>아니오 (신규로 저장)</AlertDialogCancel>
            <AlertDialogAction onClick={() => confirmPendingOverwrite(true)}>예, 덮어쓰기</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={!!bulkConflicts} onOpenChange={(open) => {
        if (!open) {
          setBulkConflicts(null);
          setBulkConflictPreview([]);
        }
      }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>업로드 충돌 감지</AlertDialogTitle>
            <AlertDialogDescription>
              업로드할 항목 중 기존 데이터와 충돌되는 {bulkConflicts?.length ?? 0}개의 항목이 발견되었습니다.
              각 항목별로 덮어쓰기 또는 건너뛰기를 선택한 뒤 진행해 주세요.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="space-y-2 max-h-72 overflow-y-auto p-1">
            {bulkConflictPreview.map((entry) => (
              <div key={entry.id} className="border rounded-md p-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="font-medium text-sm">{entry.label}</p>
                    {entry.existingName && <p className="text-xs text-muted-foreground">기존 항목: {entry.existingName}</p>}
                  </div>
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      variant={entry.action === "overwrite" ? "default" : "outline"}
                      onClick={() => setBulkConflictPreview((prev) => prev.map((item) => item.id === entry.id ? { ...item, action: "overwrite" } : item))}
                    >
                      덮어쓰기
                    </Button>
                    <Button
                      size="sm"
                      variant={entry.action === "skip" ? "secondary" : "outline"}
                      onClick={() => setBulkConflictPreview((prev) => prev.map((item) => item.id === entry.id ? { ...item, action: "skip" } : item))}
                    >
                      건너뛰기
                    </Button>
                  </div>
                </div>
              </div>
            ))}
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => confirmBulkOverwrite(false)}>취소</AlertDialogCancel>
            <AlertDialogAction onClick={() => confirmBulkOverwrite(true)}>선택 내용으로 계속</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={!!cascadeTarget} onOpenChange={(open) => !open && setCascadeTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>매칭된 활동지원사 상태도 변경할까요?</AlertDialogTitle>
            <AlertDialogDescription>
              {cascadeTarget?.userName} 이용자가 계약해지로 변경되었습니다. 매칭되어 있던 활동지원사
              ({cascadeTarget?.workers.map((w) => w.name).join(", ")})의 상태를 어떻게 처리할까요?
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
                  <SelectItem value="퇴사">퇴사로 변경</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {cascadeAction === "퇴사" && (
              <div className="space-y-2">
                <Label>퇴사일</Label>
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

      <Dialog open={!!cleanupTarget} onOpenChange={(open) => !open && setCleanupTarget(null)}>
        <DialogContent className="max-w-3xl w-[95vw] max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>⚠️ 1:다 매칭 정돈</DialogTitle>
          </DialogHeader>
          {cleanupTarget && (
            <div className="space-y-4">
              <p className="text-sm text-muted-foreground">
                {cleanupTarget.name} 이용자에게 활동지원사가 {cleanupTarget.assignedHelperIds.length}명 연결되어 있습니다.
                각 지원사를 종료 처리하거나 인계인수 교체로 넘겨 정돈하세요.
              </p>
              <div className="space-y-3">
                {(cleanupTarget.assignedHelperIds || []).map((workerId) => {
                  const worker = workers.find((w) => w.id === workerId);
                  const action = cleanupActions[workerId] || { mode: "end", endDate: new Date().toISOString().slice(0, 10), workerStatus: "대기" };
                  if (!worker) return null;
                  return (
                    <div key={workerId} className="border rounded-lg p-3 space-y-3">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="font-medium">{worker.name}</p>
                          <p className="text-xs text-muted-foreground">{worker.phone || "연락처 없음"}</p>
                        </div>
                        <div className="flex flex-wrap gap-1">
                          {getWorkerStatusBadges(worker).map((badge) => <Badge key={badge.label} className={badge.className}>{badge.label}</Badge>)}
                        </div>
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                        <div className="space-y-2">
                          <Label>처리 방식</Label>
                          <Select value={action.mode} onValueChange={(v) => updateCleanupAction(workerId, { mode: v as "end" | "handover" })}>
                            <SelectTrigger><SelectValue /></SelectTrigger>
                            <SelectContent>
                              <SelectItem value="end">종료 처리</SelectItem>
                              <SelectItem value="handover">인계인수로 교체</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                        {action.mode === "end" ? (
                          <>
                            <div className="space-y-2">
                              <Label>서비스 종료일</Label>
                              <Input type="date" value={action.endDate} onChange={(e) => updateCleanupAction(workerId, { endDate: e.target.value })} />
                            </div>
                            <div className="space-y-2">
                              <Label>지원사 상태</Label>
                              <Select value={action.workerStatus} onValueChange={(v) => updateCleanupAction(workerId, { workerStatus: v as "대기" | "퇴사" })}>
                                <SelectTrigger><SelectValue /></SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="대기">대기</SelectItem>
                                  <SelectItem value="퇴사">퇴사</SelectItem>
                                </SelectContent>
                              </Select>
                            </div>
                          </>
                        ) : (
                          <div className="md:col-span-2 text-sm text-muted-foreground flex items-end">
                            이 지원사를 전임자(인계자)로 지정하여 인계인수서 작성 화면으로 이동합니다.
                          </div>
                        )}
                      </div>
                      <div className="flex justify-end">
                        <Button size="sm" onClick={() => cleanupWorkerAssignment(workerId)}>
                          {action.mode === "handover" ? "인계인수서 작성" : "종료 처리 적용"}
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
      <AlertDialog open={!!handoverGate} onOpenChange={(open) => !open && setHandoverGate(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>담당자 변경을 위해서는 인계인수서 작성이 필요합니다</AlertDialogTitle>
            <AlertDialogDescription>
              {handoverGate?.userName} 이용자에게 이미 담당 활동지원사({handoverGate?.prevWorkerNames})가 있습니다.
              기존 지원사를 종료 처리할지, 인계인수 교체로 진행할지 선택해야 변경이 반영됩니다.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-2">
              <Label>변경 방식</Label>
              <Select value={handoverMode} onValueChange={(v) => setHandoverMode(v as "end" | "handover")}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="end">기존 지원사 종료</SelectItem>
                  <SelectItem value="handover">인계인수 교체</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>기존 지원사 서비스 종료일</Label>
              <Input type="date" value={handoverEndDate} onChange={(e) => setHandoverEndDate(e.target.value)} />
            </div>
            {handoverMode === "end" && (
              <div className="space-y-2">
                <Label>종료 후 기존 지원사 상태</Label>
                <Select value={handoverWorkerStatus} onValueChange={(v) => setHandoverWorkerStatus(v as "대기" | "퇴사")}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="대기">대기</SelectItem>
                    <SelectItem value="퇴사">퇴사</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            )}
            <div className="space-y-2">
              <Label>{handoverMode === "handover" ? "인계인수서 내용" : "처리 메모"}</Label>
              <Textarea
                value={handoverNote}
                onChange={(e) => setHandoverNote(e.target.value)}
                placeholder="변경 사유, 인계할 서비스 내용, 특이사항을 입력하세요."
              />
            </div>
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setHandoverGate(null)}>취소</AlertDialogCancel>
            <AlertDialogAction onClick={finalizeHandoverSave}>선택 내용 저장 후 변경</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>




      <AlertDialog open={!!terminationFlowTarget} onOpenChange={(open) => !open && setTerminationFlowTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>이용자 종결 절차 선택</AlertDialogTitle>
            <AlertDialogDescription>종결승인서를 저장하기 전에는 이용자 상태와 담당 지원사 배정이 변경되지 않습니다.</AlertDialogDescription>
          </AlertDialogHeader>
          <div className="grid gap-3 py-2">
            <Button variant="destructive" onClick={() => {
              if (!terminationFlowTarget) return;
              const target = terminationFlowTarget;
              setTerminationFlowTarget(null);
              setDetailTarget(null);
              navigate("/terminations?userId=" + encodeURIComponent(target.id) + "&action=termination");
            }}>계약해지 종결승인서 작성</Button>
            <Button variant="outline" className="border-orange-300 text-orange-700" onClick={() => {
              if (!terminationFlowTarget) return;
              const target = terminationFlowTarget;
              setTerminationFlowTarget(null);
              setDetailTarget(null);
              navigate("/terminations?userId=" + encodeURIComponent(target.id) + "&action=waiting");
            }}>매칭을 위한 대기 종결승인서 작성</Button>
          </div>
          <AlertDialogFooter><AlertDialogCancel>취소</AlertDialogCancel></AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <Dialog open={!!detailTarget} onOpenChange={(open) => !open && setDetailTarget(null)}>
        <MobileDetailDialogContent onPointerDownOutside={(event) => event.preventDefault()}>
          <MobileDetailDialogHeader>
            <DialogTitle>{detailTarget ? `${detailTarget.name} 상세 정보` : "이용자 상세"}</DialogTitle>
          </MobileDetailDialogHeader>
          {detailTarget && (
            <>
              <MobileDetailDialogBody>
                <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/20 p-3">
                <div className="flex items-center gap-2">
                  <Badge className={getUserStatusBadgeClass(effectiveUserStatus(detailTarget))}>{effectiveUserStatus(detailTarget)}</Badge>
                  {detailTarget.resignationDate && <span className="text-sm text-muted-foreground">해지일 {detailTarget.resignationDate}</span>}
                </div>
                <Button variant={effectiveUserStatus(detailTarget) === "계약해지" ? "outline" : "destructive"} onClick={() => effectiveUserStatus(detailTarget) === "계약해지" ? navigate("/terminations?userId=" + encodeURIComponent(detailTarget.id)) : setTerminationFlowTarget(detailTarget)}>
                  {effectiveUserStatus(detailTarget) === "계약해지" ? "종결승인서 작성/보기" : "종결"}
                </Button>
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
                  <p className="text-sm text-muted-foreground">계약상태</p>
                  <p className="font-medium">{detailTarget.contractStatus}</p>
                </div>
                <div className="space-y-2">
                  <p className="text-sm text-muted-foreground">바우처 합산시간</p>
                  <p className="font-medium">{formatVoucherHours(detailTarget)}</p>
                </div>
                <div className="space-y-2">
                  <p className="text-sm text-muted-foreground">거주/추가요청</p>
                  <p className="font-medium">{[detailTarget.livingWith, detailTarget.needsSchoolSupport ? "학교내 지원" : ""].filter(Boolean).join(" · ") || "미등록"}</p>
                </div>
                <div className="space-y-2">
                  <p className="text-sm text-muted-foreground">담당 활동지원사</p>
                  <p className="font-medium">{formatCurrentHelper(detailTarget) || "없음"}</p>
                  {(detailTarget.assignedHelperIds?.length || 0) > 1 && (
                    <Button size="sm" variant="destructive" className="mt-2" onClick={() => openCleanupDialog(detailTarget)}>
                      ⚠️ 1:다 매칭 정돈
                    </Button>
                  )}
                </div>
              </div>
              <Card>
                <CardHeader>
                  <CardTitle className="text-sm font-semibold">입력 정보 상세</CardTitle>
                </CardHeader>
                <CardContent className="space-y-5">
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                    <div><p className="text-sm text-muted-foreground">성별 / 나이</p><p className="font-medium">{joinNonEmpty([detailTarget.gender, detailTarget.age ? `${detailTarget.age}세` : ""])}</p></div>
                    <div><p className="text-sm text-muted-foreground">연락처</p><p className="font-medium">{formatUserContact(detailTarget)}</p></div>
                    <div><p className="text-sm text-muted-foreground">장애유형</p><p className="font-medium">{[detailTarget.disabilityType, detailTarget.secondaryDisabilityType].filter(Boolean).join(" / ") || "미등록"}</p></div>
                    <div><p className="text-sm text-muted-foreground">지원 종류</p><p className="font-medium">{joinNonEmpty(detailTarget.supportTypes || [])}</p></div>
                    <div><p className="text-sm text-muted-foreground">바우처 구간</p><p className="font-medium">{formatVoucherTier(detailTarget)}</p></div>
                    {(detailTarget.voucherChangeHistory || []).length > 0 && <div className="md:col-span-3 rounded-md border bg-muted/20 p-3">
                      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
                        <p className="text-sm font-semibold">바우처 변경 이력</p>
                        <p className="text-xs text-muted-foreground">현재 구간·소득은 가장 최근 적용된 변경 후 값입니다.</p>
                      </div>
                      <div className="max-h-40 space-y-2 overflow-y-auto">
                        {[...(detailTarget.voucherChangeHistory || [])].sort((a, b) => String(b.changeDate || "").localeCompare(String(a.changeDate || ""))).map((entry) => (
                          <div key={entry.documentId || entry.id} className="rounded border bg-background px-3 py-2 text-sm">
                            <span className="mr-2 text-xs text-muted-foreground">{entry.changeDate || "적용일 미등록"}</span>
                            <span>{formatVoucherTier({ voucherTier: entry.previousTier, voucherTierLabel: entry.previousTierLabel, voucherIncomeType: entry.previousIncomeType }, "이전 정보 미등록")} ({entry.previousHours || 0}시간)</span>
                            <span className="mx-2 text-muted-foreground">→</span>
                            <span className="font-semibold text-primary">{formatVoucherTier({ voucherTier: entry.nextTier, voucherTierLabel: entry.nextTierLabel, voucherIncomeType: entry.nextIncomeType }, "변경 정보 미등록")} ({entry.nextHours || 0}시간)</span>
                          </div>
                        ))}
                      </div>
                    </div>}
                    <div><p className="text-sm text-muted-foreground">서비스 시작일 / 해지일</p><p className="font-medium">{joinNonEmpty([detailTarget.serviceStartDate, detailTarget.resignationDate])}</p></div>
                    <div className="md:col-span-2"><p className="text-sm text-muted-foreground">주소</p><p className="font-medium">{detailTarget.address || "미등록"}</p></div>
                    <div><p className="text-sm text-muted-foreground">거주자</p><p className="font-medium">{detailTarget.livingWith || "미등록"}</p></div>
                    <div><p className="text-sm text-muted-foreground">생활/환경</p><p className="font-medium">{joinNonEmpty([detailTarget.hasPet ? "반려동물" : "", detailTarget.needsVehicle ? "차량 필요" : "", detailTarget.usesDiaper ? "기저귀 사용" : "", detailTarget.needsAftercare ? "배변뒤처리" : "", detailTarget.wantsWeekendSupport ? "주말지원" : "", detailTarget.needsSchoolSupport ? "학교내 지원" : ""])}</p></div>
                    <div><p className="text-sm text-muted-foreground">성별 선호</p><p className="font-medium">{detailTarget.femaleOnly ? "여성만 원함" : detailTarget.maleOnly ? "남성만 원함" : "상관없음"}</p></div>
                    <div><p className="text-sm text-muted-foreground">보호자</p><p className="font-medium">{joinNonEmpty([detailTarget.guardianName, detailTarget.guardianRelation, detailTarget.guardianPhone])}</p></div>
                  </div>
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    <div><p className="text-sm text-muted-foreground">이동 시 유의점</p><p className="whitespace-pre-wrap rounded-md bg-muted/30 p-3 text-sm">{detailTarget.movementNote || "미등록"}</p></div>
                    <div><p className="text-sm text-muted-foreground">가사 지원 시 유의점</p><p className="whitespace-pre-wrap rounded-md bg-muted/30 p-3 text-sm">{detailTarget.houseworkNote || "미등록"}</p></div>
                    <div><p className="text-sm text-muted-foreground">희망 활동지원사</p><p className="whitespace-pre-wrap rounded-md bg-muted/30 p-3 text-sm">{detailTarget.preferredWorkerTraits || "미등록"}</p></div>
                    <div><p className="text-sm text-muted-foreground">특이사항</p><p className="whitespace-pre-wrap rounded-md bg-muted/30 p-3 text-sm">{detailTarget.notes || "미등록"}</p></div>
                  </div>
                  {(detailTarget.assignedHelperIds || []).length > 0 && (
                    <div className="space-y-2">
                      <p className="text-sm font-semibold">지원사별 실제 서비스 제공시간</p>
                      <div className="grid gap-2 md:grid-cols-2">
                        {(detailTarget.assignedHelperIds || []).map((workerId, workerIndex) => {
                          const worker = workers.find((item) => item.id === workerId);
                          const schedule = (detailTarget.assignedHelperIds || []).length === 1 && hasServiceSchedule(detailTarget.weeklySchedule)
                            ? detailTarget.weeklySchedule
                            : detailTarget.assignmentSchedules?.[workerId] || ((detailTarget.assignedHelperIds || []).length === 1 ? detailTarget.weeklySchedule : undefined);
                          const color = WEEKLY_SCHEDULE_COLORS[workerIndex % WEEKLY_SCHEDULE_COLORS.length];
                          return (
                            <div key={workerId} className={`rounded-md border ${color.border} bg-muted/20 p-3`}>
                              <p className={`font-semibold ${color.text}`}><span className={`mr-1.5 inline-block h-2.5 w-2.5 rounded-full ${color.dot}`} />{worker?.name || workerId}</p>
                              <p className="mt-1 text-sm text-muted-foreground">{formatScheduleSummary(schedule)}</p>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                  <div>
                    <p className="mb-2 text-sm text-muted-foreground">필요 요일 및 시간</p>
                    <WeeklySchedulePicker
                      value={detailTarget.weeklySchedule}
                      onChange={() => undefined}
                      readOnly
                      comparisonSchedules={(detailTarget.assignedHelperIds || []).map((workerId) => ({
                        name: workers.find((worker) => worker.id === workerId)?.name || workerId,
                        schedule: (detailTarget.assignedHelperIds || []).length === 1 && hasServiceSchedule(detailTarget.weeklySchedule)
                          ? detailTarget.weeklySchedule
                          : detailTarget.assignmentSchedules?.[workerId] || ((detailTarget.assignedHelperIds || []).length === 1 ? detailTarget.weeklySchedule : undefined),
                      }))}
                    />
                    <div className="mt-3 rounded-lg border border-primary/30 bg-primary/5 px-3 py-2 text-sm font-semibold text-foreground">
                      {formatRequiredVoucherGap(detailTarget)}
                    </div>
                  </div>
                </CardContent>
              </Card>              <Card>
                <CardHeader>
                  <CardTitle className="text-sm font-semibold">계약 이력 (History)</CardTitle>
                </CardHeader>
                <CardContent className="space-y-2">
                  <p className="text-xs text-muted-foreground">계약 기간을 정정한 뒤 활동지원사 서비스 기간과 종결승인서도 확인해주세요.</p>
                  <AddHistoricalPeriod key={detailTarget.id} id={detailTarget.id} kind="user" onSaved={(patch) => setDetailTarget((current) => current?.id === detailTarget.id ? { ...current, ...patch } as ServiceUser & { id: string } : current)} />
                  {chronologicalPeriods<{ id: string; startDate: string; endDate: string | null; status: string; reason?: string }>(detailTarget.contractHistory?.length ? detailTarget.contractHistory : [{ id: "legacy", startDate: detailTarget.serviceStartDate || detailTarget.receiptDate || "", endDate: detailTarget.resignationDate || null, status: effectiveUserStatus(detailTarget), reason: detailTarget.terminationReason || detailTarget.txtUMemostop }]).map(({ entry, originalIndex: index }, position) => (
                    <div key={`${entry.id}-${index}`} className="rounded-md border-l-4 border-primary bg-muted/30 px-3 py-2 text-sm">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p>{position + 1}차: {entry.startDate || "시작일 미등록"} ~ {entry.endDate || "진행 중"}{entry.reason ? ` (${entry.reason})` : ""}</p>
                        <Button type="button" size="sm" variant="outline" onClick={() => setContractPeriodEdit({ userId: detailTarget.id, index, start: entry.startDate || "", end: entry.endDate || "" })}>계약 기간 수정</Button>
                      </div>
                      {contractPeriodEdit?.userId === detailTarget.id && contractPeriodEdit.index === index && <div id="contract-period-editor" className="mt-3 flex flex-wrap items-end gap-3 border-t pt-3">
                        <div><Label>계약 시작일</Label><Input type="date" value={contractPeriodEdit.start} onChange={(event) => setContractPeriodEdit((current) => current && { ...current, start: event.target.value })} /></div>
                        {entry.endDate && <div><Label>계약 종료일 (비우면 진행 중으로 정정)</Label><Input type="date" min={contractPeriodEdit.start || undefined} value={contractPeriodEdit.end} onChange={(event) => setContractPeriodEdit((current) => current && { ...current, end: event.target.value })} /></div>}
                        <Button type="button" size="sm" disabled={contractPeriodSaving} onClick={() => void saveContractPeriod()}>기간 저장</Button>
                        <Button type="button" size="sm" variant="outline" disabled={contractPeriodSaving} onClick={() => setContractPeriodEdit(null)}>취소</Button>
                      </div>}
                    </div>
                  ))}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="text-sm font-semibold">활동지원사별 서비스 기간</CardTitle>
                </CardHeader>
                <CardContent>
                  {renderMatchingPeriodEditor(detailTarget)}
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
                      setMatchHistoryForm({type: "매칭", workerId: "", workerName: "", workerPhone: "", date: new Date().toISOString().slice(0,10), endDate: "", attemptDate: new Date().toISOString().slice(0,10), attemptResult: "", failureReason: "기타", reason: "추가", reasonDetail: "", notes: "", serviceSchedule: []});
                      setEditingMatchHistoryId(null);
                      setMatchHistoryDialogOpen(true);
                    }}>＋ 기록 추가</Button>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <AddHistoricalMatch key={detailTarget.id} userId={detailTarget.id} users={users} workers={workers} onSaved={(userId, history) => setDetailTarget((current) => current?.id === userId ? { ...current, matchingHistory: history } : current)} />
                    {selectedMatchingLogs.length === 0 ? (
                      <p className="text-sm text-muted-foreground">기록된 매칭 이력이 없습니다.</p>
                    ) : (
                      selectedMatchingLogs.map((match) => {
                        const handoverDoc = getHandoverForMatch(match);
                        const needsHandover = !handoverDoc && (match.type === "해제" || match.reason === "인계" || match.reason === "교체" || !!match.endDate);
                        const matchSchedule = match.serviceSchedule || detailTarget.assignmentSchedules?.[match.workerId];
                        return (
                        <div key={match.id || [match.date, match.workerId].join("-")} className="border rounded-lg p-3 hover:bg-muted">
                          <div className="flex justify-between items-start gap-3">
                            <div className="cursor-pointer flex-1" onClick={() => setExpandedMatchId(expandedMatchId === match.id ? null : match.id)}>
                              <p className="font-semibold">{match.date}{match.endDate ? ` ~ ${match.endDate}` : ""} · {match.type}</p>
                              <p className="text-sm text-muted-foreground">{match.workerName} · {match.workerPhone}</p>
                              <p className="mt-1 text-xs font-medium text-primary">서비스 시간: {formatScheduleSummary(matchSchedule)}</p>
                              <div className="mt-2 flex flex-wrap gap-2">
                                {handoverDoc ? (
                                  <Badge>인계인수서 작성완료</Badge>
                                ) : needsHandover ? (
                                  <button type="button" onClick={(event) => { event.stopPropagation(); openHandoverFromMatch(match); }} aria-label="인계인수서 미작성, 클릭하여 작성">
                                    <Badge variant="secondary" className="cursor-pointer hover:bg-primary hover:text-primary-foreground">인계인수서 미작성 · 클릭하여 작성</Badge>
                                  </button>
                                ) : (
                                  <Badge variant="secondary">인계인수서 미작성</Badge>
                                )}
                              </div>
                            </div>
                            <div className="flex gap-1">
                              <Button size="sm" variant="ghost" onClick={(e) => { e.stopPropagation(); setMatchHistoryForm({type: match.type, workerId: match.workerId, workerName: match.workerName, workerPhone: match.workerPhone, date: match.date, endDate: match.endDate || "", attemptDate: match.attemptDate || match.date, attemptResult: match.attemptResult || match.notes || "", failureReason: match.failureReason || "기타", reason: match.reason || "추가", reasonDetail: match.reasonDetail || "", notes: match.notes || "", serviceSchedule: match.serviceSchedule || detailTarget.assignmentSchedules?.[match.workerId] || []}); setEditingMatchHistoryId(match.id || null); setMatchHistoryDialogOpen(true); }}>✏️</Button>
                              {match.id && <Button size="sm" variant="ghost" onClick={async (e) => { e.stopPropagation(); if (match.endDate) { toast({ title: "종료된 매칭은 이용자 상세에서 취소해주세요", description: "활동지원사별 서비스 기간의 매칭 등록 취소를 사용하면 현재 배정을 보존합니다.", variant: "destructive" }); return; } if (!confirm("정말 이 기록(또는 인원)을 삭제하시겠습니까? 연결된 매칭 이력도 함께 정리됩니다.")) return; await deleteMatchingHistoryAndSync({ ...match, id: match.id }); toast({ title: "매칭 이력 삭제 및 배정 정보 동기화 완료" }); }}>삭제</Button>}
                            </div>
                          </div>
                          {expandedMatchId === match.id && (
                            <div className="mt-3 text-sm whitespace-pre-wrap">{match.attemptResult || match.notes || "상세 없음"}</div>
                          )}
                        </div>
                        );
                      })
                    )}
                  </CardContent>
                </Card>
              </div>

                </div>
              </MobileDetailDialogBody>
              <MobileDetailDialogFooter>
                <Button variant="destructive" onClick={() => { if (detailTarget) { setDeleteTarget(detailTarget); setDetailTarget(null); } }}>삭제</Button>
                <Button variant="outline" onClick={() => detailTarget && navigate("/terminations?userId=" + encodeURIComponent(detailTarget.id))}>종결승인서</Button>
                <Button variant="outline" onClick={() => detailTarget && navigate("/salary-changes?userId=" + detailTarget.id)}>급여변경</Button>
                <Button variant="outline" onClick={() => detailTarget && startEdit(detailTarget)}>수정</Button>
                <Button onClick={() => setDetailTarget(null)}>닫기</Button>
              </MobileDetailDialogFooter>
            </>
          )}
        </MobileDetailDialogContent>
      
            {/* 매칭 히스토리 추가/수정 다이얼로그 */}
            <Dialog open={matchHistoryDialogOpen} onOpenChange={setMatchHistoryDialogOpen}>
              <DialogContent className="flex max-h-[90dvh] w-[95vw] max-w-3xl flex-col overflow-hidden" onPointerDownOutside={(event) => event.preventDefault()}>
                <DialogHeader className="shrink-0">
                  <DialogTitle>{editingMatchHistoryId ? "매칭 이력 수정" : "매칭 이력 추가"}</DialogTitle>
                </DialogHeader>
                <div className="min-h-0 flex-1 space-y-3 overflow-y-auto py-2">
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
                    <label className="text-sm font-medium">활동지원사</label>
                    <SearchableNameSelect label="매칭 이력 활동지원사" value={matchHistoryForm?.workerId || ""} onValueChange={(id) => { const worker = workers.find((item) => item.id === id); setMatchHistoryForm((current) => current ? { ...current, workerId: id, workerName: worker?.name || "", workerPhone: worker?.phone || "", serviceSchedule: current.workerId === id ? current.serviceSchedule : [] } : current); }} options={workers.map((worker) => ({ id: worker.id, name: worker.name, detail: [worker.phone || "연락처 없음", worker.contractStatus].filter(Boolean).join(" · ") }))} />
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
                      <div>
                        <label className="text-sm font-medium">시작일</label>
                        <Input type="date" value={matchHistoryForm?.date || ""} onChange={(e) => matchHistoryForm && setMatchHistoryForm({...matchHistoryForm, date: e.target.value})} />
                      </div>
                      <div>
                        <label className="text-sm font-medium">종료일</label>
                        <Input type="date" value={matchHistoryForm?.endDate || ""} onChange={(e) => matchHistoryForm && setMatchHistoryForm({...matchHistoryForm, endDate: e.target.value, type: e.target.value ? "해제" : matchHistoryForm.type})} />
                      </div>
                    </div>
                  )}
                  {matchHistoryForm && matchHistoryForm.type !== "시도" && matchHistoryForm.type !== "실패" && !matchHistoryForm.endDate && (
                    <div className="space-y-2 rounded-lg border bg-muted/20 p-3">
                      <div>
                        <label className="text-sm font-semibold">이 지원사의 실제 서비스 제공시간</label>
                        <p className="text-xs text-muted-foreground">1:다 매칭에서는 다른 지원사와 겹치는 요일·시간을 저장할 수 없습니다.</p>
                      </div>
                      <WeeklySchedulePicker
                        value={matchHistoryForm.serviceSchedule}
                        onChange={(serviceSchedule) => setMatchHistoryForm({ ...matchHistoryForm, serviceSchedule })}
                      />
                    </div>
                  )}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                    <div>
                      <label className="text-sm font-medium">변경 사유</label>
                      <Select value={matchHistoryForm?.reason || "추가"} onValueChange={(v) => matchHistoryForm && setMatchHistoryForm({...matchHistoryForm, reason: v as MatchingHistoryReason})}>
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>
                          {MATCH_REASON_OPTIONS.map((reason) => <SelectItem key={reason} value={reason}>{reason}</SelectItem>)}
                        </SelectContent>
                      </Select>
                    </div>
                    <div>
                      <label className="text-sm font-medium">상세 사유</label>
                      <Input placeholder="상세 사유 입력" value={matchHistoryForm?.reasonDetail || ""} onChange={(e) => matchHistoryForm && setMatchHistoryForm({...matchHistoryForm, reasonDetail: e.target.value})} />
                    </div>
                  </div>
                  <div>
                    <label className="text-sm font-medium">비고</label>
                    <Input placeholder="비고 입력" value={matchHistoryForm?.notes || ""} onChange={(e) => matchHistoryForm && setMatchHistoryForm({...matchHistoryForm, notes: e.target.value})} />
                  </div>
                </div>
                <div className="sticky bottom-0 flex shrink-0 justify-end gap-2 border-t bg-background pt-3">
                  <Button variant="outline" onClick={() => setMatchHistoryDialogOpen(false)}>취소</Button>
                  <Button disabled={!matchHistoryForm?.workerId || ((matchHistoryForm?.type === "시도" || matchHistoryForm?.type === "실패") ? !matchHistoryForm?.attemptDate || !matchHistoryForm?.attemptResult.trim() : !matchHistoryForm?.date)} onClick={async () => {
                    if (!matchHistoryForm || !detailTarget) return;
                    const w = workers.find(x => x.id === matchHistoryForm.workerId);
                    if (!w?.id) return;
                    const isAttempt = matchHistoryForm.type === "시도" || matchHistoryForm.type === "실패";
                    const previousLog = editingMatchHistoryId ? matchingLogs.find((record) => record.id === editingMatchHistoryId) : undefined;
                    if (previousLog && (previousLog.endDate || previousLog.type === "해제")) {
                      toast({ title: "종료된 매칭 기간은 이용자 상세에서 수정해주세요", description: "활동지원사별 서비스 기간의 '기간 수정'을 이용하면 현재 배정을 보호합니다.", variant: "destructive" });
                      return;
                    }
                    if (!isAttempt && matchHistoryForm.endDate && matchHistoryForm.endDate < matchHistoryForm.date) {
                      toast({ title: "서비스 종료일을 확인해주세요", description: "종료일은 시작일보다 빠를 수 없습니다.", variant: "destructive" });
                      return;
                    }
                    const latestDetailTarget = users.find((user) => user.id === detailTarget.id) || detailTarget;
                    const existingCurrent = getCurrentMatchingEntry(latestDetailTarget);
                    const isEnded = !isAttempt && (!!matchHistoryForm.endDate || matchHistoryForm.type === "해제");
                    if (!editingMatchHistoryId && isEnded && (matchHistoryForm.endDate || matchHistoryForm.date) < new Date().toLocaleDateString("sv-SE")) {
                      toast({ title: "과거 매칭은 별도로 추가해주세요", description: "매칭 이력의 '과거 매칭 이력 추가'를 사용하면 현재 배정과 시간표가 유지됩니다. 현재 서비스 종료는 서비스 종료/교체에서 처리해주세요.", variant: "destructive" });
                      return;
                    }
                    let recontractPatch: Partial<ServiceUser> = {};
                    let rehirePatch: Partial<Worker> = {};
                    if (!isAttempt && !isEnded && effectiveUserStatus(detailTarget) === "계약해지") {
                      if (!window.confirm(`${matchHistoryForm.date}부터 이용자를 재계약하시겠습니까? 기존 계약 종료 이력은 보존됩니다.`)) return;
                      try { recontractPatch = prepareUserRecontract(detailTarget, matchHistoryForm.date); }
                      catch (error) { toast({ title: "재계약 날짜를 확인해주세요", description: error instanceof Error ? error.message : "계약 이력을 확인해주세요.", variant: "destructive" }); return; }
                    }
                    if (!isAttempt && !isEnded && isWorkerRetired(w)) {
                      if (!window.confirm(`${w.name} 활동지원사를 ${matchHistoryForm.date}부터 재입사 처리하시겠습니까? 기존 퇴사 이력은 보존됩니다.`)) return;
                      try { rehirePatch = prepareWorkerRehire(w, matchHistoryForm.date); }
                      catch (error) { toast({ title: "재입사 날짜를 확인해주세요", description: error instanceof Error ? error.message : "근무 이력을 확인해주세요.", variant: "destructive" }); return; }
                    }
                    const eventDate = isAttempt ? matchHistoryForm.attemptDate : matchHistoryForm.date;
                    const currentIds = [...new Set([...(latestDetailTarget.assignedHelperIds || []), ...(latestDetailTarget.assigned_workers || [])])];
                    const prospectiveIds = isEnded
                      ? currentIds.filter((id) => id !== matchHistoryForm.workerId)
                      : Array.from(new Set([...currentIds, matchHistoryForm.workerId]));
                    const prospectiveSchedules = {
                      ...(latestDetailTarget.assignmentSchedules || {}),
                      ...(!isEnded ? { [matchHistoryForm.workerId]: matchHistoryForm.serviceSchedule } : {}),
                    };
                    if (!isEnded && currentIds.length === 1 && hasServiceSchedule(latestDetailTarget.weeklySchedule)) {
                      prospectiveSchedules[currentIds[0]] = latestDetailTarget.weeklySchedule;
                    }
                    const latestActiveLogs = matchingLogs
                      .filter((record) => record.userId === latestDetailTarget.id && record.type === "매칭" && !record.endDate)
                      .sort((a, b) => getComparableDateValue(b.date).localeCompare(getComparableDateValue(a.date)));
                    const latestScheduleByWorker = new Map<string, WeeklySchedule[]>();
                    for (const record of latestActiveLogs) {
                      if (record.workerId && record.serviceSchedule
                        && !Object.prototype.hasOwnProperty.call(prospectiveSchedules, record.workerId)
                        && !latestScheduleByWorker.has(record.workerId)) {
                        latestScheduleByWorker.set(record.workerId, record.serviceSchedule);
                      }
                    }
                    for (const entry of latestDetailTarget.matchingHistory || []) {
                      if (entry.workerId && !entry.serviceEndDate && entry.serviceSchedule
                        && !Object.prototype.hasOwnProperty.call(prospectiveSchedules, entry.workerId)
                        && !latestScheduleByWorker.has(entry.workerId)) {
                        latestScheduleByWorker.set(entry.workerId, entry.serviceSchedule);
                      }
                    }
                    for (const [workerId, schedule] of latestScheduleByWorker) {
                      prospectiveSchedules[workerId] = schedule;
                    }
                    if (!isAttempt && !isEnded && prospectiveIds.length > 1) {
                      const missingIds = getMissingAssignmentScheduleIds(prospectiveIds, prospectiveSchedules);
                      if (!editingMatchHistoryId && missingIds.length > 0) {
                        const names = missingIds.map((id) => workers.find((worker) => worker.id === id)?.name || id).join(", ");
                        toast({ title: "기존 지원사의 서비스 시간을 먼저 입력해주세요", description: `미입력: ${names}`, variant: "destructive" });
                        return;
                      }
                      if (!matchHistoryForm.serviceSchedule.some((day) => day.slots.length > 0)) {
                        toast({ title: "서비스 제공시간을 입력해주세요", variant: "destructive" });
                        return;
                      }
                      const conflict = findAssignmentScheduleConflict(prospectiveIds, prospectiveSchedules);
                      if (conflict) {
                        const first = workers.find((worker) => worker.id === conflict.firstWorkerId)?.name || conflict.firstWorkerId;
                        const second = workers.find((worker) => worker.id === conflict.secondWorkerId)?.name || conflict.secondWorkerId;
                        toast({ title: "서비스 제공시간이 겹칩니다", description: `${first} / ${second} · ${conflict.day}요일 ${conflict.startTime}~${conflict.endTime}`, variant: "destructive" });
                        return;
                      }
                    }
                    const payload: any = {
                      type: isEnded ? "해제" : matchHistoryForm.type,
                      userId: detailTarget.id,
                      userName: detailTarget.name,
                      userPhone: detailTarget.phone,
                      workerId: matchHistoryForm.workerId,
                      workerName: w.name || "",
                      workerPhone: w.phone || "",
                      date: eventDate,
                      endDate: isAttempt ? undefined : matchHistoryForm.endDate || undefined,
                      attemptDate: isAttempt ? matchHistoryForm.attemptDate : undefined,
                      attemptResult: isAttempt ? matchHistoryForm.attemptResult : undefined,
                      status: matchHistoryForm.type === "실패" ? "매칭 실패" : matchHistoryForm.type === "시도" ? "매칭 시도중" : isEnded ? undefined : "매칭 완료",
                      failureReason: matchHistoryForm.type === "실패" ? matchHistoryForm.failureReason : undefined,
                      rejectionScoreDelta: matchHistoryForm.type === "실패" ? MATCHING_FAILURE_SCORE_DELTA : undefined,
                      reason: matchHistoryForm.reason || (isEnded ? "종료" : "추가"),
                      reasonDetail: matchHistoryForm.reasonDetail || undefined,
                      serviceSchedule: !isAttempt ? matchHistoryForm.serviceSchedule : undefined,
                      notes: matchHistoryForm.notes || matchHistoryForm.reasonDetail || undefined,
                    };
                    if (editingMatchHistoryId) {
                      await updateMatchingHistory(editingMatchHistoryId, payload);
                      toast({ title: "매칭 이력 수정 완료" });
                    } else if (matchHistoryForm.type === "실패") {
                      await recordMatchingFailure(payload as MatchingHistoryRecord, detailTarget, w as Worker & { id: string });
                      toast({ title: "매칭 실패 반영 완료", description: "공용 이력과 양쪽 거부점수가 한 번에 저장되어 향후 추천 적합도에서 차감됩니다." });
                    } else {
                      await addMatchingHistory(payload);
                      toast({ title: "매칭 이력 추가 완료" });
                    }

                    if (isAttempt) {
                      setMatchHistoryDialogOpen(false);
                      setMatchHistoryForm(null);
                      return;
                    }

                    const storedEntries = detailTarget.matchingHistory || [];
                    const derivedEntries = getDocumentMatchingEntries(detailTarget).filter((entry) => !storedEntries.some((stored) => stored.workerId === entry.workerId));
                    const existingEntries = [...storedEntries, ...derivedEntries]
                      .filter((entry) => entry.workerId !== matchHistoryForm.workerId || (entry.serviceEndDate && entry.serviceStartDate !== matchHistoryForm.date))
                      .map((entry) => !isEnded && currentIds.length === 1 && entry.workerId === currentIds[0] && !entry.serviceEndDate && hasServiceSchedule(latestDetailTarget.weeklySchedule)
                        ? { ...entry, serviceSchedule: latestDetailTarget.weeklySchedule, updatedAt: new Date().toISOString() }
                        : entry);
                    const nextEntry: DocumentMatchingHistoryEntry = {
                      id: editingMatchHistoryId || `${matchHistoryForm.workerId}-${matchHistoryForm.date}`,
                      workerId: matchHistoryForm.workerId,
                      workerName: w.name || "",
                      workerPhone: w.phone || "",
                      serviceStartDate: matchHistoryForm.date,
                      serviceEndDate: matchHistoryForm.endDate || (isEnded ? matchHistoryForm.date : null),
                      reason: payload.reason,
                      reasonDetail: matchHistoryForm.reasonDetail || matchHistoryForm.notes || "",
                      serviceSchedule: matchHistoryForm.serviceSchedule,
                      updatedAt: new Date().toISOString(),
                    };
                    const nextHistory = [...existingEntries, nextEntry];
                    const activeIds = nextHistory
                      .filter((entry) => entry.serviceEndDate === null || entry.serviceEndDate === "")
                      .sort((a, b) => getComparableDateValue(b.serviceStartDate).localeCompare(getComparableDateValue(a.serviceStartDate)))
                      .map((entry) => entry.workerId);
                    const arrays = buildHelperArraysFromIds(Array.from(new Set(activeIds)), workers);
                    const nextAssignmentSchedules = { ...(detailTarget.assignmentSchedules || {}) };
                    if (!isEnded && currentIds.length === 1 && hasServiceSchedule(latestDetailTarget.weeklySchedule)) {
                      nextAssignmentSchedules[currentIds[0]] = latestDetailTarget.weeklySchedule;
                    }
                    if (isEnded) delete nextAssignmentSchedules[matchHistoryForm.workerId];
                    else nextAssignmentSchedules[matchHistoryForm.workerId] = matchHistoryForm.serviceSchedule;
                    const userPayload: Partial<ServiceUser> = {
                      matchingHistory: nextHistory,
                      assignmentSchedules: nextAssignmentSchedules,
                      assignedHelperIds: arrays.ids,
                      assigned_workers: arrays.ids,
                      assignedHelperNames: arrays.names,
                      assignedHelperPhones: arrays.phones,
                      contractStatus: detailTarget.contractStatus === "계약해지" || detailTarget.contractStatus === "타기관 계약" || detailTarget.contractStatus === "보류"
                        ? detailTarget.contractStatus
                        : arrays.ids.length > 0 ? "서비스중" : "대기",
                      ...recontractPatch,
                    };
                    await update(detailTarget.id, userPayload);
                    await syncUserToWorkers(detailTarget.id, { ...detailTarget, ...userPayload }, workers, detailTarget.assignedHelperIds || [], updateWorker);
                    if (!isEnded && currentIds.length === 1 && currentIds[0] !== matchHistoryForm.workerId && hasServiceSchedule(latestDetailTarget.weeklySchedule)) {
                      const previousWorkerId = currentIds[0];
                      const previousEntry = existingEntries.find((entry) => entry.workerId === previousWorkerId && !entry.serviceEndDate);
                      const previousLogs = matchingLogs.filter((record) => record.userId === detailTarget.id && record.workerId === previousWorkerId && record.type === "매칭" && !record.endDate);
                      const logsToUpdate = previousEntry
                        ? previousLogs.filter((record) => record.date === previousEntry.serviceStartDate)
                        : previousLogs;
                      await Promise.all((logsToUpdate.length ? logsToUpdate : previousLogs).filter((record) => record.id).map((record) => updateMatchingHistory(record.id!, { serviceSchedule: latestDetailTarget.weeklySchedule })));
                    }
                    if (!isEnded) {
                      await updateWorker(matchHistoryForm.workerId, { ...rehirePatch, contractStatus: "근무중", serviceStartDate: matchHistoryForm.date, serviceEndDate: null, retirementDate: "", resignationDate: "" });
                    } else {
                      await updateWorker(matchHistoryForm.workerId, { contractStatus: (w.assignedUserIds || []).length > 0 ? "근무중" : "대기", serviceEndDate: matchHistoryForm.endDate || matchHistoryForm.date });
                    }

                    const updatedUser = { ...detailTarget, ...userPayload } as ServiceUser & { id: string };
                    setDetailTarget(updatedUser);
                    resetMatchingPeriodDrafts(updatedUser);
                    setMatchHistoryDialogOpen(false);
                    setMatchHistoryForm(null);
                    if (isEnded || (existingCurrent?.workerId && existingCurrent.workerId !== matchHistoryForm.workerId)) {
                      setPostServiceEndTarget({
                        userId: detailTarget.id,
                        workerId: isEnded ? matchHistoryForm.workerId : existingCurrent?.workerId || matchHistoryForm.workerId,
                        nextWorkerId: isEnded ? undefined : matchHistoryForm.workerId,
                        endDate: matchHistoryForm.endDate || matchHistoryForm.date,
                      });
                    }
                  }}>저장</Button>
                </div>
              </DialogContent>
            </Dialog>
</Dialog>
    </div>
  );
};

export default UserManagement;
