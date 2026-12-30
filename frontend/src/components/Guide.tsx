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
  const left = done.parts.filter(([, p]) => p < 100).sort((a, b) => a[1] - b[1]).map(([k]) => PART[k] || k);
  return (
    <div className={`grid gap-1 ${tight ? "min-w-0 sm:min-w-[130px]" : ""}`} title={done.parts.map(([k, p]) => `${PART[k] || k}: ${p}%`).join("\n")}>
      <ProgressBar value={done.percent} barClassName="from-blue-500 to-blue-700" />
      <small className="text-xs text-slate-600"><b className="text-slate-900 tabular-nums">{done.percent}% filled</b>{left.length > 0 && <span className={tight ? "hidden sm:inline" : ""}> · next: {left.slice(0, 2).join(", ")}</span>}</small>
    </div>
  );
}

/** What to do now, one step after another. The first one not done is the one to do. */
export interface Step { title: string; text: string; done: boolean; href?: string }

export function StepGuide({ steps }: { steps: Step[] }) {
  const at = steps.findIndex((s) => !s.done);
  return (
    <section aria-label="What to do next" className="rounded-xl border border-blue-200 bg-white p-4 shadow-xs sm:p-5">
      <h2 className="text-base font-bold text-[#12408f]">{at < 0 ? "All steps are done" : "What to do next"}</h2>
      <ol className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {steps.map((s, i) => {
          const now = i === at;
          const body = (
            <>
              <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-full text-xs font-bold ${s.done ? "bg-blue-100 text-blue-700" : now ? "bg-white text-blue-700" : "border border-slate-300 text-slate-500"}`}>
                {s.done ? <Check className="h-4 w-4" aria-label="Done" /> : i + 1}
              </span>
              <span className="min-w-0">
                <span className={`block text-sm font-semibold ${now ? "text-white" : s.done ? "text-slate-500" : "text-slate-900"}`}>{s.title}</span>
                <span className={`block text-xs ${now ? "text-blue-100" : "text-slate-500"}`}>{s.text}</span>
              </span>
            </>
          );
          const cls = `flex h-full items-start gap-3 rounded-lg p-3 ${now ? "bg-[#1a56c4]" : "bg-slate-50"}`;
          return (
            <li key={s.title} aria-current={now ? "step" : undefined}>
              {s.href && !s.done ? <a href={s.href} className={`${cls} focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 ${now ? "hover:bg-[#12408f]" : "hover:bg-blue-50"}`}>{body}</a> : <div className={cls}>{body}</div>}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
