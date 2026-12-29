import { NextRequest, NextResponse } from "next/server";
import { PoStatus } from "@prisma/client";
import { z } from "zod";
import { requireRole } from "@/lib/auth";
import { handleApiError, parseBody } from "@/lib/api-utils";
import { prisma } from "@/lib/prisma";
import { recordAuditLog } from "@/lib/audit";

const statusSchema = z.object({
  status: z.nativeEnum(PoStatus),
  note: z.string().optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireRole(["SUPER_ADMIN", "PURCHASE_MANAGER", "STORE_MANAGER"]);
    const { id } = await context.params;
    const { status, note } = await parseBody(req, statusSchema);

    const existing = await prisma.purchaseOrder.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Purchase order not found" }, { status: 404 });
    }

    const updated = await prisma.purchaseOrder.update({
      where: { id },
      data: {
        status,
        cancellationReason: status === "CANCELLED" ? note || "Cancelled by procurement" : undefined,
        events: {
          create: {
            eventType: `STATUS_${status}`,
            description: note || `Status updated to ${status}`,
            actorName: user.fullName,
          },
        },
      },
    });

    await recordAuditLog({
      userId: user.id,
      action: "UPDATE_PO_STATUS",
      entityType: "PurchaseOrder",
      entityId: id,
      prevValue: { status: existing.status },
      newValue: { status },
    });

    return NextResponse.json({ order: updated });
  } catch (err) {
    return handleApiError(err);
  }
}
