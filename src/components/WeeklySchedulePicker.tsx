import React, { useState, useCallback, useRef, useEffect } from "react";
import { type WeeklySchedule } from "@/types";
import { cn } from "@/lib/utils";

interface Props {
  value?: WeeklySchedule[];
  onChange: (value: WeeklySchedule[]) => void;
  readOnly?: boolean;
  comparisonSchedules?: Array<{ id?: string; name: string; schedule?: WeeklySchedule[] }>;
}

const DAYS = ["월", "화", "수", "목", "금", "토", "일"] as const;
const HOURS = Array.from({ length: 24 }, (_, i) => i);
const SLOTS_PER_HOUR = 2; // 30분 단위
const EMPTY_SCHEDULE: WeeklySchedule[] = [];
export const WEEKLY_SCHEDULE_COLORS = [
  { dot: "bg-red-500", cell: "#ef4444", border: "border-red-300", text: "text-red-700" },
  { dot: "bg-blue-500", cell: "#3b82f6", border: "border-blue-300", text: "text-blue-700" },
  { dot: "bg-emerald-500", cell: "#10b981", border: "border-emerald-300", text: "text-emerald-700" },
  { dot: "bg-violet-500", cell: "#8b5cf6", border: "border-violet-300", text: "text-violet-700" },
  { dot: "bg-amber-500", cell: "#f59e0b", border: "border-amber-300", text: "text-amber-700" },
  { dot: "bg-cyan-600", cell: "#0891b2", border: "border-cyan-300", text: "text-cyan-700" },
  { dot: "bg-pink-600", cell: "#db2777", border: "border-pink-300", text: "text-pink-700" },
  { dot: "bg-lime-600", cell: "#65a30d", border: "border-lime-300", text: "text-lime-700" },
  { dot: "bg-indigo-600", cell: "#4f46e5", border: "border-indigo-300", text: "text-indigo-700" },
  { dot: "bg-orange-600", cell: "#ea580c", border: "border-orange-300", text: "text-orange-700" },
];

type ScheduleMode = "primary" | "secondary";
type DragType = "select" | "deselect";

