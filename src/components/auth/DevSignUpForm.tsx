"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { LanguageSelector } from "@/components/providers/LanguageProvider";

export function DevSignUpForm() {
  const router = useRouter();
  const [form, setForm] = useState({
    fullName: "",
    email: "",
    employeeId: "",
    designation: "",
    phone: "",
  });
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const d = await res.json();
      if (!res.ok) {
        toast.error(d.error || "Registration failed");
        return;
      }
      toast.success("Registration submitted! Awaiting Admin approval.");
      router.push("/pending-approval");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-white p-4">
      <div className="w-full max-w-md rounded-xl border border-[#E2E8F0] bg-white p-8 shadow-sm">
        <div className="mb-5 flex items-start justify-between gap-2">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#123E3C] text-white font-bold">
              CE
            </div>
            <div>
              <h1 className="text-xl font-semibold text-[#111827]">Request Caldor ERP Access</h1>
              <p className="text-xs text-[#64748B]">New accounts require Super Admin assignment</p>
            </div>
          </div>
          <LanguageSelector />
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-[#111827]">Full Name</label>
            <input
              required
              placeholder="Karthik Subramanian"
              value={form.fullName}
              onChange={(e) => setForm({ ...form, fullName: e.target.value })}
              className="h-9 w-full rounded-lg border border-[#E2E8F0] px-3 text-sm focus:border-[#123E3C] focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#111827]">Work Email</label>
            <input
              type="email"
              required
              placeholder="name@company.in"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              className="h-9 w-full rounded-lg border border-[#E2E8F0] px-3 text-sm focus:border-[#123E3C] focus:outline-none"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-[#111827]">Employee ID</label>
              <input
                required
                placeholder="EMP-415"
                value={form.employeeId}
                onChange={(e) => setForm({ ...form, employeeId: e.target.value })}
                className="h-9 w-full rounded-lg border border-[#E2E8F0] px-3 text-sm focus:border-[#123E3C] focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#111827]">Contact Number</label>
              <input
                required
                placeholder="+91-98450-00000"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                className="h-9 w-full rounded-lg border border-[#E2E8F0] px-3 text-sm focus:border-[#123E3C] focus:outline-none"
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#111827]">Designation</label>
            <input
              required
              placeholder="Sales Employee / R&D Engineer"
              value={form.designation}
              onChange={(e) => setForm({ ...form, designation: e.target.value })}
              className="h-9 w-full rounded-lg border border-[#E2E8F0] px-3 text-sm focus:border-[#123E3C] focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="mt-2 inline-flex h-10 w-full items-center justify-center rounded-lg bg-[#123E3C] px-4 text-sm font-medium text-white hover:bg-[#0C2A28] disabled:opacity-50"
          >
            {submitting ? "Submitting..." : "Submit Registration for Approval"}
          </button>
        </form>

        <p className="mt-5 text-center text-xs text-[#64748B]">
          Already approved?{" "}
          <Link href="/sign-in" className="font-medium text-[#123E3C] hover:underline">
            Sign In
          </Link>
        </p>
      </div>
    </div>
  );
}
