import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { purchaseLink, purchasePayload, preparePurchasePhoto } from "@/lib/purchaseBoard";
const state = vi.hoisted(() => ({ role: "admin" as string | null, add: vi.fn(), remove: vi.fn(), subscribe: vi.fn(), fail: false }));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: { uid: "synthetic-staff" }, role: state.role, loading: false }) }));
vi.mock("@/lib/firebase", () => ({
  db: {}, collection: (_db: unknown, name: string) => name, doc: (_db: unknown, name: string, id: string) => `${name}/${id}`,
  Timestamp: { now: () => 1 }, addDoc: state.add, deleteDoc: state.remove,
  onSnapshot: (_query: unknown, next: (value: unknown) => void) => { state.subscribe(); next({ docs: [{ id: "synthetic-product", data: () => ({ name: "합성 비품", purpose: "업무용", url: "https://example.com/product", photo: "data:image/jpeg;base64,YQ==" }) }] }); return vi.fn(); },
}));
import { PurchaseBoard } from "@/components/PurchaseBoard";
afterEach(cleanup);
beforeEach(() => { vi.clearAllMocks(); state.role = "admin"; state.add.mockResolvedValue({ id: "new" }); state.remove.mockResolvedValue(undefined); });
describe("비품 구매 보드", () => {
  it("제품명·목적과 안전한 구매 링크만 저장한다", () => {
    expect(purchasePayload(" 제품 ", " 목적 ", "https://example.com")).toMatchObject({ name: "제품", purpose: "목적" });
    expect(() => purchasePayload(" ", "목적", "")).toThrow();
    expect(() => purchasePayload("제품", " ", "")).toThrow();
    for (const value of ["javascript:alert(1)", "data:text/html,hi", "https://user:password@example.com"]) expect(() => purchaseLink(value)).toThrow();
    expect(() => purchasePayload("제품", "목적", "", "data:image/svg+xml;base64,YQ==")).toThrow();
  });
  it("허용되지 않은 사진과 5MB 초과 파일을 거절한다", async () => {
    await expect(preparePurchasePhoto(new File(["x"], "x.svg", { type: "image/svg+xml" }))).rejects.toThrow();
    await expect(preparePurchasePhoto(new File([new Uint8Array(5 * 1024 * 1024 + 1)], "x.jpg", { type: "image/jpeg" }))).rejects.toThrow();
  });
  it.each(["admin", "social_worker"])("%s가 제품을 등록하고 사진과 함께 완료 삭제한다", async role => {
    state.role = role;
    vi.spyOn(window, "confirm").mockReturnValue(true);
    render(<PurchaseBoard />);
    fireEvent.change(screen.getByLabelText("제품 이름 *"), { target: { value: "새 비품" } });
    fireEvent.change(screen.getByLabelText("구매 목적 *"), { target: { value: "사무용" } });
    fireEvent.click(screen.getByRole("button", { name: "구매 목록 추가" }));
    await waitFor(() => expect(state.add).toHaveBeenCalledWith("workPurchases", expect.objectContaining({ name: "새 비품", purpose: "사무용" })));
    await screen.findByText("구매할 제품을 등록했습니다.");
    fireEvent.click(screen.getByRole("button", { name: "구매 완료 · 목록과 사진 삭제" }));
    await waitFor(() => expect(state.remove).toHaveBeenCalledWith("workPurchases/synthetic-product"));
    await waitFor(() => expect(screen.queryByAltText("합성 비품 참고 사진")).not.toBeInTheDocument());
  });
  it("삭제 취소나 실패 시 항목과 사진을 유지한다", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    render(<PurchaseBoard />);
    fireEvent.click(screen.getByRole("button", { name: "구매 완료 · 목록과 사진 삭제" }));
    expect(state.remove).not.toHaveBeenCalled();
    confirm.mockReturnValue(true); state.remove.mockRejectedValueOnce(new Error("synthetic failure"));
    fireEvent.click(screen.getByRole("button", { name: "구매 완료 · 목록과 사진 삭제" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("삭제하지 못했습니다");
    expect(screen.getByAltText("합성 비품 참고 사진")).toBeInTheDocument();
  });
  it("무역할 계정은 목록을 구독하지 않는다", () => {
    state.role = null; render(<PurchaseBoard />);
    expect(state.subscribe).not.toHaveBeenCalled();
    expect(screen.queryByText("필요 비품 구매")).not.toBeInTheDocument();
  });
});
