import * as React from "react";
import { Link, useLocation } from "react-router-dom";
import { ArrowRight, CheckCircle2, ChevronRight, X } from "lucide-react";
import { PageSkeleton } from "@/components/ui/skeleton";
import { api, fmtWhen } from "@/lib/api";
import { useNews } from "@/components/AppShell";
import { SpotlightCard } from "@/components/ui/spotlight-card";
import { PageHead, PanelHead, StatusRail } from "@/components/ui/page";
import { Button, buttonVariants } from "@/components/ui/button";
import { ProgressBar, ScoreBar, type Score } from "@/components/ui/animated-progress";
import { StatusPill } from "@/components/ui/status-pill";
import { type StatusCounts } from "@/components/ui/status-legend";
import { DepartmentFilter, DepartmentRows, useDepartmentGroups } from "@/components/DepartmentGroups";

interface OfficeHome {
  n: StatusCounts & { percent: number; done: number; filled: number };
  inbox: { id: number; dept: string; dept_name: string; campus: string; course_code: string; course_title: string; programme: string; semester: number; sent_at: string; seen_at?: string; score?: Score }[];
  table: { dept: { code: string; name: string; campus: string; school: string; faculty: string }; n: StatusCounts & { percent: number; done: number; filled: number } }[];
}

type FilterKey = "all" | "submitted" | "returned" | "draft" | "approved" | "new";
const FILTER_NAME: Record<FilterKey, string> = { all: "", submitted: "To review", returned: "Sent back", draft: "In progress", approved: "Approved", new: "Not started" };

