import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { DashboardClient } from "@/components/dashboard/DashboardClient";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/sign-in");
  if (user.approvalStatus !== "APPROVED" || user.role === "EMPLOYEE") {
    redirect("/pending-approval");
  }
  if (user.role === "RD_EMPLOYEE") {
    redirect("/material-requests");
  }
  if (user.role === "VENDOR") {
    redirect("/vendor-portal");
  }
  if (["SALES_MANAGER", "SALES_EXECUTIVE", "SALES_EMPLOYEE"].includes(user.role)) {
    redirect("/sales");
  }
  return <DashboardClient />;
}
