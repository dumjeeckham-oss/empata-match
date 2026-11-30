import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { initializeTestEnvironment } from "@firebase/rules-unit-testing";
import { collection, doc, getDoc, getDocs, setDoc, type Firestore } from "firebase/firestore";
import { saveStaffIntake, saveStaffRelease } from "@/lib/staffHandoverApi";
import { DEFAULT_HANDOVER_STAFF } from "@/lib/handoverStaff";
import { HANDOVERS_COLLECTION, HANDOVER_STAFF_COLLECTION, MATCHING_HISTORY_COLLECTION, USERS_COLLECTION, WORKERS_COLLECTION } from "@/lib/collectionNames";

describe.skipIf(!process.env.FIRESTORE_EMULATOR_HOST)("전담인력 인계 저장 통합", () => {
  it("전임 종료와 후임 매칭을 별도 원자적 단계로 저장하고 중복 인계를 차단한다", async () => {
    const env = await initializeTestEnvironment({ projectId: "demo-dongbaek-forms", firestore: { rules: readFileSync("firestore.rules", "utf8") } });
    const database = env.authenticatedContext("synthetic-staff", { role: "social_worker" }).firestore() as unknown as Firestore;
    const suffix = crypto.randomUUID();
    const userId = `user-${suffix}`; const oldId = `old-${suffix}`; const otherId = `other-${suffix}`; const nextId = `next-${suffix}`; const otherNextUserId = `other-next-${suffix}`;
    const a = [{ day: "월" as const, slots: [18, 19] }]; const b = [{ day: "화" as const, slots: [24, 25] }];
    try {
      await setDoc(doc(database, USERS_COLLECTION, userId), { name: "합성 이용자", phone: "", contractStatus: "서비스중", serviceStartDate: "2025-01-01", resignationDate: "", terminationReason: "", txtUMemostop: "", assignedHelperIds: [oldId, otherId], assigned_workers: [oldId, otherId], assignedHelperNames: ["전임", "다른 지원사"], assignedHelperPhones: ["", ""], assignmentSchedules: { [oldId]: a, [otherId]: b }, matchingHistory: [{ id: "period-old", workerId: oldId, workerName: "전임", workerPhone: "", serviceStartDate: "2026-01-01", serviceEndDate: null, reason: "추가", serviceSchedule: a }, { id: "period-other", workerId: otherId, workerName: "다른 지원사", workerPhone: "", serviceStartDate: "2026-01-01", serviceEndDate: null, reason: "추가", serviceSchedule: b }] });
      await setDoc(doc(database, WORKERS_COLLECTION, oldId), { name: "전임", phone: "", contractStatus: "근무중", serviceStartDate: "2025-01-01", assignedUserIds: [userId, "another-user"], assigned_users: [userId, "another-user"], assignedUserNames: ["합성 이용자", "다른 이용자"], assignedUserPhones: ["", ""] });
      await setDoc(doc(database, WORKERS_COLLECTION, nextId), { name: "후임", phone: "", contractStatus: "근무중", serviceStartDate: "2025-01-01", assignedUserIds: [otherNextUserId], assigned_users: [otherNextUserId], assignedUserNames: ["다른 이용자"], assignedUserPhones: [""] });
      await setDoc(doc(database, USERS_COLLECTION, otherNextUserId), { name: "다른 이용자", contractStatus: "서비스중", serviceStartDate: "2025-01-01", assignedHelperIds: [nextId], assigned_workers: [nextId], assignmentSchedules: { [nextId]: [{ day: "수", slots: [18, 19] }] } });
      const common = { staff: DEFAULT_HANDOVER_STAFF[1], today: "2026-11-30", reason: "전임 종료", tasks: "인계 내용", notes: "주의" };
      const pendingId = await saveStaffIntake({ ...common, userId, workerId: oldId, endDate: "2026-11-20", receivedDate: "2026-11-21", matchingLogs: [] }, database);
      const afterFirst = (await getDoc(doc(database, USERS_COLLECTION, userId))).data()!;
      expect(afterFirst.assignedHelperIds).toEqual([otherId]);
      expect(afterFirst.assigned_workers).toEqual([otherId]);
      expect(afterFirst.matchingHistory).toMatchObject([{ workerId: oldId, serviceEndDate: "2026-11-20" }, { workerId: otherId, serviceEndDate: null }]);
      expect((await getDoc(doc(database, WORKERS_COLLECTION, oldId))).data()).toMatchObject({ assignedUserIds: ["another-user"], assigned_users: ["another-user"], contractStatus: "근무중" });
      expect((await getDoc(doc(database, HANDOVERS_COLLECTION, pendingId))).data()).toMatchObject({ staffStage: "pending", takeoverPersonName: "전담인력 최혜양" });
      await setDoc(doc(database, HANDOVER_STAFF_COLLECTION, common.staff.id), { name: common.staff.name, role: common.staff.role, active: false });
      const release = { ...common, pendingId, workerId: nextId, handoverDate: "2026-11-25", startDate: "2026-11-26", schedule: a };
      await expect(saveStaffRelease(release, database)).rejects.toThrow(/전담인력 명단/);
      expect((await getDoc(doc(database, HANDOVERS_COLLECTION, pendingId))).data()?.staffStage).toBe("pending");
      release.staff = DEFAULT_HANDOVER_STAFF[0];
      await expect(saveStaffRelease({ ...release, schedule: [{ day: "수", slots: [18, 19] }] }, database)).rejects.toThrow(/다른 이용자 서비스 시간과 겹칩니다/);
      expect((await getDoc(doc(database, HANDOVERS_COLLECTION, pendingId))).data()?.staffStage).toBe("pending");
      const results = await Promise.allSettled([saveStaffRelease(release, database), saveStaffRelease(release, database)]);
      expect(results.filter((item) => item.status === "fulfilled")).toHaveLength(1);
      expect(results.filter((item) => item.status === "rejected")).toHaveLength(1);
      const afterSecond = (await getDoc(doc(database, USERS_COLLECTION, userId))).data()!;
      expect(afterSecond.assignedHelperIds).toEqual([otherId, nextId]);
      expect(afterSecond.assigned_workers).toEqual([otherId, nextId]);
      expect(afterSecond.matchingHistory).toMatchObject([{ workerId: oldId, serviceEndDate: "2026-11-20" }, { workerId: otherId, serviceEndDate: null }, { workerId: nextId, serviceStartDate: "2026-11-26", serviceEndDate: null }]);
      expect((await getDoc(doc(database, WORKERS_COLLECTION, nextId))).data()).toMatchObject({ assignedUserIds: [otherNextUserId, userId], assigned_users: [otherNextUserId, userId], contractStatus: "근무중" });
      expect((await getDoc(doc(database, HANDOVERS_COLLECTION, pendingId))).data()?.staffStage).toBe("completed");
      const allDocs = (await getDocs(collection(database, HANDOVERS_COLLECTION))).docs.map((item) => item.data()).filter((item) => item.userId === userId);
      expect(allDocs.find((item) => item.handoverKind === "staff_to_worker")?.handoverPersonName).toBe("센터장 김광민");
      const logs = (await getDocs(collection(database, MATCHING_HISTORY_COLLECTION))).docs.map((item) => item.data()).filter((item) => item.userId === userId);
      expect(logs.map((item) => [item.type, item.workerId]).sort()).toEqual([["매칭", nextId], ["해제", oldId]].sort());
    } finally { await env.cleanup(); }
  }, 30000);
});
