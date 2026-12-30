import * as React from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, Check, CheckCircle2, Circle, Clock, Info, Pen, TriangleAlert, Undo2, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { NumberTicker } from "@/components/ui/number-ticker";
import { StackedStatusBar, type StatusCounts } from "@/components/ui/status-legend";

/* The parts every page is made of. Look here before making a new one. */

/** The top of a page: where it belongs, its name, one line about it, and what can be done with the whole page. */
export function PageHead({ back, title, children, actions }: { back?: { to: string; label: string; state?: unknown }; title: React.ReactNode; children?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
      <div className="min-w-0 max-w-3xl">
        {back && (
          <Link to={back.to} state={back.state} className="no-print -ml-1 mb-1 inline-flex min-h-8 items-center gap-1.5 rounded-md px-1 text-[13px] font-semibold text-[#1d56c4] hover:underline">
            <ArrowLeft className="h-4 w-4" /> {back.label}
          </Link>
        )}
        <h1 className="text-[26px] font-bold leading-[1.15] tracking-[-0.02em] text-balance text-[#12408f] sm:text-[32px]">{title}</h1>
        {children && <div className="mt-1.5 text-[15px] leading-snug text-slate-600">{children}</div>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

/** The heading of a panel. */
export function PanelHead({ title, note, children, className }: { title: React.ReactNode; note?: React.ReactNode; children?: React.ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 pb-3 pt-4 sm:px-5", className)}>
      <div className="min-w-0">
        <h2 className="text-[17px] font-bold leading-snug tracking-[-0.01em] text-[#12408f]">{title}</h2>
        {note && <p className="mt-0.5 text-sm text-slate-600">{note}</p>}
      </div>
      {children}
    </div>
  );
}

const TONE: Record<string, { box: string; icon: LucideIcon; ic: string }> = {
  info: { box: "border-[#b9d0f3] bg-[#e8f0fe] text-[#0f2f6b]", icon: Info, ic: "text-[#1d56c4]" },
  good: { box: "border-emerald-200 bg-emerald-50 text-emerald-950", icon: CheckCircle2, ic: "text-[#0a7d4b]" },
  warn: { box: "border-amber-300 bg-amber-50 text-amber-950", icon: TriangleAlert, ic: "text-[#b45f06]" },
  bad: { box: "border-red-200 bg-red-50 text-red-950", icon: Undo2, ic: "text-[#c22f2f]" },
};

/** Something the person must know now, with what to do about it at the right. */
export function Notice({ tone = "info", children, action, className, role }: { tone?: "info" | "good" | "warn" | "bad"; children: React.ReactNode; action?: React.ReactNode; className?: string; role?: string }) {
  const t = TONE[tone], Icon = t.icon;
  return (
    <div role={role} className={cn("flex flex-wrap items-start gap-3 rounded-xl border px-4 py-3.5 text-sm leading-relaxed sm:px-5", t.box, className)}>
      <Icon aria-hidden className={cn("mt-0.5 h-[18px] w-[18px] shrink-0", t.ic)} />
      <div className="min-w-0 flex-1 basis-56">{children}</div>
      {action}
    </div>
  );
}

export type StatusKey = "new" | "draft" | "submitted" | "returned" | "approved";
const STOPS: { key: StatusKey; label: string; icon: LucideIcon; on: string }[] = [
  { key: "new", label: "Not started", icon: Circle, on: "border-slate-400 bg-white text-slate-600" },
  { key: "draft", label: "In progress", icon: Pen, on: "border-[#2563eb] bg-[#2563eb] text-white" },
  { key: "submitted", label: "To review", icon: Clock, on: "border-[#c77700] bg-[#c77700] text-white" },
  { key: "returned", label: "Sent back", icon: Undo2, on: "border-[#c93535] bg-[#c93535] text-white" },
  { key: "approved", label: "Approved", icon: Check, on: "border-[#0a7d4b] bg-[#0a7d4b] text-white" },
];

/** The way of a TLEP, with how many are at each stop. The same picture as on the sign-in page and the workflow.
    With `onSelect` a stop filters what is below it. */
export function StatusRail({ counts, active, onSelect, labels = {}, children }: { counts: StatusCounts; active?: string; onSelect?: (k: string) => void; labels?: Partial<Record<StatusKey, string>>; children?: React.ReactNode }) {
  const Tag = onSelect ? "button" : "div";
  return (
    <section aria-label="Status of the TLEPs" className="rounded-2xl border border-[#d3e2fa] bg-white p-2 sm:p-3">
      <ol className="grid sm:grid-cols-5">
        {STOPS.map((s, i) => {
          const n = counts[s.key], Icon = s.icon, on = active === s.key;
          return (
            <li key={s.key} className="relative">
              {i > 0 && <span aria-hidden className={cn("absolute left-[29px] top-0 h-[calc(50%-15px)] border-l-2 sm:left-0 sm:right-[calc(100%-20px)] sm:top-[33px] sm:h-0 sm:border-l-0 sm:border-t-2", s.key === "returned" ? "border-dashed border-[#b9d0f3]" : "border-[#b9d0f3]")} />}
              {i < 4 && <span aria-hidden className={cn("absolute bottom-0 left-[29px] h-[calc(50%-15px)] border-l-2 sm:bottom-auto sm:left-[56px] sm:right-0 sm:top-[33px] sm:h-0 sm:border-l-0 sm:border-t-2", STOPS[i + 1].key === "returned" ? "border-dashed border-[#b9d0f3]" : "border-[#b9d0f3]")} />}
              <Tag
                {...(onSelect ? { type: "button" as const, "aria-pressed": on, onClick: () => onSelect(on ? "all" : s.key) } : {})}
                className={cn("relative flex w-full items-center gap-3 rounded-xl px-[14px] py-2 text-left sm:grid sm:gap-0 sm:px-5 sm:py-[18px]",
                  onSelect && "transition-colors hover:bg-[#f3f8ff] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#2563eb]", on && "bg-[#e8f0fe] hover:bg-[#e8f0fe]")}
              >
                <span aria-hidden className={cn("relative grid h-8 w-8 shrink-0 place-items-center rounded-full border-2", n ? s.on : "border-[#b9d0f3] bg-white text-[#7f9cc9]")}><Icon className="h-[15px] w-[15px]" strokeWidth={2.6} /></span>
                <span className="order-3 ml-auto text-xl font-bold leading-none text-[#0f2350] sm:order-none sm:ml-0 sm:mt-3 sm:text-[30px]"><NumberTicker value={n} /></span>
                <span className="text-sm font-semibold text-slate-700 sm:mt-1.5">{labels[s.key] || s.label}</span>
              </Tag>
            </li>
          );
        })}
      </ol>
      <div className="mt-2 grid gap-2 px-3 pb-2 sm:px-5 sm:pb-3">
        <StackedStatusBar counts={counts} height="h-2" />
        {children && <div className="text-sm text-slate-600">{children}</div>}
      </div>
    </section>
  );
}

const SQUARE: Record<string, string> = {
  yes: "bg-[#0a7d4b] text-white", na: "bg-slate-300 text-slate-700", partially: "bg-[#c77700] text-white", no: "bg-[#c93535] text-white",
  "": "bg-white text-[#1d56c4] shadow-[inset_0_0_0_1.5px_#8fb3ef]",
};
const SQUARE_NAME: Record<string, string> = { yes: "Yes", na: "Not applicable", partially: "Partly", no: "No", "": "To check" };

/** The 53 points as 53 squares: one look says how a TLEP stands. With `onPick` a square goes to its point. */
export function PointGrid({ points, onPick, className }: { points: { item_no: number; component: string; status: string }[]; onPick?: (no: number) => void; className?: string }) {
  const n = (s: string) => points.filter((p) => (p.status || "") === s).length;
  return (
    <div className={className}>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(26px,1fr))] gap-1" role={onPick ? "group" : "img"} aria-label={`${n("yes") + n("na")} of ${points.length} points met`}>
        {points.map((p) => {
          const cls = cn("grid h-[26px] place-items-center rounded-[5px] text-[11px] font-semibold tabular-nums", SQUARE[p.status || ""] || SQUARE[""]);
          const say = `${p.item_no}. ${p.component}: ${SQUARE_NAME[p.status || ""] || ""}`;
          return onPick
            ? <button key={p.item_no} type="button" title={say} aria-label={say} onClick={() => onPick(p.item_no)} className={cn(cls, "transition-transform hover:scale-115 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563eb]")}>{p.item_no}</button>
            : <span key={p.item_no} title={say} aria-hidden className={cls}>{p.item_no}</span>;
        })}
      </div>
      <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-[13px] text-slate-700">
        {["yes", "partially", "no", "na", ""].filter((s) => n(s)).map((s) => (
          <li key={s} className="inline-flex items-center gap-1.5"><i aria-hidden className={cn("h-3 w-3 rounded-[3px]", SQUARE[s])} /><b className="tabular-nums text-slate-900">{n(s)}</b> {SQUARE_NAME[s]}</li>
        ))}
      </ul>
    </div>
  );
}
