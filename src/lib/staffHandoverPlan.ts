import type { DocumentMatchingHistoryEntry, HandoverDocument, ServiceUser, WeeklySchedule, Worker } from "@/types";
import type { HandoverStaff } from "@/lib/handoverStaff";
import { getMissingAssignmentScheduleIds, findAssignmentScheduleConflict, hasServiceSchedule } from "@/lib/serviceSchedule";
import { canWorkerReceiveMatching } from "@/lib/statusLifecycle";

type UserWithId = ServiceUser & { id: string };
type WorkerWithId = Worker & { id: string };
const ids = (values: string[] | undefined) => [...new Set((values || []).filter(Boolean))];
const dateIsValid = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
const label = (staff: HandoverStaff) => `${staff.role} ${staff.name}`;

function validateUser(user: UserWithId) {
  if (["계약해지", "타기관 계약", "보류"].includes(user.contractStatus) || String(user.resignationDate || "").trim() || String(user.terminationReason || "").trim() || String(user.txtUMemostop || "").trim()) throw new Error("이용자의 계약 상태를 먼저 확인해주세요.");
}
function assertDate(date: string, today: string) {
  if (!dateIsValid(date) || date > today) throw new Error("인계일과 서비스 시작일은 오늘 이전 또는 오늘이어야 합니다.");
}
function baseDocument(user: UserWithId, reason: string, tasks: string, notes: string) {
  return { userId: user.id, userName: user.name || "", userPhone: user.phone || "", userAddress: user.address || "", voucherTier: user.voucherTier || 1, voucherTierLabel: user.voucherTierLabel || "", voucherIncomeType: user.voucherIncomeType || "", disabilityType: user.disabilityType || "", reason: reason.trim(), handoverTasks: tasks.trim(), notes: notes.trim() };
}

export function validateSuccessorOtherSchedules(workerId: string, schedule: WeeklySchedule[], otherUsers: UserWithId[]) {
  if (!otherUsers.length) return;
  if (!hasServiceSchedule(schedule)) throw new Error("후임이 이미 다른 이용자를 담당합니다. 후임의 실제 서비스 시간을 입력해주세요.");
  for (const other of otherUsers) {
    if (!ids(other.assignedHelperIds).includes(workerId) || ["계약해지", "타기관 계약", "보류"].includes(other.contractStatus)) throw new Error("후임의 기존 이용자 배정이 일치하지 않습니다. 먼저 확인해주세요.");
    const existing = other.assignmentSchedules?.[workerId];
    if (!hasServiceSchedule(existing)) throw new Error("후임이 담당하는 다른 이용자의 서비스 시간이 없습니다. 먼저 확인해주세요.");
    const conflict = findAssignmentScheduleConflict(["existing", "incoming"], { existing: existing || [], incoming: schedule });
    if (conflict) throw new Error(`후임의 다른 이용자 서비스 시간과 겹칩니다: ${conflict.day}요일 ${conflict.startTime}~${conflict.endTime}`);
  }
}

export function planStaffIntake(input: { user: UserWithId; worker: WorkerWithId; staff: HandoverStaff; endDate: string; receivedDate: string; today: string; reason: string; tasks: string; notes: string; fallbackStart?: string }) {
  const { user, worker, staff, endDate, receivedDate, today } = input;
  validateUser(user);
  assertDate(endDate, today); assertDate(receivedDate, today);
  if (receivedDate < endDate) throw new Error("전담인력 인수일은 전임 서비스 종료일보다 빠를 수 없습니다.");
  if (!input.reason.trim()) throw new Error("인계 사유를 입력해주세요.");
  const previousIds = ids(user.assignedHelperIds);
  if (!previousIds.includes(worker.id) || !ids(worker.assignedUserIds).includes(user.id)) throw new Error("이용자와 전임 활동지원사의 현재 배정 정보가 일치하지 않습니다. 배정을 먼저 확인해주세요.");
  const history = [...(user.matchingHistory || [])];
  const open = history.map((entry, index) => entry.workerId === worker.id && !entry.serviceEndDate ? index : -1).filter((index) => index >= 0);
  if (open.length > 1) throw new Error("전임 지원사의 진행 중인 이력이 여러 건입니다. 이력을 먼저 확인해주세요.");
  const start = open.length ? history[open[0]].serviceStartDate : input.fallbackStart || "";
  if (!dateIsValid(start) || start > endDate) throw new Error("전임 지원사의 시작일과 종료일을 확인해주세요.");
  const schedule = user.assignmentSchedules?.[worker.id] || (open.length ? history[open[0]].serviceSchedule : undefined) || [];
  const closed: DocumentMatchingHistoryEntry = { ...(open.length ? history[open[0]] : { id: `handover-${worker.id}-${start}`, workerId: worker.id, workerName: worker.name || "", workerPhone: worker.phone || "", serviceStartDate: start, reason: "인계" as const }), serviceEndDate: endDate, reason: "인계", reasonDetail: input.reason.trim(), serviceSchedule: schedule, updatedAt: new Date().toISOString() };
  if (open.length) history[open[0]] = closed; else history.push(closed);
  const indexes = previousIds.map((id, index) => ({ id, index })).filter((item) => item.id !== worker.id);
  const remaining = indexes.map((item) => item.id);
  const schedules = { ...(user.assignmentSchedules || {}) }; delete schedules[worker.id];
  const userPatch: Partial<ServiceUser> = { assignedHelperIds: remaining, assigned_workers: remaining, assignedHelperNames: indexes.map(({ index }) => user.assignedHelperNames?.[index] || ""), assignedHelperPhones: indexes.map(({ index }) => user.assignedHelperPhones?.[index] || ""), assignmentSchedules: schedules, matchingHistory: history, contractStatus: remaining.length ? "서비스중" : "대기" };
  const remainingWorkerUsers = ids(worker.assignedUserIds).filter((id) => id !== user.id);
  const workerPatch: Partial<Worker> = canWorkerReceiveMatching(worker) ? { contractStatus: remainingWorkerUsers.length ? "근무중" : "대기", waitingForMatch: remainingWorkerUsers.length === 0 } : {};
  const doc: Omit<HandoverDocument, "id"> = { ...baseDocument(user, input.reason, input.tasks, input.notes), handoverPersonName: worker.name || "", handoverDate: endDate, takeoverPersonName: label(staff), takeoverDate: receivedDate, prevWorkerId: worker.id, prevWorkerName: worker.name || "", prevWorkerPhone: worker.phone || "", handoverKind: "staff_intake", staffStage: "pending", staffId: staff.id, staffName: staff.name, staffRole: staff.role, pendingServiceSchedule: schedule };
  return { previousIds, userPatch, workerPatch, doc, start, schedule };
}

