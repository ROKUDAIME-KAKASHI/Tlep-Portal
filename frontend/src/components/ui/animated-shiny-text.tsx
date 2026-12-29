import * as React from "react";
import { cn } from "@/lib/utils";

/** Magic UI's Animated Shiny Text: a light passes over the words. */
export function AnimatedShinyText({ children, className, shimmerWidth = 110 }: { children: React.ReactNode; className?: string; shimmerWidth?: number }) {
  return (
    <span
      style={{ "--shiny-width": `${shimmerWidth}px` } as React.CSSProperties}
      className={cn(
        "animate-shiny-text bg-linear-to-r from-transparent via-[#0b244f] via-50% to-transparent bg-size-[var(--shiny-width)_100%] bg-clip-text bg-position-[0_0] bg-no-repeat text-slate-500/80 motion-reduce:animate-none motion-reduce:bg-none motion-reduce:text-slate-600",
        className
      )}
    >
      {children}
    </span>
  );
}
