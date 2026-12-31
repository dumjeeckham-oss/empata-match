export const VOUCHER_HOURS: Record<number, number> = {
  1: 470, 2: 440, 3: 410, 4: 380, 5: 360, 6: 330, 7: 300,
  8: 270, 9: 240, 10: 210, 11: 180, 12: 150, 13: 120, 14: 90, 15: 60,
};

export const DISABILITY_TYPES = [
  "지체장애", "뇌병변장애", "시각장애", "청각장애", "언어장애",
  "지적장애", "자폐성장애", "정신장애", "신장장애", "심장장애",
  "호흡기장애", "간장애", "안면장애", "장루·요루장애", "뇌전증장애",
] as const;

export const SUPPORT_TYPES = ["사회지원", "신체지원", "가사지원", "목욕"] as const;
export const ENVIRONMENT_TAGS = ["기저귀", "반려동물", "흡연", "와상", "차량필요"] as const;

export const WORKER_REJECTION_TYPES = [
  "성인거부", "남성거부", "여성거부", "흡연자거부", "반려동물거부",
  "와상거부", "기저귀거부", "요리거부", "목욕거부", "주말거부",
] as const;

export const EXPERIENCE_OPTIONS = [
  "경력없음", "1년 미만", "1년", "2년", "3년", "4년", "5년 이상"
] as const;

export const TERMINATION_REASONS = [
  "사망", "이중서비스", "기관변경", "타서비스전환",
  "등급변경", "병원장기입원", "사업변경", "가족이 직접 돌봄",
  "개인사정", "기타",
] as const;

export interface WeeklySchedule {
  day: "월" | "화" | "수" | "목" | "금" | "토" | "일";
  slots: number[]; // 0-47 (30분 단위, 00:00 = 0)
  alternativeSlots?: number[]; // 2안 필요시간
}

export type MatchingHistoryReason = "교체" | "추가" | "종료" | "인계";

export interface DocumentMatchingHistoryEntry {
  id: string;
  workerId: string;
  workerName: string;
  workerPhone: string;
  serviceStartDate: string;
  serviceEndDate: string | null;
  reason: MatchingHistoryReason;
  reasonDetail?: string;
  /** 1:다 매칭에서 해당 활동지원사가 실제 제공하는 요일·시간 */
  serviceSchedule?: WeeklySchedule[];
  updatedAt?: string;
}

export interface ContractHistoryEntry {
  id: string;
  startDate: string;
  endDate: string | null;
  status: "서비스중" | "계약해지" | "대기";
  reason?: string;
}

export interface EmploymentHistoryEntry {
  id: string;
  startDate: string;
  endDate: string | null;
  status: "재직중" | "퇴사";
  reason?: string;
}

