import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
const mocks = vi.hoisted(() => ({
  add: vi.fn().mockResolvedValue("new"), update: vi.fn().mockResolvedValue(undefined), sync: vi.fn().mockResolvedValue(undefined),
  users: [{ id: "u", name: "테스트 이용자", phone: "", address: "", voucherTier: 1, disabilityType: "", assignedHelperIds: ["current"], assigned_workers: ["current"], assignedHelperNames: ["현재 지원사"], matchingHistory: [], assignmentSchedules: {} }],
  workers: [{ id: "old", name: "이전 지원사", phone: "010-0000-1111", contractStatus: "퇴사", retirementDate: "2026-01-01" }, { id: "next", name: "후임 지원사", phone: "010-0000-2222", contractStatus: "퇴사", retirementDate: "2026-02-01" }, { id: "current", name: "현재 지원사", phone: "", contractStatus: "근무중" }],
  logs: [{ id: "m", userId: "u", workerId: "legacy", workerName: "이전 지원사", workerPhone: "01000001111", type: "해제", date: "2025-01-01", endDate: "2025-12-01" }],
  empty: [],
}));
vi.mock("@/hooks/useFirestore", () => ({ useCollection: (name: string) => ({ data: name === "users" ? mocks.users : name === "workers" ? mocks.workers : name === "matchingHistory" ? mocks.logs : mocks.empty, add: mocks.add, update: mocks.update, remove: vi.fn(), loading: false, error: null }) }));
vi.mock("@/lib/firebase", () => ({ Timestamp: { now: () => "timestamp" } }));
vi.mock("@/lib/assignments", () => ({ syncUserToWorkers: mocks.sync }));
vi.mock("@/hooks/use-toast", () => ({ toast: vi.fn() }));
vi.mock("@/components/StaffMediatedHandover", () => ({ StaffMediatedHandover: () => null }));
vi.mock("@/components/SpellCheckButton", () => ({ SpellCheckButton: () => null }));
import Handovers from "@/pages/Handovers";
afterEach(() => { cleanup(); mocks.add.mockClear(); mocks.update.mockClear(); mocks.sync.mockClear(); });
describe("과거 인계인수서 보완", () => {
  it("이용자 이력에서 이용자와 퇴사한 전임자를 복원하고 퇴사 후임을 선택해 서류만 저장한다", async () => {
    render(<MemoryRouter initialEntries={["/handovers?userId=u&oldWorkerId=legacy&matchId=m&historyOnly=1&endDate=2025-12-01"]}><Handovers /></MemoryRouter>);
    await waitFor(() => expect(screen.getByLabelText("인계자 활동지원사")).toHaveValue("이전 지원사"));
    expect(screen.getByLabelText("인계인수서 이용자")).toHaveValue("테스트 이용자");
    expect(screen.getByRole("checkbox", { name: /과거 인계인수서 기록 보완/ })).toBeChecked();
    const successor = screen.getByLabelText("인계인수서 후임 활동지원사");
    fireEvent.focus(successor); fireEvent.change(successor, { target: { value: "후임" } });
    fireEvent.click(within(screen.getByRole("listbox", { name: "인계인수서 후임 활동지원사 검색 결과" })).getByRole("option", { name: /후임 지원사.*퇴사/ }));
    fireEvent.click(screen.getByRole("button", { name: "신규 저장" }));
    await waitFor(() => expect(mocks.add).toHaveBeenCalledWith(expect.objectContaining({ userId: "u", prevWorkerId: "old", nextWorkerId: "next", sourceMatchingHistoryId: "m", historicalRecordOnly: true })));
    expect(mocks.update).not.toHaveBeenCalled();
    expect(mocks.sync).not.toHaveBeenCalled();
  });
  it("퇴사자는 현재 인계의 후임 검색에 나타나지 않는다", async () => {
    render(<MemoryRouter initialEntries={["/handovers?userId=u&oldWorkerId=old"]}><Handovers /></MemoryRouter>);
    await waitFor(() => expect(screen.getByLabelText("인계자 활동지원사")).toHaveValue("이전 지원사"));
    const successor = screen.getByLabelText("인계인수서 후임 활동지원사");
    fireEvent.focus(successor); fireEvent.change(successor, { target: { value: "후임" } });
    expect(screen.getByText("검색 결과가 없습니다.")).toBeInTheDocument();
  });

});
