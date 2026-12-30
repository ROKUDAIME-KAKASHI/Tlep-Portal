import * as React from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Check, FileText, Info, RotateCcw, X } from "lucide-react";
import { PageSkeleton } from "@/components/ui/skeleton";
import { api, ApiError, fmtWhen, type Message } from "@/lib/api";
import { useApp } from "@/components/AppShell";
import { TlepEditor, type Gap, type TlepData, type TlepSpec } from "@/components/TlepEditor";
import { ScoreBar, type Score } from "@/components/ui/animated-progress";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";

interface Payload {
  row: { id: number; course_code: string; course_title: string; programme: string; programme_name: string; semester: number; data: TlepData; sent_at?: string; sent_by?: string; approved_at?: string; returned?: { at: string; text: string } };
  state: string;
  score?: Score;
  rev: number;
  read_only: boolean;
  gaps: Gap[];
  checks: Gap[];
  points: string[];
  spec: TlepSpec;
  word_url: string;
}

const STEP_LABELS = ["Fill the TLEP", "Submit", "Auto check", "Office review", "Approved"];

export default function TlepEditorPage() {
  const { id } = useParams();
  const { term, toast } = useApp();
  const [p, setP] = React.useState<Payload | null>(null);
  const [data, setData] = React.useState<TlepData | null>(null);
  const [gaps, setGaps] = React.useState<Gap[]>([]);
  const [checks, setChecks] = React.useState<Gap[]>([]);
  const [points, setPoints] = React.useState<string[]>([]);
  const [savedText, setSavedText] = React.useState("");
  const [dlg, setDlg] = React.useState(false);
  const loc = useLocation(), nav = useNavigate();
  const [messages, setMessages] = React.useState<Message[]>((loc.state as { messages?: Message[] } | null)?.messages || []);
  const timer = React.useRef<number | undefined>(undefined);
  const now = React.useRef<TlepData | null>(null);              // the form as it is on the page
  const rev = React.useRef(1);                                  // the version the portal has
  const unsaved = React.useRef(false);
  const saving = React.useRef<Promise<boolean> | null>(null);

  const load = React.useCallback(async () => {
    const r = await api<Payload>(`/api/dept/tlep/${id}`);
    setP(r); setData(r.row.data); now.current = r.row.data; rev.current = r.rev; unsaved.current = false; setGaps(r.gaps); setChecks(r.checks); setPoints(r.points);
    setSavedText(r.read_only ? `${r.gaps.length + r.checks.length} left` : "All changes autosave.");
  }, [id]);

  React.useEffect(() => { load(); }, [load]);

  /** Saves what is on the page. One save at a time: what is typed during a save goes in the next. False: not saved. */
  function save(): Promise<boolean> {
    window.clearTimeout(timer.current);
    if (!saving.current) saving.current = saveAll().finally(() => { saving.current = null; });
    return saving.current;
  }

  async function saveAll() {
    while (unsaved.current && now.current) {
      unsaved.current = false;
      setSavedText("Saving…");
      try {
        const r = await api<{ rev: number; gaps: Gap[]; checks: Gap[]; points: string[] }>(`/api/dept/tlep/${id}/save`, {
          body: { data: now.current, rev: rev.current },
        });
        rev.current = r.rev;
        setGaps(r.gaps); setChecks(r.checks); setPoints(r.points);
        setSavedText(`Saved · ${r.checks.length ? `${r.checks.length} to correct before submitting` : r.gaps.length ? `${r.gaps.length} empty, you can still submit` : "Ready to submit"}`);
      } catch (ex) {
        unsaved.current = true;
        if (ex instanceof ApiError && ex.status < 500) {        // it would be refused again
          setSavedText(`Not saved. ${ex.message}`);
          toast(ex.message, "error");
        } else {
          setSavedText("Not saved: no connection. Trying again…");
          timer.current = window.setTimeout(save, 5000);
        }
        return false;
      }
    }
    return true;
  }

  function onChange(next: TlepData) {
    setData(next);
    now.current = next;
    unsaved.current = true;
    setSavedText("Saving…");
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(save, 900);
  }

  const leave = React.useRef(save);
  leave.current = save;
  React.useEffect(() => {
    const ask = (e: BeforeUnloadEvent) => { if (unsaved.current || saving.current) e.preventDefault(); };
    window.addEventListener("beforeunload", ask);
    return () => {                                              // to another page of the portal: save first
      window.removeEventListener("beforeunload", ask);
      window.clearTimeout(timer.current);
      if (unsaved.current) leave.current();
    };
  }, []);

  function hide() {
    setMessages([]);
    nav(loc.pathname, { replace: true, state: null });
  }

  async function onUpload(file: File) {
    const fd = new FormData();
    fd.append("file", file);
    try {
      const r = await api<{ data: TlepData; warning?: string; not_found: string[] }>(`/api/dept/tlep/${id}/read`, { form: fd });
      if (r.warning && !window.confirm(`${r.warning}\n\nMerge into this form anyway?`)) return;
      if (!now.current) return;
      const merged = structuredClone(now.current);
      for (const [k, v] of Object.entries(r.data.course)) if (v && !merged.course[k]) merged.course[k] = v;
      (["pos", "wks", "los", "dimensions", "cos", "activities", "modules", "books", "sessions", "assessments"] as const).forEach((k) => {
        if (!merged[k].length && r.data[k].length) (merged as unknown as Record<string, unknown>)[k] = r.data[k];
      });
      onChange(merged);
      await save();
      setMessages([{ kind: r.not_found.length ? "warning" : "success", text: `The empty boxes are filled from ${file.name}; what was already filled is kept.`
        + (r.not_found.length ? ` Not found in it: ${r.not_found.join(", ")}.` : "") + " Please read it through." }]);
    } catch (ex) {
      toast(ex instanceof ApiError ? ex.message : "Could not read file.", "error");
    }
  }

  async function submit() {
    if (!(await save())) return;
    try {
      await api(`/api/dept/tlep/${id}/submit`, { body: { rev: rev.current } });
      setDlg(false);
      toast("TLEP submitted. The Office will check it next.", "success");
      load();
    } catch (ex) {
      toast(ex instanceof ApiError ? ex.message : "Could not submit.", "error");
    }
  }

  async function reopen() {
    try {
      await api(`/api/dept/tlep/${id}/reopen`, { method: "POST" });
      toast("Reopened for editing.", "info");
    } catch (ex) {
      toast(ex instanceof ApiError ? ex.message : "Could not reopen.", "error");
    }
    load();
  }

  if (!p || !data) return <PageSkeleton kind="form" label="Opening form…" />;
  const at = { draft: 0, returned: 3, submitted: 3, approved: 5 }[p.state] ?? 0;

  return (
    <div className="grid gap-5">
      <div>
        <Link to={`/department/programme/${p.row.programme}`} className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-blue-600">
          <ArrowLeft className="h-3.5 w-3.5" /> {p.row.programme}
        </Link>
        <h1 className="mt-1 text-2xl font-bold tracking-tight text-[#12408f]">{p.row.course_code} · {p.row.course_title}</h1>
        <p className="text-sm text-slate-500">{p.row.programme_name} · Semester {p.row.semester} · {term.year}</p>
      </div>

      {messages.map((m) => (
        <div key={m.text} role="status" className={`flex items-start gap-2.5 rounded-xl border px-5 py-3 text-sm ${
          m.kind === "success" ? "border-emerald-200 bg-emerald-50 text-emerald-900" : "border-amber-300 bg-amber-50 text-amber-950"}`}>
          <Info className="mt-0.5 h-4 w-4 shrink-0" />
          <span className="flex-1">{m.text}</span>
          <button type="button" onClick={hide} aria-label="Hide this message" className="rounded p-0.5 opacity-70 hover:opacity-100"><X className="h-4 w-4" /></button>
        </div>
      ))}

      {/* Stepper */}
      <ol className="flex items-center">
        {STEP_LABELS.map((s, i) => {
          const done = i < at, now = i === at, back = p.state === "returned" && i === at;
          return (
            <li key={s} className="relative flex flex-1 flex-col items-center gap-1.5 text-center text-xs">
              {i > 0 && <span className={`absolute left-[-50%] right-[50%] top-4 h-0.5 ${i <= at ? "bg-emerald-500" : "bg-slate-200"}`} />}
              <span className={`relative z-10 grid h-8 w-8 place-items-center rounded-full border-2 text-xs font-bold ${
                done ? "border-emerald-600 bg-emerald-600 text-white" : back ? "border-red-600 bg-red-600 text-white" : now ? "border-blue-600 bg-white text-blue-700" : "border-slate-300 bg-white text-slate-500"
              }`}>{done ? <Check className="h-4 w-4" /> : i + 1}</span>
              <span className={now ? "font-semibold text-[#12408f]" : back ? "font-semibold text-red-700" : "text-slate-500"}>{back ? "Sent back" : s}</span>
            </li>
          );
        })}
      </ol>

      {p.state === "submitted" && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-5 py-3 text-sm text-emerald-900">
          <span><strong>Submitted</strong> by {p.row.sent_by}, {fmtWhen(p.row.sent_at)}. Waiting for Office review.</span>
          <Button variant="ghost" size="sm" onClick={reopen}><RotateCcw className="h-3.5 w-3.5" /> Edit again</Button>
        </div>
      )}
      {p.state === "returned" && p.row.returned && (
        <div className="rounded-xl border border-orange-200 bg-orange-50 px-5 py-3.5 text-sm text-orange-950">
          <strong>Sent back</strong> ({fmtWhen(p.row.returned.at)}) — please correct and submit again:
          <pre className="mt-2 whitespace-pre-wrap font-sans text-xs text-slate-800">{p.row.returned.text}</pre>
        </div>
      )}
      {p.score && p.state !== "draft" && (
        <div className="rounded-xl border border-[#d3e2fa] bg-white px-5 py-4 shadow-xs">
          <h3 className="mb-2 text-sm font-bold text-[#12408f]">Checked against the University&apos;s {p.score.all} points</h3>
          <ScoreBar score={p.score} big />
          <Link to={`/department/tlep/${p.row.id}/report`} className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700 hover:underline"><FileText className="h-3.5 w-3.5" /> See the report</Link>
        </div>
      )}

      <TlepEditor
        data={data}
        spec={p.spec}
        semester={p.row.semester}
        gaps={gaps}
        checks={checks}
        readOnly={p.read_only}
        savedText={savedText}
        wordUrl={p.word_url}
        onChange={onChange}
        onUpload={onUpload}
        onSubmitClick={async () => { if (await save()) setDlg(true); }}
      />

      <Modal open={dlg} onClose={() => setDlg(false)} title={checks.length ? `${checks.length} to correct first` : "Submit this TLEP to the Office?"}>
        {checks.length > 0 ? (
          <div className="grid gap-3 text-sm">
            <p className="text-slate-600">These values do not agree or are not right. Correct them, then submit:</p>
            <ul className="max-h-60 list-disc space-y-1 overflow-y-auto pl-5 text-xs text-red-700">
              {checks.slice(0, 20).map((g, i) => <li key={i}>{g.text}</li>)}
            </ul>
            <Button onClick={() => setDlg(false)}>Go back to form</Button>
          </div>
        ) : (
          <div className="grid gap-4 text-sm">
            {gaps.length > 0 ? (
              <div className="rounded-lg border border-orange-300 bg-orange-50 p-3 text-xs text-orange-900">
                <strong>{gaps.length} {gaps.length === 1 ? "box is" : "boxes are"} still empty.</strong> You can submit, but the Office will see {gaps.length === 1 ? "it" : "them"} as not met and may send the TLEP back.
                <ul className="mt-1.5 max-h-44 list-disc space-y-0.5 overflow-y-auto pl-4">
                  {gaps.slice(0, 40).map((g, i) => <li key={i}>{g.text}</li>)}
                  {gaps.length > 40 && <li>and {gaps.length - 40} more</li>}
                </ul>
              </div>
            ) : (
              <p className="text-slate-600">Everything required is filled. When you submit, the computer checks the points it can of the 53, and the Office checks the rest.</p>
            )}
            {!gaps.length && points.length > 0 && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                <strong>The checklist may flag:</strong>
                <ul className="mt-1 list-disc pl-4">{points.slice(0, 8).map((pt) => <li key={pt}>{pt}</li>)}</ul>
              </div>
            )}
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setDlg(false)}>{gaps.length ? "Fill the empty boxes" : "Keep editing"}</Button>
              <Button onClick={submit}>{gaps.length ? "Submit anyway" : "Submit TLEP"}</Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
