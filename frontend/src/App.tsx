import * as React from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { api, clearTabToken, getTabToken, setTabToken, SIGNED_OUT, type Term, type User } from "@/lib/api";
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
import OfficePendingPage from "@/pages/OfficePendingPage";
import OfficeLoginsPage from "@/pages/OfficeLoginsPage";
import ReportPage from "@/pages/ReportPage";

export default function App() {
  const [loading, setLoading] = React.useState(true);
  const [slow, setSlow] = React.useState(false);        // the loading screen comes only when there is something to wait for
  const [user, setUser] = React.useState<User | null>(null);
  const [term, setTerm] = React.useState<Term>({ year: "2026-27", start: 2026, name: "Even semester" });
  const [shortest, setShortest] = React.useState(10);
  const [toasts, setToasts] = React.useState<ToastItem[]>([]);
  const loc = useLocation();
  useTrail();

  const refreshUser = React.useCallback(async () => {
    try {
      const r = await api<{ user: User | null; term: Term; shortest: number; token?: string | null }>("/api/me");
      if (!r.user) clearTabToken();
      else if (!getTabToken() && window.location.pathname !== "/login") setTabToken(r.token);   // this tab stays with this login
      setUser(r.user);
      setTerm(r.term);
      setShortest(r.shortest || 10);
    } catch { /* no connection for a moment: the login stays */
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    const as = window.location.pathname.match(/^\/office\/as\/([^/]+)\/?$/);
    if (!as) { refreshUser(); return; }
    // "Log in as": this new tab becomes the department's; the Office's own tab and login stay as they are
    clearTabToken();
    api<{ token: string }>(`/api/office/as/${as[1]}`, { method: "POST" })
      .then((r) => { setTabToken(r.token); window.location.replace("/department"); })
      .catch(() => window.location.replace("/office/logins"));
  }, [refreshUser]);
  React.useEffect(() => { const t = window.setTimeout(() => setSlow(true), 400); return () => window.clearTimeout(t); }, []);

  const dismiss = React.useCallback((id: string) => setToasts((p) => p.filter((x) => x.id !== id)), []);
  const toast = React.useCallback((text: string, kind: ToastItem["kind"] = "info", onClick?: () => void) => {
    const id = `${Date.now()}-${Math.random()}`;
    setToasts((p) => [...p.slice(-3), { id, text, kind, onClick }]);
    window.setTimeout(() => dismiss(id), 5200);
  }, [dismiss]);

  React.useEffect(() => {
    let last = 0;
    const onLost = (ev: Event) => {
      const now = Date.now();
      if (now - last < 2000) return;
      last = now;
      const msg = (ev as CustomEvent<{ message?: string }>).detail?.message || "Your login changed. Reloading…";
      toast(msg, "error");
      refreshUser();
    };
    window.addEventListener("tlep-auth-lost", onLost);
    return () => window.removeEventListener("tlep-auth-lost", onLost);
  }, [refreshUser, toast]);

  // signed out in one tab: the other tabs of the same login too
  React.useEffect(() => {
    const on = (e: StorageEvent) => {
      if (e.key !== SIGNED_OUT || !user || e.newValue?.split("|")[0] !== user.username) return;
      clearTabToken();
      window.location.assign("/login");
    };
    window.addEventListener("storage", on);
    return () => window.removeEventListener("storage", on);
  }, [user]);

  if (loading) return slow ? <LoadingScreen /> : null;

  const homePath = !user ? "/login" : user.must_change ? "/password" : user.role === "office" ? "/office" : "/department";

  return (
    <MotionConfig reducedMotion="user">
    <AppContext.Provider value={{ user, term, shortest, refreshUser, toast }}>
        <Routes location={loc} key={loc.pathname}>
          <Route path="/login" element={user && getTabToken() ? <Navigate to={homePath} replace /> : <LoginPage />} />
          <Route path="/password" element={!user ? <Navigate to="/login" replace /> : <AppShell><PasswordPage /></AppShell>} />

          {/* Department */}
          <Route path="/department" element={!user ? <Navigate to="/login" replace /> : user.must_change ? <Navigate to="/password" replace /> : user.role !== "department" ? <Navigate to="/office" replace /> : <AppShell><DeptHomePage /></AppShell>} />
          <Route path="/department/programme/:code" element={!user ? <Navigate to="/login" replace /> : user.must_change ? <Navigate to="/password" replace /> : user.role !== "department" ? <Navigate to="/office" replace /> : <AppShell><DeptProgrammePage /></AppShell>} />
          <Route path="/department/tlep/:id" element={!user ? <Navigate to="/login" replace /> : user.must_change ? <Navigate to="/password" replace /> : user.role !== "department" ? <Navigate to="/office" replace /> : <AppShell><TlepEditorPage /></AppShell>} />
          <Route path="/department/tlep/:id/report" element={!user ? <Navigate to="/login" replace /> : user.must_change ? <Navigate to="/password" replace /> : user.role !== "department" ? <Navigate to="/office" replace /> : <AppShell><ReportPage from="department" /></AppShell>} />

          {/* Office */}
          <Route path="/office" element={!user ? <Navigate to="/login" replace /> : user.must_change ? <Navigate to="/password" replace /> : user.role !== "office" ? <Navigate to="/department" replace /> : <AppShell><OfficeHomePage /></AppShell>} />
          <Route path="/office/department/:code" element={!user ? <Navigate to="/login" replace /> : user.must_change ? <Navigate to="/password" replace /> : user.role !== "office" ? <Navigate to="/department" replace /> : <AppShell><OfficeDeptPage /></AppShell>} />
          <Route path="/office/department/:code/tlep/:id" element={!user ? <Navigate to="/login" replace /> : user.must_change ? <Navigate to="/password" replace /> : user.role !== "office" ? <Navigate to="/department" replace /> : <AppShell><OfficeTlepPage /></AppShell>} />
          <Route path="/office/department/:code/report" element={!user ? <Navigate to="/login" replace /> : user.must_change ? <Navigate to="/password" replace /> : user.role !== "office" ? <Navigate to="/department" replace /> : <AppShell><ReportPage from="office" /></AppShell>} />
          <Route path="/office/department/:code/tlep/:id/report" element={!user ? <Navigate to="/login" replace /> : user.must_change ? <Navigate to="/password" replace /> : user.role !== "office" ? <Navigate to="/department" replace /> : <AppShell><ReportPage from="office" /></AppShell>} />
          {/* a shared report: opens for anyone, with nothing of the portal around it */}
          <Route path="/office/shared/:token" element={<PublicPage><ReportPage from="shared" /></PublicPage>} />
          <Route path="/office/courses" element={!user ? <Navigate to="/login" replace /> : user.must_change ? <Navigate to="/password" replace /> : user.role !== "office" ? <Navigate to="/department" replace /> : <AppShell><OfficeCoursesPage /></AppShell>} />
          <Route path="/office/pending" element={!user ? <Navigate to="/login" replace /> : user.must_change ? <Navigate to="/password" replace /> : user.role !== "office" ? <Navigate to="/department" replace /> : <AppShell><OfficePendingPage /></AppShell>} />
          <Route path="/office/logins" element={!user ? <Navigate to="/login" replace /> : user.must_change ? <Navigate to="/password" replace /> : user.role !== "office" ? <Navigate to="/department" replace /> : <AppShell><OfficeLoginsPage /></AppShell>} />

          <Route path="*" element={<Navigate to={homePath} replace />} />
        </Routes>
      <ToastStack items={toasts} onDismiss={dismiss} />
    </AppContext.Provider>
    </MotionConfig>
  );
}
