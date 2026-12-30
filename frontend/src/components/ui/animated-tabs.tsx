import { motion } from "framer-motion";
import { cn } from "@/lib/utils";

export interface TabItem {
  id: string;
  label: string;
  count?: number;
}

export function AnimatedTabs({
  tabs,
  active,
  onChange,
  layoutId = "tab-pill",
  className,
}: {
  tabs: TabItem[];
  active: string;
  onChange: (id: string) => void;
  layoutId?: string;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "inline-flex items-center gap-1 rounded-xl border border-slate-200/80 bg-slate-200/60 p-1",
        className
      )}
    >
      {tabs.map((t) => {
        const isActive = t.id === active;
        return (
          <button
            key={t.id}
            type="button"
            onClick={() => onChange(t.id)}
            className={cn(
              "relative rounded-lg px-3.5 py-1.5 text-sm font-medium transition-colors",
              isActive ? "text-[#12408f]" : "text-slate-600 hover:text-slate-900"
            )}
          >
            {isActive && (
              <motion.span
                layoutId={layoutId}
                transition={{ type: "spring", stiffness: 420, damping: 32 }}
                className="absolute inset-0 rounded-lg bg-white shadow-[0_1px_3px_rgba(24,78,170,0.12),0_0_0_1px_rgba(220,227,238,0.65)]"
              />
            )}
            <span className="relative z-10 inline-flex items-center gap-1.5">
              {t.label}
              {t.count !== undefined && (
                <span className={cn("rounded-full px-1.5 py-0.5 text-[11px] font-semibold tabular-nums", isActive ? "bg-blue-50 text-blue-700" : "bg-slate-300/60 text-slate-700")}>
                  {t.count}
                </span>
              )}
            </span>
          </button>
        );
      })}
    </div>
  );
}
