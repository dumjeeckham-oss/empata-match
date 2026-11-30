import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { HandoverDocument, ServiceUser, Worker } from "@/types";

const mocks = vi.hoisted(() => ({ intake: vi.fn().mockResolvedValue("intake"), release: vi.fn().mockResolvedValue("release"), staff: [] as unknown[] }));
vi.mock("@/hooks/useFirestore", () => ({ useCollection: () => ({ data: mocks.staff, loading: false, error: null }) }));
vi.mock("@/lib/staffHandoverApi", () => ({ saveStaffIntake: mocks.intake, saveStaffRelease: mocks.release }));
vi.mock("@/hooks/use-toast", () => ({ toast: vi.fn() }));
vi.mock("@/components/HandoverStaffDirectory", () => ({ HandoverStaffDirectory: () => <div>명단 관리</div> }));
vi.mock("@/components/WeeklySchedulePicker", () => ({ WeeklySchedulePicker: () => <div>시간표</div> }));
import { StaffMediatedHandover } from "@/components/StaffMediatedHandover";

const users = [{ id: "u", name: "이용자", phone: "", assignedHelperIds: ["old"], assigned_workers: ["old"] }] as unknown as (ServiceUser & { id: string })[];
const workers = [{ id: "old", name: "전임", phone: "", contractStatus: "근무중", assignedUserIds: ["u"] }, { id: "new", name: "후임", phone: "", contractStatus: "대기", assignedUserIds: [] }] as unknown as (Worker & { id: string })[];
const docs = [{ id: "pending", userId: "u", userName: "이용자", prevWorkerName: "전임", staffId: "staff-choi-hyeyang", staffName: "최혜양", handoverKind: "staff_intake", staffStage: "pending", takeoverDate: "2026-11-20", reason: "전임 종료", pendingServiceSchedule: [] }] as unknown as (HandoverDocument & { id: string })[];
afterEach(cleanup);
beforeEach(() => { mocks.intake.mockClear(); mocks.release.mockClear(); });
function choose(label: string, keyword: string, option: string) {
  const input = screen.getByLabelText(label);
  fireEvent.focus(input);
  fireEvent.change(input, { target: { value: keyword } });
  fireEvent.click(within(screen.getByRole("listbox", { name: `${label} 검색 결과` })).getByRole("option", { name: new RegExp(option) }));
}

describe("전담인력 인계 화면", () => {
  it("전임에서 전담인력으로 인수할 때 후임 없이 1단계를 저장한다", async () => {
    render(<StaffMediatedHandover users={users} workers={workers} docs={[]} matchingLogs={[]} dataLoading={false} dataError={false} />);
    choose("전담인수 이용자", "이용", "이용자");
    choose("종료할 전임 활동지원사", "전임", "전임");
    choose("전담인력", "최혜", "최혜양");
    fireEvent.change(screen.getByLabelText("전임 서비스 종료일"), { target: { value: "2026-11-20" } });
    fireEvent.change(screen.getByLabelText("전담인력 인수일"), { target: { value: "2026-11-21" } });
    fireEvent.change(screen.getByLabelText("인계 사유"), { target: { value: "전임 종료" } });
    fireEvent.click(screen.getByRole("button", { name: "전담인력 인수 저장" }));
    await waitFor(() => expect(mocks.intake).toHaveBeenCalledWith(expect.objectContaining({ userId: "u", workerId: "old", endDate: "2026-11-20", staff: expect.objectContaining({ name: "최혜양" }) })));
    expect(mocks.release).not.toHaveBeenCalled();
  });
  it("후임 인계는 대기 기록과 후임을 선택한 뒤 별도로 저장한다", async () => {
    render(<StaffMediatedHandover users={users} workers={workers} docs={docs} matchingLogs={[]} dataLoading={false} dataError={false} />);
    fireEvent.click(screen.getByRole("button", { name: /② 전담인력 → 후임/ }));
    choose("인계 대기 기록", "이용", "이용자");
    choose("후임 활동지원사", "후임", "후임");
    fireEvent.change(screen.getByLabelText("전담인력 인계일"), { target: { value: "2026-11-25" } });
    fireEvent.change(screen.getByLabelText("후임 서비스 시작일"), { target: { value: "2026-11-26" } });
    fireEvent.click(screen.getByRole("button", { name: "후임 인계 및 매칭 저장" }));
    await waitFor(() => expect(mocks.release).toHaveBeenCalledWith(expect.objectContaining({ pendingId: "pending", workerId: "new", startDate: "2026-11-26" })));
    expect(mocks.intake).not.toHaveBeenCalled();
  });
});
