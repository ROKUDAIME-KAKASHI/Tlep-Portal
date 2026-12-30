import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

/** For a link that looks like a button: className={buttonVariants({ variant: "ghost" })} */
export const buttonVariants = cva(
  "inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-[10px] border font-semibold transition-[background-color,border-color,color,transform] duration-150 active:translate-y-px focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563eb] disabled:pointer-events-none disabled:opacity-50",
  {
    variants: {
      variant: {
        primary: "border-[#1d56c4] bg-[#1d56c4] text-white hover:border-[#12408f] hover:bg-[#12408f]",
        ghost: "border-[#b9d0f3] bg-white text-[#12408f] hover:border-[#1d56c4] hover:bg-[#f3f8ff]",
        quiet: "border-transparent bg-transparent text-slate-600 hover:bg-[#e8f0fe] hover:text-[#12408f]",
        danger: "border-red-700 bg-red-600 text-white hover:bg-red-700",
      },
      size: {
        sm: "h-9 px-3 text-[13px]",
        md: "h-11 px-4 text-sm",
        lg: "h-12 px-5 text-[15px]",
        icon: "h-9 w-9 p-0",
      },
    },
    defaultVariants: { variant: "primary", size: "md" },
  }
);

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(({ className, variant, size, ...props }, ref) => (
  <button ref={ref} className={cn(buttonVariants({ variant, size }), className)} {...props} />
));
Button.displayName = "Button";
