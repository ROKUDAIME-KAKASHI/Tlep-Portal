import * as React from "react";
import { useMotionValue, useSpring, useTransform, motion } from "framer-motion";

export function NumberTicker({ value, suffix = "", className = "" }: { value: number; suffix?: string; className?: string }) {
  const mv = useMotionValue(0);
  const spring = useSpring(mv, { stiffness: 120, damping: 22, mass: 0.8 });
  const text = useTransform(spring, (v) => `${Math.round(v)}${suffix}`);

  React.useEffect(() => {
    mv.set(value);
  }, [value, mv]);

  return <motion.span className={`tabular-nums ${className}`}>{text}</motion.span>;
}
