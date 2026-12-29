import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { MaterialRequestsClient } from "@/components/requests/MaterialRequestsClient";

export const dynamic = "force-dynamic";

export default async function MaterialRequestsPage() {
  const user = await getCurrentUser();
  if (!user || !["SUPER_ADMIN", "ADMIN", "RD_EMPLOYEE"].includes(user.role)) {
    redirect("/dashboard");
  }
  return <MaterialRequestsClient userRole={user.role} />;
}
