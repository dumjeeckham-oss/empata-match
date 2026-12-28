import type { MatchingHistoryRecord, ServiceUser, Worker } from "@/types";

type UserWithId = ServiceUser & { id: string };
type WorkerWithId = Worker & { id: string };
type ServicePeriod = { userId: string; workerId: string; startDate: string; endDate: string };

const isDate = (value: unknown): value is string => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);

function nextDate(date: string): string {
  const value = new Date(`${date}T00:00:00Z`);
  if (Number.isNaN(value.getTime())) return "";
  return new Date(value.getTime() + 86400000).toISOString().slice(0, 10);
}

function pairKey(userId: string, workerId: string): string {
  return `${userId}\u0000${workerId}`;
}

/** 상담일 현재 실제 서비스 기간과 겹치는 이용자·활동지원사만 선택 대상으로 만든다. */
export function getCounselingTargetIdsForDate(
  date: string,
  users: UserWithId[],
  workers: WorkerWithId[],
  matchingLogs: MatchingHistoryRecord[],
): { userIds: string[]; workerIds: string[] } {
  if (!isDate(date)) return { userIds: [], workerIds: [] };

  const periods = new Map<string, ServicePeriod>();
  const addPeriod = (period: ServicePeriod) => {
    if (!period.userId || !period.workerId || !isDate(period.startDate)) return;
    const key = `${pairKey(period.userId, period.workerId)}\u0000${period.startDate}`;
    const existing = periods.get(key);
    periods.set(key, {
      ...period,
      endDate: existing?.endDate || period.endDate,
    });
  };

  for (const user of users) {
    for (const entry of user.matchingHistory || []) {
      addPeriod({
        userId: user.id,
        workerId: String(entry.workerId || ""),
        startDate: String(entry.serviceStartDate || ""),
        endDate: isDate(entry.serviceEndDate) ? entry.serviceEndDate : "",
      });
    }
  }

  const logsByPair = new Map<string, MatchingHistoryRecord[]>();
  for (const log of matchingLogs) {
    if (!log.userId || !log.workerId || (log as MatchingHistoryRecord & { periodCorrectionVoided?: boolean }).periodCorrectionVoided === true) continue;
    if (log.type !== "매칭" && log.type !== "해제") continue;
    const key = pairKey(log.userId, log.workerId);
    logsByPair.set(key, [...(logsByPair.get(key) || []), log]);
  }

  for (const [key, pairLogs] of logsByPair) {
    const [userId, workerId] = key.split("\u0000");
    const starts = pairLogs.filter((log) => log.type === "매칭" && isDate(log.date)).sort((a, b) => a.date.localeCompare(b.date));
    const releases = pairLogs.filter((log) => log.type === "해제" && isDate(log.date)).sort((a, b) => (a.endDate || a.date).localeCompare(b.endDate || b.date));
    const usedReleases = new Set<MatchingHistoryRecord>();

    for (const start of starts) {
      const eligibleReleases = releases.filter((release) => {
        if (usedReleases.has(release)) return false;
        const effectiveEnd = isDate(release.endDate) ? release.endDate : release.date;
        return effectiveEnd >= start.date;
      });
      const close = eligibleReleases.find((release) => release.date === start.date && isDate(release.endDate))
        || eligibleReleases[0];
      if (close) usedReleases.add(close);
      addPeriod({
        userId,
        workerId,
        startDate: start.date,
        endDate: isDate(start.endDate) ? start.endDate : close ? (isDate(close.endDate) ? close.endDate : close.date) : "",
      });
    }
  }

  const userById = new Map(users.map((user) => [user.id, user]));
  const workerById = new Map(workers.map((worker) => [worker.id, worker]));
  const currentUserWorkerPairs = new Set<string>();
  for (const user of users) {
    const helperIds = [...new Set([...(user.assignedHelperIds || []), ...(user.assigned_workers || [])].filter(Boolean))];
    for (const workerId of helperIds) {
      const worker = workerById.get(workerId);
      const assignedUserIds = [...new Set([...(worker?.assignedUserIds || []), ...(worker?.assigned_users || [])].filter(Boolean))];
      if (assignedUserIds.includes(user.id)) currentUserWorkerPairs.add(pairKey(user.id, workerId));
    }
  }

  for (const key of currentUserWorkerPairs) {
    const [userId, workerId] = key.split("\u0000");
    if (!userById.has(userId) || !workerById.has(workerId)) continue;
    const pairPeriods = [...periods.values()].filter((period) => period.userId === userId && period.workerId === workerId);
    if (pairPeriods.some((period) => !period.endDate)) continue;
    const user = userById.get(userId)!;
    const worker = workerById.get(workerId)!;
    const knownEnds = pairPeriods.map((period) => period.endDate).filter(isDate).sort();
    const latestKnownEnd = knownEnds[knownEnds.length - 1] || "";
    const startCandidates = [user.serviceStartDate, worker.serviceStartDate, latestKnownEnd ? nextDate(latestKnownEnd) : ""].filter(isDate).sort();
    const fallbackStart = startCandidates[startCandidates.length - 1] || "";
    if (fallbackStart) addPeriod({ userId, workerId, startDate: fallbackStart, endDate: "" });
  }

  const activePairs = [...periods.values()].filter((period) => period.startDate <= date && (!period.endDate || date <= period.endDate));
  return {
    userIds: [...new Set(activePairs.map((period) => period.userId).filter((id) => userById.has(id)))],
    workerIds: [...new Set(activePairs.map((period) => period.workerId).filter((id) => workerById.has(id)))],
  };
}
