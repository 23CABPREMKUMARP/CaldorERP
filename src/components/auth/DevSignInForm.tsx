"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { LanguageSelector } from "@/components/providers/LanguageProvider";

export function DevSignInForm() {
  const router = useRouter();
  const [email, setEmail] = useState("premkumarperumal232@gmail.com");
  const [password, setPassword] = useState("••••••••••••");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const res = await fetch("/api/auth/dev-login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const d = await res.json();
      if (!res.ok) {
        toast.error(d.error || "Sign in failed");
        return;
      }
      toast.success("Signed in to Caldor ERP");
      const target =
        d.role === "VENDOR"
          ? "/vendor-portal"
          : d.role === "RD_EMPLOYEE"
          ? "/material-requests"
          : "/dashboard";
      router.push(target);
      router.refresh();
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-white p-4">
      <div className="w-full max-w-md rounded-xl border border-[#E2E8F0] bg-white p-8 shadow-sm">
        <div className="mb-6 flex items-start justify-between gap-2">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#123E3C] text-white font-bold">CE</div>
            <div>
              <h1 className="text-xl font-semibold text-[#111827]">Sign in to Caldor ERP</h1>
              <p className="text-xs text-[#64748B]">BOM, Inventory, Procurement & Sales Platform</p>
            </div>
          </div>
          <LanguageSelector />
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-[#111827]">Work Email</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="h-10 w-full rounded-lg border border-[#E2E8F0] px-3 text-sm focus:border-[#123E3C] focus:outline-none"
            />
          </div>
          <div>
            <div className="mb-1 flex items-center justify-between">
              <label className="text-xs font-medium text-[#111827]">Password</label>
              <span className="text-xs text-[#123E3C]">Forgot password?</span>
            </div>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="h-10 w-full rounded-lg border border-[#E2E8F0] px-3 text-sm focus:border-[#123E3C] focus:outline-none"
            />
          </div>
          <label className="flex items-center gap-2 text-xs text-[#64748B]">
            <input type="checkbox" defaultChecked className="accent-[#123E3C]" /> Remember this session
          </label>

          <button
            type="submit"
            disabled={loading}
            className="inline-flex h-10 w-full items-center justify-center rounded-lg bg-[#123E3C] px-4 text-sm font-medium text-white hover:bg-[#0C2A28] disabled:opacity-50 cursor-pointer"
          >
            {loading ? "Signing in..." : "Sign In"}
          </button>

          <div className="grid grid-cols-2 gap-2 pt-1">
            <button
              type="button"
              onClick={() => setEmail("premkumarperumal232@gmail.com")}
              className="rounded-lg border border-[#E2E8F0] px-2.5 py-1.5 text-xs font-medium text-[#111827] hover:bg-[#F8FAFC] cursor-pointer"
            >
              Super Admin Login
            </button>
            <button
              type="button"
              onClick={() => setEmail("rd.engineer@nexuserp.local")}
              className="rounded-lg border border-[#E2E8F0] px-2.5 py-1.5 text-xs font-medium text-[#123E3C] hover:bg-[#F8FAFC] cursor-pointer"
            >
              R&D Employee Login
            </button>
          </div>
        </form>

        <p className="mt-6 text-center text-xs text-[#64748B]">
          New employee?{" "}
          <Link href="/sign-up" className="font-medium text-[#123E3C] hover:underline">
            Request ERP Access
          </Link>
        </p>
      </div>
    </div>
  );
}
