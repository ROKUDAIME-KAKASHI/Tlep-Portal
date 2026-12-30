import * as React from "react";
import { NavLink, useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import { canGo } from "@/lib/trail";
import { BookOpen, ChevronLeft, ChevronRight, FileText, Inbox, KeyRound, LogOut, Users, Workflow } from "lucide-react";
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

/** The page around a shared report: the University's name, no menu and no login. */
export function PublicPage({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen">
      <div className="border-b border-[#d3e2fa] bg-white">
        <div className="mx-auto flex min-h-14 w-[min(1000px,calc(100%-2rem))] items-center gap-2.5 py-2 font-bold tracking-tight text-[#12408f]">
          <img src="/jain-logo.png" alt="JAIN University" className="h-7 w-auto" />
          <span className="border-l border-slate-200 pl-2.5">Teaching Learning Evaluation Plan</span>
        </div>
      </div>
      <main className="mx-auto w-[min(1000px,calc(100%-2rem))] py-6 pb-16">{children}</main>
    </div>
  );
}

/** Runs `fn` when the portal's news has changed: a TLEP came in, was approved or was sent back. */
export function useNews(fn: () => void) {
  const last = React.useRef(fn);
  last.current = fn;
  React.useEffect(() => {
    const on = () => last.current();
    window.addEventListener("tlep-news", on);
    return () => window.removeEventListener("tlep-news", on);
  }, []);
}

/** Back and Forward, the same place on every page. Grey when there is no page to go to. */
function BackForward() {
  const nav = useNavigate();
  const can = canGo();
  const one = "inline-flex h-9 w-9 items-center justify-center text-[#12408f] transition-colors hover:bg-slate-100 active:bg-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-600 disabled:cursor-default disabled:bg-transparent disabled:text-slate-300 sm:h-8 sm:w-8";
  return (
    <div role="group" aria-label="Page history" className="inline-flex shrink-0 divide-x divide-slate-200 overflow-hidden rounded-lg border border-slate-300 bg-white">
      <button type="button" className={one} disabled={!can.back} onClick={() => nav(-1)} aria-label="Back" title="Back"><ChevronLeft className="h-4.5 w-4.5" /></button>
      <button type="button" className={one} disabled={!can.forward} onClick={() => nav(1)} aria-label="Forward" title="Forward"><ChevronRight className="h-4.5 w-4.5" /></button>
    </div>
  );
}

// what was already told, and to whom: kept here because each page brings its own AppShell
let told: { who: string; keys: Set<string> } | null = null;

export function AppShell({ children }: { children: React.ReactNode }) {
  const { user, refreshUser, toast } = useApp();
  const nav = useNavigate();
  const [waiting, setWaiting] = React.useState(user?.waiting || 0);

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
        const keys = new Set(res.items.map((i) => i.key));
        if (told?.who === user.username) {
          const before = told.keys, fresh = res.items.filter((i) => !before.has(i.key));
          for (const it of fresh) toast(it.text, "info", () => nav(it.url.replace(/#.*$/, "")));
          if (fresh.length || keys.size !== before.size) window.dispatchEvent(new Event("tlep-news"));
        }
        told = { who: user.username, keys };
      } catch { /* retry next tick */ }
    };
    poll();
    const id = window.setInterval(poll, 20000);
    document.addEventListener("visibilitychange", poll);
    return () => { alive = false; window.clearInterval(id); document.removeEventListener("visibilitychange", poll); };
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
      <header className="sticky top-0 z-30 border-b border-[#d3e2fa]/90 bg-white/85 backdrop-blur-md">
        <div className="mx-auto flex min-h-14 w-[min(1260px,calc(100%-2rem))] flex-wrap items-center gap-2 py-2 sm:gap-3">
          {user && !user.must_change && <BackForward />}
          <button
            type="button"
            onClick={() => nav(user?.role === "office" ? "/office" : "/department")}
            className="flex items-center gap-2.5 text-left font-bold tracking-tight text-[#12408f]"
          >
            <img src="/jain-logo.png" alt="JAIN University" className="h-7 w-auto" />
            <span className="border-l border-slate-200 pl-2.5">TLEP Portal</span>
          </button>

          {user && !user.must_change && (
            <nav className="order-last flex w-full items-center justify-between gap-1 sm:order-none sm:w-auto sm:justify-start rounded-xl border border-slate-200/80 bg-slate-100/80 p-1">
              {links.map((l) => {
                const Icon = l.icon;
                return (
                  <NavLink key={l.to} to={l.to} end={l.to === "/office" || l.to === "/department"}>
                    {({ isActive }) => (
                      <span
                        className={`relative inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs whitespace-nowrap sm:px-3 font-medium transition-colors sm:text-sm ${
                          isActive ? "text-[#12408f]" : "text-slate-600 hover:text-slate-900"
                        }`}
                      >
                        {isActive && (
                          <motion.span
                            layoutId="nav-active"
                            transition={{ type: "spring", stiffness: 420, damping: 32 }}
                            className="absolute inset-0 rounded-lg bg-white shadow-[0_1px_2px_rgba(24,78,170,0.08),0_0_0_1px_rgba(220,227,238,0.7)]"
                          />
                        )}
                        <Icon className="relative z-10 hidden h-3.5 w-3.5 sm:block" />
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
              {/* a page of its own, the same on the phone */}
              <a href="/workflow.html" className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-medium whitespace-nowrap text-slate-600 transition-colors hover:text-slate-900 sm:px-3 sm:text-sm">
                <Workflow className="hidden h-3.5 w-3.5 sm:block" /> Workflow
              </a>
            </nav>
          )}

          {user && (
            <div className="ml-auto flex items-center gap-3">
              <span className="hidden text-xs font-medium text-slate-600 md:inline">{user.name}</span>
              <Button variant="ghost" size="sm" onClick={signOut} aria-label="Sign out" title="Sign out" className="h-9 sm:h-8">
                <LogOut className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Sign out</span>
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
