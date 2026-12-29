import * as React from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Check, CheckCircle2, RotateCcw, Send } from "lucide-react";
import { api, ApiError, fmtWhen } from "@/lib/api";
import { useApp } from "@/components/AppShell";
import { TlepEditor, type Gap, type TlepData, type TlepSpec } from "@/components/TlepEditor";
import { AnimatedTabs } from "@/components/ui/animated-tabs";
import { SpotlightCard } from "@/components/ui/spotlight-card";
import { Button } from "@/components/ui/button";
import { Input, Select, Textarea } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";

interface Point { item_no: number; section: string; component: string; kind: string; status: string; note: string; hint: string; }
interface Payload {
  dept: { code: string; name: string; spoc: string; hod: string };
  row: { id: number; rev: number; course_code: string; course_title: string; programme_name: string; semester: number; data: TlepData; sent_at?: string; sent_by?: string; approved_at?: string; approved_by?: string; returned?: { at: string; text: string } };
  state: string;
  points: Point[];
  statuses: Record<string, string>;
  spec: TlepSpec;
  gaps: Gap[];
  checks: Gap[];
  word_url: string;
}

export default function OfficeTlepPage() {
  const { code, id } = useParams();
  const nav = useNavigate();
  const { toast } = useApp();
  const [p, setP] = React.useState<Payload | null>(null);
  const [tab, setTab] = React.useState("form");
  const [show, setShow] = React.useState("open");
  const [answers, setAnswers] = React.useState<Record<string, { status: string; note: string }>>({});
  const [mailOpen, setMailOpen] = React.useState(false);
  const [spoc, setSpoc] = React.useState("");
  const [hod, setHod] = React.useState("");
  const [letter, setLetter] = React.useState("");

  const load = React.useCallback(async () => {
    const r = await api<Payload>(`/api/office/department/${code}/tlep/${id}`);
    setP(r);
    setSpoc(r.dept.spoc || "");
    setHod(r.dept.hod || "");
    const init: Record<string, { status: string; note: string }> = {};
    for (const pt of r.points) init[String(pt.item_no)] = { status: pt.status, note: pt.note };
    setAnswers(init);
    if (r.points.length) setTab("checklist");
  }, [code, id]);

  React.useEffect(() => { load(); }, [load]);

  if (!p) return <div className="py-12 text-sm text-slate-500">Opening TLEP…</div>;

  const edit = p.state === "submitted";
  const setA = (no: number, patch: Partial<{ status: string; note: string }>) => {
    setAnswers((prev) => ({ ...prev, [String(no)]: { status: prev[String(no)]?.status || "", note: prev[String(no)]?.note || "", ...patch } }));
  };

  async function act(what: "save" | "approve" | "return", send = false) {
    try {
      const r = await api<{ message?: string; approved?: boolean; returned?: boolean; draft_letter?: string; spoc?: string; hod?: string }>(
        `/api/office/department/${code}/tlep/${id}/review`,
        { body: { rev: p!.row.rev, what, answers, send, spoc, hod, text: letter } }
      );
      if (what === "return" && !send && r.draft_letter) {
        setLetter(r.draft_letter);
        setSpoc(r.spoc || spoc);
        setHod(r.hod || hod);
        setMailOpen(true);
        return;
      }
      toast(r.message || "Saved.", "success");
      setMailOpen(false);
      if (r.approved || r.returned) nav(`/office/department/${code}`);
      else load();
    } catch (ex) {
      toast(ex instanceof ApiError ? ex.message : "Action failed.", "error");
    }
  }

  const openPts = p.points.filter((pt) => !["yes", "na"].includes(answers[String(pt.item_no)]?.status || ""));
  const badCount = p.points.filter((pt) => ["no", "partially"].includes(answers[String(pt.item_no)]?.status || "")).length;
  const metCount = p.points.filter((pt) => ["yes", "na"].includes(answers[String(pt.item_no)]?.status || "")).length;

  return (
    <div className="grid gap-5">
      <div>
        <Link to={`/office/department/${p.dept.code}`} className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-blue-600">
          <ArrowLeft className="h-3.5 w-3.5" /> {p.dept.name}
        </Link>
        <h1 className="mt-1 text-2xl font-bold tracking-tight text-[#0b244f]">{p.row.course_code} · {p.row.course_title}</h1>
        <p className="text-sm text-slate-500">{p.row.programme_name} · Semester {p.row.semester}</p>
      </div>

      {p.state === "approved" && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-5 py-3 text-sm text-emerald-900">
          <strong>Approved</strong> by {p.row.approved_by}, {fmtWhen(p.row.approved_at)}.
        </div>
      )}
      {p.state === "submitted" && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-5 py-3 text-sm text-emerald-900">
          <strong>Submitted</strong> by {p.row.sent_by}, {fmtWhen(p.row.sent_at)}.
        </div>
      )}
      {p.state === "draft" && (
        <div className="rounded-xl border border-orange-200 bg-orange-50 px-5 py-3 text-sm text-orange-900">
          <strong>Not submitted yet.</strong> The checklist opens once the department submits.
        </div>
      )}

      {p.points.length > 0 && (
        <AnimatedTabs
          layoutId="office-tlep-tab"
          active={tab}
          onChange={setTab}
          tabs={[
            { id: "form", label: "TLEP Document" },
            { id: "checklist", label: "Checklist", count: p.points.length },
          ]}
        />
      )}

      {tab === "form" ? (
        <TlepEditor
          data={p.row.data}
          spec={p.spec}
          semester={p.row.semester}
          gaps={p.gaps}
          checks={p.checks}
          readOnly
          wordUrl={p.word_url}
        />
      ) : (
        <div className="grid gap-4">
          {edit && (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-slate-600">Every point must be <strong>Yes</strong> or <strong>N/A</strong> to approve.</p>
              <AnimatedTabs
                layoutId="checklist-filter"
                active={show}
                onChange={setShow}
                tabs={[
                  { id: "open", label: "Needs you", count: openPts.length },
                  { id: "all", label: "All points", count: p.points.length },
                ]}
              />
            </div>
          )}

          {(["completeness", "consistency"] as const).map((kind) => {
            const list = p.points.filter(
              (pt) => pt.kind === kind && (show === "all" || !edit || !["yes", "na"].includes(answers[String(pt.item_no)]?.status || ""))
            );
            if (!list.length) return null;
            return (
              <SpotlightCard key={kind}>
                <div className="border-b border-slate-100 px-5 py-3 text-sm font-bold capitalize text-[#0b244f]">{kind}</div>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-slate-50 text-xs font-semibold text-slate-500">
                      <tr><th className="w-12 px-3 py-2 text-center">No.</th><th className="px-3 py-2 text-left">Point</th><th className="w-36 px-3 py-2 text-left">Met</th><th className="w-[40%] px-3 py-2 text-left">Reason / note</th></tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {list.map((pt) => {
                        const a = answers[String(pt.item_no)] || { status: "", note: "" };
                        return (
                          <tr key={pt.item_no} className="align-top hover:bg-slate-50/70">
                            <td className="px-3 py-3 text-center text-xs font-bold text-slate-500 tabular-nums">{pt.item_no}</td>
                            <td className="px-3 py-3">
                              <div className="font-medium text-slate-900">{pt.component}</div>
                              <div className="text-xs text-slate-500">{pt.section}</div>
                            </td>
                            <td className="px-3 py-2.5">
                              {edit ? (
                                <Select
                                  value={a.status}
                                  className={!["yes", "na"].includes(a.status) ? "!border-orange-400 !bg-orange-50/60" : ""}
                                  onChange={(e) => setA(pt.item_no, { status: e.target.value })}
                                >
                                  <option value="">Choose</option>
                                  {Object.entries(p.statuses).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                                </Select>
                              ) : (
                                <span className="font-medium">{p.statuses[a.status] || "–"}</span>
                              )}
                            </td>
                            <td className="px-3 py-2.5">
                              {edit ? (
                                <>
                                  <Textarea rows={1} value={a.note} onChange={(e) => setA(pt.item_no, { note: e.target.value })} />
                                  {pt.hint && <div className="mt-1 text-[11px] text-slate-500">{pt.hint}</div>}
                                </>
                              ) : (
                                <span className="text-slate-600">{a.note}</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </SpotlightCard>
            );
          })}

          {edit && (
            <div className="sticky bottom-3 z-20 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#dce3ee] bg-white/92 px-5 py-3 shadow-lg backdrop-blur-md">
              <span className="text-xs font-semibold text-slate-700 tabular-nums">
                {metCount} of {p.points.length} met {badCount > 0 ? `· ${badCount} not met` : ""}
              </span>
              <div className="flex flex-wrap gap-2">
                <Button variant="ghost" size="sm" onClick={() => act("save")}><Check className="h-3.5 w-3.5" /> Save</Button>
                <Button variant="ghost" size="sm" onClick={() => act("return")}><RotateCcw className="h-3.5 w-3.5" /> Send back…</Button>
                <Button size="sm" onClick={() => act("approve")}><CheckCircle2 className="h-3.5 w-3.5" /> Approve</Button>
              </div>
            </div>
          )}
        </div>
      )}

      <Modal open={mailOpen} onClose={() => setMailOpen(false)} title={`Send back ${p.row.course_code}`}>
        <div className="grid gap-3 text-sm">
          <label className="grid gap-1 text-xs font-semibold text-slate-600">To (SPOC email)<Input value={spoc} onChange={(e) => setSpoc(e.target.value)} /></label>
          <label className="grid gap-1 text-xs font-semibold text-slate-600">Cc (HoD email)<Input value={hod} onChange={(e) => setHod(e.target.value)} /></label>
          <label className="grid gap-1 text-xs font-semibold text-slate-600">Message<Textarea rows={10} value={letter} onChange={(e) => setLetter(e.target.value)} /></label>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setMailOpen(false)}>Cancel</Button>
            <Button onClick={() => act("return", true)}><Send className="h-3.5 w-3.5" /> Send back and mail</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
