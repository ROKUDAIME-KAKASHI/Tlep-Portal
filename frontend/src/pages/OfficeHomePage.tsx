import * as React from "react";
import { Link } from "react-router-dom";
import { Building2, CheckCircle2, ClipboardCheck, Inbox, Search } from "lucide-react";
import { api, fmtWhen } from "@/lib/api";
import { useApp } from "@/components/AppShell";
import { SpotlightCard } from "@/components/ui/spotlight-card";
import { NumberTicker } from "@/components/ui/number-ticker";
import { ProgressBar, ScoreBar, type Score } from "@/components/ui/animated-progress";
import { StatusPill } from "@/components/ui/status-pill";
import { Input } from "@/components/ui/input";

interface Counts { all: number; new: number; draft: number; submitted: number; returned: number; approved: number; percent: number; }
interface OfficeHome {
  n: Counts;
  inbox: { id: number; dept: string; dept_name: string; campus: string; course_code: string; course_title: string; programme: string; semester: number; sent_at: string; seen_at?: string; score?: Score }[];
  table: { dept: { code: string; name: string; campus: string; school: string }; n: Counts }[];
}

export default function OfficeHomePage() {
  const { term } = useApp();
  const [data, setData] = React.useState<OfficeHome | null>(null);
  const [find, setFind] = React.useState("");
  const [onlyReview, setOnlyReview] = React.useState(false);

  React.useEffect(() => { api<OfficeHome>("/api/office/home").then(setData); }, []);

  if (!data) return <div className="py-12 text-sm text-slate-500">Loading Office dashboard…</div>;

  const filtered = data.table.filter((r) => {
    const okQ = !find.trim() || `${r.dept.name} ${r.dept.code} ${r.dept.campus}`.toLowerCase().includes(find.toLowerCase());
    return okQ && (!onlyReview || r.n.submitted > 0);
  });

  const kpis = [
    { label: "Approved", sub: `${data.n.approved} of ${data.n.all} courses`, val: data.n.percent, suffix: "%", tone: "text-emerald-700" },
    { label: "To review", sub: "waiting for the Office", val: data.n.submitted, tone: "text-amber-700" },
    { label: "Sent back", sub: "with the department", val: data.n.returned, tone: "text-red-700" },
    { label: "In progress", sub: "being filled", val: data.n.draft, tone: "text-blue-700" },
    { label: "Yet to start", sub: "of the course list", val: data.n.new, tone: "text-slate-600" },
  ];

  return (
    <div className="grid gap-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[#0b244f]">TLEP Overview</h1>
        <p className="text-sm text-slate-500">Teaching Learning Evaluation Plans · {term.year} · {term.name}</p>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        {kpis.map((k, i) => (
          <SpotlightCard key={k.label} delay={i * 0.04} className="p-4">
            <div className={`text-3xl font-bold tracking-tight ${k.tone}`}><NumberTicker value={k.val} suffix={k.suffix || ""} /></div>
            <div className="mt-1 text-sm font-semibold text-slate-900">{k.label}</div>
            <div className="text-xs text-slate-500">{k.sub}</div>
          </SpotlightCard>
        ))}
      </div>

      {/* Live Inbox */}
      <SpotlightCard>
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-3.5">
          <h2 className="flex items-center gap-2 text-sm font-bold text-[#0b244f]"><Inbox className="h-4 w-4" /> Waiting for you</h2>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-600" /> Updates live
          </span>
        </div>
        {data.inbox.length ? (
          <ul className="divide-y divide-slate-100">
            {data.inbox.slice(0, 10).map((r) => (
              <li key={r.id} className={`grid items-center gap-4 px-5 py-3.5 md:grid-cols-[minmax(0,1fr)_260px_auto] ${!r.seen_at ? "bg-blue-50/50" : "hover:bg-slate-50"}`}>
                <div>
                  <Link to={`/office/department/${r.dept}/tlep/${r.id}`} className="font-semibold text-[#0b244f] hover:underline">
                    {r.course_code} {r.course_title}
                  </Link>{" "}
                  {!r.seen_at && <StatusPill state="draft" label="New" />}
                  <div className="mt-0.5 text-xs text-slate-500">{r.dept_name}, {r.campus} · {r.programme} · Sem {r.semester} · {fmtWhen(r.sent_at)}</div>
                </div>
                <div>{r.score && <ScoreBar score={r.score} />}</div>
                <Link to={`/office/department/${r.dept}/tlep/${r.id}`} className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#0b244f] px-3 text-xs font-semibold text-white hover:bg-[#163b7a]">
                  <ClipboardCheck className="h-3.5 w-3.5" /> Review
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <div className="flex items-center gap-3 px-5 py-6 text-sm text-slate-500">
            <CheckCircle2 className="h-5 w-5 text-emerald-600" />
            Nothing is waiting. New TLEPs appear here automatically when departments submit them.
          </div>
        )}
      </SpotlightCard>

      {/* Departments Table */}
      <SpotlightCard>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-3.5">
          <h2 className="flex items-center gap-2 text-sm font-bold text-[#0b244f]"><Building2 className="h-4 w-4" /> Departments</h2>
          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600">
              <input type="checkbox" checked={onlyReview} onChange={(e) => setOnlyReview(e.target.checked)} className="rounded border-slate-300" />
              To review only
            </label>
            <div className="relative w-56">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
              <Input value={find} onChange={(e) => setFind(e.target.value)} placeholder="Find a department" className="h-8.5 pl-8 text-xs" />
            </div>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs font-semibold text-slate-500">
              <tr>
                <th className="px-5 py-2.5 text-left">Department</th>
                <th className="px-2 py-2.5 text-center">Courses</th>
                <th className="px-2 py-2.5 text-center">Draft</th>
                <th className="px-2 py-2.5 text-center">Review</th>
                <th className="px-2 py-2.5 text-center">Returned</th>
                <th className="px-2 py-2.5 text-center">Approved</th>
                <th className="w-40 px-5 py-2.5 text-left">Progress</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((x) => (
                <tr key={x.dept.code} className="hover:bg-slate-50/70">
                  <td className="px-5 py-3">
                    <Link to={`/office/department/${x.dept.code}`} className="font-semibold text-[#0b244f] hover:underline">{x.dept.name}</Link>
                    <div className="text-xs text-slate-500">{x.dept.code}{x.dept.campus ? ` · ${x.dept.campus}` : ""}</div>
                  </td>
                  <td className="px-2 py-3 text-center tabular-nums">{x.n.all}</td>
                  <td className="px-2 py-3 text-center tabular-nums">{x.n.draft}</td>
                  <td className="px-2 py-3 text-center font-bold tabular-nums">{x.n.submitted}</td>
                  <td className="px-2 py-3 text-center tabular-nums">{x.n.returned}</td>
                  <td className="px-2 py-3 text-center tabular-nums">{x.n.approved}</td>
                  <td className="px-5 py-3">
                    {x.n.all ? (
                      <div className="flex items-center gap-2"><ProgressBar value={x.n.percent} /><span className="text-xs tabular-nums text-slate-600">{x.n.percent}%</span></div>
                    ) : <span className="text-xs text-slate-400">No courses</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </SpotlightCard>
    </div>
  );
}