export interface ServiceUser {
  id?: string;
  name: string;
  age: number;
  gender: string;
  /** Excel/Firebase 원본 필드 호환: 이용자 성별 */
  txtUSex?: string;
  phone: string;
  /** 연락처가 이용자 본인 번호인지 여부 */
  isOwnPhone?: boolean;
  /** 주민등록번호는 문자열로 저장하여 앞자리 0과 하이픈을 보존한다. */
  residentNumber?: string;
  /** 이용자 본인부담금 (원) */
  copaymentAmount?: number;
  /** 본인 번호가 아닐 때 연락처 소유자와의 관계 */
  phoneOwnerRelation?: string;
  /** 본인 번호가 아닐 때 연락처 소유자 이름 */
  phoneOwnerName?: string;
  disabilityType: string;
  /** 부장애 또는 추가 장애유형 */
  secondaryDisabilityType?: string;
  birthDate?: string;
  disabilityDegree?: string;
  /** 바우처 등급 구간 (0 = 기타/직접입력) */
  voucherTier: number;
  /** 직접 입력한 바우처 구간명 */
  voucherTierLabel?: string;
  /** 소득수준 구분: 가형~바형 */
  voucherIncomeType?: string;
  voucherHours?: number;
  /** 시도 추가시간 + 시군구 추가시간 합계 */
  additionalHours?: number;
  /** 시도 추가시간 */
  provinceAdditionalHours?: number;
  provinceAdditionalName?: string;
  /** 시군구 추가시간 */
  cityAdditionalHours?: number;
  cityAdditionalName?: string;
  /** 기관 매칭이 아니라 이용자·활동지원사가 이미 매칭된 상태로 계약한 경우 */
  isPreMatched?: boolean;
  requiredDays: string;
  requiredHours: string;
  weeklySchedule?: WeeklySchedule[];
  /** 활동지원사 ID별 실제 서비스 제공시간 (1:다 중복 검증의 기준 데이터) */
  assignmentSchedules?: Record<string, WeeklySchedule[]>;
  supportTypes: string[];
  environmentTags: string[];
  familyMembers: string;
  address: string;
  lat?: number;
  lng?: number;
  hasPet: boolean;
  petNote?: string;
  livingWith: string; // 거주자
  movementNote?: string; // 이동시 유의점
  houseworkNote?: string; // 가사지원시 유의점
  needsVehicle: boolean; // 차량필요 여부
  usesDiaper: boolean; // 기저귀 여부
  preferredWorkerTraits: string; // 희망 활동지원사 선호도
  notes: string;
  needsAftercare?: boolean; // 배변뒤처리 필요
  wantsWeekendSupport?: boolean; // 주말지원 희망
  needsSchoolSupport?: boolean; // 학교내 지원
  femaleOnly?: boolean; // 여성만 원함
  maleOnly?: boolean; // 남성만 원함
  contractStatus: "서비스중" | "작성중" | "계약해지" | "대기" | "타기관 계약" | "보류";
  serviceStartDate: string;
  /** 계약해지 날짜 (resignationDate) */
  resignationDate: string;
  guardianName: string;
  guardianRelation: string;
  guardianPhone: string;
  /** 중단/해지 사유 (txtUMemostop) */
  terminationReason: string;
  /** Excel/Firebase 원본 필드 호환: 중단/해지 사유 */
  txtUMemostop?: string;
  /** Firestore 업무 필드: 담당 활동지원사 ID 배열 */
  assigned_workers?: string[];
  /** 담당 활동지원사 ID 목록 (N:M) */
  assignedHelperIds: string[];
  /** 담당 활동지원사 이름 목록 */
  assignedHelperNames: string[];
  /** 담당 활동지원사 연락처 목록 */
  assignedHelperPhones: string[];
  receiptDate: string; // 최초 접수일
  /** 문서 내부 매칭 이력: 현재 서비스 중은 serviceEndDate=null */
  matchingHistory?: DocumentMatchingHistoryEntry[];
  /** 후임 활동지원사 등록·인계인수서 작성 전 보관하는 변경 요청 */
  pendingHandover?: {
    previousHelperIds: string[];
    requestedHelperIds: string[];
    requestedHelperNames?: string[];
    savedAt: string;
  } | null;
  /** 이용자-활동지원사 조합별 누적 매칭 비적합 점수 */
  rejectionScores?: Record<string, number>;
  /** 실패 사유별 누적 비적합 피드백 */
  matchingPreferences?: Record<string, number>;
  /** 날짜별 바우처 변경 이력 */
  voucherChangeHistory?: VoucherChangeHistoryEntry[];
  /** 재계약을 포함한 전체 계약 기간 이력 */
  contractHistory?: ContractHistoryEntry[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Worker {
  id?: string;
  name: string;
  age: number;
  birthDate?: string;
  gender: string;
  /** Excel/Firebase 원본 필드 호환: 활동지원사 성별 */
  txtHSex?: string;
  phone: string;
  /** 주민등록번호는 문자열로 저장하여 앞자리 0과 하이픈을 보존한다. */
  residentNumber?: string;
  /** 급여/결제 시스템 식별자 */
  paymentId?: string;
  residenceArea: string;
  preferredArea: string;
  address: string;
  lat?: number;
  lng?: number;
  experience: string;
  availableDays: string;
  availableHours: string;
  weeklySchedule?: WeeklySchedule[];
  supportTypes: string[]; // 지원 가능 종류
  rejectionTypes: string[];
  rejectedTasks: string;
  canDrive: boolean;
  animalAllergy: boolean;
  canSupportDiaper?: boolean;
  canSupportAdults?: boolean;
  canSupportMaleUsers?: boolean;
  employedElsewhere?: boolean;
  isForeigner?: boolean;
  hasF4?: boolean;
  hasF5?: boolean;
  certificates: string[]; // 보유 자격증
  certificateNumber: string;
  certificateDate?: string;
  contractStatus: "근무중" | "퇴사" | "대기" | "변경" | "작성중";
  serviceStartDate: string;
  /** 특정 이용자와의 서비스 종료일 기본값 */
  serviceEndDate?: string | null;
  /** 인사 기록용 퇴사일 */
  retirementDate?: string;
  resignationDate: string;
  /** 향정신성 건강검진일 */
  psychiatricCheckDate?: string;
  /** 향정신성 건강검진 미검진 표시 */
  psychiatricCheckUnchecked?: boolean;
  /** 직장 건강검진일 */
  workplaceCheckDate?: string;
  /** 직장 건강검진 미검진 표시 */
  workplaceCheckUnchecked?: boolean;
  notes: string;
  /** 담당 이용자 ID 목록 (N:M) */
  assignedUserIds: string[];
  /** Firestore 업무 필드: 담당 이용자 ID 배열 */
  assigned_users?: string[];
  /** 담당 이용자 이름 목록 */
  assignedUserNames: string[];
  /** 담당 이용자 연락처 목록 */
  assignedUserPhones: string[];
  receiptDate: string; // 최초 접수일
  /** 문서 내부 매칭 이력: 현재 서비스 중은 serviceEndDate=null */
  matchingHistory?: DocumentMatchingHistoryEntry[];
  /** 이용자-활동지원사 조합별 누적 매칭 비적합 점수 */
  rejectionScores?: Record<string, number>;
  /** 실패 사유별 누적 비적합 피드백 */
  matchingPreferences?: Record<string, number>;
  /** 담당 이용자가 없을 때 새 매칭을 기다리는 재직자 여부 */
  waitingForMatch?: boolean;
  /** 퇴사 후 재입사를 포함한 전체 입퇴사 이력 */
  employmentHistory?: EmploymentHistoryEntry[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CounselingRecord {
  revision?: number;
  id?: string;
  targetType: "이용자" | "활동지원사";
  targetId: string;
  targetName: string;
  counselorName: string;
  date: string;
  title?: string;
  content: string;
  /** 상담 결과 */
  result?: string;
  category: string;
  /** 과거 대상자 상태·매칭기간과 무관하게 작성한 상담기록 */
  isPastRecord?: boolean;
  createdAt?: unknown;
}

export interface TerminationDocument {
  id?: string;
  userId: string;
  userName: string;
  userPhone: string;
  date: string;
  reasons: string[];
  reasonDetail: string;
  otherReason?: string;
  personalReason?: string;
  handoverNote?: string;
  approverDandang?: string;
  approverCenterJang?: string;
  /** 사업명 (종결승인서) */
  projectName?: string;
  /** 주민등록번호 (종결승인서) */
  residentNumber?: string;
  /** 결재일 (종결승인서) */
  approvalDate?: string;
  /** 담당 활동지원사명 (자동 채움) */
  assignedWorkerName?: string;
  /** 문서 저장 완료 뒤 적용할 이용자 상태 */
  completionAction?: "계약해지" | "대기";
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface HandoverDocument {
  id?: string;
  userId: string;
  userName: string;
  userPhone: string;
  userAddress: string;
  voucherTier: number;
  voucherTierLabel?: string;
  voucherIncomeType?: string;
  disabilityType: string;
  reason: string;
  handoverPersonName: string;
  handoverDate: string;
  takeoverPersonName: string;
  takeoverDate: string;
  prevWorkerId?: string;
  prevWorkerName?: string;
  prevWorkerPhone?: string;
  nextWorkerId?: string;
  nextWorkerName?: string;
  nextWorkerPhone?: string;
  handoverTasks?: string;
  notes?: string;
  /** 과거 서류만 보완하며 현재 배정을 변경하지 않는 기록 */
  historicalRecordOnly?: boolean;
  sourceMatchingHistoryId?: string;
  handoverKind?: "staff_intake" | "staff_to_worker";
  staffStage?: "pending" | "completed";
  staffId?: string;
  staffName?: string;
  staffRole?: string;
  linkedHandoverId?: string;
  successorHandoverId?: string;
  pendingServiceSchedule?: WeeklySchedule[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface MatchResult {
  worker: Worker;
  score: number;
  details: {
    timeScore: number;
    locationScore: number;
    preferenceScore: number;
    rejectionPenalty: number;
    distanceKm: number | null;
    conditionScore?: number;
  };
}

export interface MatchingHistoryRecord {
  id?: string;
  type: "매칭" | "해제" | "시도" | "실패";
  /** 화면 표시용 진행 상태 */
  status?: "매칭 완료" | "매칭 시도중" | "매칭 실패";
  userId: string;
  userName: string;
  userPhone: string;
  workerId: string;
  workerName: string;
  workerPhone: string;
  date: string; // YYYY-MM-DD (시작일 또는 이벤트일)
  endDate?: string; // YYYY-MM-DD (종료일, 해제 시에만)
  attemptDate?: string; // YYYY-MM-DD (매칭 시도/실패 기록일)
  attemptResult?: string; // 매칭 시도 결과
  reason?: MatchingHistoryReason;
  reasonDetail?: string;
  /** 해당 매칭 건의 실제 서비스 제공 요일·시간 */
  serviceSchedule?: WeeklySchedule[];
  failureReason?: string;
  rejectionScoreDelta?: number;
  notes?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface WorkBoardPreference {
  id?: string;
  widgetOrder: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface VoucherChangeHistoryEntry {
  id: string;
  documentId?: string;
  changeDate: string;
  previousTier: number;
  previousTierLabel?: string;
  previousIncomeType?: string;
  previousHours: number;
  previousProvinceAdditionalHours?: number;
  nextProvinceAdditionalHours?: number;
  previousProvinceAdditionalName?: string;
  nextProvinceAdditionalName?: string;
  previousCityAdditionalHours?: number;
  nextCityAdditionalHours?: number;
  previousCityAdditionalName?: string;
  nextCityAdditionalName?: string;
  nextTier: number;
  nextTierLabel?: string;
  nextIncomeType?: string;
  nextHours: number;
  previousSupportTypes: string[];
  nextSupportTypes: string[];
}

export interface SalaryChangeDocument {
  id?: string;
  userId: string;
  userName: string;
  userPhone: string;
  birthDate?: string;
  gender: string;
  disabilityType: string;
  secondaryDisabilityType?: string;
  disabilityDegree?: string;
  address: string;
  previousTier: number;
  previousTierLabel?: string;
  previousIncomeType?: string;
  previousHours: number;
  previousProvinceAdditionalHours?: number;
  nextProvinceAdditionalHours?: number;
  previousProvinceAdditionalName?: string;
  nextProvinceAdditionalName?: string;
  previousCityAdditionalHours?: number;
  nextCityAdditionalHours?: number;
  previousCityAdditionalName?: string;
  nextCityAdditionalName?: string;
  nextTier: number;
  nextTierLabel?: string;
  nextIncomeType?: string;
  nextHours: number;
  /** 변경 후 서비스가 적용될 활동지원사별 요일·시간 */
  requiredWorkerId?: string;
  requiredWorkerName?: string;
  requiredSchedule?: WeeklySchedule[];
  /** 필요 요일 및 시간에 덧붙이는 의견 */
  scheduleNote?: string;
  /** 적용일이 속한 이용자 계약 회차 */
  contractPeriodId?: string;
  contractPeriodStartDate?: string;
  contractPeriodEndDate?: string | null;
  counselingNotes: string;
  changeReason: string;
  previousSupportTypes: string[];
  nextSupportTypes: string[];
  previousSupportDetail?: string;
  nextSupportDetail?: string;
  confirmationItems: string[];
  effectiveDate: string;
  staffName: string;
  staffId?: string;
  writtenDate: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}
export interface WorkTodo {
  id?: string;
  title: string;
  completed: boolean;
  important: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface MatchingBoardItem {
  id?: string;
  targetType: "이용자" | "활동지원사";
  targetId: string;
  targetName: string;
  condition: string;
  /** 기본 1:1, 기존 매칭을 유지한 채 추가 배정이 필요하면 1:다 */
  matchMode?: "1:1" | "1:다";
  /** 1:다 등록 당시 배정 인원수. 이후 인원이 늘면 자동 완료 처리 */
  existingAssignmentCount?: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface WorkQuickLink {
  id?: string;
  key: string;
  label: string;
  url: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type AnnualScheduleStatus = "진행중" | "예정" | "완료";

export interface AnnualScheduleMilestone {
  id: string;
  label: string;
  date: string;
}

export interface AnnualSchedule {
  id?: string;
  projectName: string;
  status: AnnualScheduleStatus;
  /** 실제 시행 전 업무 준비를 시작해야 하는 날짜 */
  preparationStartDate?: string;
  /** 사업계획, 기안, 조사, 예약, 시행, 평가 등 자유롭게 구성하는 세부 일정 */
  milestones?: AnnualScheduleMilestone[];
  scheduleDate: string;
  note: string;
  manager: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type CalendarEventColor = "blue" | "green" | "amber" | "rose" | "violet" | "slate";

export interface WorkCalendarEvent {
  id?: string;
  title: string;
  note: string;
    startDate: string;
    endDate: string;
    /** 기존 일정은 시간이 없을 수 있지만 신규 달력 일정은 두 시간을 모두 입력합니다. */
    startTime?: string;
    endTime?: string;
    color: CalendarEventColor;
  createdAt?: unknown;
  updatedAt?: unknown;
}
