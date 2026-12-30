import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { motion } from "framer-motion";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50",
  {
    variants: {
      variant: {
        primary:
          "bg-gradient-to-b from-[#2f6fe4] to-[#1a52b8] text-white border border-[#1a56c4] shadow-[0_1px_0_rgba(255,255,255,0.16)_inset,0_2px_6px_rgba(24,78,170,0.2)] hover:from-[#3474ea] hover:to-[#1a4fb0]",
        ghost:
          "bg-white text-[#12408f] border border-[#b9d0f3] shadow-[0_1px_2px_rgba(24,78,170,0.04)] hover:bg-slate-50 hover:border-slate-400",
        subtle:
          "bg-slate-100 text-slate-800 border border-transparent hover:bg-slate-200",
        danger:
          "bg-red-600 text-white border border-red-700 hover:bg-red-700 shadow-sm",
        link: "text-blue-700 hover:underline p-0 h-auto",
      },
      size: {
        sm: "h-8 px-3 text-xs rounded-md",
        md: "h-10 px-4 text-sm",
        lg: "h-11 px-5 text-sm",
        icon: "h-8 w-8 p-0",
      },
    },
    defaultVariants: { variant: "primary", size: "md" },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, ...props }, ref) => (
    <motion.button
      ref={ref}
      whileTap={props.disabled ? undefined : { scale: 0.97 }}
      transition={{ duration: 0.1 }}
      className={cn(buttonVariants({ variant, size }), className)}
      {...(props as React.ComponentProps<typeof motion.button>)}
    />
  )
);
Button.displayName = "Button";
