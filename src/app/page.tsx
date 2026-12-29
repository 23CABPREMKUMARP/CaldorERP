import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/sign-in");
  }
  if (user.approvalStatus !== "APPROVED" || user.role === "EMPLOYEE") {
    redirect("/pending-approval");
  }
  if (user.role === "VENDOR") {
    redirect("/vendor-portal");
  }
  if (user.role === "RD_EMPLOYEE") {
    redirect("/material-requests");
  }
  if (["SALES_MANAGER", "SALES_EXECUTIVE", "SALES_EMPLOYEE"].includes(user.role)) {
    redirect("/sales");
  }
  redirect("/dashboard");
}
