import * as React from "react";
import { Link, useParams } from "react-router-dom";
import { Check, Copy, Link2, Printer } from "lucide-react";
import { PageSkeleton } from "@/components/ui/skeleton";
import { api, ApiError, fmtWhen, type Term } from "@/lib/api";
import { useApp } from "@/components/AppShell";
import { SpotlightCard } from "@/components/ui/spotlight-card";
import { ScoreBar, type Score } from "@/components/ui/animated-progress";
import { StatusPill } from "@/components/ui/status-pill";
import { type StatusCounts } from "@/components/ui/status-legend";
import { PageHead, PanelHead, PointGrid, StatusRail } from "@/components/ui/page";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

interface Point { item_no: number; component: string; status: string; note: string; }
interface TlepReport {
  kind: "tlep"; term: Term; dept: { name: string; campus: string }; state: string; statuses: Record<string, string>; score: Score;
  course_code: string; course_title: string; programme_name: string; semester: number; checked_at: string;
  kinds: { name: string; score: Score }[];
  sections: { name: string; score: Score; points: Point[] }[];
}
interface DeptReport {
  kind: "dept"; term: Term; dept: { name: string; faculty: string; school: string; campus: string }; n: StatusCounts & { percent: number };
  unmet: { item_no: number; component: string; courses: number }[];
  programmes: { code: string; name: string; n: StatusCounts; courses: { semester: number; course_code: string; course_title: string; state: string; score: Score | null }[] }[];
}
type Report = TlepReport | DeptReport;

const MARK: Record<string, string> = {
  yes: "border-emerald-200 bg-emerald-50 text-emerald-800",
  na: "border-[#d3e2fa] bg-slate-100 text-slate-600",
  partially: "border-amber-300 bg-amber-50 text-amber-800",
  no: "border-red-200 bg-red-50 text-red-800",
  "": "border-blue-200 bg-blue-50 text-blue-800",
};
const Mark = ({ status, names }: { status: string; names: Record<string, string> }) => (
  <span className={`inline-flex h-fit w-[84px] shrink-0 justify-center rounded-md border px-2 py-1 text-[13px] font-semibold leading-none ${MARK[status] || MARK[""]}`}>
    {names[status] || "To check"}
  </span>
);

/** A card whose `className` lays out what is in it. */
const Card = ({ className, outer, children }: { className: string; outer?: string; children: React.ReactNode }) => (
  <SpotlightCard className={outer}><div className={className}>{children}</div></SpotlightCard>
);

