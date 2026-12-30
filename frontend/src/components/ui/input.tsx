import * as React from "react";
import { cn } from "@/lib/utils";

const base =
  "w-full rounded-[10px] border border-[#9dbbea] bg-white px-3 py-2 text-[15px] font-normal text-slate-900 transition-colors placeholder:text-slate-500 focus:border-[#1d56c4] focus:outline-none focus:ring-3 focus:ring-[#2563eb]/20 disabled:bg-slate-100 disabled:text-slate-500 read-only:border-[#d3e2fa] read-only:bg-[#f7faff] read-only:text-slate-700";

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  ({ className, ...props }, ref) => <input ref={ref} className={cn(base, "h-11", className)} {...props} />
);
Input.displayName = "Input";

export const Select = React.forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement>>(
  ({ className, ...props }, ref) => <select ref={ref} className={cn(base, "h-11 read-only:border-[#9dbbea] read-only:bg-white read-only:text-slate-900 disabled:bg-slate-100 disabled:text-slate-500", className)} {...props} />
);
Select.displayName = "Select";

export const Textarea = React.forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(
  ({ className, ...props }, ref) => <textarea ref={ref} className={cn(base, "min-h-[44px] resize-y", className)} {...props} />
);
Textarea.displayName = "Textarea";
