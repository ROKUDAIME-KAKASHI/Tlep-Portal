import * as React from "react";
import { CalendarDays, ChevronDown, Download, Paperclip } from "lucide-react";
import { api, ApiError, downloadFile, fmtWhen } from "@/lib/api";
import { useApp } from "@/components/AppShell";
import { SpotlightCard } from "@/components/ui/spotlight-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Notice } from "@/components/ui/page";

/* How far the collection is. The server's side: tlep/track.py. */
export interface LastDate { date: string; text: string; days: number }
export interface Line { programme: string; name: string; semester: number; said: number | null; listed: number; expected: number | null; opened: number; returned: number; sent: number; approved: number; pending: number | null }
export interface Track { lines: Line[]; expected: number; opened: number; sent: number; approved: number; returned: number; pending: number; asked: number; given: number; status: "none" | "counts" | "pending" | "done" }

export function daysLeft(d: LastDate) {
  return d.days > 1 ? `${d.days} days left` : d.days === 1 ? "Tomorrow" : d.days === 0 ? "Today" : d.days === -1 ? "It was yesterday" : `${-d.days} days ago`;
}

/** The last date, as the department sees it. */
export function LastDateNotice({ last, track }: { last: LastDate; track: Track }) {
  const done = track.status === "done";
  return (
    <Notice tone={done ? "good" : last.days < 0 ? "bad" : last.days <= 7 ? "warn" : "info"}>
      <strong className="inline-flex items-center gap-1.5"><CalendarDays aria-hidden className="h-4 w-4" /> Last date to submit: {last.text}. {daysLeft(last)}.</strong>
      <span className="block">{done ? "All your TLEPs are submitted." : track.status === "counts" ? "Type how many courses you have, then submit a TLEP for each." : `${track.pending} TLEP${track.pending === 1 ? "" : "s"} still to submit.`}{!done && last.days < 0 && " You can still submit."}</span>
    </Notice>
  );
}

export interface KeptFile { id: number; name: string; size: number; at: string; by: string }
export const megabytes = (n: number) => n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`;

/** The files as they were uploaded, to compare with the form. base: the address they are under. */
export function OriginalFiles({ files, base }: { files: KeptFile[]; base: string }) {
  const { toast } = useApp();
  if (!files.length) return null;
  return (
    <section aria-label="Uploaded files" className="rounded-2xl border border-[#d3e2fa] bg-white px-4 py-3 sm:px-5">
      <ul className="grid gap-2">
        {files.map((f, i) => (
          <li key={f.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <span className="flex min-w-0 flex-1 basis-56 items-start gap-2.5"><Paperclip aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-[#1d56c4]" />
              <span className="min-w-0"><b className="block text-sm break-words text-[#0f2350]">{f.name}</b><span className="text-[13px] text-slate-600">{i ? "Earlier file" : "Uploaded file"}, {megabytes(f.size)}, {fmtWhen(f.at)}</span></span></span>
            <Button type="button" variant="ghost" size="sm" aria-label={`Download ${f.name}`} onClick={() => downloadFile(`${base}/file/${f.id}`, f.name).catch((ex) => toast(ex instanceof ApiError ? ex.message : "Could not download it.", "error"))}><Download className="h-4 w-4" /> Download</Button>
          </li>
        ))}
      </ul>
    </section>
  );
}

const key = (x: Line) => `${x.programme}|${x.semester}`;

/** The department says how many courses it has in each programme and semester. */
export function CourseCounts({ track, onSaved }: { track: Track; onSaved: () => void }) {
  const { toast } = useApp();
  const missing = track.asked - track.given;
  const [open, setOpen] = React.useState(missing > 0);
  const [typed, setTyped] = React.useState<Record<string, string>>({});          // only what was changed here
  const [busy, setBusy] = React.useState(false);
  const value = (x: Line) => typed[key(x)] ?? (x.expected === null ? "" : String(x.said ?? x.expected));
  const empty = track.lines.filter((x) => value(x).trim() === "");
  const changed = track.lines.filter((x) => key(x) in typed);
  const programmes = [...new Set(track.lines.map((x) => x.programme))].map((code) => track.lines.filter((x) => x.programme === code));

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await api("/api/dept/expected", { body: { items: changed.map((x) => ({ programme: x.programme, semester: x.semester, n: value(x).trim() === "" ? null : Number(value(x)) })) } });
      toast("Number of courses saved.", "success");
      setTyped({});
      if (!empty.length) setOpen(false);
      onSaved();
    } catch (ex) {
      toast(ex instanceof ApiError ? ex.message : "Could not save the numbers.", "error");
    } finally { setBusy(false); }
  }

  return (
    <SpotlightCard id="counts" className="scroll-mt-20 overflow-hidden">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex w-full items-center justify-between gap-3 px-4 py-4 text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#2563eb] sm:px-5">
        <span className="min-w-0">
          <span className="block text-[17px] font-bold leading-snug tracking-[-0.01em] text-[#12408f]">How many courses do you have this semester?</span>
          <span className="mt-0.5 block text-sm text-slate-600">
            {missing > 0 ? `${missing} of ${track.asked} semesters have no number yet.` : `${track.sent} of ${track.expected} submitted, ${track.pending} to go.`}
          </span>
        </span>
        <ChevronDown className={`h-5 w-5 shrink-0 text-[#1d56c4] transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <form onSubmit={save} className="border-t border-[#e3edfd]">
          <p className="px-4 pt-4 text-sm text-slate-600 sm:px-5">Each course needs one TLEP. Type 0 if a semester has no students or no courses.</p>
          <ul className="divide-y divide-[#e3edfd]">
            {programmes.map((lines) => (
              <li key={lines[0].programme} className="grid gap-3 px-4 py-4 sm:px-5 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center">
                <span className="min-w-0"><span className="block text-[15px] font-semibold leading-snug text-[#0f2350]">{lines[0].name}</span><span className="text-[13px] text-slate-600">{lines[0].programme}</span></span>
                <span className="flex flex-wrap gap-3">
                  {lines.map((x) => (
                    <label key={x.semester} className="grid gap-1 text-[13px] font-semibold text-slate-700">Semester {x.semester}
                      <Input type="number" inputMode="numeric" min={0} max={300} step={1} value={value(x)} aria-label={`Courses in semester ${x.semester} of ${x.name}`}
                        onChange={(e) => setTyped((t) => ({ ...t, [key(x)]: e.target.value }))} className="w-24 tabular-nums" />
                      <span className="text-xs font-normal text-slate-600">{x.sent} submitted</span>
                    </label>
                  ))}
                </span>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[#e3edfd] px-4 py-3 sm:px-5">
            {empty.length > 0 && <Button type="button" variant="ghost" onClick={() => setTyped((t) => ({ ...t, ...Object.fromEntries(empty.map((x) => [key(x), "0"])) }))}>Put 0 in the empty boxes</Button>}
            <Button type="submit" disabled={busy || !changed.length}>{busy ? "Saving…" : "Save the numbers"}</Button>
          </div>
        </form>
      )}
    </SpotlightCard>
  );
}
