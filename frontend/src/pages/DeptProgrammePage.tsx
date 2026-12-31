import * as React from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Download, Eye, Pen, Plus, Trash2 } from "lucide-react";
import { PageSkeleton } from "@/components/ui/skeleton";
import { api, ApiError, downloadFile, fmtWhen } from "@/lib/api";
import { useApp } from "@/components/AppShell";
import { SpotlightCard } from "@/components/ui/spotlight-card";
import { StatusPill } from "@/components/ui/status-pill";
import { DoneBar, type Done } from "@/components/Guide";
import { PageHead, PanelHead } from "@/components/ui/page";
import { Button, buttonVariants } from "@/components/ui/button";

interface CourseRow { id?: number; course_code: string; course_title: string; state: string; done?: Done | null; sent_at?: string; updated_by?: string; updated_at?: string; }
interface ProgData { programme: { code: string; name: string; n: { all: number; submitted: number; approved: number }; sems: { semester: number; batch: string; rows: CourseRow[] }[] } }

export default function DeptProgrammePage() {
  const { code } = useParams();
  const nav = useNavigate();
  const { term, toast } = useApp();
  const [data, setData] = React.useState<ProgData | null>(null);

  const load = React.useCallback(async () => {
    setData(await api<ProgData>(`/api/dept/programme/${code}`));
  }, [code]);

  React.useEffect(() => { load(); }, [load]);

  if (!data) return <PageSkeleton kind="table" label="Loading programme…" />;
  const p = data.programme;

  async function start(courseCode: string) {
    const fd = new FormData();
    fd.append("programme", p.code);
    fd.append("course", courseCode);
    const r = await api<{ id: number }>("/api/dept/open", { form: fd });
    nav(`/department/tlep/${r.id}`);
  }

  async function remove(id: number, cc: string) {
    if (!window.confirm(`Remove the TLEP of ${cc}? Everything filled in it will be deleted.`)) return;
    try {
      await api(`/api/dept/tlep/${id}`, { method: "DELETE" });
      toast(`${cc} removed.`, "success");
      load();
    } catch (ex) {
      toast(ex instanceof ApiError ? ex.message : "Could not remove.", "error");
    }
  }

  return (
    <div className="grid grid-cols-1 gap-5">
      <PageHead back={{ to: "/department", label: "All programmes" }} title={p.name}>
        {p.n.all ? `${p.n.submitted + p.n.approved} of ${p.n.all} submitted, ${p.n.approved} approved` : "No TLEP yet"}. {term.year}, {term.name}.
      </PageHead>

      {p.sems.map((s) => (
        <SpotlightCard key={s.semester} className="overflow-hidden">
          <PanelHead title={`Semester ${s.semester}`} note={`Batch ${s.batch}`} />
          {s.rows.length ? (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-[#f3f8ff] text-left text-[13px] font-semibold text-slate-700">
                  <tr><th className="px-3 py-2.5 sm:px-5">Course</th><th className="px-1.5 py-2.5 sm:px-3">Status</th><th className="hidden px-3 py-2.5 md:table-cell">Last saved</th><th className="px-3 py-2.5 sm:px-5 text-right">Actions</th></tr>
                </thead>
                <tbody className="divide-y divide-[#e3edfd]">
                  {s.rows.map((c) => (
                    <tr key={c.course_code} className="hover:bg-[#f7faff]">
                      <td className="px-3 py-3.5 sm:px-5">
                        {c.id ? <Link to={`/department/tlep/${c.id}`} className="text-[15px] font-semibold text-[#0f2350] hover:text-[#1d56c4] hover:underline">{c.course_title}</Link> : <span className="text-[15px] font-semibold text-[#0f2350]">{c.course_title}</span>}
                        <span className="mt-0.5 block text-[13px] text-slate-600">{c.course_code}</span>
                      </td>
                      <td className="px-1.5 py-3.5 sm:px-3"><StatusPill state={c.state} />{c.done && c.state !== "approved" && <div className="mt-1.5 max-w-[230px]"><DoneBar done={c.done} tight /></div>}</td>
                      <td className="hidden px-3 py-3.5 text-[13px] text-slate-600 md:table-cell">{c.id ? <>{c.updated_by}<br />{fmtWhen(c.updated_at)}</> : "–"}</td>
                      <td className="px-3 py-3.5 sm:px-5 text-right whitespace-nowrap">
                        {c.id ? (
                          <div className="inline-flex flex-col items-end gap-1.5 sm:flex-row sm:items-center">
                            <Button size="sm" variant={c.state === "draft" || c.state === "returned" ? "primary" : "ghost"} onClick={() => nav(`/department/tlep/${c.id}`)}>
                              {c.state === "draft" || c.state === "returned" ? <Pen className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                              {c.state === "draft" ? "Fill" : c.state === "returned" ? "Correct" : "View"}
                            </Button>
                            <a href={`/department/tlep/${c.id}/word`} onClick={(e) => { e.preventDefault(); downloadFile(`/department/tlep/${c.id}/word`, `${c.course_code}.docx`).catch((ex) => toast(ex instanceof Error ? ex.message : "Download failed.", "error")); }} className={`${buttonVariants({ variant: "ghost", size: "sm" })} max-sm:hidden`}>
                              <Download className="h-3.5 w-3.5" /> Word
                            </a>
                            {!c.sent_at && (
                              <Button variant="ghost" size="icon" onClick={() => remove(c.id!, c.course_code)} aria-label={`Remove ${c.course_code}`}>
                                <Trash2 className="h-3.5 w-3.5 text-red-600" />
                              </Button>
                            )}
                          </div>
                        ) : (
                          <Button size="sm" variant="ghost" onClick={() => start(c.course_code)}>
                            <Plus className="h-3.5 w-3.5" /> Start
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="grid-paper border-t border-[#e3edfd] flex flex-wrap items-center justify-between gap-3 px-5 py-5 text-sm text-slate-600">
              <span>No course in this semester yet.</span>
              <Link to={`/department?programme=${encodeURIComponent(p.code)}#fill`} className={buttonVariants({ variant: "ghost" })}><Plus className="h-4 w-4" /> Fill the first TLEP</Link>
            </div>
          )}
        </SpotlightCard>
      ))}
    </div>
  );
}
