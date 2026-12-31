import * as React from "react";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import { canGo } from "@/lib/trail";
import { BookOpen, ChevronLeft, ChevronRight, FileText, Inbox, KeyRound, ListChecks, LogOut, Users, Workflow } from "lucide-react";
import { api, clearTabToken, SIGNED_OUT, type Term, type User } from "@/lib/api";
import { type ToastItem } from "@/components/ui/toast";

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
          <span className="border-l border-[#d3e2fa] pl-2.5">Teaching Learning Evaluation Plan</span>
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
  const one = "inline-flex h-9 w-9 items-center justify-center text-[#12408f] transition-colors hover:bg-slate-100 active:bg-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-600 disabled:cursor-default disabled:bg-transparent disabled:text-slate-300 ";
  return (
    <div role="group" aria-label="Page history" className="inline-flex shrink-0 divide-x divide-[#e3edfd] overflow-hidden rounded-[10px] border border-[#b9d0f3] bg-white">
      <button type="button" className={one} disabled={!can.back} onClick={() => nav(-1)} aria-label="Back" title="Back"><ChevronLeft className="h-4.5 w-4.5" /></button>
      <button type="button" className={one} disabled={!can.forward} onClick={() => nav(1)} aria-label="Forward" title="Forward"><ChevronRight className="h-4.5 w-4.5" /></button>
    </div>
  );
}

// what was already told, and to whom: kept here because each page brings its own AppShell
let told: { who: string; keys: Set<string> } | null = null;

