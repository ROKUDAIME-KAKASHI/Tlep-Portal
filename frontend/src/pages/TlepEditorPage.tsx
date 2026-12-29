import * as React from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, Check, RotateCcw } from "lucide-react";
import { api, ApiError, fmtWhen } from "@/lib/api";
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
  const [rev, setRev] = React.useState(1);
  const [gaps, setGaps] = React.useState<Gap[]>([]);
  const [checks, setChecks] = React.useState<Gap[]>([]);
  const [points, setPoints] = React.useState<string[]>([]);
  const [savedText, setSavedText] = React.useState("");
  const [dlg, setDlg] = React.useState(false);
  const timer = React.useRef<number | null>(null);

  const load = React.useCallback(async () => {
    const r = await api<Payload>(`/api/dept/tlep/${id}`);
    setP(r); setData(r.row.data); setRev(r.rev); setGaps(r.gaps); setChecks(r.checks); setPoints(r.points);
    setSavedText(r.read_only ? `${r.gaps.length + r.checks.length} left` : "All changes autosave.");
  }, [id]);

  React.useEffect(() => { load(); }, [load]);

  async function saveNow(next: TlepData) {
    setSavedText("Saving…");
    try {
      const r = await api<{ rev: number; gaps: Gap[]; checks: Gap[]; points: string[] }>(`/api/dept/tlep/${id}/save`, {
        body: { data: next, rev },
      });
      setRev(r.rev); setGaps(r.gaps); setChecks(r.checks); setPoints(r.points);
      setSavedText(`Saved · ${r.gaps.length + r.checks.length === 0 ? "Ready to submit" : `${r.gaps.length + r.checks.length} left`}`);
    } catch (ex) {
      setSavedText(ex instanceof ApiError ? ex.message : "Save failed.");
      toast(ex instanceof ApiError ? ex.message : "Could not save.", "error");
    }
  }

  function onChange(next: TlepData) {
    setData(next);
    setSavedText("Saving…");
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => saveNow(next), 900);
  }

  async function onUpload(file: File) {
    const fd = new FormData();
    fd.append("file", file);
    try {
      const r = await api<{ data: TlepData; warning?: string; not_found: string[] }>(`/api/dept/tlep/${id}/read`, { form: fd });
      if (r.warning && !window.confirm(`${r.warning}\n\nMerge into this form anyway?`)) return;
      if (!data) return;
      const merged = structuredClone(data);
      for (const [k, v] of Object.entries(r.data.course)) if (v && !merged.course[k]) merged.course[k] = v;
      (["pos", "wks", "los", "dimensions", "cos", "activities", "modules", "books", "sessions", "assessments"] as const).forEach((k) => {
        if (!merged[k].length && r.data[k].length) (merged as unknown as Record<string, unknown>)[k] = r.data[k];
      });
      setData(merged);
      await saveNow(merged);
      toast(`Merged data from ${file.name}.`, "success");
    } catch (ex) {
      toast(ex instanceof ApiError ? ex.message : "Could not read file.", "error");
    }
  }

  async function submit() {
    try {
      await api(`/api/dept/tlep/${id}/submit`, { body: { rev } });
      setDlg(false);
      toast("TLEP submitted and checked against all 53 points!", "success");
      load();
    } catch (ex) {
      toast(ex instanceof ApiError ? ex.message : "Could not submit.", "error");
    }
  }

  async function reopen() {
    await api(`/api/dept/tlep/${id}/reopen`, { method: "POST" });
    toast("Reopened for editing.", "info");
    load();
  }

  if (!p || !data) return <div className="py-12 text-sm text-slate-500">Opening form…</div>;
  const at = { draft: 0, returned: 3, submitted: 3, approved: 5 }[p.state] ?? 0;
  const totalBad = gaps.length + checks.length;

  return (
    <div className="grid gap-5">
      <div>
        <Link to={`/department/programme/${p.row.programme}`} className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-blue-600">
          <ArrowLeft className="h-3.5 w-3.5" /> {p.row.programme}
        </Link>
        <h1 className="mt-1 text-2xl font-bold tracking-tight text-[#0b244f]">{p.row.course_code} · {p.row.course_title}</h1>
        <p className="text-sm text-slate-500">{p.row.programme_name} · Semester {p.row.semester} · {term.year}</p>
      </div>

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
              <span className={now ? "font-semibold text-[#0b244f]" : back ? "font-semibold text-red-700" : "text-slate-500"}>{back ? "Sent back" : s}</span>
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
        <div className="rounded-xl border border-[#dce3ee] bg-white px-5 py-4 shadow-xs">
          <h3 className="mb-2 text-sm font-bold text-[#0b244f]">Checked against the University&apos;s {p.score.all} points</h3>
          <ScoreBar score={p.score} big />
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
        onSubmitClick={() => setDlg(true)}
      />

      <Modal open={dlg} onClose={() => setDlg(false)} title={totalBad ? `${totalBad} items left to complete` : "Submit this TLEP to the Office?"}>
        {totalBad > 0 ? (
          <div className="grid gap-3 text-sm">
            <p className="text-slate-600">Fix the highlighted items on the form before submitting:</p>
            <ul className="max-h-60 list-disc space-y-1 overflow-y-auto pl-5 text-xs text-red-700">
              {[...gaps, ...checks].slice(0, 20).map((g, i) => <li key={i}>{g.text}</li>)}
            </ul>
            <Button onClick={() => setDlg(false)}>Go back to form</Button>
          </div>
        ) : (
          <div className="grid gap-4 text-sm">
            <p className="text-slate-600">Everything required is filled. Submitting runs the 53-point automatic check and sends it to the Office.</p>
            {points.length > 0 && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                <strong>The checklist may flag:</strong>
                <ul className="mt-1 list-disc pl-4">{points.slice(0, 8).map((pt) => <li key={pt}>{pt}</li>)}</ul>
              </div>
            )}
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setDlg(false)}>Keep editing</Button>
              <Button onClick={submit}>Submit TLEP</Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