/** A report. `from`: whose page it is; "shared" is the page a link opens, for anyone, with nothing but the report. */
export default function ReportPage({ from }: { from: "office" | "department" | "shared" }) {
  const { code, id, token } = useParams();
  const { toast } = useApp();
  const [report, setReport] = React.useState<Report | null>(null);
  const [link, setLink] = React.useState("");
  const [back, setBack] = React.useState("");
  const [wrong, setWrong] = React.useState("");
  const [copied, setCopied] = React.useState(false);
  const [open, setOpen] = React.useState(false);          // every section, for printing
  const box = React.useRef<HTMLInputElement>(null);
  const what = id ? `tlep/${id}` : `dept/${code}`;
  const url = from === "shared" ? `/api/shared/${token}` : from === "department" ? `/api/dept/tlep/${id}/report` : `/api/office/report/${what}`;

  React.useEffect(() => {
    api<{ report: Report; link?: string; back?: string }>(url)
      .then((r) => { setReport(r.report); setLink(r.link || ""); setBack(r.back || ""); })
      .catch((ex) => setWrong(ex instanceof ApiError ? ex.message : "The report could not be opened. Please try again."));
  }, [url]);

  React.useEffect(() => {
    const before = () => setOpen(true), after = () => setOpen(false);
    window.addEventListener("beforeprint", before);
    window.addEventListener("afterprint", after);
    return () => { window.removeEventListener("beforeprint", before); window.removeEventListener("afterprint", after); };
  }, []);

  if (wrong) return <SpotlightCard className="p-8 text-center text-sm text-slate-600">{wrong}</SpotlightCard>;
  if (!report) return <PageSkeleton kind="report" label="Opening the report…" />;

  async function setOn(on: boolean) {
    try {
      const r = await api<{ link: string }>(`/api/office/report/${what}/link`, { body: { on } });
      setLink(r.link);
      toast(on ? "The link is ready. Anyone who has it can read this report." : "The link is stopped. It no longer opens.", "success");
    } catch (ex) {
      toast(ex instanceof ApiError ? ex.message : "That did not work. Please try again.", "error");
    }
  }

  async function copy() {
    box.current?.select();
    try { await navigator.clipboard.writeText(link); } catch { document.execCommand("copy"); }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  }

  const title = report.kind === "tlep" ? "TLEP review report" : `${report.dept.name}: TLEP report`;

  return (
    <div className="grid gap-5">
      <PageHead back={from !== "shared" && back ? { to: back, label: "Back" } : undefined} title={title}>
        {[report.kind === "dept" && report.dept.faculty, report.kind === "dept" && report.dept.school, report.dept.campus, report.term.year, report.term.name].filter(Boolean).join(", ")}
      </PageHead>

      {from !== "shared" && (
        <Card outer="no-print" className="flex flex-wrap items-end justify-between gap-3 p-4">
          {from === "office" ? (link ? (
            <div className="grid min-w-0 flex-1 gap-1.5">
              <label htmlFor="share-link" className="text-[13px] font-semibold text-slate-700">Anyone with this link can read the report, without a login</label>
              <div className="flex flex-wrap gap-2">
                <Input id="share-link" ref={box} readOnly value={link} className="min-w-0 flex-1 basis-60" onFocus={(e) => e.target.select()} />
                <Button onClick={copy}>{copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />} {copied ? "Copied" : "Copy"}</Button>
                <Button variant="ghost" onClick={() => setOn(false)}>Stop the link</Button>
              </div>
            </div>
          ) : (
            <div className="flex flex-1 flex-wrap items-center gap-3">
              <p className="text-sm text-slate-600">Only the Office can open this report. Make a link to share it with anyone.</p>
              <Button onClick={() => setOn(true)}><Link2 className="h-4 w-4" /> Make a link to share</Button>
            </div>
          )) : <p className="text-sm text-slate-600">What the 53-point check says about this TLEP.</p>}
          <Button variant="ghost" onClick={() => { setOpen(true); window.setTimeout(() => window.print(), 80); }}>
            <Printer className="h-4 w-4" /> Print or save as PDF
          </Button>
        </Card>
      )}

      {report.kind === "tlep" ? <OneTlep r={report} open={open} /> : <OneDepartment r={report} />}
    </div>
  );
}

