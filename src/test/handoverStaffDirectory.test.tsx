import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const mocks = vi.hoisted(() => ({ setDoc: vi.fn(), toast: vi.fn() }));
vi.mock("firebase/firestore", () => ({ collection: vi.fn(), doc: vi.fn((_db, collection, id) => ({ collection, id })), setDoc: mocks.setDoc }));
vi.mock("@/lib/firebase", () => ({ db: {} }));
vi.mock("@/hooks/use-toast", () => ({ toast: mocks.toast }));
import { HandoverStaffDirectory } from "@/components/HandoverStaffDirectory";
import { DEFAULT_HANDOVER_STAFF, mergeHandoverStaff } from "@/lib/handoverStaff";

const person = { id: "mistake", name: "잘못 입력", role: "전담인력", active: true };
afterEach(() => { cleanup(); vi.restoreAllMocks(); });
beforeEach(() => { mocks.setDoc.mockReset(); mocks.setDoc.mockResolvedValue(undefined); mocks.toast.mockClear(); });

describe("전담인력 삭제", () => {
  it("확인하면 명단에서 제외하도록 저장하고 기존 기록은 건드리지 않는다", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    render(<HandoverStaffDirectory people={[person]} />);
    fireEvent.click(screen.getByText("전담인력 명단 관리"));
    fireEvent.click(screen.getByRole("button", { name: "전담인력 잘못 입력 삭제" }));
    await waitFor(() => expect(mocks.setDoc).toHaveBeenCalledWith({ collection: "handoverStaff", id: "mistake" }, { name: person.name, role: person.role, active: false, deleted: true }, { merge: true }));
    expect(mocks.setDoc).toHaveBeenCalledTimes(1);
    expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({ title: "전담인력을 명단에서 삭제했습니다" }));
  });
  it("취소하면 저장하지 않는다", () => {
    vi.spyOn(window, "confirm").mockReturnValue(false);
    render(<HandoverStaffDirectory people={[person]} />);
    fireEvent.click(screen.getByText("전담인력 명단 관리"));
    fireEvent.click(screen.getByRole("button", { name: "전담인력 잘못 입력 삭제" }));
    expect(mocks.setDoc).not.toHaveBeenCalled();
  });
  it("저장 실패를 알리고 다시 시도할 수 있다", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    mocks.setDoc.mockRejectedValueOnce(new Error("연결 실패"));
    render(<HandoverStaffDirectory people={[person]} />);
    fireEvent.click(screen.getByText("전담인력 명단 관리"));
    fireEvent.click(screen.getByRole("button", { name: "전담인력 잘못 입력 삭제" }));
    await waitFor(() => expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({ title: "전담인력을 삭제하지 못했습니다", variant: "destructive" })));
    expect(screen.getByRole("button", { name: "전담인력 잘못 입력 삭제" })).not.toBeDisabled();
  });
  it("기본 명단과 새로 추가한 사람도 삭제 후 다시 나타나지 않는다", () => {
    const defaultPerson = DEFAULT_HANDOVER_STAFF[0];
    const merged = mergeHandoverStaff([{ ...defaultPerson, active: false, deleted: true }, { ...person, active: false, deleted: true }]);
    expect(merged.some((entry) => entry.id === defaultPerson.id || entry.id === person.id)).toBe(false);
    expect(merged).toHaveLength(DEFAULT_HANDOVER_STAFF.length - 1);
  });
});
