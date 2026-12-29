import { SignUp } from "@clerk/nextjs";
import { isClerkConfigured } from "@/lib/auth";
import { DevSignUpForm } from "@/components/auth/DevSignUpForm";
import { LanguageSelector } from "@/components/providers/LanguageProvider";

export default function SignUpPage() {
  if (isClerkConfigured()) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#FFFFFF] p-4">
        <div className="mb-4 flex w-full max-w-md items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#123E3C] text-white font-bold">
              CE
            </div>
            <div>
              <h1 className="text-lg font-semibold text-[#111827]">Caldor ERP</h1>
              <p className="text-xs text-[#64748B]">Employee Registration (Admin Approval Required)</p>
            </div>
          </div>
          <LanguageSelector />
        </div>
        <SignUp
          appearance={{
            elements: {
              formButtonPrimary: "bg-[#123E3C] hover:bg-[#0C2A28] text-sm normal-case",
              card: "shadow-sm border border-[#E2E8F0] rounded-xl",
            },
          }}
        />
      </div>
    );
  }

  return <DevSignUpForm />;
}
