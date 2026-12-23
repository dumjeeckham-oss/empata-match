import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
const mocks = vi.hoisted(() => ({
  add: vi.fn().mockResolvedValue("new"), update: vi.fn().mockResolvedValue(undefined), sync: vi.fn().mockResolvedValue(undefined),
  users: [{ id: "u", name: "테스트 이용자", phone: "", address: "", voucherTier: 1, disabilityType: "", assignedHelperIds: ["current"], assigned_workers: ["current"], assignedHelperNames: ["현재 지원사"], matchingHistory: [], assignmentSchedules: {} }],
  workers: [{ id: "old", name: "이전 지원사", phone: "010-0000-1111", contractStatus: "퇴사", retirementDate: "2026-01-01" }, { id: "next", name: "후임 지원사", phone: "010-0000-2222", contractStatus: "퇴사", retirementDate: "2026-02-01" }, { id: "current", name: "현재 지원사", phone: "", contractStatus: "근무중" }, { id: "waiting", name: "재직 대기 지원사", phone: "010-0000-3333", contractStatus: "대기", assignedUserIds: [], assigned_users: [] }],
  logs: [{ id: "m", userId: "u", workerId: "legacy", workerName: "이전 지원사", workerPhone: "01000001111", type: "해제", date: "2025-01-01", endDate: "2025-12-01" }],
  docs: [] as unknown[],
  empty: [],
}));
vi.mock("@/hooks/useFirestore", () => ({ useCollection: (name: string) => ({ data: name === "users" ? mocks.users : name === "workers" ? mocks.workers : name === "matchingHistory" ? mocks.logs : name === "handovers" ? mocks.docs : mocks.empty, add: mocks.add, update: mocks.update, remove: vi.fn(), loading: false, error: null }) }));
vi.mock("@/lib/firebase", () => ({ Timestamp: { now: () => "timestamp" } }));
vi.mock("@/lib/assignments", () => ({ syncUserToWorkers: mocks.sync }));
vi.mock("@/hooks/use-toast", () => ({ toast: vi.fn() }));
vi.mock("@/components/StaffMediatedHandover", () => ({ StaffMediatedHandover: () => null }));
vi.mock("@/components/SpellCheckButton", () => ({ SpellCheckButton: () => null }));
import Handovers from "@/pages/Handovers";
import { toast } from "@/hooks/use-toast";
afterEach(() => { cleanup(); mocks.add.mockClear(); mocks.update.mockClear(); mocks.sync.mockClear(); mocks.docs.length = 0; vi.restoreAllMocks(); });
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

  it("재직 중이고 매칭 대기 중인 활동지원사를 후임으로 선택할 수 있다", async () => {
    render(<MemoryRouter initialEntries={["/handover/new?userId=u&oldWorkerId=old&endDate=2026-01-01"]}><Handovers /></MemoryRouter>);
    await waitFor(() => expect(screen.getByLabelText("인계자 활동지원사")).toHaveValue("이전 지원사"));
    const successor = screen.getByLabelText("인계인수서 후임 활동지원사");
    fireEvent.focus(successor);
    fireEvent.change(successor, { target: { value: "재직 대기" } });
    fireEvent.click(within(screen.getByRole("listbox", { name: "인계인수서 후임 활동지원사 검색 결과" })).getByRole("option", { name: /재직 대기 지원사/ }));
    expect(successor).toHaveValue("재직 대기 지원사");
  });

  it("두 작성 화면을 접었다 펼 수 있고 수정 시 직접 인계 화면이 열린다", () => {
    vi.spyOn(window, "scrollTo").mockImplementation(() => {});
    mocks.docs.push({ id: "doc", userId: "u", userName: "테스트 이용자", userPhone: "", handoverDate: "2025-12-01", takeoverDate: "2025-12-01", handoverPersonName: "이전 지원사", takeoverPersonName: "현재 지원사", prevWorkerId: "old", nextWorkerId: "current", reason: "담당 변경" });
    render(<MemoryRouter><Handovers /></MemoryRouter>);
    const staff = screen.getByText(/전담인력 인계인수 작성/).closest("details")!;
    const direct = screen.getByText(/활동지원사 간 인계인수 작성/).closest("details")!;
    expect(staff).not.toHaveAttribute("open");
    expect(direct).not.toHaveAttribute("open");
    fireEvent.click(screen.getByText(/전담인력 인계인수 작성/));
    expect(staff).toHaveAttribute("open");
    fireEvent.click(screen.getByText(/전담인력 인계인수 작성/));
    expect(staff).not.toHaveAttribute("open");
    expect(screen.getByRole("region", { name: "작성 완료된 인계인수 목록" })).toHaveClass("overflow-y-auto");
    fireEvent.click(screen.getByRole("button", { name: /수정/ }));
    expect(direct).toHaveAttribute("open");
  });

  it("과거 종료일을 바꾸면 그 날짜의 전임자를 선택하고 이력이 없으면 이전 선택을 비운다", async () => {
    render(<MemoryRouter initialEntries={["/handovers?userId=u&oldWorkerId=legacy&matchId=m&historyOnly=1&endDate=2025-12-01"]}><Handovers /></MemoryRouter>);
    await waitFor(() => expect(screen.getByLabelText("인계자 활동지원사")).toHaveValue("이전 지원사"));
    const end = screen.getByLabelText("과거 서비스 종료일");
    fireEvent.change(end, { target: { value: "2024-12-01" } });
    await waitFor(() => expect(screen.getByLabelText("인계자 활동지원사")).toHaveValue(""));
    fireEvent.change(end, { target: { value: "2025-12-01" } });
    await waitFor(() => expect(screen.getByLabelText("인계자 활동지원사")).toHaveValue("이전 지원사"));
    expect(screen.getByRole("status")).toHaveTextContent("이전 지원사");
  });

  it("인쇄 양식은 업무 내용이 유의사항보다 위에 있고 별도 창을 열지 않는다", async () => {
    vi.useFakeTimers();
    const open = vi.spyOn(window, "open");
    mocks.docs.push({ id: "print-doc", userId: "u", userName: "테스트 이용자", userPhone: "", handoverDate: "2025-12-01", takeoverDate: "2025-12-01", handoverPersonName: "이전 지원사", takeoverPersonName: "현재 지원사", prevWorkerId: "old", nextWorkerId: "current", reason: "담당 변경", handoverTasks: "업무 내용", notes: "유의 내용" });
    const view = render(<MemoryRouter><Handovers /></MemoryRouter>);
    fireEvent.click(screen.getByRole("button", { name: "인쇄" }));
    const sheet = view.container.querySelector<HTMLElement>(".handover-print-sheet")!;
    const disability = within(sheet).getByText("장애유형");
    const tasks = within(sheet).getByText("인계 인수 업무 내용");
    const notes = within(sheet).getByText("서비스 제공시 유의 사항 및 중요 문제점");
    expect(disability.compareDocumentPosition(tasks) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(tasks.compareDocumentPosition(notes) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(open).not.toHaveBeenCalled();
    const frame = document.querySelector<HTMLIFrameElement>('iframe[title="인계인수서 인쇄"]')!;
    expect(frame).toBeInTheDocument();
    const printWindow = frame.contentWindow!;
    const print = vi.spyOn(printWindow, "print").mockImplementation(() => {});
    vi.spyOn(printWindow, "focus").mockImplementation(() => {});
    Object.defineProperty(printWindow.document, "fonts", { value: { ready: Promise.resolve() }, configurable: true });
    Object.defineProperty(HTMLImageElement.prototype, "decode", { value: () => Promise.resolve(), configurable: true });
    await act(async () => { await vi.advanceTimersByTimeAsync(150); });
    expect(print, JSON.stringify(vi.mocked(toast).mock.calls)).toHaveBeenCalledOnce();
    expect(printWindow.document.body.textContent).toContain("업무 내용");
    const afterPrint = printWindow.document.createEvent("Event");
    afterPrint.initEvent("afterprint", false, false);
    act(() => printWindow.dispatchEvent(afterPrint));
    expect(document.querySelector('iframe[title="인계인수서 인쇄"]')).not.toBeInTheDocument();
    vi.useRealTimers();
  });

});
