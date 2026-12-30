import * as React from "react";
import { Check } from "lucide-react";
import { ProgressBar } from "@/components/ui/animated-progress";

/** How much of a TLEP is filled, from the portal: each part counts alike. */
export interface Done { percent: number; parts: [string, number][] }

const PART: Record<string, string> = {
  course: "Course details", pos: "Programme outcomes", los: "Learning outcomes", cos: "Course outcomes", mapping: "CO to PO mapping", dimensions: "Dimensions",
  activities: "Teaching methods", modules: "Course contents", books: "Books", sessions: "Session plan", assessments: "Assessment plan",
};

export function DoneBar({ done, tight = false }: { done?: Done | null; tight?: boolean }) {
  if (!done) return null;
  const left = done.percent >= 100 ? [] : done.parts.filter(([, p]) => p < 100).sort((a, b) => a[1] - b[1]).map(([k]) => PART[k] || k);
  return (
    <div className={`grid gap-1 ${tight ? "min-w-0 sm:min-w-[130px]" : ""}`} title={done.parts.map(([k, p]) => `${PART[k] || k}: ${p}%`).join("\n")}>
      <ProgressBar value={done.percent} />
      <small className="text-[13px] leading-snug text-slate-600"><b className="text-slate-900 tabular-nums">{done.percent}% filled{left.length > 0 && "."}</b>{left.length > 0 && <span className={tight ? "hidden sm:inline" : ""}> Next: {left.slice(0, 2).join(", ")}</span>}</small>
    </div>
  );
}

/** What to do now, one step after another. The first one not done is the one to do. */
export interface Step { title: string; text: string; done: boolean; href?: string }

export function StepGuide({ steps }: { steps: Step[] }) {
  const at = steps.findIndex((s) => !s.done);
  return (
    <section aria-label="What to do next" className="rounded-2xl border border-[#d3e2fa] bg-white p-4 sm:p-5">
      <h2 className="text-[17px] font-bold leading-snug tracking-[-0.01em] text-[#12408f]">What to do next</h2>
      <ol className="mt-3 grid sm:grid-cols-2 xl:grid-cols-1">
        {steps.map((s, i) => {
          const now = i === at;
          const body = (
            <>
              <span className={`relative grid h-8 w-8 shrink-0 place-items-center rounded-full border-2 text-sm font-bold ${s.done ? "border-[#0a7d4b] bg-[#0a7d4b] text-white" : now ? "border-[#1d56c4] bg-[#1d56c4] text-white" : "border-[#b9d0f3] bg-white text-slate-600"}`}>
                {s.done ? <Check className="h-4 w-4" strokeWidth={3} aria-label="Done" /> : i + 1}
              </span>
              <span className="min-w-0 self-center">
                <span className={`block text-[15px] font-semibold leading-tight ${s.done ? "text-slate-600" : "text-[#0f2350]"}`}>{s.title}</span>
                {!s.done && <span className="mt-0.5 block text-[13px] leading-snug text-slate-600">{s.text}</span>}
              </span>
            </>
          );
          const cls = `relative flex items-start gap-3 rounded-xl p-2.5 ${now ? "bg-[#e8f0fe]" : ""}`;
          return (
            <li key={s.title} aria-current={now ? "step" : undefined} className="relative">
              {i < steps.length - 1 && <span aria-hidden className="absolute bottom-[-10px] left-[25px] top-[42px] hidden border-l-2 border-[#b9d0f3] xl:block" />}
              {s.href && !s.done ? <a href={s.href} className={`${cls} hover:bg-[#dce8fb] focus-visible:outline-2 focus-visible:outline-[#2563eb]`}>{body}</a> : <div className={cls}>{body}</div>}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
