import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { NatureSounds } from "@/features/healing/NatureSounds";

class FakeAudio {
  static instances: FakeAudio[] = [];
  src: string;
  preload = "auto";
  loop = false;
  playsInline = false;
  volume = 1;
  currentTime = 0;
  setAttribute = vi.fn();
  play = vi.fn(async () => undefined);
  pause = vi.fn();
  load = vi.fn();
  constructor(src: string) { this.src = src; FakeAudio.instances.push(this); }
}

describe("NatureSounds audio lifecycle", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    FakeAudio.instances = [];
  });

  it("loads selected local recordings only after a user action", async () => {
    vi.stubGlobal("Audio", FakeAudio);
    render(<NatureSounds />);
    expect(FakeAudio.instances).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: /잔잔한 빗소리/ }));
    expect(FakeAudio.instances).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: "재생" }));
    await waitFor(() => expect(FakeAudio.instances[0]?.play).toHaveBeenCalledOnce());
    expect(FakeAudio.instances[0].src).toContain("/audio/nature/rain.mp3");
    expect(FakeAudio.instances[0].loop).toBe(true);
    expect(screen.getByRole("button", { name: /일시정지·종료/ })).toBeInTheDocument();
  });

  it("limits mixing to three sounds and stops every element on exit", async () => {
    vi.stubGlobal("Audio", FakeAudio);
    const { unmount } = render(<NatureSounds />);
    for (const label of [/잔잔한 빗소리/, /부드러운 파도/, /숲속 분위기/]) fireEvent.click(screen.getByRole("button", { name: label }));
    fireEvent.click(screen.getByRole("button", { name: "재생" }));
    await waitFor(() => expect(FakeAudio.instances).toHaveLength(3));
    unmount();
    expect(FakeAudio.instances.every((audio) => audio.pause.mock.calls.length > 0)).toBe(true);
  });
});
