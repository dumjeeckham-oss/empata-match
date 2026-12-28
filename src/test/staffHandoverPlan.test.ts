import { describe, expect, it } from "vitest";
import { planStaffIntake, planStaffRelease, validateSuccessorOtherSchedules } from "@/lib/staffHandoverPlan";
import { DEFAULT_HANDOVER_STAFF, mergeHandoverStaff } from "@/lib/handoverStaff";
import type { HandoverDocument, ServiceUser, Worker } from "@/types";

const schedule = [{ day: "월" as const, slots: [18, 19] }];
const staff = DEFAULT_HANDOVER_STAFF[1];
const user = { id: "user", name: "이용자", phone: "", contractStatus: "서비스중", resignationDate: "", terminationReason: "", assignedHelperIds: ["old"], assigned_workers: ["old"], assignedHelperNames: ["전임"], assignedHelperPhones: [""], assignmentSchedules: { old: schedule }, matchingHistory: [{ id: "old-period", workerId: "old", workerName: "전임", workerPhone: "", serviceStartDate: "2026-01-01", serviceEndDate: null, reason: "추가" }] } as unknown as ServiceUser & { id: string };
const old = { id: "old", name: "전임", phone: "", contractStatus: "근무중", assignedUserIds: ["user"], assigned_users: ["user"], assignedUserNames: ["이용자"], assignedUserPhones: [""] } as Worker & { id: string };
const next = { id: "next", name: "후임", phone: "", contractStatus: "대기", assignedUserIds: [], assigned_users: [], serviceStartDate: "2025-01-01" } as Worker & { id: string };
const common = { staff, today: "2026-11-30", reason: "전임 종료", tasks: "업무내용", notes: "유의사항" };

describe("전담인력 중간 인계", () => {
  it("전임만 종료하고 전담인력을 서비스 담당자로 등록하지 않는다", () => {
    const before = JSON.stringify({ user, old });
    const result = planStaffIntake({ ...common, user, worker: old, endDate: "2026-11-20", receivedDate: "2026-11-21" });
    expect(result.userPatch).toMatchObject({ assignedHelperIds: [], assigned_workers: [], contractStatus: "대기" });
    expect(result.userPatch.matchingHistory).toMatchObject([{ workerId: "old", serviceEndDate: "2026-11-20" }]);
    expect(result.doc).toMatchObject({ handoverKind: "staff_intake", staffStage: "pending", takeoverPersonName: "전담인력 최혜양" });
    expect(result.doc.nextWorkerId).toBeUndefined();
    expect(JSON.stringify({ user, old })).toBe(before);
  });
  it("다른 지원사의 현재 배정과 시간을 보존한다", () => {
    const multi = { ...user, assignedHelperIds: ["old", "other"], assigned_workers: ["old", "other"], assignedHelperNames: ["전임", "다른 지원사"], assignedHelperPhones: ["", ""], assignmentSchedules: { old: schedule, other: [{ day: "화" as const, slots: [20] }] } };
    const result = planStaffIntake({ ...common, user: multi, worker: old, endDate: "2026-11-20", receivedDate: "2026-11-21" });
    expect(result.userPatch.assignedHelperIds).toEqual(["other"]);
    expect(result.userPatch.assignmentSchedules).toEqual({ other: [{ day: "화", slots: [20] }] });
    expect(result.userPatch.contractStatus).toBe("서비스중");
    const withOtherUser = planStaffIntake({ ...common, user, worker: { ...old, assignedUserIds: ["user", "other-user"] }, endDate: "2026-11-20", receivedDate: "2026-11-21" });
    expect(withOtherUser.workerPatch).toMatchObject({ contractStatus: "근무중", waitingForMatch: false });
  });
  it("다른 지원사의 시간과 겹치는 후임 배정을 거부한다", () => {
    const first = planStaffIntake({ ...common, user, worker: old, endDate: "2026-11-20", receivedDate: "2026-11-21" });
    const pending = { ...first.doc, id: "pending" } as HandoverDocument & { id: string };
    const other = { ...user, ...first.userPatch, assignedHelperIds: ["other"], assigned_workers: ["other"], assignedHelperNames: ["다른 지원사"], assignedHelperPhones: [""], assignmentSchedules: { other: schedule } };
    expect(() => planStaffRelease({ ...common, user: other, worker: next, pending, handoverDate: "2026-11-25", startDate: "2026-11-26", schedule })).toThrow(/겹칩니다/);
  });
  it("후임 지원사가 다른 이용자를 담당하면 그 이용자의 시간과도 대조한다", () => {
    const other = { ...user, id: "other-user", assignedHelperIds: ["next"], assigned_workers: ["next"], assignmentSchedules: { next: schedule } };
    expect(() => validateSuccessorOtherSchedules("next", schedule, [other])).toThrow(/겹칩니다/);
    expect(() => validateSuccessorOtherSchedules("next", [{ day: "화", slots: [20] }], [other])).not.toThrow();
    expect(() => validateSuccessorOtherSchedules("next", [], [other])).toThrow(/입력/);
    expect(() => validateSuccessorOtherSchedules("next", schedule, [{ ...other, assignmentSchedules: {} }])).toThrow(/없습니다/);
  });
  it("후임 인계 시에만 매칭을 만들고 이전 이력을 보존한다", () => {
    const first = planStaffIntake({ ...common, user, worker: old, endDate: "2026-11-20", receivedDate: "2026-11-21" });
    const pending = { ...first.doc, id: "pending" } as HandoverDocument & { id: string };
    const result = planStaffRelease({ ...common, user: { ...user, ...first.userPatch }, worker: next, pending, handoverDate: "2026-11-25", startDate: "2026-11-26", schedule });
    expect(result.userPatch.assignedHelperIds).toEqual(["next"]);
    expect(result.userPatch.matchingHistory).toMatchObject([{ workerId: "old", serviceEndDate: "2026-11-20" }, { workerId: "next", serviceStartDate: "2026-11-26", serviceEndDate: null }]);
    expect(result.doc).toMatchObject({ handoverKind: "staff_to_worker", linkedHandoverId: "pending", handoverPersonName: "전담인력 최혜양", takeoverPersonName: "후임" });
    expect(() => planStaffRelease({ ...common, user: { ...user, ...first.userPatch }, worker: next, pending: { ...pending, staffStage: "completed" }, handoverDate: "2026-11-25", startDate: "2026-11-26", schedule })).toThrow();
    expect(() => planStaffRelease({ ...common, user: { ...user, ...first.userPatch }, worker: next, pending, handoverDate: "2026-11-25", startDate: "2026-11-24", schedule })).toThrow();
  });
  it("기간이 올바르지 않거나 현재 배정이 불일치하면 저장을 막는다", () => {
    expect(() => planStaffIntake({ ...common, user, worker: old, endDate: "2025-12-31", receivedDate: "2026-11-21" })).toThrow();
    expect(() => planStaffIntake({ ...common, user, worker: { ...old, assignedUserIds: [] }, endDate: "2026-11-20", receivedDate: "2026-11-21" })).toThrow();
    expect(() => planStaffIntake({ ...common, user, worker: old, endDate: "2026-12-01", receivedDate: "2026-12-01" })).toThrow();
  });
  it("기본 직원의 비활성 상태와 신규 직원을 유지한다", () => {
    const list = mergeHandoverStaff([{ ...staff, active: false }, { id: "new", name: "새 직원", role: "전담인력", active: true }]);
    expect(list.find((person) => person.id === staff.id)?.active).toBe(false);
    expect(list.find((person) => person.id === "new")?.active).toBe(true);
  });
});
