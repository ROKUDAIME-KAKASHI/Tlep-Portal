import * as React from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { ArrowRight, Check, Circle, Eye, FileText, RotateCcw, X } from "lucide-react";
import { PageSkeleton } from "@/components/ui/skeleton";
import { api, ApiError, fmtWhen, type Message } from "@/lib/api";
import { OriginalFiles, type KeptFile } from "@/components/Tracking";
import { useApp } from "@/components/AppShell";
import { TlepEditor, type Gap, type TlepData, type TlepSpec } from "@/components/TlepEditor";
import { ScoreBar, type Score } from "@/components/ui/animated-progress";
import { Modal } from "@/components/ui/modal";
import { Notice, PageHead } from "@/components/ui/page";
import { Button, buttonVariants } from "@/components/ui/button";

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
  files: KeptFile[];
  fixes: Fix[];
  letter_edited: boolean;
  word_url: string;
}

interface Fix { no: number; name: string; at: string; need: string; wrong: string; state: "open" | "done" | "eye" }

/** What the Office asked to correct: what is wrong, what is needed and where. It ticks itself off while the form is filled. */
function Corrections({ fixes, parts }: { fixes: Fix[]; parts: [string, string][] }) {
  const name = Object.fromEntries(parts);
  const open = fixes.filter((f) => f.state === "open"), eye = fixes.filter((f) => f.state === "eye"), done = fixes.filter((f) => f.state === "done");
  const row = (f: Fix) => {
    const Icon = f.state === "done" ? Check : f.state === "eye" ? Eye : Circle;
    return (
      <li key={f.no} className="grid grid-cols-[20px_minmax(0,1fr)] gap-x-3 gap-y-1 px-4 py-3.5 sm:px-5">
        <Icon aria-hidden className={`mt-0.5 h-[18px] w-[18px] ${f.state === "done" ? "text-[#0a7d4b]" : f.state === "eye" ? "text-[#a35f00]" : "text-[#b02a2a]"}`} />
        <div className="min-w-0 text-[15px]">
          <b className="font-semibold text-[#0f2350]">{f.no}. {f.name}</b>
          {f.state === "done" ? <span className="block text-sm text-[#0a7d4b]">Corrected.</span> : <>
            {f.wrong && <span className="block text-sm text-slate-700"><b className="font-semibold text-[#b02a2a]">What is wrong:</b> {f.wrong}</span>}
            <span className="block text-sm text-slate-700"><b className="font-semibold text-[#0a7d4b]">What is needed:</b> {f.need}</span>
            <a href={`#s-${f.at}`} className="inline-flex min-h-8 items-center gap-1 text-sm font-semibold text-[#1d56c4] hover:underline">Go to {name[f.at]} <ArrowRight aria-hidden className="h-3.5 w-3.5" /></a>
          </>}
        </div>
      </li>
    );
  };
  return (
    <section aria-label="What to correct" className="rounded-2xl border border-[#d3e2fa] bg-white">
      <div className="px-4 py-4 sm:px-5">
        <h2 className="text-[17px] font-bold text-[#12408f]">What to correct</h2>
        <p role="status" className="text-sm text-slate-600">{done.length} of {fixes.length} corrected.{open.length ? ` ${open.length} to go.` : ""}{eye.length ? ` The Office checks ${eye.length} by reading.` : ""}{!open.length ? " You can submit it again." : ""}</p>
      </div>
      <ul className="divide-y divide-[#e3edfd] border-t border-[#e3edfd]">{[...open, ...eye].map(row)}</ul>
      {done.length > 0 && <details className="border-t border-[#e3edfd]"><summary className="cursor-pointer px-4 py-3 text-sm font-semibold text-[#0a7d4b] sm:px-5">Corrected ({done.length})</summary><ul className="divide-y divide-[#e3edfd] border-t border-[#e3edfd]">{done.map(row)}</ul></details>}
    </section>
  );
}

