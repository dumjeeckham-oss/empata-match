import { useState } from "react";
import { useCollection } from "@/hooks/useFirestore";
import { type ServiceUser, type Worker, type CounselingRecord, type TerminationDocument, type HandoverDocument, type SalaryChangeDocument } from "@/types";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { endOfMonth, startOfWeek, endOfWeek, parseISO, isWithinInterval, format, eachMonthOfInterval, subMonths } from "date-fns";
import { matchUserWithWorkers } from "@/lib/matching";
import { USERS_COLLECTION, WORKERS_COLLECTION, TERMINATIONS_COLLECTION, HANDOVERS_COLLECTION, SALARY_CHANGES_COLLECTION } from "@/lib/collectionNames";
import { useNavigate } from "react-router-dom";
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts';
import { getPersonDetailPath, isWithinRecentMonths, parseDateValue } from "@/lib/dashboardStats";
import { getUserStatusBadgeClass, getWorkerOperationalStatus } from "@/lib/statusLifecycle";
import dongbaekCenterLogo from "@/assets/dongbaek-center-logo.png";
import { DailyQuoteCard } from "@/features/healing/DailyQuoteCard";

const Dashboard = () => {
  const navigate = useNavigate();
  const { data: usersRaw, loading: usersLoading, error: usersError } = useCollection<ServiceUser>(USERS_COLLECTION);
  const { data: workersRaw, loading: workersLoading, error: workersError } = useCollection<Worker>(WORKERS_COLLECTION);
  const { data: recordsRaw, loading: recordsLoading, error: recordsError } = useCollection<CounselingRecord>("counseling");
  const { data: terminationsRaw, loading: terminationsLoading, error: terminationsError } = useCollection<TerminationDocument>(TERMINATIONS_COLLECTION);
  const { data: handoversRaw, loading: handoversLoading, error: handoversError } = useCollection<HandoverDocument>(HANDOVERS_COLLECTION);
  const { data: salaryChangesRaw, loading: salaryChangesLoading, error: salaryChangesError } = useCollection<SalaryChangeDocument>(SALARY_CHANGES_COLLECTION);

  // 4-1. useCollection 결과 즉시 정규화
  const users = usersRaw || [];
  const workers = workersRaw || [];
  const records = recordsRaw || [];
  const terminations = terminationsRaw || [];
  const handovers = handoversRaw || [];
  const salaryChanges = salaryChangesRaw || [];
  const [summaryModal, setSummaryModal] = useState<{ title: string; names: string[] } | null>(null);

  // 4-2. 로딩 가드 — 파생 계산 전에 반드시 차단
  const loading = usersLoading || workersLoading || recordsLoading || terminationsLoading || handoversLoading || salaryChangesLoading;
  const error = usersError || workersError || recordsError || terminationsError || handoversError || salaryChangesError;
  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[300px]">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto" />
      </div>
    );
  }
  if (error) {
    return <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-4 text-destructive">대시보드 데이터를 불러오지 못했습니다. 연결 상태와 권한을 확인해 주세요.</div>;
  }

  // ── 이 지점부터 users/workers는 []이거나 정상 데이터 ──

  const recentUsers = [...users]
    .filter((u) => isWithinRecentMonths(u.receiptDate || u.serviceStartDate || u.createdAt, 3))
    .sort((a, b) =>
      (parseDateValue(b.receiptDate || b.serviceStartDate || b.createdAt)?.getTime() ?? 0) -
      (parseDateValue(a.receiptDate || a.serviceStartDate || a.createdAt)?.getTime() ?? 0));
  const recentWorkers = [...workers]
    .filter((w) => isWithinRecentMonths(w.receiptDate || w.serviceStartDate || w.createdAt, 3))
    .sort((a, b) =>
      (parseDateValue(b.receiptDate || b.serviceStartDate || b.createdAt)?.getTime() ?? 0) -
      (parseDateValue(a.receiptDate || a.serviceStartDate || a.createdAt)?.getTime() ?? 0));

  const activeUsers = users.filter(
    (u) => u.contractStatus === "서비스중" &&
      (u.assignedHelperIds ?? u.assigned_workers ?? []).filter(Boolean).length > 0,
  );
  const waitingUsers = users.filter(
    (u) =>
      u.contractStatus === "대기" &&
      (!u.assignedHelperIds || u.assignedHelperIds.length === 0)
  );
  const activeWorkers = workers.filter((worker) => getWorkerOperationalStatus(worker) === "서비스 제공중");
  const waitingWorkers = workers.filter((worker) => getWorkerOperationalStatus(worker) === "대기");

  const now = new Date();
  const weekStart = startOfWeek(now, { weekStartsOn: 1 });
  const weekEnd = endOfWeek(now, { weekStartsOn: 1 });
  const newThisWeek = activeUsers.filter((u) => {
    if (!u.serviceStartDate) return false;
    try {
      return isWithinInterval(parseISO(u.serviceStartDate), { start: weekStart, end: weekEnd });
    } catch { return false; }
  });

  // Top matches: limit to top 3
  const topMatches = waitingUsers.map(u => {
    const results = matchUserWithWorkers(u, waitingWorkers);
    return { user: u, bestMatch: results.length > 0 ? results[0] : null };
  }).filter(m => m.bestMatch && m.bestMatch.score >= 50)
    .sort((a, b) => b.bestMatch!.score - a.bestMatch!.score)
    .slice(0, 3);

  // 월별 통계 데이터 생성 (최근 6개월)
  const last6Months = eachMonthOfInterval({
    start: subMonths(now, 5),
    end: now
  });

  const monthlyStats = last6Months.map(month => {
    const monthStr = format(month, 'yyyy-MM');
    const monthEnd = format(endOfMonth(month), 'yyyy-MM-dd');
    const registeredNames = users
      .filter((user) => {
        const registeredAt = parseDateValue(user.receiptDate || user.createdAt);
        return registeredAt ? format(registeredAt, 'yyyy-MM') === monthStr : false;
      })
      .map((user) => user.name)
      .filter(Boolean);
    const activeAtMonthEnd = users.filter((user) => {
      const contractPeriods = user.contractHistory?.length
        ? user.contractHistory
        : [{ startDate: user.serviceStartDate, endDate: user.resignationDate || null, status: user.contractStatus }];
      return contractPeriods.some((period) => {
        const startDate = String(period.startDate || "").slice(0, 10);
        const endDate = String(period.endDate || "").slice(0, 10);
        return period.status === "서비스중" && Boolean(startDate) && startDate <= monthEnd && (!endDate || endDate > monthEnd);
      });
    }).length;
    const monthTerminations = terminations.filter(d => d.date?.startsWith(monthStr));
    const uniqueTerminations = [...new Map(monthTerminations.map((document) => [document.userId || document.userName, document])).values()];
    const terminatedNames = uniqueTerminations.map((document) => document.userName).filter(Boolean);
    const handoverNames = handovers.filter(d => d.handoverDate?.startsWith(monthStr)).map(d => d.userName).filter(Boolean);
    const termCount = uniqueTerminations.length;
    const handCount = handoverNames.length;
    const salaryChangeCount = salaryChanges.filter((document) => document.effectiveDate?.startsWith(monthStr)).length;
    return {
      name: format(month, 'M월'),
      month: monthStr,
      서비스중: activeAtMonthEnd,
      신규등록: registeredNames.length,
      계약해지: termCount,
      종결: termCount,
      인계: handCount,
      급여변경: salaryChangeCount,
      terminatedNames,
      handoverNames,
      registeredNames,
    };
  });

  const monthlyStatsTable = monthlyStats.map(stat => ({
    month: stat.name,
    registered: stat.신규등록,
    terminated: stat.종결,
    handover: stat.인계,
    salaryChanges: stat.급여변경,
    terminatedNames: stat.terminatedNames,
    handoverNames: stat.handoverNames,
    registeredNames: stat.registeredNames,
  }));

  return (
    <div className="space-y-8">
      <div className="space-y-3 rounded-2xl border bg-card p-4 shadow-sm sm:p-5">
        <div className="w-full max-w-[560px] overflow-hidden rounded-lg bg-white p-2">
          <img src={dongbaekCenterLogo} alt="부천의료복지사회적협동조합 동백 장애인활동지원센터" className="h-auto w-full object-contain" />
        </div>
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h1 className="page-header mb-0">대시보드</h1>
          <p className="text-sm font-medium text-primary sm:text-base">오늘도 행복한 하루를~</p>
        </div>
      </div>

      <DailyQuoteCard />
      
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <Card className="stat-card border-l-4 border-l-primary cursor-pointer hover:bg-muted/50 transition-colors" onClick={() => navigate("/users?status=서비스중")}>
          <CardContent className="p-4">
            <p className="text-sm text-muted-foreground">서비스중 이용자</p>
            <p className="text-3xl font-bold text-foreground">{activeUsers.length}</p>
          </CardContent>
        </Card>
        <Card className="stat-card border-l-4 border-l-secondary cursor-pointer hover:bg-muted/50 transition-colors" onClick={() => navigate("/workers?status=근무중")}>
          <CardContent className="p-4">
            <p className="text-sm text-muted-foreground">근무중 활동지원사</p>
            <p className="text-3xl font-bold text-foreground">{activeWorkers.length}</p>
          </CardContent>
        </Card>
        <Card className="stat-card border-l-4 border-l-accent cursor-pointer hover:bg-muted/50 transition-colors" onClick={() => navigate("/users?status=대기")}>
          <CardContent className="p-4">
            <p className="text-sm text-muted-foreground">대기중 이용자 (미배정)</p>
            <p className="text-3xl font-bold text-foreground">{waitingUsers.length}</p>
          </CardContent>
        </Card>
        <Card className="stat-card border-l-4 border-l-info cursor-pointer hover:bg-muted/50 transition-colors" onClick={() => navigate("/workers?status=대기")}>
          <CardContent className="p-4">
            <p className="text-sm text-muted-foreground">대기중 활동지원사 (미배정)</p>
            <p className="text-3xl font-bold text-foreground">{waitingWorkers.length}</p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg flex items-center gap-2">📊 월별 행정 현황 (신규등록/서비스중/계약해지)</CardTitle>
        </CardHeader>
        <CardContent className="h-[300px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={monthlyStats}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="name" />
                <YAxis allowDecimals={false} />
                <Tooltip 
                  contentStyle={{ backgroundColor: 'white', borderRadius: '8px', border: '1px solid #e2e8f0' }}
                  cursor={{ fill: '#f1f5f9' }}
                />
                <Legend />
                <Bar dataKey="신규등록" name="신규등록 인원(당월)" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} />
                <Bar dataKey="서비스중" name="서비스중 이용자(월말)" fill="#16a34a" radius={[4, 4, 0, 0]} />
                <Bar dataKey="계약해지" name="계약해지 인원(당월)" fill="hsl(var(--destructive))" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg flex items-center gap-2">📋 월별 종결/인계인수 현황</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b">
                  <th className="text-left py-2 px-3 font-semibold">월</th>
                  <th className="text-center py-2 px-3 font-semibold">신규등록 인원</th>
                  <th className="text-center py-2 px-3 font-semibold">종결 인원</th>
                  <th className="text-center py-2 px-3 font-semibold">인계인수 건수</th>
                  <th className="text-center py-2 px-3 font-semibold">급여변경 건수</th>
                </tr>
              </thead>
              <tbody>
                {monthlyStatsTable.map((stat, idx) => (
                  <tr key={idx} className="border-b hover:bg-muted/50">
                    <td className="py-2 px-3 font-medium">{stat.month}</td>
                    <td className="text-center py-2 px-3"><button type="button" className="font-semibold text-primary underline-offset-2 hover:underline disabled:text-foreground disabled:no-underline" disabled={!stat.registered} onClick={() => setSummaryModal({ title: `${stat.month} 신규등록 이용자`, names: stat.registeredNames })}>{stat.registered}</button></td>
                    <td className="text-center py-2 px-3"><button type="button" className="font-semibold text-primary underline-offset-2 hover:underline disabled:text-foreground disabled:no-underline" disabled={!stat.terminated} onClick={() => setSummaryModal({ title: `${stat.month} 종결 이용자`, names: stat.terminatedNames })}>{stat.terminated}</button></td>
                    <td className="text-center py-2 px-3"><button type="button" className="font-semibold text-primary underline-offset-2 hover:underline disabled:text-foreground disabled:no-underline" disabled={!stat.handover} onClick={() => setSummaryModal({ title: `${stat.month} 인계인수 이용자`, names: stat.handoverNames })}>{stat.handover}</button></td>
                    <td className="text-center py-2 px-3 font-semibold">{stat.salaryChanges}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle className="text-lg flex items-center gap-2">👤 최근 신규 등록 이용자</CardTitle>
            <Badge variant="secondary" className="font-normal">최근 3개월 · {recentUsers.length}명</Badge>
          </CardHeader>
          <CardContent>
            {recentUsers.length === 0 ? (
              <p className="text-muted-foreground text-sm py-4 text-center">신규 등록 이용자가 없습니다.</p>
            ) : (
              <div className="max-h-[300px] divide-y overflow-y-auto pr-2">
                {recentUsers.map((u) => (
                  <button
                    type="button"
                    key={u.id}
                    onClick={() => u.id && navigate(getPersonDetailPath("user", u.id))}
                    className="flex w-full flex-col gap-2 py-3 text-left transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary sm:flex-row sm:items-center sm:justify-between"
                    aria-label={`${u.name} 이용자 상세보기`}
                  >
                    <div>
                      <span className="font-medium">{u.name}</span>
                      <span className="ml-2 text-xs text-muted-foreground">{u.gender} · {u.disabilityType}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge className={`text-xs ${getUserStatusBadgeClass(u.contractStatus)}`}>{u.contractStatus}</Badge>
                      <span className="text-[10px] text-muted-foreground">{u.receiptDate || ""}</span>
                      <span className="text-xs font-medium text-primary">상세보기 →</span>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle className="text-lg flex items-center gap-2">🧑‍💼 최근 신규 등록 활동지원사</CardTitle>
            <Badge variant="secondary" className="font-normal">최근 3개월 · {recentWorkers.length}명</Badge>
          </CardHeader>
          <CardContent>
            {recentWorkers.length === 0 ? (
              <p className="text-muted-foreground text-sm py-4 text-center">신규 등록 활동지원사가 없습니다.</p>
            ) : (
              <div className="max-h-[300px] divide-y overflow-y-auto pr-2">
                {recentWorkers.map((w) => (
                  <button
                    type="button"
                    key={w.id}
                    onClick={() => w.id && navigate(getPersonDetailPath("worker", w.id))}
                    className="flex w-full flex-col gap-2 py-3 text-left transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary sm:flex-row sm:items-center sm:justify-between"
                    aria-label={`${w.name} 활동지원사 상세보기`}
                  >
                    <div>
                      <span className="font-medium">{w.name}</span>
                      <span className="ml-2 text-xs text-muted-foreground">{w.gender} · {w.experience}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {(() => {
                        const status = getWorkerOperationalStatus(w);
                        const isServing = status === "서비스 제공중";
                        const isWaiting = status === "대기";
                        return <Badge className={`text-xs ${isServing ? "bg-emerald-600 text-white hover:bg-emerald-600" : isWaiting ? "bg-orange-500 text-white hover:bg-orange-500" : "bg-slate-500 text-white hover:bg-slate-500"}`}>{isServing ? "서비스중" : isWaiting ? "대기" : status}</Badge>;
                      })()}
                      <span className="text-[10px] text-muted-foreground">{w.receiptDate || ""}</span>
                      <span className="text-xs font-medium text-primary">상세보기 →</span>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-lg flex items-center gap-2">📅 이번주 신규 서비스 시작</CardTitle>
          </CardHeader>
          <CardContent>
            {newThisWeek.length === 0 ? (
              <p className="text-muted-foreground text-sm py-4 text-center">이번 주 신규 시작 내역이 없습니다.</p>
            ) : (
              <div className="divide-y max-h-[250px] overflow-y-auto pr-2">
                {newThisWeek.map((u) => (
                  <div key={u.id} className="py-3 flex justify-between items-center">
                    <div>
                      <span className="font-medium">{u.name}</span>
                      <span className="text-muted-foreground ml-2 text-xs">{u.gender} · {u.disabilityType}</span>
                    </div>
                    <Badge variant="outline" className="text-xs">{u.serviceStartDate}</Badge>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <Card className="border-primary/30 border-2" onClick={() => navigate("/matching")}>
        <CardHeader className="pb-3">
          <CardTitle className="text-lg flex items-center justify-between">
            <span>✨ 대기 이용자 추천 매칭 (1순위)</span>
            <Badge variant="outline" className="font-normal">배정 대기자 간 자동 추천</Badge>
          </CardTitle>
        </CardHeader>
        <CardContent>
          {topMatches.length === 0 ? (
            <div className="py-8 text-center bg-muted/30 rounded-lg border border-dashed">
              <p className="text-muted-foreground">추천하는 매칭 이용자가 없음</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {topMatches.map(({ user: u, bestMatch }, idx) => (
                <div key={u.id} className="p-4 rounded-lg bg-card border shadow-sm flex flex-col gap-3 hover:border-primary/50 transition-all cursor-pointer group" onClick={() => navigate(`/matching?userId=${u.id}`)}>
                  <div className="flex justify-between items-start">
                    <div>
                      <span className="font-bold text-lg group-hover:text-primary transition-colors">{idx + 1}위</span>
                      <span className="text-sm ml-2">{u.name}</span>
                      <span className="text-xs text-muted-foreground ml-2">({u.address?.split(' ').slice(0, 2).join(' ') || "주소미정"})</span>
                    </div>
                    <div className="flex flex-col items-end gap-1">
                      <Badge variant="default" className="bg-primary/90">{bestMatch!.score.toFixed(0)}점</Badge>
                      <span className="text-[10px] text-muted-foreground">매칭 적합도</span>
                    </div>
                  </div>
                  <div className="bg-muted/50 p-3 rounded-md space-y-2">
                    <div className="flex items-center gap-2">
                      <div className="w-1 h-1 rounded-full bg-primary" />
                      <p className="text-sm">추천 지원사: <span className="font-bold text-foreground">{bestMatch!.worker.name}</span></p>
                    </div>
                    <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
                      <span>📍 거리: {bestMatch!.details.distanceKm !== null ? `${bestMatch!.details.distanceKm.toFixed(1)}km` : '알수없음'}</span>
                      <span>⏰ 시간: {bestMatch!.details.timeScore.toFixed(0)}점</span>
                      <span>⭐ 선호: {bestMatch!.details.preferenceScore.toFixed(0)}점</span>
                    </div>
                  </div>
                  <p className="text-[10px] text-right text-muted-foreground group-hover:text-primary">클릭하여 상세 매칭 순위 보기 →</p>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="text-lg">📋 최근 상담기록</CardTitle></CardHeader>
        <CardContent>
          {records.length === 0 ? (
            <p className="text-muted-foreground text-sm py-4 text-center">아직 상담기록이 없습니다.</p>
          ) : (
            <div className="divide-y max-h-[300px] overflow-y-auto pr-2">
              {records.slice(0, 10).map((r) => (
                <div key={r.id} className="py-3">
                  <div className="flex justify-between items-start mb-1">
                    <button type="button" className="font-medium text-sm text-left text-primary hover:underline" onClick={() => r.targetId && navigate(getPersonDetailPath(r.targetType === "이용자" ? "user" : "worker", r.targetId))} disabled={!r.targetId} aria-label={`${r.targetName} 상세정보 보기`}>{r.targetName} <Badge variant="secondary" className="ml-1 font-normal text-[10px]">{r.targetType}</Badge></button>
                    <span className="text-[11px] text-muted-foreground">{r.date}</span>
                  </div>
                  <p className="text-xs text-muted-foreground line-clamp-2 leading-relaxed">{r.content}</p>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={!!summaryModal} onOpenChange={(open) => !open && setSummaryModal(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>{summaryModal?.title || "현황 상세"}</DialogTitle></DialogHeader>
          {summaryModal?.names.length ? <ul className="max-h-[50vh] space-y-2 overflow-y-auto text-sm">{summaryModal.names.map((name, index) => <li key={`${name}-${index}`} className="rounded-md bg-muted/50 px-3 py-2">{name}</li>)}</ul> : <p className="text-sm text-muted-foreground">해당 월의 명단이 없습니다.</p>}
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default Dashboard;
