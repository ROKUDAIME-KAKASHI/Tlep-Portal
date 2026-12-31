import * as React from "react";
import { Link, useLocation } from "react-router-dom";
import { ChevronDown, Download } from "lucide-react";
import { PageSkeleton } from "@/components/ui/skeleton";
import { api, ApiError, downloadFile } from "@/lib/api";
import { useApp, useNews } from "@/components/AppShell";
import { SpotlightCard } from "@/components/ui/spotlight-card";
import { PageHead, PanelHead } from "@/components/ui/page";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/input";
import { ProgressBar } from "@/components/ui/animated-progress";
import { DepartmentFilter, DepartmentRows, useDepartmentGroups, type Dept } from "@/components/DepartmentGroups";
import { daysLeft, megabytes, type LastDate, type Track } from "@/components/Tracking";

type Status = Track["status"];
type Row = Track & { dept: Dept & { spoc: string; hod: string } };
interface Pending { table: Row[]; total: Record<"expected" | "opened" | "sent" | "approved" | "returned" | "pending" | "departments", number> & { by: Record<Status, number> }; odd: number; last_date: LastDate | null; files: { files: number; bytes: number; most: number | null } }

const NAME: Record<Status, string> = { counts: "Course counts not given", pending: "TLEPs to come", done: "Complete", none: "No programmes yet" };
const TONE: Record<Status, string> = { counts: "text-[#a35f00]", pending: "text-[#1d56c4]", done: "text-[#0a7d4b]", none: "text-slate-600" };

