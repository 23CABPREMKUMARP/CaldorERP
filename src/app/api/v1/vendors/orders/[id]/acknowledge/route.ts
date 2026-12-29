import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { assertVendorScope, requireRole } from "@/lib/auth";
import { handleApiError, parseBody } from "@/lib/api-utils";
import { prisma } from "@/lib/prisma";
import { recordAuditLog } from "@/lib/audit";

const ackSchema = z.object({
  decision: z.enum(["ACCEPT", "REJECT"]),
  estimatedDeliveryDate: z.string().optional(),
  remarks: z.string().optional(),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireRole(["SUPER_ADMIN", "VENDOR"]);
    const { id } = await context.params;
    const body = await parseBody(req, ackSchema);

    const po = await prisma.purchaseOrder.findUnique({ where: { id } });
    if (!po) {
      return NextResponse.json({ error: "Purchase Order not found" }, { status: 404 });
    }

    assertVendorScope(user, po.vendorId);

    const newStatus = body.decision === "ACCEPT" ? "ACKNOWLEDGED" : "CANCELLED";

    const updated = await prisma.purchaseOrder.update({
      where: { id },
      data: {
        status: newStatus,
        acknowledgedAt: body.decision === "ACCEPT" ? new Date() : null,
        expectedDeliveryDate: body.estimatedDeliveryDate
          ? new Date(body.estimatedDeliveryDate)
          : undefined,
        cancellationReason: body.decision === "REJECT" ? body.remarks || "Rejected by vendor" : undefined,
        events: {
          create: {
            eventType: `VENDOR_${body.decision}`,
            description: body.remarks || `Vendor ${body.decision.toLowerCase()}ed PO`,
            actorName: user.fullName,
          },
        },
      },
    });

    await recordAuditLog({
      userId: user.id,
      action: `VENDOR_PO_${body.decision}`,
      entityType: "PurchaseOrder",
      entityId: id,
      newValue: { status: newStatus },
    });

    return NextResponse.json({ order: updated });
  } catch (err) {
    return handleApiError(err);
  }
}
