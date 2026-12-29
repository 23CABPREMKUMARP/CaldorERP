import { NextRequest, NextResponse } from "next/server";
import { InventoryTxType, PoStatus } from "@prisma/client";
import { z } from "zod";
import { requireAuth, requireRole } from "@/lib/auth";
import { handleApiError, parseBody, withIdempotency } from "@/lib/api-utils";
import { prisma } from "@/lib/prisma";
import { executeInventoryTransaction } from "@/lib/inventory-service";
import { generateDocNumber } from "@/lib/utils";
import { recordAuditLog } from "@/lib/audit";

const grnSchema = z.object({
  purchaseOrderId: z.string().min(1),
  deliveryNoteId: z.string().optional(),
  warehouseId: z.string().min(1),
  inspectionNotes: z.string().optional(),
  items: z
    .array(
      z.object({
        purchaseOrderItemId: z.string().min(1),
        itemId: z.string().min(1),
        receivedQty: z.number().min(0),
        acceptedQty: z.number().min(0),
        rejectedQty: z.number().min(0).default(0),
        damagedQty: z.number().min(0).default(0),
        shortageQty: z.number().min(0).default(0),
        batchNumber: z.string().default("DEFAULT"),
        remarks: z.string().optional(),
      })
    )
    .min(1),
});

export async function GET() {
  try {
    const user = await requireAuth();
    const [grns, openPOs, warehouses] = await Promise.all([
      prisma.grn.findMany({
        include: {
          purchaseOrder: { include: { vendor: { select: { companyName: true } } } },
          receivedBy: { select: { fullName: true } },
          items: { include: { item: { select: { itemCode: true, mpn: true, name: true } } } },
        },
        orderBy: { createdAt: "desc" },
      }),
      prisma.purchaseOrder.findMany({
        where: {
          organizationId: user.organizationId,
          status: { in: ["SENT_TO_VENDOR", "ACKNOWLEDGED", "PROCESSING", "PARTIALLY_DISPATCHED", "DISPATCHED", "PARTIALLY_RECEIVED"] },
        },
        include: {
          vendor: { select: { companyName: true } },
          items: true,
          deliveryNotes: true,
        },
        orderBy: { createdAt: "desc" },
      }),
      prisma.warehouse.findMany({ where: { organizationId: user.organizationId } }),
    ]);

    return NextResponse.json({ grns, openPOs, warehouses });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireRole(["SUPER_ADMIN", "STORE_MANAGER"]);
    const body = await parseBody(req, grnSchema);

    return await withIdempotency(req, "/api/v1/inventory/grn", async () => {
      const po = await prisma.purchaseOrder.findUnique({
        where: { id: body.purchaseOrderId },
        include: { items: true },
      });
      if (!po) {
        throw new Error("Purchase order not found");
      }

      const grnNumber = generateDocNumber("GRN");

      const created = await prisma.$transaction(async (tx) => {
        const hasRejections = body.items.some((i) => i.rejectedQty > 0 || i.damagedQty > 0);
        const grn = await tx.grn.create({
          data: {
            purchaseOrderId: body.purchaseOrderId,
            deliveryNoteId: body.deliveryNoteId || null,
            receivedById: user.id,
            warehouseId: body.warehouseId,
            grnNumber,
            status: hasRejections ? "PARTIAL_REJECTED" : "COMPLETED",
            inspectionNotes: body.inspectionNotes,
            items: {
              create: body.items.map((i) => ({
                purchaseOrderItemId: i.purchaseOrderItemId,
                itemId: i.itemId,
                receivedQty: i.receivedQty,
                acceptedQty: i.acceptedQty,
                rejectedQty: i.rejectedQty,
                damagedQty: i.damagedQty,
                shortageQty: i.shortageQty,
                batchNumber: i.batchNumber,
                remarks: i.remarks,
              })),
            },
          },
          include: { items: true },
        });

        // ONLY acceptedQty enters available inventory!
        for (const item of body.items) {
          const poItem = po.items.find((pi) => pi.id === item.purchaseOrderItemId);
          if (item.acceptedQty > 0) {
            await executeInventoryTransaction(
              {
                itemId: item.itemId,
                warehouseId: body.warehouseId,
                userId: user.id,
                txType: InventoryTxType.GRN_RECEIPT,
                quantity: item.acceptedQty,
                unitCost: poItem?.unitPrice ?? 0,
                batchNumber: item.batchNumber,
                referenceType: "GRN",
                referenceId: grnNumber,
                remarks: `GRN ${grnNumber} accepted against ${po.poNumber}`,
              },
              tx
            );
          }

          if (poItem) {
            await tx.purchaseOrderItem.update({
              where: { id: poItem.id },
              data: { receivedQty: poItem.receivedQty + item.acceptedQty },
            });
          }
        }

        // Recompute PO status
        const updatedPoItems = await tx.purchaseOrderItem.findMany({
          where: { purchaseOrderId: po.id },
        });
        const allReceived = updatedPoItems.every((pi) => pi.receivedQty >= pi.quantity);
        const newPoStatus: PoStatus = allReceived ? "RECEIVED" : "PARTIALLY_RECEIVED";

        await tx.purchaseOrder.update({
          where: { id: po.id },
          data: {
            status: newPoStatus,
            events: {
              create: {
                eventType: "GRN_CREATED",
                description: `GRN ${grnNumber} recorded (${newPoStatus})`,
                actorName: user.fullName,
              },
            },
          },
        });

        return grn;
      });

      await recordAuditLog({
        userId: user.id,
        action: "CREATE_GRN",
        entityType: "Grn",
        entityId: created.id,
        newValue: { grnNumber: created.grnNumber, poNumber: po.poNumber },
      });

      return { status: 201, body: { grn: created } };
    });
  } catch (err) {
    return handleApiError(err);
  }
}
