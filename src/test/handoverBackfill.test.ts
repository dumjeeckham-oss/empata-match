import { describe, expect, it } from "vitest";
import { resolveHistoricalWorker } from "@/lib/handoverBackfill";
import type { MatchingHistoryRecord, Worker } from "@/types";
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