export default function OfficeHomePage() {
  const here = useLocation().search;          // the faculty chosen: "All departments" comes back to it
  const [data, setData] = React.useState<OfficeHome | null>(null);
  const [filter, setFilter] = React.useState<FilterKey>("all");
  const groups = useDepartmentGroups(data?.table || [], (r) => r.dept, (r) => filter === "all" || r.n[filter] > 0);

  const load = () => api<OfficeHome>("/api/office/home").then(setData).catch(() => { /* the next news tries again */ });
  React.useEffect(() => { load(); }, []);
  useNews(load);

  if (!data) return <PageSkeleton kind="office" label="Loading Office dashboard…" />;

  const byFaculty = [...new Set(data.table.map((r) => (r.dept.campus === "Kochi Campus" ? "Kochi Campus" : r.dept.faculty || "Other departments")))].map((name) => {
    const mine = data.table.filter((r) => (r.dept.campus === "Kochi Campus" ? "Kochi Campus" : r.dept.faculty || "Other departments") === name);
    const all = mine.reduce((a, r) => a + r.n.all, 0), filled = mine.reduce((a, r) => a + r.n.filled, 0);
    return { name, all, done: all ? Math.round(filled / all) : 0, begun: mine.filter((r) => r.n.all > r.n.new).length, of: mine.length };
  }).sort((a, b) => b.done - a.done || a.name.localeCompare(b.name));

  const cell = (n: number, cls: string) => <span className={n > 0 ? `text-[15px] font-bold ${cls}` : "text-slate-400"}>{n}</span>;

  const nextStep = (n: StatusCounts) => {
    if (n.submitted > 0) return <span className={buttonVariants({ size: "sm" })}>Review {n.submitted} <ArrowRight className="h-4 w-4" /></span>;
    if (n.all > 0 && n.approved === n.all) return <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#0a7d4b]"><CheckCircle2 className="h-4 w-4" /> Complete</span>;
    return <span className="inline-flex items-center gap-1 text-sm text-slate-600">{n.returned > 0 ? "Correcting" : n.draft > 0 ? "Filling" : "Not started"} <ChevronRight className="h-4 w-4 text-[#7f9cc9]" /></span>;
  };

  return (
    <div className="grid grid-cols-1 gap-6">
      <PageHead title={data.inbox.length ? `${data.inbox.length} TLEP${data.inbox.length > 1 ? "s" : ""} to review` : "Nothing to review now"}>
        {data.inbox.length ? "Open one, check its points, then approve it or send it back." : "TLEPs come here by themselves when a department submits them."}
      </PageHead>

      {data.inbox.length > 0 && (
        <SpotlightCard className="overflow-hidden">
          <ul className="divide-y divide-[#e3edfd]">
            {data.inbox.slice(0, 12).map((r, i) => (
              <li key={r.id} className="grid items-center gap-x-6 gap-y-3 px-4 py-4 sm:px-5 md:grid-cols-[minmax(0,1fr)_220px_132px]">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link to={`/office/department/${r.dept}/tlep/${r.id}`} className="text-[15px] font-semibold text-[#0f2350] hover:text-[#1d56c4] hover:underline">{r.course_title}</Link>
                    {!r.seen_at && <StatusPill state="submitted" label="New" />}
                  </div>
                  <div className="mt-0.5 text-[13px] text-slate-600">{r.course_code}, {r.programme}, Semester {r.semester}</div>
                  <div className="text-[13px] text-slate-600">{r.dept_name}, {r.campus}. Sent {fmtWhen(r.sent_at)}</div>
                </div>
                <div>{r.score && <ScoreBar score={r.score} />}</div>
                <Link to={`/office/department/${r.dept}/tlep/${r.id}`} aria-label={`${i === 0 ? "Review next" : "Review"}: ${r.course_code}`} className={buttonVariants({ variant: i === 0 ? "primary" : "ghost" })}>{i === 0 ? "Review next" : "Review"}</Link>
              </li>
            ))}
          </ul>
          {data.inbox.length > 12 && <p className="border-t border-[#e3edfd] px-5 py-3 text-sm text-slate-600">And {data.inbox.length - 12} more. They move up as you finish these.</p>}
        </SpotlightCard>
      )}

      <StatusRail counts={data.n} active={filter} onSelect={(k) => setFilter(k as FilterKey)}>
        {filter === "all"
          ? <><b className="text-slate-900 tabular-nums">{data.n.percent}% approved</b> of {data.n.all} TLEPs. Press a status to see only its departments.</>
          : <>The list of departments shows only those with “{FILTER_NAME[filter]}”. <button type="button" onClick={() => setFilter("all")} className="font-semibold text-[#1d56c4] underline">Show all</button></>}
      </StatusRail>

      <SpotlightCard>
        <PanelHead title={`${data.n.done}% of the TLEPs is filled`} note="By faculty. Press one to see its departments." />
        <ul className="grid gap-x-6 gap-y-1 px-2 pb-3 sm:grid-cols-2 sm:px-3 lg:grid-cols-3">
          {byFaculty.map((f) => (
            <li key={f.name}>
              <button type="button" onClick={() => { groups.choose(f.name); document.getElementById("departments")?.scrollIntoView({ behavior: "smooth" }); }} className="grid w-full gap-1.5 rounded-xl p-2 text-left transition-colors hover:bg-[#f3f8ff] focus-visible:outline-2 focus-visible:outline-[#2563eb]">
                <span className="flex items-end justify-between gap-3 text-sm font-semibold leading-snug text-[#0f2350]"><span>{f.name.replace(/^Faculty of /, "")}</span><span className="tabular-nums">{f.done}%</span></span>
                <ProgressBar value={f.done} />
                <span className="text-[13px] text-slate-600">{f.begun} of {f.of} departments have begun</span>
              </button>
            </li>
          ))}
        </ul>
      </SpotlightCard>

      <SpotlightCard id="departments" className="scroll-mt-20 overflow-hidden">
        <PanelHead title="Departments" note={groups.shown.length === data.table.length ? `All ${data.table.length}` : `${groups.shown.length} of ${data.table.length}`}>
          {filter !== "all" && <Button variant="ghost" size="sm" onClick={() => setFilter("all")}>{FILTER_NAME[filter]} <X className="h-4 w-4" /></Button>}
        </PanelHead>
        <DepartmentFilter g={groups} />
        <div>
          <table className="w-full text-sm">
            <thead className="bg-[#f3f8ff] text-[13px] font-semibold text-slate-700">
              <tr>
                <th className="px-4 py-2.5 text-left sm:px-5">Department</th>
                <th className="hidden w-36 px-3 py-2.5 text-left md:table-cell">Filled</th>
                {["TLEPs", "Not started", "In progress", "To review", "Sent back", "Approved"].map((h) => <th key={h} className="hidden px-2 py-2.5 text-right lg:table-cell">{h}</th>)}
                <th className="px-4 py-2.5 text-right sm:px-5">Next</th>
              </tr>
            </thead>
            <DepartmentRows g={groups} cols={9} onClear={() => { setFilter("all"); groups.setFind(""); groups.choose(""); }} row={(x) => (
                <tr key={x.dept.code} className="border-t border-[#e3edfd] transition-colors hover:bg-[#f3f8ff]">
                  <td className="px-4 py-3 sm:px-5">
                    <Link to={`/office/department/${x.dept.code}`} state={{ back: here }} className="text-[15px] font-semibold text-[#0f2350] hover:text-[#1d56c4] hover:underline">{x.dept.name}</Link>
                    <div className="mt-0.5 text-[13px] text-slate-600">{x.dept.campus}{x.dept.campus && ", "}{x.dept.code}</div>
                    {x.n.all > 0 && <div className="mt-1 text-[13px] text-slate-600 lg:hidden">{x.n.all} TLEP{x.n.all > 1 ? "s" : ""}, {x.n.done}% filled, {x.n.approved} approved{x.n.returned > 0 && `, ${x.n.returned} sent back`}</div>}
                  </td>
                  <td className="hidden px-3 py-3 md:table-cell">
                    {x.n.all > 0 ? <span className="grid gap-1"><ProgressBar value={x.n.done} /><span className="text-[13px] text-slate-600 tabular-nums">{x.n.done}%</span></span> : <span className="text-[13px] text-slate-600">No TLEP yet</span>}
                  </td>
                  {([[x.n.all, "text-[#0f2350]"], [x.n.new, "text-slate-700"], [x.n.draft, "text-[#1d56c4]"], [x.n.submitted, "text-[#a35f00]"], [x.n.returned, "text-[#b02a2a]"], [x.n.approved, "text-[#0a7d4b]"]] as const).map(([n, cls], i) => (
                    <td key={i} className="hidden px-2 py-3 text-right tabular-nums lg:table-cell">{cell(n, cls)}</td>
                  ))}
                  <td className="px-4 py-3 text-right whitespace-nowrap sm:px-5">
                    <Link to={`/office/department/${x.dept.code}`} state={{ back: here }} aria-label={`Open ${x.dept.name}`}>{nextStep(x.n)}</Link>
                  </td>
                </tr>
              )} />
          </table>
        </div>
      </SpotlightCard>
    </div>
  );
}
