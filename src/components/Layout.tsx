import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate, type Location } from "react-router-dom";
import dongbaekLogo from "@/assets/dongbaek-logo.png";
import { useAuth } from "@/hooks/useAuth";
import { useCollection } from "@/hooks/useFirestore";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { InstallAppButton } from "@/components/InstallAppButton";
import AppThemePicker from "@/components/AppThemePicker";
import { readAppTheme, type AppThemeId } from "@/lib/appThemes";
import { HANDOVERS_COLLECTION, MATCHING_HISTORY_COLLECTION, TERMINATIONS_COLLECTION, USERS_COLLECTION, WORKERS_COLLECTION } from "@/lib/collectionNames";
import type { HandoverDocument, MatchingHistoryRecord, ServiceUser, TerminationDocument, Worker } from "@/types";
import { getAdjacentPath, getSwipeDirection, shouldIgnoreSwipeTarget, type SwipePoint } from "@/lib/swipeNavigation";

type NavItem = { path: string; label: string; icon: string; href?: string };
type NavGroup = { id: string; label: string; icon: string; items: NavItem[] };

const KPI_APP_URL = (() => {
  const raw = String(import.meta.env.VITE_KPI_APP_URL ?? "").trim();
  if (!raw) return "";
  try {
    const url = new URL(raw);
    return url.protocol === "https:" ? url.toString() : "";
  } catch {
    return "";
  }
})();

const CASE_MANAGEMENT_SCALE_URL = "https://misty-glitter-abb5.dong100center.workers.dev/";

const navGroups: NavGroup[] = [
  { id: "boards", label: "보드", icon: "🗂️", items: [
    { path: "/", label: "대시보드", icon: "📊" },
    { path: "/work-board", label: "업무 종합 보드", icon: "🗂️" },
  ] },
  { id: "management", label: "관리", icon: "👥", items: [
    { path: "/users", label: "이용자 관리", icon: "👤" },
    { path: "/workers", label: "활동지원사 관리", icon: "🤝" },
    { path: "/attendance-management", label: "장애인 지역사회 자립지원", icon: "⏱️" },
    { path: "/matching", label: "활동지원사 검색·비교", icon: "🔗" },
    { path: "/substitute-search", label: "대체 지원사 검색", icon: "🔎" },
  ] },
  { id: "documents", label: "서류업무", icon: "📄", items: [
    { path: "/counseling", label: "상담기록", icon: "📝" },
    { path: "/terminations", label: "종결확인서", icon: "📄" },
    { path: "/handovers", label: "인계·인수서", icon: "🔁" },
    { path: "/salary-changes", label: "급여변경 사유서", icon: "💳" },
    { path: "/new-user-reinfo", label: "신규이용자 재안내 확인서", icon: "📄" },
  ] },
  { id: "features", label: "기능", icon: "🧰", items: [
    { path: "/event-forms", label: "행사·교육 신청", icon: "📋" },
    { path: "/case-management-scale", label: "사례관리 척도조사", icon: "📏", href: CASE_MANAGEMENT_SCALE_URL },
    { path: "/manual", label: "사용 매뉴얼", icon: "📘" },
    { path: "/healing", label: "동백 마음쉼터", icon: "🌺" },
  ] },
];

const flattenNavGroups = (groups: NavGroup[]) => groups.flatMap((group) => group.items);

const preloadPath = (path: string) => {
  const loaders: Record<string, () => Promise<unknown>> = {
    "/": () => import("@/pages/Dashboard"), "/work-board": () => import("@/pages/WorkBoard"),
    "/users": () => import("@/pages/UserManagement"), "/workers": () => import("@/pages/WorkerManagement"),
    "/staff-management": () => import("@/pages/StaffManagement"),
    "/matching": () => import("@/pages/Matching"), "/substitute-search": () => import("@/pages/SubstituteSearch"),
    "/counseling": () => import("@/pages/Counseling"), "/terminations": () => import("@/pages/Terminations"),
    "/handovers": () => import("@/pages/Handovers"), "/salary-changes": () => import("@/pages/SalaryChanges"),
    "/new-user-reinfo": () => import("@/pages/NewUserReinfo"),
    "/event-forms": () => import("@/pages/EventForms"), "/manual": () => import("@/pages/Manual"), "/kpi": () => import("@/pages/Kpi"),
    "/healing": () => import("@/pages/Healing"), "/healing/quotes": () => import("@/pages/QuoteAdmin"),
  };
  const loader = loaders[path];
  if (loader) void loader();
};

