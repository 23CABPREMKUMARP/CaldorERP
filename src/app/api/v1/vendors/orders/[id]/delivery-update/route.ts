import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { assertVendorScope, requireRole } from "@/lib/auth";
import { handleApiError, parseBody } from "@/lib/api-utils";
import { prisma } from "@/lib/prisma";
import { generateDocNumber } from "@/lib/utils";
import { recordAuditLog } from "@/lib/audit";

const deliverySchema = z.object({
  transporter: z.string().min(2),
  trackingNumber: z.string().min(2),
  expectedArrival: z.string().optional(),
  notes: z.string().optional(),
  items: z
    .array(
      z.object({
        purchaseOrderItemId: z.string().min(1),
        itemId: z.string().optional(),
        partNumber: z.string().min(1),
        dispatchedQty: z.number().positive(),
        batchNumber: z.string().optional(),
      })
    )
    .min(1),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireRole(["SUPER_ADMIN", "VENDOR"]);
    const { id } = await context.params;
    const body = await parseBody(req, deliverySchema);

    const po = await prisma.purchaseOrder.findUnique({ where: { id } });
    if (!po) {
      return NextResponse.json({ error: "Purchase Order not found" }, { status: 404 });
    }

    assertVendorScope(user, po.vendorId);

    const dnNumber = generateDocNumber("DN");

    const dn = await prisma.$transaction(async (tx) => {
      const created = await tx.deliveryNote.create({
        data: {
          purchaseOrderId: po.id,
          vendorId: po.vendorId,
          dnNumber,
          transporter: body.transporter,
          trackingNumber: body.trackingNumber,
          expectedArrival: body.expectedArrival ? new Date(body.expectedArrival) : null,
          notes: body.notes,
          items: {
            create: body.items.map((i) => ({
              purchaseOrderItemId: i.purchaseOrderItemId,
              itemId: i.itemId || null,
              partNumber: i.partNumber,
              dispatchedQty: i.dispatchedQty,
              batchNumber: i.batchNumber || "DEFAULT",
            })),
          },
        },
        include: { items: true },
      });

      await tx.purchaseOrder.update({
        where: { id: po.id },
        data: {
          status: "DISPATCHED",
          events: {
            create: {
              eventType: "DISPATCHED",
              description: `Delivery Note ${dnNumber} submitted (${body.transporter} - ${body.trackingNumber})`,
              actorName: user.fullName,
            },
          },
        },
      });

      return created;
    });

    await recordAuditLog({
      userId: user.id,
      action: "CREATE_DELIVERY_NOTE",
      entityType: "DeliveryNote",
      entityId: dn.id,
      newValue: { dnNumber: dn.dnNumber, trackingNumber: dn.trackingNumber },
    });

    return NextResponse.json({ deliveryNote: dn }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