function OneTlep({ r, open }: { r: TlepReport; open: boolean }) {
  const points = r.sections.flatMap((s) => s.points).sort((a, b) => a.item_no - b.item_no);
  const bad = points.filter((p) => p.status === "no" || p.status === "partially"), left = points.filter((p) => !p.status);
  return (
    <>
      <Card className="flex flex-wrap items-center justify-between gap-5 p-5">
        <div className="min-w-0">
          <h2 className="text-xl font-bold text-[#12408f]">{r.course_title}</h2>
          <p className="text-sm text-slate-600">{r.course_code}, {r.programme_name}, Semester {r.semester}</p>
          <p className="text-sm text-slate-600">{r.dept.name}</p>
          <p className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-600">
            <StatusPill state={r.state} label={r.state === "submitted" ? "With the Office" : r.state === "draft" ? "Being edited again" : undefined} />
            Checked {fmtWhen(r.checked_at)}
            {(r.state === "returned" || r.state === "draft") && "; corrections since then are not in this report"}
          </p>
        </div>
        <div className="shrink-0">
          <b className="text-[44px] font-bold leading-none tracking-[-0.03em] text-[#12408f] tabular-nums">{r.score.met}</b>
          <span className="ml-2 text-[15px] text-slate-600">of {r.score.all} points met</span>
        </div>
        <PointGrid points={points} className="w-full" />
      </Card>

      <div className="grid gap-4 sm:grid-cols-2">
        {r.kinds.map((k) => (
          <Card key={k.name} className="grid gap-3 p-5">
            <h3 className="text-[17px] font-bold text-[#12408f]">{k.name}</h3>
            <ScoreBar score={k.score} big />
          </Card>
        ))}
      </div>

      <List title={`To correct (${bad.length})`} empty={left.length ? "Nothing so far." : "Nothing."} points={bad} names={r.statuses} />
      {left.length > 0 && <List title={`For the Office to check (${left.length})`} points={left} names={r.statuses} />}

      <h2 className="text-xl font-bold text-[#12408f]">Every point, by section</h2>
      <div className="grid gap-3">
        {r.sections.map((s) => (
          <details key={`${s.name}${open}`} open={open || s.score.bad > 0} className="rounded-2xl border border-[#d3e2fa] bg-white">
            <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-3 px-5 py-3 text-sm font-bold text-[#12408f]">
              {s.name}<span className="text-xs font-medium text-slate-600 tabular-nums">{s.score.met} of {s.score.all} met</span>
            </summary>
            <ul className="divide-y divide-[#e3edfd] border-t border-[#e3edfd]">
              {s.points.map((p) => (
                <li key={p.item_no} className="flex items-start justify-between gap-4 px-5 py-2.5 text-sm">
                  <span className="text-slate-800">{p.item_no}. {p.component}</span><Mark status={p.status} names={r.statuses} />
                </li>
              ))}
            </ul>
          </details>
        ))}
      </div>
    </>
  );
}

function List({ title, points, names, empty }: { title: string; points: Point[]; names: Record<string, string>; empty?: string }) {
  return (
    <SpotlightCard>
      <PanelHead title={title} />
      {points.length ? (
        <ul className="divide-y divide-[#e3edfd] border-t border-[#e3edfd]">
          {points.map((p) => (
            <li key={p.item_no} className="flex items-start gap-3 px-5 py-3 text-sm">
              <Mark status={p.status} names={names} />
              <div className="min-w-0"><strong className="text-slate-900">{p.item_no}. {p.component}</strong>
                {p.note && <div className="break-words text-slate-600">{p.note}</div>}</div>
            </li>
          ))}
        </ul>
      ) : <p className="px-5 py-4 text-sm text-slate-600">{empty}</p>}
    </SpotlightCard>
  );
}

function OneDepartment({ r }: { r: DeptReport }) {
  return (
    <>
      <StatusRail counts={r.n}><b className="text-slate-900 tabular-nums">{r.n.percent}% approved</b> of {r.n.all} TLEP{r.n.all === 1 ? "" : "s"}.</StatusRail>
      {r.unmet.length > 0 && (
        <SpotlightCard>
          <PanelHead title="Points most often to correct" />
          <ul className="divide-y divide-[#e3edfd] text-sm">
            {r.unmet.map((u) => (
              <li key={u.item_no} className="flex items-center justify-between gap-4 px-5 py-2.5">
                <span><strong className="text-[#12408f]">{u.item_no}.</strong> {u.component}</span>
                <span className="shrink-0 font-semibold text-[#a35f00] tabular-nums">{u.courses} course{u.courses > 1 ? "s" : ""}</span>
              </li>
            ))}
          </ul>
        </SpotlightCard>
      )}
      {r.programmes.map((p) => (
        <SpotlightCard key={p.code}>
          <PanelHead title={p.name} note={`${p.n.approved} of ${p.n.all} approved`} />
          <ul className="divide-y divide-[#e3edfd] border-t border-[#e3edfd]">
            {p.courses.map((c) => (
              <li key={`${c.semester}${c.course_code}`} className="grid gap-2 px-5 py-3 text-sm sm:grid-cols-[60px_minmax(0,1fr)_120px_220px] sm:items-center">
                <span className="text-xs text-slate-600">Sem {c.semester}</span>
                <span><span className="block font-semibold text-[#0f2350]">{c.course_title}</span><span className="text-[13px] text-slate-600">{c.course_code}</span></span>
                <span><StatusPill state={c.state} /></span>
                {c.score ? <ScoreBar score={c.score} /> : <span className="text-xs text-slate-500">Not submitted yet</span>}
              </li>
            ))}
          </ul>
        </SpotlightCard>
      ))}
      {!r.programmes.length && <p className="text-sm text-slate-600">No courses yet.</p>}
    </>
  );
}
