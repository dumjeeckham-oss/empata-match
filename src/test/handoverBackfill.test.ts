import { describe, expect, it } from "vitest";
import { findHistoricalWorkers, resolveHistoricalWorker } from "@/lib/handoverBackfill";
import type { MatchingHistoryRecord, ServiceUser, Worker } from "@/types";
const workers = [
  { id: "old", name: "동명이인", phone: "010-1111-2222", contractStatus: "퇴사" },
  { id: "other", name: "동명이인", phone: "010-9999-8888", contractStatus: "근무중" },
] as (Worker & { id: string })[];
const history = { workerId: "legacy", workerName: "동명이인", workerPhone: "01011112222" } as MatchingHistoryRecord;
describe("과거 인계 전임자 찾기", () => {
  it("퇴사자도 이름과 연락처가 일치하면 선택한다", () => { expect(resolveHistoricalWorker(history, workers)?.id).toBe("old"); });
  it("유효한 식별자를 먼저 사용한다", () => { expect(resolveHistoricalWorker({ ...history, workerId: "other" }, workers)?.id).toBe("other"); });
  it("동명이인을 구분할 수 없으면 자동 선택하지 않는다", () => { expect(resolveHistoricalWorker({ ...history, workerPhone: "" }, workers)).toBeUndefined(); });
  it("기록이 다른 이용자와 다른 이름을 가리키면 선택하지 않는다", () => { expect(resolveHistoricalWorker({ ...history, workerName: "다른 사람" }, workers)).toBeUndefined(); });
});


describe("종료일로 과거 활동지원사 찾기", () => {
  const user = { id: "u", matchingHistory: [] } as unknown as ServiceUser & { id: string };
  const old = { ...history, userId: "u", type: "해제", date: "2025-01-01", endDate: "2025-12-01" } as MatchingHistoryRecord;
  it("정확한 종료일과 퇴사한 지원사를 찾는다", () => {
    expect(findHistoricalWorkers(user, "2025-12-01", [old], workers).workers.map((item) => item.id)).toEqual(["old"]);
  });
  it("다른 이용자와 아직 종료되지 않은 기간은 포함하지 않는다", () => {
    const open = { ...old, type: "매칭" as const, endDate: undefined };
    expect(findHistoricalWorkers(user, "2025-12-01", [{ ...old, userId: "other-user" }, open], workers).workers).toEqual([]);
  });
  it("서비스 기간이 겹치는 여러 지원사는 모두 돌려준다", () => {
    const other = { ...old, workerId: "other", workerPhone: "010-9999-8888" };
    expect(findHistoricalWorkers(user, "2025-12-01", [old, other], workers).workers.map((item) => item.id).sort()).toEqual(["old", "other"]);
  });
  it("정확한 종료일이 없으면 종료가 확정된 기간으로 찾는다", () => {
    expect(findHistoricalWorkers(user, "2025-06-01", [old], workers).workers[0].id).toBe("old");
  });
  it("동명이인으로 담당자를 구별할 수 없으면 확인이 필요하다", () => {
    expect(findHistoricalWorkers(user, "2025-12-01", [{ ...old, workerPhone: "" }], workers).unresolved).toBe(true);
  });
});