export function AppShell({ children }: { children: React.ReactNode }) {
  const { user, term, toast } = useApp();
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

  /** The Office leaves the department: its own login was never touched. */
  function backToOffice() {
    clearTabToken();
    window.location.assign("/office/logins");
  }

  async function signOut() {
    if (user?.as_office) return backToOffice();
    try {
      await api("/api/logout", { method: "POST" });
    } finally {
      clearTabToken();
      try { localStorage.setItem(SIGNED_OUT, `${user?.username}|${Date.now()}`); } catch { /* private window */ }
      window.location.assign("/login");        // never into another department that is signed in in this browser
    }
  }

  const links: { to: string; label: string; short?: string; icon: typeof Inbox; badge?: number }[] = user?.role === "office"
    ? [
        { to: "/office", label: "TLEPs", icon: Inbox, badge: waiting },
        { to: "/office/pending", label: "Pending", icon: ListChecks },
        { to: "/office/courses", label: "Course lists", short: "Courses", icon: BookOpen },
        { to: "/office/logins", label: "Logins", icon: Users },
        { to: "/password", label: "Password", icon: KeyRound },
      ]
    : [
        { to: "/department", label: "TLEPs", icon: FileText },
        ...(user?.as_office ? [] : [{ to: "/password", label: "Password", icon: KeyRound }]),
      ];
  const home = user?.role === "office" ? "/office" : "/department";
  const menu = !!user && !user.must_change;

  return (
    <div className="shell min-h-screen pb-[var(--dock)] lg:pl-[104px]">
      {/* computer: the menu stands at the left */}
      <aside className="rail blue-paper fixed inset-y-0 left-0 z-40 hidden w-[104px] flex-col items-stretch gap-1 overflow-y-auto px-2.5 py-4 text-white lg:flex">
        <button type="button" onClick={() => nav(home)} aria-label="TLEP Portal: first page" className="mx-auto mb-4 grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white">
          <img src="/jain-logo.png" alt="" className="h-10 w-10 object-cover object-left" />
        </button>
        {menu && (
          <nav aria-label="Menu" className="grid gap-1.5">
            {links.map((l) => <MenuLink key={l.to} {...l} />)}
          </nav>
        )}
        <div className="mt-auto grid gap-1.5 pt-4">
          <a href="/workflow.html" className={`${ITEM} text-blue-100 hover:bg-white/12 hover:text-white`}><Workflow className="h-5 w-5" /> Workflow</a>
          {user && <button type="button" onClick={signOut} className={`${ITEM} text-blue-100 hover:bg-white/12 hover:text-white`}><LogOut className="h-5 w-5" /> {user.as_office ? "To Office" : "Sign out"}</button>}
        </div>
      </aside>

      <header className="sticky top-0 z-30 border-b border-[#d3e2fa] bg-white">
        <div className="mx-auto flex h-14 w-[min(1240px,calc(100%-2rem))] items-center gap-3">
          {menu && <BackForward />}
          <button type="button" onClick={() => nav(home)} className="flex min-w-0 items-center gap-2.5 text-left text-[15px] font-bold tracking-[-0.01em] whitespace-nowrap text-[#12408f]">
            <img src="/jain-logo.png" alt="JAIN University" className="h-7 w-auto lg:hidden" />
            <span className="hidden border-l border-[#d3e2fa] pl-2.5 min-[360px]:inline lg:border-0 lg:pl-0 lg:text-base">TLEP Portal</span>
          </button>
          <span className="ml-auto hidden truncate text-sm text-slate-600 sm:inline">{term.year}, {term.name}</span>
          {user && <span className="hidden max-w-[22em] truncate border-l border-[#d3e2fa] pl-3 text-sm font-semibold text-[#12408f] md:inline">{user.name}</span>}
          {user && (
            <button type="button" onClick={signOut} aria-label={user.as_office ? "Back to the Office" : "Sign out"} title={user.as_office ? "Back to the Office" : "Sign out"} className="-mr-2 ml-auto grid h-11 w-11 shrink-0 place-items-center rounded-[10px] text-[#12408f] hover:bg-[#e8f0fe] sm:ml-0 lg:hidden"><LogOut className="h-5 w-5" /></button>
          )}
        </div>
      </header>

      {user?.as_office && (
        <div role="status" className="border-b border-amber-300 bg-amber-50 text-sm text-amber-950">
          <div className="mx-auto flex w-[min(1240px,calc(100%-2rem))] flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2">
            <span>You are the Office, logged in as <b>{user.name} ({user.dept})</b>. What you change is saved in the Office's name.</span>
            <button type="button" onClick={backToOffice} className="min-h-9 cursor-pointer font-semibold underline underline-offset-2 hover:no-underline">Back to the Office</button>
          </div>
        </div>
      )}

      <main className="mx-auto w-[min(1240px,calc(100%-2rem))] py-6 pb-14 sm:py-8">{children}</main>

      {/* phone: the same menu at the thumb */}
      {menu && (
        <nav aria-label="Menu" className="dock fixed inset-x-0 bottom-0 z-40 flex h-[66px] items-stretch gap-0.5 border-t border-[#d3e2fa] bg-white px-1 py-1.5 lg:hidden">
          {links.map((l) => <MenuLink key={l.to} {...l} phone />)}
          <a href="/workflow.html" className={`${ITEM} flex-1 text-slate-600 max-[360px]:px-0 max-[360px]:text-[10px]`}><Workflow className="h-5 w-5" /> Workflow</a>
        </nav>
      )}
    </div>
  );
}

const ITEM = "relative flex min-w-0 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl px-1 py-2 text-xs font-semibold whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-current";

/** /office is on for a department and a TLEP too, but not for the course lists and the logins. */
function MenuLink({ to, label, short, icon: Icon, badge, phone = false }: { to: string; label: string; short?: string; icon: typeof Inbox; badge?: number; phone?: boolean }) {
  const at = useLocation().pathname, office = to === "/office";
  return (
    <NavLink to={to} end={office} className={({ isActive: same }) => { const isActive = same || (office && at.startsWith("/office/department")); return `${ITEM} ${phone ? "flex-1 max-[360px]:px-0 max-[360px]:text-[10px]" : ""} ${
      isActive ? (phone ? "bg-[#e8f0fe] text-[#12408f]" : "bg-white text-[#12408f]") : phone ? "text-slate-600" : "text-blue-100 hover:bg-white/12 hover:text-white"}`; }}>
      <Icon className="h-5 w-5" /> {(phone && short) || label}
      {!!badge && <span className="absolute left-[calc(50%+6px)] top-1 min-w-[18px] rounded-full bg-[#c93535] px-1 text-center text-[11px] font-bold leading-[18px] text-white tabular-nums">{badge}</span>}
    </NavLink>
  );
}
