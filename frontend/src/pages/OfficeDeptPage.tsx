import * as React from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, ClipboardCheck, Download, Eye } from "lucide-react";
import { api, fmtWhen } from "@/lib/api";
import { SpotlightCard } from "@/components/ui/spotlight-card";
import { NumberTicker } from "@/components/ui/number-ticker";
import { ScoreBar, type Score } from "@/components/ui/animated-progress";
import { StatusPill } from "@/components/ui/status-pill";

interface DeptData {
  dept: { code: string; name: string; school: string; campus: string; spoc: string; hod: string };
  n: { all: number; new: number; draft: number; submitted: number; returned: number; approved: number; percent: number };
  unmet: [number, string, number][];
  programmes: { code: string; name: string; n: { all: number }; sems: { semester: number; rows: { id?: number; course_code: string; course_title: string; state: string; score?: Score; updated_by?: string; updated_at?: string }[] }[] }[];
}

export default function OfficeDeptPage() {
  const { code } = useParams();
  const [data, setData] = React.useState<DeptData | null>(null);

  React.useEffect(() => { api<DeptData>(`/api/office/department/${code}`).then(setData); }, [code]);

  if (!data) return <div className="py-12 text-sm text-slate-500">Loading department…</div>;

  return (
    <div className="grid gap-6">
      <div>
        <Link to="/office" className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-blue-600"><ArrowLeft className="h-3.5 w-3.5" /> All departments</Link>
        <h1 className="mt-1 text-2xl font-bold tracking-tight text-[#0b244f]">{data.dept.name}</h1>
        <p className="text-sm text-slate-500">{data.dept.campus} · SPOC: {data.dept.spoc || "not given"} · HoD: {data.dept.hod || "not given"}</p>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        {[["Approved", data.n.percent, "%"], ["To review", data.n.submitted, ""], ["Sent back", data.n.returned, ""], ["In progress", data.n.draft, ""], ["Yet to start", data.n.new, ""]].map(([l, v, s]) => (
          <SpotlightCard key={l as string} className="p-4">
            <div className="text-2xl font-bold text-[#0b244f]"><NumberTicker value={v as number} suffix={s as string} /></div>
            <div className="text-xs font-semibold text-slate-600">{l as string}</div>
          </SpotlightCard>
        ))}
      </div>

      {data.unmet.length > 0 && (
        <SpotlightCard>
          <div className="border-b border-slate-100 px-5 py-3 text-sm font-bold text-[#0b244f]">Checklist points most often not met</div>
          <ul className="divide-y divide-slate-100 text-sm">
            {data.unmet.map(([no, point, k]) => (
              <li key={no} className="flex items-center justify-between gap-4 px-5 py-2.5">
                <span><strong className="text-[#0b244f]">{no}.</strong> {point}</span>
                <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800">{k} course{k > 1 ? "s" : ""}</span>
              </li>
            ))}
          </ul>
        </SpotlightCard>
      )}

      {data.programmes.map((p) => (
        <SpotlightCard key={p.code}>
          <div className="border-b border-slate-100 px-5 py-3 text-sm font-bold text-[#0b244f]">{p.name} <span className="font-normal text-slate-500">{p.code}</span></div>
          {p.n.all ? (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-xs font-semibold text-slate-500">
                  <tr><th className="px-4 py-2 text-center">Sem</th><th className="px-3 py-2 text-left">Course</th><th className="px-3 py-2 text-left">Status</th><th className="px-3 py-2 text-left">Updated</th><th className="px-5 py-2 text-right">Actions</th></tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {p.sems.flatMap((s) => s.rows.map((c) => (
                    <tr key={`${s.semester}-${c.course_code}`} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 text-center tabular-nums">{s.semester}</td>
                      <td className="px-3 py-3">{c.id ? <Link to={`/office/department/${data.dept.code}/tlep/${c.id}`} className="font-semibold text-[#0b244f] hover:underline">{c.course_code}</Link> : <strong>{c.course_code}</strong>} {c.course_title}</td>
                      <td className="px-3 py-3"><StatusPill state={c.state} />{c.score && <div className="mt-1.5 max-w-[210px]"><ScoreBar score={c.score} /></div>}</td>
                      <td className="px-3 py-3 text-xs text-slate-500">{c.id ? <>{c.updated_by}<br />{fmtWhen(c.updated_at)}</> : "–"}</td>
                      <td className="px-5 py-3 text-right whitespace-nowrap">
                        {c.id && (
                          <div className="inline-flex gap-1.5">
                            <Link to={`/office/department/${data.dept.code}/tlep/${c.id}`} className="inline-flex h-8 items-center gap-1 rounded-lg bg-[#0b244f] px-3 text-xs font-semibold text-white">
                              {c.state === "submitted" ? <ClipboardCheck className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                              {c.state === "submitted" ? "Review" : "View"}
                            </Link>
                            <a href={`/office/department/${data.dept.code}/tlep/${c.id}/word`} className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-semibold text-[#0b244f]">
                              <Download className="h-3.5 w-3.5" /> Word
                            </a>
                          </div>
                        )}
                      </td>
                    </tr>
                  )))}
                </tbody>
              </table>
            </div>
          ) : <p className="px-5 py-4 text-sm text-slate-500">No courses yet.</p>}
        </SpotlightCard>
      ))}
    </div>
  );
}