export const WeeklySchedulePicker: React.FC<Props> = ({ value = EMPTY_SCHEDULE, onChange, readOnly = false, comparisonSchedules }) => {
  const compareByWorker = readOnly && (comparisonSchedules?.length || 0) > 0;
  const [isDragging, setIsDragging] = useState(false);
  const [dragType, setDragType] = useState<DragType | null>(null);
  const [mode, setMode] = useState<ScheduleMode>("primary");
  const [quickStartDay, setQuickStartDay] = useState<typeof DAYS[number]>("월");
  const [quickEndDay, setQuickEndDay] = useState<typeof DAYS[number]>("금");
  const [quickStartHour, setQuickStartHour] = useState("09:00");
  const [quickEndHour, setQuickEndHour] = useState("18:00");
  const containerRef = useRef<HTMLDivElement>(null);

  const getInitialSchedule = (): Record<string, { primary: Set<number>; secondary: Set<number> }> => {
    const schedule: Record<string, { primary: Set<number>; secondary: Set<number> }> = {};
    DAYS.forEach((day) => {
      const found = value.find((v) => v.day === day);
      schedule[day] = {
        primary: new Set(found ? found.slots : []),
        secondary: new Set(found?.alternativeSlots || []),
      };
    });
    return schedule;
  };

  const [schedule, setSchedule] = useState<Record<string, { primary: Set<number>; secondary: Set<number> }>>(getInitialSchedule);

  useEffect(() => {
    setSchedule(getInitialSchedule());
  }, [value]);

  const emitChange = (next: Record<string, { primary: Set<number>; secondary: Set<number> }>) => {
    const updatedValue: WeeklySchedule[] = DAYS.map((day) => ({
      day,
      slots: Array.from(next[day].primary).sort((a, b) => a - b),
      alternativeSlots: Array.from(next[day].secondary).sort((a, b) => a - b),
    })).filter((item) => item.slots.length > 0 || (item.alternativeSlots?.length || 0) > 0);
    onChange(updatedValue);
  };

  const toggleSlot = useCallback((day: string, slot: number, type?: DragType) => {
    setSchedule((prev) => {
      const next = { ...prev };
      const daySchedule = {
        primary: new Set(next[day].primary),
        secondary: new Set(next[day].secondary),
      };
      const target = mode === "primary" ? daySchedule.primary : daySchedule.secondary;
      const other = mode === "primary" ? daySchedule.secondary : daySchedule.primary;
      const shouldSelect = type === "select" || (type === undefined && !target.has(slot));

      if (shouldSelect) {
        target.add(slot);
        other.delete(slot);
      } else {
        target.delete(slot);
      }

      next[day] = daySchedule;
      emitChange(next);
      return next;
    });
  }, [mode, onChange]);

  const handlePointerDown = (day: string, slot: number) => {
    if (readOnly) return;
    setIsDragging(true);
    const target = mode === "primary" ? schedule[day].primary : schedule[day].secondary;
    const type: DragType = target.has(slot) ? "deselect" : "select";
    setDragType(type);
    toggleSlot(day, slot, type);
  };

  const handlePointerEnter = (day: string, slot: number) => {
    if (!readOnly && isDragging && dragType) toggleSlot(day, slot, dragType);
  };

  const stopDragging = () => {
    setIsDragging(false);
    setDragType(null);
  };

  const timeToSlot = (value: string, fallback: number) => {
    const [hourRaw, minuteRaw] = String(value || "").split(":");
    const hour = Number(hourRaw);
    const minute = Number(minuteRaw || 0);
    if (!Number.isFinite(hour) || hour < 0 || hour > 24) return fallback;
    return Math.max(0, Math.min(48, hour * SLOTS_PER_HOUR + (minute >= 30 ? 1 : 0)));
  };

  const applyQuickRange = () => {
    if (readOnly) return;
    const startDayIndex = DAYS.indexOf(quickStartDay);
    const endDayIndex = DAYS.indexOf(quickEndDay);
    const fromDay = Math.min(startDayIndex, endDayIndex);
    const toDay = Math.max(startDayIndex, endDayIndex);
    const startSlot = Math.min(timeToSlot(quickStartHour, 18), timeToSlot(quickEndHour, 36));
    const endSlot = Math.max(timeToSlot(quickStartHour, 18), timeToSlot(quickEndHour, 36));
    if (startSlot === endSlot) return;

    setSchedule((prev) => {
      const next = { ...prev };
      for (let dayIndex = fromDay; dayIndex <= toDay; dayIndex += 1) {
        const day = DAYS[dayIndex];
        const daySchedule = {
          primary: new Set(next[day].primary),
          secondary: new Set(next[day].secondary),
        };
        const target = mode === "primary" ? daySchedule.primary : daySchedule.secondary;
        const other = mode === "primary" ? daySchedule.secondary : daySchedule.primary;
        for (let slot = startSlot; slot < endSlot; slot += 1) {
          target.add(slot);
          other.delete(slot);
        }
        next[day] = daySchedule;
      }
      emitChange(next);
      return next;
    });
  };

  const clearSchedule = () => {
    if (readOnly) return;
    if (!window.confirm("선택한 서비스 제공시간 1안과 2안을 모두 초기화하시겠습니까? 저장하기 전까지 변경 내용은 확정되지 않습니다.")) return;
    stopDragging();
    const empty = Object.fromEntries(DAYS.map((day) => [day, { primary: new Set<number>(), secondary: new Set<number>() }]));
    setSchedule(empty);
    onChange([]);
  };

  useEffect(() => {
    window.addEventListener("pointerup", stopDragging);
    return () => window.removeEventListener("pointerup", stopDragging);
  }, []);

  return (
    <div className="flex flex-col space-y-3 select-none overflow-x-auto pb-4" ref={containerRef}>
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-3 text-muted-foreground">
          {compareByWorker ? comparisonSchedules?.map((item, index) => (
            <div key={`${item.id || item.name}-${index}`} className="flex items-center gap-1"><div className={cn("w-3 h-3 rounded", WEEKLY_SCHEDULE_COLORS[index % WEEKLY_SCHEDULE_COLORS.length].dot)} /> {item.name}</div>
          )) : <>
          <div className="flex items-center gap-1"><div className="w-3 h-3 rounded bg-red-500" /> 필수 필요시간 (1안)</div>
          <div className="flex items-center gap-1"><div className="w-3 h-3 rounded bg-blue-500" /> 2안 필요시간</div>
          </>}
          <div className="flex items-center gap-1"><div className="w-3 h-3 rounded bg-slate-700" /> 야간</div>
          <div className="flex items-center gap-1"><div className="w-3 h-3 rounded bg-amber-50 border" /> 주말</div>
        </div>
        {!compareByWorker && <div className="flex items-center gap-2">
          {!readOnly && <button type="button" className="rounded-md border px-3 py-1 text-foreground hover:bg-muted" onClick={clearSchedule}>시간 전체 초기화</button>}
          <div className="inline-flex rounded-md border bg-background p-1">
            <button type="button" className={cn("rounded px-3 py-1", mode === "primary" && "bg-red-500 text-white")} disabled={readOnly} onClick={() => setMode("primary")}>1안</button>
            <button type="button" className={cn("rounded px-3 py-1", mode === "secondary" && "bg-blue-500 text-white")} disabled={readOnly} onClick={() => setMode("secondary")}>2안</button>
          </div>
        </div>}
      </div>

      {!readOnly && (
        <div className="rounded-md border bg-muted/20 p-3 text-xs">
          <div className="mb-2 font-medium text-foreground">범위 선택 Quick 입력</div>
          <div className="grid grid-cols-2 gap-2 md:grid-cols-6 md:items-end">
            <label className="space-y-1"><span className="text-muted-foreground">시작 요일</span><select className="w-full rounded-md border bg-background px-2 py-1.5" value={quickStartDay} onChange={(e) => setQuickStartDay(e.target.value as typeof DAYS[number])}>{DAYS.map((day) => <option key={day} value={day}>{day}요일</option>)}</select></label>
            <label className="space-y-1"><span className="text-muted-foreground">종료 요일</span><select className="w-full rounded-md border bg-background px-2 py-1.5" value={quickEndDay} onChange={(e) => setQuickEndDay(e.target.value as typeof DAYS[number])}>{DAYS.map((day) => <option key={day} value={day}>{day}요일</option>)}</select></label>
            <label className="space-y-1"><span className="text-muted-foreground">시작 시간</span><input className="w-full rounded-md border bg-background px-2 py-1.5" type="time" step="1800" value={quickStartHour} onChange={(e) => setQuickStartHour(e.target.value)} /></label>
            <label className="space-y-1"><span className="text-muted-foreground">종료 시간</span><input className="w-full rounded-md border bg-background px-2 py-1.5" type="time" step="1800" value={quickEndHour} onChange={(e) => setQuickEndHour(e.target.value)} /></label>
            <button type="button" className="col-span-2 rounded-md bg-primary px-3 py-2 text-primary-foreground md:col-span-2" onClick={applyQuickRange}>자동 적용</button>
          </div>
        </div>
      )}
      <div className="overflow-x-auto">
      <div className="min-w-[770px] space-y-1">
      <div className="flex pb-2">
        <div className="w-12 flex-shrink-0" />
        <div className="flex flex-1 px-px">
        {HOURS.map((hour) => (
          <div key={hour} className={cn("relative h-4 flex-1 text-[10px]", (hour >= 22 || hour < 6) ? "text-slate-700 font-semibold" : "text-muted-foreground")}><span className={cn("absolute left-0", hour !== 0 && "-translate-x-1/2")}>{hour}</span></div>
        ))}
        </div>
      </div>

      {DAYS.map((day) => {
        const isWeekend = day === "토" || day === "일";
        return (
          <div key={day} className="flex items-center h-8">
            <div className={cn("w-12 flex-shrink-0 font-medium text-sm", isWeekend && "text-amber-700")}>{day}</div>
            <div className="flex flex-1 border rounded overflow-hidden h-full">
              {Array.from({ length: 24 * SLOTS_PER_HOUR }, (_, i) => {
                const hour = Math.floor(i / SLOTS_PER_HOUR);
                const isNight = hour >= 22 || hour < 6;
                const isPrimary = schedule[day].primary.has(i);
                const isSecondary = schedule[day].secondary.has(i);
                const assignedWorkers = compareByWorker
                  ? (comparisonSchedules || []).filter((item) => {
                    const entry = item.schedule?.find((scheduleEntry) => scheduleEntry.day === day);
                    return entry?.slots?.includes(i) || entry?.alternativeSlots?.includes(i);
                  })
                  : [];
                const workerColors = assignedWorkers.map((item) => WEEKLY_SCHEDULE_COLORS[(comparisonSchedules || []).indexOf(item) % WEEKLY_SCHEDULE_COLORS.length].cell);
                const background = workerColors.length > 1
                  ? `linear-gradient(135deg, ${workerColors.map((color, index) => `${color} ${index * 100 / workerColors.length}% ${(index + 1) * 100 / workerColors.length}%`).join(", ")})`
                  : workerColors[0];
                return (
                  <div
                    key={i}
                    onPointerDown={() => handlePointerDown(day, i)}
                    onPointerEnter={() => handlePointerEnter(day, i)}
                    className={cn(
                      "flex-1 border-r last:border-r-0 transition-colors min-w-[15px] touch-none",
                      readOnly ? "cursor-default" : "cursor-pointer",
                      !background && (isPrimary ? "bg-red-500 hover:bg-red-600" : isSecondary ? "bg-blue-500 hover:bg-blue-600" : isNight ? "bg-slate-200 hover:bg-slate-300" : isWeekend ? "bg-amber-50 hover:bg-amber-100" : "bg-background hover:bg-muted"),
                      i % 2 === 1 ? "border-r-muted-foreground/30" : "border-r-muted/30"
                    )}
                    style={background ? { background } : undefined}
                    title={assignedWorkers.map((item) => item.name).join(" / ") || undefined}
                  />
                );
              })}
            </div>
          </div>
        );
      })}
      </div>
      </div>
    </div>
  );
};


