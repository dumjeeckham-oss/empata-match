import { collection, doc, runTransaction, serverTimestamp, type Firestore } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { HANDOVERS_COLLECTION, HANDOVER_STAFF_COLLECTION, MATCHING_HISTORY_COLLECTION, USERS_COLLECTION, WORKERS_COLLECTION } from "@/lib/collectionNames";
import { normalizeServiceUser, normalizeWorker, syncUserToWorkers } from "@/lib/assignments";
import { DEFAULT_HANDOVER_STAFF, type HandoverStaff } from "@/lib/handoverStaff";
import { planStaffIntake, planStaffRelease, validateSuccessorOtherSchedules } from "@/lib/staffHandoverPlan";
import type { HandoverDocument, MatchingHistoryRecord, ServiceUser, WeeklySchedule, Worker } from "@/types";

function checkMirrors(raw: Record<string, unknown>, first: string, second: string) {
  if (!Array.isArray(raw[first]) || !Array.isArray(raw[second])) return;
  const canonical = (value: unknown) => [...new Set((value as unknown[]).map(String).filter(Boolean))].sort().join("\u0000");
  if (canonical(raw[first]) !== canonical(raw[second])) throw new Error("기존 배정 정보가 서로 일치하지 않습니다. 이용자와 활동지원사 정보를 먼저 확인해주세요.");
}
function checkStaff(staff: HandoverStaff, raw?: Record<string, unknown>) {
  const current = raw || DEFAULT_HANDOVER_STAFF.find((person) => person.id === staff.id);
  if (!current || current.deleted === true || current.active === false || current.name !== staff.name || current.role !== staff.role) throw new Error("전담인력 명단이 변경되었습니다. 다시 선택해주세요.");
}

