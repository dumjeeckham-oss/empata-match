import type { ServiceUser, Worker } from "@/types";
import { getFirstServiceStartDate } from "@/lib/serviceHistory";

export function getReinfoUserFields(user: ServiceUser, workers: Worker[]) {
  const raw = user as ServiceUser & Record<string, unknown>;
  const read = (...values: unknown[]) => String(values.find((value) => value !== undefined && value !== null && String(value).trim()) || "");
  const ids = new Set([...(user.assignedHelperIds || []), ...(user.assigned_workers || [])]);
  const names = workers.filter((worker) => worker.id && ids.has(worker.id)).map((worker) => worker.name).filter(Boolean);
  return {
    name: user.name || "",
    birthDate: read(user.birthDate, raw["생년월일"], raw["출생일"]),
    gender: read(user.gender, user.txtUSex, raw["성별"]),
    address: read(user.address, raw["주소"], raw["거주지주소"]),
    guardianName: read(user.guardianName, raw["보호자성명"], raw["보호자이름"], raw["보호자명"]),
    guardianRelation: read(user.guardianRelation, raw["보호자관계"], raw["보호자와의관계"]),
    serviceStartDate: getFirstServiceStartDate(user) || read(raw["최초서비스제공일"]),
    workerName: (names.length ? names : user.assignedHelperNames || []).join(", "),
  };
}
