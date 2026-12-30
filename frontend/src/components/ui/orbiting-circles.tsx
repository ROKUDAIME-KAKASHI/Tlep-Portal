import * as React from "react";
import { cn } from "@/lib/utils";

/** Magic UI's Orbiting Circles: its children go round the middle of the nearest `relative` box. */
export function OrbitingCircles({
  className, children, reverse, duration = 20, radius = 160, path = true, iconSize = 30,
}: { className?: string; children: React.ReactNode; reverse?: boolean; duration?: number; radius?: number; path?: boolean; iconSize?: number }) {
  return (
    <>
      {path && (
        <svg aria-hidden className="pointer-events-none absolute inset-0 size-full">
          <circle className="stroke-[#12408f]/12 stroke-1" cx="50%" cy="50%" r={radius} fill="none" strokeDasharray="3 5" />
        </svg>
      )}
      {React.Children.map(children, (child, i) => (
        <div
          style={{
            "--duration": duration, "--radius": radius, "--angle": (360 / React.Children.count(children)) * i, "--icon-size": `${iconSize}px`, "--calm-delay": `${i * 0.35}s`,
          } as React.CSSProperties}
          className={cn(
            "absolute flex size-(--icon-size) transform-gpu animate-orbit items-center justify-center rounded-full motion-reduce:animate-calm motion-reduce:[animation-delay:var(--calm-delay)] motion-reduce:[transform:rotate(calc(var(--angle)*1deg))_translateY(calc(var(--radius)*1px))_rotate(calc(var(--angle)*-1deg))]",
            reverse && "[animation-direction:reverse]",
            className
          )}
        >
          {child}
        </div>
      ))}
    </>
  );
}