export function planStaffRelease(input: { user: UserWithId; worker: WorkerWithId; staff: HandoverStaff; pending: HandoverDocument & { id: string }; handoverDate: string; startDate: string; today: string; schedule: WeeklySchedule[]; reason: string; tasks: string; notes: string }) {
  const { user, worker, pending, staff, startDate, handoverDate, today } = input;
  validateUser(user);
  if (pending.handoverKind !== "staff_intake" || pending.staffStage !== "pending" || pending.userId !== user.id) throw new Error("이미 인계되었거나 인계 대기 기록이 변경되었습니다.");
  assertDate(handoverDate, today); assertDate(startDate, today);
  if (handoverDate < pending.takeoverDate || startDate < handoverDate) throw new Error("후임 인계일은 전담인력 인수일 이후, 서비스 시작일은 후임 인계일 이후여야 합니다.");
  if (!input.reason.trim()) throw new Error("인계 사유를 입력해주세요.");
  if (!canWorkerReceiveMatching(worker)) throw new Error("퇴사한 활동지원사는 재입사 처리를 먼저 해주세요.");
  const previousIds = ids(user.assignedHelperIds);
  if (previousIds.includes(worker.id) || ids(worker.assignedUserIds).includes(user.id)) throw new Error("이미 배정된 이용자와 활동지원사입니다. 현재 매칭을 확인해주세요.");
  const history = [...(user.matchingHistory || [])];
  if (history.some((entry) => entry.workerId === worker.id && (!entry.serviceEndDate || entry.serviceEndDate >= startDate))) throw new Error("후임 활동지원사의 기존 서비스 기간과 겹칩니다.");
  const nextIds = [...previousIds, worker.id];
  const schedules = { ...(user.assignmentSchedules || {}), [worker.id]: input.schedule };
  if (getMissingAssignmentScheduleIds(nextIds, schedules).length || findAssignmentScheduleConflict(nextIds, schedules)) throw new Error("1:다 매칭의 서비스 시간이 없거나 겹칩니다. 이용자별 시간을 확인해주세요.");
  history.push({ id: `handover-${worker.id}-${startDate}`, workerId: worker.id, workerName: worker.name || "", workerPhone: worker.phone || "", serviceStartDate: startDate, serviceEndDate: null, reason: "인계", reasonDetail: input.reason.trim(), serviceSchedule: input.schedule, updatedAt: new Date().toISOString() });
  const userPatch: Partial<ServiceUser> = { assignedHelperIds: nextIds, assigned_workers: nextIds, assignedHelperNames: [...previousIds.map((_, index) => user.assignedHelperNames?.[index] || ""), worker.name || ""], assignedHelperPhones: [...previousIds.map((_, index) => user.assignedHelperPhones?.[index] || ""), worker.phone || ""], assignmentSchedules: schedules, matchingHistory: history, contractStatus: "서비스중" };
  const workerPatch: Partial<Worker> = { contractStatus: "근무중", waitingForMatch: false, serviceEndDate: null, retirementDate: "", resignationDate: "", ...(!worker.serviceStartDate ? { serviceStartDate: startDate } : {}) };
  const doc: Omit<HandoverDocument, "id"> = { ...baseDocument(user, input.reason, input.tasks, input.notes), handoverPersonName: label(staff), handoverDate, takeoverPersonName: worker.name || "", takeoverDate: startDate, nextWorkerId: worker.id, nextWorkerName: worker.name || "", nextWorkerPhone: worker.phone || "", handoverKind: "staff_to_worker", staffId: staff.id, staffName: staff.name, staffRole: staff.role, linkedHandoverId: pending.id };
  return { previousIds, userPatch, workerPatch, doc };
}
