import * as React from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import { Download, LogIn, Share2 } from "lucide-react";
import { PageSkeleton } from "@/components/ui/skeleton";
import { api, downloadFile, fmtWhen } from "@/lib/api";
import { useNews } from "@/components/AppShell";
import { SpotlightCard } from "@/components/ui/spotlight-card";
import { Notice, PageHead, PanelHead, StatusRail } from "@/components/ui/page";
import { buttonVariants } from "@/components/ui/button";
import { ScoreBar, type Score } from "@/components/ui/animated-progress";
import { StatusPill } from "@/components/ui/status-pill";
import { DoneBar, type Done } from "@/components/Guide";
import { StackedStatusBar, type StatusCounts } from "@/components/ui/status-legend";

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
    <div className="grid grid-cols-1 gap-6">
      <PageHead back={{ to: `/office${back}`, label: "All departments" }} title={data.dept.name}
        actions={<>
          <a href={`/office/as/${data.dept.code}`} target="_blank" rel="noopener" title="Opens in a new tab. No password needed." className={buttonVariants({ variant: "ghost" })}><LogIn className="h-4 w-4" /> Log in as department</a>
          <Link to={`/office/department/${data.dept.code}/report`} className={buttonVariants({ variant: "ghost" })}><Share2 className="h-4 w-4" /> Report to share</Link>
        </>}>
        {[data.dept.campus, data.dept.school, data.dept.faculty].filter(Boolean).join(", ")}
        {!missingEmail && <span className="block text-sm break-words">SPOC {data.dept.spoc}, HoD {data.dept.hod}</span>}
      </PageHead>

      {missingEmail && <Notice tone="warn">{!data.dept.spoc && !data.dept.hod ? "The emails of the SPOC and the HoD are" : data.dept.spoc ? "The email of the HoD is" : "The email of the SPOC is"} missing. The department adds {!data.dept.spoc && !data.dept.hod ? "them" : "it"} on its first page; without {!data.dept.spoc && !data.dept.hod ? "them" : "it"} your reply cannot be mailed.</Notice>}

      <StatusRail counts={data.n} active={filter} onSelect={setFilter}>
        {data.n.all ? <><b className="text-slate-900 tabular-nums">{data.n.percent}% approved</b> of {data.n.all} TLEP{data.n.all > 1 ? "s" : ""}. Press a status to see only those.</> : "No TLEP yet."}
      </StatusRail>

      {data.unmet.length > 0 && (
        <SpotlightCard>
          <PanelHead title="Points most often not met" />
          <ul className="divide-y divide-[#e3edfd] border-t border-[#e3edfd] text-sm">
            {data.unmet.map(([no, point, k]) => (
              <li key={no} className="flex items-center justify-between gap-4 px-5 py-2.5">
                <span><strong className="text-[#12408f]">{no}.</strong> {point}</span>
                <span className="whitespace-nowrap font-semibold text-[#a35f00] tabular-nums">{k} course{k > 1 ? "s" : ""}</span>
              </li>
            ))}
          </ul>
        </SpotlightCard>
      )}

      {data.programmes.filter((p) => p.n.all).map((p) => {
        const rows = p.sems.flatMap((s) => s.rows.map((c) => ({ ...c, sem: s.semester })))
          .filter((c) => filter === "all" || c.state === filter);
        return (
          <SpotlightCard key={p.code} className="overflow-hidden">
            <PanelHead title={p.name} note={`${p.code}, ${p.n.approved} of ${p.n.all} approved`}>
              <div className="w-full sm:w-44"><StackedStatusBar counts={p.n} height="h-2" /></div>
            </PanelHead>
            {rows.length ? (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-[#f3f8ff] text-[13px] font-semibold text-slate-700">
                    <tr><th className="hidden w-16 px-4 py-2 text-center sm:table-cell">Sem</th><th className="px-3 py-2 text-left">Course</th><th className="px-3 py-2 text-left">Status</th><th className="hidden px-3 py-2 text-left md:table-cell">Last saved</th><th className="px-3 py-2 text-right sm:px-5">Action</th></tr>
                  </thead>
                  <tbody className="divide-y divide-[#e3edfd]">
                    {rows.map((c) => (
                      <tr key={`${c.sem}-${c.course_code}`} className={c.state === "submitted" ? "bg-amber-50/50 hover:bg-amber-50" : "hover:bg-[#f7faff]"}>
                        <td className="hidden px-4 py-3.5 text-center tabular-nums sm:table-cell">{c.sem}</td>
                        <td className="px-3 py-3.5">
                          {c.id ? <Link to={`/office/department/${data.dept.code}/tlep/${c.id}`} className="text-[15px] font-semibold text-[#0f2350] hover:text-[#1d56c4] hover:underline">{c.course_title}</Link> : <span className="text-[15px] font-semibold text-[#0f2350]">{c.course_title}</span>}
                          <span className="mt-0.5 block text-[13px] text-slate-600">{c.course_code}</span>
                          <span className="block text-xs text-slate-600 sm:hidden">Semester {c.sem}</span>
                        </td>
                        <td className="px-3 py-3.5">
                          <StatusPill state={c.state} />
                          {c.score && <div className="mt-1.5 max-w-[210px]"><ScoreBar score={c.score} /></div>}
                          {c.done && !c.score && c.state !== "approved" && c.state !== "submitted" && <div className="mt-1.5 max-w-[230px]"><DoneBar done={c.done} tight /></div>}
                        </td>
                        <td className="hidden px-3 py-3.5 text-[13px] text-slate-600 md:table-cell">{c.id ? <>{c.updated_by}<br />{fmtWhen(c.updated_at)}</> : "–"}</td>
                        <td className="px-3 py-3.5 text-right whitespace-nowrap sm:px-5">
                          {c.id ? (
                            <div className="inline-flex gap-1.5">
                              <Link to={`/office/department/${data.dept.code}/tlep/${c.id}`} aria-label={`${c.state === "submitted" ? "Review" : "View"} ${c.course_code}`} className={buttonVariants({ variant: c.state === "submitted" ? "primary" : "ghost", size: "sm" })}>{c.state === "submitted" ? "Review" : "View"}</Link>
                              <a href={`/office/department/${data.dept.code}/tlep/${c.id}/word`} onClick={(e) => { e.preventDefault(); downloadFile(`/office/department/${data.dept.code}/tlep/${c.id}/word`, `${c.course_code}.docx`).catch(() => {}); }} className={`${buttonVariants({ variant: "ghost", size: "sm" })} max-sm:hidden`}><Download className="h-4 w-4" /> Word</a>
                            </div>
                          ) : (
                            <span className="text-xs text-slate-500">Not opened</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="px-5 py-4 text-sm text-slate-600">No courses with this status.</p>
            )}
          </SpotlightCard>
        );
      })}
      {none.length > 0 && filter === "all" && (
        <SpotlightCard>
          <PanelHead title={none.length < data.programmes.length ? "Programmes with no TLEP yet" : "Programmes"} note={String(none.length)} />
          <ul className="divide-y divide-[#e3edfd] border-t border-[#e3edfd] text-sm">
            {none.map((p) => <li key={p.code} className="px-5 py-2.5 text-slate-800">{p.name} <span className="ml-1 text-[13px] text-slate-600">{p.code}</span>{p.added && <span className="ml-2 rounded-full border border-blue-200 bg-blue-50 px-2 py-0.5 text-xs font-semibold text-blue-800">Added by the department</span>}</li>)}
          </ul>
        </SpotlightCard>
      )}
    </div>
  );
}
