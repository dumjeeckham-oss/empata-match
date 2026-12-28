import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Rest } from "@/pages/Healing";

describe("눈 휴식 음성 안내", () => {
  afterEach(() => vi.restoreAllMocks());

  it("starts with a spoken instruction so the user can close their eyes", () => {
    const speak = vi.fn();
    vi.stubGlobal("SpeechSynthesisUtterance", class { lang = ""; rate = 1; volume = 1; constructor(public text: string) {} });
    vi.stubGlobal("speechSynthesis", { cancel: vi.fn(), speak });
    render(<Rest reducedMotion onRelease={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "눈 휴식 20초" }));
    fireEvent.click(screen.getByRole("button", { name: "시작" }));
    expect(speak).toHaveBeenCalledWith(expect.objectContaining({ text: expect.stringContaining("눈을 감고") }));
    expect(screen.getByText("화면을 보지 않아도 음성으로 남은 시간을 알려드려요.")).toBeInTheDocument();
  });
});