type WorkspaceTab = { id: number; location: Location; history: Location[]; historyIndex: number };
type LayoutProps = { renderWorkspace: (location: Location) => React.ReactNode };
type IncompleteDocument = { id: string; type: string; detail: string; to: string };
type WorkspaceOpenRequest = { pathname: string; search?: string; returnToCurrent?: boolean };

const routeLabel = (pathname: string) => {
  const exact = flattenNavGroups(navGroups).find((item) => item.path === pathname);
  if (exact) return exact.label;
  if (pathname.startsWith("/event-forms/") && pathname.endsWith("/edit")) return "신청서 편집";
  if (pathname.startsWith("/event-forms/") && pathname.endsWith("/results")) return "신청 결과";
  if (pathname === "/termination/new") return "종결확인서 작성";
  if (pathname === "/handover/new") return "인계·인수서 작성";
  if (pathname === "/healing/quotes") return "마음쉼터 관리";
  if (pathname === "/staff-management") return "전담인력 관리";
  if (pathname === "/waiting-ledger") return "대기자 명단";
  if (pathname === "/kpi") return "성과관리";
  return "작업공간";
};

const sameWorkspaceLocation = (first: Location | undefined, second: Location | undefined) => (
  !!first && !!second && first.pathname === second.pathname && first.search === second.search && first.hash === second.hash
);

const getWorkspaceWindowUrl = (target: Pick<Location, "pathname" | "search" | "hash">) => {
  const route = `${target.pathname}${target.search}${target.hash}`;
  // GitHub Pages는 HashRouter로 제공되므로 라우트를 실제 파일 경로가 아닌
  // 현재 앱의 해시 뒤에 붙여야 새창에서도 매칭 프로그램이 로드된다.
  if (import.meta.env.VITE_ROUTER_MODE !== "browser") {
    const appPath = window.location.pathname.endsWith("/") ? window.location.pathname : `${window.location.pathname}/`;
    return `${window.location.origin}${appPath}#${route}`;
  }
  const basePath = String(import.meta.env.BASE_URL || "/").replace(/\/$/, "");
  return `${window.location.origin}${basePath}${route}` || "/";
};

