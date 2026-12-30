import { CheckCircle2, Circle, Clock, Pen, Undo2, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

const MAP: Record<string, { label: string; icon: LucideIcon; cls: string }> = {
  approved: { label: "Approved", icon: CheckCircle2, cls: "bg-emerald-50 text-emerald-800 border-emerald-200" },
  submitted: { label: "To review", icon: Clock, cls: "bg-amber-50 text-amber-800 border-amber-300" },
  returned: { label: "Sent back", icon: Undo2, cls: "bg-red-50 text-red-800 border-red-200" },
  draft: { label: "In progress", icon: Pen, cls: "bg-blue-50 text-blue-800 border-blue-200" },
  new: { label: "Not started", icon: Circle, cls: "bg-slate-100 text-slate-600 border-slate-200" },
};

export function StatusPill({ state, label }: { state: string; label?: string }) {
  const meta = MAP[state] || MAP.new;
  const Icon = meta.icon;   // a shape for each status, so that colour is not the only sign
  return (
    <span className={cn("inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border px-2 py-1 text-[13px] font-semibold leading-none", meta.cls)}>
      <Icon className="h-3.5 w-3.5" aria-hidden />
      {label || meta.label}
    </span>
  );
}
