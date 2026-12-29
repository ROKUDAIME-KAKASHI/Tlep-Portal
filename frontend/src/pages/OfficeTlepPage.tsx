import * as React from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Check, CheckCircle2, Info, RotateCcw, Send, Share2, Undo2 } from "lucide-react";
import { PageSkeleton } from "@/components/ui/skeleton";
import { api, ApiError, fmtWhen } from "@/lib/api";
import { useApp } from "@/components/AppShell";
import { TlepEditor, type Gap, type TlepData, type TlepSpec } from "@/components/TlepEditor";
import { AnimatedTabs } from "@/components/ui/animated-tabs";
import { SpotlightCard } from "@/components/ui/spotlight-card";
import { StatusPill } from "@/components/ui/status-pill";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";

interface Point { item_no: number; section: string; component: string; kind: string; status: string; note: string; hint: string; }
interface Payload {
  dept: { code: string; name: string; spoc: string; hod: string };
  row: { id: number; rev: number; course_code: string; course_title: string; programme_name: string; semester: number; data: TlepData; sent_at?: string; sent_by?: string; approved_at?: string; approved_by?: string; returned?: { at: string; by: string; text: string; mail?: { at: string; why: string } }; review?: unknown };
  state: string;
  points: Point[];
  statuses: Record<string, string>;
  spec: TlepSpec;
  gaps: Gap[];
  checks: Gap[];
  word_url: string;
}

const CHOICE_STYLE: Record<string, { on: string; off: string }> = {
  yes: { on: "border-emerald-600 bg-emerald-600 text-white shadow-xs", off: "border-slate-200 bg-white text-emerald-700 hover:border-emerald-400 hover:bg-emerald-50" },
  partially: { on: "border-amber-500 bg-amber-500 text-white shadow-xs", off: "border-slate-200 bg-white text-amber-700 hover:border-amber-400 hover:bg-amber-50" },
  no: { on: "border-red-600 bg-red-600 text-white shadow-xs", off: "border-slate-200 bg-white text-red-700 hover:border-red-400 hover:bg-red-50" },
  na: { on: "border-slate-600 bg-slate-600 text-white shadow-xs", off: "border-slate-200 bg-white text-slate-600 hover:border-slate-400 hover:bg-slate-100" },
};

