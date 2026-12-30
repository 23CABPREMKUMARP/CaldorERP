import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { handleApiError } from "@/lib/api-utils";
import { fetchElement14LiveOrders } from "@/lib/element14";
import { recordAuditLog } from "@/lib/audit";

export async function GET() {
  try {
    const user = await requireRole([
      "SUPER_ADMIN",
      "ADMIN",
      "PURCHASE_MANAGER",
      "PURCHASE_EMPLOYEE",
      "STORE_MANAGER",
      "DELIVERY_EMPLOYEE",
    ]);

    const result = await fetchElement14LiveOrders();

    await recordAuditLog({
      userId: user.id,
      action: "SYNC_ELEMENT14_ORDERS",
      entityType: "ExternalApi",
      entityId: "ELEMENT14_ORDER",
      newValue: {
        state: result.state,
        count: result.orders.length,
        syncedAt: result.syncedAt,
      },
    });

    return NextResponse.json(result);
  } catch (err) {
    return handleApiError(err);
  }
}