const Layout = ({ renderWorkspace }: LayoutProps) => {
  const { logout, role, user } = useAuth();
  const { data: usersRaw, loading: usersLoading, error: usersError } = useCollection<ServiceUser>(USERS_COLLECTION);
  const { data: workersRaw, loading: workersLoading, error: workersError } = useCollection<Worker>(WORKERS_COLLECTION);
  const { data: matchingRaw, loading: matchingLoading, error: matchingError } = useCollection<MatchingHistoryRecord>(MATCHING_HISTORY_COLLECTION);
  const { data: handoversRaw, loading: handoversLoading, error: handoversError } = useCollection<HandoverDocument>(HANDOVERS_COLLECTION);
  const { data: terminationsRaw, loading: terminationsLoading, error: terminationsError } = useCollection<TerminationDocument>(TERMINATIONS_COLLECTION);
  const users = usersRaw || [];
  const workers = workersRaw || [];
  const matchingRecords = matchingRaw || [];
  const handovers = handoversRaw || [];
  const terminations = terminationsRaw || [];
  const incompleteLoading = usersLoading || workersLoading || matchingLoading || handoversLoading || terminationsLoading;
  const incompleteError = usersError || workersError || matchingError || handoversError || terminationsError;
  const incompleteDocuments = useMemo<IncompleteDocument[]>(() => {
    const items: IncompleteDocument[] = [];
    for (const record of matchingRecords) {
      const needsHandover = record.type === "해제" || record.reason === "인계" || record.reason === "교체" || Boolean(record.endDate);
      if (!needsHandover || !record.userId) continue;
      const found = handovers.some((item) => item.userId === record.userId && (
        (!!record.id && item.sourceMatchingHistoryId === record.id) ||
        (!!record.workerId && (item.prevWorkerId === record.workerId || item.nextWorkerId === record.workerId) &&
          (!record.endDate || item.handoverDate === record.endDate || item.takeoverDate === record.endDate || item.handoverDate === record.date || item.takeoverDate === record.date))
      ));
      if (found) continue;
      const person = users.find((item) => item.id === record.userId);
      const date = record.endDate || record.date || "날짜 미등록";
      items.push({
        id: `handover-${record.id || `${record.userId}-${record.workerId}-${date}`}`,
        type: "인계인수서",
        detail: `${person?.name || record.userName || "이용자 미상"} · ${date}`,
        to: `/handovers?${new URLSearchParams({ userId: record.userId, oldWorkerId: record.workerId || "", matchId: record.id || "", historyOnly: "1", endDate: date }).toString()}`,
      });
    }
    for (const item of handovers.filter((doc) => doc.handoverKind === "staff_intake" && doc.staffStage === "pending")) {
      items.push({
        id: `staff-pending-${item.id || `${item.userId}-${item.handoverDate}`}`,
        type: "후임 인계 대기",
        detail: `${item.userName || users.find((person) => person.id === item.userId)?.name || "이용자 미상"} · 전담인력 인수 후 후임 연결 필요`,
        to: `/handovers?${new URLSearchParams({ userId: item.userId || "" }).toString()}`,
      });
    }
    for (const person of users.filter((item) => item.contractStatus === "계약해지")) {
      const date = String(person.resignationDate || "").slice(0, 10);
      const hasDocument = terminations.some((item) => item.userId === person.id && (!date || String(item.date || "").slice(0, 10) === date));
      if (hasDocument) continue;
      items.push({
        id: `termination-${person.id}-${date || "undated"}`,
        type: "종결확인서",
        detail: `${person.name || "이용자 미상"}${date ? ` · ${date}` : " · 종결일 확인 필요"}`,
        to: `/terminations?${new URLSearchParams({ userId: person.id || "", ...(date ? { endDate: date } : {}) }).toString()}`,
      });
    }
    return items;
  }, [handovers, matchingRecords, terminations, users]);
  const temporaryDrafts = useMemo<IncompleteDocument[]>(() => [
    ...users.filter((item) => item.contractStatus === "작성중" || Boolean(item.pendingHandover)).map((item) => ({
      id: `user-draft-${item.id}`,
      type: item.pendingHandover ? "인계 대기" : "이용자 임시저장",
      detail: `${item.name || "이름 미입력"}${item.phone ? ` · ${item.phone}` : " · 연락처 미입력"}${item.pendingHandover ? " · 후임 등록/인계인수서 작성 필요" : ""}`,
      to: `/users?${new URLSearchParams({ draftId: item.id || "" }).toString()}`,
    })),
    ...workers.filter((item) => item.contractStatus === "작성중").map((item) => ({
      id: `worker-draft-${item.id}`,
      type: "지원사 임시저장",
      detail: `${item.name || "이름 미입력"}${item.phone ? ` · ${item.phone}` : " · 연락처 미입력"}`,
      to: `/workers?${new URLSearchParams({ draftId: item.id || "" }).toString()}`,
    })),
  ], [users, workers]);
  const [appTheme, setAppTheme] = useState<AppThemeId>(() => readAppTheme(user?.uid));
  const canAccessKpiMenu = role === "admin" || role === "social_worker";
  const visibleNavGroups = navGroups.map((group) => ({ ...group, items: [...group.items] }));
  if (role === "admin") {
    visibleNavGroups.find((group) => group.id === "management")?.items.push({ path: "/staff-management", label: "전담인력 관리", icon: "🧑‍💼" });
  }
  if (canAccessKpiMenu && KPI_APP_URL) {
    visibleNavGroups.find((group) => group.id === "features")?.items.push({ path: "/kpi", label: "2027 성과관리(KPI)", icon: "📈", href: KPI_APP_URL });
  }
  const visibleNavItems = flattenNavGroups(visibleNavGroups);
  const location = useLocation();
  const navigate = useNavigate();
  const [tabs, setTabs] = useState<WorkspaceTab[]>([{ id: 1, location, history: [location], historyIndex: 0 }]);
  const [activeTabId, setActiveTabId] = useState(1);
  const [nextTabId, setNextTabId] = useState(2);
  const [draggedTabId, setDraggedTabId] = useState<number | null>(null);
  const [tabLimitMessage, setTabLimitMessage] = useState("");
  const pendingWorkspaceLocation = useRef<Location | null>(null);
  const mobileNav = useRef<HTMLElement | null>(null);
  const touchStart = useRef<SwipePoint | null>(null);
  const [swipeDirection, setSwipeDirection] = useState<"left" | "right" | null>(null);
  const [openGroup, setOpenGroup] = useState<string | null>(null);

  useEffect(() => {
    if (pendingWorkspaceLocation.current && !sameWorkspaceLocation(pendingWorkspaceLocation.current, location)) return;
    pendingWorkspaceLocation.current = null;
    setTabs((current) => current.map((tab) => {
      if (tab.id !== activeTabId) return tab;
      const currentEntry = tab.history[tab.historyIndex];
      if (sameWorkspaceLocation(currentEntry, location)) return { ...tab, location };
      const existingIndex = tab.history.findIndex((entry) => sameWorkspaceLocation(entry, location));
      if (existingIndex >= 0) return { ...tab, location, historyIndex: existingIndex };
      const nextHistory = [...tab.history.slice(0, tab.historyIndex + 1), location];
      return { ...tab, location, history: nextHistory, historyIndex: nextHistory.length - 1 };
    }));
  }, [activeTabId, location]);

  const openWorkspaceAt = (target: Pick<Location, "pathname" | "search" | "hash">) => {
    if (tabs.length >= 20) {
      setTabLimitMessage("작업공간은 최대 20개까지 열 수 있습니다. 사용하지 않는 탭을 닫아 주세요.");
      window.setTimeout(() => setTabLimitMessage(""), 3500);
      return;
    }
    const id = nextTabId;
    const newLocation = { ...location, pathname: target.pathname, search: target.search, hash: target.hash, state: null, key: `workspace-${id}` };
    setNextTabId((current) => current + 1);
    setTabs((current) => [...current, { id, location: newLocation, history: [newLocation], historyIndex: 0 }]);
    setActiveTabId(id);
    pendingWorkspaceLocation.current = newLocation;
    navigate(`${newLocation.pathname}${newLocation.search}`);
  };

  const openWorkspace = () => openWorkspaceAt({ pathname: "/", search: "", hash: "" });

  useEffect(() => {
    const openRequestedWorkspace = (event: Event) => {
      const request = (event as CustomEvent<WorkspaceOpenRequest>).detail;
      if (!request?.pathname?.startsWith("/")) return;
      if (tabs.length >= 20) {
        setTabLimitMessage("작업공간은 최대 20개까지 열 수 있습니다. 사용하지 않는 탭을 닫아 주세요.");
        window.setTimeout(() => setTabLimitMessage(""), 3500);
        return;
      }
      const id = nextTabId;
      const params = new URLSearchParams(request.search || "");
      if (request.returnToCurrent) params.set("handoverReturnTab", String(activeTabId));
      const search = params.toString() ? `?${params.toString()}` : "";
      const newLocation = { ...location, pathname: request.pathname, search, hash: "", state: null, key: `workspace-${id}` };
      setNextTabId((current) => current + 1);
      setTabs((current) => [...current, { id, location: newLocation, history: [newLocation], historyIndex: 0 }]);
      setActiveTabId(id);
      pendingWorkspaceLocation.current = newLocation;
      navigate(`${request.pathname}${search}`);
    };
    window.addEventListener("dong100:open-workspace", openRequestedWorkspace);
    return () => window.removeEventListener("dong100:open-workspace", openRequestedWorkspace);
  }, [activeTabId, location, navigate, nextTabId, tabs.length]);

  useEffect(() => {
    const selectRequestedWorkspace = (event: Event) => {
      const tabId = Number((event as CustomEvent<{ tabId?: number }>).detail?.tabId);
      if (!Number.isFinite(tabId)) return;
      const target = tabs.find((tab) => tab.id === tabId);
      if (!target) return;
      setActiveTabId(target.id);
      pendingWorkspaceLocation.current = target.location;
      navigate(`${target.location.pathname}${target.location.search}${target.location.hash}`, { state: target.location.state });
    };
    window.addEventListener("dong100:select-workspace", selectRequestedWorkspace);
    return () => window.removeEventListener("dong100:select-workspace", selectRequestedWorkspace);
  }, [navigate, tabs]);

  const selectWorkspace = (tab: WorkspaceTab) => {
    setTabLimitMessage("");
    setActiveTabId(tab.id);
    pendingWorkspaceLocation.current = tab.location;
    if (tab.location.pathname !== location.pathname || tab.location.search !== location.search || tab.location.hash !== location.hash) {
      navigate(`${tab.location.pathname}${tab.location.search}${tab.location.hash}`, { state: tab.location.state });
    }
  };

  const moveWorkspaceHistory = (offset: -1 | 1) => {
    const activeTab = tabs.find((tab) => tab.id === activeTabId);
    if (!activeTab) return;
    const nextIndex = activeTab.historyIndex + offset;
    const target = activeTab.history[nextIndex];
    if (!target) return;
    pendingWorkspaceLocation.current = target;
    setTabs((current) => current.map((tab) => tab.id === activeTabId
      ? { ...tab, location: target, historyIndex: nextIndex }
      : tab));
    navigate(`${target.pathname}${target.search}${target.hash}`, { state: target.state });
  };

  const openWorkspaceInNewWindow = (event: React.MouseEvent, tab: WorkspaceTab) => {
    event.stopPropagation();
    window.open(getWorkspaceWindowUrl(tab.location), "_blank", "noopener,noreferrer");
  };

  const openNavItemInNewWindow = (event: React.MouseEvent, item: NavItem) => {
    event.stopPropagation();
    if (item.href) {
      window.open(item.href, "_blank", "noopener,noreferrer");
      return;
    }
    openWorkspaceAt({ pathname: item.path, search: "", hash: "" });
  };

  const handleTabDragStart = (event: React.DragEvent<HTMLButtonElement>, tabId: number) => {
    setDraggedTabId(tabId);
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", String(tabId));
  };

  const handleTabDrop = (event: React.DragEvent<HTMLButtonElement>, targetTabId: number) => {
    event.preventDefault();
    const sourceTabId = Number(event.dataTransfer.getData("text/plain")) || draggedTabId;
    if (!sourceTabId || sourceTabId === targetTabId) {
      setDraggedTabId(null);
      return;
    }
    setTabs((current) => {
      const sourceIndex = current.findIndex((tab) => tab.id === sourceTabId);
      const targetIndex = current.findIndex((tab) => tab.id === targetTabId);
      if (sourceIndex < 0 || targetIndex < 0) return current;
      const reordered = [...current];
      const [moved] = reordered.splice(sourceIndex, 1);
      reordered.splice(targetIndex, 0, moved);
      return reordered;
    });
    setDraggedTabId(null);
  };

  const closeWorkspace = (event: React.MouseEvent, tabId: number) => {
    event.stopPropagation();
    if (tabs.length === 1) {
      navigate("/");
      const homeLocation = { ...location, pathname: "/", search: "", hash: "", state: null };
      pendingWorkspaceLocation.current = homeLocation;
      setTabs([{ id: tabId, location: homeLocation, history: [homeLocation], historyIndex: 0 }]);
      return;
    }
    const closingIndex = tabs.findIndex((tab) => tab.id === tabId);
    const remaining = tabs.filter((tab) => tab.id !== tabId);
    setTabs(remaining);
    if (tabId === activeTabId) {
      const next = remaining[Math.min(closingIndex, remaining.length - 1)];
      setActiveTabId(next.id);
      pendingWorkspaceLocation.current = next.location;
      navigate(`${next.location.pathname}${next.location.search}${next.location.hash}`, { state: next.location.state });
    }
  };

  useEffect(() => {
    setSwipeDirection(null);
    setOpenGroup(null);
    mobileNav.current?.querySelector('[aria-current="page"]')?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [location.pathname]);

  useEffect(() => {
    setAppTheme(readAppTheme(user?.uid));
  }, [user?.uid]);

  const handleTouchStart = (event: React.TouchEvent<HTMLElement>) => {
    touchStart.current = null;
    if (window.innerWidth >= 768 || event.touches.length !== 1 || shouldIgnoreSwipeTarget(event.target)) return;
    const touch = event.touches[0];
    touchStart.current = { x: touch.clientX, y: touch.clientY, at: Date.now() };
  };

  const handleTouchEnd = (event: React.TouchEvent<HTMLElement>) => {
    const start = touchStart.current;
    touchStart.current = null;
    if (!start || event.changedTouches.length !== 1) return;
    const touch = event.changedTouches[0];
    const direction = getSwipeDirection(start, { x: touch.clientX, y: touch.clientY, at: Date.now() });
    if (!direction) return;
    const nextPath = getAdjacentPath(visibleNavItems.filter((item) => !item.href).map((item) => item.path), location.pathname, direction);
    if (!nextPath) return;
    setSwipeDirection(direction);
    window.setTimeout(() => navigate(nextPath), 120);
  };

  const renderNavLink = (item: NavItem, mobile = false) => {
    const isActive = location.pathname === item.path;
    const linkClassName = cn(
      "relative",
      mobile
        ? "inline-flex shrink-0 items-center gap-1.5 px-3 py-3 pr-8 text-sm font-semibold transition-colors"
        : "flex items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-2 pr-8 text-sm font-medium transition-all",
      isActive
        ? mobile
          ? "text-primary after:absolute after:bottom-0 after:left-3 after:right-3 after:h-0.5 after:rounded-full after:bg-primary"
          : "border-primary/20 bg-primary/10 text-primary shadow-sm"
        : mobile
          ? "text-muted-foreground hover:text-foreground"
          : "border-transparent text-muted-foreground hover:border-border hover:bg-muted hover:text-foreground"
    );
    const content = <><span>{item.icon}</span><span>{item.label}</span></>;
    return <div key={item.path} className="relative inline-flex shrink-0 items-center">
      {item.href ? (
        <a href={item.href} onClick={() => setOpenGroup(null)} className={linkClassName} rel="noopener noreferrer" referrerPolicy="no-referrer" aria-label={`${item.label} 외부 서비스 열기`}>{content}</a>
      ) : (
        <Link to={item.path} onClick={() => setOpenGroup(null)} className={linkClassName} aria-current={isActive ? "page" : undefined} onPointerEnter={() => preloadPath(item.path)} onFocus={() => preloadPath(item.path)}>{content}</Link>
      )}
      <button type="button" onClick={(event) => openNavItemInNewWindow(event, item)} aria-label={`${item.label} 새 창으로 열기`} title="새 창으로 열기" className="absolute right-1 inline-flex h-6 w-6 items-center justify-center rounded text-xs text-muted-foreground hover:bg-muted hover:text-foreground">↗</button>
    </div>;
  };

  const renderNavGroup = (group: NavGroup, mobile = false) => {
    const isActive = group.items.some((item) => item.path === location.pathname);
    if (mobile && openGroup === group.id) {
      return <div key={group.id} className="flex min-w-max items-center gap-1 px-2">
        <button type="button" className="mr-1 inline-flex shrink-0 items-center gap-1 rounded-full border border-primary/20 bg-primary/10 px-3 py-2 text-sm font-semibold text-primary" onClick={() => setOpenGroup(null)}>← {group.label}</button>
        {group.items.map((item) => renderNavLink(item, true))}
      </div>;
    }
    return <div key={group.id} className={cn("relative", mobile && "shrink-0")}>
      <button type="button" aria-expanded={openGroup === group.id} onClick={() => setOpenGroup((current) => current === group.id ? null : group.id)} className={cn(
        mobile ? "inline-flex shrink-0 items-center gap-1.5 px-3 py-3 text-sm font-semibold transition-colors" : "flex items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-2 text-sm font-medium transition-all",
        isActive || openGroup === group.id
          ? mobile ? "text-primary" : "border-primary/20 bg-primary/10 text-primary shadow-sm"
          : mobile ? "text-muted-foreground hover:text-foreground" : "border-transparent text-muted-foreground hover:border-border hover:bg-muted hover:text-foreground"
      )}><span>{group.icon}</span><span>{group.label}</span><span className="text-xs">{openGroup === group.id ? "▲" : "▼"}</span></button>
      {!mobile && openGroup === group.id && <div className="absolute left-0 top-full z-50 mt-2 min-w-[220px] rounded-xl border bg-card p-2 shadow-lg">{group.items.map((item) => renderNavLink(item))}</div>}
    </div>;
  };

  return (
    <div className={cn("app-layout h-[100dvh] min-w-0 flex flex-col overflow-hidden bg-background", `app-theme-${appTheme}`)}>
      <div className="z-40 shrink-0 bg-background">
      <header className="border-b border-border/60 bg-card/95 backdrop-blur supports-[backdrop-filter]:bg-card/80">
        <div className="mx-auto flex w-full max-w-7xl flex-col gap-2 px-4 py-3 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <img src={dongbaekLogo} alt="동백" className="h-7 w-auto max-w-[100px] shrink-0 object-contain sm:h-8 sm:max-w-[140px]" />
              <p className="truncate text-sm font-semibold text-foreground sm:text-base">동백 활동지원센터</p>
            </div>

            <nav className="hidden basis-full flex-wrap items-center gap-2 xl:order-3 xl:flex">
              {visibleNavGroups.map((group) => renderNavGroup(group))}
            </nav>

            <div className="ml-auto flex shrink-0 items-center gap-2">
            <Popover>
              <PopoverTrigger asChild>
                <Button type="button" variant="outline" size="sm" className="h-8 gap-1.5 rounded-full px-2.5 text-xs sm:px-3 sm:text-sm" aria-label={`미완료 서류 ${incompleteLoading ? "확인 중" : incompleteError ? "확인 불가" : `${incompleteDocuments.length}건`}`}>
                  <span><span className="sm:hidden">미비 서류</span><span className="hidden sm:inline">미완료 서류</span></span>
                  <span className={cn("min-w-5 rounded-full px-1.5 py-0.5 text-center text-[11px] font-bold", incompleteDocuments.length ? "bg-destructive text-destructive-foreground" : "bg-muted text-muted-foreground")}>{incompleteLoading ? "…" : incompleteError ? "!" : incompleteDocuments.length}</span>
                </Button>
              </PopoverTrigger>
              <PopoverContent align="end" className="w-[min(23rem,calc(100vw-1.5rem))] p-0">
                <div className="border-b px-4 py-3"><p className="font-semibold">작성 확인이 필요한 서류</p><p className="mt-1 text-xs text-muted-foreground">건을 누르면 해당 작성 화면으로 이동합니다.</p></div>
                {incompleteLoading ? <p className="p-4 text-sm text-muted-foreground">서류 상태를 확인하고 있습니다.</p> : incompleteError ? <p className="p-4 text-sm text-destructive">서류 상태를 불러오지 못했습니다.</p> : incompleteDocuments.length === 0 ? <p className="p-4 text-sm text-muted-foreground">현재 확인할 미완료 서류가 없습니다.</p> : <div className="max-h-[min(60vh,24rem)] overflow-y-auto p-2">
                  {incompleteDocuments.map((item) => <button key={item.id} type="button" className="flex w-full items-start gap-3 rounded-md px-3 py-2 text-left hover:bg-muted" onClick={() => navigate(item.to)}><span className="mt-0.5 shrink-0 rounded bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary">{item.type}</span><span className="text-sm leading-5">{item.detail}</span></button>)}
                </div>}
              </PopoverContent>
            </Popover>
            <Popover>
              <PopoverTrigger asChild>
                <Button type="button" variant="outline" size="sm" className="h-8 gap-1.5 rounded-full px-2.5 text-xs sm:px-3 sm:text-sm" aria-label={`임시저장 서류 ${temporaryDrafts.length}건`}>
                  <span><span className="sm:hidden">임시저장</span><span className="hidden sm:inline">임시저장 서류</span></span>
                  <span className={cn("min-w-5 rounded-full px-1.5 py-0.5 text-center text-[11px] font-bold", temporaryDrafts.length ? "bg-amber-500 text-white" : "bg-muted text-muted-foreground")}>{temporaryDrafts.length}</span>
                </Button>
              </PopoverTrigger>
              <PopoverContent align="end" className="w-[min(23rem,calc(100vw-1.5rem))] p-0">
                <div className="border-b px-4 py-3"><p className="font-semibold">임시저장 서류</p><p className="mt-1 text-xs text-muted-foreground">항목을 누르면 이어서 작성할 수 있습니다.</p></div>
                {temporaryDrafts.length === 0 ? <p className="p-4 text-sm text-muted-foreground">현재 임시저장된 서류가 없습니다.</p> : <div className="max-h-[min(60vh,24rem)] overflow-y-auto p-2">
                  {temporaryDrafts.map((item) => <button key={item.id} type="button" className="flex w-full items-start gap-3 rounded-md px-3 py-2 text-left hover:bg-muted" onClick={() => navigate(item.to)}><span className="mt-0.5 shrink-0 rounded bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800">{item.type}</span><span className="text-sm leading-5">{item.detail}</span></button>)}
                </div>}
              </PopoverContent>
            </Popover>
            <AppThemePicker accountId={user?.uid} theme={appTheme} onThemeChange={setAppTheme} />
            <InstallAppButton />
            <Button
              variant="ghost"
              size="sm"
              className="shrink-0 rounded-full text-xs text-muted-foreground hover:text-foreground sm:text-sm"
              onClick={logout}
            >
              🚪 로그아웃
            </Button>
            </div>
          </div>
        </div>

        <nav ref={mobileNav} className="xl:hidden border-t border-border/50 overflow-x-auto [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" aria-label="모바일 주요 메뉴">
          <div className="flex min-w-max px-2">
            {openGroup ? visibleNavGroups.map((group) => group.id === openGroup ? renderNavGroup(group, true) : null) : visibleNavGroups.map((group) => renderNavGroup(group, true))}
          </div>
        </nav>
      </header>

      <div className="border-b bg-muted/40 px-3 sm:px-6" role="tablist" aria-label="작업공간">
        <div className="mx-auto flex max-w-7xl items-end gap-1 overflow-x-auto pt-2">
          {(() => {
            const activeTab = tabs.find((tab) => tab.id === activeTabId);
            return <div className="mb-1 flex shrink-0 items-center gap-1 border-r pr-2">
              <button type="button" onClick={() => moveWorkspaceHistory(-1)} disabled={!activeTab || activeTab.historyIndex <= 0} aria-label="직전 화면으로 이동" title="직전 화면" className="inline-flex h-8 w-8 items-center justify-center rounded-md border bg-background text-sm text-muted-foreground hover:text-foreground disabled:cursor-not-allowed disabled:opacity-40">←</button>
              <button type="button" onClick={() => moveWorkspaceHistory(1)} disabled={!activeTab || activeTab.historyIndex >= activeTab.history.length - 1} aria-label="다음 화면으로 이동" title="다음 화면" className="inline-flex h-8 w-8 items-center justify-center rounded-md border bg-background text-sm text-muted-foreground hover:text-foreground disabled:cursor-not-allowed disabled:opacity-40">→</button>
            </div>;
          })()}
          {tabs.map((tab, index) => {
            const active = tab.id === activeTabId;
            return <button key={tab.id} type="button" role="tab" aria-selected={active} draggable onDragStart={(event) => handleTabDragStart(event, tab.id)} onDragOver={(event) => event.preventDefault()} onDrop={(event) => handleTabDrop(event, tab.id)} onDragEnd={() => setDraggedTabId(null)} onClick={() => selectWorkspace(tab)} title="드래그하여 작업 탭 순서 변경" className={cn("group inline-flex max-w-[220px] min-w-[132px] items-center gap-2 rounded-t-lg border border-b-0 px-3 py-2 text-sm", active ? "bg-background font-semibold text-foreground" : "bg-muted/60 text-muted-foreground hover:bg-background/70", draggedTabId === tab.id && "opacity-50")}>
              <span className="truncate">{routeLabel(tab.location.pathname) || `작업공간 ${index + 1}`}</span>
              <span role="button" aria-label={`${routeLabel(tab.location.pathname)} 새 창으로 열기`} onClick={(event) => openWorkspaceInNewWindow(event, tab)} className="rounded px-1 text-muted-foreground hover:bg-muted hover:text-foreground" title="새 창으로 열기">↗</span>
              <span role="button" aria-label={`${routeLabel(tab.location.pathname)} 탭 닫기`} onClick={(event) => closeWorkspace(event, tab.id)} className="ml-auto rounded px-1 text-muted-foreground hover:bg-muted hover:text-foreground">×</span>
            </button>;
          })}
          <button type="button" onClick={openWorkspace} disabled={tabs.length >= 20} aria-label="새 작업공간 열기" title={tabs.length >= 20 ? "작업공간은 최대 20개까지 열 수 있습니다" : "새 작업공간 열기"} className="mb-1 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border bg-background text-lg text-muted-foreground hover:text-foreground disabled:cursor-not-allowed disabled:opacity-40">+</button>
          <span className="mb-2 ml-auto shrink-0 text-xs text-muted-foreground">{tabs.length}/20</span>
        </div>
        {tabLimitMessage && <p role="status" className="mx-auto max-w-7xl pb-2 text-xs text-destructive">{tabLimitMessage}</p>}
      </div>
      </div>

      <main className="app-main min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain" onTouchStart={handleTouchStart} onTouchEnd={handleTouchEnd} onTouchCancel={() => { touchStart.current = null; }}>
        {tabs.map((tab) => <div key={tab.id} hidden={tab.id !== activeTabId} aria-hidden={tab.id !== activeTabId} className={cn("min-w-0 px-3 py-4 sm:p-4 md:p-6 mx-auto", ["/users", "/workers"].includes(tab.location.pathname) ? "max-w-none" : "max-w-7xl", !["/users", "/workers", "/matching"].includes(tab.location.pathname) && tab.id === activeTabId && "animate-fade-in transition-all duration-150", !["/users", "/workers", "/matching"].includes(tab.location.pathname) && tab.id === activeTabId && swipeDirection === "left" && "-translate-x-4 opacity-60", !["/users", "/workers", "/matching"].includes(tab.location.pathname) && tab.id === activeTabId && swipeDirection === "right" && "translate-x-4 opacity-60")}>{renderWorkspace(tab.location)}</div>)}
      </main>
    </div>
  );
};

export default Layout;



