import * as React from "react";
import { Link } from "react-router-dom";
import { ArrowRight, BookOpen, Building2, CheckCircle2, ChevronDown, ClipboardCheck, Inbox, Search, X } from "lucide-react";
import { PageSkeleton } from "@/components/ui/skeleton";
import { api, fmtWhen } from "@/lib/api";
import { useApp, useNews } from "@/components/AppShell";
import { SpotlightCard } from "@/components/ui/spotlight-card";
import { NumberTicker } from "@/components/ui/number-ticker";
import { ScoreBar, type Score } from "@/components/ui/animated-progress";
import { StatusPill } from "@/components/ui/status-pill";
import { StackedStatusBar, type StatusCounts } from "@/components/ui/status-legend";
import { Input } from "@/components/ui/input";

interface OfficeHome {
  n: StatusCounts & { percent: number };
  inbox: { id: number; dept: string; dept_name: string; campus: string; course_code: string; course_title: string; programme: string; semester: number; sent_at: string; seen_at?: string; score?: Score }[];
  table: { dept: { code: string; name: string; campus: string; school: string; faculty: string }; n: StatusCounts & { percent: number } }[];
}

type FilterKey = "all" | "submitted" | "returned" | "draft" | "approved" | "new" | "empty";

export default function OfficeHomePage() {
  const { term } = useApp();
  const [data, setData] = React.useState<OfficeHome | null>(null);
  const [find, setFind] = React.useState("");
  const [filter, setFilter] = React.useState<FilterKey>("all");
  const [showEmpty, setShowEmpty] = React.useState(false);

  const load = () => api<OfficeHome>("/api/office/home").then(setData).catch(() => { /* the next news tries again */ });
  React.useEffect(() => { load(); }, []);
  useNews(load);

  if (!data) return <PageSkeleton kind="office" label="Loading Office dashboard…" />;

  const filtered = data.table.filter((r) => {
    const q = find.trim().toLowerCase();
    const okQ = !q || `${r.dept.name} ${r.dept.code} ${r.dept.campus} ${r.dept.school || ""} ${r.dept.faculty || ""}`.toLowerCase().includes(q);
    if (!okQ) return false;
    switch (filter) {
      case "submitted": return r.n.submitted > 0;
      case "returned": return r.n.returned > 0;
      case "draft": return r.n.draft > 0;
      case "approved": return r.n.approved > 0;
      case "new": return r.n.all > 0 && r.n.new > 0;
      case "empty": return r.n.all === 0;
      default: return true;
    }
  });

  const noList = data.table.filter((r) => !r.n.all).length;
  // departments with nothing in them yet are folded, unless they are what is being looked for
  const fold = filter === "all" && !find.trim();
  const withCourses = fold ? filtered.filter((r) => r.n.all > 0) : filtered;
  const without = fold ? filtered.filter((r) => !r.n.all) : [];
  const shown = showEmpty ? [...withCourses, ...without] : withCourses;

  const kpis: { id: FilterKey; label: string; sub: string; val: number; suffix?: string; border: string; num: string; dot: string }[] = [
    { id: "all", label: "Approved overall", sub: `${data.n.approved} of ${data.n.all} courses done`, val: data.n.percent, suffix: "%", border: "border-t-emerald-500", num: "text-emerald-700", dot: "bg-emerald-500" },
    { id: "submitted", label: "To review", sub: "Needs your decision", val: data.n.submitted, border: "border-t-amber-500", num: "text-amber-700", dot: "bg-amber-500" },
    { id: "returned", label: "Sent back", sub: "Waiting on departments", val: data.n.returned, border: "border-t-red-500", num: "text-red-700", dot: "bg-red-500" },
    { id: "draft", label: "In progress", sub: "Still being edited", val: data.n.draft, border: "border-t-blue-500", num: "text-blue-700", dot: "bg-blue-500" },
    { id: "new", label: "Not started", sub: "No TLEP opened yet", val: data.n.new, border: "border-t-slate-400", num: "text-slate-600", dot: "bg-slate-400" },
  ];

  const badgeCell = (n: number, cls: string) =>
    n > 0 ? (
      <span className={`inline-flex min-w-[28px] justify-center rounded-full border px-2 py-0.5 text-xs font-bold tabular-nums ${cls}`}>{n}</span>
    ) : (
      <span className="text-xs text-slate-300 tabular-nums">0</span>
    );

  const nextStep = (n: StatusCounts) => {
    if (n.submitted > 0) return <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-900">Review {n.submitted} <ArrowRight className="h-3 w-3" /></span>;
    if (n.returned > 0) return <span className="inline-flex items-center gap-1 rounded-full border border-red-200 bg-red-50 px-2.5 py-0.5 text-xs font-semibold text-red-800">Awaiting fix</span>;
    if (n.draft > 0) return <span className="text-xs font-medium text-blue-700">Dept editing</span>;
    if (n.all > 0 && n.approved === n.all) return <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700"><CheckCircle2 className="h-3.5 w-3.5" /> Complete</span>;
    if (n.all === 0) return <span className="text-xs text-slate-400">No course list</span>;
    return <span className="text-xs text-slate-400">Not started</span>;
  };

  return (
    <div className="grid grid-cols-1 gap-5">
      {/* Top header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#0b244f]">Office Dashboard</h1>
          <p className="text-sm text-slate-500">Every department&apos;s TLEP status at a glance · {term.year} · {term.name}</p>
        </div>
      </div>

      {/* What to do now: always first */}
      <SpotlightCard className={data.inbox.length ? "border-amber-300" : ""}>
        {data.inbox.length ? (
          <>
            <div className="border-b border-amber-200 bg-amber-50/70 px-5 py-4">
              <h2 className="flex items-center gap-2 text-lg font-bold text-[#0b244f]">
                <Inbox className="h-5 w-5 text-amber-600" /> {data.inbox.length} TLEP{data.inbox.length > 1 ? "s" : ""} waiting for your review
              </h2>
              <p className="mt-0.5 text-sm text-slate-600">Open one, check its points, then approve it or send it back.</p>
            </div>
            <ul className="divide-y divide-slate-200">
              {data.inbox.slice(0, 12).map((r, i) => (
                <li key={r.id} className="grid items-center gap-4 px-5 py-4 hover:bg-slate-50 md:grid-cols-[minmax(0,1fr)_240px_140px]">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link to={`/office/department/${r.dept}/tlep/${r.id}`} className="font-bold text-[#0b244f] hover:underline">
                        {r.course_code} — {r.course_title}
                      </Link>
                      {!r.seen_at && <StatusPill state="submitted" label="New" />}
                    </div>
                    <div className="mt-1 text-xs text-slate-500">{r.dept_name}, {r.campus} · {r.programme} · Sem {r.semester} · {fmtWhen(r.sent_at)}</div>
                  </div>
                  <div>{r.score && <ScoreBar score={r.score} />}</div>
                  <Link to={`/office/department/${r.dept}/tlep/${r.id}`} className={`inline-flex h-10 items-center justify-center gap-1.5 rounded-lg px-4 text-sm font-semibold ${i === 0 ? "bg-[#0b244f] text-white shadow-xs hover:bg-[#163b7a]" : "border border-slate-300 bg-white text-[#0b244f] hover:bg-slate-50"}`}>
                    <ClipboardCheck className="h-4 w-4" /> {i === 0 ? "Review next" : "Review"}
                  </Link>
                </li>
              ))}
            </ul>
            {data.inbox.length > 12 && <p className="border-t border-slate-200 px-5 py-3 text-xs text-slate-500">And {data.inbox.length - 12} more. They move up as you finish these.</p>}
          </>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-5">
            <div className="flex min-w-0 items-start gap-3">
              <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-emerald-600" />
              <div>
                <h2 className="text-lg font-bold text-[#0b244f]">Nothing to review now</h2>
                <p className="mt-0.5 text-sm text-slate-600">
                  TLEPs appear here by themselves when a department submits them.
                  {noList > 0 && <> {noList} department{noList > 1 ? "s have" : " has"} no course list yet; adding it lets them choose their courses.</>}
                </p>
              </div>
            </div>
            {noList > 0 && (
              <Link to="/office/courses" className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-[#0b244f] px-4 text-sm font-semibold text-white shadow-xs hover:bg-[#163b7a]">
                <BookOpen className="h-4 w-4" /> Add course lists
              </Link>
            )}
          </div>
        )}
      </SpotlightCard>

      {/* Click-to-filter KPI Tiles */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        {kpis.map((k, i) => {
          const active = filter === k.id && k.id !== "all";
          return (
            <button
              key={k.id}
              type="button"
              onClick={() => setFilter(k.id === "all" ? "all" : active ? "all" : k.id)}
              className="text-left focus:outline-none"
            >
              <SpotlightCard
                delay={i * 0.04}
                interactive
                className={`h-full border-t-[3px] p-4 ${k.border} ${active ? "ring-2 ring-blue-500/50 border-blue-400" : ""}`}
              >
                <div className="flex items-center justify-between">
                  <div className={`text-2xl font-bold tracking-tight ${k.num}`}>
                    <NumberTicker value={k.val} suffix={k.suffix || ""} />
                  </div>
                  <span className={`h-2.5 w-2.5 rounded-full ${k.dot} ${k.id === "submitted" && k.val > 0 ? "animate-pulse" : ""}`} />
                </div>
                <div className="mt-1 text-sm font-bold text-slate-900">{k.label}</div>
                <div className="text-xs text-slate-500">{k.sub}</div>
              </SpotlightCard>
            </button>
          );
        })}
      </div>

      <div className="grid gap-1.5">
        <StackedStatusBar counts={data.n} height="h-2.5" />
        <p className="text-xs text-slate-500">All {data.n.all} courses of the University. Choose a box above to see only those departments.</p>
      </div>

      {/* Clean Department Matrix */}
      <SpotlightCard>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Building2 className="h-4 w-4 text-[#0b244f]" />
            <h2 className="text-sm font-bold text-[#0b244f]">{fold && !showEmpty ? "Departments with courses" : "Departments"} ({shown.length} of {data.table.length})</h2>
            {filter !== "all" && (
              <button
                type="button"
                onClick={() => setFilter("all")}
                className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-semibold text-blue-700 hover:bg-blue-100"
              >
                Filtered: {filter} <X className="h-3 w-3" />
              </button>
            )}
          </div>
          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
            <Input value={find} onChange={(e) => setFind(e.target.value)} placeholder="Search department, school, faculty" className="h-8.5 pl-8 text-xs" />
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs font-semibold text-slate-500">
              <tr>
                <th className="px-5 py-2.5 text-left">Department</th>
                <th className="w-40 px-3 py-2.5 text-left">Status mix</th>
                <th className="px-2 py-2.5 text-center">Total</th>
                <th className="px-2 py-2.5 text-center text-emerald-700">Approved</th>
                <th className="px-2 py-2.5 text-center text-amber-700">To review</th>
                <th className="px-2 py-2.5 text-center text-red-700">Sent back</th>
                <th className="px-2 py-2.5 text-center text-blue-700">In progress</th>
                <th className="px-2 py-2.5 text-center text-slate-500">Not started</th>
                <th className="px-5 py-2.5 text-right">Next step</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {shown.map((x) => (
                <tr key={x.dept.code} className={`transition-colors ${x.n.submitted > 0 ? "bg-amber-50/25 hover:bg-amber-50/50" : "hover:bg-slate-50/80"}`}>
                  <td className="min-w-[250px] px-5 py-3.5">
                    <Link to={`/office/department/${x.dept.code}`} className="font-semibold text-[#0b244f] hover:underline">{x.dept.name}</Link>
                    <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
                      {x.dept.campus && <span className="rounded-md border border-slate-300 bg-white px-1.5 py-0.5 font-semibold text-slate-700">{x.dept.campus}</span>}
                      <span className="font-mono">{x.dept.code}</span>
                      <span>{x.dept.school || x.dept.faculty}</span>
                    </div>
                  </td>
                  <td className="px-3 py-3">
                    <div className="grid gap-1">
                      <StackedStatusBar counts={x.n} height="h-2" />
                      <span className="text-[11px] text-slate-500 tabular-nums">{x.n.all ? `${x.n.percent}% approved` : "No courses yet"}</span>
                    </div>
                  </td>
                  <td className="px-2 py-3 text-center font-semibold text-slate-700 tabular-nums">{x.n.all}</td>
                  <td className="px-2 py-3 text-center">{badgeCell(x.n.approved, "border-emerald-200 bg-emerald-50 text-emerald-700")}</td>
                  <td className="px-2 py-3 text-center">{badgeCell(x.n.submitted, "border-amber-300 bg-amber-50 text-amber-800")}</td>
                  <td className="px-2 py-3 text-center">{badgeCell(x.n.returned, "border-red-200 bg-red-50 text-red-700")}</td>
                  <td className="px-2 py-3 text-center">{badgeCell(x.n.draft, "border-blue-200 bg-blue-50 text-blue-700")}</td>
                  <td className="px-2 py-3 text-center">{badgeCell(x.n.new, "border-slate-200 bg-slate-100 text-slate-600")}</td>
                  <td className="px-5 py-3 text-right whitespace-nowrap">
                    <Link to={`/office/department/${x.dept.code}`}>{nextStep(x.n)}</Link>
                  </td>
                </tr>
              ))}
              {!shown.length && (
                <tr><td colSpan={9} className="px-5 py-8 text-center text-sm text-slate-500">{fold ? "No department has a course list yet." : "No departments match this filter."}</td></tr>
              )}
            </tbody>
          </table>
        </div>
        {without.length > 0 && (
          <button type="button" aria-expanded={showEmpty} onClick={() => setShowEmpty((s) => !s)} className="flex w-full items-center justify-center gap-1.5 border-t border-slate-200 px-5 py-3 text-sm font-semibold text-blue-700 hover:bg-slate-50">
            {showEmpty ? "Hide" : "Show"} the {without.length} department{without.length > 1 ? "s" : ""} with no course list yet
            <ChevronDown className={`h-4 w-4 transition-transform ${showEmpty ? "rotate-180" : ""}`} />
          </button>
        )}
      </SpotlightCard>
    </div>
  );
}
