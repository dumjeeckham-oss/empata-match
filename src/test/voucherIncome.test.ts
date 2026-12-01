import { describe, expect, it } from "vitest";
import { buildHeaderMap, rowToServiceUser } from "@/lib/bulkUpload";
import { formatVoucherTier, parseVoucherIncomeType, preserveVoucherIncome } from "@/lib/userVoucher";
import { normalizeServiceUser } from "@/lib/assignments";

describe("바우처 소득구간", () => {
  it("구간과 소득유형을 결합하고 기존 직접 입력 구간도 보존한다", () => {
    expect(formatVoucherTier({ voucherTier: 13, voucherIncomeType: "다형" })).toBe("13구간 다형");
    expect(formatVoucherTier({ voucherTier: 13 })).toBe("13구간");
    expect(formatVoucherTier({ voucherTier: 0, voucherTierLabel: "특례", voucherIncomeType: "가" })).toBe("특례 가형");
    expect(formatVoucherTier({ voucherTier: 0, voucherTierLabel: "13구간 다형", voucherIncomeType: "다형" })).toBe("13구간 다형");
  });
  it("빈 소득구간을 일괄 업로드해도 기존 소득구간을 보존한다", () => {
    expect(preserveVoucherIncome("", "다형")).toBe("다형");
    expect(preserveVoucherIncome("라형", "다형")).toBe("라형");
  });
  it("가형부터 바형만 허용한다", () => {
    expect(["가", "나형", "다", "라형", "마", "바형"].map(parseVoucherIncomeType)).toEqual(["가형", "나형", "다형", "라형", "마형", "바형"]);
    expect(() => parseVoucherIncomeType("사형")).toThrow(/가형부터 바형/);
    expect(() => parseVoucherIncomeType("잘못됨")).toThrow();
  });
  it("소득구분 열을 성별이나 바우처 숫자구간과 혼동하지 않는다", () => {
    const headers = buildHeaderMap(["이름", "연락처", "바우처 소득구간", "바우처구간"]);
    expect(headers.get("voucherIncomeType")).toBe(2);
    expect(headers.get("voucherTier")).toBe(3);
    expect(headers.has("gender")).toBe(false);
    const user = rowToServiceUser(["가상 이용자", "010-0000-0000", "다", "13구간"], headers);
    expect(user).toMatchObject({ voucherTier: 13, voucherIncomeType: "다형" });
  });
  it("결합된 값과 이전 자료의 소득구간을 읽는다", () => {
    const user = rowToServiceUser(["가상 이용자", "010-0000-0000", "13구간 다형"], buildHeaderMap(["이름", "연락처", "바우처구간"]));
    expect(user).toMatchObject({ voucherTier: 13, voucherIncomeType: "다형" });
    expect(normalizeServiceUser({ 소득구간: "라형" }).voucherIncomeType).toBe("라형");
  });
});
