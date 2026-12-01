import { VOUCHER_HOURS, type ServiceUser, type Worker } from "@/types";
import { resolveWorkerContractStatus } from "@/lib/statusLifecycle";

function normalizePhone(phone: unknown): string {
  return String(phone ?? "").replace(/\D/g, "");
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function parseDisplayDate(raw: unknown): Date | null {
  if (!raw) return null;

  // Firestore Timestamp 형태 지원 (toDate())
  const maybeTs = raw as { toDate?: () => Date };
  if (typeof maybeTs?.toDate === "function") {
    const d = maybeTs.toDate();
    return Number.isNaN(d.getTime()) ? null : d;
  }

  const str = String(raw).trim();
  if (!str) return null;

  // 엑셀 표시 형식이 연도를 숨긴 `MM월 DD일`인 경우 올해 검진일로 해석한다.
  const koreanMonthDay = str.match(/^(?:(\d{2,4})\s*년\s*)?(\d{1,2})\s*월\s*(\d{1,2})\s*일?$/);
  if (koreanMonthDay) {
    const [, rawYear, rawMonth, rawDay] = koreanMonthDay;
    const shortYear = rawYear ? Number(rawYear) : new Date().getFullYear();
    const year = shortYear < 100 ? 2000 + shortYear : shortYear;
    const month = Number(rawMonth);
    const day = Number(rawDay);
    const date = new Date(year, month - 1, day);
    return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day ? date : null;
  }

  const shortYearDate = str.match(/^(\d{2})[./-](\d{1,2})[./-](\d{1,2})$/);
  if (shortYearDate) {
    const [, y, m, d] = shortYearDate;
    const year = 2000 + Number(y);
    const month = Number(m);
    const day = Number(d);
    const date = new Date(year, month - 1, day);
    return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day ? date : null;
  }

  // Excel serial date (대략 2000년 이후 범위)
  const serial = Number(str);
  if (Number.isFinite(serial) && serial > 20000 && serial < 80000) {
    const date = new Date(Math.round((serial - 25569) * 86400 * 1000));
    return Number.isNaN(date.getTime()) ? null : date;
  }

  // YYYYMMDD / YYYY-MM-DD / YYYY.MM.DD
  const compact = str.match(/^(\d{4})[-./\s]?(\d{1,2})[-./\s]?(\d{1,2})$/);
  if (compact) {
    const [, y, m, d] = compact;
    const date = new Date(Number(y), Number(m) - 1, Number(d));
    return Number.isNaN(date.getTime()) ? null : date;
  }

  const date = new Date(str);
  return Number.isNaN(date.getTime()) ? null : date;
}

function toYmd(raw: unknown): string {
  const d = parseDisplayDate(raw);
  if (!d) return "";
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function toBoolean(raw: unknown): boolean {
  if (typeof raw === "boolean") return raw;
  if (typeof raw === "number") return raw !== 0;
  const value = String(raw ?? "").trim().toLowerCase();
  if (!value) return false;
  if (["false", "0", "n", "no", "아니오", "미해당", "완료", "검진완료"].includes(value)) return false;
  return ["true", "1", "y", "yes", "예", "미검진", "미완료"].includes(value);
}

function personLabel(name: string, phone?: string): string {
  const last4 = normalizePhone(phone).slice(-4);
  return last4 ? `${name}(${last4})` : name;
}

function calcExperienceFromStartDate(startDateRaw: unknown, now = new Date()): string | null {
  const startStr = String(startDateRaw ?? "").trim();
  if (!startStr) return null;
  const start = new Date(startStr);
  if (Number.isNaN(start.getTime())) return null;

  let totalMonths =
    (now.getFullYear() - start.getFullYear()) * 12 + (now.getMonth() - start.getMonth());
  if (now.getDate() < start.getDate()) totalMonths -= 1;
  if (totalMonths < 0) totalMonths = 0;

  const years = Math.floor(totalMonths / 12);
  const months = totalMonths % 12;
  if (years <= 0 && months <= 0) return "1개월 미만";
  if (years > 0 && months > 0) return `${years}년 ${months}개월`;
  if (years > 0) return `${years}년`;
  return `${months}개월`;
}

/** 레거시 단일 필드 → 배열 마이그레이션 */
export function normalizeServiceUser(raw: Record<string, unknown>): Partial<ServiceUser> {
  const ids = Array.isArray(raw.assignedHelperIds)
    ? (raw.assignedHelperIds as string[])
    : Array.isArray(raw.assigned_workers)
      ? (raw.assigned_workers as string[])
    : raw.assignedHelperId
      ? [String(raw.assignedHelperId)]
      : [];
  const names = Array.isArray(raw.assignedHelperNames)
    ? (raw.assignedHelperNames as string[])
    : raw.assignedHelperName
      ? [String(raw.assignedHelperName)]
      : [];
  const phones = Array.isArray(raw.assignedHelperPhones)
    ? (raw.assignedHelperPhones as string[])
    : raw.assignedHelperPhone
      ? [String(raw.assignedHelperPhone)]
      : [];

  const terminationReason = String(raw.terminationReason ?? raw.txtUMemostop ?? raw["중단사유"] ?? raw["종결사유"] ?? "");
  const rawVoucherTier = raw.voucherTier ?? raw["바우처구간"] ?? raw["활동지원구간"] ?? raw["구간"];
  const voucherTierText = String(rawVoucherTier ?? "").trim();
  const tierMatch = voucherTierText.match(/\d{1,2}/);
  const parsedVoucherTier = tierMatch ? Number(tierMatch[0]) : voucherTierText ? Number(voucherTierText) : Number.NaN;
  const voucherTier = Number.isInteger(parsedVoucherTier) && parsedVoucherTier >= 0 && parsedVoucherTier <= 15
    ? parsedVoucherTier
    : undefined;
  const rawVoucherHours = raw.voucherHours ?? raw["바우처시간"] ?? raw["월바우처시간"];
  const parsedVoucherHours = Number(String(rawVoucherHours ?? "").replace(/[^0-9.]/g, ""));
  const voucherHours = Number.isFinite(parsedVoucherHours) && parsedVoucherHours > 0
    ? parsedVoucherHours
    : voucherTier !== undefined ? VOUCHER_HOURS[voucherTier] || undefined : undefined;
  const serviceStartDate = toYmd(
    raw.serviceStartDate ??
      raw.firstServiceDate ??
      raw["최초서비스제공일"] ??
      raw["최초서비스제공날짜"] ??
      raw["계약일"] ??
      raw.startDate ??
      raw.contractDate
  );

  const contractStatusRaw = String(raw.contractStatus ?? "").trim();
  const userResignationDate = toYmd(
    raw.resignationDate ?? raw["계약해지날짜"] ?? raw["계약해지일"] ?? raw["종결일"] ?? raw["중단일"]
  );
  const contractStatus: ServiceUser["contractStatus"] =
    // 사용자가 직접 지정한 상태(계약해지/타기관 계약/보류)는 절대 자동 변경하지 않음
    contractStatusRaw === "계약해지" || contractStatusRaw === "타기관 계약" || contractStatusRaw === "보류" || contractStatusRaw === "대기" || contractStatusRaw === "작성중"
      ? (contractStatusRaw as ServiceUser["contractStatus"])
      : terminationReason.trim() || userResignationDate
        ? "계약해지"
        : ids.length === 0 && contractStatusRaw === "서비스중"
          ? "작성중"
          : contractStatusRaw === "서비스중" || contractStatusRaw === "대기" || contractStatusRaw === "작성중"
            ? (contractStatusRaw as ServiceUser["contractStatus"])
          : serviceStartDate
            ? (ids.length > 0 ? "서비스중" : "작성중")
            : "대기";


  return {
    ...raw,
    assignedHelperIds: ids.filter(Boolean),
    assigned_workers: ids.filter(Boolean),
    assignedHelperNames: names,
    assignedHelperPhones: phones,
    isOwnPhone: raw.isOwnPhone === undefined ? !String(raw.phoneOwnerRelation ?? raw.phoneOwnerName ?? raw["연락처관계"] ?? raw["연락처소유자"] ?? "").trim() : Boolean(raw.isOwnPhone),
    phoneOwnerRelation: String(raw.phoneOwnerRelation ?? raw["연락처관계"] ?? raw["관계"] ?? ""),
    phoneOwnerName: String(raw.phoneOwnerName ?? raw["연락처소유자"] ?? raw["연락처주체"] ?? ""),
    residentNumber: String(raw.residentNumber ?? raw["주민등록번호"] ?? raw["주민번호"] ?? ""),
    voucherIncomeType: String(raw.voucherIncomeType ?? raw["소득구간"] ?? raw["소득유형"] ?? ""),
    ...(voucherTier !== undefined ? { voucherTier } : {}),
    voucherHours,
    provinceAdditionalHours: Number(raw.provinceAdditionalHours ?? raw["시도추가시간"] ?? raw["시도 추가시간"] ?? 0) || 0,
    cityAdditionalHours: Number(raw.cityAdditionalHours ?? raw["시군구추가시간"] ?? raw["시군구 추가시간"] ?? 0) || 0,
    additionalHours:
      (Number(raw.provinceAdditionalHours ?? raw["시도추가시간"] ?? raw["시도 추가시간"] ?? 0) || 0) +
        (Number(raw.cityAdditionalHours ?? raw["시군구추가시간"] ?? raw["시군구 추가시간"] ?? 0) || 0) ||
      Number(raw.additionalHours ?? raw["추가시간"] ?? 0) || 0,
    isPreMatched: Boolean(raw.isPreMatched ?? raw["사전매칭"] ?? false),
    needsSchoolSupport: Boolean(raw.needsSchoolSupport ?? raw["학교내지원"] ?? false),
    gender: String(raw.gender ?? raw.txtUSex ?? ""),
    txtUSex: String(raw.txtUSex ?? raw.gender ?? ""),
    terminationReason,
    txtUMemostop: String(raw.txtUMemostop ?? raw.terminationReason ?? ""),
    // 중단사유/종결 정보가 들어오면 화면 상태를 자동으로 계약해지로 표시
    contractStatus,
    // 엑셀/Firestore의 날짜 형식을 YYYY-MM-DD로 통일하여 화면 Input(type=date)에 즉시 반영
    serviceStartDate,
    resignationDate: userResignationDate,

    matchingHistory: Array.isArray(raw.matchingHistory) ? (raw.matchingHistory as ServiceUser["matchingHistory"]) : [],

  } as Partial<ServiceUser>;
}

export function normalizeWorker(raw: Record<string, unknown>): Partial<Worker> {
  const ids = Array.isArray(raw.assignedUserIds)
    ? (raw.assignedUserIds as string[])
    : Array.isArray(raw.assigned_users)
      ? (raw.assigned_users as string[])
    : raw.assignedUserId
      ? [String(raw.assignedUserId)]
      : [];
  const names = Array.isArray(raw.assignedUserNames)
    ? (raw.assignedUserNames as string[])
    : raw.assignedUserName
      ? [String(raw.assignedUserName)]
      : [];
  const phones = Array.isArray(raw.assignedUserPhones)
    ? (raw.assignedUserPhones as string[])
    : raw.assignedUserPhone
      ? [String(raw.assignedUserPhone)]
      : [];

  const serviceEndDateRaw = raw.serviceEndDate ?? raw["서비스종료일"] ?? raw["서비스 종료일"] ?? null;
  const serviceEndDate = serviceEndDateRaw === null ? null : toYmd(serviceEndDateRaw);
  const retirementDate = toYmd(raw.retirementDate ?? raw["퇴사일"] ?? raw.resignationDate);
  const resignationDate = toYmd(
    raw.resignationDate ?? raw["퇴사일"] ?? raw.endDate ?? raw["종결일"]
  );
  const serviceStartDate = toYmd(
    raw.serviceStartDate ??
      raw["최초근무일"] ??
      raw["입사일"] ??
      raw["계약일"] ??
      raw.startDate ??
      raw.joinDate ??
      raw.hireDate
  );


  // 접수일/입사일은 상태 근거가 아니다. 퇴사 여부와 실제 현재 배정만 사용한다.
  const rawStatus = String(raw.contractStatus ?? "").trim() as Worker["contractStatus"];
  const derivedStatus = resolveWorkerContractStatus({
    ...raw,
    contractStatus: rawStatus,
    assignedUserIds: ids.filter(Boolean),
    assigned_users: ids.filter(Boolean),
    retirementDate,
    resignationDate: retirementDate || resignationDate,
  } as unknown as Worker);


  // 최초근무일을 기준으로 현재까지 경력(년/개월)을 실시간 산정
  const derivedExperience =
    calcExperienceFromStartDate(serviceStartDate) ??
    String(raw.experience ?? "경력없음");

  return {
    ...raw,
    assignedUserIds: ids.filter(Boolean),
    assigned_users: ids.filter(Boolean),
    assignedUserNames: names,
    assignedUserPhones: phones,
    gender: String(raw.gender ?? raw.txtHSex ?? ""),
    txtHSex: String(raw.txtHSex ?? raw.gender ?? ""),
    residentNumber: String(raw.residentNumber ?? raw["주민등록번호"] ?? raw["주민번호"] ?? ""),
    paymentId: String(raw.paymentId ?? raw["결제ID"] ?? raw["결제id"] ?? raw["결제번호"] ?? ""),
    birthDate: toYmd(raw.birthDate ?? raw["생년월일"] ?? raw["출생일"]),
    contractStatus: derivedStatus,
    experience: derivedExperience,
    certificateDate: toYmd(raw.certificateDate ?? raw["이수일자"] ?? raw["교육이수일"]),
    serviceStartDate,
        serviceEndDate,
    retirementDate,
    resignationDate: retirementDate || resignationDate,
    psychiatricCheckDate: toYmd(raw.psychiatricCheckDate ?? raw["향정신성건강검진일"] ?? raw["향정신성 검진일"]),
    psychiatricCheckUnchecked: toBoolean(raw.psychiatricCheckUnchecked ?? raw["향정신성미검진"] ?? false),
    workplaceCheckDate: toYmd(raw.workplaceCheckDate ?? raw["직장검진일"] ?? raw["직장 건강검진일"]),
    workplaceCheckUnchecked: toBoolean(raw.workplaceCheckUnchecked ?? raw["직장검진미검진"] ?? false),
  } as Partial<Worker>;
}

export function formatHelperList(user: Pick<ServiceUser, "assignedHelperNames" | "assignedHelperIds" | "assignedHelperPhones">): string {
  if (user.assignedHelperNames?.length) {
    const labels = user.assignedHelperNames.map((name, idx) => personLabel(name, user.assignedHelperPhones?.[idx]));
    // 동명이인(이름만 같음)으로 2번 표시되는 문제 방지: 표시 레벨에서 중복 제거
    return Array.from(new Set(labels.filter(Boolean))).join(", ");
  }
  if (user.assignedHelperIds?.length) return `${user.assignedHelperIds.length}명 배정`;
  return "";
}

export function formatUserList(worker: Pick<Worker, "assignedUserNames" | "assignedUserIds" | "assignedUserPhones">): string {
  if (worker.assignedUserNames?.length) {
    const labels = worker.assignedUserNames.map((name, idx) => personLabel(name, worker.assignedUserPhones?.[idx]));
    return Array.from(new Set(labels.filter(Boolean))).join(", ");
  }
  if (worker.assignedUserIds?.length) return `${worker.assignedUserIds.length}명 담당`;
  return "";
}

/** 이용자 저장 시 활동지원사 쪽 N:M 역참조 동기화 */
export async function syncUserToWorkers(
  userId: string,
  user: Pick<ServiceUser, "name" | "phone" | "assignedHelperIds">,
  workers: (Worker & { id: string })[],
  prevHelperIds: string[],
  updateWorker: (id: string, data: Partial<Worker>) => Promise<unknown>
) {
  const prev = new Set(prevHelperIds);
  const next = new Set(user.assignedHelperIds ?? []);

  for (const workerId of next) {
    const worker = workers.find((w) => w.id === workerId);
    if (!worker) continue;
    const existIdx = (worker.assignedUserIds ?? []).indexOf(userId);
    const ids = existIdx >= 0
      ? [...(worker.assignedUserIds ?? [])]
      : [...new Set([...(worker.assignedUserIds ?? []), userId])];
    const names = [...(worker.assignedUserNames ?? [])];
    const phones = [...(worker.assignedUserPhones ?? [])];
    if (existIdx >= 0) {
      names[existIdx] = user.name;
      phones[existIdx] = user.phone;
    } else {
      names.push(user.name);
      phones.push(user.phone);
    }
    if (!prev.has(workerId) || existIdx >= 0) {
      const updates = { assignedUserIds: ids, assigned_users: ids, assignedUserNames: names, assignedUserPhones: phones };
      await updateWorker(workerId, updates);
      Object.assign(worker, updates);
    }
  }

  for (const workerId of prev) {
    if (next.has(workerId)) continue;
    const worker = workers.find((w) => w.id === workerId);
    if (!worker) continue;
    const removeIdx = (worker.assignedUserIds ?? []).indexOf(userId);
    if (removeIdx < 0) continue;
    const updates = {
      assignedUserIds: (worker.assignedUserIds ?? []).filter((id) => id !== userId),
      assigned_users: (worker.assignedUserIds ?? []).filter((id) => id !== userId),
      assignedUserNames: (worker.assignedUserNames ?? []).filter((_, i) => i !== removeIdx),
      assignedUserPhones: (worker.assignedUserPhones ?? []).filter((_, i) => i !== removeIdx),
    };
    await updateWorker(workerId, updates);
    Object.assign(worker, updates);
  }
}

/** 활동지원사 저장 시 이용자 쪽 N:M 역참조 동기화 */
export async function syncWorkerToUsers(
  workerId: string,
  worker: Pick<Worker, "name" | "phone" | "assignedUserIds">,
  users: (ServiceUser & { id: string })[],
  prevUserIds: string[],
  updateUser: (id: string, data: Partial<ServiceUser>) => Promise<unknown>
) {
  const prev = new Set(prevUserIds);
  const next = new Set(worker.assignedUserIds ?? []);

  for (const userId of next) {
    const user = users.find((u) => u.id === userId);
    if (!user) continue;
    const existIdx = (user.assignedHelperIds ?? []).indexOf(workerId);
    const ids = existIdx >= 0
      ? [...(user.assignedHelperIds ?? [])]
      : [...new Set([...(user.assignedHelperIds ?? []), workerId])];
    const names = [...(user.assignedHelperNames ?? [])];
    const phones = [...(user.assignedHelperPhones ?? [])];
    if (existIdx >= 0) {
      names[existIdx] = worker.name;
      phones[existIdx] = worker.phone;
    } else {
      names.push(worker.name);
      phones.push(worker.phone);
    }
    if (!prev.has(userId) || existIdx >= 0) {
      const updates = { assignedHelperIds: ids, assigned_workers: ids, assignedHelperNames: names, assignedHelperPhones: phones };
      await updateUser(userId, updates);
      Object.assign(user, updates);
    }
  }

  for (const userId of prev) {
    if (next.has(userId)) continue;
    const user = users.find((u) => u.id === userId);
    if (!user) continue;
    const removeIdx = (user.assignedHelperIds ?? []).indexOf(workerId);
    if (removeIdx < 0) continue;
    const updates = {
      assignedHelperIds: (user.assignedHelperIds ?? []).filter((id) => id !== workerId),
      assigned_workers: (user.assignedHelperIds ?? []).filter((id) => id !== workerId),
      assignedHelperNames: (user.assignedHelperNames ?? []).filter((_, i) => i !== removeIdx),
      assignedHelperPhones: (user.assignedHelperPhones ?? []).filter((_, i) => i !== removeIdx),
    };
    await updateUser(userId, updates);
    Object.assign(user, updates);
  }
}

export function buildHelperArraysFromIds(
  helperIds: string[],
  workers: (Worker & { id: string })[]
): { ids: string[]; names: string[]; phones: string[] } {
  const ids: string[] = [];
  const names: string[] = [];
  const phones: string[] = [];
  for (const id of helperIds) {
    const w = workers.find((x) => x.id === id);
    if (w) {
      ids.push(w.id);
      names.push(w.name);
      phones.push(w.phone);
    }
  }
  return { ids, names, phones };
}

export function buildUserArraysFromIds(
  userIds: string[],
  users: (ServiceUser & { id: string })[]
): { ids: string[]; names: string[]; phones: string[] } {
  const ids: string[] = [];
  const names: string[] = [];
  const phones: string[] = [];
  for (const id of userIds) {
    const u = users.find((x) => x.id === id);
    if (u) {
      ids.push(u.id);
      names.push(u.name);
      phones.push(u.phone);
    }
  }
  return { ids, names, phones };
}










