"use client";

import React from "react";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F8FAFC] p-4">
      <div className="w-full max-w-md rounded-xl border border-[#E2E8F0] bg-white p-6 shadow-sm">
        <h2 className="text-lg font-semibold text-[#111827]">Caldor ERP — Application Error</h2>
        <p className="mt-2 text-sm text-[#64748B]">
          {error.message || "A server or client error occurred."}
        </p>
        {error.digest && (
          <p className="mt-1 font-mono text-xs text-[#64748B]">Digest: {error.digest}</p>
        )}
        <button
          onClick={() => reset()}
          className="mt-4 inline-flex h-9 items-center justify-center rounded-lg bg-[#123E3C] px-4 text-sm font-medium text-white hover:bg-[#0C2A28] cursor-pointer"
        >
          Try Again
        </button>
      </div>
    </div>
  );
}
