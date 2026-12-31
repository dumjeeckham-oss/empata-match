import { lazy, Suspense, type ComponentType } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, HashRouter, Navigate, Route, Routes, type Location } from "react-router-dom";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useAuth } from "@/hooks/useAuth";
import ErrorBoundary from "@/components/ErrorBoundary";
import { AccessRequired } from "@/components/AccessRequired";

const lazyWithRetry = <T extends ComponentType<unknown>>(factory: () => Promise<{ default: T }>) => lazy(async () => {
  try {
    return await factory();
  } catch (error) {
    const reloadKey = "dynamic-import-reload-attempted";
    if (!window.sessionStorage.getItem(reloadKey)) {
      window.sessionStorage.setItem(reloadKey, "1");
      window.location.reload();
      await new Promise<never>(() => undefined);
    }
    window.sessionStorage.removeItem(reloadKey);
    throw error;
  }
});

const Layout = lazyWithRetry(() => import("@/components/Layout"));
const Login = lazyWithRetry(() => import("@/pages/Login"));
const Dashboard = lazyWithRetry(() => import("@/pages/Dashboard"));
const WorkBoard = lazyWithRetry(() => import("@/pages/WorkBoard"));
const UserManagement = lazyWithRetry(() => import("@/pages/UserManagement"));
const WorkerManagement = lazyWithRetry(() => import("@/pages/WorkerManagement"));
const AttendanceManagement = lazyWithRetry(() => import("@/pages/AttendanceManagementWithRates"));
const AttendanceSecurityCheck = lazyWithRetry(() => import("@/pages/AttendanceWorkerSecurityCheck"));
const Matching = lazyWithRetry(() => import("@/pages/Matching"));
const Counseling = lazyWithRetry(() => import("@/pages/Counseling"));
const Terminations = lazyWithRetry(() => import("@/pages/Terminations"));
const Handovers = lazyWithRetry(() => import("@/pages/Handovers"));
const Manual = lazyWithRetry(() => import("@/pages/Manual"));
const WaitingLedger = lazyWithRetry(() => import("@/pages/WaitingLedger"));
const SalaryChanges = lazyWithRetry(() => import("@/pages/SalaryChanges"));
const NewUserReinfo = lazyWithRetry(() => import("@/pages/NewUserReinfo"));
const NotFound = lazyWithRetry(() => import("@/pages/NotFound"));
const EventForms = lazyWithRetry(() => import("@/pages/EventForms"));
const EventFormEditor = lazyWithRetry(() => import("@/pages/EventFormEditor"));
const EventFormResults = lazyWithRetry(() => import("@/pages/EventFormResults"));
const PublicEventForm = lazyWithRetry(() => import("@/pages/PublicEventForm"));
const Kpi = lazyWithRetry(() => import("@/pages/Kpi"));
const CaseManagementScale = lazyWithRetry(() => import("@/pages/CaseManagementScale"));
const SubstituteSearch = lazyWithRetry(() => import("@/pages/SubstituteSearch"));
const Healing = lazyWithRetry(() => import("@/pages/Healing"));
const QuoteAdmin = lazyWithRetry(() => import("@/pages/QuoteAdmin"));
const StaffManagement = lazyWithRetry(() => import("@/pages/StaffManagement"));

const queryClient = new QueryClient();

const PageFallback = () => (
  <div className="min-h-screen flex items-center justify-center bg-muted">
    <div className="text-center">
      <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto mb-4" />
      <p className="text-muted-foreground">화면을 불러오는 중...</p>
    </div>
  </div>
);

const AuthenticatedApp = () => {
  const { user, role, loading, logout } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-muted">
        <div className="text-center">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto mb-4"></div>
          <p className="text-muted-foreground">로딩중...</p>
        </div>
      </div>
    );
  }

  if (!user) return <Login />;
  if (!role) return <AccessRequired user={user} logout={logout} />;

  const renderWorkspace = (workspaceLocation: Location) => (
        <ErrorBoundary>
          <Routes location={workspaceLocation}>
            <Route path="/" element={<ErrorBoundary><Dashboard /></ErrorBoundary>} />
            <Route path="/login" element={<Navigate to="/" replace />} />
            <Route path="/work-board" element={<ErrorBoundary><WorkBoard /></ErrorBoundary>} />
            <Route path="/users" element={<ErrorBoundary><UserManagement /></ErrorBoundary>} />
            <Route path="/workers" element={<ErrorBoundary><WorkerManagement /></ErrorBoundary>} />
            <Route path="/attendance-management" element={<ErrorBoundary><AttendanceManagement /></ErrorBoundary>} />
            <Route path="/attendance-security-check" element={<ErrorBoundary><AttendanceSecurityCheck /></ErrorBoundary>} />
            <Route path="/staff-management" element={<ErrorBoundary><StaffManagement /></ErrorBoundary>} />
            <Route path="/matching" element={<ErrorBoundary><Matching /></ErrorBoundary>} />
            <Route path="/substitute-search" element={<ErrorBoundary><SubstituteSearch /></ErrorBoundary>} />
            <Route path="/counseling" element={<ErrorBoundary><Counseling /></ErrorBoundary>} />
            <Route path="/terminations" element={<ErrorBoundary><Terminations /></ErrorBoundary>} />
            <Route path="/handovers" element={<ErrorBoundary><Handovers /></ErrorBoundary>} />
            <Route path="/termination/new" element={<ErrorBoundary><Terminations /></ErrorBoundary>} />
            <Route path="/handover/new" element={<ErrorBoundary><Handovers /></ErrorBoundary>} />
            <Route path="/manual" element={<ErrorBoundary><Manual /></ErrorBoundary>} />
            <Route path="/waiting-ledger" element={<ErrorBoundary><WaitingLedger /></ErrorBoundary>} />
            <Route path="/salary-changes" element={<ErrorBoundary><SalaryChanges /></ErrorBoundary>} />
            <Route path="/new-user-reinfo" element={<ErrorBoundary><NewUserReinfo /></ErrorBoundary>} />
            <Route path="/event-forms" element={<ErrorBoundary><EventForms /></ErrorBoundary>} />
            <Route path="/event-forms/:formId/edit" element={<ErrorBoundary><EventFormEditor /></ErrorBoundary>} />
            <Route path="/event-forms/:formId/results" element={<ErrorBoundary><EventFormResults /></ErrorBoundary>} />
            <Route path="/kpi" element={<ErrorBoundary><Kpi /></ErrorBoundary>} />
            <Route path="/case-management-scale" element={<ErrorBoundary><CaseManagementScale /></ErrorBoundary>} />
            <Route path="/healing" element={<ErrorBoundary><Healing /></ErrorBoundary>} />
            <Route path="/healing/quotes" element={<ErrorBoundary><QuoteAdmin /></ErrorBoundary>} />
            <Route path="*" element={<NotFound />} />
          </Routes>
        </ErrorBoundary>
  );

  return <Layout renderWorkspace={renderWorkspace} />;
};

const App = () => {
  const Router = import.meta.env.VITE_ROUTER_MODE === "browser" ? BrowserRouter : HashRouter;
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <Toaster />
        <Router>
          <Suspense fallback={<PageFallback />}>
            <Routes>
              <Route path="/forms/:token" element={<PublicEventForm />} />
              <Route path="*" element={<AuthenticatedApp />} />
            </Routes>
          </Suspense>
        </Router>
      </TooltipProvider>
    </QueryClientProvider>
  );
};

export default App;

