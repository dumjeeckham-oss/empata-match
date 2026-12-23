import { useEffect, useRef, useState, type ReactNode } from "react";

/** Pins searches below the actual application header, within their list section. */
export function StickySearch({ children }: { children: ReactNode }) {
  const slot = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<{ top: number; left: number; width: number; height: number } | null>(null);
  useEffect(() => {
    let frame = 0;
    const measure = () => {
      frame = 0;
      const anchor = slot.current;
      const inner = content.current;
      if (!anchor || !inner || !anchor.getClientRects().length) return;
      const header = document.querySelector(".app-layout > header");
      const top = (header?.getBoundingClientRect().bottom || 0) + 8;
      const rect = anchor.getBoundingClientRect();
      const bottom = anchor.parentElement?.getBoundingClientRect().bottom || rect.bottom;
      const height = inner.getBoundingClientRect().height;
      const next = rect.top < top && bottom > top + height
        ? { top, left: rect.left, width: rect.width, height } : null;
      setPosition((current) => JSON.stringify(current) === JSON.stringify(next) ? current : next);
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(measure); };
    const observer = new ResizeObserver(schedule);
    if (content.current) observer.observe(content.current);
    const header = document.querySelector(".app-layout > header");
    if (header) observer.observe(header);
    window.addEventListener("scroll", schedule, true);
    window.addEventListener("resize", schedule);
    schedule();
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener("scroll", schedule, true);
      window.removeEventListener("resize", schedule);
    };
  }, []);
  return <div ref={slot} style={position ? { height: position.height } : undefined}>
    <div ref={content} className="z-30 bg-background" data-search-pinned={Boolean(position)} style={position ? { position: "fixed", top: position.top, left: position.left, width: position.width } : undefined}>{children}</div>
  </div>;
}
