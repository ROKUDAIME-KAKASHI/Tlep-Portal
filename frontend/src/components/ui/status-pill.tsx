import { cn } from "@/lib/utils";

const MAP: Record<string, { label: string; cls: string }> = {
  approved: { label: "Approved", cls: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  submitted: { label: "With the Office", cls: "bg-amber-50 text-amber-800 border-amber-200" },
  returned: { label: "Sent back", cls: "bg-red-50 text-red-700 border-red-200" },
  draft: { label: "In progress", cls: "bg-blue-50 text-blue-700 border-blue-200" },
  new: { label: "Not started", cls: "bg-slate-100 text-slate-600 border-slate-200" },
};

export function StatusPill({ state, label }: { state: string; label?: string }) {
  const meta = MAP[state] || MAP.new;
  return (
    <span className={cn("inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-semibold", meta.cls)}>
      <span className="h-1.5 w-1.5 rounded-full bg-current opacity-80" />
      {label || meta.label}
    </span>
  );
}
