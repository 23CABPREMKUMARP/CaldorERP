import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#123E3C] disabled:pointer-events-none disabled:opacity-50 cursor-pointer",
  {
    variants: {
      variant: {
        default: "bg-[#123E3C] text-white hover:bg-[#0C2A28] shadow-xs",
        secondary:
          "bg-white text-[#111827] border border-[#E2E8F0] hover:bg-[#F8FAFC] dark:bg-slate-800 dark:text-slate-100 dark:border-slate-700",
        outline:
          "border border-[#E2E8F0] bg-transparent text-[#111827] hover:bg-[#F8FAFC] dark:border-slate-700 dark:text-slate-100 dark:hover:bg-slate-800",
        ghost: "text-[#64748B] hover:bg-slate-100 hover:text-[#111827] dark:hover:bg-slate-800 dark:hover:text-slate-100",
        danger: "bg-[#DC2626] text-white hover:bg-red-700",
      },
      size: {
        default: "h-9 px-4 py-2",
        sm: "h-8 px-3 text-xs",
        lg: "h-10 px-6",
        icon: "h-9 w-9",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, ...props }, ref) => (
    <button ref={ref} className={cn(buttonVariants({ variant, size, className }))} {...props} />
  )
);
Button.displayName = "Button";
