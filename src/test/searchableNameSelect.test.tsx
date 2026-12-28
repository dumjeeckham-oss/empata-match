import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { SearchableNameSelect } from "@/components/SearchableNameSelect";

afterEach(cleanup);
const options = [{ id: "one", name: "김민수", detail: "010-1111-2222" }, { id: "two", name: "김민수", detail: "010-3333-4444" }, { id: "three", name: "박지훈", detail: "010-5555-6666" }];
describe("이름 직접 검색", () => {
  it("이름으로 동명이인을 검색해 연락처로 구분하고 선택 ID를 전달한다", () => {
    const onValueChange = vi.fn();
    render(<SearchableNameSelect label="이용자" value="" onValueChange={onValueChange} options={options} />);
    const input = screen.getByRole("combobox", { name: "이용자" });
    fireEvent.focus(input); fireEvent.change(input, { target: { value: "민수" } });
    const list = screen.getByRole("listbox", { name: "이용자 검색 결과" });
    expect(within(list).getAllByRole("option")).toHaveLength(2);
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onValueChange).not.toHaveBeenCalled();
    fireEvent.click(within(list).getByRole("option", { name: /3333-4444/ }));
    expect(onValueChange).toHaveBeenCalledWith("two");
  });
  it("연락처 숫자 검색과 키보드 선택을 지원한다", () => {
    const onValueChange = vi.fn();
    render(<SearchableNameSelect label="지원사" value="" onValueChange={onValueChange} options={options} />);
    const input = screen.getByRole("combobox", { name: "지원사" });
    fireEvent.focus(input); fireEvent.change(input, { target: { value: "55556666" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onValueChange).toHaveBeenCalledWith("three");
  });
  it("선택된 이름을 다시 입력하면 기존 선택을 먼저 해제한다", () => {
    const onValueChange = vi.fn();
    render(<SearchableNameSelect label="이용자" value="one" onValueChange={onValueChange} options={options} />);
    fireEvent.change(screen.getByRole("combobox", { name: "이용자" }), { target: { value: "박" } });
    expect(onValueChange).toHaveBeenCalledWith("");
  });
});
