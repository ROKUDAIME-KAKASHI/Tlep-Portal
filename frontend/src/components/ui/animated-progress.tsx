import { motion } from "framer-motion";
import { cn } from "@/lib/utils";

export function ProgressBar({ value, className, barClassName }: { value: number; className?: string; barClassName?: string }) {
  const pct = Math.max(0, Math.min(100, value));
  return (
    <div className={cn("h-2 w-full overflow-hidden rounded-full bg-slate-200/80", className)}>
      <motion.div
        initial={{ scaleX: 0 }}
        animate={{ scaleX: pct / 100 }}
        transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
        style={{ transformOrigin: "left center" }}
        className={cn("h-full w-full rounded-full bg-[#2563eb]", barClassName)}
      />
    </div>
  );
}

export interface Score {
  yes: number;
  partially: number;
  no: number;
  na: number;
  met: number;
  bad: number;
  left: number;
  all: number;
  percent: number;
}

export function ScoreBar({ score, big = false }: { score: Score; big?: boolean }) {
  const okW = score.all ? (100 * score.met) / score.all : 0;
  const badW = score.all ? (100 * score.bad) / score.all : 0;
  return (
    <div className="grid gap-1">
      <div className={cn("flex w-full overflow-hidden rounded-full bg-slate-200/80", big ? "h-2.5" : "h-1.5")}>
        <motion.div
          initial={{ width: 0 }}
          animate={{ width: `${okW}%` }}
          transition={{ duration: 0.65, ease: [0.22, 1, 0.36, 1] }}
          className="h-full bg-[#0a7d4b]"
        />
        <motion.div
          initial={{ width: 0 }}
          animate={{ width: `${badW}%` }}
          transition={{ duration: 0.65, delay: 0.08, ease: [0.22, 1, 0.36, 1] }}
          className="h-full bg-[#c93535]"
        />
      </div>
      <small className="text-[13px] text-slate-600 tabular-nums">
        <b className="text-slate-900">{score.met}</b> of {score.all} met
        {score.bad > 0 && <>, <b className="text-red-700">{score.bad}</b> not met</>}
        {score.left > 0 && <>, {score.left} to check</>}
      </small>
    </div>
  );
}