type Common = { staff: HandoverStaff; reason: string; tasks: string; notes: string; today: string };
export async function saveStaffIntake(input: Common & { userId: string; workerId: string; endDate: string; receivedDate: string; matchingLogs: (MatchingHistoryRecord & { id?: string })[] }, database: Firestore = db) {
  const handoverRef = doc(collection(database, HANDOVERS_COLLECTION));
  const releaseRef = doc(collection(database, MATCHING_HISTORY_COLLECTION));
  const userRef = doc(database, USERS_COLLECTION, input.userId);
  const workerRef = doc(database, WORKERS_COLLECTION, input.workerId);
  const staffRef = doc(database, HANDOVER_STAFF_COLLECTION, input.staff.id);
  const candidates = input.matchingLogs.filter((record) => record.userId === input.userId && record.workerId === input.workerId && record.type === "매칭" && !record.endDate && record.status !== "매칭 실패" && record.id);
  const fallbackRef = candidates.length === 1 ? doc(database, MATCHING_HISTORY_COLLECTION, candidates[0].id!) : null;
  return runTransaction(database, async (tx) => {
    const [userSnap, workerSnap, staffSnap, fallbackSnap] = await Promise.all([tx.get(userRef), tx.get(workerRef), tx.get(staffRef), fallbackRef ? tx.get(fallbackRef) : Promise.resolve(null)]);
    if (!userSnap.exists() || !workerSnap.exists()) throw new Error("이용자 또는 활동지원사를 찾을 수 없습니다.");
    checkStaff(input.staff, staffSnap.exists() ? staffSnap.data() : undefined);
    const rawUser = userSnap.data(); const rawWorker = workerSnap.data();
    checkMirrors(rawUser, "assignedHelperIds", "assigned_workers"); checkMirrors(rawWorker, "assignedUserIds", "assigned_users");
    const user = { ...rawUser, ...normalizeServiceUser(rawUser), id: userSnap.id } as ServiceUser & { id: string };
    const worker = { ...rawWorker, ...normalizeWorker(rawWorker), id: workerSnap.id } as Worker & { id: string };
    const log = fallbackSnap?.exists() ? fallbackSnap.data() : undefined;
    const fallbackStart = log && log.userId === user.id && log.workerId === worker.id && log.type === "매칭" && !log.endDate ? String(log.date || "") : undefined;
    const plan = planStaffIntake({ ...input, user, worker, fallbackStart });
    await syncUserToWorkers(user.id, { name: user.name || "", phone: user.phone || "", assignedHelperIds: plan.userPatch.assignedHelperIds || [] }, [worker], plan.previousIds, async (_id, patch) => { tx.update(workerRef, { ...patch, updatedAt: serverTimestamp() }); });
    tx.update(userRef, { ...plan.userPatch, updatedAt: serverTimestamp() });
    if (Object.keys(plan.workerPatch).length) tx.update(workerRef, { ...plan.workerPatch, updatedAt: serverTimestamp() });
    tx.set(handoverRef, { ...plan.doc, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
    tx.set(releaseRef, { type: "해제", userId: user.id, userName: user.name || "", userPhone: user.phone || "", workerId: worker.id, workerName: worker.name || "", workerPhone: worker.phone || "", date: plan.start, endDate: input.endDate, reason: "인계", reasonDetail: input.reason.trim(), serviceSchedule: plan.schedule, notes: `전담인력에게 인계: ${input.staff.name}`, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
    return handoverRef.id;
  });
}

export async function saveStaffRelease(input: Common & { pendingId: string; workerId: string; handoverDate: string; startDate: string; schedule: WeeklySchedule[] }, database: Firestore = db) {
  const pendingRef = doc(database, HANDOVERS_COLLECTION, input.pendingId);
  const nextRef = doc(collection(database, HANDOVERS_COLLECTION));
  const logRef = doc(collection(database, MATCHING_HISTORY_COLLECTION));
  const workerRef = doc(database, WORKERS_COLLECTION, input.workerId);
  const staffRef = doc(database, HANDOVER_STAFF_COLLECTION, input.staff.id);
  return runTransaction(database, async (tx) => {
    const [pendingSnap, workerSnap, staffSnap] = await Promise.all([tx.get(pendingRef), tx.get(workerRef), tx.get(staffRef)]);
    if (!pendingSnap.exists() || !workerSnap.exists()) throw new Error("인계 대기 기록 또는 후임 활동지원사를 찾을 수 없습니다.");
    checkStaff(input.staff, staffSnap.exists() ? staffSnap.data() : undefined);
    const pending = { ...pendingSnap.data(), id: pendingSnap.id } as HandoverDocument & { id: string };
    const userRef = doc(database, USERS_COLLECTION, pending.userId);
    const userSnap = await tx.get(userRef);
    if (!userSnap.exists()) throw new Error("이용자를 찾을 수 없습니다.");
    const rawUser = userSnap.data(); const rawWorker = workerSnap.data();
    checkMirrors(rawUser, "assignedHelperIds", "assigned_workers"); checkMirrors(rawWorker, "assignedUserIds", "assigned_users");
    const user = { ...rawUser, ...normalizeServiceUser(rawUser), id: userSnap.id } as ServiceUser & { id: string };
    const worker = { ...rawWorker, ...normalizeWorker(rawWorker), id: workerSnap.id } as Worker & { id: string };
    const otherIds = [...new Set((worker.assignedUserIds || []).filter((id) => id && id !== user.id))];
    const otherSnapshots = await Promise.all(otherIds.map((id) => tx.get(doc(database, USERS_COLLECTION, id))));
    if (otherSnapshots.some((snapshot) => !snapshot.exists())) throw new Error("후임이 담당하는 이용자 정보를 찾을 수 없습니다. 기존 배정을 먼저 확인해주세요.");
    const otherUsers = otherSnapshots.map((snapshot) => {
      const raw = snapshot.data()!;
      checkMirrors(raw, "assignedHelperIds", "assigned_workers");
      return { ...raw, ...normalizeServiceUser(raw), id: snapshot.id } as ServiceUser & { id: string };
    });
    validateSuccessorOtherSchedules(worker.id, input.schedule, otherUsers);
    const plan = planStaffRelease({ ...input, user, worker, pending });
    await syncUserToWorkers(user.id, { name: user.name || "", phone: user.phone || "", assignedHelperIds: plan.userPatch.assignedHelperIds || [] }, [worker], plan.previousIds, async (_id, patch) => { tx.update(workerRef, { ...patch, updatedAt: serverTimestamp() }); });
    tx.update(userRef, { ...plan.userPatch, updatedAt: serverTimestamp() });
    tx.update(workerRef, { ...plan.workerPatch, updatedAt: serverTimestamp() });
    tx.update(pendingRef, { staffStage: "completed", successorHandoverId: nextRef.id, updatedAt: serverTimestamp() });
    tx.set(nextRef, { ...plan.doc, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
    tx.set(logRef, { type: "매칭", status: "매칭 완료", userId: user.id, userName: user.name || "", userPhone: user.phone || "", workerId: worker.id, workerName: worker.name || "", workerPhone: worker.phone || "", date: input.startDate, reason: "인계", reasonDetail: input.reason.trim(), serviceSchedule: input.schedule, notes: `전담인력 ${input.staff.name}에게서 인계`, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
    return nextRef.id;
  });
}
