import { AnimatePresence, motion } from "framer-motion";
import { X } from "lucide-react";

export interface ToastItem {
  id: string;
  text: string;
  kind?: "info" | "success" | "error";
  onClick?: () => void;
}

export function ToastStack({ items, onDismiss }: { items: ToastItem[]; onDismiss: (id: string) => void }) {
  return (
    <div role="status" aria-live="polite" className="no-print fixed bottom-[calc(var(--dock)+16px)] right-4 z-50 grid w-[min(380px,calc(100vw-2rem))] gap-2">
      <AnimatePresence initial={false}>
        {items.map((t) => (
          <motion.div
            key={t.id}
            layout
            initial={{ opacity: 0, y: 20, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, x: 24, scale: 0.95 }}
            transition={{ type: "spring", stiffness: 360, damping: 28 }}
            className={`flex items-start gap-3 rounded-xl border px-4 py-3 text-sm shadow-xl ${
              t.kind === "error"
                ? "border-transparent bg-[#9c2323] text-white"
                : t.kind === "success"
                  ? "border-transparent bg-[#07603a] text-white"
                  : "border-transparent bg-[#12408f] text-white"
            }`}
          >
            <div className="flex-1 font-medium leading-snug" onClick={t.onClick} style={{ cursor: t.onClick ? "pointer" : "default" }}>
              {t.text}
            </div>
            <button
              type="button"
              onClick={() => onDismiss(t.id)}
              aria-label="Close"
              className="rounded p-0.5 text-white/70 hover:bg-white/10 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}
