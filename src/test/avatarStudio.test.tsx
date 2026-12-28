import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { AvatarStudio } from "@/features/healing/AvatarStudio";

describe("아바타 레이어 편집", () => {
  beforeEach(() => window.localStorage.clear());

  it("선택한 아이템의 크기를 조절하고 저장한다", () => {
    render(<AvatarStudio accountId="avatar-editor" />);
    fireEvent.click(screen.getByRole("button", { name: /베레모/ }));
    const size = screen.getByRole("slider", { name: "아이템 크기" });
    fireEvent.change(size, { target: { value: "1.5" } });
    fireEvent.click(screen.getByRole("button", { name: /저장하기/ }));
    expect(window.localStorage.getItem("dong100-healing-avatar-v1:avatar-editor")).toContain('"scale":1.5');
    expect(screen.getByText("베레모 배치")).toBeInTheDocument();
  });
});
