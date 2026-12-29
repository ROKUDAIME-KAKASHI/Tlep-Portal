import { motion } from "framer-motion";
import { cn } from "@/lib/utils";

export interface StatusCounts {
  all: number;
  new: number;
  draft: number;
  submitted: number;
  returned: number;
  approved: number;
  percent?: number;
}

export const STATUS_META = [
  { key: "approved", label: "Approved", desc: "Checked & complete", dot: "bg-emerald-500", bar: "bg-emerald-500", chip: "border-emerald-200 bg-emerald-50 text-emerald-800", num: "text-emerald-700" },
  { key: "submitted", label: "To review", desc: "Waiting for Office", dot: "bg-amber-500", bar: "bg-amber-500", chip: "border-amber-200 bg-amber-50 text-amber-800", num: "text-amber-700" },
  { key: "returned", label: "Sent back", desc: "Needs corrections", dot: "bg-red-500", bar: "bg-red-500", chip: "border-red-200 bg-red-50 text-red-800", num: "text-red-700" },
  { key: "draft", label: "In progress", desc: "Being filled in", dot: "bg-blue-500", bar: "bg-blue-500", chip: "border-blue-200 bg-blue-50 text-blue-800", num: "text-blue-700" },
  { key: "new", label: "Not started", desc: "Nothing opened yet", dot: "bg-slate-400", bar: "bg-slate-300", chip: "border-slate-200 bg-slate-100 text-slate-700", num: "text-slate-600" },
] as const;

export function StackedStatusBar({ counts, height = "h-2.5", className }: { counts: StatusCounts; height?: string; className?: string }) {
  const total = counts.all || 0;
  if (!total) {
    return <div className={cn("w-full rounded-full bg-slate-200/70", height, className)} title="No courses yet" />;
  }
  const segs: { key: string; label: string; n: number; bar: string }[] = [
    { key: "approved", label: "Approved", n: counts.approved, bar: "bg-emerald-500" },
    { key: "submitted", label: "To review", n: counts.submitted, bar: "bg-amber-500" },
    { key: "returned", label: "Sent back", n: counts.returned, bar: "bg-red-500" },
    { key: "draft", label: "In progress", n: counts.draft, bar: "bg-blue-500" },
    { key: "new", label: "Not started", n: counts.new, bar: "bg-slate-300" },
  ];
  return (
    <div role="img" aria-label={segs.filter((s) => s.n).map((s) => `${s.label} ${s.n}`).join(", ")} className={cn("flex w-full overflow-hidden rounded-full bg-slate-200/70", height, className)}>
      {segs.map((s) => {
        if (!s.n) return null;
        const pct = (100 * s.n) / total;
        return (
          <motion.div
            key={s.key}
            initial={{ width: 0 }}
            animate={{ width: `${pct}%` }}
            transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
            title={`${s.label}: ${s.n} of ${total} (${Math.round(pct)}%)`}
            className={cn("h-full transition-opacity hover:opacity-85", s.bar)}
          />
        );
      })}
    </div>
  );
}

export function StatusLegend({
  active,
  onSelect,
  counts,
}: {
  active?: string;
  onSelect?: (key: string) => void;
  counts?: StatusCounts;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[#dce3ee] bg-white px-3.5 py-2.5 shadow-[0_1px_2px_rgba(11,36,79,0.03)]">
      <span className="mr-1 text-[11px] font-bold uppercase tracking-wider text-slate-400">Status key</span>
      {STATUS_META.map((m) => {
        const val = counts ? counts[m.key] : undefined;
        const isOn = active === m.key;
        const Tag = onSelect ? "button" : "span";
        return (
          <Tag
            key={m.key}
            type={onSelect ? "button" : undefined}
            onClick={onSelect ? () => onSelect(isOn ? "all" : m.key) : undefined}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition-all",
              isOn ? `${m.chip} ring-2 ring-offset-1 ring-blue-500/40 font-semibold` : "border-slate-200 bg-slate-50/70 text-slate-700",
              onSelect && "cursor-pointer hover:border-slate-300 hover:bg-white"
            )}
            title={m.desc}
          >
            <span className={cn("h-2 w-2 rounded-full", m.dot)} />
            <span className="font-semibold">{m.label}</span>
            <span className="hidden text-slate-400 sm:inline">— {m.desc}</span>
            {val !== undefined && (
              <span className={cn("ml-0.5 rounded-full bg-white px-1.5 py-0.2 text-[11px] font-bold tabular-nums shadow-xs", m.num)}>
                {val}
              </span>
            )}
          </Tag>
        );
      })}
    </div>
  );
}
