import * as React from "react";
import { Link } from "react-router-dom";
import { CheckCircle2, Clock, FileText, Info, Loader2, TriangleAlert, X } from "lucide-react";
import { api, ApiError, type Message } from "@/lib/api";
import { Button } from "@/components/ui/button";

type State = "waiting" | "reading" | "done" | "there" | "failed";
interface Item { file: File; state: State; text: string; id?: number; data?: Record<string, unknown> }

const ICON = { waiting: Clock, reading: Loader2, done: CheckCircle2, there: Info, failed: TriangleAlert };
const TONE = { waiting: "text-slate-500", reading: "animate-spin text-[#1d56c4]", done: "text-[#0a7d4b]", there: "text-[#1d56c4]", failed: "text-[#b45f06]" };

/** Many TLEP files of one programme, one after another. One that cannot be read never stops the others. */
export function ManyFiles({ programme, files, onClose, onAlone, onDone }: { programme: string; files: File[]; onClose: () => void; onAlone: (file: File, data?: Record<string, unknown>) => void; onDone: () => void }) {
  const [items, setItems] = React.useState<Item[]>(() => files.map((file) => ({ file, state: "waiting", text: "" })));
  const [going, setGoing] = React.useState(false);
  const stop = React.useRef(false);
  React.useEffect(() => () => { stop.current = true; }, []);
  React.useEffect(() => {
    if (!going) return;
    const ask = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [going]);

  const put = (file: File, to: Partial<Item>) => setItems((all) => all.map((x) => (x.file === file ? { ...x, ...to } : x)));

  async function readAll() {
    stop.current = false;
    setGoing(true);
    for (const { file } of items.filter((x) => x.state === "waiting" || x.state === "failed")) {
      if (stop.current) break;
      put(file, { state: "reading", text: "Reading…" });
      const fd = new FormData();
      fd.append("programme", programme);
      fd.append("file", file);
      try {
        const r = await api<{ id: number; messages: Message[] }>("/api/dept/open", { form: fd });
        const there = r.messages.some((m) => m.kind === "info");
        put(file, { state: there ? "there" : "done", id: r.id, text: r.messages.map((m) => m.text).join(" ") });
      } catch (ex) {
        const need = ex instanceof ApiError && ex.data.need === "semester";
        put(file, { state: "failed", data: ex instanceof ApiError ? ex.data : undefined,
          text: need ? "The course code or the semester is not clear in this file. Do this one alone." : ex instanceof ApiError ? ex.message : "No connection. Try again." });
      }
    }
    setGoing(false);
    onDone();
  }

  const count = (s: State) => items.filter((x) => x.state === s).length;
  const left = count("waiting") + count("failed"), begun = items.some((x) => x.state !== "waiting");

  return (
    <div className="grid gap-3 rounded-2xl border border-[#b9d0f3] bg-[#f3f8ff] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p role="status" className="text-[15px] font-semibold text-[#12408f]">
          {going ? `Reading ${items.length - count("waiting")} of ${items.length}. Keep this page open.` : begun ? `${count("done")} of ${items.length} files are in${count("failed") ? `, ${count("failed")} need you` : ""}.` : `${items.length} files chosen`}
        </p>
        <Button type="button" variant="quiet" size="sm" onClick={() => { stop.current = true; onClose(); }}><X className="h-4 w-4" /> {going ? "Stop" : "Close"}</Button>
      </div>
      <ul className="grid max-h-96 gap-2 overflow-y-auto">
        {items.map((x, i) => {
          const Icon = ICON[x.state];
          return (
            <li key={i} className="flex flex-wrap items-start gap-x-3 gap-y-2 rounded-xl border border-[#d3e2fa] bg-white px-3 py-2.5 text-sm">
              <Icon aria-hidden className={`mt-0.5 h-4 w-4 shrink-0 ${TONE[x.state]}`} />
              <span className="min-w-0 flex-1 basis-52"><b className="block break-words text-[#0f2350]">{x.file.name}</b>{x.text && <span className="text-[13px] text-slate-600">{x.text}</span>}</span>
              {x.id && <Link to={`/department/tlep/${x.id}`} className="font-semibold text-[#1d56c4] hover:underline">Open</Link>}
              {x.data?.need === "semester" && x.state === "failed" && !going && <button type="button" onClick={() => onAlone(x.file, x.data)} className="cursor-pointer font-semibold text-[#1d56c4] hover:underline">Do this one alone</button>}
            </li>
          );
        })}
      </ul>
      {left > 0 && (
        <div className="flex flex-wrap items-center justify-end gap-3">
          {!programme && <span className="text-sm text-slate-600">Choose the programme first. All these files go under it.</span>}
          <Button type="button" onClick={readAll} disabled={going || !programme}><FileText className="h-4 w-4" /> {going ? "Reading…" : begun ? `Try ${left} again` : `Read all ${left} files`}</Button>
        </div>
      )}
    </div>
  );
}
