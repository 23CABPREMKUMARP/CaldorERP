import Link from "next/link";
import { DatabaseZap } from "lucide-react";

export const dynamic = "force-dynamic";

export default function SetupRequiredPage() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F8FAFC] p-4">
      <div className="w-full max-w-lg rounded-xl border border-[#E2E8F0] bg-white p-8 shadow-sm">
        <div className="mb-4 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#123E3C] text-white">
            <DatabaseZap className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg font-semibold text-[#111827]">
              Caldor ERP — Database Setup Required
            </h1>
            <p className="text-xs text-[#64748B]">
              PostgreSQL connection or Prisma migrations are not initialized in this environment.
            </p>
          </div>
        </div>

        <ol className="list-decimal space-y-2 pl-5 text-sm text-[#111827]">
          <li>
            In <strong>Vercel → Project Settings → Environment Variables</strong>, set{" "}
            <code className="rounded bg-slate-100 px-1 text-xs">DATABASE_URL</code> and{" "}
            <code className="rounded bg-slate-100 px-1 text-xs">DIRECT_URL</code> to your hosted PostgreSQL (Neon or Supabase).
          </li>
          <li>
            Run <code className="rounded bg-slate-100 px-1 text-xs">npx prisma migrate deploy</code> against that database.
          </li>
          <li>
            Verify status at{" "}
            <Link href="/api/health" className="font-medium text-[#123E3C] underline">
              /api/health
            </Link>
            .
          </li>
        </ol>

        <div className="mt-6 flex gap-3">
          <Link
            href="/api/health"
            className="inline-flex h-9 items-center justify-center rounded-lg bg-[#123E3C] px-4 text-sm font-medium text-white hover:bg-[#0C2A28]"
          >
            Check /api/health
          </Link>
          <Link
            href="/sign-in"
            className="inline-flex h-9 items-center justify-center rounded-lg border border-[#E2E8F0] px-4 text-sm font-medium text-[#111827] hover:bg-slate-50"
          >
            Back to Sign In
          </Link>
        </div>
      </div>
    </div>
  );
}
