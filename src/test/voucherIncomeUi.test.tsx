import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { PartialUpdateDialog } from "@/components/PartialUpdateDialog";
import { parseVoucherIncomeType } from "@/lib/userVoucher";
const mocks = vi.hoisted(() => ({
  userUpdate: vi.fn().mockResolvedValue(undefined), documentAdd: vi.fn().mockResolvedValue({ id: "doc-new" }), documentUpdate: vi.fn().mockResolvedValue(undefined),
  users: [{ id: "u", name: "가상 이용자", phone: "010-0000-1234", address: "", gender: "여성", disabilityType: "지체", voucherTier: 13, voucherIncomeType: "다형", voucherHours: 120, supportTypes: [] }],
  docs: [] as unknown[],
}));
vi.mock("@/hooks/useFirestore", () => ({ useCollection: (name: string) => name === "users" ? { data: mocks.users, update: mocks.userUpdate, loading: false, error: null } : { data: mocks.docs, add: mocks.documentAdd, update: mocks.documentUpdate, loading: false, error: null } }));
vi.mock("@/hooks/use-toast", () => ({ toast: vi.fn() }));
vi.mock("@/components/SpellCheckButton", () => ({ SpellCheckButton: () => null }));
import SalaryChanges from "@/pages/SalaryChanges";
beforeEach(() => { mocks.documentAdd.mockResolvedValue({ id: "doc-new" }); mocks.documentUpdate.mockResolvedValue(undefined); mocks.userUpdate.mockResolvedValue(undefined); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); mocks.userUpdate.mockClear(); mocks.documentAdd.mockClear(); mocks.documentUpdate.mockClear(); mocks.docs.length = 0; });

describe("소득구간 일괄 수정", () => {
  it("올바른 행만 저장하고 잘못된 유형은 미리보기에서 제외한다", async () => {
    const update = vi.fn().mockResolvedValue(undefined);
    const existing = [{ id: "1", name: "가상1", phone: "010-0000-1234" }, { id: "2", name: "가상2", phone: "010-0000-5678" }];
    render(<PartialUpdateDialog title="이용자 일괄 정보 업데이트" existing={existing} fields={[{ key: "voucherIncomeType" as never, label: "소득구간", aliases: ["소득구분"], parse: parseVoucherIncomeType }]} onUpdate={update} />);
    fireEvent.click(screen.getByRole("button", { name: /일괄 정보 업데이트/ }));
    fireEvent.change(screen.getByPlaceholderText(/이름, 연락처/), { target: { value: "이름,연락처,소득구간\n가상1,010-0000-1234,다\n가상2,010-0000-5678,사형" } });
    fireEvent.click(screen.getByRole("button", { name: "붙여넣기 미리보기" }));
    expect(screen.getByText(/소득구간은 가형부터 바형까지/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "확인 후 업데이트" }));
    await waitFor(() => expect(update).toHaveBeenCalledWith("1", { voucherIncomeType: "다형" }));
    expect(update).toHaveBeenCalledTimes(1);
  });
  it("동명이인의 뒤 4자리가 같으면 임의로 수정하지 않는다", () => {
    const update = vi.fn();
    const existing = [{ id: "1", name: "동명이인", phone: "010-1111-1234" }, { id: "2", name: "동명이인", phone: "010-2222-1234" }];
    render(<PartialUpdateDialog title="이용자 일괄 정보 업데이트" existing={existing} fields={[{ key: "voucherIncomeType" as never, label: "소득구간", aliases: [], parse: parseVoucherIncomeType }]} onUpdate={update} />);
    fireEvent.click(screen.getByRole("button", { name: /일괄 정보 업데이트/ }));
    fireEvent.change(screen.getByPlaceholderText(/이름, 연락처/), { target: { value: "이름,연락처,소득구간\n동명이인,1234,다형" } });
    fireEvent.click(screen.getByRole("button", { name: "붙여넣기 미리보기" }));
    expect(screen.getByText("대상 미확인")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "확인 후 업데이트" })).toBeDisabled();
    expect(update).not.toHaveBeenCalled();
  });
});

describe("급여변경 사유서 소득구간", () => {
  it("현재와 변경 후 소득구간을 출력하고 저장한다", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    render(<MemoryRouter initialEntries={["/salary-changes?userId=u"]}><SalaryChanges /></MemoryRouter>);
    fireEvent.click(screen.getByRole("button", { name: "바우처 변경 이력 추가" }));
    expect(screen.getAllByText(/13구간 다형 \/ 120시간/)).toHaveLength(2);
    fireEvent.keyDown(screen.getByRole("combobox", { name: "변경 후 소득구간" }), { key: "Enter" });
    fireEvent.click(screen.getByRole("option", { name: "라형" }));
    expect(screen.getByText(/13구간 라형 \/ 120시간/)).toBeInTheDocument();
    fireEvent.change(document.getElementById("salary-change-reason")!, { target: { value: "가상 사유" } });
    fireEvent.click(screen.getByRole("button", { name: "저장 및 이용자 정보 반영" }));
    await waitFor(() => expect(mocks.documentAdd).toHaveBeenCalledWith(expect.objectContaining({ previousTier: 13, previousIncomeType: "다형", nextIncomeType: "라형" })));
    await waitFor(() => expect(mocks.userUpdate).toHaveBeenCalledWith("u", expect.objectContaining({ voucherIncomeType: "라형", voucherChangeHistory: [expect.objectContaining({ previousIncomeType: "다형", nextIncomeType: "라형" })] })));
  });
  it("이전 사유서를 수정해도 당시의 변경 전 구간을 보존한다", async () => {
    mocks.docs.push({ id: "doc-old", userId: "u", userName: "가상 이용자", effectiveDate: "2025-01-01", previousTier: 12, previousIncomeType: "가형", previousHours: 150, nextTier: 13, nextIncomeType: "다형", nextHours: 120, counselingNotes: "", changeReason: "변경", nextSupportTypes: [], confirmationItems: [], staffName: "", writtenDate: "2025-01-01" });
    render(<MemoryRouter><SalaryChanges /></MemoryRouter>);
    fireEvent.click(screen.getByRole("button", { name: /2025-01-01 · 가상 이용자/ }));
    expect(screen.getByText(/12구간 가형 \/ 150시간/)).toBeInTheDocument();
    expect(screen.getByText(/13구간 다형 \/ 120시간/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "저장 및 이용자 정보 반영" }));
    await waitFor(() => expect(mocks.documentUpdate).toHaveBeenCalledWith("doc-old", expect.objectContaining({ previousTier: 12, previousIncomeType: "가형", nextIncomeType: "다형" })));
    await waitFor(() => expect(mocks.userUpdate).toHaveBeenCalledWith("u", expect.objectContaining({ voucherChangeHistory: [expect.objectContaining({ previousTier: 12, previousIncomeType: "가형" })] })));
  });
});
