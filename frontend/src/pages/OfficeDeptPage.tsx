import * as React from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import { AlertTriangle, ArrowLeft, CheckCircle2, ClipboardCheck, Download, Eye, Mail, Share2 } from "lucide-react";
import { PageSkeleton } from "@/components/ui/skeleton";
import { api, fmtWhen } from "@/lib/api";
import { useNews } from "@/components/AppShell";
import { SpotlightCard } from "@/components/ui/spotlight-card";
import { NumberTicker } from "@/components/ui/number-ticker";
import { ScoreBar, type Score } from "@/components/ui/animated-progress";
import { StatusPill } from "@/components/ui/status-pill";
import { DoneBar, type Done } from "@/components/Guide";
import { StackedStatusBar, StatusLegend, type StatusCounts } from "@/components/ui/status-legend";

interface CourseRow { id?: number; course_code: string; course_title: string; state: string; score?: Score; done?: Done | null; updated_by?: string; updated_at?: string; }
interface DeptData {
  dept: { code: string; name: string; faculty: string; school: string; campus: string; spoc: string; hod: string };
  n: StatusCounts & { percent: number };
  unmet: [number, string, number][];
  programmes: { code: string; name: string; added: string; n: StatusCounts & { percent: number }; sems: { semester: number; rows: CourseRow[] }[] }[];
}