const ROW_BAR: Record<string, string> = {
  yes: "border-l-4 border-l-emerald-500",
  na: "border-l-4 border-l-slate-400",
  partially: "border-l-4 border-l-amber-500 bg-amber-50/30",
  no: "border-l-4 border-l-red-500 bg-red-50/30",
  "": "border-l-4 border-l-blue-400 bg-blue-50/30",
};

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
  const [undoOpen, setUndoOpen] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const changed = React.useRef(false);                     // answers not saved yet

  React.useEffect(() => {
    const ask = (e: BeforeUnloadEvent) => { if (changed.current) e.preventDefault(); };
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, []);

  const load = React.useCallback(async () => {
    const r = await api<Payload>(`/api/office/department/${code}/tlep/${id}`);
    setP(r);
    setSpoc(r.dept.spoc || "");
    setHod(r.dept.hod || "");
    const init: Record<string, { status: string; note: string }> = {};
    for (const pt of r.points) init[String(pt.item_no)] = { status: pt.status, note: pt.note };
    setAnswers(init);
    changed.current = false;
    if (r.points.length) setTab("checklist");
  }, [code, id]);

  React.useEffect(() => { load(); }, [load]);

  if (!p) return <PageSkeleton kind="form" label="Opening TLEP…" />;

  const edit = p.state === "submitted";
  const setA = (no: number, patch: Partial<{ status: string; note: string }>) => {
    changed.current = true;
    setAnswers((prev) => ({ ...prev, [String(no)]: { status: prev[String(no)]?.status || "", note: prev[String(no)]?.note || "", ...patch } }));
  };

  async function act(what: "save" | "approve" | "return", send = false) {
    try {
      const r = await api<{ message?: string; approved?: boolean; returned?: boolean; draft_letter?: string; spoc?: string; hod?: string }>(
        `/api/office/department/${code}/tlep/${id}/review`,
        { body: { rev: p!.row.rev, what, answers, send, spoc, hod, text: letter } }
      );
      changed.current = false;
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

  /** Undo an approval, or mail the reasons once more. */
  async function also(what: "unapprove" | "mail", body: Record<string, unknown> = {}) {
    setBusy(true);
    try {
      const r = await api<{ message: string; mail_error?: string }>(`/api/office/department/${code}/tlep/${id}/${what}`, { body: { rev: p!.row.rev, ...body } });
      toast(r.message, r.mail_error ? "error" : "success");
      setUndoOpen(false);
      setMailOpen(false);
      load();
    } catch (ex) {
      toast(ex instanceof ApiError ? ex.message : "That did not work. Please try again.", "error");
    } finally {
      setBusy(false);
    }
  }

  const counts = { yes: 0, partially: 0, no: 0, na: 0, "": 0 };
  for (const pt of p.points) {
    const s = (answers[String(pt.item_no)]?.status || "") as keyof typeof counts;
    counts[s in counts ? s : ""]++;
  }
  const metCount = counts.yes + counts.na;
  const badCount = counts.no + counts.partially;
  const leftCount = counts[""];
  const openCount = badCount + leftCount;
  const totalPts = p.points.length || 1;
  const canApprove = openCount === 0;

  return (
    <div className="grid gap-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link to={`/office/department/${p.dept.code}`} className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-blue-600">
            <ArrowLeft className="h-3.5 w-3.5" /> {p.dept.name}
          </Link>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-[#0b244f]">{p.row.course_code} · {p.row.course_title}</h1>
          <p className="text-sm text-slate-500">{p.row.programme_name} · Semester {p.row.semester}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {!!p.row.review && (
            <Link to={`/office/department/${p.dept.code}/tlep/${p.row.id}/report`} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-[#0b244f] hover:bg-slate-50">
              <Share2 className="h-3.5 w-3.5" /> Report to share
            </Link>
          )}
          <StatusPill state={p.state} />
        </div>
      </div>

      {/* Clear "What to do next" banner */}
      {p.state === "approved" && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-5 py-3 text-sm text-emerald-900">
          <span><strong>Approved</strong> by {p.row.approved_by}, {fmtWhen(p.row.approved_at)}. All {p.points.length} points met.</span>
          <Button variant="ghost" size="sm" onClick={() => setUndoOpen(true)}><Undo2 className="h-3.5 w-3.5" /> Undo approval…</Button>
        </div>
      )}
      {p.state === "returned" && p.row.returned && (
        <div className="grid gap-2 rounded-xl border border-orange-200 bg-orange-50 px-5 py-3.5 text-sm text-orange-950">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span><strong>Sent back</strong> by {p.row.returned.by}, {fmtWhen(p.row.returned.at)}.{" "}
              {p.row.returned.mail && (p.row.returned.mail.why
                ? <strong className="text-red-800">The mail did not go: {p.row.returned.mail.why}</strong>
                : "Mailed to the SPOC, with the HoD in copy.")}</span>
            <Button variant="ghost" size="sm" onClick={() => { setLetter(p.row.returned!.text); setMailOpen(true); }}><Send className="h-3.5 w-3.5" /> Mail it again…</Button>
          </div>
          <pre className="max-h-60 overflow-y-auto whitespace-pre-wrap font-sans text-xs text-slate-800">{p.row.returned.text}</pre>
        </div>
      )}
      {p.state === "submitted" && (
        <div className={`flex flex-wrap items-center gap-3 rounded-xl border px-5 py-3 text-sm ${canApprove ? "border-emerald-200 bg-emerald-50 text-emerald-900" : "border-blue-200 bg-blue-50 text-blue-950"}`}>
          <Info className="h-4 w-4 shrink-0" />
          <span>
            {canApprove
              ? <><strong>Ready to approve!</strong> Every point is marked Yes or N/A. Click <strong>Approve</strong> below.</>
              : leftCount > 0
                ? <><strong>Step 1:</strong> Review the <strong>{leftCount} unanswered</strong> point{leftCount > 1 ? "s" : ""} (blue bar). <strong>Step 2:</strong> Click <strong>Approve</strong> (if all Yes/N/A) or <strong>Send back</strong> (if any No/Partly).</>
                : <><strong>{badCount} point{badCount > 1 ? "s" : ""} not met.</strong> Click <strong>Send back</strong> to return this TLEP with reasons by email.</>}
          </span>
        </div>
      )}
      {p.state === "draft" && (
        <div className="rounded-xl border border-orange-200 bg-orange-50 px-5 py-3 text-sm text-orange-900">
          <strong>Not submitted yet.</strong> The department is still editing — the checklist opens once they submit.
        </div>
      )}

      {/* Always-visible 53-point Status Breakdown Strip */}
      {p.points.length > 0 && (
        <SpotlightCard className="grid gap-3 p-4">
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
            <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-center">
              <div className="text-xl font-bold text-emerald-700 tabular-nums">{counts.yes}</div>
              <div className="text-[11px] font-semibold text-emerald-800">Yes</div>
            </div>
            <div className="rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2 text-center">
              <div className="text-xl font-bold text-amber-700 tabular-nums">{counts.partially}</div>
              <div className="text-[11px] font-semibold text-amber-800">Partly</div>
            </div>
            <div className="rounded-lg border border-red-200 bg-red-50/70 px-3 py-2 text-center">
              <div className="text-xl font-bold text-red-700 tabular-nums">{counts.no}</div>
              <div className="text-[11px] font-semibold text-red-800">No</div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-100 px-3 py-2 text-center">
              <div className="text-xl font-bold text-slate-700 tabular-nums">{counts.na}</div>
              <div className="text-[11px] font-semibold text-slate-600">N/A</div>
            </div>
            <div className="rounded-lg border border-blue-200 bg-blue-50/70 px-3 py-2 text-center">
              <div className="text-xl font-bold text-blue-700 tabular-nums">{counts[""]}</div>
              <div className="text-[11px] font-semibold text-blue-800">To answer</div>
            </div>
          </div>
          <div className="mt-3 flex h-2.5 w-full overflow-hidden rounded-full bg-slate-200">
            <div style={{ width: `${(100 * counts.yes) / totalPts}%` }} className="bg-emerald-500 transition-all" />
            <div style={{ width: `${(100 * counts.na) / totalPts}%` }} className="bg-slate-400 transition-all" />
            <div style={{ width: `${(100 * counts.partially) / totalPts}%` }} className="bg-amber-500 transition-all" />
            <div style={{ width: `${(100 * counts.no) / totalPts}%` }} className="bg-red-500 transition-all" />
            <div style={{ width: `${(100 * counts[""]) / totalPts}%` }} className="bg-blue-400 transition-all" />
          </div>
        </SpotlightCard>
      )}

      {p.points.length > 0 && (
        <AnimatedTabs
          layoutId="office-tlep-tab"
          active={tab}
          onChange={setTab}
          tabs={[
            { id: "checklist", label: "Checklist", count: openCount > 0 ? openCount : p.points.length },
            { id: "form", label: "TLEP Document" },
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
              <p className="text-xs font-medium text-slate-600">Tap a status pill on each row — green = passed, amber = partly, red = no, grey = N/A.</p>
              <AnimatedTabs
                layoutId="checklist-filter"
                active={show}
                onChange={setShow}
                tabs={[
                  { id: "open", label: "Needs action", count: openCount },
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
                <div className="divide-y divide-slate-100">
                  {list.map((pt) => {
                    const a = answers[String(pt.item_no)] || { status: "", note: "" };
                    return (
                      <div key={pt.item_no} className={`grid gap-3 px-4 py-3 md:grid-cols-[38px_minmax(0,1fr)_auto_minmax(220px,32%)] md:items-center ${ROW_BAR[a.status] || ROW_BAR[""]}`}>
                        <span className="text-center text-xs font-bold text-slate-500 tabular-nums">{pt.item_no}</span>
                        <div>
                          <div className="text-sm font-semibold text-slate-900">{pt.component}</div>
                          <div className="text-xs text-slate-500">{pt.section}{pt.hint ? ` · ${pt.hint}` : ""}</div>
                        </div>
                        {edit ? (
                          <div className="flex flex-wrap gap-1">
                            {Object.entries(p.statuses).map(([k, v]) => {
                              const on = a.status === k;
                              const sty = CHOICE_STYLE[k] || CHOICE_STYLE.na;
                              return (
                                <button
                                  key={k}
                                  type="button"
                                  aria-pressed={on}
                                  onClick={() => setA(pt.item_no, { status: k })}
                                  className={`rounded-md border px-2.5 py-1 text-xs font-semibold transition-all ${on ? sty.on : sty.off}`}
                                >
                                  {v}
                                </button>
                              );
                            })}
                          </div>
                        ) : (
                          <span className={`inline-block rounded-full border px-2.5 py-0.5 text-xs font-semibold ${(CHOICE_STYLE[a.status]?.on) || "bg-slate-100 text-slate-600"}`}>
                            {p.statuses[a.status] || "–"}
                          </span>
                        )}
                        {edit ? (
                          <Textarea rows={1} placeholder="Add a note (optional)" value={a.note} onChange={(e) => setA(pt.item_no, { note: e.target.value })} />
                        ) : (
                          <span className="text-xs text-slate-600">{a.note || "–"}</span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </SpotlightCard>
            );
          })}

          {edit && (
            <div className="sticky bottom-3 z-20 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#dce3ee] bg-white/95 px-5 py-3 shadow-xl backdrop-blur-md">
              <span className="text-xs font-bold text-slate-700 tabular-nums">
                {metCount} of {p.points.length} passed
                {badCount > 0 && <span className="text-red-700"> · {badCount} not met</span>}
                {leftCount > 0 && <span className="text-blue-700"> · {leftCount} to answer</span>}
              </span>
              <div className="flex flex-wrap gap-2">
                <Button variant="ghost" size="sm" onClick={() => act("save")}><Check className="h-3.5 w-3.5" /> Save progress</Button>
                <Button variant="ghost" size="sm" disabled={!badCount} onClick={() => act("return")}><RotateCcw className="h-3.5 w-3.5" /> Send back…</Button>
                <Button size="sm" disabled={!canApprove} onClick={() => act("approve")}><CheckCircle2 className="h-3.5 w-3.5" /> Approve</Button>
              </div>
            </div>
          )}
        </div>
      )}

      <Modal open={mailOpen} onClose={() => setMailOpen(false)} title={`${edit ? "Send back" : "Mail again:"} ${p.row.course_code}`}>
        <div className="grid gap-3 text-sm">
          <label className="grid gap-1 text-xs font-semibold text-slate-600">To (SPOC email)<Input value={spoc} onChange={(e) => setSpoc(e.target.value)} /></label>
          <label className="grid gap-1 text-xs font-semibold text-slate-600">Cc (HoD email)<Input value={hod} onChange={(e) => setHod(e.target.value)} /></label>
          <label className="grid gap-1 text-xs font-semibold text-slate-600">Message<Textarea rows={10} value={letter} onChange={(e) => setLetter(e.target.value)} /></label>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setMailOpen(false)}>Cancel</Button>
            <Button disabled={busy} onClick={() => edit ? act("return", true) : also("mail", { spoc, hod, text: letter })}>
              <Send className="h-3.5 w-3.5" /> {edit ? "Send back and mail" : "Mail it again"}
            </Button>
          </div>
        </div>
      </Modal>
      <Modal open={undoOpen} onClose={() => setUndoOpen(false)} title={`Undo the approval of ${p.row.course_code}?`}>
        <div className="grid gap-4 text-sm">
          <p className="text-slate-600">It goes back to “To review” with its checklist as it is. You can then change an answer, and approve it again or send it back. No mail goes now.</p>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setUndoOpen(false)}>Keep it approved</Button>
            <Button disabled={busy} onClick={() => also("unapprove")}><Undo2 className="h-3.5 w-3.5" /> Undo approval</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
