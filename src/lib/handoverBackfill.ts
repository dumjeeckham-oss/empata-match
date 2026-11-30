import type { MatchingHistoryRecord, Worker } from "@/types";

/** 과거 기록의 ID를 우선 사용하고, 레거시 기록은 연락처·이름이 한 명과만 일치할 때 연결한다. */
export function resolveHistoricalWorker(record: MatchingHistoryRecord, workers: (Worker & { id: string })[]) {
  const byId = record.workerId && workers.find((worker) => worker.id === record.workerId);
  if (byId) return byId;
  const name = String(record.workerName || "").trim();
  const phone = String(record.workerPhone || "").replace(/\D/g, "");
  if (!name && !phone) return undefined;
  const candidates = workers.filter((worker) => (!name || String(worker.name || "").trim() === name) && (!phone || String(worker.phone || "").replace(/\D/g, "") === phone));
  return candidates.length === 1 ? candidates[0] : undefined;
}
