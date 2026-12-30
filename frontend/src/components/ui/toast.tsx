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
    <div className="fixed bottom-4 right-4 z-50 grid w-[min(380px,calc(100vw-2rem))] gap-2">
      <AnimatePresence initial={false}>
        {items.map((t) => (
          <motion.div
            key={t.id}
            layout
            initial={{ opacity: 0, y: 20, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, x: 24, scale: 0.95 }}
            transition={{ type: "spring", stiffness: 360, damping: 28 }}
            className={`flex items-start gap-3 rounded-xl border px-4 py-3 text-sm shadow-xl backdrop-blur-md ${
              t.kind === "error"
                ? "border-red-300 bg-red-950/95 text-white"
                : t.kind === "success"
                  ? "border-emerald-300 bg-emerald-950/95 text-white"
                  : "border-white/15 bg-[#1a56c4]/95 text-white"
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