export default function OfficePendingPage() {
  const { toast } = useApp();
  const here = useLocation().search;
  const [data, setData] = React.useState<Pending | null>(null);
  const [status, setStatus] = React.useState<Status | "">("");
  const [open, setOpen] = React.useState("");
  const [day, setDay] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const groups = useDepartmentGroups(data?.table || [], (r) => r.dept, (r) => !status || r.status === status);

  const load = () => api<Pending>("/api/office/pending").then(setData).catch(() => { /* the next news tries again */ });
  React.useEffect(() => { api<Pending>("/api/office/pending").then((r) => { setData(r); setDay(r.last_date?.date || ""); }).catch(() => {}); }, []);
  useNews(load);

  if (!data) return <PageSkeleton kind="office" label="Loading the pending list…" />;
  const { total, last_date: last } = data;

  async function saveDay(date: string) {
    setBusy(true);
    try {
      const r = await api<{ last_date: LastDate | null }>("/api/office/last-date", { body: { date } });
      setData((d) => d && { ...d, last_date: r.last_date });
      setDay(r.last_date?.date || "");
      toast(r.last_date ? `Last date: ${r.last_date.text}. Every department sees it.` : "The last date is taken away.", "success");
    } catch (ex) { toast(ex instanceof ApiError ? ex.message : "Could not save the date.", "error"); }
    finally { setBusy(false); }
  }

  async function excel() {
    setBusy(true);
    try { await downloadFile("/api/office/pending.xlsx", "TLEP status.xlsx"); }
    catch { toast("The Excel could not be made. Please try again.", "error"); }
    finally { setBusy(false); }
  }

  const percent = total.expected ? Math.floor(100 * total.sent / total.expected) : 0;

  return (
    <div className="grid grid-cols-1 gap-6">
      <PageHead title="Pending TLEPs" actions={<Button onClick={excel} disabled={busy}><Download className="h-4 w-4" /> Download Excel</Button>}>
        What each department still has to submit this even semester.
      </PageHead>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        <SpotlightCard>
          <PanelHead title={total.expected ? `${total.sent} of ${total.expected} TLEPs submitted` : "No course counts yet"}
            note={total.expected ? `${total.pending} still to submit.` : "Each department types how many courses it has, on its first page."} />
          <div className="grid gap-3 px-4 pb-5 text-sm text-slate-700 sm:px-5">
            <ProgressBar value={percent} />
            {total.by.counts > 0 && <p><b className="text-[#a35f00]">{total.by.counts} of {total.departments} departments</b> have not given all their course counts, so the real total is higher.</p>}
            {data.odd > 0 && <p className="text-slate-600">{data.odd} TLEP{data.odd > 1 ? "s" : ""} of odd semesters {data.odd > 1 ? "are" : "is"} not counted here.</p>}
            {data.files.files > 0 && <p className={data.files.most && data.files.bytes > data.files.most * 0.8 ? "font-semibold text-[#b02a2a]" : "text-slate-600"}>{data.files.files} uploaded file{data.files.files > 1 ? "s" : ""} kept, {megabytes(data.files.bytes)}{data.files.most && ` of ${megabytes(data.files.most)}`}.</p>}
          </div>
        </SpotlightCard>

        <SpotlightCard>
          <PanelHead title="Last date" note={last ? `${last.text}. ${daysLeft(last)}.` : "Not set. Departments see it once you save it."} />
          <form onSubmit={(e) => { e.preventDefault(); saveDay(day); }} className="flex flex-wrap items-center gap-2 px-4 pb-5 sm:px-5">
            <Input type="date" value={day} onChange={(e) => setDay(e.target.value)} aria-label="Last date to submit" required className="w-auto min-w-40 flex-1" />
            <Button type="submit" disabled={busy || !day || day === last?.date}>Save</Button>
            {last && <Button type="button" variant="quiet" disabled={busy} onClick={() => saveDay("")}>Take away</Button>}
          </form>
        </SpotlightCard>
      </div>

      <SpotlightCard className="overflow-hidden">
        <PanelHead title="Schools">
          <label className="flex items-center gap-2 text-[13px] font-semibold text-slate-700">Show
            <Select value={status} onChange={(e) => setStatus(e.target.value as Status | "")} className="w-auto">
              <option value="">All departments</option>
              {(Object.keys(NAME) as Status[]).filter((k) => total.by[k] > 0 || k === status).map((k) => <option key={k} value={k}>{NAME[k]} ({total.by[k]})</option>)}
            </Select>
          </label>
        </PanelHead>
        <DepartmentFilter g={groups} />
        <table className="w-full text-sm">
          <thead className="bg-[#f3f8ff] text-[13px] font-semibold text-slate-700">
            <tr>
              <th className="px-4 py-2.5 text-left sm:px-5">Department</th>
              {["Courses", "Submitted", "Still to submit"].map((h) => <th key={h} className="hidden px-3 py-2.5 text-right md:table-cell">{h}</th>)}
              <th className="hidden px-3 py-2.5 text-left md:table-cell">Status</th>
              <th className="px-4 py-2.5 sm:px-5"><span className="sr-only">Details</span></th>
            </tr>
          </thead>
          <DepartmentRows g={groups} cols={6} onClear={() => { setStatus(""); groups.setFind(""); groups.choose(""); }} row={(r) => {
            const code = r.dept.code, on = open === code, known = r.given > 0;
            const wait = r.lines.filter((x) => x.pending !== 0);
            const missing = r.asked - r.given;
            const said = <span className={`font-semibold ${TONE[r.status]}`}>{NAME[r.status]}{r.status === "counts" && r.given > 0 && ` (${missing} of ${r.asked})`}</span>;
            return (
              <React.Fragment key={code}>
                <tr className="border-t border-[#e3edfd] hover:bg-[#f3f8ff]">
                  <td className="px-4 py-3 sm:px-5">
                    <Link to={`/office/department/${code}`} state={{ back: here }} className="text-[15px] font-semibold text-[#0f2350] hover:text-[#1d56c4] hover:underline">{r.dept.name}</Link>
                    <div className="mt-0.5 text-[13px] text-slate-600">{r.dept.campus}, {code}</div>
                    <div className="mt-1 text-[13px] text-slate-600 md:hidden">{known && `${r.sent} of ${r.expected} submitted, ${r.pending} to go. `}{said}</div>
                  </td>
                  <td className="hidden px-3 py-3 text-right tabular-nums md:table-cell">{known ? r.expected : "–"}</td>
                  <td className="hidden px-3 py-3 text-right tabular-nums md:table-cell">{r.sent}</td>
                  <td className="hidden px-3 py-3 text-right text-[15px] font-bold tabular-nums md:table-cell">{known ? r.pending : "–"}</td>
                  <td className="hidden px-3 py-3 md:table-cell">{said}</td>
                  <td className="px-4 py-3 text-right sm:px-5">
                    {wait.length > 0 && <button type="button" aria-expanded={on} aria-label={`${on ? "Hide" : "Show"} what is pending in ${r.dept.name}`} onClick={() => setOpen(on ? "" : code)} className="inline-grid h-10 w-10 place-items-center rounded-[10px] text-[#1d56c4] hover:bg-[#e8f0fe]"><ChevronDown className={`h-5 w-5 transition-transform ${on ? "rotate-180" : ""}`} /></button>}
                  </td>
                </tr>
                {on && (
                  <tr><td colSpan={6} className="bg-[#f7faff] px-4 pb-4 pt-1 sm:px-5">
                    <ul className="divide-y divide-[#e3edfd]">
                      {wait.map((x) => (
                        <li key={`${x.programme}|${x.semester}`} className="flex flex-wrap justify-between gap-x-4 gap-y-0.5 py-2">
                          <span className="min-w-0 text-slate-800">{x.name}, Semester {x.semester}</span>
                          <span className="tabular-nums text-slate-600">{x.pending === null ? <>Count not given{x.opened > 0 && `, ${x.opened} opened`}</> : <><b className="text-slate-900">{x.pending} to go</b>, {x.sent} of {x.expected} submitted</>}</span>
                        </li>
                      ))}
                    </ul>
                  </td></tr>
                )}
              </React.Fragment>
            );
          }} />
        </table>
      </SpotlightCard>
    </div>
  );
}
