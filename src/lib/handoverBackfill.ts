import type { MatchingHistoryRecord, ServiceUser, Worker } from "@/types";

type WorkerWithId = Worker & { id: string };
/** 과거 기록의 ID를 우선 사용하고, 레거시 기록은 연락처·이름이 한 명과만 일치할 때 연결한다. */
export function resolveHistoricalWorker(record: MatchingHistoryRecord, workers: WorkerWithId[]) {
  const byId = record.workerId && workers.find((worker) => worker.id === record.workerId);
  if (byId) return byId;
  const name = String(record.workerName || "").trim();
  const phone = String(record.workerPhone || "").replace(/\D/g, "");
  if (!name && !phone) return undefined;
  const candidates = workers.filter((worker) => (!name || String(worker.name || "").trim() === name) && (!phone || String(worker.phone || "").replace(/\D/g, "") === phone));
  return candidates.length === 1 ? candidates[0] : undefined;
}

/** 정확한 종료일을 우선하고, 없으면 종료일이 확정된 서비스 기간에서만 찾는다. */
export function findHistoricalWorkers(user: ServiceUser & { id: string }, date: string, logs: MatchingHistoryRecord[], workers: WorkerWithId[]) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return { workers: [] as WorkerWithId[], unresolved: false };
  const entries = (user.matchingHistory || []).filter((entry) => entry.serviceStartDate && entry.serviceEndDate).map((entry) => ({ start: entry.serviceStartDate, end: entry.serviceEndDate!, record: { workerId: entry.workerId, workerName: entry.workerName, workerPhone: entry.workerPhone } as MatchingHistoryRecord }));
  const records = logs.filter((record) => record.userId === user.id && (record.type === "매칭" || record.type === "해제") && record.status !== "매칭 실패").map((record) => ({ start: record.date, end: record.endDate || (record.type === "해제" ? record.date : ""), record })).filter((entry) => entry.start && entry.end);
  const all = [...entries, ...records];
  const exact = all.filter((entry) => entry.end === date);
  const candidates = exact.length ? exact : all.filter((entry) => entry.start <= date && date <= entry.end);
  const found = new Map<string, WorkerWithId>();
  let unresolved = false;
  for (const { record } of candidates) {
    const worker = resolveHistoricalWorker(record, workers);
    if (worker) found.set(worker.id, worker); else unresolved = true;
  }
  return { workers: [...found.values()], unresolved };
}
