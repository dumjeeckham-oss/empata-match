import type { ServiceUser, Worker } from "@/types";
import { getFirstServiceStartDate } from "@/lib/serviceHistory";
import { VOUCHER_HOURS } from "@/types";
import { formatVoucherTier } from "@/lib/userVoucher";

export function getReinfoUserFields(user: ServiceUser, workers: Worker[]) {
  const raw = user as ServiceUser & Record<string, unknown>;
  const read = (...values: unknown[]) => String(values.find((value) => value !== undefined && value !== null && String(value).trim()) || "");
  const ids = new Set([...(user.assignedHelperIds || []), ...(user.assigned_workers || [])]);
  const assigned = workers.filter((worker) => worker.id && ids.has(worker.id));
  const names = assigned.map((worker) => worker.name).filter(Boolean);
  const phones = assigned.map((worker) => worker.phone).filter(Boolean);
  const baseHours = Number(user.voucherHours) || VOUCHER_HOURS[Number(user.voucherTier)] || 0;
  const provinceHours = Number(user.provinceAdditionalHours) || 0;
  const cityHours = Number(user.cityAdditionalHours) || 0;
  const totalHours = baseHours + provinceHours + cityHours;
  const serviceTypes = (user.supportTypes || []).flatMap((item) => {
    const value = String(item).replace(/지원/g, "");
    return ["신체", "사회", "가사"].includes(value) ? [value] : [];
  });
  const copayment = read(raw.copaymentAmount, raw.coPaymentAmount, raw.selfPayAmount, raw.copayAmount, raw.txtCopay, raw["본인분담금"], raw["본인부담금"], raw["본인부담금액"])
    || read(...Object.entries(raw).filter(([key]) => /본인.*(부담|분담)|부담.*금액/.test(key)).map(([, value]) => value));
  return {
    name: user.name || "",
    birthDate: read(user.birthDate, raw["생년월일"], raw["출생일"]),
    gender: read(user.gender, user.txtUSex, raw["성별"]),
    address: read(user.address, raw["주소"], raw["거주지주소"]),
    guardianName: read(user.guardianName, raw["보호자성명"], raw["보호자이름"], raw["보호자명"]),
    guardianRelation: read(user.guardianRelation, raw["보호자관계"], raw["보호자와의관계"]),
    serviceStartDate: getFirstServiceStartDate(user) || read(raw["최초서비스제공일"]),
    workerName: (names.length ? names : user.assignedHelperNames || []).join(", "),
    workerPhone: (phones.length ? phones : user.assignedHelperPhones || []).join(", "),
    voucherReference: `${formatVoucherTier(user)} ${baseHours}시간 + 시도추가${user.provinceAdditionalName ? `(${user.provinceAdditionalName})` : ""} ${provinceHours}시간 + 시군구추가${user.cityAdditionalName ? `(${user.cityAdditionalName})` : ""} ${cityHours}시간 = 총 ${totalHours}시간`,
    copaymentAmount: copayment ? (/^\d[\d,]*$/.test(copayment) ? `${copayment}원` : copayment) : "미등록",
    disabilityType: [user.disabilityType, user.secondaryDisabilityType].filter(Boolean).join(" / "),
    serviceTypes: serviceTypes.length ? Array.from(new Set(serviceTypes)).join(" · ") : "미등록",
  };
}
