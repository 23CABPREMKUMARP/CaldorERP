import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireRole } from "@/lib/auth";
import { handleApiError, parseBody } from "@/lib/api-utils";
import { getElement14OrderConfigStatus } from "@/lib/element14";
import { prisma } from "@/lib/prisma";
import { recordAuditLog } from "@/lib/audit";

const linkRefSchema = z.object({
  purchaseOrderId: z.string().min(1),
  element14OrderRef: z.string().min(2),
  note: z.string().optional(),
});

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

    const config = getElement14OrderConfigStatus();

    const orders = await prisma.purchaseOrder.findMany({
      where: {
        organizationId: user.organizationId,
        vendor: {
          OR: [
            { code: "VND-E14" },
            { companyName: { contains: "element14", mode: "insensitive" } },
          ],
        },
      },
      include: {
        vendor: { select: { code: true, companyName: true } },
        items: true,
        deliveryNotes: { orderBy: { dispatchDate: "desc" } },
        events: { orderBy: { createdAt: "desc" }, take: 5 },
      },
      orderBy: { poDate: "desc" },
    });

    await prisma.externalApiLog.create({
      data: {
        provider: "ELEMENT14_ORDER",
        endpoint: `https://${config.storeId}/order-tracking`,
        method: "GET",
        statusCode: 200,
        isSimulated: !config.orderApiConfigured,
        requestMeta: { orderCount: orders.length },
        durationMs: 1,
      },
    });

    return NextResponse.json({
      config,
      orders,
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireRole(["SUPER_ADMIN", "PURCHASE_MANAGER", "PURCHASE_EMPLOYEE"]);
    const body = await parseBody(req, linkRefSchema);

    const po = await prisma.purchaseOrder.findUnique({
      where: { id: body.purchaseOrderId },
    });
    if (!po) {
      return NextResponse.json({ error: "Purchase order not found" }, { status: 404 });
    }

    const event = await prisma.purchaseOrderEvent.create({
      data: {
        purchaseOrderId: po.id,
        eventType: "ELEMENT14_ORDER_REF",
        description: `Element14 Order Reference ${body.element14OrderRef} linked${body.note ? ` — ${body.note}` : ""}`,
        actorName: user.fullName,
        metadata: { element14OrderRef: body.element14OrderRef },
      },
    });

    await recordAuditLog({
      userId: user.id,
      action: "LINK_ELEMENT14_ORDER_REF",
      entityType: "PurchaseOrder",
      entityId: po.id,
      newValue: { element14OrderRef: body.element14OrderRef },
    });

    return NextResponse.json({ event }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
