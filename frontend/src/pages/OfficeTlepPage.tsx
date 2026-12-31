import * as React from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { CheckCircle2, RotateCcw, Send, Share2, Undo2 } from "lucide-react";
import { PageSkeleton } from "@/components/ui/skeleton";
import { api, ApiError, fmtWhen } from "@/lib/api";
import { OriginalFiles, type KeptFile } from "@/components/Tracking";
import { useApp } from "@/components/AppShell";
import { TlepEditor, type Gap, type TlepData, type TlepSpec } from "@/components/TlepEditor";
import { AnimatedTabs } from "@/components/ui/animated-tabs";
import { SpotlightCard } from "@/components/ui/spotlight-card";
import { StatusPill } from "@/components/ui/status-pill";
import { Notice, PageHead, PanelHead, PointGrid } from "@/components/ui/page";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";

interface Point { item_no: number; section: string; component: string; kind: string; status: string; note: string; hint: string; need: string; }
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
  files: KeptFile[];
}

const CHOICE: Record<string, { on: string; mark: string }> = {
  yes: { on: "border-[#0a7d4b] bg-[#0a7d4b] text-white", mark: "text-[#0a7d4b]" },
  partially: { on: "border-[#a35f00] bg-[#a35f00] text-white", mark: "text-[#a35f00]" },
  no: { on: "border-[#c93535] bg-[#c93535] text-white", mark: "text-[#b02a2a]" },
  na: { on: "border-slate-600 bg-slate-600 text-white", mark: "text-slate-600" },
};
const KIND = { completeness: "Is everything there?", consistency: "Does it agree with itself?" };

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
  const [picked, setPicked] = React.useState(0);           // the point a square was pressed for
  const [noting, setNoting] = React.useState(0);           // the point a note is being added to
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
  const canApprove = openCount === 0;

  /** From a square to its point. */
  function goTo(no: number) {
    setTab("checklist"); setShow("all"); setPicked(no);
    window.setTimeout(() => document.getElementById(`pt-${no}`)?.scrollIntoView({ block: "center", behavior: "smooth" }), 60);
  }

  const actions = (
    <>
      <Button className="max-xl:px-2" disabled={!canApprove} onClick={() => act("approve")}><CheckCircle2 className="h-4 w-4 max-sm:hidden" /> Approve</Button>
      <Button className="max-xl:px-2" variant="ghost" disabled={!badCount} onClick={() => act("return")}><RotateCcw className="h-4 w-4 max-sm:hidden" /> Send back</Button>
      <Button className="max-xl:px-2" variant="ghost" onClick={() => act("save")}>Save for now</Button>
    </>
  );

  return (
    <div className="grid grid-cols-1 gap-6">
      <PageHead back={{ to: `/office/department/${p.dept.code}`, label: p.dept.name }} title={p.row.course_title}
        actions={<><StatusPill state={p.state} />{!!p.row.review && <Link to={`/office/department/${p.dept.code}/tlep/${p.row.id}/report`} className={buttonVariants({ variant: "ghost" })}><Share2 className="h-4 w-4" /> Report to share</Link>}</>}>
        {p.row.course_code}, {p.row.programme_name}, Semester {p.row.semester}
      </PageHead>

      {p.state === "approved" && (
        <Notice tone="good" action={<Button variant="ghost" size="sm" onClick={() => setUndoOpen(true)}><Undo2 className="h-4 w-4" /> Undo approval</Button>}>
          <strong className="block text-base">Approved</strong>By {p.row.approved_by}, {fmtWhen(p.row.approved_at)}. All {p.points.length} points met.
        </Notice>
      )}
      {p.state === "returned" && p.row.returned && (
        <Notice tone="bad" action={<Button variant="ghost" size="sm" onClick={() => { setLetter(p.row.returned!.text); setMailOpen(true); }}><Send className="h-4 w-4" /> Mail it again</Button>}>
          <strong className="block text-base">Sent back</strong>By {p.row.returned.by}, {fmtWhen(p.row.returned.at)}.{" "}
          {p.row.returned.mail && (p.row.returned.mail.why
            ? <strong>The mail did not go: {p.row.returned.mail.why}</strong>
            : "Mailed to the SPOC, with the HoD in copy.")}
          <pre className="mt-2 max-h-60 overflow-y-auto font-sans text-sm whitespace-pre-wrap">{p.row.returned.text}</pre>
        </Notice>
      )}
      {p.state === "draft" && <Notice><strong>Not submitted yet.</strong> The department is still filling it. The checklist opens when it is submitted.</Notice>}

      <div className={p.points.length ? "grid grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,1fr)_308px]" : ""}>
        {p.points.length > 0 && (
          <aside className="grid gap-4 rounded-2xl border border-[#d3e2fa] bg-white p-4 sm:p-5 xl:sticky xl:top-[76px] xl:order-last">
            <div>
              <h2 className="text-[17px] font-bold leading-snug text-[#12408f]">{metCount} of {p.points.length} points met</h2>
              {edit && <p className="mt-0.5 text-sm text-slate-600">{canApprove ? "Every point is met. You can approve it."
                : leftCount > 0 ? `Answer the ${leftCount} that ${leftCount > 1 ? "are" : "is"} left. The computer has checked the others.`
                : `${badCount} not met. Send it back with the reasons.`}</p>}
            </div>
            <PointGrid points={p.points.map((pt) => ({ ...pt, status: answers[String(pt.item_no)]?.status || "" }))} onPick={goTo} />
            {edit && <div className="hidden gap-2 border-t border-[#e3edfd] pt-4 xl:grid">{actions}</div>}
          </aside>
        )}

        <div className="grid min-w-0 grid-cols-1 gap-4">
          {p.points.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <AnimatedTabs layoutId="office-tlep-tab" active={tab} onChange={setTab} tabs={[{ id: "checklist", label: "Checklist" }, { id: "form", label: "The TLEP" }]} />
              {edit && tab === "checklist" && (
                <AnimatedTabs layoutId="checklist-filter" active={show} onChange={setShow}
                  tabs={[{ id: "open", label: "To decide", count: openCount }, { id: "all", label: "All", count: p.points.length }]} />
              )}
            </div>
          )}

          <OriginalFiles files={p.files} base={`/api/office/department/${p.dept.code}/tlep/${p.row.id}`} />

          {tab === "form" ? (
            <TlepEditor data={p.row.data} spec={p.spec} semester={p.row.semester} gaps={p.gaps} checks={p.checks} readOnly wordUrl={p.word_url} narrow={p.points.length > 0} />
          ) : (
            <>
              {(["completeness", "consistency"] as const).map((kind) => {
                const list = p.points.filter(
                  (pt) => pt.kind === kind && (show === "all" || !edit || !["yes", "na"].includes(answers[String(pt.item_no)]?.status || ""))
                );
                if (!list.length) return null;
                return (
                  <SpotlightCard key={kind}>
                    <PanelHead title={KIND[kind]} note={`${list.length} point${list.length > 1 ? "s" : ""}`} />
                    <ul className="divide-y divide-[#e3edfd] border-t border-[#e3edfd]">
                      {list.map((pt) => {
                        const a = answers[String(pt.item_no)] || { status: "", note: "" };
                        const why = a.status === "no" || a.status === "partially";
                        return (
                          <li key={pt.item_no} id={`pt-${pt.item_no}`} className={`grid scroll-mt-24 grid-cols-[28px_minmax(0,1fr)] gap-x-3 gap-y-3 px-4 py-4 transition-colors sm:px-5 md:grid-cols-[28px_minmax(0,1fr)_auto] ${picked === pt.item_no ? "bg-[#e8f0fe]" : ""}`}>
                            <span className="pt-px text-sm font-semibold text-slate-600 tabular-nums">{pt.item_no}</span>
                            <div className="min-w-0">
                              <div className="text-[15px] font-semibold leading-snug text-[#0f2350]">{pt.component}</div>
                              <div className="mt-0.5 text-[13px] text-slate-600">{pt.section}{pt.hint ? `. ${pt.hint}` : ""}</div>
                              {why && <div className="mt-1 text-[13px] text-slate-700"><b className="font-semibold text-[#0a7d4b]">What is needed:</b> {pt.need}</div>}
                              {!edit && a.note && <div className="mt-1 text-sm text-slate-700">{a.note}</div>}
                            </div>
                            {edit ? (
                              <div role="group" aria-label={`Point ${pt.item_no}`} className="col-start-2 inline-flex h-fit w-fit self-start overflow-hidden rounded-[10px] border border-[#9dbbea] md:col-start-3">
                                {Object.entries(p.statuses).map(([k, v]) => {
                                  const on = a.status === k;
                                  return (
                                    <button key={k} type="button" aria-pressed={on} onClick={() => setA(pt.item_no, { status: k })}
                                      className={`h-10 border-l border-[#d3e2fa] px-3 text-[13px] font-semibold transition-colors first:border-l-0 focus-visible:outline-2 focus-visible:-outline-offset-3 focus-visible:outline-[#2563eb] ${on ? (CHOICE[k] || CHOICE.na).on : `bg-white hover:bg-[#e8f0fe] ${(CHOICE[k] || CHOICE.na).mark}`}`}>
                                      {v}
                                    </button>
                                  );
                                })}
                              </div>
                            ) : <span className={`col-start-2 text-sm font-bold md:col-start-3 ${(CHOICE[a.status] || CHOICE.na).mark}`}>{p.statuses[a.status] || "Not answered"}</span>}
                            {edit && (why || a.note || noting === pt.item_no
                              ? <Textarea rows={1} aria-label={`Note for point ${pt.item_no}`} placeholder={why ? "What is wrong here?" : "Note (optional)"} value={a.note} onChange={(e) => setA(pt.item_no, { note: e.target.value })} className="col-start-2 md:col-end-4" />
                              : a.status && <button type="button" onClick={() => setNoting(pt.item_no)} className="col-start-2 -my-1 min-h-8 w-fit text-[13px] font-semibold text-[#1d56c4] hover:underline">Add a note</button>)}
                          </li>
                        );
                      })}
                    </ul>
                  </SpotlightCard>
                );
              })}
              {edit && show === "open" && openCount === 0 && <Notice tone="good"><strong>Nothing is left to decide.</strong> Every point is Yes or N/A.</Notice>}
            </>
          )}

          {edit && (
            <div className="sticky bottom-[calc(var(--dock)+12px)] z-20 grid grid-cols-3 gap-2 rounded-2xl border border-[#b9d0f3] bg-white p-2 shadow-[0_10px_30px_-10px_rgba(18,64,143,0.35)] xl:hidden">{actions}</div>
          )}
        </div>
      </div>

      <Modal open={mailOpen} onClose={() => setMailOpen(false)} title={`${edit ? "Send back" : "Mail again:"} ${p.row.course_code}`}>
        <div className="grid gap-3 text-sm">
          <label className="grid gap-1 text-[13px] font-semibold text-slate-700">To (SPOC email)<Input value={spoc} onChange={(e) => setSpoc(e.target.value)} /></label>
          <label className="grid gap-1 text-[13px] font-semibold text-slate-700">Cc (HoD email)<Input value={hod} onChange={(e) => setHod(e.target.value)} /></label>
          <label className="grid gap-1 text-[13px] font-semibold text-slate-700">Message<Textarea rows={10} value={letter} onChange={(e) => setLetter(e.target.value)} /></label>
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
