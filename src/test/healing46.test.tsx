import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Games } from "@/features/healing/Games";
import { Garden } from "@/features/healing/Garden";
import { gardenItemCatalog } from "@/features/healing/types";

describe("HEAL-4~6 isolated interactions", () => {
  it("offers all garden decorations without achievement locks", () => {
    render(<Garden accountId="test-account" />);
    for (const item of gardenItemCatalog) expect(screen.getAllByText(item.label).length).toBeGreaterThanOrEqual(1);
    fireEvent.click(screen.getByRole("button", { name: /동백꽃$/ }));
    expect(screen.getAllByRole("button", { name: /동백꽃/ }).length).toBeGreaterThanOrEqual(2);
  });

  it("opens each of the six playable games from the playground", () => {
    render(<Games reducedMotion />);
    expect(screen.getAllByRole("button")).toHaveLength(6);
    for (const title of ["비눗방울 터뜨리기", "동백꽃 피우기", "동백꽃 퍼즐", "마음 색칠하기", "꽃잎 짝 맞추기", "빗방울 연주"]) {
      fireEvent.click(screen.getByText(title));
      expect(screen.getByText("놀이터로 돌아가기")).toBeInTheDocument();
      fireEvent.click(screen.getByText("놀이터로 돌아가기"));
    }
  });
});
