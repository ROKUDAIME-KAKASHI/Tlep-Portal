import * as React from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { api, type Term, type User } from "@/lib/api";
import { MotionConfig } from "framer-motion";
import { useTrail } from "@/lib/trail";
import { AppContext, AppShell, PublicPage } from "@/components/AppShell";
import { ToastStack, type ToastItem } from "@/components/ui/toast";
import { LoadingScreen } from "@/components/ui/loading-screen";
import LoginPage from "@/pages/LoginPage";
import PasswordPage from "@/pages/PasswordPage";
import DeptHomePage from "@/pages/DeptHomePage";
import DeptProgrammePage from "@/pages/DeptProgrammePage";
import TlepEditorPage from "@/pages/TlepEditorPage";
import OfficeHomePage from "@/pages/OfficeHomePage";
import OfficeDeptPage from "@/pages/OfficeDeptPage";
import OfficeTlepPage from "@/pages/OfficeTlepPage";
import OfficeCoursesPage from "@/pages/OfficeCoursesPage";
import OfficeLoginsPage from "@/pages/OfficeLoginsPage";
import ReportPage from "@/pages/ReportPage";

export default function App() {
  const [loading, setLoading] = React.useState(true);
  const [shown, setShown] = React.useState(false);      // the first screen stays a moment, so that it does not flicker
  const [user, setUser] = React.useState<User | null>(null);
  const [term, setTerm] = React.useState<Term>({ year: "2026-27", start: 2026, name: "Even semester" });
  const [shortest, setShortest] = React.useState(10);
  const [toasts, setToasts] = React.useState<ToastItem[]>([]);
  const loc = useLocation();
  useTrail();

  const refreshUser = React.useCallback(async () => {
    try {
      const r = await api<{ user: User | null; term: Term; shortest: number }>("/api/me");
      setUser(r.user);
      setTerm(r.term);
      setShortest(r.shortest || 10);
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => { refreshUser(); }, [refreshUser]);
  React.useEffect(() => { const t = window.setTimeout(() => setShown(true), 700); return () => window.clearTimeout(t); }, []);

  const dismiss = React.useCallback((id: string) => setToasts((p) => p.filter((x) => x.id !== id)), []);
  const toast = React.useCallback((text: string, kind: ToastItem["kind"] = "info", onClick?: () => void) => {
    const id = `${Date.now()}-${Math.random()}`;
    setToasts((p) => [...p.slice(-3), { id, text, kind, onClick }]);
    window.setTimeout(() => dismiss(id), 5200);
  }, [dismiss]);

  if (loading || !shown) {
    return <LoadingScreen />;
  }

  const homePath = !user ? "/login" : user.must_change ? "/password" : user.role === "office" ? "/office" : "/department";

  return (
    <MotionConfig reducedMotion="user">
    <AppContext.Provider value={{ user, term, shortest, refreshUser, toast }}>
        <Routes location={loc} key={loc.pathname}>
          <Route path="/login" element={user ? <Navigate to={homePath} replace /> : <LoginPage />} />
          <Route path="/password" element={!user ? <Navigate to="/login" replace /> : <AppShell><PasswordPage /></AppShell>} />

          {/* Department */}
          <Route path="/department" element={!user ? <Navigate to="/login" replace /> : user.must_change ? <Navigate to="/password" replace /> : user.role !== "department" ? <Navigate to="/office" replace /> : <AppShell><DeptHomePage /></AppShell>} />
          <Route path="/department/programme/:code" element={!user ? <Navigate to="/login" replace /> : <AppShell><DeptProgrammePage /></AppShell>} />
          <Route path="/department/tlep/:id" element={!user ? <Navigate to="/login" replace /> : <AppShell><TlepEditorPage /></AppShell>} />
          <Route path="/department/tlep/:id/report" element={!user ? <Navigate to="/login" replace /> : <AppShell><ReportPage from="department" /></AppShell>} />

          {/* Office */}
          <Route path="/office" element={!user ? <Navigate to="/login" replace /> : user.must_change ? <Navigate to="/password" replace /> : user.role !== "office" ? <Navigate to="/department" replace /> : <AppShell><OfficeHomePage /></AppShell>} />
          <Route path="/office/department/:code" element={!user ? <Navigate to="/login" replace /> : <AppShell><OfficeDeptPage /></AppShell>} />
          <Route path="/office/department/:code/tlep/:id" element={!user ? <Navigate to="/login" replace /> : <AppShell><OfficeTlepPage /></AppShell>} />
          <Route path="/office/department/:code/report" element={!user ? <Navigate to="/login" replace /> : <AppShell><ReportPage from="office" /></AppShell>} />
          <Route path="/office/department/:code/tlep/:id/report" element={!user ? <Navigate to="/login" replace /> : <AppShell><ReportPage from="office" /></AppShell>} />
          {/* a shared report: opens for anyone, with nothing of the portal around it */}
          <Route path="/office/shared/:token" element={<PublicPage><ReportPage from="shared" /></PublicPage>} />
          <Route path="/office/courses" element={!user ? <Navigate to="/login" replace /> : <AppShell><OfficeCoursesPage /></AppShell>} />
          <Route path="/office/logins" element={!user ? <Navigate to="/login" replace /> : <AppShell><OfficeLoginsPage /></AppShell>} />

          <Route path="*" element={<Navigate to={homePath} replace />} />
        </Routes>
      <ToastStack items={toasts} onDismiss={dismiss} />
    </AppContext.Provider>
    </MotionConfig>
  );
}
