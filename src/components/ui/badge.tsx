import * as React from "react";
import { cn } from "@/lib/utils";

type BadgeVariant = "default" | "success" | "warning" | "error" | "teal" | "outline";

const variantStyles: Record<BadgeVariant, string> = {
  default: "bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700",
  success: "bg-emerald-50 text-[#16A34A] border-emerald-200 dark:bg-emerald-950/40 dark:border-emerald-800",
  warning: "bg-amber-50 text-[#D97706] border-amber-200 dark:bg-amber-950/40 dark:border-amber-800",
  error: "bg-red-50 text-[#DC2626] border-red-200 dark:bg-red-950/40 dark:border-red-800",
  teal: "bg-teal-50 text-[#123E3C] border-teal-200 dark:bg-teal-950/40 dark:border-teal-800",
  outline: "bg-transparent text-[#64748B] border-[#E2E8F0] dark:border-slate-700",
};

export function Badge({
  className,
  variant = "default",
  ...props
}: React.HTMLAttributes<HTMLSpanElement> & { variant?: BadgeVariant }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium whitespace-nowrap",
        variantStyles[variant],
        className
      )}
      {...props}
    />
  );
}

export function getStatusVariant(status: string): BadgeVariant {
  const s = status.toUpperCase();
  if (["APPROVED", "COMPLETED", "RECEIVED", "PAID", "COMPLIANT", "ISSUED", "VERIFIED", "CONFIRMED"].includes(s)) {
    return "success";
  }
  if (["PENDING_APPROVAL", "SUBMITTED", "IN_TRANSIT", "PARTIALLY_AVAILABLE", "PARTIALLY_RECEIVED", "NEEDS_REVIEW", "SENT_TO_VENDOR", "ACKNOWLEDGED", "PROCESSING", "DISPATCHED", "LOW_STOCK"].includes(s)) {
    return "warning";
  }
  if (["REJECTED", "CANCELLED", "OUT_OF_STOCK", "NON_CONFORMING", "QUARANTINED", "DISPUTED", "FAILED"].includes(s)) {
    return "error";
  }
  if (["READY_FOR_ISSUE", "CONVERTED_TO_PO", "SHORTLISTED"].includes(s)) {
    return "teal";
  }
  return "default";
}
