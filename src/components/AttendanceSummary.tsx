type Totals = { actualMinutes: number; generalMinutes: number; premiumActualMinutes: number; premiumMinutes: number; extensionMinutes: number; monthlyLimitMinutes: number; remainingMinutes: number; overMonthlyLimit: boolean };

const hours = (minutes: number) => `${Math.floor(minutes / 60)}시간 ${minutes % 60}분`;

export function AttendanceSummary({ totals }: { totals: Totals }) {
  const percent = Math.min(100, Math.round((totals.premiumMinutes / totals.monthlyLimitMinutes) * 100));
  return <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" aria-label="월 근무시간 요약">
    <div className="rounded-lg border-2 border-primary/20 bg-primary/5 p-4"><p className="text-sm font-bold text-muted-foreground">가산 포함 누적시간</p><p className="mt-1 text-3xl font-extrabold">{hours(totals.premiumMinutes)}</p><p className="mt-1 text-sm">/ {hours(totals.monthlyLimitMinutes)} · 사용률 {percent}%</p></div>
    <div className="rounded-lg bg-muted p-4"><p className="text-sm font-bold text-muted-foreground">잔여시간</p><p className="mt-1 text-2xl font-extrabold">{hours(totals.remainingMinutes)}</p>{totals.overMonthlyLimit && <p className="mt-1 font-bold text-destructive">월 한도 초과 {hours(totals.premiumMinutes - totals.monthlyLimitMinutes)}</p>}</div>
    <div className="rounded-lg bg-muted p-4"><p className="text-sm font-bold text-muted-foreground">실제 근무시간</p><p className="mt-1 text-xl font-extrabold">{hours(totals.actualMinutes)}</p><p className="text-sm">일반 {hours(totals.generalMinutes)} · 가산 대상 {hours(totals.premiumActualMinutes)}</p></div>
    <div className="rounded-lg bg-muted p-4"><p className="text-sm font-bold text-muted-foreground">연장시간</p><p className="mt-1 text-xl font-extrabold">{hours(totals.extensionMinutes)}</p><p className="text-sm text-muted-foreground">가산율 적용 기준은 관리자 확인 대상</p></div>
  </div>;
}
