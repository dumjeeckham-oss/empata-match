import type { ServiceUser } from "@/types";

export const VOUCHER_INCOME_TYPES = ["가형", "나형", "다형", "라형", "마형", "바형"] as const;
export type VoucherTierSource = Pick<ServiceUser, "voucherTier" | "voucherTierLabel" | "voucherIncomeType">;

/** 일괄 입력에서 가/가형 형태를 허용하고 잘못된 값은 저장 전에 알린다. */
export function parseVoucherIncomeType(value: string): string {
  const raw = String(value || "").trim().replace(/\s+/g, "");
  if (!raw) return "";
  const match = raw.match(/^([가나다라마바])형?$/);
  if (!match) throw new Error("소득구간은 가형부터 바형까지 입력해주세요.");
  return `${match[1]}형`;
}

/** 일괄 업로드에서 비어 있는 소득구간은 기존 입력을 유지한다. */
export function preserveVoucherIncome(incoming: string | undefined, existing: string | undefined): string {
  return String(incoming || "").trim() || String(existing || "").trim();
}

export function formatVoucherTier(source: VoucherTierSource, fallback = "미등록"): string {
  const custom = String(source.voucherTierLabel || "").trim();
  const tier = Number(source.voucherTier);
  const base = custom || (tier > 0 ? `${tier}구간` : fallback);
  const rawIncome = String(source.voucherIncomeType || "").trim();
  let income = rawIncome;
  try { income = parseVoucherIncomeType(rawIncome); } catch { /* 기존 값은 임의로 지우지 않는다. */ }
  return income && !base.endsWith(income) ? `${base} ${income}` : base;
}
