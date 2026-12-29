import * as React from "react";
import { NavLink, useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import { BookOpen, FileText, Inbox, KeyRound, LogOut, Users } from "lucide-react";
import { api, type Term, type User } from "@/lib/api";
import { ToastStack, type ToastItem } from "@/components/ui/toast";
import { Button } from "@/components/ui/button";

export const AppContext = React.createContext<{
  user: User | null;
  term: Term;
  shortest: number;
  refreshUser: () => Promise<void>;
  toast: (text: string, kind?: ToastItem["kind"], onClick?: () => void) => void;
}>({
  user: null,
  term: { year: "2026-27", start: 2026, name: "Even semester" },
  shortest: 10,
  refreshUser: async () => {},
  toast: () => {},
});

export function useApp() {
  return React.useContext(AppContext);
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const { user, refreshUser, toast } = useApp();
  const nav = useNavigate();
  const [waiting, setWaiting] = React.useState(user?.waiting || 0);
  const seen = React.useRef<Set<string> | null>(null);

  React.useEffect(() => { setWaiting(user?.waiting || 0); }, [user?.waiting]);

  // Live 20s polling news notifications
  React.useEffect(() => {
    if (!user || user.must_change) return;
    let alive = true;
    const poll = async () => {
      if (document.hidden) return;
      try {
        const res = await api<{ count?: number; items: { key: string; text: string; url: string }[] }>("/api/news");
        if (!alive) return;
        if (typeof res.count === "number") setWaiting(res.count);
        if (seen.current) {
          for (const it of res.items) {
            if (!seen.current.has(it.key)) {
              toast(it.text, "info", () => nav(it.url.replace(/#.*$/, "")));
            }
          }
        }
        seen.current = new Set(res.items.map((i) => i.key));
      } catch { /* retry next tick */ }
    };
    poll();
    const id = window.setInterval(poll, 20000);
    return () => { alive = false; window.clearInterval(id); };
  }, [user, nav, toast]);

  async function signOut() {
    await api("/api/logout", { method: "POST" });
    await refreshUser();
    nav("/login");
  }

  const links = user?.role === "office"
    ? [
        { to: "/office", label: "TLEPs", icon: Inbox, badge: waiting },
        { to: "/office/courses", label: "Course lists", icon: BookOpen },
        { to: "/office/logins", label: "Logins", icon: Users },
        { to: "/password", label: "Password", icon: KeyRound },
      ]
    : [
        { to: "/department", label: "TLEPs", icon: FileText },
        { to: "/password", label: "Password", icon: KeyRound },
      ];

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-30 border-b border-[#dce3ee]/90 bg-white/85 backdrop-blur-md">
        <div className="mx-auto flex min-h-14 w-[min(1260px,calc(100%-2rem))] flex-wrap items-center gap-3 py-2">
          <button
            type="button"
            onClick={() => nav(user?.role === "office" ? "/office" : "/department")}
            className="flex items-center gap-2.5 text-left font-bold tracking-tight text-[#0b244f]"
          >
            <span className="inline-grid h-8 w-8 place-items-center rounded-lg bg-gradient-to-br from-[#163b7a] to-[#0b244f] text-xs font-extrabold text-white shadow-sm">
              JU
            </span>
            <span>TLEP Portal</span>
          </button>

          {user && !user.must_change && (
            <nav className="flex items-center gap-1 rounded-xl border border-slate-200/80 bg-slate-100/80 p-1">
              {links.map((l) => {
                const Icon = l.icon;
                return (
                  <NavLink key={l.to} to={l.to} end={l.to === "/office" || l.to === "/department"}>
                    {({ isActive }) => (
                      <span
                        className={`relative inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors sm:text-sm ${
                          isActive ? "text-[#0b244f]" : "text-slate-600 hover:text-slate-900"
                        }`}
                      >
                        {isActive && (
                          <motion.span
                            layoutId="nav-active"
                            transition={{ type: "spring", stiffness: 420, damping: 32 }}
                            className="absolute inset-0 rounded-lg bg-white shadow-[0_1px_2px_rgba(11,36,79,0.08),0_0_0_1px_rgba(220,227,238,0.7)]"
                          />
                        )}
                        <Icon className="relative z-10 h-3.5 w-3.5" />
                        <span className="relative z-10">{l.label}</span>
                        {!!l.badge && (
                          <motion.span
                            key={l.badge}
                            initial={{ scale: 0.7 }}
                            animate={{ scale: 1 }}
                            className="relative z-10 rounded-full bg-red-600 px-1.5 py-0.2 text-[11px] font-bold text-white tabular-nums"
                          >
                            {l.badge}
                          </motion.span>
                        )}
                      </span>
                    )}
                  </NavLink>
                );
              })}
            </nav>
          )}

          {user && (
            <div className="ml-auto flex items-center gap-3">
              <span className="hidden text-xs font-medium text-slate-600 md:inline">{user.name}</span>
              <Button variant="ghost" size="sm" onClick={signOut}>
                <LogOut className="h-3.5 w-3.5" />
                Sign out
              </Button>
            </div>
          )}
        </div>
      </header>

      <main className="mx-auto w-[min(1260px,calc(100%-2rem))] py-6 pb-16">
        <motion.div
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
        >
          {children}
        </motion.div>
      </main>
    </div>
  );
}

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = React.useState<ToastItem[]>([]);
  const dismiss = React.useCallback((id: string) => {
    setItems((prev) => prev.filter((x) => x.id !== id));
  }, []);
  const toast = React.useCallback(
    (text: string, kind: ToastItem["kind"] = "info", onClick?: () => void) => {
      const id = `${Date.now()}-${Math.random()}`;
      setItems((prev) => [...prev.slice(-3), { id, text, kind, onClick }]);
      window.setTimeout(() => dismiss(id), 5500);
    },
    [dismiss]
  );

  return (
    <>
      {children}
      <ToastStack items={items} onDismiss={dismiss} />
      <span className="hidden" data-toast-bridge={toast.name} />
    </>
  );
}
