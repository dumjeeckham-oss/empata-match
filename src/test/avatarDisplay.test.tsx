import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { AvatarDisplay } from "@/features/healing/AvatarDisplay";
import { defaultAvatarConfig } from "@/features/healing/avatar";

describe("공식 동백 캐릭터 표시", () => {
  it("공식 얼굴 위에 임시 표정 아이콘을 덧씌우지 않는다", () => {
    render(<AvatarDisplay config={defaultAvatarConfig()} />);

    expect(screen.getByAltText("공식 동백 캐릭터")).toBeInTheDocument();
    expect(screen.queryByLabelText("기본 미소 레이어")).not.toBeInTheDocument();
  });
});
