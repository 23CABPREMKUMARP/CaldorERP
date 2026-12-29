import Link from "next/link";
import { ShieldAlert } from "lucide-react";
import { getCurrentUser, isClerkConfigured } from "@/lib/auth";
import { SignOutButton } from "@clerk/nextjs";

export const dynamic = "force-dynamic";

export default async function PendingApprovalPage() {
  const user = await getCurrentUser();
  const clerkEnabled = isClerkConfigured();

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F8FAFC] p-4">
      <div className="w-full max-w-md rounded-xl border border-[#E2E8F0] bg-white p-8 text-center shadow-sm">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-amber-50 text-[#F59E0B]">
          <ShieldAlert className="h-6 w-6" />
        </div>
        <h1 className="text-lg font-semibold text-[#111827]">
          Pending Department & Role Assignment
        </h1>
        {user && (
          <p className="mt-2 text-xs font-medium text-[#123E3C]">
            {user.fullName} ({user.email}) · {user.employeeId || "EMP"}
          </p>
        )}
        <p className="mt-3 text-sm text-[#64748B]">
          Your employee account has been created with default role <strong>EMPLOYEE</strong>. For security, internal ERP modules remain locked until the Super Admin assigns your department and role.
        </p>
        <div className="mt-6 flex flex-col gap-2">
          <Link
            href="/dashboard"
            className="inline-flex w-full items-center justify-center rounded-lg bg-[#123E3C] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#0C2A28]"
          >
            Check Assignment Status
          </Link>
          {clerkEnabled ? (
            <SignOutButton redirectUrl="/sign-in">
              <button className="inline-flex w-full items-center justify-center rounded-lg border border-[#E2E8F0] bg-white px-4 py-2 text-sm font-medium text-[#64748B] hover:bg-slate-50 cursor-pointer">
                Sign Out
              </button>
            </SignOutButton>
          ) : (
            <Link
              href="/sign-in"
              className="inline-flex w-full items-center justify-center rounded-lg border border-[#E2E8F0] bg-white px-4 py-2 text-sm font-medium text-[#64748B] hover:bg-slate-50"
            >
              Return to Sign In
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}
