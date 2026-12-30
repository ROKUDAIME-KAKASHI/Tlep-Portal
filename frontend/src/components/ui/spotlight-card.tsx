import * as React from "react";
import { cn } from "@/lib/utils";

/** A white panel. `interactive`: the whole panel is a link, and answers the pointer. */
export function SpotlightCard({ className, children, interactive = false, ...props }: React.HTMLAttributes<HTMLDivElement> & { interactive?: boolean }) {
  return (
    <div
      className={cn("relative rounded-2xl border border-[#d3e2fa] bg-white", interactive && "transition-[border-color,transform] duration-150 hover:-translate-y-0.5 hover:border-[#1d56c4]", className)}
      {...props}
    >
      {children}
    </div>
  );
}
