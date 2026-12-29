import { redirect } from "next/navigation";
import { getCurrentUser, isClerkConfigured } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { ErpShell } from "@/components/layout/ErpShell";

export const dynamic = "force-dynamic";

export default async function ErpLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/sign-in");
  }

  if (user.approvalStatus !== "APPROVED" || user.role === "EMPLOYEE") {
    redirect("/pending-approval");
  }

  const unreadCount = await prisma.notification.count({
    where: { userId: user.id, isRead: false },
  });

  const devBypass = process.env.DEV_AUTH_BYPASS === "true" && process.env.NODE_ENV !== "production";

  return (
    <ErpShell
      user={{
        id: user.id,
        fullName: user.fullName,
        email: user.email,
        role: user.role,
        departmentName: user.departmentName,
      }}
      unreadCount={unreadCount}
      devBypass={devBypass}
      clerkEnabled={isClerkConfigured()}
    >
      {children}
    </ErpShell>
  );
}