export default function OfficeDeptPage() {
  const { code } = useParams();
  const back = useLocation().state?.back || "";
  const [data, setData] = React.useState<DeptData | null>(null);
  const [filter, setFilter] = React.useState("all");

  const load = () => api<DeptData>(`/api/office/department/${code}`).then(setData).catch(() => { /* the next news tries again */ });
  React.useEffect(() => { load(); }, [code]);
  useNews(load);

  if (!data) return <PageSkeleton kind="dept" label="Loading department…" />;

  const none = data.programmes.filter((p) => !p.n.all);
  const missingEmail = !data.dept.spoc || !data.dept.hod;

  return (
    <div className="grid grid-cols-1 gap-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link to={`/office${back}`} className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-blue-600"><ArrowLeft className="h-3.5 w-3.5" /> All departments</Link>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-[#12408f]">{data.dept.name}</h1>
          <p className="text-sm text-slate-500">{data.dept.code} · {data.dept.campus}</p>
          <p className="text-sm text-slate-500">{[data.dept.faculty, data.dept.school].filter(Boolean).join(" · ")}</p>
          <Link to={`/office/department/${data.dept.code}/report`} className="mt-2 inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-[#12408f] hover:bg-slate-50">
            <Share2 className="h-3.5 w-3.5" /> Report to share
          </Link>
        </div>
        <div className={`flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs ${missingEmail ? "border-amber-200 bg-amber-50 text-amber-900" : "border-slate-200 bg-white text-slate-700"}`}>
          {missingEmail ? <AlertTriangle className="h-4 w-4 text-amber-600" /> : <Mail className="h-4 w-4 text-slate-400" />}
          <span>
            <strong>SPOC:</strong> {data.dept.spoc || "Missing"} · <strong>HoD:</strong> {data.dept.hod || "Missing"}
          </span>
        </div>
      </div>

      {/* Summary numbers + stacked bar */}
      <SpotlightCard className="grid gap-4 p-5">
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-5">
          <div><div className="text-3xl font-bold text-emerald-700"><NumberTicker value={data.n.percent} suffix="%" /></div><div className="text-xs font-semibold text-slate-600">Approved ({data.n.approved}/{data.n.all})</div></div>
          <div><div className="text-2xl font-bold text-amber-700"><NumberTicker value={data.n.submitted} /></div><div className="text-xs font-semibold text-slate-600">To review</div></div>
          <div><div className="text-2xl font-bold text-red-700"><NumberTicker value={data.n.returned} /></div><div className="text-xs font-semibold text-slate-600">Sent back</div></div>
          <div><div className="text-2xl font-bold text-blue-700"><NumberTicker value={data.n.draft} /></div><div className="text-xs font-semibold text-slate-600">In progress</div></div>
          <div><div className="text-2xl font-bold text-slate-600"><NumberTicker value={data.n.new} /></div><div className="text-xs font-semibold text-slate-600">Not started</div></div>
        </div>
        <StackedStatusBar counts={data.n} height="h-3" className="mt-4" />
      </SpotlightCard>

      {/* Clickable Status Filter Bar */}
      <StatusLegend counts={data.n} active={filter} onSelect={setFilter} />

      {data.unmet.length > 0 && (
        <SpotlightCard>
          <div className="border-b border-slate-100 px-5 py-3 text-sm font-bold text-[#12408f]">Checklist points most often not met</div>
          <ul className="divide-y divide-slate-100 text-sm">
            {data.unmet.map(([no, point, k]) => (
              <li key={no} className="flex items-center justify-between gap-4 px-5 py-2.5">
                <span><strong className="text-[#12408f]">{no}.</strong> {point}</span>
                <span className="whitespace-nowrap rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800">{k} course{k > 1 ? "s" : ""}</span>
              </li>
            ))}
          </ul>
        </SpotlightCard>
      )}

      {data.programmes.filter((p) => p.n.all).map((p) => {
        const rows = p.sems.flatMap((s) => s.rows.map((c) => ({ ...c, sem: s.semester })))
          .filter((c) => filter === "all" || c.state === filter);
        return (
          <SpotlightCard key={p.code}>
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-3">
              <div>
                <span className="text-sm font-bold text-[#12408f]">{p.name}</span>{" "}
                <span className="font-mono text-xs text-slate-500">{p.code}</span>
              </div>
              <div className="flex w-44 items-center gap-2">
                <StackedStatusBar counts={p.n} height="h-2" />
                <span className="whitespace-nowrap text-[11px] font-semibold text-slate-500 tabular-nums">{p.n.percent}%</span>
              </div>
            </div>
            {rows.length ? (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 text-xs font-semibold text-slate-500">
                    <tr><th className="hidden w-16 px-4 py-2 text-center sm:table-cell">Sem</th><th className="px-3 py-2 text-left">Course</th><th className="px-3 py-2 text-left">Status & checklist</th><th className="hidden px-3 py-2 text-left md:table-cell">Last saved</th><th className="px-3 py-2 text-right sm:px-5">Action</th></tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {rows.map((c) => (
                      <tr key={`${c.sem}-${c.course_code}`} className={c.state === "submitted" ? "bg-amber-50/30 hover:bg-amber-50/60" : "hover:bg-slate-50/70"}>
                        <td className="hidden px-4 py-3.5 text-center tabular-nums sm:table-cell">{c.sem}</td>
                        <td className="px-3 py-3.5">
                          {c.id ? <Link to={`/office/department/${data.dept.code}/tlep/${c.id}`} className="font-bold text-[#12408f] hover:underline">{c.course_code}</Link> : <strong>{c.course_code}</strong>}{" "}
                          <span className="text-slate-700">{c.course_title}</span>
                          <span className="block text-xs text-slate-500 sm:hidden">Semester {c.sem}</span>
                        </td>
                        <td className="px-3 py-3.5">
                          <StatusPill state={c.state} />
                          {c.score && <div className="mt-1.5 max-w-[210px]"><ScoreBar score={c.score} /></div>}
                          {c.done && c.state !== "approved" && c.state !== "submitted" && <div className="mt-1.5 max-w-[230px]"><DoneBar done={c.done} tight /></div>}
                        </td>
                        <td className="hidden px-3 py-3.5 text-xs text-slate-500 md:table-cell">{c.id ? <>{c.updated_by}<br />{fmtWhen(c.updated_at)}</> : "–"}</td>
                        <td className="px-3 py-3.5 text-right whitespace-nowrap sm:px-5">
                          {c.id ? (
                            <div className="inline-flex gap-1.5">
                              <Link to={`/office/department/${data.dept.code}/tlep/${c.id}`} className={`inline-flex h-8 items-center gap-1 rounded-lg px-3 text-xs font-semibold ${c.state === "submitted" ? "bg-[#1a56c4] text-white hover:bg-[#12408f]" : "border border-slate-300 bg-white text-[#12408f] hover:bg-slate-50"}`}>
                                {c.state === "submitted" ? <ClipboardCheck className="h-3.5 w-3.5" /> : c.state === "approved" ? <CheckCircle2 className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                                {c.state === "submitted" ? "Review" : "View"}
                              </Link>
                              <a href={`/office/department/${data.dept.code}/tlep/${c.id}/word`} className="hidden h-8 sm:inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-semibold text-[#12408f] hover:bg-slate-50">
                                <Download className="h-3.5 w-3.5" /> Word
                              </a>
                            </div>
                          ) : (
                            <span className="text-xs text-slate-400">Not opened</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="px-5 py-4 text-sm text-slate-500">No courses with this status.</p>
            )}
          </SpotlightCard>
        );
      })}
      {none.length > 0 && filter === "all" && (
        <SpotlightCard>
          <div className="border-b border-slate-100 px-5 py-3 text-sm font-bold text-[#12408f]">{none.length < data.programmes.length ? "Other programmes" : "Programmes"} ({none.length})</div>
          <ul className="divide-y divide-slate-100 text-sm">
            {none.map((p) => <li key={p.code} className="px-5 py-2.5 text-slate-800">{p.name} <span className="font-mono text-xs text-slate-500">{p.code}</span>{p.added && <span className="ml-2 rounded-full border border-blue-200 bg-blue-50 px-2 py-0.5 text-xs font-semibold text-blue-800">Added by the department</span>}</li>)}
          </ul>
        </SpotlightCard>
      )}
    </div>
  );
}
