import { BookOpen, CheckCircle2, ClipboardCheck, FileText, GraduationCap } from "lucide-react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";
import { AnimatedShinyText } from "./animated-shiny-text";
import { OrbitingCircles } from "./orbiting-circles";

const CHIP = "grid size-full place-items-center rounded-full border border-[#d3e2fa] bg-white shadow-[0_4px_12px_-4px_rgba(24,78,170,0.25)]";

/** The JAIN logo with the steps of a TLEP going round it. `over`: on top of the page, while a document is read. */
export function LoadingScreen({ text = "Opening the TLEP Portal…", note, over = false }: { text?: string; note?: string; over?: boolean }) {
  const screen = (
    <div role="status" aria-live="polite" className={cn("grid place-items-center overflow-hidden px-4", over ? "fixed inset-0 z-50 animate-appear bg-[#f3f8ff]/90 backdrop-blur-sm" : "min-h-screen")}>
      <div className="grid justify-items-center gap-5 text-center">
        <div className="relative flex size-72 items-center justify-center">
          <img src="/jain-logo.png" alt="" className="h-9 w-auto" />
          <OrbitingCircles radius={118} duration={14} iconSize={38}>
            <span className={CHIP}><FileText className="h-4 w-4 text-blue-600" /></span>
            <span className={CHIP}><ClipboardCheck className="h-4 w-4 text-amber-600" /></span>
            <span className={CHIP}><CheckCircle2 className="h-4 w-4 text-emerald-600" /></span>
          </OrbitingCircles>
          <OrbitingCircles radius={78} duration={10} iconSize={28} reverse>
            <span className={CHIP}><BookOpen className="h-3.5 w-3.5 text-[#12408f]" /></span>
            <span className={CHIP}><GraduationCap className="h-3.5 w-3.5 text-[#12408f]" /></span>
          </OrbitingCircles>
        </div>
        <div>
          <AnimatedShinyText className="text-base font-semibold">{text}</AnimatedShinyText>
          {note && <p className="mt-1 text-xs text-slate-500">{note}</p>}
        </div>
      </div>
    </div>
  );
  return over ? createPortal(screen, document.body) : screen;
}
