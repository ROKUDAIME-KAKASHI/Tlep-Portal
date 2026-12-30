import * as React from "react";
import { FileUp, Plus, X } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { useApp } from "@/components/AppShell";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { Input, Select, Textarea } from "@/components/ui/input";

interface Found { code: string; name: string; semesters: number; have: boolean }

/** A department adds its own programmes: drop a file or paste the names, look at what was found, add. */
export function AddProgrammes({ open, onClose, onAdded }: { open: boolean; onClose: () => void; onAdded: () => void }) {
  const { toast } = useApp();
  const [text, setText] = React.useState("");
  const [found, setFound] = React.useState<Found[] | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState("");

  function close() { setText(""); setFound(null); setErr(""); onClose(); }

  async function read(file?: File) {
    setBusy(true); setErr("");
    const fd = new FormData();
    if (file) fd.append("file", file); else fd.append("text", text);
    try {
      setFound((await api<{ found: Found[] }>("/api/dept/programmes/read", { form: fd })).found);
    } catch (ex) { setErr(ex instanceof ApiError ? ex.message : "Could not read it. Please try again."); }
    finally { setBusy(false); }
  }

  const fresh = (found || []).filter((p) => !p.have);
  const old = (found || []).length - fresh.length;
  const change = (p: Found, to: Partial<Found>) => setFound((f) => f!.map((x) => (x === p ? { ...x, ...to } : x)));

  async function add() {
    setBusy(true); setErr("");
    try {
      const r = await api<{ count: number }>("/api/dept/programmes", { body: { items: fresh } });
      toast(`${r.count} programme${r.count > 1 ? "s" : ""} added.`, "success");
      close(); onAdded();
    } catch (ex) { setErr(ex instanceof ApiError ? ex.message : "Could not add them. Please try again."); }
    finally { setBusy(false); }
  }

  return (
    <Modal open={open} onClose={close} title={found ? "Check, then add" : "Add your programmes"}>
      <div className="grid gap-4 text-sm">
        {!found ? (
          <>
            <label onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); const f = e.dataTransfer.files?.[0]; if (f) read(f); }}
              className="flex cursor-pointer items-center gap-3 rounded-xl border border-dashed border-blue-300 bg-blue-50 px-4 py-4 focus-within:ring-2 focus-within:ring-blue-600 hover:border-blue-500">
              <FileUp className="h-5 w-5 shrink-0 text-blue-700" />
              <span><span className="block font-semibold text-slate-900">Drop a file, or press to choose</span><span className="text-xs text-slate-600">Any Word, PDF or Excel file that has the programme names</span></span>
              <input type="file" accept=".docx,.pdf,.xlsx" className="sr-only" disabled={busy} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) read(f); }} />
            </label>
            <label className="grid gap-1.5 text-[13px] font-semibold text-slate-700">Or paste the names, one on each line
              <Textarea rows={5} value={text} onChange={(e) => setText(e.target.value)} placeholder={"B.Sc. in Chemistry\nM.Sc. in Biochemistry"} />
            </label>
          </>
        ) : (
          <>
            <p className="text-slate-600">{fresh.length ? "Correct anything that is not right. Nothing is added until you press Add." : "These programmes are all in the portal already."}{fresh.length > 0 && old > 0 && ` ${old} already there ${old > 1 ? "are" : "is"} left out.`}</p>
            {fresh.length > 0 && (
              <ul className="grid max-h-[50vh] gap-2 overflow-y-auto pr-1">
                {fresh.map((p, i) => (
                  <li key={i} className="grid grid-cols-[1fr_1fr_36px] items-end gap-2 rounded-lg border border-[#d3e2fa] bg-[#f3f8ff] p-3">
                    <label className="col-span-3 grid gap-1 text-[13px] font-semibold text-slate-700">Programme<Input value={p.name} onChange={(e) => change(p, { name: e.target.value })} /></label>
                    <label className="grid gap-1 text-[13px] font-semibold text-slate-700">Code<Input value={p.code} onChange={(e) => change(p, { code: e.target.value.toUpperCase() })} /></label>
                    <label className="grid gap-1 text-[13px] font-semibold text-slate-700">Length
                      <Select value={p.semesters} onChange={(e) => change(p, { semesters: Number(e.target.value) })}>{[2, 4, 6, 8, 10].map((n) => <option key={n} value={n}>{n / 2} year{n > 2 ? "s" : ""}</option>)}</Select>
                    </label>
                    <button type="button" onClick={() => setFound((f) => f!.filter((x) => x !== p))} aria-label={`Leave out ${p.name}`} title="Leave out" className="grid h-10 w-9 place-items-center rounded-lg text-slate-600 hover:bg-slate-200"><X className="h-4 w-4" /></button>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
        {err && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">{err}</p>}
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={found ? () => { setFound(null); setErr(""); } : close}>{found ? "Back" : "Cancel"}</Button>
          {found ? fresh.length > 0 && <Button onClick={add} disabled={busy}><Plus className="h-4 w-4" /> Add {fresh.length} programme{fresh.length > 1 ? "s" : ""}</Button>
            : <Button onClick={() => read()} disabled={busy || !text.trim()}>{busy ? "Reading…" : "Find the programmes"}</Button>}
        </div>
      </div>
    </Modal>
  );
}
