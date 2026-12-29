import { redirect } from "next/navigation";
import { DatabaseUnavailableError, getCurrentUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function HomePage() {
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
