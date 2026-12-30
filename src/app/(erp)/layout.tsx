import { redirect } from "next/navigation";
import { DatabaseUnavailableError, getCurrentUser, isClerkConfigured } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { ErpShell } from "@/components/layout/ErpShell";

export const dynamic = "force-dynamic";

export default async function ErpLayout({ children }: { children: React.ReactNode }) {
  let user;
  try {
    user = await getCurrentUser();
  } catch (err) {
    if (err instanceof DatabaseUnavailableError) {
      redirect("/setup-required");
    }
    throw err;
  }
  if (!user) {
    redirect("/sign-in");
  }

  if (user.approvalStatus !== "APPROVED" || user.role === "EMPLOYEE") {
    redirect("/pending-approval");
  }

  const [unreadCount, pendingRdCount] = await Promise.all([
    prisma.notification.count({
      where: { userId: user.id, isRead: false },
    }),
    prisma.materialRequest.count({
      where: {
        organizationId: user.organizationId,
        ...(user.role === "RD_EMPLOYEE" ? { requestedById: user.id } : {}),
        status: { in: ["SUBMITTED", "PENDING_APPROVAL", "APPROVED", "PARTIALLY_AVAILABLE", "READY_FOR_ISSUE"] },
      },
    }),
  ]);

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
      pendingRdCount={pendingRdCount}
      devBypass={devBypass}
      clerkEnabled={isClerkConfigured()}
    >
      {children}
    </ErpShell>
  );
}