const STEP_LABELS = ["Fill", "Submit", "Computer check", "Office review", "Approved"];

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
        const r = await api<{ rev: number; gaps: Gap[]; checks: Gap[]; points: string[]; fixes: Fix[] }>(`/api/dept/tlep/${id}/save`, {
          body: { data: now.current, rev: rev.current },
        });
        rev.current = r.rev;
        setGaps(r.gaps); setChecks(r.checks); setPoints(r.points);
        setP((x) => x && { ...x, fixes: r.fixes });
        setSavedText(`Saved. ${r.checks.length ? `${r.checks.length} to correct before submitting` : r.gaps.length ? `${r.gaps.length} empty, you can still submit` : "Ready to submit"}`);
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
      type Read = { data: TlepData; warning?: string; not_found: string[]; files: KeptFile[]; no_room: string };
      let r = await api<Read>(`/api/dept/tlep/${id}/read`, { form: fd });
      if (r.warning) {
        if (!window.confirm(`${r.warning}\n\nMerge into this form anyway?`)) return;
        fd.append("keep", "1");
        r = await api<Read>(`/api/dept/tlep/${id}/read`, { form: fd });
      }
      setP((x) => x && { ...x, files: r.files });
      if (!now.current) return;
      const merged = structuredClone(now.current);
      for (const [k, v] of Object.entries(r.data.course)) if (v && !merged.course[k]) merged.course[k] = v;
      (["pos", "wks", "los", "dimensions", "cos", "activities", "modules", "books", "sessions", "assessments"] as const).forEach((k) => {
        if (!merged[k].length && r.data[k].length) (merged as unknown as Record<string, unknown>)[k] = r.data[k];
      });
      onChange(merged);
      await save();
      setMessages([{ kind: r.not_found.length ? "warning" : "success", text: `The empty boxes are filled from ${file.name}; what was already filled is kept.`
        + (r.not_found.length ? ` Not found in it: ${r.not_found.join(", ")}.` : "") + " Please read it through." }, ...(r.no_room ? [{ kind: "warning" as const, text: r.no_room }] : [])]);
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
      <PageHead back={{ to: `/department/programme/${p.row.programme}`, label: p.row.programme_name }} title={p.row.course_title}>{p.row.course_code}, Semester {p.row.semester}, {term.year}</PageHead>

      {messages.map((m) => (
        <Notice key={m.text} role="status" tone={m.kind === "success" ? "good" : "warn"} action={<button type="button" onClick={hide} aria-label="Hide this message" className="-my-2 -mr-2 grid h-10 w-10 place-items-center rounded-[10px] hover:bg-black/5"><X className="h-4 w-4" /></button>}>{m.text}</Notice>
      ))}

      {/* Stepper */}
      <ol className="flex items-start rounded-2xl border border-[#d3e2fa] bg-white px-1 py-4">
        {STEP_LABELS.map((s, i) => {
          const done = i < at, now = i === at, back = p.state === "returned" && i === at;
          return (
            <li key={s} className="relative flex flex-1 flex-col items-center gap-1.5 text-center text-xs leading-tight sm:text-[13px]">
              {i > 0 && <span className={`absolute left-[-50%] right-[50%] top-4 h-0.5 ${i <= at ? "bg-[#0a7d4b]" : "bg-[#d3e2fa]"}`} />}
              <span className={`relative z-10 grid h-8 w-8 place-items-center rounded-full border-2 text-xs font-bold ${
                done ? "border-[#0a7d4b] bg-[#0a7d4b] text-white" : back ? "border-[#c93535] bg-[#c93535] text-white" : now ? "border-[#1d56c4] bg-[#1d56c4] text-white" : "border-[#b9d0f3] bg-white text-slate-600"
              }`}>{done ? <Check className="h-4 w-4" /> : i + 1}</span>
              <span className={now ? "font-semibold text-[#12408f]" : back ? "font-semibold text-red-700" : "text-slate-600"}>{back ? "Sent back" : s}</span>
            </li>
          );
        })}
      </ol>

      {p.state === "submitted" && (
        <Notice tone="good" action={<Button variant="ghost" size="sm" onClick={reopen}><RotateCcw className="h-4 w-4" /> Edit again</Button>}>
          <strong className="block text-base">Submitted</strong>By {p.row.sent_by}, {fmtWhen(p.row.sent_at)}. It is with the Office now.
        </Notice>
      )}
      {p.state === "returned" && p.row.returned && (
        <Notice tone="bad">
          <strong className="block text-base">Sent back on {fmtWhen(p.row.returned.at)}. Correct this, then submit again.</strong>
          {p.fixes.length > 0 ? (
            <details open={p.letter_edited} className="mt-1"><summary className="cursor-pointer font-semibold">The Office's message</summary>
              <pre className="mt-1 font-sans text-sm whitespace-pre-wrap">{p.row.returned.text}</pre></details>
          ) : <pre className="mt-1 font-sans text-sm whitespace-pre-wrap">{p.row.returned.text}</pre>}
        </Notice>
      )}
      {p.state === "returned" && p.fixes.length > 0 && <Corrections fixes={p.fixes} parts={p.spec.sections} />}
      {p.score && p.state !== "draft" && (
        <div className="flex flex-wrap items-center gap-x-8 gap-y-3 rounded-2xl border border-[#d3e2fa] bg-white px-4 py-4 sm:px-5">
          <div className="min-w-0 flex-1 basis-64">
            <h2 className="mb-2 text-[17px] font-bold text-[#12408f]">Checked against {p.score.all} points</h2>
            <ScoreBar score={p.score} big />
          </div>
          <Link to={`/department/tlep/${p.row.id}/report`} className={buttonVariants({ variant: "ghost" })}><FileText className="h-4 w-4" /> See the report</Link>
        </div>
      )}

      <OriginalFiles files={p.files} base={`/api/dept/tlep/${p.row.id}`} />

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
            <ul className="max-h-60 list-disc space-y-1 overflow-y-auto pl-5 text-sm text-red-800">
              {checks.slice(0, 20).map((g, i) => <li key={i}>{g.text}</li>)}
            </ul>
            <Button onClick={() => setDlg(false)}>Go back to the form</Button>
          </div>
        ) : (
          <div className="grid gap-4 text-sm">
            {gaps.length > 0 ? (
              <div className="rounded-lg border border-orange-300 bg-orange-50 p-3 text-sm text-orange-950">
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
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950">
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
