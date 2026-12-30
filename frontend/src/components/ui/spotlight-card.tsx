import * as React from "react";
import { motion } from "framer-motion";
import { cn } from "@/lib/utils";

interface SpotlightCardProps extends React.HTMLAttributes<HTMLDivElement> {
  interactive?: boolean;
  delay?: number;
}

export function SpotlightCard({
  className,
  children,
  interactive = false,
  delay = 0,
  onPointerMove,
  ...props
}: SpotlightCardProps) {
  const ref = React.useRef<HTMLDivElement>(null);

  function handleMove(e: React.PointerEvent<HTMLDivElement>) {
    if (ref.current) {
      const r = ref.current.getBoundingClientRect();
      ref.current.style.setProperty("--mx", `${e.clientX - r.left}px`);
      ref.current.style.setProperty("--my", `${e.clientY - r.top}px`);
    }
    onPointerMove?.(e);
  }

  return (
    <motion.div
      ref={ref}
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.36, delay, ease: [0.22, 1, 0.36, 1] }}
      whileHover={interactive ? { y: -2 } : undefined}
      onPointerMove={handleMove}
      className={cn(
        "group relative overflow-hidden rounded-xl border border-[#d3e2fa] bg-white shadow-[0_1px_2px_rgba(24,78,170,0.05)] transition-colors",
        interactive && "hover:border-blue-300 hover:shadow-[0_12px_28px_-10px_rgba(24,78,170,0.16)]",
        className
      )}
      {...(props as React.ComponentProps<typeof motion.div>)}
    >
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-300 group-hover:opacity-100"
        style={{
          background:
            "radial-gradient(280px circle at var(--mx, 50%) var(--my, 0%), rgba(37,99,235,0.085), transparent 70%)",
        }}
      />
      <div className="relative">{children}</div>
    </motion.div>
  );
}
