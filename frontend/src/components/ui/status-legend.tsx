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

export function StackedStatusBar({ counts, height = "h-2.5", className }: { counts: StatusCounts; height?: string; className?: string }) {
  const total = counts.all || 0;
  if (!total) {
    return <div className={cn("w-full rounded-full bg-slate-200/70", height, className)} />;
  }
  const segs: { key: string; label: string; n: number; bar: string }[] = [
    { key: "new", label: "Not started", n: counts.new, bar: "bg-slate-300" },
    { key: "draft", label: "In progress", n: counts.draft, bar: "bg-[#2563eb]" },
    { key: "submitted", label: "To review", n: counts.submitted, bar: "bg-[#c77700]" },
    { key: "returned", label: "Sent back", n: counts.returned, bar: "bg-[#c93535]" },
    { key: "approved", label: "Approved", n: counts.approved, bar: "bg-[#0a7d4b]" },
  ];
  return (
    <div role="img" aria-label={segs.filter((s) => s.n).map((s) => `${s.label} ${s.n}`).join(", ")} className={cn("flex w-full gap-0.5 overflow-hidden rounded-full bg-slate-200/70", height, className)}>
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
